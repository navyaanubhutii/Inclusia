"""Teacher-only endpoints — protected by Bearer JWT authentication and classroom authorization."""
import os
import io
import logging
from typing import List, Optional
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_teacher, verify_classroom_membership
from app.models.user import User, Classroom, ClassroomEnrollment
from app.models.lesson import Lesson
from app.models.material import TeacherMaterial
from app.models.announcement import ClassroomAnnouncement
from app.models.assignment import Assignment, AssignmentSubmission
from app.models.progress import StudentProgress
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
    """
    Upload a file (PDF, PPT, DOCX, image, audio, video) and store it.
    Server-side upload to Supabase Storage via service key — key NEVER exposed to frontend.
    Max 50 MB.
    """
    verify_classroom_membership(teacher, classroom_id, db)

    mime_type = (file.content_type or "").lower().split(";")[0].strip()
    if mime_type not in ALLOWED_UPLOAD_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type '{mime_type}'. Allowed: PDF, PPT/PPTX, DOC/DOCX, images, audio, video."
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(file_bytes) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds 50 MB limit ({len(file_bytes) / (1024*1024):.1f} MB)."
        )

    material_kind = ALLOWED_UPLOAD_MIME_TYPES[mime_type]
    file_url: Optional[str] = None

    # Upload to Supabase Storage via REST API using server-side service key
    supabase_service_key = settings.SUPABASE_SERVICE_KEY
    supabase_url = settings.SUPABASE_URL

    if supabase_service_key and supabase_url:
        try:
            import httpx
            safe_name = (file.filename or "upload").replace(" ", "_")
            storage_path = f"teacher_materials/{teacher.id}/{int(datetime.now(timezone.utc).timestamp())}_{safe_name}"
            bucket = "inclusia-materials"
            upload_url = f"{supabase_url}/storage/v1/object/{bucket}/{storage_path}"
            async with httpx.AsyncClient(timeout=30) as client_http:
                resp = await client_http.post(
                    upload_url,
                    content=file_bytes,
                    headers={
                        "Authorization": f"Bearer {supabase_service_key}",
                        "Content-Type": mime_type,
                        "x-upsert": "true",
                    },
                )
            if resp.status_code in (200, 201):
                file_url = f"{supabase_url}/storage/v1/object/public/{bucket}/{storage_path}"
            else:
                logger.error("Supabase upload returned %s: %s", resp.status_code, resp.text[:200])
                raise HTTPException(
                    status_code=502,
                    detail=f"Storage provider rejected upload ({resp.status_code}): {resp.text[:200]}"
                )
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Supabase storage upload failed: %s", e)
            raise HTTPException(status_code=502, detail=f"Storage upload connection error: {str(e)}")
    elif settings.APP_ENV == "test":
        # In test mode without Supabase credentials, provide deterministic mock URL
        file_url = f"https://mock-storage.inclusia.internal/materials/{teacher.id}/{file.filename or 'upload'}"
    else:
        raise HTTPException(
            status_code=503,
            detail="File storage is currently unconfigured. Set SUPABASE_URL and SUPABASE_SERVICE_KEY in server environment."
        )

    material = TeacherMaterial(
        classroom_id=classroom_id,
        teacher_id=teacher.id,
        title=title.strip(),
        description=description,
        subject=subject,
        material_type=material_kind,
        mime_type=mime_type,
        file_size_bytes=len(file_bytes),
        file_url=file_url,
        is_published=True,
    )
    db.add(material)
    db.commit()
    db.refresh(material)
    return {
        "id": material.id,
        "title": material.title,
        "material_type": material.material_type,
        "file_url": material.file_url,
        "mime_type": material.mime_type,
        "file_size_bytes": material.file_size_bytes,
        "is_published": material.is_published,
        "created_at": material.created_at,
        "storage_ok": file_url is not None,
    }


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
    teacher: User = Depends(require_teacher),
):
    query = db.query(StudentProgress)
    if teacher.role != "admin":
        classroom_ids = _teacher_classroom_ids(teacher, db)
        student_ids = [str(row.student_id) for row in db.query(ClassroomEnrollment.student_id).filter(ClassroomEnrollment.classroom_id.in_(classroom_ids)).all()]
        query = query.filter(StudentProgress.student_id.in_(student_ids))
    rows = query.order_by(StudentProgress.id.desc()).limit(200).all()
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
    if student_id:
        student = db.query(User).filter(User.id == int(student_id), User.role == "student").first()
    if not student and student_email_q:
        student = db.query(User).filter(User.email == student_email_q, User.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found.")

    if not student.parent_email:
        raise HTTPException(
            status_code=422,
            detail=f"Student '{student.name}' does not have a parent email configured."
        )

    # Build a simple progress summary from real DB data
    subs = (
        db.query(AssignmentSubmission)
        .filter(AssignmentSubmission.student_id == str(student.id))
        .order_by(AssignmentSubmission.submitted_at.desc())
        .limit(5)
        .all()
    )
    progress_rows = (
        db.query(StudentProgress)
        .filter(StudentProgress.student_id == str(student.id))
        .order_by(StudentProgress.id.desc())
        .limit(5)
        .all()
    )
    submission_lines = [
        f"  - Assignment #{s.assignment_id}: {s.status}" + (f", grade {s.grade}" if s.grade else "")
        for s in subs
    ]
    progress_lines = [
        f"  - Lesson #{p.lesson_id}: {p.completion_percentage}% complete ({p.status})"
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
