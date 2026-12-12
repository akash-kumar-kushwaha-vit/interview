import json
import secrets
import sqlite3
import time
from typing import Any

from fastapi import HTTPException

from services import workspace_store
from services.code_runner_client import CodeRunnerClient, CodeRunnerUnavailable, normalize_output


MAX_QUESTIONS = 20
MAX_CASES_PER_QUESTION = 10
MAX_TOTAL_CASES = 100
MAX_TEXT_BYTES = 100_000
MAX_CODE_BYTES = 32_000
MAX_MARKS = 10_000


def _draft_state(
    connection: sqlite3.Connection, assessment_id: str
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    assessment_row = connection.execute(
        "SELECT * FROM assessments WHERE id = ?", (assessment_id,)
    ).fetchone()
    if not assessment_row:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    questions = []
    for question_row in connection.execute(
        "SELECT * FROM coding_questions WHERE assessment_id = ? ORDER BY position",
        (assessment_id,),
    ).fetchall():
        question = dict(question_row)
        question["constraints"] = question.pop("constraints_text")
        question["test_cases"] = [
            dict(case)
            for case in connection.execute(
                "SELECT * FROM coding_test_cases WHERE question_id = ? ORDER BY position",
                (question["id"],),
            ).fetchall()
        ]
        questions.append(question)
    return dict(assessment_row), questions


def _text_within_limit(value: str, field: str, maximum: int = MAX_TEXT_BYTES) -> None:
    if len(value.encode("utf-8")) > maximum:
        raise HTTPException(status_code=422, detail=f"{field} exceeds the {maximum}-byte limit.")


def validate_builder_payload(payload: dict[str, Any]) -> list[dict[str, Any]]:
    title = payload["title"].strip()
    if not title or len(title) > 200:
        raise HTTPException(status_code=422, detail="Assessment title is required (200 characters max).")
    if not 1 <= payload["duration_minutes"] <= 600:
        raise HTTPException(status_code=422, detail="Duration must be between 1 and 600 minutes.")
    _text_within_limit(payload["instructions"], "Instructions")

    questions = sorted(payload["questions"], key=lambda question: question["position"])
    if len(questions) > MAX_QUESTIONS:
        raise HTTPException(status_code=422, detail=f"An assessment may have at most {MAX_QUESTIONS} questions.")
    total_cases = 0
    for index, question in enumerate(questions):
        question["position"] = index
        question["title"] = question["title"].strip()
        if not question["title"] or not question["statement"].strip():
            raise HTTPException(status_code=422, detail=f"Question {index + 1} needs a title and problem statement.")
        if not 1 <= question["marks"] <= MAX_MARKS:
            raise HTTPException(status_code=422, detail=f"Question {index + 1} marks must be between 1 and {MAX_MARKS}.")
        for field in ("title", "statement", "input_format", "output_format", "constraints"):
            _text_within_limit(question[field], f"Question {index + 1} {field}")
        _text_within_limit(question["starter_code"], f"Question {index + 1} starter code", MAX_CODE_BYTES)
        _text_within_limit(question["reference_solution"], f"Question {index + 1} reference solution", MAX_CODE_BYTES)
        if len(question["test_cases"]) > MAX_CASES_PER_QUESTION:
            raise HTTPException(
                status_code=422,
                detail=f"Question {index + 1} may have at most {MAX_CASES_PER_QUESTION} test cases.",
            )
        total_cases += len(question["test_cases"])
        for case in question["test_cases"]:
            _text_within_limit(case["input_text"], f"Question {index + 1} test input")
            _text_within_limit(case["expected_output"], f"Question {index + 1} expected output")
    if total_cases > MAX_TOTAL_CASES:
        raise HTTPException(status_code=422, detail=f"An assessment may have at most {MAX_TOTAL_CASES} test cases.")
    return questions


def load_version_snapshot(
    connection: sqlite3.Connection, version_id: str
) -> dict[str, Any]:
    row = connection.execute(
        "SELECT snapshot_json FROM assessment_versions WHERE id = ?", (version_id,)
    ).fetchone()
    if not row:
        raise HTTPException(status_code=409, detail="This assignment has no valid published version.")
    try:
        return json.loads(row["snapshot_json"])
    except (ValueError, TypeError) as error:
        raise HTTPException(status_code=500, detail="The published assessment version is unreadable.") from error


def candidate_question(question: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": question["id"],
        "position": question["position"],
        "title": question["title"],
        "statement": question["statement"],
        "input_format": question["input_format"],
        "output_format": question["output_format"],
        "constraints": question["constraints"],
        "starter_code": question["starter_code"],
        "marks": question["marks"],
        "test_cases": [
            {
                "id": case["id"],
                "position": case["position"],
                "input_text": case["input_text"],
                "expected_output": case["expected_output"],
            }
            for case in question["test_cases"]
            if case["visibility"] == "sample"
        ],
    }


def score_test_results(
    snapshot: dict[str, Any], test_results: dict[str, list[dict[str, Any]]]
) -> tuple[float, list[dict[str, Any]]]:
    possible_total = 0
    awarded_total = 0.0
    question_results: list[dict[str, Any]] = []
    for question in snapshot["questions"]:
        hidden_cases = [
            case for case in question["test_cases"] if case["visibility"] == "hidden"
        ]
        results_by_case = {
            result["case_id"]: result
            for result in test_results[question["id"]]
        }
        passed = sum(
            1
            for case in hidden_cases
            if results_by_case[case["id"]]["status"] == "passed"
        )
        possible = len(hidden_cases)
        question_score = question["marks"] * passed / possible if possible else 0
        possible_total += question["marks"]
        awarded_total += question_score
        question_results.append(
            {
                "question_id": question["id"],
                "title": question["title"],
                "marks": question["marks"],
                "score": round(question_score, 2),
                "passed_hidden": passed,
                "total_hidden": possible,
                "tests": test_results[question["id"]],
            }
        )
    total_score = awarded_total / possible_total * 100 if possible_total else 0.0
    return round(total_score, 2), question_results


async def publish_assessment(assessment_id: str, company_id: str) -> dict[str, Any]:
    with workspace_store._connect() as connection:
        assessment = connection.execute(
            "SELECT * FROM assessments WHERE id = ? AND company_id = ?",
            (assessment_id, company_id),
        ).fetchone()
        if not assessment:
            raise HTTPException(status_code=404, detail="Assessment not found.")
        if assessment["status"] == "published" and assessment["current_version_id"]:
            return dict(assessment)
        if assessment["status"] != "draft":
            raise HTTPException(status_code=409, detail="Only a draft assessment can be published.")
        original_assessment, questions = _draft_state(connection, assessment_id)

    if not questions:
        raise HTTPException(status_code=422, detail="Add at least one coding question before publishing.")
    runner = CodeRunnerClient()
    for question_index, question in enumerate(questions, start=1):
        cases = question["test_cases"]
        samples = [case for case in cases if case["visibility"] == "sample"]
        hidden = [case for case in cases if case["visibility"] == "hidden"]
        if not samples or not hidden:
            raise HTTPException(
                status_code=422,
                detail=f"Question {question_index} needs at least one sample and one hidden test case.",
            )
        if not question["reference_solution"].strip():
            raise HTTPException(
                status_code=422,
                detail=f"Question {question_index} needs a recruiter-only reference solution.",
            )
        for case_index, case in enumerate(cases, start=1):
            try:
                result = await runner.execute(
                    question["reference_solution"], case["input_text"], timeout_ms=3000
                )
            except CodeRunnerUnavailable as error:
                raise HTTPException(
                    status_code=503,
                    detail={"status": "runner_unavailable", "message": str(error)},
                ) from error
            if result["status"] != "completed":
                raise HTTPException(
                    status_code=422,
                    detail={
                        "message": "Reference solution failed validation.",
                        "question": question_index,
                        "question_title": question["title"],
                        "case": case_index,
                        "visibility": case["visibility"],
                        "input": case["input_text"],
                        "expected_output": case["expected_output"],
                        "actual_output": result.get("stdout", ""),
                        "status": result["status"],
                        "stderr": result.get("stderr", ""),
                    },
                )
            actual = result.get("stdout", "")
            if normalize_output(actual) != normalize_output(case["expected_output"]):
                raise HTTPException(
                    status_code=422,
                    detail={
                        "message": "Reference solution output does not match the expected output.",
                        "question": question_index,
                        "question_title": question["title"],
                        "case": case_index,
                        "visibility": case["visibility"],
                        "input": case["input_text"],
                        "expected_output": case["expected_output"],
                        "actual_output": actual,
                    },
                )

    snapshot = {
        "assessment_id": assessment_id,
        "title": assessment["title"],
        "instructions": assessment["instructions"],
        "duration_minutes": assessment["duration_minutes"],
        "language": assessment["language"],
        "questions": questions,
    }
    now = int(time.time())
    version_id = secrets.token_urlsafe(16)
    with workspace_store._connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        current, current_questions = _draft_state(connection, assessment_id)
        if (
            current["company_id"] != company_id
            or current["status"] != "draft"
            or current != original_assessment
            or current_questions != questions
        ):
            raise HTTPException(status_code=409, detail="Assessment changed while it was being validated. Reload and retry.")
        version_number = connection.execute(
            "SELECT COALESCE(MAX(version_number), 0) + 1 FROM assessment_versions WHERE assessment_id = ?",
            (assessment_id,),
        ).fetchone()[0]
        connection.execute(
            """
            INSERT INTO assessment_versions (id, assessment_id, version_number, snapshot_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (version_id, assessment_id, version_number, json.dumps(snapshot), now),
        )
        connection.execute(
            """
            UPDATE assessments
            SET status = 'published', current_version_id = ?, updated_at = ?
            WHERE id = ? AND company_id = ?
            """,
            (version_id, now, assessment_id, company_id),
        )
        published = connection.execute(
            """
            SELECT id, title, description, status, duration_minutes, created_at, updated_at,
                   instructions, language, current_version_id
            FROM assessments WHERE id = ?
            """,
            (assessment_id,),
        ).fetchone()
    return dict(published)
