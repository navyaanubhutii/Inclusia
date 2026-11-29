from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base


class User(Base):
    """User account model for teachers, students, and administrators."""
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    name = Column(String(100), nullable=False)
    role = Column(String(50), nullable=False, default="student")  # "teacher" | "student" | "admin"
    accessibility_mode = Column(String(20), default="universal", nullable=False)  # "blind" | "deaf" | "universal"
    parent_email = Column(String(255), nullable=True)   # Optional parent/guardian contact for progress reports
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    enrollments = relationship("ClassroomEnrollment", back_populates="student", cascade="all, delete-orphan")


class Classroom(Base):
    """Classroom entity linking teachers to enrolled students."""
    __tablename__ = "classrooms"

    id = Column(String(100), primary_key=True, index=True)  # e.g. "main_classroom"
    name = Column(String(255), nullable=False)
    teacher_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    teacher = relationship("User")
    enrollments = relationship("ClassroomEnrollment", back_populates="classroom", cascade="all, delete-orphan")


class ClassroomEnrollment(Base):
    """Student enrollment in a classroom."""
    __tablename__ = "classroom_enrollments"

    id = Column(Integer, primary_key=True, index=True)
    classroom_id = Column(String(100), ForeignKey("classrooms.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    enrolled_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    classroom = relationship("Classroom", back_populates="enrollments")
    student = relationship("User", back_populates="enrollments")
