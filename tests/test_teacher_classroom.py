"""
Security & Authorization Test Suite for Inclusia.
Tests authentication, token validation, student identity spoofing prevention,
classroom isolation, and WebSocket authorization for teachers and students.
"""
import uuid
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
                hashed_password=get_password_hash("pass123"),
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
                hashed_password=get_password_hash("pass123"),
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
                hashed_password=get_password_hash("pass123"),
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
                hashed_password=get_password_hash("pass123"),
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
    unique_email = f"student_{uuid.uuid4().hex[:8]}@inclusia.edu"
    # Register new student
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": unique_email,
            "password": "mypassword123",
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
        json={"email": unique_email, "password": "mypassword123"},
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
        json={"email": unique_email, "password": "wrong_password"},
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
