import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Generator, Optional


BACKEND_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BACKEND_DIR / "db_data"
DATABASE_PATH = DATA_DIR / "workspaces.sqlite3"
SECRET_PATH = DATA_DIR / ".workspace_auth_secret"


@contextmanager
def _connect() -> Generator[sqlite3.Connection, None, None]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    with _connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS companies (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_by TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS users (
                email TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                picture TEXT NOT NULL DEFAULT '',
                role TEXT NOT NULL DEFAULT 'candidate'
                    CHECK (role IN ('candidate', 'recruiter')),
                company_id TEXT REFERENCES companies(id),
                password_salt TEXT,
                password_hash TEXT,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS assessments (
                id TEXT PRIMARY KEY,
                company_id TEXT NOT NULL REFERENCES companies(id),
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'published')),
                duration_minutes INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS assignments (
                id TEXT PRIMARY KEY,
                assessment_id TEXT NOT NULL REFERENCES assessments(id),
                candidate_email TEXT NOT NULL REFERENCES users(email),
                status TEXT NOT NULL DEFAULT 'assigned'
                    CHECK (status IN ('assigned', 'in_progress', 'submitted')),
                submission_json TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                UNIQUE (assessment_id, candidate_email)
            );
            CREATE TABLE IF NOT EXISTS company_invitations (
                token_hash TEXT PRIMARY KEY,
                company_id TEXT NOT NULL REFERENCES companies(id),
                expires_at INTEGER NOT NULL,
                created_by TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS assessment_versions (
                id TEXT PRIMARY KEY,
                assessment_id TEXT NOT NULL REFERENCES assessments(id),
                version_number INTEGER NOT NULL,
                snapshot_json TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                UNIQUE (assessment_id, version_number)
            );
            CREATE TABLE IF NOT EXISTS coding_questions (
                id TEXT PRIMARY KEY,
                assessment_id TEXT NOT NULL REFERENCES assessments(id),
                position INTEGER NOT NULL,
                title TEXT NOT NULL,
                statement TEXT NOT NULL,
                input_format TEXT NOT NULL,
                output_format TEXT NOT NULL,
                constraints_text TEXT NOT NULL,
                starter_code TEXT NOT NULL,
                reference_solution TEXT NOT NULL,
                marks INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS coding_test_cases (
                id TEXT PRIMARY KEY,
                question_id TEXT NOT NULL REFERENCES coding_questions(id) ON DELETE CASCADE,
                position INTEGER NOT NULL,
                visibility TEXT NOT NULL CHECK (visibility IN ('sample', 'hidden')),
                input_text TEXT NOT NULL,
                expected_output TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS coding_answers (
                assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
                question_id TEXT NOT NULL,
                code TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (assignment_id, question_id)
            );
            CREATE INDEX IF NOT EXISTS idx_assessments_company
                ON assessments(company_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_assignments_candidate
                ON assignments(candidate_email, created_at);
            CREATE INDEX IF NOT EXISTS idx_questions_assessment
                ON coding_questions(assessment_id, position);
            CREATE INDEX IF NOT EXISTS idx_test_cases_question
                ON coding_test_cases(question_id, position);
            """
        )
        _ensure_column(connection, "assessments", "instructions", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(connection, "assessments", "language", "TEXT NOT NULL DEFAULT 'python'")
        _ensure_column(connection, "assessments", "current_version_id", "TEXT")
        _ensure_column(connection, "assignments", "version_id", "TEXT")
        _ensure_column(connection, "assignments", "started_at", "INTEGER")
        _ensure_column(connection, "assignments", "expires_at", "INTEGER")
        _ensure_column(connection, "assignments", "submitted_at", "INTEGER")
        _ensure_column(connection, "assignments", "score", "REAL")
        _ensure_column(connection, "assignments", "result_json", "TEXT")
        assignment_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(assignments)")
        }
        if "submission_json" not in assignment_columns:
            connection.execute("ALTER TABLE assignments ADD COLUMN submission_json TEXT")

    _migrate_existing_profiles()
    _get_signing_secret()


def _ensure_column(
    connection: sqlite3.Connection, table: str, column: str, definition: str
) -> None:
    columns = {row["name"] for row in connection.execute(f"PRAGMA table_info({table})")}
    if column not in columns:
        connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def _migrate_existing_profiles() -> None:
    users_dir = DATA_DIR / "users"
    if not users_dir.exists():
        return
    with _connect() as connection:
        for profile_path in users_dir.glob("*/profile.json"):
            try:
                profile = json.loads(profile_path.read_text(encoding="utf-8"))
                email = str(profile.get("email", "")).strip().lower()
                if not email or "@" not in email:
                    raise ValueError("Account profile does not contain a valid email address.")
                connection.execute(
                    """
                    INSERT OR IGNORE INTO users (email, name, picture, role, created_at)
                    VALUES (?, ?, ?, 'candidate', ?)
                    """,
                    (
                        email,
                        str(profile.get("name") or "User"),
                        str(profile.get("picture") or ""),
                        int(time.time()),
                    ),
                )
            except (OSError, ValueError, TypeError, AttributeError) as error:
                raise RuntimeError(f"Unable to migrate existing account profile: {profile_path}") from error


def _get_signing_secret() -> bytes:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    try:
        secret = SECRET_PATH.read_bytes()
    except FileNotFoundError:
        secret = secrets.token_bytes(32)
        try:
            descriptor = os.open(str(SECRET_PATH), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            secret = SECRET_PATH.read_bytes()
        else:
            with os.fdopen(descriptor, "wb") as secret_file:
                secret_file.write(secret)
    if len(secret) < 32:
        raise RuntimeError(f"Workspace signing key is invalid: {SECRET_PATH}")
    return secret


def signing_secret() -> bytes:
    return _get_signing_secret()


def get_user(email: str) -> Optional[dict]:
    with _connect() as connection:
        row = connection.execute(
            """
            SELECT users.email, users.name, users.picture, users.role, users.company_id,
                   companies.name AS company_name
            FROM users LEFT JOIN companies ON companies.id = users.company_id
            WHERE users.email = ?
            """,
            (email.lower(),),
        ).fetchone()
    return dict(row) if row else None


def create_user(email: str, name: str, password_salt: str, password_hash: str) -> dict:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO users (email, name, role, password_salt, password_hash, created_at)
            VALUES (?, ?, 'candidate', ?, ?, ?)
            """,
            (email.lower(), name, password_salt, password_hash, int(time.time())),
        )
    return get_user(email)


def update_google_user(email: str, name: str, picture: str) -> dict:
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO users (email, name, picture, role, created_at)
            VALUES (?, ?, ?, 'candidate', ?)
            ON CONFLICT(email) DO UPDATE SET name = excluded.name, picture = excluded.picture
            """,
            (email.lower(), name, picture, int(time.time())),
        )
    return get_user(email)


def password_credentials(email: str) -> Optional[dict]:
    with _connect() as connection:
        row = connection.execute(
            "SELECT password_salt, password_hash FROM users WHERE email = ?",
            (email.lower(),),
        ).fetchone()
    return dict(row) if row else None


def create_company(email: str, name: str) -> dict:
    company_id = secrets.token_urlsafe(16)
    with _connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        user = connection.execute(
            "SELECT role, company_id FROM users WHERE email = ?", (email.lower(),)
        ).fetchone()
        if not user:
            raise ValueError("Account not found.")
        if user["role"] == "recruiter" and user["company_id"]:
            raise ValueError("This account already belongs to a company.")
        connection.execute(
            "INSERT INTO companies (id, name, created_by, created_at) VALUES (?, ?, ?, ?)",
            (company_id, name, email.lower(), int(time.time())),
        )
        connection.execute(
            "UPDATE users SET role = 'recruiter', company_id = ? WHERE email = ?",
            (company_id, email.lower()),
        )
    return get_user(email)


def create_invitation(email: str, company_id: str) -> str:
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    with _connect() as connection:
        connection.execute(
            """
            INSERT INTO company_invitations (token_hash, company_id, expires_at, created_by, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (hashlib.sha256(token.encode()).hexdigest(), company_id, now + 7 * 24 * 60 * 60, email, now),
        )
    return token


def accept_invitation(email: str, token: str) -> dict:
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    with _connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        invitation = connection.execute(
            "SELECT company_id, expires_at FROM company_invitations WHERE token_hash = ?",
            (token_hash,),
        ).fetchone()
        user = connection.execute(
            "SELECT role, company_id FROM users WHERE email = ?", (email.lower(),)
        ).fetchone()
        if not invitation or invitation["expires_at"] < int(time.time()):
            raise ValueError("Invitation is invalid or expired.")
        if not user or (user["role"] == "recruiter" and user["company_id"]):
            raise ValueError("This account cannot join another company.")
        connection.execute(
            "UPDATE users SET role = 'recruiter', company_id = ? WHERE email = ?",
            (invitation["company_id"], email.lower()),
        )
        connection.execute("DELETE FROM company_invitations WHERE token_hash = ?", (token_hash,))
    return get_user(email)
