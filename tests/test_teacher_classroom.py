"""
Security & Authorization Test Suite for Inclusia.
Tests authentication, token validation, student identity spoofing prevention,
classroom isolation, and WebSocket authorization for teachers and students.
"""
import uuid
import secrets
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app
from app.core.database import SessionLocal, init_db
from app.models.user import User, Classroom, ClassroomEnrollment
from app.models.assignment import Assignment, AssignmentSubmission
from app.core.security import get_password_hash, create_access_token


@pytest.fixture(scope="module")
def client():
    init_db()
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def auth_setup():
    """Seed distinct teachers, students, and classrooms for authorization testing."""
    with SessionLocal() as db:
        # Teacher 1
        t1 = db.query(User).filter(User.email == "t1@inclusia.edu").first()
        if not t1:
            t1 = User(
                email="t1@inclusia.edu",
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                name="Teacher One",
                role="teacher",
            )
            db.add(t1)
            db.flush()

        # Teacher 2 (different classroom)
        t2 = db.query(User).filter(User.email == "t2@inclusia.edu").first()
        if not t2:
            t2 = User(
                email="t2@inclusia.edu",
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                name="Teacher Two",
                role="teacher",
            )
            db.add(t2)
            db.flush()

        # Student 1
        s1 = db.query(User).filter(User.email == "s1@inclusia.edu").first()
        if not s1:
            s1 = User(
                email="s1@inclusia.edu",
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                name="Student One",
                role="student",
                accessibility_mode="blind",
            )
            db.add(s1)
            db.flush()

        # Student 2
        s2 = db.query(User).filter(User.email == "s2@inclusia.edu").first()
        if not s2:
            s2 = User(
                email="s2@inclusia.edu",
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
                name="Student Two",
                role="student",
                accessibility_mode="deaf",
            )
            db.add(s2)
            db.flush()

        # Classroom 1 (owned by t1)
        c1 = db.query(Classroom).filter(Classroom.id == "c1_room").first()
        if not c1:
            c1 = Classroom(id="c1_room", name="Classroom 1", teacher_id=t1.id)
            db.add(c1)
            db.flush()

        # Classroom 2 (owned by t2)
        c2 = db.query(Classroom).filter(Classroom.id == "c2_room").first()
        if not c2:
            c2 = Classroom(id="c2_room", name="Classroom 2", teacher_id=t2.id)
            db.add(c2)
            db.flush()

        # Enroll s1 in c1 only
        if not db.query(ClassroomEnrollment).filter_by(classroom_id=c1.id, student_id=s1.id).first():
            db.add(ClassroomEnrollment(classroom_id=c1.id, student_id=s1.id))

        # Enroll s2 in c2 only
        if not db.query(ClassroomEnrollment).filter_by(classroom_id=c2.id, student_id=s2.id).first():
            db.add(ClassroomEnrollment(classroom_id=c2.id, student_id=s2.id))

        db.commit()

        t1_token = create_access_token({"sub": str(t1.id), "email": t1.email, "role": "teacher"})
        t2_token = create_access_token({"sub": str(t2.id), "email": t2.email, "role": "teacher"})
        s1_token = create_access_token({"sub": str(s1.id), "email": s1.email, "role": "student"})
        s2_token = create_access_token({"sub": str(s2.id), "email": s2.email, "role": "student"})

        return {
            "t1_token": t1_token,
            "t2_token": t2_token,
            "s1_token": s1_token,
            "s2_token": s2_token,
            "c1_id": "c1_room",
            "c2_id": "c2_room",
            "s1_id": s1.id,
            "s2_id": s2.id,
            "s1_email": s1.email,
            "s2_email": s2.email,
        }


# ===========================================================================
# 1. Missing and Invalid Teacher Credentials
# ===========================================================================

def test_teacher_dashboard_missing_token_returns_401(client):
    res = client.get("/api/v1/teacher/dashboard")
    assert res.status_code == 401


def test_teacher_dashboard_invalid_token_returns_401(client):
    res = client.get("/api/v1/teacher/dashboard", headers={"Authorization": "Bearer invalid_garbage_token"})
    assert res.status_code == 401


def test_teacher_dashboard_student_token_returns_403(client, auth_setup):
    res = client.get(
        "/api/v1/teacher/dashboard",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert res.status_code == 403


def test_teacher_create_assignment_missing_auth_returns_401(client):
    res = client.post(
        "/api/v1/teacher/assignments",
        json={"title": "Test", "instructions": "X", "subject": "Math", "grade_level": "Grade 5"},
    )
    assert res.status_code == 401


def test_teacher_create_material_missing_auth_returns_401(client):
    res = client.post(
        "/api/v1/teacher/materials",
        json={"title": "Notes", "material_type": "notes"},
    )
    assert res.status_code == 401


# ===========================================================================
# 2. Unauthorized Teacher WebSocket Connections
# ===========================================================================

def test_teacher_ws_missing_token_rejected(client, auth_setup):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}"):
            pass
    assert exc.value.code == 1008


