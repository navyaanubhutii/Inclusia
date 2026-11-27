import json
import base64
import urllib.request
import urllib.parse
import re
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.core.database import init_db
from app.api.v1.api import api_router

# ---------------------------------------------------------------------------
# Optional AI client setup (graceful degradation when keys not set)
# ---------------------------------------------------------------------------
groq_client = None
if settings.GROQ_API_KEY:
    try:
        from groq import Groq
        groq_client = Groq(api_key=settings.GROQ_API_KEY)
        print("Groq client initialised.")
    except ImportError:
        print("groq package not installed. Run: pip install groq")

if settings.GEMINI_API_KEY:
    try:
        import google.generativeai as genai
        genai.configure(api_key=settings.GEMINI_API_KEY)
        print("Gemini client configured.")
    except ImportError:
        print("google-generativeai package not installed. Run: pip install google-generativeai")


# ---------------------------------------------------------------------------
# WebSocket connection manager
# ---------------------------------------------------------------------------
class ConnectionManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def accept(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        for connection in list(self.active_connections):
            try:
                await connection.send_text(json.dumps(message))
            except Exception as e:
                print(f"WebSocket broadcast error: {e}")


manager = ConnectionManager()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "Inclusia Backend API: An inclusive digital classroom platform providing "
        "real-time, differentiated learning experiences for Blind and Deaf students "
        "in Indian schools. Powered by ISL NLP, Groq Vision OCR, and WebSocket broadcast."
    ),
    version="0.2.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_PREFIX)


# ---------------------------------------------------------------------------
# Root summary
# ---------------------------------------------------------------------------
@app.get("/", tags=["Root"])
def root_summary():
    """Service status and quick links."""
    return JSONResponse({
        "project": settings.APP_NAME,
        "version": "0.2.0",
        "status": "online",
        "documentation": "/docs",
        "health": f"{settings.API_V1_PREFIX}/health",
        "endpoints": {
            "lessons": f"{settings.API_V1_PREFIX}/lessons",
            "blind_lesson_template": f"{settings.API_V1_PREFIX}/lessons/{{id}}/blind",
            "deaf_lesson_template": f"{settings.API_V1_PREFIX}/lessons/{{id}}/deaf",
            "announcements": f"{settings.API_V1_PREFIX}/announcements",
            "blind_announcements": f"{settings.API_V1_PREFIX}/announcements/blind",
            "deaf_announcements": f"{settings.API_V1_PREFIX}/announcements/deaf",
            "websocket": "/ws/student/{mode}",
            "config": "/config",
            "simplify": "/api/simplify",
            "summarise": "/api/summarise",
            "board_ocr": "/api/board-ocr",
            "detect_lang": "/detect-lang",
        },
    })


# ---------------------------------------------------------------------------
# Public config endpoint (safe — anon key only, service key NEVER exposed)
# ---------------------------------------------------------------------------
@app.get("/config", tags=["Config"])
def get_config():
    """Expose public Supabase credentials and n8n webhook URL to frontend.
    Service key and Tavily API key are NEVER included."""
    return JSONResponse({
        "supabaseUrl": settings.SUPABASE_URL,
        "supabaseAnonKey": settings.SUPABASE_ANON_KEY,
        "n8nWebhookUrl": settings.N8N_WEBHOOK_URL,
    })


# ---------------------------------------------------------------------------
# WebSocket — real-time broadcast to blind/deaf student clients
# ---------------------------------------------------------------------------
@app.websocket("/ws/student/{mode}")
async def websocket_endpoint(websocket: WebSocket, mode: str):
    """
    WebSocket endpoint for real-time classroom broadcast.
    mode: 'blind' | 'deaf' | 'teacher'
    Message types: board_note, speech_input, broadcast
    """
    await manager.accept(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            try:
                msg = json.loads(data)
                msg["sender_mode"] = mode
                await manager.broadcast(msg)
            except json.JSONDecodeError:
                await manager.broadcast({"type": "broadcast", "text": data, "sender_mode": mode})
    except WebSocketDisconnect:
        manager.disconnect(websocket)


# ---------------------------------------------------------------------------
# Language detection
# ---------------------------------------------------------------------------
@app.get("/detect-lang", tags=["NLP"])
def detect_lang(text: str):
    """
    Detect whether input text is Hindi ('hi') or English ('en').
    Fast path: Devanagari characters → 'hi'.
    Fallback: Google Translate public endpoint, then Hinglish keyword check.
    """
    if re.search(r'[\u0900-\u097F]', text):
        return JSONResponse({"lang": "hi", "confidence": 1.0, "source": "devanagari"})

    try:
        encoded = urllib.parse.quote(text[:200])
        url = (
            f"https://translate.googleapis.com/translate_a/single"
            f"?client=gtx&sl=auto&tl=en&dt=t&q={encoded}"
        )
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read())
        detected = data[2] if len(data) > 2 else "en"
        lang = "hi" if detected in ("hi", "ur") else "en"
        return JSONResponse({"lang": lang, "confidence": 0.95, "source": "google"})
    except Exception as e:
        print(f"Language detection fallback: {e}")
        hinglish = {
            "namaste", "namaskar", "aaj", "kal", "haan", "nahi", "kitab",
            "shikshak", "padhna", "likhna", "dhanyawad", "shukriya", "madad",
            "achha", "kaise", "kyun",
        }
        words = set(text.lower().split())
        if words & hinglish:
            return JSONResponse({"lang": "hi", "confidence": 0.75, "source": "hinglish"})
        return JSONResponse({"lang": "en", "confidence": 0.5, "source": "fallback"})


