"""Teacher-only endpoints — protected by Bearer JWT authentication and classroom authorization."""
import logging
from typing import List, Optional
from urllib.parse import quote
from pathlib import PurePath
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from sqlalchemy.orm import Session
from fastapi.responses import Response

from app.api.deps import get_db, get_current_user, require_teacher, verify_classroom_membership
from app.models.user import User, Classroom, ClassroomEnrollment
from app.models.lesson import Lesson
from app.models.material import TeacherMaterial, MaterialFile
from app.models.announcement import ClassroomAnnouncement
from app.models.assignment import Assignment, AssignmentSubmission
from app.models.progress import ClassroomLearningProgress
from app.schemas.assignment import (
    AssignmentCreate, AssignmentOut, SubmissionFeedback, SubmissionOut,
)
from app.schemas.material import MaterialCreate, MaterialOut
from app.schemas.lesson import LessonResponse
from app.core.config import settings

logger = logging.getLogger("inclusia.teacher")

router = APIRouter()

# ---------------------------------------------------------------------------
# Allowed upload types and size limit
# ---------------------------------------------------------------------------
ALLOWED_UPLOAD_MIME_TYPES = {
    "application/pdf": "pdf",
    "application/vnd.ms-powerpoint": "ppt",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "ppt",
    "application/msword": "docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "image/jpeg": "image",
    "image/png": "image",
    "image/webp": "image",
    "audio/mpeg": "audio",
    "audio/wav": "audio",
    "audio/ogg": "audio",
    "video/mp4": "video",
    "video/webm": "video",
}
MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024  # 50 MB
EXTENSION_MIME_TYPES = {
    ".pdf": "application/pdf", ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
    ".mp4": "video/mp4", ".webm": "video/webm",
}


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

    lesson_query = db.query(Lesson)
    if teacher.role != "admin":
        lesson_query = lesson_query.filter(Lesson.teacher_id == str(teacher.id))
    return {
        "lesson_count": lesson_query.count(),
        "announcement_count": ann_query.count(),
        "assignment_count": len(asgn_ids),
        "submission_count": sub_query.count() if asgn_ids else 0,
        "pending_review_count": pending_query.count() if asgn_ids else 0,
    }


# ---------------------------------------------------------------------------
# Lessons — read + create (teacher-authenticated)
# ---------------------------------------------------------------------------
@router.get("/lessons")
def list_lessons_for_teacher(
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    from sqlalchemy.orm import joinedload
    query = db.query(Lesson).options(joinedload(Lesson.blind_adaptation), joinedload(Lesson.deaf_adaptation))
    if teacher.role != "admin":
        query = query.filter(Lesson.teacher_id == str(teacher.id))
    lessons = query.order_by(Lesson.created_at.desc()).all()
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
            "summary": lesson.summary,
            "is_published": lesson.is_published,
            "created_at": lesson.created_at,
            "material_count": material_count,
            "has_blind_adaptation": lesson.blind_adaptation is not None,
            "has_deaf_adaptation": lesson.deaf_adaptation is not None,
        })
    return result


