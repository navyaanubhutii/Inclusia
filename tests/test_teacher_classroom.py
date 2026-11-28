"""
Tests for Phases 3–6: Teacher Dashboard, Classroom Feed, Assignments,
Role-based authorization, and security checks.
"""
import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch

from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


VALID_TOKEN = "test-teacher-secret"
BAD_TOKEN = "wrong-token"


@pytest.fixture(autouse=True)
def patch_teacher_key(monkeypatch):
    """Set TEACHER_SECRET_KEY to a known value for all tests in this module."""
    from app.core import config
    monkeypatch.setattr(config.settings, "TEACHER_SECRET_KEY", VALID_TOKEN)


# ---------------------------------------------------------------------------
# Phase 6 — Authorization
# ---------------------------------------------------------------------------

def test_teacher_dashboard_no_token_returns_403(client):
    res = client.get("/api/v1/teacher/dashboard")
    assert res.status_code in (403, 503)


def test_teacher_dashboard_bad_token_returns_403(client):
    res = client.get("/api/v1/teacher/dashboard", headers={"X-Teacher-Token": BAD_TOKEN})
    assert res.status_code == 403


def test_teacher_dashboard_valid_token_returns_200(client):
    res = client.get("/api/v1/teacher/dashboard", headers={"X-Teacher-Token": VALID_TOKEN})
    assert res.status_code == 200
    data = res.json()
    assert "lesson_count" in data
    assert "assignment_count" in data
    assert "pending_review_count" in data


# ---------------------------------------------------------------------------
# Phase 3 — Materials
# ---------------------------------------------------------------------------

