import json
import secrets
import sqlite3
import sqlite3
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from models.schemas import (
    AssessmentBuilderUpdateRequest,
    CodingAnswerUpdateRequest,
    CodingRunRequest,
    CodingSubmitRequest,
)
from routes.auth import require_candidate, require_recruiter
from services import coding_assessment_service, workspace_store
from services.code_runner_client import CodeRunnerClient, CodeRunnerUnavailable, normalize_output

router = APIRouter()


def _assignment(
    connection: sqlite3.Connection, assignment_id: str, candidate_email: str
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT assignments.*, assessments.title AS assessment_title,
               assessments.company_id, assessments.instructions,
               assessments.language, assessments.duration_minutes,
               companies.name AS company
        FROM assignments
        JOIN assessments ON assessments.id = assignments.assessment_id
        JOIN companies ON companies.id = assessments.company_id
        WHERE assignments.id = ? AND assignments.candidate_email = ?
        """,
        (assignment_id, candidate_email),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    if not row["version_id"]:
        raise HTTPException(
            status_code=409,
            detail="This assignment predates coding assessments and has no published coding version.",
        )
    return row


def _save_answer(
    connection: sqlite3.Connection,
    assignment_id: str,
    question_id: str,
    code: str,
    now: int,
) -> None:
    connection.execute(
        """
        INSERT INTO coding_answers (assignment_id, question_id, code, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(assignment_id, question_id)
        DO UPDATE SET code = excluded.code, updated_at = excluded.updated_at
        """,
        (assignment_id, question_id, code, now),
    )


def _check_code(code: str) -> None:
    if len(code.encode("utf-8")) > coding_assessment_service.MAX_CODE_BYTES:
        raise HTTPException(status_code=422, detail="Code exceeds the 32,000-byte limit.")


def _runner_unavailable(error: CodeRunnerUnavailable) -> HTTPException:
    return HTTPException(
        status_code=503,
        detail={"status": "runner_unavailable", "message": str(error)},
    )


def _execution_status(result: dict[str, Any], expected_output: str) -> str:
    if result["status"] != "completed":
        return result["status"]
    if normalize_output(result.get("stdout", "")) == normalize_output(expected_output):
        return "passed"
    return "wrong_answer"


@router.get("/assessments/{assessment_id}/builder")
async def get_assessment_builder(
    assessment_id: str, user: dict = Depends(require_recruiter)
):
    with workspace_store._connect() as connection:
        assessment = connection.execute(
            """
            SELECT id, title, description, instructions, duration_minutes, language, status
            FROM assessments WHERE id = ? AND company_id = ?
            """,
            (assessment_id, user["company_id"]),
        ).fetchone()
        if not assessment:
            raise HTTPException(status_code=404, detail="Assessment not found.")
        if assessment["status"] != "draft":
            raise HTTPException(status_code=409, detail="Published assessments cannot be edited.")
        questions = []
        rows = connection.execute(
            "SELECT * FROM coding_questions WHERE assessment_id = ? ORDER BY position",
            (assessment_id,),
        ).fetchall()
        for row in rows:
            question = dict(row)
            question["constraints"] = question.pop("constraints_text")
            question["test_cases"] = [
                dict(case)
                for case in connection.execute(
                    "SELECT * FROM coding_test_cases WHERE question_id = ? ORDER BY position",
                    (question["id"],),
                ).fetchall()
            ]
            questions.append(question)
    return {"assessment": dict(assessment), "questions": questions}


@router.put("/assessments/{assessment_id}/builder")
async def update_assessment_builder(
    assessment_id: str,
    request: AssessmentBuilderUpdateRequest,
    user: dict = Depends(require_recruiter),
):
    payload = request.model_dump()
    questions = coding_assessment_service.validate_builder_payload(payload)
    now = int(time.time())
    with workspace_store._connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        assessment = connection.execute(
            "SELECT status FROM assessments WHERE id = ? AND company_id = ?",
            (assessment_id, user["company_id"]),
        ).fetchone()
        if not assessment:
            raise HTTPException(status_code=404, detail="Assessment not found.")
        if assessment["status"] != "draft":
            raise HTTPException(status_code=409, detail="Published assessments cannot be edited.")
        connection.execute(
            """
            UPDATE assessments
            SET title = ?, description = ?, instructions = ?, duration_minutes = ?,
                language = ?, updated_at = ?
            WHERE id = ? AND company_id = ?
            """,
            (
                payload["title"].strip(),
                payload["instructions"],
                payload["instructions"],
                payload["duration_minutes"],
                payload["language"],
                now,
                assessment_id,
                user["company_id"],
            ),
        )
        connection.execute("DELETE FROM coding_questions WHERE assessment_id = ?", (assessment_id,))
        for question in questions:
            question_id = secrets.token_urlsafe(16)
            connection.execute(
                """
                INSERT INTO coding_questions
                    (id, assessment_id, position, title, statement, input_format, output_format,
                     constraints_text, starter_code, reference_solution, marks)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    question_id,
                    assessment_id,
                    question["position"],
                    question["title"],
                    question["statement"],
                    question["input_format"],
                    question["output_format"],
                    question["constraints"],
                    question["starter_code"],
                    question["reference_solution"],
                    question["marks"],
                ),
            )
            for case_position, case in enumerate(question["test_cases"]):
                connection.execute(
                    """
                    INSERT INTO coding_test_cases
                        (id, question_id, position, visibility, input_text, expected_output)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        secrets.token_urlsafe(16),
                        question_id,
                        case_position,
                        case["visibility"],
                        case["input_text"],
                        case["expected_output"],
                    ),
                )
        saved = connection.execute(
            """
            SELECT id, title, description, instructions, duration_minutes, language, status
            FROM assessments WHERE id = ?
            """,
            (assessment_id,),
        ).fetchone()
    return {"assessment": dict(saved), "question_count": len(questions)}


@router.post("/assignments/{assignment_id}/coding/start")
async def start_coding_assignment(
    assignment_id: str, user: dict = Depends(require_candidate)
):
    now = int(time.time())
    with workspace_store._connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        assignment = _assignment(connection, assignment_id, user["email"])
        if assignment["status"] == "submitted":
            return {
                "id": assignment_id,
                "status": "submitted",
                "expires_at": assignment["expires_at"],
                "remaining_seconds": 0,
            }
        snapshot = coding_assessment_service.load_version_snapshot(connection, assignment["version_id"])
        if assignment["status"] == "assigned":
            expires_at = now + int(snapshot["duration_minutes"]) * 60
            connection.execute(
                """
                UPDATE assignments
                SET status = 'in_progress', started_at = ?, expires_at = ?, updated_at = ?
                WHERE id = ? AND candidate_email = ? AND status = 'assigned'
                """,
                (now, expires_at, now, assignment_id, user["email"]),
            )
        else:
            expires_at = assignment["expires_at"] or now
    return {
        "id": assignment_id,
        "status": "in_progress",
        "expires_at": expires_at,
        "remaining_seconds": max(0, expires_at - now),
    }


@router.get("/assignments/{assignment_id}/coding")
async def get_coding_assignment(
    assignment_id: str, user: dict = Depends(require_candidate)
):
    with workspace_store._connect() as connection:
        assignment = _assignment(connection, assignment_id, user["email"])
        snapshot = coding_assessment_service.load_version_snapshot(connection, assignment["version_id"])
        answers = {
            row["question_id"]: row["code"]
            for row in connection.execute(
                "SELECT question_id, code FROM coding_answers WHERE assignment_id = ?",
                (assignment_id,),
            ).fetchall()
        }
        result_summary = None
        if assignment["status"] == "submitted" and assignment["result_json"]:
            saved_result = json.loads(assignment["result_json"])
            result_summary = {
                "total_score": saved_result["total_score"],
                "submitted_at": assignment["submitted_at"],
                "status": "submitted",
            }
    if assignment["status"] == "assigned":
        raise HTTPException(status_code=409, detail="Start this assignment before opening the coding workspace.")
    return {
        "id": assignment_id,
        "status": assignment["status"],
        "title": snapshot["title"],
        "instructions": snapshot["instructions"],
        "company": assignment["company"],
        "language": snapshot["language"],
        "duration_minutes": snapshot["duration_minutes"],
        "expires_at": assignment["expires_at"],
        "remaining_seconds": max(0, (assignment["expires_at"] or 0) - int(time.time())),
        "questions": [
            {
                **coding_assessment_service.candidate_question(question),
                "answer": answers.get(question["id"], question["starter_code"]),
            }
            for question in snapshot["questions"]
        ],
        "submission": result_summary,
    }


@router.put("/assignments/{assignment_id}/coding/answers/{question_id}")
async def save_coding_answer(
    assignment_id: str,
    question_id: str,
    request: CodingAnswerUpdateRequest,
    user: dict = Depends(require_candidate),
):
    _check_code(request.code)
    now = int(time.time())
    with workspace_store._connect() as connection:
        assignment = _assignment(connection, assignment_id, user["email"])
        if assignment["status"] != "in_progress":
            raise HTTPException(status_code=409, detail="This coding assignment is not in progress.")
        if assignment["expires_at"] is not None and assignment["expires_at"] <= now:
            raise HTTPException(status_code=409, detail="The assessment time has ended. Submit your saved answers.")
        snapshot = coding_assessment_service.load_version_snapshot(connection, assignment["version_id"])
        if question_id not in {question["id"] for question in snapshot["questions"]}:
            raise HTTPException(status_code=404, detail="Question not found in this assignment.")
        _save_answer(connection, assignment_id, question_id, request.code, now)
    return {"question_id": question_id, "status": "saved", "updated_at": now}


@router.post("/assignments/{assignment_id}/coding/run")
async def run_coding_answer(
    assignment_id: str,
    request: CodingRunRequest,
    user: dict = Depends(require_candidate),
):
    _check_code(request.code)
    now = int(time.time())
    with workspace_store._connect() as connection:
        assignment = _assignment(connection, assignment_id, user["email"])
        if assignment["status"] != "in_progress":
            raise HTTPException(status_code=409, detail="This coding assignment is not in progress.")
        if assignment["expires_at"] is not None and assignment["expires_at"] <= now:
            raise HTTPException(status_code=409, detail="The assessment time has ended.")
        snapshot = coding_assessment_service.load_version_snapshot(connection, assignment["version_id"])
    question = next(
        (item for item in snapshot["questions"] if item["id"] == request.question_id),
        None,
    )
    if not question:
        raise HTTPException(status_code=404, detail="Question not found in this assignment.")
    runner = CodeRunnerClient()
    if request.mode == "custom":
        if len(request.custom_input.encode("utf-8")) > 64_000:
            raise HTTPException(status_code=422, detail="Custom input exceeds the 64,000-byte limit.")
        try:
            result = await runner.execute(request.code, request.custom_input, timeout_ms=3000)
        except CodeRunnerUnavailable as error:
            raise _runner_unavailable(error) from error
        return {
            "mode": "custom",
            "status": result["status"],
            "actual_output": result.get("stdout", ""),
            "error": result.get("stderr", ""),
            "duration_ms": result.get("duration_ms", 0),
        }

    sample_cases = [case for case in question["test_cases"] if case["visibility"] == "sample"]
    results = []
    for case in sample_cases:
        try:
            execution = await runner.execute(request.code, case["input_text"], timeout_ms=3000)
        except CodeRunnerUnavailable as error:
            raise _runner_unavailable(error) from error
        results.append(
            {
                "case_id": case["id"],
                "position": case["position"],
                "input": case["input_text"],
                "expected_output": case["expected_output"],
                "actual_output": execution.get("stdout", ""),
                "error": execution.get("stderr", ""),
                "status": _execution_status(execution, case["expected_output"]),
                "duration_ms": execution.get("duration_ms", 0),
            }
        )
    return {"mode": "samples", "results": results}


@router.post("/assignments/{assignment_id}/coding/submit")
async def submit_coding_assignment(
    assignment_id: str,
    request: CodingSubmitRequest,
    user: dict = Depends(require_candidate),
):
    for code in request.answers.values():
        _check_code(code)
    now = int(time.time())
    with workspace_store._connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        assignment = _assignment(connection, assignment_id, user["email"])
        if assignment["status"] == "submitted":
            saved_result = json.loads(assignment["result_json"] or "{}")
            return {
                "id": assignment_id,
                "status": "submitted",
                "total_score": saved_result.get("total_score", assignment["score"]),
                "submitted_at": assignment["submitted_at"],
            }
        if assignment["status"] != "in_progress":
            raise HTTPException(status_code=409, detail="Start the assignment before submitting it.")
        snapshot = coding_assessment_service.load_version_snapshot(connection, assignment["version_id"])
        question_ids = {question["id"] for question in snapshot["questions"]}
        if not set(request.answers).issubset(question_ids):
            raise HTTPException(status_code=422, detail="Answers contain a question outside this assignment.")
        if assignment["expires_at"] is None or assignment["expires_at"] > now:
            for question_id, code in request.answers.items():
                _save_answer(connection, assignment_id, question_id, code, now)
        saved_answers = {
            row["question_id"]: row["code"]
            for row in connection.execute(
                "SELECT question_id, code FROM coding_answers WHERE assignment_id = ?",
                (assignment_id,),
            ).fetchall()
        }

    runner = CodeRunnerClient()
    test_results: dict[str, list[dict[str, Any]]] = {}
    for question in snapshot["questions"]:
        test_results[question["id"]] = []
        code = saved_answers.get(question["id"], "")
        hidden_cases = [case for case in question["test_cases"] if case["visibility"] == "hidden"]
        for case in hidden_cases:
            try:
                execution = await runner.execute(code, case["input_text"], timeout_ms=3000)
            except CodeRunnerUnavailable as error:
                raise _runner_unavailable(error) from error
            test_results[question["id"]].append(
                {
                    "case_id": case["id"],
                    "position": case["position"],
                    "visibility": "hidden",
                    "input": case["input_text"],
                    "expected_output": case["expected_output"],
                    "actual_output": execution.get("stdout", ""),
                    "stderr": execution.get("stderr", ""),
                    "status": _execution_status(execution, case["expected_output"]),
                    "duration_ms": execution.get("duration_ms", 0),
                }
            )

    total_score, question_results = coding_assessment_service.score_test_results(
        snapshot, test_results
    )
    result_payload = {
        "total_score": total_score,
        "question_results": [
            {
                **question_result,
                "code": saved_answers.get(question_result["question_id"], ""),
            }
            for question_result in question_results
        ],
    }
    submitted_at = int(time.time())
    with workspace_store._connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        current = _assignment(connection, assignment_id, user["email"])
        if current["status"] == "submitted":
            stored = json.loads(current["result_json"] or "{}")
            return {
                "id": assignment_id,
                "status": "submitted",
                "total_score": stored.get("total_score", current["score"]),
                "submitted_at": current["submitted_at"],
            }
        cursor = connection.execute(
            """
            UPDATE assignments
            SET status = 'submitted', submitted_at = ?, score = ?, result_json = ?,
                submission_json = ?, updated_at = ?
            WHERE id = ? AND candidate_email = ? AND status = 'in_progress'
            """,
            (
                submitted_at,
                total_score,
                json.dumps(result_payload),
                json.dumps({"answers": saved_answers}),
                submitted_at,
                assignment_id,
                user["email"],
            ),
        )
        if cursor.rowcount != 1:
            raise HTTPException(status_code=409, detail="Submission state changed. Reload the assignment.")
    return {
        "id": assignment_id,
        "status": "submitted",
        "total_score": total_score,
        "submitted_at": submitted_at,
    }


@router.get("/submissions")
async def list_coding_submissions(user: dict = Depends(require_recruiter)):
    with workspace_store._connect() as connection:
        rows = connection.execute(
            """
            SELECT assignments.id, assignments.submitted_at, assignments.score,
                   users.name AS candidate_name, users.email AS candidate_email,
                   assessments.title AS assessment_title
            FROM assignments
            JOIN assessments ON assessments.id = assignments.assessment_id
            JOIN users ON users.email = assignments.candidate_email
            WHERE assessments.company_id = ? AND assignments.status = 'submitted'
            ORDER BY assignments.submitted_at DESC
            """,
            (user["company_id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@router.get("/submissions/{assignment_id}")
async def get_coding_submission(
    assignment_id: str, user: dict = Depends(require_recruiter)
):
    with workspace_store._connect() as connection:
        row = connection.execute(
            """
            SELECT assignments.result_json, assignments.score, assignments.submitted_at,
                   assignments.status, users.name AS candidate_name,
                   users.email AS candidate_email, assessments.id AS assessment_id,
                   assessments.title AS assessment_title
            FROM assignments
            JOIN assessments ON assessments.id = assignments.assessment_id
            JOIN users ON users.email = assignments.candidate_email
            WHERE assignments.id = ? AND assessments.company_id = ?
            """,
            (assignment_id, user["company_id"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Submission not found.")
    if row["status"] != "submitted" or not row["result_json"]:
        raise HTTPException(status_code=404, detail="Submission not found.")
    result = json.loads(row["result_json"])
    return {
        "id": assignment_id,
        "assessment_id": row["assessment_id"],
        "assessment_title": row["assessment_title"],
        "candidate_name": row["candidate_name"],
        "candidate_email": row["candidate_email"],
        "submitted_at": row["submitted_at"],
        "total_score": row["score"],
        "questions": result["question_results"],
    }
