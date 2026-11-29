from __future__ import annotations
from typing import Optional
from datetime import datetime
from pydantic import BaseModel


class MaterialCreate(BaseModel):
    classroom_id: str = "main_classroom"
    lesson_id: Optional[int] = None
    title: str
    description: Optional[str] = None
    subject: Optional[str] = None
    material_type: str = "notes"  # notes | transcript | diagram | assignment | pdf | ppt | docx | audio | video | image
    content: Optional[str] = None
    file_url: Optional[str] = None
    accessibility_notes: Optional[str] = None


class MaterialOut(BaseModel):
    id: int
    classroom_id: str
    lesson_id: Optional[int]
    teacher_id: Optional[int] = None
    title: str
    description: Optional[str] = None
    subject: Optional[str] = None
    material_type: str
    content: Optional[str]
    file_url: Optional[str]
    mime_type: Optional[str] = None
    file_size_bytes: Optional[int] = None
    is_published: bool = True
    accessibility_notes: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}
