from typing import Generator, Optional
from fastapi import Header, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.models.enums import AccessibilityMode
from app.models.user import User, Classroom, ClassroomEnrollment
from app.core.security import decode_access_token

security = HTTPBearer(auto_error=False)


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


def get_current_user(
    auth: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """Validate Bearer JWT token and return authenticated active User."""
    if not auth or not auth.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = auth.credentials
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token claims.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Subject can be user ID (int) or email string
    user = None
    if isinstance(sub, int) or (isinstance(sub, str) and sub.isdigit()):
        user = db.query(User).filter(User.id == int(sub), User.is_active == True).first()
    if not user:
        user = db.query(User).filter(User.email == str(sub), User.is_active == True).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_teacher(current_user: User = Depends(get_current_user)) -> User:
    """Require authenticated user to have 'teacher' or 'admin' role."""
    if current_user.role not in ("teacher", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Teacher privileges required for this operation.",
        )
    return current_user


def require_student(current_user: User = Depends(get_current_user)) -> User:
    """Require authenticated user to have 'student' or 'admin' role."""
    if current_user.role not in ("student", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Student privileges required for this operation.",
        )
    return current_user


def verify_classroom_membership(user: User, classroom_id: str, db: Session) -> None:
    """
    Ensure the user is authorized to access classroom_id:
    - Admin: full access
    - Teacher: must be assigned teacher of the classroom
    - Student: must be actively enrolled in the classroom
    """
    if user.role == "admin":
        return

    if user.role == "teacher":
        cls = db.query(Classroom).filter(Classroom.id == classroom_id).first()
        if not cls or cls.teacher_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You are not the authorized teacher for classroom '{classroom_id}'.",
            )
        return

    if user.role == "student":
        enr = db.query(ClassroomEnrollment).filter(
            ClassroomEnrollment.classroom_id == classroom_id,
            ClassroomEnrollment.student_id == user.id,
        ).first()
        if not enr:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You are not enrolled in classroom '{classroom_id}'.",
            )
        return

    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Unauthorized classroom access.")
