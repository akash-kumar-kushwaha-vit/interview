import json
import re
import secrets
import sqlite3
import time

from fastapi import APIRouter, Depends, HTTPException

from models.schemas import (
    AssessmentCreateRequest,
    AssessmentUpdateRequest,
    AssignmentCreateRequest,
    AssignmentSubmissionRequest,
    CompanyRequest,
    InvitationRequest,
)
from routes.auth import get_current_user, require_candidate, require_recruiter
from services import coding_assessment_service, workspace_store

router = APIRouter()


@router.post("/companies")
async def create_company(
    request: CompanyRequest, user: dict = Depends(get_current_user)
):
    name = request.name.strip()
    if not name or len(name) > 120:
        raise HTTPException(status_code=422, detail="Company name must be between 1 and 120 characters.")
    try:
        return workspace_store.create_company(user["email"], name)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))


@router.post("/companies/invitations")
async def invite_company_member(user: dict = Depends(require_recruiter)):
    token = workspace_store.create_invitation(user["email"], user["company_id"])
    return {"token": token, "expires_in_seconds": 7 * 24 * 60 * 60}


@router.post("/companies/join")
async def join_company(
    request: InvitationRequest, user: dict = Depends(require_candidate)
):
    try:
        return workspace_store.accept_invitation(user["email"], request.token)
    except ValueError as error:
        raise HTTPException(status_code=403, detail=str(error))


