import io
import pytest
from fastapi.testclient import TestClient
from app.main import app


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_public_config_endpoint(client):
    res = client.get("/config")
    assert res.status_code == 200
    data = res.json()
    assert "supabaseUrl" in data
    assert "supabaseAnonKey" in data
    assert "n8nWebhookUrl" in data
    # Ensure sensitive backend keys are NEVER leaked
    assert "TAVILY_API_KEY" not in data
    assert "SUPABASE_SERVICE_KEY" not in data
    assert "GROQ_API_KEY" not in data


def test_language_detection(client):
    # Hindi Devanagari detection
    res_hi = client.get("/detect-lang?text=नमस्ते आप कैसे हैं")
    assert res_hi.status_code == 200
    assert res_hi.json()["lang"] == "hi"

    # English text detection
    res_en = client.get("/detect-lang?text=The teacher is teaching mathematics today")
    assert res_en.status_code == 200
    assert res_en.json()["lang"] == "en"


def test_sentence_simplification_fallback(client):
    # Empty string handling
    res_empty = client.post("/api/simplify", json={"text": ""})
    assert res_empty.status_code == 200
    assert res_empty.json()["simplified"] == ""

    # Passthrough fallback when Groq key is not configured
    sample = "Photosynthesis is the biochemical process in plants."
    res = client.post("/api/simplify", json={"text": sample})
    assert res.status_code == 200
    assert "simplified" in res.json()


def test_lesson_summarise_validation(client):
    # Short input rejected
    res_short = client.post("/api/summarise", json={"transcript": "short"})
    assert res_short.status_code == 200
    assert res_short.json()["source"] == "error"


def test_tavily_search_safe_handling(client):
    # Empty query
    res_empty = client.post("/api/tavily-search", json={"query": ""})
    assert res_empty.status_code == 200
    assert res_empty.json()["results"] == []

    # Unconfigured key graceful response
    res = client.post("/api/tavily-search", json={"query": "laws of motion"})
    assert res.status_code == 200
    assert "source" in res.json()


def test_parent_notification_validation(client):
    # Empty message
    res_empty = client.post("/api/notify-parents", json={"email": "parent@example.com", "message": ""})
    assert res_empty.status_code == 200
    assert res_empty.json()["status"] == "skipped"


def test_board_ocr_fallback(client):
    # Provide a minimal mock JPEG byte payload
    dummy_image = io.BytesIO(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00`\x00`\x00\x00\xff\xdb\x00C\x00")
    files = {"file": ("blackboard.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 200
    data = res.json()
    assert "text" in data
    assert "source" in data
