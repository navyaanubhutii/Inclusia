"""
Authentication and identity endpoints for teachers and students.
Provides registration, login with JWT issuance, profile retrieval, and classroom enrollment.
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_current_user, require_teacher
from app.core.security import get_password_hash, verify_password, create_access_token, create_ws_ticket
from app.models.user import User, Classroom, ClassroomEnrollment
from app.schemas.auth import (
    UserRegister,
    UserLogin,
    TokenResponse,
    UserOut,
    ClassroomCreate,
    ClassroomOut,
    EnrollmentCreate,
    WSTicketResponse,
)

router = APIRouter()


def _get_user_classrooms(user: User, db: Session) -> List[str]:
    """Return list of classroom IDs the user owns (as teacher) or is enrolled in (as student)."""
    if user.role == "admin":
        return [c.id for c in db.query(Classroom.id).all()]
    if user.role == "teacher":
        return [c.id for c in db.query(Classroom).filter(Classroom.teacher_id == user.id).all()]
    else:
        return [
            e.classroom_id
            for e in db.query(ClassroomEnrollment).filter(ClassroomEnrollment.student_id == user.id).all()
        ]


@router.post("/register", response_model=TokenResponse, status_code=201)
def register(body: UserRegister, db: Session = Depends(get_db)):
    """Register a new student or teacher account and return an initial access token."""
    existing = db.query(User).filter(User.email == body.email.lower().strip()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email address already exists.",
        )

    if body.role not in ("teacher", "student"):
        raise HTTPException(status_code=422, detail="Role must be 'teacher' or 'student'.")

    user = User(
        email=body.email.lower().strip(),
        hashed_password=get_password_hash(body.password),
        name=body.name.strip(),
        role=body.role,
        accessibility_mode=body.accessibility_mode,
        parent_email=getattr(body, "parent_email", None),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # If student, auto-enroll in default 'main_classroom' if it exists
    if user.role == "student":
        main_cls = db.query(Classroom).filter(Classroom.id == "main_classroom").first()
        if main_cls:
            db.add(ClassroomEnrollment(classroom_id=main_cls.id, student_id=user.id))
            db.commit()

    token = create_access_token({
        "sub": str(user.id),
        "email": user.email,
        "name": user.name,
        "role": user.role,
    })

    classrooms = _get_user_classrooms(user, db)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": user.role,
            "accessibility_mode": user.accessibility_mode,
            "classrooms": classrooms,
        },
    }


@router.post("/login", response_model=TokenResponse)
def login(body: UserLogin, db: Session = Depends(get_db)):
    """Authenticate with email and password and return a signed JWT access token."""
    email = body.email.lower().strip()
    user = db.query(User).filter(User.email == email, User.is_active == True).first()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token({
        "sub": str(user.id),
        "email": user.email,
        "name": user.name,
        "role": user.role,
    })

    classrooms = _get_user_classrooms(user, db)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "name": user.name,
            "role": user.role,
            "accessibility_mode": user.accessibility_mode,
            "classrooms": classrooms,
        },
    }


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get the authenticated user's profile and authorized classrooms."""
    classrooms = _get_user_classrooms(current_user, db)
    return {
        "id": current_user.id,
        "email": current_user.email,
        "name": current_user.name,
        "role": current_user.role,
        "accessibility_mode": current_user.accessibility_mode,
        "classrooms": classrooms,
    }


@router.post("/classrooms", response_model=ClassroomOut, status_code=201)
def create_classroom(
    body: ClassroomCreate,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """Teacher creates a new classroom owned by their account."""
    import re
    room_id = body.id.strip()
    room_name = body.name.strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", room_id) or not room_name or len(room_name) > 255:
        raise HTTPException(status_code=422, detail="Enter a valid classroom code and name.")
    existing = db.query(Classroom).filter(Classroom.id == room_id).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Classroom '{body.id}' already exists.")

    classroom = Classroom(
        id=room_id,
        name=room_name,
        teacher_id=teacher.id,
    )
    db.add(classroom)
    db.commit()
    db.refresh(classroom)
    return classroom


@router.post("/enroll", status_code=200)
def enroll_student(
    body: EnrollmentCreate,
    teacher: User = Depends(require_teacher),
    db: Session = Depends(get_db),
):
    """Teacher enrolls a student into their classroom."""
    classroom = db.query(Classroom).filter(Classroom.id == body.classroom_id).first()
    if not classroom:
        raise HTTPException(status_code=404, detail="Classroom not found.")
    if classroom.teacher_id != teacher.id and teacher.role != "admin":
        raise HTTPException(status_code=403, detail="You do not own this classroom.")

    student = db.query(User).filter(User.email == body.student_email.lower().strip()).first()
    if not student or student.role != "student":
        raise HTTPException(status_code=404, detail="Student account not found.")

    existing_enr = db.query(ClassroomEnrollment).filter(
        ClassroomEnrollment.classroom_id == classroom.id,
        ClassroomEnrollment.student_id == student.id,
    ).first()
    if not existing_enr:
        db.add(ClassroomEnrollment(classroom_id=classroom.id, student_id=student.id))
        db.commit()

    return {"status": "enrolled", "classroom_id": classroom.id, "student_id": student.id}


@router.post("/ws-ticket", response_model=WSTicketResponse, status_code=200)
def issue_ws_ticket(
    classroom_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    """
    Generate a short-lived (60s), single-use WebSocket ticket over HTTPS.
    Avoids passing long-lived JWTs in WebSocket connection query URLs or server logs.
    """
    ticket = create_ws_ticket(
        user_id=current_user.id,
        role=current_user.role,
        classroom_id=classroom_id,
        ttl_seconds=60,
    )
    return {"ticket": ticket, "expires_in": 60}
