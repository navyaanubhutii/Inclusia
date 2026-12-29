from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, LargeBinary, Enum as SAEnum
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base
from app.models.enums import MaterialType


class TeacherMaterial(Base):
    """Shared teacher-created educational materials, lecture notes, and board transcripts."""
    __tablename__ = "teacher_materials"

    id = Column(Integer, primary_key=True, index=True)
    classroom_id = Column(String(100), default="main_classroom", nullable=False, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id", ondelete="CASCADE"), nullable=True, index=True)
    # Teacher who uploaded this material (nullable for legacy rows without teacher_id)
    teacher_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    subject = Column(String(100), nullable=True)
    material_type = Column(
        SAEnum(MaterialType, values_callable=lambda x: [e.value for e in x]),
        default=MaterialType.NOTES,
        nullable=False
    )
    content = Column(Text, nullable=True)
    file_url = Column(String(500), nullable=True)
    mime_type = Column(String(100), nullable=True)
    file_size_bytes = Column(Integer, nullable=True)
    is_published = Column(Boolean, default=True, nullable=False)
    accessibility_notes = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    lesson = relationship("Lesson", back_populates="materials")


class MaterialFile(Base):
    """Private attachment bytes kept separately from lightweight material lists."""
    __tablename__ = "material_files"

    material_id = Column(Integer, ForeignKey("teacher_materials.id", ondelete="CASCADE"), primary_key=True)
    filename = Column(String(255), nullable=False)
    data = Column(LargeBinary, nullable=False)
