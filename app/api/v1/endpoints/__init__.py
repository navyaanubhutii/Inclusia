from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.lessons import router as lessons_router
from app.api.v1.endpoints.announcements import router as announcements_router
from app.api.v1.endpoints.teacher import router as teacher_router
from app.api.v1.endpoints.classroom import router as classroom_router
from app.api.v1.endpoints.auth import router as auth_router

__all__ = [
    "health_router",
    "lessons_router",
    "announcements_router",
    "teacher_router",
    "classroom_router",
    "auth_router",
]
