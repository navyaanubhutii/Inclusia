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
    # Ensure sensitive backend keys and webhook URLs are NEVER leaked
    assert "n8nWebhookUrl" not in data
    assert "N8N_WEBHOOK_URL" not in data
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


def test_board_ocr_validation_unsupported_mime(client):
    # Text file upload should be rejected with 415
    dummy_text = io.BytesIO(b"Not an image")
    files = {"file": ("notes.txt", dummy_text, "text/plain")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 415
    assert "Unsupported image format" in res.json()["detail"]


def test_board_ocr_validation_empty_file(client):
    # Empty file upload should be rejected with 400
    empty_image = io.BytesIO(b"")
    files = {"file": ("empty.jpg", empty_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 400
    assert "empty" in res.json()["detail"]


def test_board_ocr_fallback_when_no_provider(client, monkeypatch):
    # Ensure both providers are absent
    monkeypatch.setattr("app.main.groq_client", None)
    monkeypatch.setattr("app.main.settings.GEMINI_API_KEY", "")

    dummy_image = io.BytesIO(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00`\x00`\x00\x00\xff\xdb\x00C\x00")
    files = {"file": ("blackboard.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 503
    assert "currently unavailable" in res.json()["detail"]


def test_board_ocr_with_gemini_fallback(client, monkeypatch):
    # Groq unavailable, Gemini available via google-genai SDK
    monkeypatch.setattr("app.main.groq_client", None)
    monkeypatch.setattr("app.main.settings.GEMINI_API_KEY", "test-gemini-key")

    from unittest.mock import MagicMock
    mock_genai_client = MagicMock()
    mock_response = MagicMock()
    mock_response.text = "Photosynthesis equation: 6CO2 + 6H2O"
    mock_genai_client.models.generate_content.return_value = mock_response

    monkeypatch.setattr("app.main.gemini_client", mock_genai_client)

    import PIL.Image
    img = PIL.Image.new("RGB", (20, 20), color="white")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    dummy_image = io.BytesIO(buf.getvalue())

    files = {"file": ("board.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["text"] == "Photosynthesis equation: 6CO2 + 6H2O"
    assert data["source"] == "gemini"
    # Ensure it starts with gemini-3.8-flash
    first_call_model = mock_genai_client.models.generate_content.call_args_list[0][1]["model"]
    assert first_call_model == "gemini-3.8-flash"


def test_board_ocr_gemini_model_cascade_on_failure(client, monkeypatch):
    # Groq unavailable, first model (gemini-3.8-flash) unavailable, second (gemini-3.5-flash-lite) succeeds
    monkeypatch.setattr("app.main.groq_client", None)
    monkeypatch.setattr("app.main.settings.GEMINI_API_KEY", "test-gemini-key")

    from unittest.mock import MagicMock
    mock_genai_client = MagicMock()
    mock_response = MagicMock()
    mock_response.text = "Newton's First Law: Law of Inertia"

    # First model call raises model not found/retired, second succeeds
    mock_genai_client.models.generate_content.side_effect = [
        RuntimeError("404 Model gemini-3.8-flash not found or deprecated"),
        mock_response,
    ]

    monkeypatch.setattr("app.main.gemini_client", mock_genai_client)

    import PIL.Image
    img = PIL.Image.new("RGB", (20, 20), color="white")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    dummy_image = io.BytesIO(buf.getvalue())

    files = {"file": ("board.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["text"] == "Newton's First Law: Law of Inertia"
    assert data["source"] == "gemini"
    assert mock_genai_client.models.generate_content.call_count == 2
    assert mock_genai_client.models.generate_content.call_args_list[0][1]["model"] == "gemini-3.8-flash"
    assert mock_genai_client.models.generate_content.call_args_list[1][1]["model"] == "gemini-3.5-flash-lite"


def test_board_ocr_gemini_auth_error_fails_fast(client, monkeypatch):
    # Invalid API key / Auth failure must stop immediately without retrying other models
    monkeypatch.setattr("app.main.groq_client", None)
    monkeypatch.setattr("app.main.settings.GEMINI_API_KEY", "invalid-bad-key")

    from unittest.mock import MagicMock
    mock_genai_client = MagicMock()
    mock_genai_client.models.generate_content.side_effect = Exception("401 API_KEY_INVALID: API key not valid")

    monkeypatch.setattr("app.main.gemini_client", mock_genai_client)

    import PIL.Image
    img = PIL.Image.new("RGB", (20, 20), color="white")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    dummy_image = io.BytesIO(buf.getvalue())

    files = {"file": ("board.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 503
    assert "currently unavailable" in res.json()["detail"]
    # Verify it stopped after 1 call and did NOT retry all models
    assert mock_genai_client.models.generate_content.call_count == 1


def test_board_ocr_gemini_quota_error_handled_gracefully(client, monkeypatch):
    # Project-wide quota exhaustion must stop immediately without retrying other models
    monkeypatch.setattr("app.main.groq_client", None)
    monkeypatch.setattr("app.main.settings.GEMINI_API_KEY", "test-gemini-key")

    from unittest.mock import MagicMock
    mock_genai_client = MagicMock()
    mock_genai_client.models.generate_content.side_effect = Exception("429 RESOURCE_EXHAUSTED Quota exceeded")

    monkeypatch.setattr("app.main.gemini_client", mock_genai_client)

    import PIL.Image
    img = PIL.Image.new("RGB", (20, 20), color="white")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    dummy_image = io.BytesIO(buf.getvalue())

    files = {"file": ("board.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 503
    assert "currently unavailable" in res.json()["detail"]
    # Verify it stopped after 1 call on project quota exhaustion
    assert mock_genai_client.models.generate_content.call_count == 1


def test_board_ocr_with_groq_primary(client, monkeypatch):
    # Groq primary is active and succeeds
    from unittest.mock import MagicMock
    mock_groq = MagicMock()
    mock_choice = MagicMock()
    mock_choice.message.content = "E = mc^2 written on blackboard"
    mock_res = MagicMock()
    mock_res.choices = [mock_choice]
    mock_groq.chat.completions.create.return_value = mock_res

    monkeypatch.setattr("app.main.groq_client", mock_groq)

    import PIL.Image
    img = PIL.Image.new("RGB", (20, 20), color="white")
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    dummy_image = io.BytesIO(buf.getvalue())

    files = {"file": ("board.jpg", dummy_image, "image/jpeg")}
    res = client.post("/api/board-ocr", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["text"] == "E = mc^2 written on blackboard"
    assert data["source"] == "groq"


def test_revision_provider_success_and_failure(client, monkeypatch):
    from unittest.mock import MagicMock
    mock_groq = MagicMock()
    complete = mock_groq.with_options.return_value.chat.completions.create
    complete.return_value.choices[0].message.content = "• Plants use sunlight to make food."
    monkeypatch.setattr("app.main.groq_client", mock_groq)
    transcript = "Photosynthesis is how plants use sunlight to produce food."
    result = client.post("/api/summarise", json={"transcript": transcript}).json()
    assert result["source"] == "groq"
    assert result["summary"].startswith("• Plants")
    assert complete.call_args.kwargs["model"] == "openai/gpt-oss-20b"
    complete.side_effect = RuntimeError("provider credentials must not be echoed")
    result = client.post("/api/summarise", json={"transcript": transcript}).json()
    assert result["source"] == "error"
    assert "credentials" not in str(result)


def test_search_provider_http_failure(client, monkeypatch):
    import httpx
    from unittest.mock import AsyncMock, MagicMock
    monkeypatch.setattr("app.main.settings.TAVILY_API_KEY", "test-only-key")
    fake_client = MagicMock()
    fake_client.__aenter__ = AsyncMock(return_value=fake_client)
    fake_client.__aexit__ = AsyncMock(return_value=None)
    fake_client.post = AsyncMock(return_value=httpx.Response(401, json={"error":"invalid key"}, request=httpx.Request("POST","https://api.tavily.com/search")))
    monkeypatch.setattr("httpx.AsyncClient", lambda **kwargs: fake_client)
    result = client.post("/api/tavily-search", json={"query":"photosynthesis"}).json()
    assert result["source"] == "error"
    assert result["results"] == []
    assert "invalid key" not in str(result)


def test_search_provider_success_filters_invalid_urls(client, monkeypatch):
    import httpx
    from unittest.mock import AsyncMock, MagicMock
    monkeypatch.setattr("app.main.settings.TAVILY_API_KEY", "test-only-key")
    fake_client = MagicMock()
    fake_client.__aenter__ = AsyncMock(return_value=fake_client)
    fake_client.__aexit__ = AsyncMock(return_value=None)
    fake_client.post = AsyncMock(return_value=httpx.Response(200, json={"results":[
        {"title":"Photosynthesis","url":"https://example.org/plants","content":"Plants make food"},
        {"title":"Unsafe","url":"javascript:alert(1)","content":"Bad link"}
    ]}, request=httpx.Request("POST","https://api.tavily.com/search")))
    monkeypatch.setattr("httpx.AsyncClient", lambda **kwargs: fake_client)
    result = client.post("/api/tavily-search", json={"query":"photosynthesis"}).json()
    assert result["source"] == "tavily"
    assert len(result["results"]) == 1
    assert result["results"][0]["title"] == "Photosynthesis"
