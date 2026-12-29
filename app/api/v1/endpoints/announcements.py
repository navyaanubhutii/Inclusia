from typing import List
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from app.api.deps import get_db, get_current_user, require_teacher, verify_classroom_membership
from app.models.user import User
from app.services.announcement_service import announcement_service
from app.schemas.announcement import (
    AnnouncementResponse,
    AnnouncementCreate,
    BlindAnnouncementView,
    DeafAnnouncementView,
)

router = APIRouter()


@router.get(
    "",
    response_model=List[AnnouncementResponse],
    summary="List Classroom Announcements",
    description="Retrieve all announcements for a classroom."
)
def list_announcements(
    classroom_id: str = Query("main_classroom", min_length=1, max_length=100, description="Classroom identifier"),
    skip: int = Query(0, ge=0, description="Offset for pagination"),
    limit: int = Query(50, ge=1, le=100, description="Page limit"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> List[AnnouncementResponse]:
    verify_classroom_membership(user, classroom_id, db)
    return announcement_service.get_announcements(
        db=db,
        classroom_id=classroom_id,
        skip=skip,
        limit=limit
    )


@router.post(
    "",
    response_model=AnnouncementResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Classroom Announcement",
    description="Publish a teacher announcement with priority sensory delivery flags for blind and deaf students."
)
def create_announcement(
    announcement_in: AnnouncementCreate,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
) -> AnnouncementResponse:
    verify_classroom_membership(teacher, announcement_in.classroom_id, db)
    return announcement_service.create_announcement(
        db=db, announcement_in=announcement_in.model_copy(update={"author_name": teacher.name})
    )


@router.get(
    "/blind",
    response_model=List[BlindAnnouncementView],
    summary="Blind Student Announcements (Audio Priority Queue)",
    description="Retrieve classroom announcements ordered strictly by audio priority for TTS screenreader queuing."
)
def get_blind_announcements(
    classroom_id: str = Query("main_classroom", min_length=1, max_length=100, description="Classroom identifier"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> List[BlindAnnouncementView]:
    verify_classroom_membership(user, classroom_id, db)
    return announcement_service.get_blind_announcements(db=db, classroom_id=classroom_id)


@router.get(
    "/deaf",
    response_model=List[DeafAnnouncementView],
    summary="Deaf Student Announcements (Visual & ISL Delivery)",
    description="Retrieve classroom announcements formatted with visual alert styling and ISL grammatical glossing."
)
def get_deaf_announcements(
    classroom_id: str = Query("main_classroom", min_length=1, max_length=100, description="Classroom identifier"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> List[DeafAnnouncementView]:
    verify_classroom_membership(user, classroom_id, db)
    return announcement_service.get_deaf_announcements(db=db, classroom_id=classroom_id)

