"""Student classroom feed endpoints — no auth required (student-facing)."""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_db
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
):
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
):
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
):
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
):
    # Validate assignment belongs to this classroom
    assignment = db.query(Assignment).filter(
        Assignment.id == assignment_id,
        Assignment.classroom_id == classroom_id,
    ).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    if not body.student_id.strip():
        raise HTTPException(status_code=422, detail="student_id is required.")
    submission = AssignmentSubmission(
        assignment_id=assignment_id,
        student_id=body.student_id.strip(),
        student_name=body.student_name,
        accessibility_mode=body.accessibility_mode,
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
):
    return (
        db.query(TeacherMaterial)
        .filter(TeacherMaterial.classroom_id == classroom_id)
        .order_by(TeacherMaterial.created_at.desc())
        .all()
    )


# ---------------------------------------------------------------------------
# Student's own submissions
# ---------------------------------------------------------------------------
@router.get("/{classroom_id}/submissions", response_model=List[SubmissionOut])
def get_student_submissions(
    classroom_id: str,
    student_id: str = Query(..., description="Student identifier"),
    db: Session = Depends(get_db),
):
    assignment_ids = [
        a.id for a in db.query(Assignment.id).filter(Assignment.classroom_id == classroom_id).all()
    ]
    if not assignment_ids:
        return []
    return (
        db.query(AssignmentSubmission)
        .filter(
            AssignmentSubmission.assignment_id.in_(assignment_ids),
            AssignmentSubmission.student_id == student_id,
        )
        .order_by(AssignmentSubmission.submitted_at.desc())
        .all()
    )
