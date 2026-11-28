from __future__ import annotations
from typing import Optional
from datetime import datetime
from pydantic import BaseModel


class MaterialCreate(BaseModel):
    classroom_id: str = "main_classroom"
    lesson_id: Optional[int] = None
    title: str
    material_type: str = "notes"  # notes | transcript | diagram | assignment
    content: Optional[str] = None
    file_url: Optional[str] = None
    accessibility_notes: Optional[str] = None


class MaterialOut(BaseModel):
    id: int
    classroom_id: str
    lesson_id: Optional[int]
    title: str
    material_type: str
    content: Optional[str]
    file_url: Optional[str]
    accessibility_notes: Optional[str]
    created_at: datetime

    model_config = {"from_attributes": True}
