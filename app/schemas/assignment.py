from __future__ import annotations
from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel


class SubmissionCreate(BaseModel):
    student_id: Optional[str] = None
    student_name: Optional[str] = None
    accessibility_mode: Optional[str] = None
    content: Optional[str] = None
    attachment_url: Optional[str] = None


class SubmissionFeedback(BaseModel):
    grade: Optional[str] = None
    feedback: Optional[str] = None
    status: str = "reviewed"


class SubmissionOut(BaseModel):
    id: int
    assignment_id: int
    student_id: str
    student_name: str
    accessibility_mode: str
    content: Optional[str]
    attachment_url: Optional[str]
    status: str
    grade: Optional[str]
    feedback: Optional[str]
    submitted_at: datetime
    reviewed_at: Optional[datetime]

    model_config = {"from_attributes": True}


class AssignmentCreate(BaseModel):
    classroom_id: str = "main_classroom"
    title: str
    instructions: str
    subject: str
    grade_level: str
    deadline: Optional[str] = None
    attached_resource_url: Optional[str] = None
    teacher_id: str = "teacher_1"


class AssignmentOut(BaseModel):
    id: int
    classroom_id: str
    title: str
    instructions: str
    subject: str
    grade_level: str
    deadline: Optional[str]
    attached_resource_url: Optional[str]
    teacher_id: str
    created_at: datetime
    submissions: List[SubmissionOut] = []

    model_config = {"from_attributes": True}


class AssignmentBrief(BaseModel):
    """Lightweight assignment summary for classroom feeds (no submissions list)."""
    id: int
    classroom_id: str
    title: str
    instructions: str
    subject: str
    grade_level: str
    deadline: Optional[str]
    attached_resource_url: Optional[str]
    teacher_id: str
    created_at: datetime

    model_config = {"from_attributes": True}