# ---------------------------------------------------------------------------
# Sentence simplification — Groq Llama 3.3 (ISL-friendly SOV rewrite)
# ---------------------------------------------------------------------------
@app.post("/api/simplify", tags=["NLP"])
async def simplify_sentence(request: dict):
    """
    Simplify a complex academic sentence for ISL translation.
    POST body: { "text": "Photosynthesis is the biochemical process..." }
    Returns:   { "simplified": "PLANT SUNLIGHT FOOD MAKE", "source": "groq" | "passthrough" }
    Degrades gracefully: returns original text if Groq key is missing.
    """
    text = request.get("text", "").strip()
    if not text:
        return {"simplified": "", "source": "empty"}

    if not groq_client:
        return {"simplified": text, "source": "passthrough", "note": "GROQ_API_KEY not configured"}

    try:
        response = groq_client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are an ISL (Indian Sign Language) sentence simplifier for Indian classrooms. "
                        "Rewrite the user's sentence using simple, short, common English words likely to have ISL gesture equivalents. "
                        "Use Subject-Object-Verb (SOV) word order. Remove articles (a, an, the), auxiliary verbs (is, are, was, were), "
                        "and filler words. Use ALL CAPS. Output ONLY the simplified sentence — no explanation, no punctuation."
                    ),
                },
                {"role": "user", "content": text},
            ],
            max_tokens=80,
            temperature=0.2,
        )
        simplified = response.choices[0].message.content.strip()
        return {"simplified": simplified, "original": text, "source": "groq"}
    except Exception as e:
        print(f"Groq /api/simplify error: {e}")
        return {"simplified": text, "source": "fallback", "error": str(e)}


# ---------------------------------------------------------------------------
# Lesson summarisation — Groq Llama 3.3 → 5-bullet revision summary
# ---------------------------------------------------------------------------
@app.post("/api/summarise", tags=["NLP"])
async def summarise_lesson(request: dict):
    """
    Summarise a full classroom session transcript into 5 revision bullet points.
    POST body: { "transcript": "full session text as one string..." }
    Returns:   { "summary": "• Point 1\\n• Point 2...", "source": "groq" | "error" }
    """
    transcript = request.get("transcript", "").strip()
    if len(transcript) < 30:
        return {
            "summary": "Not enough content to summarise. Continue the session and try again.",
            "source": "error",
        }

    if not groq_client:
        return {
            "summary": "Groq API key not configured. Add GROQ_API_KEY to your .env file.",
            "source": "error",
        }

    try:
        response = groq_client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a classroom assistant for Inclusia, an inclusive education platform. "
                        "Summarise the classroom session transcript into exactly 5 short revision bullet points. "
                        "Each point starts with '• '. Keep language simple, suitable for school students. "
                        "Output ONLY the 5 bullet points, one per line, no extra explanation."
                    ),
                },
                {"role": "user", "content": transcript},
            ],
            max_tokens=300,
            temperature=0.3,
        )
        summary = response.choices[0].message.content.strip()
        return {"summary": summary, "source": "groq"}
    except Exception as e:
        print(f"Groq /api/summarise error: {e}")
        return {"summary": "Summarisation failed. Please try again.", "source": "error", "error": str(e)}