def test_teacher_ws_invalid_token_rejected(client, auth_setup):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}?token=invalid_jwt"):
            pass
    assert exc.value.code == 1008


def test_teacher_ws_student_token_rejected(client, auth_setup):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}?token={auth_setup['s1_token']}"):
            pass
    assert exc.value.code == 1008


def test_teacher_ws_wrong_classroom_rejected(client, auth_setup):
    # Teacher 2 tries to connect to Teacher 1's classroom
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}?token={auth_setup['t2_token']}"):
            pass
    assert exc.value.code == 1008


def test_teacher_ws_authorized_connects_successfully(client, auth_setup):
    with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}?token={auth_setup['t1_token']}") as ws:
        # Connected successfully
        ws.send_text('{"type": "teacher_message", "text": "Welcome class"}')


# ===========================================================================
# 3. Student Identity Spoofing Prevention
# ===========================================================================

def test_student_submission_derives_identity_from_token(client, auth_setup):
    # Teacher 1 creates assignment in c1
    asgn_res = client.post(
        "/api/v1/teacher/assignments",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
        json={
            "classroom_id": auth_setup["c1_id"],
            "title": "Algebra Quiz",
            "instructions": "Solve equations",
            "subject": "Math",
            "grade_level": "Grade 6",
        },
    )
    assert asgn_res.status_code == 201
    asgn_id = asgn_res.json()["id"]

    # Student 1 submits, attempting to spoof student_id as "impersonated_student@inclusia.edu"
    sub_res = client.post(
        f"/api/v1/classroom/{auth_setup['c1_id']}/assignments/{asgn_id}/submit",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
        json={
            "student_id": "impersonated_student@inclusia.edu",
            "student_name": "Hacked Name",
            "content": "My honest solution",
        },
    )
    assert sub_res.status_code == 201
    data = sub_res.json()
    # Verified: server ignored the body's spoofed student_id and derived it from s1_token!
    assert data["student_id"] == str(auth_setup["s1_id"])
    assert data["student_name"] == "Student One"


# ===========================================================================
# 4. Accessing Another Student's Submissions & Isolation
# ===========================================================================