def test_teacher_create_material(client):
    payload = {
        "title": "Math Notes Chapter 1",
        "material_type": "notes",
        "content": "Chapter 1 covers algebra basics.",
        "classroom_id": "main_classroom",
    }
    res = client.post(
        "/api/v1/teacher/materials",
        json=payload,
        headers={"X-Teacher-Token": VALID_TOKEN},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["title"] == payload["title"]
    assert data["material_type"] == "notes"
    assert data["id"] > 0


def test_teacher_list_materials(client):
    res = client.get("/api/v1/teacher/materials", headers={"X-Teacher-Token": VALID_TOKEN})
    assert res.status_code == 200
    assert isinstance(res.json(), list)


def test_teacher_create_material_no_auth(client):
    res = client.post("/api/v1/teacher/materials", json={"title": "X", "material_type": "notes"})
    assert res.status_code in (403, 503)


# ---------------------------------------------------------------------------
# Phase 3 — Assignments
# ---------------------------------------------------------------------------

def test_teacher_create_assignment(client):
    payload = {
        "title": "Essay on Climate Change",
        "instructions": "Write a 500-word essay on the effects of climate change.",
        "subject": "Science",
        "grade_level": "Grade 8",
        "deadline": "2027-01-01T00:00:00",
        "classroom_id": "main_classroom",
    }
    res = client.post(
        "/api/v1/teacher/assignments",
        json=payload,
        headers={"X-Teacher-Token": VALID_TOKEN},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["title"] == payload["title"]
    assert data["subject"] == "Science"
    assert data["id"] > 0


def test_teacher_list_assignments(client):
    res = client.get("/api/v1/teacher/assignments", headers={"X-Teacher-Token": VALID_TOKEN})
    assert res.status_code == 200
    assert isinstance(res.json(), list)


def test_teacher_create_assignment_no_auth(client):
    res = client.post(
        "/api/v1/teacher/assignments",
        json={"title": "X", "instructions": "X", "subject": "X", "grade_level": "1"},
    )
    assert res.status_code in (403, 503)


# ---------------------------------------------------------------------------
# Phase 4 — Student Classroom Feed
# ---------------------------------------------------------------------------

def test_classroom_feed_returns_dict(client):
    res = client.get("/api/v1/classroom/main_classroom/feed")
    assert res.status_code == 200
    data = res.json()
    assert "announcements" in data
    assert "assignments" in data
    assert isinstance(data["announcements"], list)
    assert isinstance(data["assignments"], list)


def test_classroom_assignments_list(client):
    res = client.get("/api/v1/classroom/main_classroom/assignments")
    assert res.status_code == 200
    assert isinstance(res.json(), list)


def test_student_submit_assignment(client):
    # First create an assignment as teacher
    asgn_res = client.post(
        "/api/v1/teacher/assignments",
        json={
            "title": "Submit Test Assignment",
            "instructions": "Test instructions.",
            "subject": "Test",
            "grade_level": "Grade 5",
            "classroom_id": "main_classroom",
        },
        headers={"X-Teacher-Token": VALID_TOKEN},
    )
    assert asgn_res.status_code == 201
    asgn_id = asgn_res.json()["id"]

    # Student submits
    sub_res = client.post(
        f"/api/v1/classroom/main_classroom/assignments/{asgn_id}/submit",
        json={
            "student_id": "student_42",
            "student_name": "Priya",
            "accessibility_mode": "blind",
            "content": "This is my answer.",
        },
    )
    assert sub_res.status_code == 201
    data = sub_res.json()
    assert data["student_id"] == "student_42"
    assert data["status"] == "submitted"
    assert data["id"] > 0


def test_student_submit_wrong_classroom_returns_404(client):
    # Create assignment in main_classroom, try to submit via different classroom
    asgn_res = client.post(
        "/api/v1/teacher/assignments",
        json={
            "title": "Classroom isolation test",
            "instructions": "X",
            "subject": "X",
            "grade_level": "Grade 1",
            "classroom_id": "main_classroom",
        },
        headers={"X-Teacher-Token": VALID_TOKEN},
    )
    asgn_id = asgn_res.json()["id"]

    res = client.post(
        f"/api/v1/classroom/other_classroom/assignments/{asgn_id}/submit",
        json={"student_id": "s1", "content": "test"},
    )
    assert res.status_code == 404


def test_teacher_submit_feedback(client):
    # Create assignment + submission
    asgn_res = client.post(
        "/api/v1/teacher/assignments",
        json={
            "title": "Feedback Test",
            "instructions": "X",
            "subject": "X",
            "grade_level": "Grade 6",
            "classroom_id": "main_classroom",
        },
        headers={"X-Teacher-Token": VALID_TOKEN},
    )
    asgn_id = asgn_res.json()["id"]

    sub_res = client.post(
        f"/api/v1/classroom/main_classroom/assignments/{asgn_id}/submit",
        json={"student_id": "s99", "content": "My answer"},
    )
    sub_id = sub_res.json()["id"]

    # Teacher provides feedback
    fb_res = client.post(
        f"/api/v1/teacher/assignments/{asgn_id}/feedback/{sub_id}",
        json={"grade": "A", "feedback": "Excellent work!", "status": "reviewed"},
        headers={"X-Teacher-Token": VALID_TOKEN},
    )
    assert fb_res.status_code == 200
    data = fb_res.json()
    assert data["grade"] == "A"
    assert data["status"] == "reviewed"
    assert data["reviewed_at"] is not None


def test_feedback_no_auth_returns_403(client):
    res = client.post(
        "/api/v1/teacher/assignments/1/feedback/1",
        json={"grade": "B"},
    )
    assert res.status_code in (403, 503)


# ---------------------------------------------------------------------------
# Phase 6 — Security: /config never leaks secrets
# ---------------------------------------------------------------------------

def test_config_does_not_leak_teacher_secret(client):
    res = client.get("/config")
    assert res.status_code == 200
    text = res.text
    assert VALID_TOKEN not in text
    assert "TEACHER_SECRET_KEY" not in text
    assert "GEMINI_API_KEY" not in text
    assert "GROQ_API_KEY" not in text
    assert "DATABASE_URL" not in text


def test_classroom_materials_no_auth(client):
    """Student endpoint — no auth required."""
    res = client.get("/api/v1/classroom/main_classroom/materials")
    assert res.status_code == 200


def test_student_submissions_requires_student_id(client):
    res = client.get("/api/v1/classroom/main_classroom/submissions")
    assert res.status_code == 422  # student_id query param is required
