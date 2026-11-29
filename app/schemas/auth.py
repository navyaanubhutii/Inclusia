from typing import Optional, List
from pydantic import BaseModel, EmailStr


class UserRegister(BaseModel):
    email: EmailStr
    password: str
    name: str
    role: str = "student"  # "teacher" | "student"
    accessibility_mode: str = "universal"  # "blind" | "deaf" | "universal"
    parent_email: Optional[str] = None  # Optional parent/guardian contact for student progress reports


class UserLogin(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    role: str
    accessibility_mode: str
    classrooms: List[str] = []

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ClassroomCreate(BaseModel):
    id: str  # unique classroom slug / code
    name: str


class ClassroomOut(BaseModel):
    id: str
    name: str
    teacher_id: Optional[int]

    model_config = {"from_attributes": True}


class EnrollmentCreate(BaseModel):
    student_email: str
    classroom_id: str


class WSTicketResponse(BaseModel):
    ticket: str
    expires_in: int = 60
