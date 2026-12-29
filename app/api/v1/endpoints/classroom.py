"""
Student classroom feed endpoints — authenticated via Bearer JWT with strict classroom authorization.
Prevents identity spoofing by deriving student identity directly from the validated session.
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_current_user, require_student, verify_classroom_membership
from app.models.user import User
from app.models.progress import ClassroomLearningProgress
from app.services.learning_progress import ProgressInput, record_progress, serialize
from app.models.announcement import ClassroomAnnouncement
from app.models.assignment import Assignment, AssignmentSubmission
from app.models.material import TeacherMaterial
from app.schemas.assignment import AssignmentBrief, SubmissionCreate, SubmissionOut
from app.schemas.material import MaterialOut

router = APIRouter()


# ---------------------------------------------------------------------------
# Combined classroom feed
# ---------------------------------------------------------------------------
@router.get("/{classroom_id}/feed")
def get_classroom_feed(
    classroom_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Fetch combined announcements and assignments for an authorized classroom."""
    verify_classroom_membership(user, classroom_id, db)

    announcements = (
        db.query(ClassroomAnnouncement)
        .filter(ClassroomAnnouncement.classroom_id == classroom_id)
        .order_by(ClassroomAnnouncement.created_at.desc())
        .limit(20)
        .all()
    )
    assignments = (
        db.query(Assignment)
        .filter(Assignment.classroom_id == classroom_id)
        .order_by(Assignment.created_at.desc())
        .limit(20)
        .all()
    )
    return {
        "classroom_id": classroom_id,
        "announcements": [
            {
                "id": a.id,
                "title": a.title,
                "content": a.content,
                "audio_priority": a.audio_priority,
                "visual_alert_type": a.visual_alert_type,
                "isl_gloss": a.isl_gloss,
                "created_at": a.created_at,
            }
            for a in announcements
        ],
        "assignments": [
            {
                "id": a.id,
                "title": a.title,
                "instructions": a.instructions,
                "subject": a.subject,
                "grade_level": a.grade_level,
                "deadline": a.deadline,
                "attached_resource_url": a.attached_resource_url,
                "created_at": a.created_at,
            }
            for a in assignments
        ],
    }


# ---------------------------------------------------------------------------
# Assignments for students
# ---------------------------------------------------------------------------
@router.get("/{classroom_id}/assignments", response_model=List[AssignmentBrief])
def list_assignments_for_classroom(
    classroom_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List assignments for a classroom the user belongs to."""
    verify_classroom_membership(user, classroom_id, db)
    return (
        db.query(Assignment)
        .filter(Assignment.classroom_id == classroom_id)
        .order_by(Assignment.created_at.desc())
        .all()
    )


@router.get("/{classroom_id}/assignments/{assignment_id}", response_model=AssignmentBrief)
def get_assignment_for_student(
    classroom_id: str,
    assignment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Get single assignment details within authorized classroom."""
    verify_classroom_membership(user, classroom_id, db)
    assignment = db.query(Assignment).filter(
        Assignment.id == assignment_id,
        Assignment.classroom_id == classroom_id,
    ).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    return assignment


@router.post("/{classroom_id}/assignments/{assignment_id}/submit", response_model=SubmissionOut, status_code=201)
def submit_assignment(
    classroom_id: str,
    assignment_id: int,
    body: SubmissionCreate,
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
):
    """
    Submit work for an assignment.
    Derives student identity securely from the authenticated token to prevent impersonation.
    """
    verify_classroom_membership(student, classroom_id, db)

    assignment = db.query(Assignment).filter(
        Assignment.id == assignment_id,
        Assignment.classroom_id == classroom_id,
    ).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found in this classroom.")

    # Secure identity derivation: always use authenticated student's canonical database ID
    submission = AssignmentSubmission(
        assignment_id=assignment_id,
        student_id=str(student.id),  # Canonical database user ID
        student_name=student.name,  # Verified server-side name
        accessibility_mode=body.accessibility_mode or student.accessibility_mode,
        content=body.content,
        attachment_url=body.attachment_url,
        status="submitted",
    )
    db.add(submission)
    db.commit()
    db.refresh(submission)
    return submission


# ---------------------------------------------------------------------------
# Materials for students
# ---------------------------------------------------------------------------
@router.get("/{classroom_id}/materials", response_model=List[MaterialOut])
def list_materials_for_classroom(
    classroom_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List shared lecture materials within authorized classroom."""
    verify_classroom_membership(user, classroom_id, db)
    query = db.query(TeacherMaterial).filter(TeacherMaterial.classroom_id == classroom_id)
    if user.role == "student":
        query = query.filter(TeacherMaterial.is_published.is_(True))
    return (
        query
        .order_by(TeacherMaterial.created_at.desc())
        .all()
    )


# ---------------------------------------------------------------------------
# Student submissions (strictly isolated)
# ---------------------------------------------------------------------------
@router.get("/{classroom_id}/submissions", response_model=List[SubmissionOut])
def get_student_submissions(
    classroom_id: str,
    student_id: Optional[str] = Query(None, description="Filter for teachers/admins"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Retrieve submissions:
    - Students: Strictly restricted to their own verified submissions.
    - Teachers: Can view submissions across their authorized classroom.
    """
    verify_classroom_membership(user, classroom_id, db)

    assignment_ids = [
        a.id for a in db.query(Assignment.id).filter(Assignment.classroom_id == classroom_id).all()
    ]
    if not assignment_ids:
        return []

    query = db.query(AssignmentSubmission).filter(
        AssignmentSubmission.assignment_id.in_(assignment_ids)
    )

    if user.role == "student":
        # Force filter to authenticated student's identity only (ignoring query param)
        query = query.filter(
            (AssignmentSubmission.student_id == user.email) |
            (AssignmentSubmission.student_id == str(user.id))
        )
    elif student_id:
        query = query.filter(
            (AssignmentSubmission.student_id == str(student_id)) |
            (AssignmentSubmission.student_id == student_id)
        )

    return query.order_by(AssignmentSubmission.submitted_at.desc()).all()



# Shared lesson and quiz progress (Blind and Deaf modes).


@router.post("/{classroom_id}/progress")
def save_learning_progress(classroom_id: str, body: ProgressInput,
                           db: Session = Depends(get_db), student: User = Depends(require_student)):
    if student.role != "student":
        raise HTTPException(403, "Student account required.")
    verify_classroom_membership(student, classroom_id, db)
    return serialize(record_progress(db, student, classroom_id, body), student)


@router.get("/{classroom_id}/progress")
def get_learning_progress(classroom_id: str, db: Session = Depends(get_db),
                          student: User = Depends(require_student)):
    if student.role != "student":
        raise HTTPException(403, "Student account required.")
    verify_classroom_membership(student, classroom_id, db)
    rows = db.query(ClassroomLearningProgress).filter_by(classroom_id=classroom_id, student_id=student.id).all()
    return [serialize(row, student) for row in rows]