@router.get("/assessments")
async def list_assessments(user: dict = Depends(require_recruiter)):
    with workspace_store._connect() as connection:
        rows = connection.execute(
            """
            SELECT id, title, description, status, duration_minutes, created_at, updated_at,
                   current_version_id IS NOT NULL AS coding_enabled
            FROM assessments WHERE company_id = ? ORDER BY updated_at DESC
            """,
            (user["company_id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@router.post("/assessments", status_code=201)
async def create_assessment(
    request: AssessmentCreateRequest, user: dict = Depends(require_recruiter)
):
    title = request.title.strip()
    description = request.description.strip()
    if not title or len(title) > 200:
        raise HTTPException(status_code=422, detail="Assessment title is required (200 characters max).")
    if not description or len(description) > 10_000:
        raise HTTPException(status_code=422, detail="Assessment description is required (10,000 characters max).")
    if request.duration_minutes is not None and not 1 <= request.duration_minutes <= 600:
        raise HTTPException(status_code=422, detail="Duration must be between 1 and 600 minutes.")
    assessment_id = secrets.token_urlsafe(16)
    now = int(time.time())
    with workspace_store._connect() as connection:
        connection.execute(
            """
            INSERT INTO assessments
                (id, company_id, title, description, status, duration_minutes, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'draft', ?, ?, ?)
            """,
            (
                assessment_id,
                user["company_id"],
                title,
                description,
                request.duration_minutes,
                now,
                now,
            ),
        )
        row = connection.execute(
            """
            SELECT id, title, description, status, duration_minutes, created_at, updated_at,
                   current_version_id IS NOT NULL AS coding_enabled
            FROM assessments WHERE id = ?
            """,
            (assessment_id,),
        ).fetchone()
    return dict(row)


@router.get("/assessments/{assessment_id}")
async def get_assessment(
    assessment_id: str, user: dict = Depends(require_recruiter)
):
    with workspace_store._connect() as connection:
        row = connection.execute(
            """
            SELECT id, title, description, status, duration_minutes, created_at, updated_at,
                   current_version_id IS NOT NULL AS coding_enabled
            FROM assessments WHERE id = ? AND company_id = ?
            """,
            (assessment_id, user["company_id"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    return dict(row)


@router.patch("/assessments/{assessment_id}")
async def update_assessment(
    assessment_id: str,
    request: AssessmentUpdateRequest,
    user: dict = Depends(require_recruiter),
):
    changes = request.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Provide at least one field to update.")
    if "title" in changes:
        changes["title"] = changes["title"].strip()
        if not changes["title"] or len(changes["title"]) > 200:
            raise HTTPException(status_code=422, detail="Assessment title is required (200 characters max).")
    if "description" in changes:
        changes["description"] = changes["description"].strip()
        if not changes["description"] or len(changes["description"]) > 10_000:
            raise HTTPException(status_code=422, detail="Assessment description is required (10,000 characters max).")
    if "duration_minutes" in changes and changes["duration_minutes"] is not None:
        if not 1 <= changes["duration_minutes"] <= 600:
            raise HTTPException(status_code=422, detail="Duration must be between 1 and 600 minutes.")
    allowed = {"title", "description", "duration_minutes"}
    if not set(changes).issubset(allowed):
        raise HTTPException(status_code=422, detail="Unsupported assessment field.")
    assignments = ", ".join(f"{field} = ?" for field in changes)
    values = list(changes.values()) + [int(time.time()), assessment_id, user["company_id"]]
    with workspace_store._connect() as connection:
        existing = connection.execute(
            "SELECT status FROM assessments WHERE id = ? AND company_id = ?",
            (assessment_id, user["company_id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Assessment not found.")
        if existing["status"] != "draft":
            raise HTTPException(status_code=409, detail="Published assessments cannot be edited.")
        cursor = connection.execute(
            f"UPDATE assessments SET {assignments}, updated_at = ? WHERE id = ? AND company_id = ?",
            values,
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Assessment not found.")
        row = connection.execute(
            """
            SELECT id, title, description, status, duration_minutes, created_at, updated_at
            FROM assessments WHERE id = ?
            """,
            (assessment_id,),
        ).fetchone()
    return dict(row)


@router.post("/assessments/{assessment_id}/publish")
async def publish_assessment(
    assessment_id: str, user: dict = Depends(require_recruiter)
):
    return await coding_assessment_service.publish_assessment(
        assessment_id, user["company_id"]
    )


@router.post("/assessments/{assessment_id}/assignments", status_code=201)
async def assign_assessment(
    assessment_id: str,
    request: AssignmentCreateRequest,
    user: dict = Depends(require_recruiter),
):
    candidate_email = request.candidate_email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", candidate_email):
        raise HTTPException(status_code=422, detail="Enter a valid candidate email.")
    assignment_id = secrets.token_urlsafe(16)
    now = int(time.time())
    with workspace_store._connect() as connection:
        assessment = connection.execute(
            "SELECT status, current_version_id FROM assessments WHERE id = ? AND company_id = ?",
            (assessment_id, user["company_id"]),
        ).fetchone()
        candidate = connection.execute(
            "SELECT role FROM users WHERE email = ?", (candidate_email,)
        ).fetchone()
        if not assessment:
            raise HTTPException(status_code=404, detail="Assessment not found.")
        if assessment["status"] != "published":
            raise HTTPException(status_code=409, detail="Publish the assessment before assigning it.")
        if not assessment["current_version_id"]:
            raise HTTPException(status_code=409, detail="Publish and validate this coding assessment before assigning it.")
        if not candidate or candidate["role"] != "candidate":
            raise HTTPException(status_code=404, detail="Candidate account not found.")
        try:
            connection.execute(
                """
                INSERT INTO assignments
                    (id, assessment_id, candidate_email, status, version_id, created_at, updated_at)
                VALUES (?, ?, ?, 'assigned', ?, ?, ?)
                """,
                (
                    assignment_id,
                    assessment_id,
                    candidate_email,
                    assessment["current_version_id"],
                    now,
                    now,
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail="This candidate is already assigned this assessment.")
    return {"id": assignment_id, "status": "assigned"}


@router.get("/assignments")
async def list_assignments(user: dict = Depends(require_candidate)):
    with workspace_store._connect() as connection:
        rows = connection.execute(
            """
            SELECT assignments.id, assignments.status, assignments.created_at,
                   assignments.version_id IS NOT NULL AS coding_enabled,
                   assessments.id AS assessment_id, assessments.title,
                   assessments.description, assessments.duration_minutes,
                   companies.name AS company
            FROM assignments
            JOIN assessments ON assessments.id = assignments.assessment_id
            JOIN companies ON companies.id = assessments.company_id
            WHERE assignments.candidate_email = ?
            ORDER BY assignments.created_at DESC
            """,
            (user["email"],),
        ).fetchall()
    return [dict(row) for row in rows]


@router.get("/assignments/{assignment_id}")
async def get_assignment(
    assignment_id: str, user: dict = Depends(require_candidate)
):
    with workspace_store._connect() as connection:
        row = connection.execute(
            """
            SELECT assignments.id, assignments.status, assignments.created_at,
                   assignments.version_id IS NOT NULL AS coding_enabled,
                   assessments.id AS assessment_id, assessments.title,
                   assessments.description, assessments.duration_minutes,
                   companies.name AS company
            FROM assignments
            JOIN assessments ON assessments.id = assignments.assessment_id
            JOIN companies ON companies.id = assessments.company_id
            WHERE assignments.id = ? AND assignments.candidate_email = ?
            """,
            (assignment_id, user["email"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    return dict(row)


@router.post("/assignments/{assignment_id}/start")
async def start_assignment(
    assignment_id: str, user: dict = Depends(require_candidate)
):
    with workspace_store._connect() as connection:
        assignment = connection.execute(
            "SELECT version_id FROM assignments WHERE id = ? AND candidate_email = ?",
            (assignment_id, user["email"]),
        ).fetchone()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    if assignment["version_id"]:
        from routes.coding_assessments import start_coding_assignment

        return await start_coding_assignment(assignment_id, user)
    now = int(time.time())
    with workspace_store._connect() as connection:
        row = connection.execute(
            "SELECT status FROM assignments WHERE id = ? AND candidate_email = ?",
            (assignment_id, user["email"]),
        ).fetchone()
        if row["status"] == "submitted":
            raise HTTPException(status_code=409, detail="This assignment has already been submitted.")
        connection.execute(
            "UPDATE assignments SET status = 'in_progress', updated_at = ? "
            "WHERE id = ? AND candidate_email = ?",
            (now, assignment_id, user["email"]),
        )
    return {"id": assignment_id, "status": "in_progress"}


@router.post("/assignments/{assignment_id}/submit")
async def submit_assignment(
    assignment_id: str,
    request: AssignmentSubmissionRequest,
    user: dict = Depends(require_candidate),
):
    with workspace_store._connect() as connection:
        assignment = connection.execute(
            "SELECT version_id FROM assignments WHERE id = ? AND candidate_email = ?",
            (assignment_id, user["email"]),
        ).fetchone()
        if not assignment:
            raise HTTPException(status_code=404, detail="Assignment not found.")
        if assignment["version_id"]:
            raise HTTPException(
                status_code=409,
                detail="Coding assessments must be submitted through the coding workspace.",
            )
        cursor = connection.execute(
            """
            UPDATE assignments SET status = 'submitted', submission_json = ?, updated_at = ?
            WHERE id = ? AND candidate_email = ? AND status = 'in_progress'
            """,
            (
                json.dumps(request.submission) if request.submission is not None else None,
                int(time.time()),
                assignment_id,
                user["email"],
            ),
        )
        if cursor.rowcount == 0:
            exists = connection.execute(
                "SELECT 1 FROM assignments WHERE id = ? AND candidate_email = ?",
                (assignment_id, user["email"]),
            ).fetchone()
            if not exists:
                raise HTTPException(status_code=404, detail="Assignment not found.")
            raise HTTPException(status_code=409, detail="Start the assignment before submitting it.")
    return {"id": assignment_id, "status": "submitted"}


@router.get("/assignments/{assignment_id}/submission")
async def get_assignment_submission(
    assignment_id: str, user: dict = Depends(require_candidate)
):
    with workspace_store._connect() as connection:
        row = connection.execute(
            """
            SELECT assignments.id, assignments.status, assignments.submission_json, assessments.title,
                   assessments.description, companies.name AS company
            FROM assignments
            JOIN assessments ON assessments.id = assignments.assessment_id
            JOIN companies ON companies.id = assessments.company_id
            WHERE assignments.id = ? AND assignments.candidate_email = ?
            """,
            (assignment_id, user["email"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    if row["status"] != "submitted":
        raise HTTPException(status_code=409, detail="There is no submission to view yet.")
    submission = dict(row)
    raw_submission = submission.pop("submission_json")
    submission["submission"] = json.loads(raw_submission) if raw_submission else None
    return submission