# ---------------------------------------------------------------------------
# Board OCR — Groq Llama 4 Scout vision (primary) → Gemini Flash (fallback)
# ---------------------------------------------------------------------------
@app.post("/api/board-ocr", tags=["OCR"])
async def board_ocr(file: UploadFile = File(...)):
    """
    Extract text from a classroom board photograph.
    Primary: Groq llama-4-scout-17b-16e-instruct vision model.
    Fallback: Google Gemini 2.0 Flash.
    Returns: { "text": "...", "source": "groq" | "gemini" | "mock" }
    Broadcasts result via WebSocket to all connected clients.
    """
    image_bytes = await file.read()
    image_b64 = base64.b64encode(image_bytes).decode("utf-8")
    mime_type = file.content_type or "image/jpeg"

    # --- Primary: Groq vision ---
    if groq_client:
        try:
            response = groq_client.chat.completions.create(
                model="meta-llama/llama-4-scout-17b-16e-instruct",
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "image_url",
                                "image_url": {
                                    "url": f"data:{mime_type};base64,{image_b64}"
                                },
                            },
                            {
                                "type": "text",
                                "text": (
                                    "Extract all text visible on the classroom board in this image. "
                                    "Preserve line breaks. Output ONLY the extracted text, nothing else."
                                ),
                            },
                        ],
                    }
                ],
                max_tokens=1024,
            )
            extracted = response.choices[0].message.content.strip()
            await manager.broadcast({"type": "board_note", "text": extracted, "source": "groq"})
            return {"text": extracted, "source": "groq"}
        except Exception as e:
            print(f"Groq OCR error: {e}")

    # --- Fallback: Gemini Flash ---
    if settings.GEMINI_API_KEY:
        try:
            import google.generativeai as genai
            model = genai.GenerativeModel("gemini-2.0-flash")
            import PIL.Image
            import io
            image = PIL.Image.open(io.BytesIO(image_bytes))
            response = model.generate_content([
                "Extract all text visible on the classroom board in this image. "
                "Preserve line breaks. Output ONLY the extracted text, nothing else.",
                image,
            ])
            extracted = response.text.strip()
            await manager.broadcast({"type": "board_note", "text": extracted, "source": "gemini"})
            return {"text": extracted, "source": "gemini"}
        except Exception as e:
            print(f"Gemini OCR error: {e}")

    # --- Mock response (no keys configured) ---
    mock_text = "[OCR unavailable] Add GROQ_API_KEY or GEMINI_API_KEY to .env to enable board text extraction."
    await manager.broadcast({"type": "board_note", "text": mock_text, "source": "mock"})
    return {"text": mock_text, "source": "mock"}


# ---------------------------------------------------------------------------
# Tavily web search (server-side only — key NEVER exposed to frontend)
# ---------------------------------------------------------------------------
@app.post("/api/tavily-search", tags=["Search"])
async def tavily_search(request: dict):
    """
    Server-side Tavily search. The API key is never sent to the frontend.
    POST body: { "query": "photosynthesis in plants" }
    Returns:   { "results": [...], "source": "tavily" | "unavailable" }
    """
    query = request.get("query", "").strip()
    if not query:
        return {"results": [], "source": "empty"}

    if not settings.TAVILY_API_KEY:
        return {
            "results": [],
            "source": "unavailable",
            "note": "TAVILY_API_KEY not configured",
        }

    try:
        import httpx
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": settings.TAVILY_API_KEY,
                    "query": query,
                    "search_depth": "basic",
                    "max_results": 5,
                },
            )
            data = resp.json()
            results = data.get("results", [])
            return {"results": results, "source": "tavily"}
    except Exception as e:
        print(f"Tavily search error: {e}")
        return {"results": [], "source": "error", "error": str(e)}


# ---------------------------------------------------------------------------
# Parent notifications via n8n webhook
# ---------------------------------------------------------------------------
@app.post("/api/notify-parents", tags=["Notifications"])
async def notify_parents(request: dict):
    """
    Send a parent notification via n8n webhook.
    POST body: { "email": "parent@example.com", "message": "...", "student_name": "..." }
    Returns:   { "status": "sent" | "skipped" | "error" }
    """
    email = request.get("email", settings.NOTIFY_EMAIL).strip()
    message = request.get("message", "").strip()
    student_name = request.get("student_name", "Student").strip()

    if not message:
        return {"status": "skipped", "reason": "Empty message"}

    if not settings.N8N_WEBHOOK_URL:
        return {"status": "skipped", "reason": "N8N_WEBHOOK_URL not configured"}

    try:
        import httpx
        payload = {
            "email": email,
            "message": message,
            "student_name": student_name,
            "subject": f"Inclusia Classroom Update — {student_name}",
        }
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(settings.N8N_WEBHOOK_URL, json=payload)
            if resp.status_code < 400:
                return {"status": "sent"}
            return {"status": "error", "code": resp.status_code}
    except Exception as e:
        print(f"n8n notification error: {e}")
        return {"status": "error", "error": str(e)}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=settings.DEBUG)
