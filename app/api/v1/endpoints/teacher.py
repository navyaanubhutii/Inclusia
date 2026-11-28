"""Teacher-only endpoints — protected by Bearer JWT authentication and classroom authorization."""
from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_teacher, verify_classroom_membership
from app.models.user import User, Classroom
from app.models.lesson import Lesson
from app.models.material import TeacherMaterial
from app.models.announcement import ClassroomAnnouncement
from app.models.assignment import Assignment, AssignmentSubmission
from app.models.progress import StudentProgress
from app.schemas.assignment import (
    AssignmentCreate, AssignmentOut, SubmissionFeedback, SubmissionOut,
)
from app.schemas.material import MaterialCreate, MaterialOut

router = APIRouter()


def _teacher_classroom_ids(teacher: User, db: Session) -> List[str]:
    """Return IDs of all classrooms owned by this teacher."""
    if teacher.role == "admin":
        return [c.id for c in db.query(Classroom.id).all()]
    return [c.id for c in db.query(Classroom.id).filter(Classroom.teacher_id == teacher.id).all()]


# ---------------------------------------------------------------------------
# Dashboard overview
# ---------------------------------------------------------------------------
@router.get("/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    classroom_ids = _teacher_classroom_ids(teacher, db)
    asgn_query = db.query(Assignment)
    if teacher.role != "admin":
        asgn_query = asgn_query.filter(Assignment.classroom_id.in_(classroom_ids))
    asgn_ids = [a.id for a in asgn_query.all()]

    sub_query = db.query(AssignmentSubmission).filter(AssignmentSubmission.assignment_id.in_(asgn_ids))
    pending_query = sub_query.filter(AssignmentSubmission.status == "submitted")

    ann_query = db.query(ClassroomAnnouncement)
    if teacher.role != "admin":
        ann_query = ann_query.filter(ClassroomAnnouncement.classroom_id.in_(classroom_ids))

    return {
        "lesson_count": db.query(Lesson).count(),
        "announcement_count": ann_query.count(),
        "assignment_count": len(asgn_ids),
        "submission_count": sub_query.count() if asgn_ids else 0,
        "pending_review_count": pending_query.count() if asgn_ids else 0,
    }


# ---------------------------------------------------------------------------
# Lessons (read-only for teacher dashboard)
# ---------------------------------------------------------------------------
@router.get("/lessons")
def list_lessons_for_teacher(
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    lessons = db.query(Lesson).order_by(Lesson.created_at.desc()).all()
    result = []
    for lesson in lessons:
        material_count = db.query(TeacherMaterial).filter(
            TeacherMaterial.lesson_id == lesson.id
        ).count()
        result.append({
            "id": lesson.id,
            "title": lesson.title,
            "subject": lesson.subject,
            "grade_level": lesson.grade_level,
            "created_at": lesson.created_at,
            "material_count": material_count,
            "has_blind_adaptation": lesson.blind_adaptation is not None,
            "has_deaf_adaptation": lesson.deaf_adaptation is not None,
        })
    return result


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
@router.get("/materials", response_model=List[MaterialOut])
def list_materials(
    classroom_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    if classroom_id:
        verify_classroom_membership(teacher, classroom_id, db)
        return (
            db.query(TeacherMaterial)
            .filter(TeacherMaterial.classroom_id == classroom_id)
            .order_by(TeacherMaterial.created_at.desc())
            .all()
        )
    classroom_ids = _teacher_classroom_ids(teacher, db)
    return (
        db.query(TeacherMaterial)
        .filter(TeacherMaterial.classroom_id.in_(classroom_ids))
        .order_by(TeacherMaterial.created_at.desc())
        .all()
    )


@router.post("/materials", response_model=MaterialOut, status_code=201)
def create_material(
    body: MaterialCreate,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    if not body.title.strip():
        raise HTTPException(status_code=422, detail="Title is required.")
    verify_classroom_membership(teacher, body.classroom_id, db)
    if body.lesson_id:
        lesson = db.query(Lesson).filter(Lesson.id == body.lesson_id).first()
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found.")
    material = TeacherMaterial(
        classroom_id=body.classroom_id,
        lesson_id=body.lesson_id,
        title=body.title.strip(),
        material_type=body.material_type,
        content=body.content,
        file_url=body.file_url,
        accessibility_notes=body.accessibility_notes,
    )
    db.add(material)
    db.commit()
    db.refresh(material)
    return material


@router.get("/materials/{material_id}", response_model=MaterialOut)
def get_material(
    material_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    material = db.query(TeacherMaterial).filter(TeacherMaterial.id == material_id).first()
    if not material:
        raise HTTPException(status_code=404, detail="Material not found.")
    verify_classroom_membership(teacher, material.classroom_id, db)
    return material


@router.delete("/materials/{material_id}", status_code=204)
def delete_material(
    material_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    material = db.query(TeacherMaterial).filter(TeacherMaterial.id == material_id).first()
    if not material:
        raise HTTPException(status_code=404, detail="Material not found.")
    verify_classroom_membership(teacher, material.classroom_id, db)
    db.delete(material)
    db.commit()


# ---------------------------------------------------------------------------
# Assignments
# ---------------------------------------------------------------------------
@router.get("/assignments", response_model=List[AssignmentOut])
def list_assignments(
    classroom_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    if classroom_id:
        verify_classroom_membership(teacher, classroom_id, db)
        return (
            db.query(Assignment)
            .filter(Assignment.classroom_id == classroom_id)
            .order_by(Assignment.created_at.desc())
            .all()
        )
    classroom_ids = _teacher_classroom_ids(teacher, db)
    return (
        db.query(Assignment)
        .filter(Assignment.classroom_id.in_(classroom_ids))
        .order_by(Assignment.created_at.desc())
        .all()
    )


@router.post("/assignments", response_model=AssignmentOut, status_code=201)
def create_assignment(
    body: AssignmentCreate,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    if not body.title.strip() or not body.instructions.strip():
        raise HTTPException(status_code=422, detail="Title and instructions are required.")
    verify_classroom_membership(teacher, body.classroom_id, db)
    assignment = Assignment(
        classroom_id=body.classroom_id,
        title=body.title.strip(),
        instructions=body.instructions.strip(),
        subject=body.subject.strip(),
        grade_level=body.grade_level.strip(),
        deadline=body.deadline,
        attached_resource_url=body.attached_resource_url,
        teacher_id=str(teacher.id),
    )
    db.add(assignment)
    db.commit()
    db.refresh(assignment)
    return assignment


@router.get("/assignments/{assignment_id}", response_model=AssignmentOut)
def get_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    verify_classroom_membership(teacher, assignment.classroom_id, db)
    return assignment


@router.post("/assignments/{assignment_id}/feedback/{submission_id}", response_model=SubmissionOut)
def submit_feedback(
    assignment_id: int,
    submission_id: int,
    body: SubmissionFeedback,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found.")
    verify_classroom_membership(teacher, assignment.classroom_id, db)

    sub = db.query(AssignmentSubmission).filter(
        AssignmentSubmission.id == submission_id,
        AssignmentSubmission.assignment_id == assignment_id,
    ).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found.")
    sub.grade = body.grade
    sub.feedback = body.feedback
    sub.status = body.status
    sub.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(sub)
    return sub


# ---------------------------------------------------------------------------
# Student progress overview
# ---------------------------------------------------------------------------
@router.get("/progress")
def get_progress_overview(
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    rows = db.query(StudentProgress).order_by(StudentProgress.id.desc()).limit(200).all()
    return [
        {
            "id": r.id,
            "student_id": r.student_id,
            "lesson_id": r.lesson_id,
            "accessibility_mode": r.accessibility_mode,
            "status": r.status,
            "completion_percentage": r.completion_percentage,
            "quiz_score": r.quiz_score,
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Announcements (teacher-create)
# ---------------------------------------------------------------------------
@router.post("/announcements", status_code=201)
def teacher_create_announcement(
    body: dict,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    from app.models.enums import AudioPriority, AlertVisualType
    classroom_id = body.get("classroom_id", "main_classroom")
    verify_classroom_membership(teacher, classroom_id, db)

    announcement = ClassroomAnnouncement(
        classroom_id=classroom_id,
        title=body.get("title", "").strip(),
        content=body.get("content", "").strip(),
        audio_priority=body.get("audio_priority", AudioPriority.NORMAL),
        visual_alert_type=body.get("visual_alert_type", AlertVisualType.BANNER),
        isl_gloss=body.get("isl_gloss"),
    )
    if not announcement.title or not announcement.content:
        raise HTTPException(status_code=422, detail="Title and content are required.")
    db.add(announcement)
    db.commit()
    db.refresh(announcement)
    return {"id": announcement.id, "title": announcement.title, "created_at": announcement.created_at}
