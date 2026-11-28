from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base


class Assignment(Base):
    """Classroom assignments issued by teachers for student completion."""
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, index=True)
    classroom_id = Column(String(100), default="main_classroom", nullable=False, index=True)
    title = Column(String(255), nullable=False)
    instructions = Column(Text, nullable=False)
    subject = Column(String(100), nullable=False, index=True)
    grade_level = Column(String(50), nullable=False)
    deadline = Column(String(100), nullable=True)
    attached_resource_url = Column(String(500), nullable=True)
    teacher_id = Column(String(100), default="teacher_1", nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    submissions = relationship(
        "AssignmentSubmission",
        back_populates="assignment",
        cascade="all, delete-orphan",
        order_by="desc(AssignmentSubmission.submitted_at)"
    )


class AssignmentSubmission(Base):
    """Student work submissions for an assignment."""
    __tablename__ = "assignment_submissions"

    id = Column(Integer, primary_key=True, index=True)
    assignment_id = Column(Integer, ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(String(100), nullable=False, index=True)
    student_name = Column(String(100), default="Student", nullable=False)
    accessibility_mode = Column(String(20), default="universal", nullable=False)  # blind | deaf | universal
    content = Column(Text, nullable=True)  # Student response text / Braille transcript
    attachment_url = Column(String(500), nullable=True)
    status = Column(String(50), default="submitted", nullable=False)  # submitted | reviewed
    grade = Column(String(50), nullable=True)
    feedback = Column(Text, nullable=True)

    submitted_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    assignment = relationship("Assignment", back_populates="submissions")
