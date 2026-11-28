"""
Security and cryptographic token utilities for Inclusia.
Uses PBKDF2-HMAC-SHA256 for secure password hashing and PyJWT for signed tokens.
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
import jwt

from app.core.config import settings

# PBKDF2 configuration: 100,000 iterations of SHA-256 with a 16-byte random salt
ITERATIONS = 100_000
HASH_NAME = "sha256"


def get_password_hash(password: str) -> str:
    """Generate a salted PBKDF2 hash for a plaintext password."""
    salt = secrets.token_hex(16)
    pw_hash = hashlib.pbkdf2_hmac(
        HASH_NAME,
        password.encode("utf-8"),
        salt.encode("utf-8"),
        ITERATIONS,
    ).hex()
    return f"{salt}:{pw_hash}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify that a plaintext password matches the stored salted hash."""
    try:
        parts = hashed_password.split(":")
        if len(parts) != 2:
            return False
        salt, expected_hash = parts[0], parts[1]
        actual_hash = hashlib.pbkdf2_hmac(
            HASH_NAME,
            plain_password.encode("utf-8"),
            salt.encode("utf-8"),
            ITERATIONS,
        ).hex()
        return secrets.compare_digest(actual_hash, expected_hash)
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Generate a signed JWT access token containing subject, role, and claims."""
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "iat": now})
    encoded_jwt = jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """
    Decode and validate a JWT access token.
    Checks the primary JWT_SECRET_KEY first; if invalid and SUPABASE_JWT_SECRET
    is configured, also attempts validation against Supabase's signing secret.
    """
    # 1. Try application primary secret
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except jwt.PyJWTError:
        pass

    # 2. Try Supabase JWT secret if configured
    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
            return payload
        except jwt.PyJWTError:
            pass

    return None


# ---------------------------------------------------------------------------
# Short-lived, single-use WebSocket tickets
# Prevents exposure of long-lived JWTs in WebSocket query URLs or server logs
# ---------------------------------------------------------------------------
_ws_tickets: Dict[str, Dict[str, Any]] = {}


def create_ws_ticket(user_id: int, role: str, classroom_id: Optional[str] = None, ttl_seconds: int = 60) -> str:
    """Generate a short-lived (default 60s), single-use WebSocket ticket."""
    now = datetime.now(timezone.utc).timestamp()
    # Housekeeping: prune expired tickets
    expired = [k for k, v in _ws_tickets.items() if v["expires_at"] < now]
    for k in expired:
        _ws_tickets.pop(k, None)

    ticket = secrets.token_urlsafe(32)
    _ws_tickets[ticket] = {
        "user_id": user_id,
        "role": role,
        "classroom_id": classroom_id,
        "expires_at": now + ttl_seconds,
    }
    return ticket


def consume_ws_ticket(ticket: str) -> Optional[Dict[str, Any]]:
    """Validate and immediately consume (single-use) a WebSocket ticket."""
    if not ticket:
        return None
    now = datetime.now(timezone.utc).timestamp()
    data = _ws_tickets.pop(ticket, None)
    if not data:
        return None
    if data["expires_at"] < now:
        return None
    return data
