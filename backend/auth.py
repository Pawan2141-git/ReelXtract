"""Authentication router, JWT helpers, bcrypt hashing, and rate limiting for ReelXtract."""

from __future__ import annotations

import os
import re
import sqlite3
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, Field

from backend.database import Database

SECRET_KEY = os.environ.get("REELXTRACT_JWT_SECRET") or os.environ.get(
    "JWT_SECRET", "reelxtract-dev-secret-change-in-production"
)
ALGORITHM = "HS256"
EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PASSWORD_LETTER_RE = re.compile(r"[A-Za-z]")
PASSWORD_DIGIT_RE = re.compile(r"\d")

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)
router = APIRouter(prefix="/api/auth", tags=["auth"])

# Shared database instance wired from app.py (or lazy fallback)
_db_instance: Database | None = None

# In-memory sliding window rate limiter: max 5 login attempts per 60s per IP
LOGIN_RATE_LIMIT = 5
LOGIN_WINDOW_SECONDS = 60.0
_login_attempts: dict[str, list[float]] = defaultdict(list)


def set_auth_db(db: Database) -> None:
    """Bind the shared Database instance for auth routes."""
    global _db_instance
    _db_instance = db


def _get_db() -> Database:
    global _db_instance
    if _db_instance is None:
        _db_instance = Database()
    return _db_instance


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    remember_me: bool = True


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)
    remember_me: bool = False


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    return pwd_context.verify(plain_password, password_hash)


def create_access_token(user_id: int, email: str, remember_me: bool = False) -> str:
    """Create a signed HS256 JWT (24h default, 7 days when remember_me is True)."""
    expires_delta = timedelta(days=7) if remember_me else timedelta(hours=24)
    expire = datetime.now(timezone.utc) + expires_delta
    payload = {
        "sub": str(user_id),
        "email": email,
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def _check_rate_limit(client_ip: str) -> None:
    now = time.monotonic()
    window_start = now - LOGIN_WINDOW_SECONDS
    recent = [ts for ts in _login_attempts[client_ip] if ts > window_start]
    if len(recent) >= LOGIN_RATE_LIMIT:
        _login_attempts[client_ip] = recent
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts. Please wait a minute and try again.",
        )
    recent.append(now)
    _login_attempts[client_ip] = recent


def _validate_password_strength(password: str) -> None:
    if len(password) < 8 or not PASSWORD_LETTER_RE.search(password) or not PASSWORD_DIGIT_RE.search(password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters and include a letter and a number.",
        )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    """FastAPI dependency validating a Bearer JWT and returning the authenticated user."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        sub = payload.get("sub")
        if sub is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token.")
        user_id = int(sub)
    except (JWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    user = _get_db().get_auth_user_by_id(user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest) -> dict[str, Any]:
    """Register a new user in SQLite `users` table and return a signed JWT."""
    clean_name = payload.name.strip()
    clean_email = payload.email.strip().lower()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Please enter your full name.")
    if not EMAIL_REGEX.match(clean_email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    _validate_password_strength(payload.password)

    db = _get_db()
    if db.get_auth_user_by_email(clean_email) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    pw_hash = hash_password(payload.password)
    try:
        user = db.create_auth_user(clean_name, clean_email, pw_hash)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    token = create_access_token(user["id"], user["email"], remember_me=payload.remember_me)
    db.log("INFO", f"Registered auth user {user['email']}")
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user["id"], "name": user["name"], "email": user["email"]},
    }


@router.post("/login")
async def login(payload: LoginRequest, request: Request) -> dict[str, Any]:
    """Authenticate a user with rate limiting and generic error messaging."""
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(client_ip)

    clean_email = payload.email.strip().lower()
    db = _get_db()
    user = db.get_auth_user_by_email(clean_email)
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(user["id"], user["email"], remember_me=payload.remember_me)
    db.log("INFO", f"User logged in: {user['email']}")
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user["id"], "name": user["name"], "email": user["email"]},
    }


@router.get("/me")
async def get_me(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Return the authenticated user's profile."""
    return {
        "id": current_user["id"],
        "name": current_user["name"],
        "email": current_user["email"],
        "created_at": current_user["created_at"],
    }
