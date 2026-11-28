from typing import Generator, Optional
from fastapi import Header, HTTPException
from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.models.enums import AccessibilityMode


def get_db() -> Generator[Session, None, None]:
    """Dependency that yields a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_accessibility_mode(
    x_accessibility_mode: Optional[str] = Header(None, alias="X-Accessibility-Mode")
) -> AccessibilityMode:
    """Detect student's current sensory accessibility preference from headers."""
    if not x_accessibility_mode:
        return AccessibilityMode.UNIVERSAL
    try:
        return AccessibilityMode(x_accessibility_mode.lower())
    except ValueError:
        return AccessibilityMode.UNIVERSAL


def verify_teacher_token(
    x_teacher_token: Optional[str] = Header(None, alias="X-Teacher-Token"),
) -> None:
    """Validate teacher token from X-Teacher-Token header against TEACHER_SECRET_KEY env var."""
    from app.core.config import settings
    secret = settings.TEACHER_SECRET_KEY
    if not secret:
        raise HTTPException(
            status_code=503,
            detail="Teacher authorization is not configured on this server.",
        )
    if x_teacher_token != secret:
        raise HTTPException(status_code=403, detail="Teacher authorization required.")