def test_student_cannot_view_other_students_submissions(client, auth_setup):
    # s1 views submissions in c1 - attempting to view s2's submissions via query params
    res = client.get(
        f"/api/v1/classroom/{auth_setup['c1_id']}/submissions?student_id={auth_setup['s2_id']}",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert res.status_code == 200
    submissions = res.json()
    # 1. Student can see their own submissions
    # 2. All returned submissions MUST belong to s1 (database ID), regardless of query param
    assert len(submissions) >= 1
    for sub in submissions:
        assert sub["student_id"] in (str(auth_setup["s1_id"]), auth_setup["s1_email"])
        assert sub["student_id"] not in (str(auth_setup["s2_id"]), auth_setup["s2_email"])

    # 3. Existing teacher submission views continue working:
    # Teacher 1 views submissions in classroom 1
    t_res = client.get(
        f"/api/v1/classroom/{auth_setup['c1_id']}/submissions",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
    )
    assert t_res.status_code == 200
    assert len(t_res.json()) >= 1

    # Teacher 1 filters by student ID
    t_filtered = client.get(
        f"/api/v1/classroom/{auth_setup['c1_id']}/submissions?student_id={auth_setup['s1_id']}",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
    )
    assert t_filtered.status_code == 200
    assert len(t_filtered.json()) >= 1


def test_student_cannot_access_unauthorized_classroom_submissions(client, auth_setup):
    # s1 (enrolled only in c1) tries to view submissions in c2
    res = client.get(
        f"/api/v1/classroom/{auth_setup['c2_id']}/submissions",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert res.status_code == 403


# ===========================================================================
# 5. Accessing an Unauthorized Classroom (Cross-Classroom Authorization)
# ===========================================================================

def test_student_cannot_access_unauthorized_classroom_feed(client, auth_setup):
    # s1 attempts to read c2's feed
    res = client.get(
        f"/api/v1/classroom/{auth_setup['c2_id']}/feed",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert res.status_code == 403


def test_student_cannot_submit_to_unauthorized_classroom(client, auth_setup):
    # Create an assignment in c2 by t2
    asgn_res = client.post(
        "/api/v1/teacher/assignments",
        headers={"Authorization": f"Bearer {auth_setup['t2_token']}"},
        json={
            "classroom_id": auth_setup["c2_id"],
            "title": "History Essay",
            "instructions": "Write essay",
            "subject": "History",
            "grade_level": "Grade 7",
        },
    )
    assert asgn_res.status_code == 201
    c2_asgn_id = asgn_res.json()["id"]

    # s1 attempts to submit to c2
    res = client.post(
        f"/api/v1/classroom/{auth_setup['c2_id']}/assignments/{c2_asgn_id}/submit",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
        json={"content": "Unauthorized submission"},
    )
    assert res.status_code == 403


def test_teacher_cannot_manage_another_teachers_classroom(client, auth_setup):
    # t1 attempts to create assignment in c2 (owned by t2)
    res = client.post(
        "/api/v1/teacher/assignments",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
        json={
            "classroom_id": auth_setup["c2_id"],
            "title": "Intrusion Test",
            "instructions": "X",
            "subject": "X",
            "grade_level": "Grade 1",
        },
    )
    assert res.status_code == 403


# ===========================================================================
# 6. Student WebSocket Authorization & Message Type Restrictions
# ===========================================================================

def test_student_ws_missing_token_rejected(client, auth_setup):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/student/blind?classroom_id={auth_setup['c1_id']}"):
            pass
    assert exc.value.code == 1008


def test_student_ws_unauthorized_classroom_rejected(client, auth_setup):
    # s1 tries to connect to c2
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/student/blind?classroom_id={auth_setup['c2_id']}&token={auth_setup['s1_token']}"):
            pass
    assert exc.value.code == 1008


def test_student_ws_blocks_privileged_teacher_messages(client, auth_setup):
    with client.websocket_connect(
        f"/ws/student/blind?classroom_id={auth_setup['c1_id']}&token={auth_setup['s1_token']}"
    ) as ws:
        # Student attempts to send a teacher_message
        ws.send_text('{"type": "teacher_message", "text": "I am teacher now"}')
        resp = ws.receive_json()
        assert resp["type"] == "error"
        assert "Unauthorized message type" in resp["message"]

        # Student attempts to send a board_note
        ws.send_text('{"type": "board_note", "text": "Hacked board note"}')
        resp = ws.receive_json()
        assert resp["type"] == "error"

        # Student sends an allowed student message
        ws.send_text('{"type": "student_response", "text": "Here is my answer"}')


# ===========================================================================
# 7. Authorized Teacher & Student End-to-End Workflow
# ===========================================================================

def test_auth_registration_login_and_me(client):
    unique_email = f"student_{uuid.uuid4().hex[:8]}@example.com"
    test_password = secrets.token_urlsafe(32)
    # Register new student
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": unique_email,
            "password": test_password,
            "name": "New Student",
            "role": "student",
            "accessibility_mode": "blind",
        },
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert "access_token" in reg_data
    assert reg_data["user"]["email"] == unique_email

    # Login
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": unique_email, "password": test_password},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    # Get /me
    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["email"] == unique_email
    assert me_res.json()["accessibility_mode"] == "blind"

    # Login with bad password
    bad_res = client.post(
        "/api/v1/auth/login",
        json={"email": unique_email, "password": secrets.token_urlsafe(32)},
    )
    assert bad_res.status_code == 401


def test_authorized_workflow_teacher_and_student(client, auth_setup):
    # 1. Teacher 1 creates assignment
    create_res = client.post(
        "/api/v1/teacher/assignments",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
        json={
            "classroom_id": auth_setup["c1_id"],
            "title": "Science Plant Cell",
            "instructions": "Describe chloroplasts and cell wall functions",
            "subject": "Biology",
            "grade_level": "Grade 8",
        },
    )
    assert create_res.status_code == 201
    asgn_id = create_res.json()["id"]

    # 2. Student 1 reads classroom feed
    feed_res = client.get(
        f"/api/v1/classroom/{auth_setup['c1_id']}/feed",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert feed_res.status_code == 200
    feed = feed_res.json()
    assert any(a["id"] == asgn_id for a in feed["assignments"])

    # 3. Student 1 submits answer
    sub_res = client.post(
        f"/api/v1/classroom/{auth_setup['c1_id']}/assignments/{asgn_id}/submit",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
        json={"content": "Chloroplasts conduct photosynthesis"},
    )
    assert sub_res.status_code == 201
    sub_id = sub_res.json()["id"]
    assert sub_res.json()["student_id"] == str(auth_setup["s1_id"])

    # 4. Teacher 1 grades and provides feedback
    grade_res = client.post(
        f"/api/v1/teacher/assignments/{asgn_id}/feedback/{sub_id}",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
        json={"grade": "A+", "feedback": "Accurate description!", "status": "reviewed"},
    )
    assert grade_res.status_code == 200
    assert grade_res.json()["grade"] == "A+"
    assert grade_res.json()["status"] == "reviewed"

    # 5. Student 1 views their own submissions and verifies feedback
    my_subs = client.get(
        f"/api/v1/classroom/{auth_setup['c1_id']}/submissions",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert my_subs.status_code == 200
    matched = [s for s in my_subs.json() if s["id"] == sub_id]
    assert len(matched) == 1
    assert matched[0]["grade"] == "A+"
    assert matched[0]["feedback"] == "Accurate description!"


def test_ws_ticket_generation_and_single_use(client, auth_setup):
    """
    Test short-lived, single-use WebSocket ticket pattern:
    1. Unauthenticated ticket request returns 401.
    2. Authenticated teacher requests ticket -> 200 with ticket and expires_in.
    3. Teacher connects to WS using ticket -> succeeds.
    4. Immediate reconnection using the SAME ticket fails (single-use enforced).
    5. Ticket generated for classroom 1 cannot be used for classroom 2.
    """
    # 1. Unauthenticated request
    unauth_res = client.post("/api/v1/auth/ws-ticket")
    assert unauth_res.status_code == 401

    # 2. Authenticated teacher ticket
    t_res = client.post(
        f"/api/v1/auth/ws-ticket?classroom_id={auth_setup['c1_id']}",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
    )
    assert t_res.status_code == 200
    t_data = t_res.json()
    assert "ticket" in t_data
    ticket = t_data["ticket"]
    assert t_data["expires_in"] == 60

    # 3. Connect teacher WS using ticket -> succeeds
    with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}?ticket={ticket}") as ws:
        ws.send_text('{"type": "teacher_message", "text": "Testing ticket auth"}')

    # 4. Attempt to reuse the SAME ticket -> rejected because it was consumed (single-use)
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/teacher/{auth_setup['c1_id']}?ticket={ticket}"):
            pass
    assert exc.value.code == 1008

    # 5. Ticket bound to classroom 1 rejected if used for classroom 2
    c1_ticket_res = client.post(
        f"/api/v1/auth/ws-ticket?classroom_id={auth_setup['c1_id']}",
        headers={"Authorization": f"Bearer {auth_setup['t1_token']}"},
    )
    c1_ticket = c1_ticket_res.json()["ticket"]
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect(f"/ws/teacher/{auth_setup['c2_id']}?ticket={c1_ticket}"):
            pass
    assert exc.value.code == 1008

    # 6. Student connects with student ticket
    s_ticket_res = client.post(
        f"/api/v1/auth/ws-ticket?classroom_id={auth_setup['c1_id']}",
        headers={"Authorization": f"Bearer {auth_setup['s1_token']}"},
    )
    assert s_ticket_res.status_code == 200
    s_ticket = s_ticket_res.json()["ticket"]
    with client.websocket_connect(f"/ws/student/blind?classroom_id={auth_setup['c1_id']}&ticket={s_ticket}") as ws:
        ws.send_text('{"type": "student_response", "text": "Ticket worked!"}')


def test_teacher_file_upload_validation(client, auth_setup):
    """Test file upload validation (unsupported MIME, empty file, and valid upload)."""
    headers = {"Authorization": f"Bearer {auth_setup['t1_token']}"}

    # 1. Unsupported MIME type
    bad_file = ("script.exe", b"malicious binary", "application/x-msdownload")
    res = client.post(
        "/api/v1/teacher/materials/upload",
        data={"title": "Malicious", "classroom_id": auth_setup["c1_id"]},
        files={"file": bad_file},
        headers=headers,
    )
    assert res.status_code == 415

    # 2. Empty file
    empty_file = ("notes.pdf", b"", "application/pdf")
    res = client.post(
        "/api/v1/teacher/materials/upload",
        data={"title": "Empty PDF", "classroom_id": auth_setup["c1_id"]},
        files={"file": empty_file},
        headers=headers,
    )
    assert res.status_code == 400

    # 3. Valid PDF upload
    valid_pdf = ("notes.pdf", b"%PDF-1.4 sample content", "application/pdf")
    res = client.post(
        "/api/v1/teacher/materials/upload",
        data={"title": "Class Notes PDF", "classroom_id": auth_setup["c1_id"], "subject": "Science"},
        files={"file": valid_pdf},
        headers=headers,
    )
    assert res.status_code == 201
    data = res.json()
    assert data["title"] == "Class Notes PDF"
    assert data["material_type"] == "pdf"
    assert data["mime_type"] == "application/pdf"
    assert data["is_published"] is True
    mat_id = data["id"]

    # 4. Unpublish and publish material
    res_unpub = client.patch(f"/api/v1/teacher/materials/{mat_id}/unpublish", headers=headers)
    assert res_unpub.status_code == 200
    assert res_unpub.json()["is_published"] is False

    res_pub = client.patch(f"/api/v1/teacher/materials/{mat_id}/publish", headers=headers)
    assert res_pub.status_code == 200
    assert res_pub.json()["is_published"] is True

    # 5. Delete material
    res_del = client.delete(f"/api/v1/teacher/materials/{mat_id}", headers=headers)
    assert res_del.status_code == 204


def test_teacher_create_and_publish_lesson(client, auth_setup):
    """Test lesson creation, adaptation generation, and publish toggle."""
    headers = {"Authorization": f"Bearer {auth_setup['t1_token']}"}

    payload = {
        "title": "Plant Respiration",
        "subject": "Biology",
        "grade_level": "Class 8",
        "content": "Plants take in oxygen and give out carbon dioxide during respiration at night.",
        "summary": "Plant respiration summary.",
    }
    res = client.post("/api/v1/teacher/lessons", json=payload, headers=headers)
    assert res.status_code == 201
    lesson = res.json()
    lesson_id = lesson["id"]
    assert lesson["title"] == "Plant Respiration"
    assert lesson["blind_adaptation"] is not None
    assert lesson["deaf_adaptation"] is not None

    # Unpublish lesson
    unpub = client.patch(f"/api/v1/teacher/lessons/{lesson_id}/unpublish", headers=headers)
    assert unpub.status_code == 200
    assert unpub.json()["is_published"] is False

    # Publish lesson
    pub = client.patch(f"/api/v1/teacher/lessons/{lesson_id}/publish", headers=headers)
    assert pub.status_code == 200
    assert pub.json()["is_published"] is True


def test_teacher_notify_parent_workflow(client, auth_setup, monkeypatch):
    """Report actual progress, including zero scores, only for the teacher's classrooms."""
    import httpx
    from app.core.config import settings
    from app.models.progress import ClassroomLearningProgress

    headers = {"Authorization": f"Bearer {auth_setup['t1_token']}"}
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": f"stud_parent_{uuid.uuid4().hex[:6]}@example.com",
            "password": secrets.token_urlsafe(32),
            "name": "Rohan With Parent",
            "role": "student",
            "accessibility_mode": "blind",
            "parent_email": "parent.rohan@example.com",
        },
    )
    assert reg_res.status_code == 201
    student_id = reg_res.json()["user"]["id"]
    with SessionLocal() as db:
        for classroom, title, score in [(auth_setup["c1_id"], "Visible fractions", 0),
                                         (auth_setup["c2_id"], "Private geography", 100)]:
            db.add(ClassroomEnrollment(classroom_id=classroom, student_id=student_id))
            db.add(ClassroomLearningProgress(
                classroom_id=classroom, student_id=student_id, lesson_key="math-fractions",
                lesson_title=title, subject="Maths", accessibility_mode="blind",
                status="completed", completion_percentage=100, quiz_answered=3,
                quiz_total=3, quiz_score=score,
            ))
            assignment = Assignment(classroom_id=classroom, title=title, instructions="Answer",
                                    subject="Maths", grade_level="6")
            db.add(assignment)
            db.flush()
            db.add(AssignmentSubmission(assignment_id=assignment.id, student_id=str(student_id)))
            if classroom == auth_setup["c1_id"]:
                allowed_assignment = assignment.id
            else:
                private_assignment = assignment.id
        db.commit()

    captured = []
    class FakeClient:
        def __init__(self, **kwargs):
            pass
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            pass
        async def post(self, url, json):
            captured.append(json)
            return httpx.Response(200)

    monkeypatch.setattr(settings, "N8N_WEBHOOK_URL", "https://example.invalid/webhook")
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    notify_res = client.post(
        "/api/v1/teacher/notify-parent",
        json={"student_id": student_id, "message": "Keep up the good work!"},
        headers=headers,
    )
    assert notify_res.status_code == 200
    assert notify_res.json()["status"] == "sent"
    assert captured[0]["email"] == "parent.rohan@example.com"
    report = captured[0]["message"]
    assert "Visible fractions (Maths): 100% complete (completed), quiz score 0%" in report
    assert "Private geography" not in report
    assert f"Assignment #{allowed_assignment}:" in report
    assert f"Assignment #{private_assignment}:" not in report
    assert "Keep up the good work!" in report
    assert client.post("/api/v1/teacher/notify-parent",
        json={"student_id": auth_setup["s2_id"]}, headers=headers).status_code == 403
    assert client.post("/api/v1/teacher/notify-parent",
        json={"student_id": "not-an-id"}, headers=headers).status_code == 422
    assert len(captured) == 1


def test_legacy_material_with_null_teacher_id_preserved_and_authorized(client, auth_setup):
    """
    Ensure existing/legacy TeacherMaterial records created before the schema migration
    (which have teacher_id = NULL) remain fully accessible and editable by the authorized
    teacher of their classroom, while remaining protected from other classrooms.
    """
    from app.models.material import TeacherMaterial
    from app.core.database import SessionLocal

    # Seed legacy material directly into DB with NULL teacher_id
    with SessionLocal() as db:
        legacy_mat = TeacherMaterial(
            classroom_id=auth_setup["c1_id"],
            teacher_id=None,  # Legacy row
            title="Legacy Chemistry Chart",
            material_type="diagram",
            content="Periodic table overview notes",
            is_published=True,
        )
        db.add(legacy_mat)
        db.commit()
        db.refresh(legacy_mat)
        legacy_id = legacy_mat.id

    # 1. Authorized teacher for c1 can retrieve it
    t1_headers = {"Authorization": f"Bearer {auth_setup['t1_token']}"}
    res_t1 = client.get(f"/api/v1/teacher/materials/{legacy_id}", headers=t1_headers)
    assert res_t1.status_code == 200
    mat_data = res_t1.json()
    assert mat_data["id"] == legacy_id
    assert mat_data["title"] == "Legacy Chemistry Chart"
    assert mat_data["teacher_id"] is None
    assert mat_data["is_published"] is True

    # 2. Unauthorized teacher (t2 owns c2, not c1) is forbidden from direct access
    t2_headers = {"Authorization": f"Bearer {auth_setup['t2_token']}"}
    res_t2 = client.get(f"/api/v1/teacher/materials/{legacy_id}", headers=t2_headers)
    assert res_t2.status_code == 403

    # 3. Unauthorized teacher querying c1 materials gets 403
    res_t2_list_c1 = client.get(f"/api/v1/teacher/materials?classroom_id={auth_setup['c1_id']}", headers=t2_headers)
    assert res_t2_list_c1.status_code == 403

    # 4. Unauthorized teacher listing all their materials does NOT see c1 legacy material
    res_t2_all = client.get("/api/v1/teacher/materials", headers=t2_headers)
    assert res_t2_all.status_code == 200
    t2_mat_ids = [m["id"] for m in res_t2_all.json()]
    assert legacy_id not in t2_mat_ids

    # 5. Student cannot access teacher materials endpoint
    s1_headers = {"Authorization": f"Bearer {auth_setup['s1_token']}"}
    res_s1 = client.get(f"/api/v1/teacher/materials/{legacy_id}", headers=s1_headers)
    assert res_s1.status_code == 403


def test_parent_notification_security_and_authorization(client, auth_setup):
    """
    Verify security guarantees of the parent notification system:
    1. Unauthenticated requests are rejected with 401.
    2. Student accounts cannot trigger parent notifications (rejected with 403).
    3. Student with no registered parent email fails with 422.
    """
    # 1. Unauthenticated -> 401
    res_unauth = client.post("/api/v1/teacher/notify-parent", json={"student_id": 1, "message": "Test"})
    assert res_unauth.status_code == 401

    # 2. Student token -> 403 Forbidden
    s_headers = {"Authorization": f"Bearer {auth_setup['s1_token']}"}
    res_stud = client.post("/api/v1/teacher/notify-parent", json={"student_id": 1, "message": "Test"}, headers=s_headers)
    assert res_stud.status_code == 403

    # 3. Student without parent email -> 422
    t_headers = {"Authorization": f"Bearer {auth_setup['t1_token']}"}
    # s1 in auth_setup was created without parent_email
    res_no_email = client.post(
        "/api/v1/teacher/notify-parent",
        json={"student_id": auth_setup["s1_id"], "message": "Test update"},
        headers=t_headers,
    )
    assert res_no_email.status_code == 422
    assert "does not have a parent email configured" in res_no_email.json()["detail"]


def test_file_upload_without_external_storage_in_production(client, auth_setup, monkeypatch):
    """Real database persistence and classroom isolation without external credentials."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_KEY", "")
    monkeypatch.setattr(settings, "SUPABASE_URL", "")

    headers = {"Authorization": f"Bearer {auth_setup['t1_token']}"}
    valid_pdf = ("syllabus.pdf", b"%PDF-1.4 sample content", "application/pdf")
    res = client.post(
        "/api/v1/teacher/materials/upload",
        data={"title": "Syllabus 2026", "classroom_id": auth_setup["c1_id"]},
        files={"file": valid_pdf},
        headers=headers,
    )
    assert res.status_code == 201, res.text
    result = res.json()
    file_url = result["file_url"]
    assert result["storage_ok"]
    other_teacher = {"Authorization": f"Bearer {auth_setup['t2_token']}"}
    other_student = {"Authorization": f"Bearer {auth_setup['s2_token']}"}
    try:
        assert client.get(file_url, headers=headers).content == valid_pdf[1]
        assert client.get(file_url, headers=other_teacher).status_code == 403
        assert client.get(file_url, headers=other_student).status_code == 403
    finally:
        assert client.delete(f"/api/v1/teacher/materials/{result['id']}", headers=headers).status_code == 204




def test_teacher_drafts_and_ownership(client, auth_setup):
    owner = {"Authorization": f"Bearer {auth_setup['t1_token']}"}
    other = {"Authorization": f"Bearer {auth_setup['t2_token']}"}
    response = client.post("/api/v1/teacher/lessons", headers=owner, json={
        "title": "Accessible geography draft", "subject": "Geography",
        "grade_level": "Class 6", "content": "The four directions are north, east, south and west."
    })
    assert response.status_code == 201
    lesson_id = response.json()["id"]
    assert response.json()["is_published"] is False
    for suffix in ("", "/blind", "/deaf"):
        assert client.get(f"/api/v1/lessons/{lesson_id}{suffix}").status_code == 404
    assert lesson_id in [l["id"] for l in client.get("/api/v1/teacher/lessons", headers=owner).json()]
    assert lesson_id not in [l["id"] for l in client.get("/api/v1/teacher/lessons", headers=other).json()]
    assert client.patch(f"/api/v1/teacher/lessons/{lesson_id}/publish", headers=other).status_code == 403
    assert client.patch(f"/api/v1/teacher/lessons/{lesson_id}/publish", headers=owner).status_code == 200
    for suffix in ("", "/blind", "/deaf"):
        assert client.get(f"/api/v1/lessons/{lesson_id}{suffix}").status_code == 200


def test_teacher_dashboard_new_classroom(client, auth_setup):
    teacher = {"Authorization": f"Bearer {auth_setup['t1_token']}"}
    student = {"Authorization": f"Bearer {auth_setup['s1_token']}"}
    room = "test-" + uuid.uuid4().hex[:10]
    response = client.post("/api/v1/auth/classrooms", headers=teacher, json={"id": room, "name": "Mathematics classroom"})
    assert response.status_code == 201
    assert room in client.get("/api/v1/auth/me", headers=teacher).json()["classrooms"]
    assert client.get(f"/api/v1/classroom/{room}/feed", headers=student).status_code == 403
    assert client.post("/api/v1/auth/enroll", headers=teacher, json={"classroom_id": room, "student_email": "s1@inclusia.edu"}).status_code == 200
    assert room in client.get("/api/v1/auth/me", headers=student).json()["classrooms"]
    assert client.get(f"/api/v1/classroom/{room}/feed", headers=student).status_code == 200
    assert client.get(f"/api/v1/teacher/materials?classroom_id={room}", headers=teacher).status_code == 200



# Learning progress uses authenticated identity and classroom scope, including
# built-in lessons that have no numeric row in the legacy lessons table.
def test_classroom_learning_progress(client, auth_setup):
    from app.models.progress import ClassroomLearningProgress
    from app.models.lesson import Lesson
    a = auth_setup
    room = a["c1_id"]
    endpoint = f"/api/v1/classroom/{room}/progress"
    teacher_report = f"/api/v1/teacher/progress?classroom_id={room}"
    headers = lambda k: {"Authorization": f"Bearer {a[k + '_token']}"}
    payload = {"lesson_key": "math-fractions", "accessibility_mode": "blind", "sections_seen": 1, "answers": []}

    with SessionLocal() as db:
        db.query(ClassroomLearningProgress).filter_by(classroom_id=room).delete()
        # Enroll a fresh classmate in the same room to test individual attribution.
        peer = User(email=f"progress-{uuid.uuid4().hex}@example.test", name="Progress peer",
                    role="student", hashed_password="unused", accessibility_mode="deaf")
        db.add(peer)
        db.flush()
        db.add(ClassroomEnrollment(classroom_id=room, student_id=peer.id))
        peer_id = peer.id
        lesson = Lesson(title="Progress test lesson", subject="Geography", grade_level="6",
                        content="One paragraph.\n\nAnother paragraph.", is_published=True)
        draft = Lesson(title="Private draft", subject="English", grade_level="6",
                       content="Draft", is_published=False)
        db.add_all([lesson, draft])
        db.flush()
        lesson_id, draft_id = lesson.id, draft.id
        db.commit()
    peer_headers = {"Authorization": "Bearer " + create_access_token({"sub": str(peer_id)})}
    try:
        assert client.post(endpoint, json=payload).status_code == 401
        assert client.post(endpoint, json=payload, headers=headers("t1")).status_code == 403
        assert client.post(endpoint, json=payload, headers=headers("s2")).status_code == 403
        assert client.get(teacher_report, headers=headers("t2")).status_code == 403
        assert client.get(teacher_report, headers=headers("s1")).status_code == 403
        assert client.post(endpoint, json={**payload, "student_id": peer_id}, headers=headers("s1")).status_code == 422
        assert client.post(endpoint, json={**payload, "lesson_key":"nonexistent"}, headers=headers("s1")).status_code == 404
        assert client.post(endpoint, json={**payload, "sections_seen":99}, headers=headers("s1")).status_code == 422

        initial = client.get(teacher_report, headers=headers("t1")).json()
        assert any(r["student_id"] == str(peer_id) and r["status"] == "not_started" for r in initial)
        first = client.post(endpoint, json=payload, headers=headers("s1"))
        assert first.status_code == 200, first.text
        assert first.json()["completion_percentage"] == 33.33
        assert first.json()["student_name"] == "Student One"
        assert first.json()["quiz_score"] is None
        partial = client.post(endpoint,json={**payload,"sections_seen":3,"answers":[1]},headers=headers("s1")).json()
        assert partial["quiz_answered"] == 1 and partial["status"] == "in_progress"
        zero = client.post(endpoint,json={**payload,"sections_seen":3,"answers":[0,0,0]},headers=peer_headers).json()
        assert zero["student_id"] == str(peer_id) and zero["quiz_score"] == 0
        complete = client.post(endpoint,json={**payload,"sections_seen":3,"answers":[1,2,1]},headers=headers("s1")).json()
        assert complete["quiz_score"] == 100 and complete["status"] == "completed"
        old = client.post(endpoint,json=payload,headers=headers("s1")).json()
        assert old["completion_percentage"] == 100 and old["quiz_score"] == 100 and old["status"] == "completed"
        lower = client.post(endpoint,json={**payload,"sections_seen":3,"answers":[0,0,0]},headers=headers("s1")).json()
        assert lower["quiz_score"] == 100

        teacher_lesson = {**payload,"lesson_key": f"teacher-{lesson_id}", "accessibility_mode": "deaf", "sections_seen":2}
        saved = client.post(endpoint,json=teacher_lesson,headers=peer_headers).json()
        assert saved["status"] == "completed" and saved["subject"] == "Geography" and saved["quiz_total"] == 0
        assert client.post(endpoint,json={**teacher_lesson,"lesson_key":f"teacher-{draft_id}"},headers=peer_headers).status_code == 404
        report = client.get(teacher_report,headers=headers("t1")).json()
        assert {r["student_id"] for r in report} >= {str(a["s1_id"]),str(peer_id)}
        assert any(r["student_name"] == "Progress peer" and r["lesson_title"] == "Progress test lesson" for r in report)
        assert any(r["student_id"] == str(peer_id) and r["quiz_score"] == 0 for r in report)
        own = client.get(endpoint,headers=headers("s1")).json()
        assert len(own) == 1 and own[0]["student_id"] == str(a["s1_id"])
        assert all(r["classroom_id"] == a["c2_id"] for r in client.get("/api/v1/teacher/progress",headers=headers("t2")).json())
    finally:
        with SessionLocal() as db:
            db.query(ClassroomLearningProgress).filter_by(classroom_id=room).delete()
            db.query(ClassroomEnrollment).filter_by(student_id=peer_id).delete()
            db.query(User).filter_by(id=peer_id).delete()
            db.query(Lesson).filter(Lesson.id.in_([lesson_id,draft_id])).delete(synchronize_session=False)
            db.commit()
