"""Authenticated, classroom-scoped progress for built-in and published teacher lessons."""
import json
import re
from pathlib import Path
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import case, func
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.models.lesson import Lesson
from app.models.progress import ClassroomLearningProgress
from app.models.user import User, ClassroomEnrollment

CATALOG = json.loads(Path(__file__).with_name("curriculum_progress.json").read_text())


class ProgressInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lesson_key: str = Field(min_length=1, max_length=100)
    accessibility_mode: Literal["blind", "deaf"]
    sections_seen: int = Field(ge=1)
    answers: list[int] = Field(default_factory=list, max_length=100)


def lesson_details(db: Session, key: str, mode: str):
    if key in CATALOG:
        return CATALOG[key]
    if re.fullmatch(r"teacher-[1-9][0-9]{0,9}", key):
        lesson = db.query(Lesson).filter_by(id=int(key[8:]), is_published=True).first()
        if lesson:
            text = lesson.content.strip()
            summary = lesson.summary
            if mode == "blind" and lesson.blind_adaptation:
                summary = lesson.blind_adaptation.audio_summary or summary
            if mode == "deaf" and lesson.deaf_adaptation:
                summary = lesson.deaf_adaptation.visual_transcript or summary
            sections = len([chunk for chunk in re.split(r"\n\s*\n", text) if chunk])
            sections += int(bool(summary and summary.strip() and summary.strip() != text))
            sections += int(bool(mode == "blind" and lesson.blind_adaptation and
                                 (lesson.blind_adaptation.screenreader_description or "").strip()))
            return {"title": lesson.title, "subject": lesson.subject, "sections": max(1, sections), "questions": []}
    raise HTTPException(404, "Published lesson not found.")


def record_progress(db: Session, student: User, classroom_id: str, body: ProgressInput):
    details = lesson_details(db, body.lesson_key, body.accessibility_mode)
    questions = details["questions"]
    if (body.sections_seen > details["sections"] or len(body.answers) > len(questions)
        or any(not 0 <= answer < q["options"] for answer, q in zip(body.answers, questions))
        or (body.answers and body.sections_seen != details["sections"])):
        raise HTTPException(422, "Invalid lesson or quiz progress.")
    seen = body.sections_seen
    answered = len(body.answers)
    total = len(questions)
    completed = seen == details["sections"] and answered == total
    score = (round(100 * sum(a == q["answer"] for a, q in zip(body.answers, questions)) / total, 2)
             if total and answered == total else None)
    values = dict(classroom_id=classroom_id, student_id=student.id, lesson_key=body.lesson_key,
                  lesson_title=details["title"], subject=details["subject"],
                  accessibility_mode=body.accessibility_mode,
                  status="completed" if completed else "in_progress",
                  completion_percentage=round(100 * seen / details["sections"], 2),
                  quiz_answered=answered, quiz_total=total, quiz_score=score)
    # Atomic upsert: retries, multiple devices and older offline events cannot
    # erase completion or a better score. No client-supplied identity or score.
    table = ClassroomLearningProgress.__table__
    insert = sqlite_insert if db.get_bind().dialect.name == "sqlite" else pg_insert
    stmt = insert(table).values(**values)
    new = stmt.excluded
    old = table.c
    stmt = stmt.on_conflict_do_update(index_elements=["classroom_id", "student_id", "lesson_key"], set_={
        "lesson_title": new.lesson_title, "subject": new.subject,
        "accessibility_mode": new.accessibility_mode,
        "status": case((old.status == "completed", old.status), else_=new.status),
        "completion_percentage": case((old.completion_percentage > new.completion_percentage, old.completion_percentage), else_=new.completion_percentage),
        "quiz_answered": case((old.quiz_answered > new.quiz_answered, old.quiz_answered), else_=new.quiz_answered),
        "quiz_total": new.quiz_total,
        "quiz_score": case((new.quiz_score.is_(None), old.quiz_score),
                           (old.quiz_score.is_(None), new.quiz_score),
                           (old.quiz_score > new.quiz_score, old.quiz_score), else_=new.quiz_score),
        "updated_at": func.now(),
    })
    db.execute(stmt)
    db.commit()
    return db.query(ClassroomLearningProgress).filter_by(classroom_id=classroom_id,
        student_id=student.id, lesson_key=body.lesson_key).one()


def serialize(row, student):
    return dict(id=str(row.id), classroom_id=row.classroom_id, student_id=str(student.id),
                student_name=student.name, lesson_id=row.lesson_key, lesson_title=row.lesson_title,
                subject=row.subject, accessibility_mode=row.accessibility_mode, status=row.status,
                completion_percentage=row.completion_percentage, quiz_answered=row.quiz_answered,
                quiz_total=row.quiz_total, quiz_score=row.quiz_score, updated_at=row.updated_at)


def classroom_report(db: Session, classroom_ids: list[str]):
    students = (db.query(ClassroomEnrollment.classroom_id, User)
        .join(User, User.id == ClassroomEnrollment.student_id)
        .filter(ClassroomEnrollment.classroom_id.in_(classroom_ids), User.role == "student", User.is_active.is_(True))
        .order_by(User.name, User.id).distinct().all())
    records = (db.query(ClassroomLearningProgress)
        .filter(ClassroomLearningProgress.classroom_id.in_(classroom_ids))
        .order_by(ClassroomLearningProgress.updated_at.desc(), ClassroomLearningProgress.id.desc()).all())
    by_student = {}
    for row in records:
        by_student.setdefault((row.classroom_id, row.student_id), []).append(row)
    result = []
    for room, student in students:
        rows = by_student.get((room, student.id), [])
        if rows:
            result.extend(serialize(row, student) for row in rows)
        else:
            result.append(dict(id=f"none-{room}-{student.id}", classroom_id=room, student_id=str(student.id),
                student_name=student.name, lesson_id=None, lesson_title=None, subject=None,
                accessibility_mode=student.accessibility_mode, status="not_started", completion_percentage=0,
                quiz_answered=0, quiz_total=0, quiz_score=None, updated_at=None))
    return result