@router.post("/lessons", response_model=LessonResponse, status_code=201)
def create_lesson_teacher(
    body: dict,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    """Create a lesson from the teacher dashboard (teacher-authenticated)."""
    from app.services.lesson_service import lesson_service
    from app.schemas.lesson import LessonCreate

    title = (body.get("title") or "").strip()
    subject = (body.get("subject") or "").strip()
    grade_level = (body.get("grade_level") or "").strip()
    content = (body.get("content") or "").strip()
    if not title or not subject or not grade_level or not content:
        raise HTTPException(status_code=422, detail="title, subject, grade_level and content are required.")

    lesson_in = LessonCreate(
        title=title,
        subject=subject,
        grade_level=grade_level,
        content=content,
        summary=body.get("summary", ""),
        language=body.get("language", "en"),
        teacher_id=str(teacher.id),
        is_published=False,
    )
    lesson = lesson_service.create_lesson(db=db, lesson_in=lesson_in)
    return lesson


@router.patch("/lessons/{lesson_id}/publish", status_code=200)
def publish_lesson(
    lesson_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    if teacher.role != "admin" and lesson.teacher_id != str(teacher.id):
        raise HTTPException(status_code=403, detail="You do not own this lesson.")
    lesson.is_published = True
    db.commit()
    return {"id": lesson.id, "is_published": True}


@router.patch("/lessons/{lesson_id}/unpublish", status_code=200)
def unpublish_lesson(
    lesson_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found.")
    if teacher.role != "admin" and lesson.teacher_id != str(teacher.id):
        raise HTTPException(status_code=403, detail="You do not own this lesson.")
    lesson.is_published = False
    db.commit()
    return {"id": lesson.id, "is_published": False}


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
        teacher_id=teacher.id,
        title=body.title.strip(),
        description=body.description,
        subject=body.subject,
        material_type=body.material_type,
        content=body.content,
        file_url=body.file_url,
        accessibility_notes=body.accessibility_notes,
    )
    db.add(material)
    db.commit()
    db.refresh(material)
    return material


@router.post("/materials/upload", status_code=201)
async def upload_material_file(
    title: str = Form(...),
    classroom_id: str = Form(default="main_classroom"),
    description: Optional[str] = Form(default=None),
    subject: Optional[str] = Form(default=None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    """Persist the file and its classroom metadata in the same transaction."""
    verify_classroom_membership(teacher, classroom_id, db)
    title = title.strip()
    if not title or len(title) > 255:
        raise HTTPException(status_code=422, detail="Enter a title of 1–255 characters.")
    subject = (subject or "").strip() or None
    if subject and len(subject) > 100:
        raise HTTPException(status_code=422, detail="Subject must be 100 characters or fewer.")

    filename = PurePath((file.filename or "material").replace("\\", "/")).name
    filename = "".join(c for c in filename if c.isprintable())[:255] or "material"
    mime_type = (file.content_type or "").lower().split(";")[0].strip()
    aliases = {"audio/x-wav": "audio/wav", "audio/mp3": "audio/mpeg", "application/ogg": "audio/ogg"}
    mime_type = aliases.get(mime_type, mime_type)
    # Some browsers identify Office files and audio as generic binary.
    if mime_type in ("", "application/octet-stream"):
        mime_type = EXTENSION_MIME_TYPES.get(PurePath(filename).suffix.lower(), "")
    if mime_type not in ALLOWED_UPLOAD_MIME_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported file type. Choose PDF, PPT/PPTX, DOC/DOCX, image, audio or video.")

    try:
        file_bytes = await file.read(MAX_UPLOAD_SIZE_BYTES + 1)
    finally:
        await file.close()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds the 50 MB limit.")

    material = TeacherMaterial(
        classroom_id=classroom_id,
        teacher_id=teacher.id,
        title=title,
        description=description,
        subject=subject,
        material_type=ALLOWED_UPLOAD_MIME_TYPES[mime_type],
        mime_type=mime_type,
        file_size_bytes=len(file_bytes),
        is_published=True,
    )
    try:
        db.add(material)
        db.flush()
        material.file_url = f"{settings.API_V1_PREFIX}/teacher/materials/{material.id}/file"
        db.add(MaterialFile(material_id=material.id, filename=filename, data=file_bytes))
        db.flush()
        result = {
            "id": material.id, "title": material.title, "material_type": material.material_type,
            "file_url": material.file_url, "mime_type": material.mime_type,
            "file_size_bytes": material.file_size_bytes, "is_published": material.is_published,
            "created_at": material.created_at, "storage_ok": True,
        }
        db.commit()
        return result
    except Exception:
        db.rollback()
        logger.exception("Could not save classroom attachment")
        raise HTTPException(status_code=503, detail="File storage is temporarily unavailable. Please try again.")


@router.get("/materials/{material_id}/file")
def download_material_file(
    material_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    material = db.get(TeacherMaterial, material_id)
    if not material:
        raise HTTPException(status_code=404, detail="File not found.")
    verify_classroom_membership(user, material.classroom_id, db)
    if user.role == "student" and not material.is_published:
        raise HTTPException(status_code=404, detail="File not found.")
    attachment = db.get(MaterialFile, material_id)
    if not attachment:
        raise HTTPException(status_code=404, detail="File not found.")
    # Always download as an attachment: never execute uploaded content in the app's origin.
    return Response(
        content=attachment.data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment; filename*=UTF-8''" + quote(attachment.filename, safe=""),
            "Cache-Control": "private, no-store",
            "Access-Control-Expose-Headers": "Content-Disposition",
            "X-Content-Type-Options": "nosniff",
        },
    )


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


@router.patch("/materials/{material_id}/publish", status_code=200)
def publish_material(
    material_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    material = db.query(TeacherMaterial).filter(TeacherMaterial.id == material_id).first()
    if not material:
        raise HTTPException(status_code=404, detail="Material not found.")
    verify_classroom_membership(teacher, material.classroom_id, db)
    material.is_published = True
    db.commit()
    return {"id": material.id, "is_published": True}


@router.patch("/materials/{material_id}/unpublish", status_code=200)
def unpublish_material(
    material_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    material = db.query(TeacherMaterial).filter(TeacherMaterial.id == material_id).first()
    if not material:
        raise HTTPException(status_code=404, detail="Material not found.")
    verify_classroom_membership(teacher, material.classroom_id, db)
    material.is_published = False
    db.commit()
    return {"id": material.id, "is_published": False}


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
    db.query(MaterialFile).filter(MaterialFile.material_id == material_id).delete()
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
    classroom_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    from app.services.learning_progress import classroom_report
    if classroom_id is not None:
        verify_classroom_membership(teacher, classroom_id, db)
        return classroom_report(db, [classroom_id])
    return classroom_report(db, _teacher_classroom_ids(teacher, db))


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

    # Accept either 'content' (canonical) or 'message' (legacy) from request body
    content_text = (body.get("content") or body.get("message") or "").strip()
    title_text = (body.get("title") or "").strip()

    announcement = ClassroomAnnouncement(
        classroom_id=classroom_id,
        title=title_text,
        content=content_text,
        author_name=teacher.name,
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


# ---------------------------------------------------------------------------
# Parent progress report (teacher-authenticated — student's parent_email is fetched server-side)
# ---------------------------------------------------------------------------
@router.post("/notify-parent", status_code=200)
async def teacher_notify_parent(
    body: dict,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    """
    Send a progress report to a student's parent.
    Teacher supplies student_id (or student_email); backend fetches parent_email from DB.
    Uses N8N webhook. Parent email is NEVER supplied by the teacher frontend directly.
    """
    student_id = body.get("student_id")
    student_email_q = body.get("student_email")

    student = None
    if student_id is not None:
        try:
            student_id = int(str(student_id))
            if not 0 < student_id <= 2147483647:
                raise ValueError
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="Invalid student ID.")
        student = db.query(User).filter(User.id == student_id, User.role == "student").first()
    if not student and student_email_q:
        student = db.query(User).filter(User.email == student_email_q, User.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found.")

    # Only report on students enrolled in this teacher's classrooms. Restrict
    # both progress and submissions to that same set, even for shared students.
    classroom_ids = [
        row.classroom_id for row in db.query(ClassroomEnrollment.classroom_id)
        .filter(ClassroomEnrollment.student_id == student.id,
                ClassroomEnrollment.classroom_id.in_(_teacher_classroom_ids(teacher, db)))
        .all()
    ]
    if not classroom_ids:
        raise HTTPException(status_code=403, detail="Student is not enrolled in your classrooms.")

    if not student.parent_email:
        raise HTTPException(
            status_code=422,
            detail=f"Student '{student.name}' does not have a parent email configured."
        )

    # Build a simple progress summary from real DB data
    subs = (
        db.query(AssignmentSubmission)
        .join(Assignment, Assignment.id == AssignmentSubmission.assignment_id)
        .filter(AssignmentSubmission.student_id == str(student.id),
                Assignment.classroom_id.in_(classroom_ids))
        .order_by(AssignmentSubmission.submitted_at.desc())
        .limit(5)
        .all()
    )
    progress_rows = (
        db.query(ClassroomLearningProgress)
        .filter(ClassroomLearningProgress.student_id == student.id,
                ClassroomLearningProgress.classroom_id.in_(classroom_ids))
        .order_by(ClassroomLearningProgress.updated_at.desc(), ClassroomLearningProgress.id.desc())
        .limit(5)
        .all()
    )
    submission_lines = [
        f"  - Assignment #{s.assignment_id}: {s.status}" + (f", grade {s.grade}" if s.grade else "")
        for s in subs
    ]
    progress_lines = [
        f"  - {p.lesson_title} ({p.subject}): {p.completion_percentage:g}% complete ({p.status.replace('_', ' ')})"
        + (f", quiz score {p.quiz_score:g}%" if p.quiz_score is not None
           else f", quiz {p.quiz_answered}/{p.quiz_total} answered" if p.quiz_total else "")
        for p in progress_rows
    ]
    custom_message = body.get("message", "")
    report = (
        f"Progress report for {student.name} from teacher {teacher.name}.\n\n"
        f"Recent submissions:\n" + ("\n".join(submission_lines) or "  None yet.") + "\n\n"
        f"Lesson progress:\n" + ("\n".join(progress_lines) or "  None yet.") + "\n\n"
        + (f"Teacher note: {custom_message}" if custom_message else "")
    )

    if not settings.N8N_WEBHOOK_URL:
        return {"status": "skipped", "reason": "N8N_WEBHOOK_URL not configured"}

    try:
        import httpx
        payload = {
            "email": student.parent_email,
            "student_name": student.name,
            "teacher_name": teacher.name,
            "message": report,
            "subject": f"Inclusia Progress Report — {student.name}",
        }
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(settings.N8N_WEBHOOK_URL, json=payload)
        if resp.status_code < 400:
            return {"status": "sent", "parent_email": student.parent_email}
        return {"status": "error", "code": resp.status_code}
    except Exception as e:
        logger.error("Parent notify webhook error: %s", e)
        return {"status": "error", "error": str(e)}

