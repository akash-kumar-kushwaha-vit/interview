import base64
import hashlib
import hmac
import json
import os
import re
import sqlite3
import time
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from models.schemas import (
    AuthRequest,
    PasswordAuthRequest,
    RegisterRequest,
    SaveSessionRequest,
)
from services import workspace_store

router = APIRouter()
USER_DB_DIR = "./db_data/users"
bearer_scheme = HTTPBearer(auto_error=False)
DEFAULT_GOOGLE_CLIENT_ID = (
    "680084462648-qaotu4g5h8io3helueo15l4ks1gque44.apps.googleusercontent.com"
)

workspace_store.initialize_database()


def _b64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * ((4 - len(value) % 4) % 4))


def _create_access_token(email: str) -> str:
    payload = _b64url_encode(
        json.dumps({"sub": email, "exp": int(time.time()) + 12 * 60 * 60}).encode()
    )
    signature = hmac.new(
        workspace_store.signing_secret(), payload.encode("ascii"), hashlib.sha256
    ).digest()
    return f"{payload}.{_b64url_encode(signature)}"


def _token_email(token: str) -> Optional[str]:
    try:
        payload_part, signature_part = token.split(".", 1)
        expected = hmac.new(
            workspace_store.signing_secret(), payload_part.encode("ascii"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(expected, _b64url_decode(signature_part)):
            return None
        payload = json.loads(_b64url_decode(payload_part))
        email = payload.get("sub")
        if not isinstance(email, str) or payload.get("exp", 0) < int(time.time()):
            return None
        return email.lower()
    except (ValueError, TypeError, json.JSONDecodeError):
        return None


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict:
    email = _token_email(credentials.credentials) if credentials else None
    user = workspace_store.get_user(email) if email else None
    if not user:
        raise HTTPException(status_code=401, detail="A valid sign-in is required.")
    return user


async def require_recruiter(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "recruiter" or not user["company_id"]:
        raise HTTPException(status_code=403, detail="Company workspace access is required.")
    return user


async def require_candidate(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "candidate":
        raise HTTPException(status_code=403, detail="Candidate workspace access is required.")
    return user


def _email_is_valid(email: str) -> bool:
    return bool(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email.strip()))


def _password_hash(password: str, salt: Optional[bytes] = None) -> tuple[str, str]:
    salt = salt or os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000)
    return salt.hex(), digest.hex()


def _auth_response(user: dict) -> dict:
    return {
        "status": "success",
        "access_token": _create_access_token(user["email"]),
        "user": user,
    }


def get_user_dir(email: str) -> str:
    safe_email = re.sub(r"[^a-zA-Z0-9_-]", "_", email)
    user_path = os.path.join(USER_DB_DIR, safe_email)
    os.makedirs(user_path, exist_ok=True)
    return user_path


@router.post("/register")
async def register(request: RegisterRequest):
    email = request.email.strip().lower()
    name = request.name.strip()
    if not _email_is_valid(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    if not name or len(name) > 120:
        raise HTTPException(status_code=422, detail="Enter your name.")
    if len(request.password) < 10:
        raise HTTPException(status_code=422, detail="Password must be at least 10 characters.")
    salt, password_hash = _password_hash(request.password)
    try:
        user = workspace_store.create_user(email, name, salt, password_hash)
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="An account already exists for this email.")
    with open(os.path.join(get_user_dir(email), "profile.json"), "w", encoding="utf-8") as file:
        json.dump({"email": email, "name": name, "picture": ""}, file, indent=2)
    return _auth_response(user)


@router.post("/login")
async def password_login(request: PasswordAuthRequest):
    email = request.email.strip().lower()
    if not _email_is_valid(email):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    user = workspace_store.get_user(email)
    credentials = workspace_store.password_credentials(email)
    if not user or not credentials or not credentials["password_salt"]:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    salt, expected_hash = _password_hash(
        request.password, bytes.fromhex(credentials["password_salt"])
    )
    if not hmac.compare_digest(expected_hash, credentials["password_hash"]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return _auth_response(user)


@router.post("/google-login")
async def google_login(request: AuthRequest):
    client_id = os.getenv("GOOGLE_CLIENT_ID", DEFAULT_GOOGLE_CLIENT_ID)
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": request.credential},
            )
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError):
        raise HTTPException(status_code=401, detail="Google sign-in could not be verified.")
    if payload.get("aud") != client_id or payload.get("email_verified") not in (True, "true"):
        raise HTTPException(status_code=401, detail="Google sign-in could not be verified.")
    email = str(payload.get("email", "")).strip().lower()
    if not _email_is_valid(email):
        raise HTTPException(status_code=401, detail="Google account does not contain a valid email.")

    profile = {
        "email": email,
        "name": payload.get("name") or payload.get("given_name") or "User",
        "picture": payload.get("picture", ""),
        "given_name": payload.get("given_name", ""),
    }
    user = workspace_store.update_google_user(email, profile["name"], profile["picture"])
    user_dir = get_user_dir(email)
    with open(os.path.join(user_dir, "profile.json"), "w", encoding="utf-8") as file:
        json.dump(profile, file, indent=2)
    return _auth_response(user)


@router.get("/me")
async def get_me(user: dict = Depends(get_current_user)):
    return user


@router.get("/history/{email}")
async def get_user_history(email: str, user: dict = Depends(get_current_user)):
    if email.strip().lower() != user["email"]:
        raise HTTPException(status_code=403, detail="You can only access your own interview history.")
    user_dir = get_user_dir(user["email"])
    history_path = os.path.join(user_dir, "sessions.json")
    if not os.path.exists(history_path):
        return []
    try:
        with open(history_path, "r", encoding="utf-8") as file:
            history = json.load(file)
        if not isinstance(history, list):
            raise HTTPException(status_code=500, detail="Interview history has an invalid format.")
        return history
    except (OSError, ValueError):
        raise HTTPException(status_code=500, detail="Unable to load interview history.")


@router.post("/save-session")
async def save_session(
    request: SaveSessionRequest, user: dict = Depends(get_current_user)
):
    if request.user_email.strip().lower() != user["email"]:
        raise HTTPException(status_code=403, detail="You can only save your own interview session.")
    user_dir = get_user_dir(user["email"])
    history_path = os.path.join(user_dir, "sessions.json")
    sessions = []
    if os.path.exists(history_path):
        try:
            with open(history_path, "r", encoding="utf-8") as file:
                sessions = json.load(file)
        except (OSError, ValueError):
            raise HTTPException(status_code=500, detail="Unable to read existing interview history.")
    if not isinstance(sessions, list):
        raise HTTPException(status_code=500, detail="Interview history has an invalid format.")

    session_record = {
        "id": f"sess_{int(time.time() * 1000)}",
        "timestamp": time.time(),
        "session_type": request.session_type,
        "history": [message.model_dump() for message in request.history],
        "critiques": request.critiques,
        "results": request.results,
        "report": request.report,
    }
    sessions.append(session_record)
    with open(history_path, "w", encoding="utf-8") as file:
        json.dump(sessions, file, indent=2)
    try:
        from modules.rag.vector_store import VectorStore

        vector_db = VectorStore(collection_name=get_collection_name(user["email"]))
        vector_db.add_document(
            doc_id=f"past_session_{session_record['id']}",
            text=f"Historical performance summary ({request.session_type} round):\n"
            f"{request.report or 'Interview session completed.'}",
            metadata={"source": "past_session", "type": "history_rag"},
        )
    except Exception as error:
        print(f"Failed to index session summary into user RAG: {error}")
    return {"status": "success", "session_id": session_record["id"]}


def get_collection_name(email: str) -> str:
    if not email:
        return "interview_data"
    clean = re.sub(r"[^a-zA-Z0-9_-]", "_", email)
    return f"user_{clean}"[:63]
