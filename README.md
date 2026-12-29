<div align="center">

![Inclusia — two learners sharing an open book. Learning without barriers.](docs/inclusia-banner.svg)

# Inclusia

**A classroom where every learner belongs.**

An accessibility-first learning platform for Indian classrooms, bringing spoken learning, six-dot Braille, Indian Sign Language (ISL) vocabulary, and teacher support into one connected experience.

[Live website](https://inclusia-seven.vercel.app/) · [Blind Mode](https://inclusia-seven.vercel.app/blind) · [Deaf Mode](https://inclusia-seven.vercel.app/deaf) · [Teacher Dashboard](https://inclusia-seven.vercel.app/teacher) · [API documentation](https://inclusia-backend.onrender.com/docs)

![React](https://img.shields.io/badge/React-18-35276A?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-35276A?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-0F766E?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-0F766E?style=flat-square&logo=postgresql&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-0F766E?style=flat-square)](LICENSE)

</div>

---

## Table of contents

- [Why Inclusia?](#why-inclusia)
- [Origins and acknowledgements](#origins-and-acknowledgements)
- [Try the classroom](#try-the-classroom)
- [Features](#features)
- [Subjects and progress](#subjects-and-progress)
- [How it works](#how-it-works)
- [Run locally](#run-locally)
- [Configuration](#configuration)
- [API reference](#api-reference)
- [Testing and troubleshooting](#testing-and-troubleshooting)
- [Privacy, accessibility and limitations](#privacy-accessibility-and-limitations)
- [Roadmap and feedback](#roadmap-and-feedback)

## Why Inclusia?

A conventional classroom may expect every student to see the same board, hear the same explanation, or interact with the same digital worksheet. That can leave blind and deaf learners unable to participate independently.

Inclusia takes a different approach: **the classroom is shared, but the way each learner experiences it is adaptable.** Blind learners can listen and write using a keyboard-based Braille emulator. Deaf learners can read, explore ISL vocabulary and receive visual updates. Teachers can publish resources, create assignments and understand individual progress in one dashboard.

Inclusia is an educational project and a working prototype, not a replacement for qualified teachers, accessible learning materials, Braille instruction or professional ISL interpreters.

## Origins and acknowledgements

Inclusia is inspired by [Indriya](https://indriya-edu.vercel.app/), an inclusive classroom project developed collaboratively by the Indriya team, with Navya Anubhuti as team leader. Its focus on audio-first and visual-first learning helped shape the vision for Inclusia.

Explore the [original Indriya repository](https://github.com/d3vSoup/Indriya). With gratitude to the entire Indriya team for their contributions to the original project.

Inclusia continues this vision through its own subject curriculum, accessible learning workflows, teacher tools and individual student progress features.

### License

The original Inclusia software and documentation owned by Navya Anubhuti are released under the [MIT License](LICENSE). Copyright © 2026 Navya Anubhuti.

The MIT grant does not cover third-party materials, including bundled ISL images and gesture media whose redistribution rights have not been verified. See [Third-party notices](THIRD_PARTY_NOTICES.md). Indriya is acknowledged as the project's inspiration; its code and assets are not licensed by this repository.

## Try the classroom

| Experience | Where to start | Best way to explore |
| --- | --- | --- |
| Gateway | [Open Inclusia](https://inclusia-seven.vercel.app/) | Use the mode selector or the keyboard shortcuts. |
| Blind Mode | [Audio and Braille](https://inclusia-seven.vercel.app/blind) | Use Tab and Enter, listen to a lesson and try a Braille chord. |
| Deaf Mode | [Visual and ISL](https://inclusia-seven.vercel.app/deaf) | Type a sentence, explore sign vocabulary and open Curriculum Lessons. |
| Teacher | [Teacher Dashboard](https://inclusia-seven.vercel.app/teacher) | Sign in with an authorized teacher account to manage a classroom. |

Built-in subjects and quizzes are available without signing in. Classroom materials, announcements, assignments and teacher-visible progress require an authenticated account enrolled in the relevant classroom. The live site is a demonstration; use fictional information rather than real student or parent data.

## Features

### Blind Mode — audio-first and keyboard-first

- **Spoken lessons:** listen to individual sections, repeat explanations and read written responses aloud.
- **Virtual Perkins Braille keyboard:** use the six physical keys on a normal laptop keyboard or the on-screen emulator to enter Grade 1 English Braille characters.
- **Audio feedback:** combine speech and earcons, use either individually, or mute them.
- **Prioritized teacher announcements:** listen to notices ordered by urgency, and receive authenticated classroom broadcasts.
- **Board OCR:** upload a picture of a classroom board, extract text using a configured vision service, and listen to the result.
- **Accessible interactions:** descriptive labels, skip links, focus indicators and keyboard shortcuts.

#### Keyboard quick reference

| Shortcut | Action |
| --- | --- |
| Space, B or 1 at the gateway | Enter Blind Mode |
| D or 2 at the gateway | Enter Deaf Mode |
| Tab / Shift + Tab | Move between controls |
| Enter or Space on a focused control | Activate the control |
| Alt + B in Blind Mode | Focus the Braille writing area |
| Alt + A in Blind Mode | Cycle audio feedback |
| S D F / J K L in Braille writing | Select six-dot Braille dots; release the last key to commit a letter |
| Space in Braille writing | Commit a selected chord or insert a word gap |
| Enter in Braille writing | Read the written output aloud |
| Backspace in Braille writing | Cancel the active chord or delete a character |
| Tab in Braille writing | Leave the writing area |

The Braille keys match a six-dot Perkins layout:

| Left hand | Dot | Right hand | Dot |
| --- | --- | --- | --- |
| F | 1 | J | 4 |
| D | 2 | K | 5 |
| S | 3 | L | 6 |

For example, press and release F for the letter **a**, or hold F and D together and release both for **b**. Physical key rollover varies by keyboard. The on-screen emulator remains an alternative.

### Deaf Mode — visual-first learning

- **ISL vocabulary playback:** type or paste a sentence to see a heuristic gloss and dictionary-based sign frames; unfamiliar words can be fingerspelled.
- **Speech input and captions:** turn supported browser speech-recognition input into written text and visual vocabulary aids.
- **Visual board capture:** upload a board image to extract and display its text.
- **Ask the Web:** search real sources through Tavily or Wikipedia, with a wider-web link and clear feedback when online results are unavailable.
- **Session revision bullets:** instantly collect up to five distinct points from your session notes; use genuine AI-generated revision when the configured provider responds.
- **Visual announcements and curriculum:** read classroom notices, open lessons and practise quizzes without depending on sound.

The ISL pipeline is a vocabulary and learning aid based on existing dictionary media and rule-based processing. It does not provide verified, fluent sentence-level ISL interpretation.

### Teacher Dashboard — one place to manage learning

| Section | What a teacher can do |
| --- | --- |
| Dashboard | See classroom activity and review counts. |
| Lessons | Create subject-based lessons, add adaptations and publish or unpublish drafts. |
| Upload File | Upload a PDF, PPT/PPTX, DOC/DOCX, supported image, audio or video, up to 50 MB. |
| Materials | Manage published or unpublished classroom resources and private downloads. |
| Assignments | Create tasks, review student submissions and provide feedback. |
| Progress | View individual students' lesson completion, quiz attempts and best recorded scores. |
| Announce | Post classroom notices with audio priority and visual metadata; send live messages. |
| Parents | Send a classroom-scoped progress report to a registered parent's email, when the n8n webhook is configured. |

**Getting started as a teacher:** sign in, choose or create a classroom from **Manage classrooms**, enroll students by email, publish a lesson or material, and then view the students' activity in **Progress**. Parent reports require the student to have a registered parent email. The recipient is resolved server-side, not supplied as an arbitrary address by the teacher.

## Subjects and progress

Inclusia includes six subjects, 12 introductory lessons and 36 built-in quiz questions.

| Subject | Example topics |
| --- | --- |
| Mathematics | Fractions in everyday life; patterns and place value |
| English | Building a sentence; reading for meaning |
| Geography | Maps, directions and scale; rivers and landforms |
| Science | How plants make food; solids, liquids and gases |
| History | Historical evidence; timelines and Indian independence |
| Computer Science | Algorithms; digital citizenship |

Both learning modes share the same curriculum. A signed-in student's lesson views and quiz attempts sync with the selected classroom. The server validates quiz answers and attributes progress using authenticated student identity.

Progress is cumulative: delayed or duplicate events cannot erase a completed lesson or a better score. Temporarily offline events are queued and retried for the correct account and classroom. Guest learning stays local and is never automatically attributed to an unrelated signed-in account.

## How it works

```mermaid
flowchart TD
    G["Inclusia gateway"] --> B["Blind Mode: audio + Braille"]
    G --> D["Deaf Mode: visual + ISL"]
    G --> T["Teacher dashboard"]
    B --> F["React frontend"]
    D --> F
    T --> F
    F <-->|"REST + authenticated WebSockets"| A["FastAPI backend"]
    A --> P[("PostgreSQL / local SQLite")]
    A --> I["Optional AI, search and email services"]
    F --> L["Built-in lessons, Braille and ISL dictionary"]
```

### Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Data | SQLAlchemy, PostgreSQL in production, SQLite for local development |
| Authentication | JWT, role-based and classroom-scoped authorization, short-lived WebSocket tickets |
| Browser accessibility | Web Speech APIs, speech synthesis, keyboard/focus controls, audio earcons |
| Optional integrations | Groq, Gemini, Tavily, Wikimedia search, n8n |
| Hosting | Vercel (frontend), Render (backend) |

### Project structure

```text
Inclusia/
├── app/
│   ├── api/v1/endpoints/    # Auth, lessons, classroom, teacher, health
│   ├── core/                # Database, settings, signing
│   ├── models/              # Users, classes, lessons, materials, progress
│   ├── schemas/             # Request and response validation
│   ├── services/            # Content adaptations and learning-progress logic
│   └── main.py              # API, WebSockets, OCR, search and revision
├── frontend/
│   ├── public/              # Brand assets and ISL dictionary media
│   ├── src/
│   │   ├── pages/           # Gateway, Blind, Deaf, Teacher
│   │   ├── components/      # Shared classroom and accessibility controls
│   │   ├── data/            # Built-in curriculum
│   │   ├── hooks/           # Browser and classroom integrations
│   │   ├── services/        # API clients and progress synchronization
│   │   └── utils/           # Braille, speech, ISL and revision helpers
│   └── tests/
├── docs/                    # Project branding
├── tests/                   # Backend regression tests
├── requirements.txt
└── README.md
```

## Run locally

Use Python 3.10+ (3.12 recommended), Node.js 22, npm and Git. No paid service or cloud storage plan is required for the basic local experience.

### 1. Clone the repository

```bash
git clone https://github.com/navyaanubhutii/Inclusia.git
cd Inclusia
```

### 2. Create a Python environment

**macOS / Linux**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

**Windows PowerShell**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install the backend:

```bash
python -m pip install -r requirements.txt
```

### 3. Configure and start the backend

Create a file named `.env` in the repository root. For local development, the following settings are sufficient:

```dotenv
APP_ENV=development
DEBUG=True
DATABASE_URL=sqlite:///./inclusia.db
ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
```

Create a fresh random JWT signing key locally (do not share it):

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Add the generated value under `JWT_SECRET_KEY` in your local `.env`. Optional integrations are not needed for the built-in lessons, quizzes, Braille or ISL dictionary. Never commit `.env` or database files.

Run the backend from the repository root:

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- API documentation: [http://localhost:8000/docs](http://localhost:8000/docs)
- Database check: [http://localhost:8000/api/v1/health/db](http://localhost:8000/api/v1/health/db)

### 4. Start the frontend

Open another terminal from the repository root:

```bash
cd frontend
npm ci --include=dev
npm run dev
```

Vite prints the local address, normally [http://localhost:3000](http://localhost:3000). The development API defaults to `http://localhost:8000/api/v1`.

If using a different backend, create `frontend/.env.local`:

```dotenv
VITE_API_BASE_URL=http://localhost:8000/api/v1
```

### 5. Create a test classroom

For local classroom workflows, the Swagger UI documents the registration endpoint at `POST /api/v1/auth/register`. Create fictional teacher and student accounts with your own passwords, sign in through their respective pages, and create/enroll a classroom using **Manage classrooms**. The optional `parent_email` field is needed only to test parent notifications. Do not use real contact information for a demo.

## Configuration

| Environment variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Backend | SQLite locally or a private, durable PostgreSQL connection in production. |
| `JWT_SECRET_KEY` | Backend | Unique secret for signing authentication tokens. |
| `ALLOWED_ORIGINS` | Backend | Comma-separated trusted frontend origins. |
| `GROQ_API_KEY` | Backend | Optional simplification, OCR and AI revision. |
| `GEMINI_API_KEY` | Backend | Optional OCR fallback. |
| `TAVILY_API_KEY` | Backend | Optional web search; Wikipedia is the fallback. |
| `N8N_WEBHOOK_URL` | Backend | Optional parent progress report delivery. Keep private. |
| `VITE_API_BASE_URL` | Frontend | Backend base URL ending in `/api/v1`. |
| `VITE_WS_URL` | Frontend | Optional WebSocket host; otherwise derived from API root. |

**File storage:** recent uploads are stored privately in the existing database alongside their classroom metadata. Supabase is not required for this upload flow. The authenticated file endpoint enforces classroom access. For larger school deployments, monitor database capacity and consider dedicated private object storage.

**Deployment:** the live frontend is hosted on Vercel and the FastAPI service on Render. Keep API and frontend updates coordinated; a frontend preview alone does not deploy backend changes. Configure backend secrets only in the backend host, set production CORS to the actual frontend origins, and use HTTPS. Render's public health endpoint confirms connectivity without needing to reveal database credentials.

## API reference

Explore interactive request/response schemas in the [live Swagger documentation](https://inclusia-backend.onrender.com/docs).

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/v1/health` | Check service health |
| GET | `/api/v1/health/db` | Check database connectivity |
| POST | `/api/v1/auth/register`, `/api/v1/auth/login` | Register or authenticate |
| GET | `/api/v1/lessons` | List published lessons |
| GET | `/api/v1/lessons/{id}/blind`, `/api/v1/lessons/{id}/deaf` | Retrieve adapted lesson content |
| GET | `/api/v1/announcements/blind`, `/api/v1/announcements/deaf` | Classroom-scoped sensory notices |
| GET | `/api/v1/classroom/{id}/feed` | Classroom announcements and assignments |
| POST | `/api/v1/classroom/{id}/progress` | Persist student lesson and quiz activity |
| GET | `/api/v1/teacher/progress` | Teacher's classroom progress overview |
| POST | `/api/v1/teacher/materials/upload` | Store a private classroom attachment |
| GET | `/api/v1/teacher/materials/{id}/file` | Retrieve an authorized file |
| POST | `/api/v1/teacher/notify-parent` | Send a scoped parent report |
| POST | `/api/simplify`, `/api/summarise` | Simplification and revision |
| POST | `/api/board-ocr` | Extract text from a board photo |
| POST | `/api/tavily-search` | Web search with fallback |

Protected requests use Bearer authentication. Classroom-specific routes enforce the requesting user's membership and role; announcement calls accept the selected `classroom_id`. WebSocket connections use short-lived classroom-specific tickets rather than a reusable JWT in the URL.

## Testing and troubleshooting

### Run the checks

From the project root, in the active Python environment:

```bash
python -m pip install pytest
python -m pytest -q
```

Then test and build the frontend:

```bash
cd frontend
npm ci --include=dev
node --test tests/*.test.mjs
npm run build
```

The backend suite uses a local test database, not the production PostgreSQL service. Tests cover classroom access, lesson publishing, upload/download permissions, progress attribution, announcements and parent report generation. Frontend tests cover the curriculum, progress queue, search fallback and revision notes. Test the actual hardware, assistive technology and configured providers separately.

### Common issues

| Issue | What to try |
| --- | --- |
| Welcome audio is silent | Allow audio with a click or key press; use Replay Voice Guidance. |
| Braille chord does not type | Focus Braille with Alt + B, hold the desired keys together and release the last key. Check keyboard rollover. |
| No notices / materials | Sign in with a student account and select an enrolled classroom; ask the teacher to publish the item. |
| Teacher progress is blank | Sign in as the student, select the same classroom, open a lesson or attempt its quiz, and allow synchronization. Refresh the teacher's Progress tab. |
| Upload fails | Select a supported, non-empty file under 50 MB, check the classroom and backend database health. |
| Search or revision shows a fallback | Internet/provider access may be unavailable; Wikipedia and local notes are intentional fallbacks. |
| Board OCR or speech recognition fails | Check the configured OCR provider, browser support and microphone permissions. Never share sensitive board images with a demo. |
| Parent report is skipped | Configure a working n8n workflow and a test student's parent email. |
| Production backend seems slow | The hosted service may be starting up. Check the health endpoint and try again. |

## Privacy, accessibility and limitations

Inclusia deliberately separates guest activities from authenticated classroom resources. User identity is derived server-side, uploaded files are not public URLs, and the parent report only includes progress and submissions for the teacher's authorized classrooms.

Before onboarding real students:

- Disable or replace shared demonstration accounts; verify teacher registration and enrollment workflows.
- Use unique deployment secrets, restricted CORS, HTTPS, database backups and appropriate access policies.
- Review service-provider privacy requirements, consent and student-data retention before using microphone, OCR, AI and email services.
- Validate the experience with blind and deaf learners, screen readers, different keyboards and browser/device combinations.
- Check the provenance and usage permissions of the ISL gesture media in `frontend/public/isl_gestures/`. The current dictionary uses bundled gesture frames and fingerspelling imagery.
- Have educators and fluent ISL users review learning content and model-generated adaptations for accuracy. AI/OCR outputs can make mistakes.

The website's new brand motion and this README's banner respect reduced-motion preferences. The platform is not a claim of certified WCAG conformance or professional ISL interpretation.

## Roadmap and feedback

- Expand lessons, languages, and teacher-reviewed assessments.
- Improve ISL vocabulary coverage with fluent signers and educators.
- Conduct real-user accessibility and assistive-technology testing.
- Improve offline support and classroom analytics.
- Move large-scale deployments to stronger identity, storage and monitoring infrastructure.

Suggestions, accessibility feedback and reproducible bug reports are welcome through [GitHub Issues](https://github.com/navyaanubhutii/Inclusia/issues). Please omit personal student information, secrets and private classroom materials from public reports.

---

<div align="center">

**Built with love by Navya &lt;3**

[Navya Anubhuti](https://github.com/navyaanubhutii) · [Inclusia](https://inclusia-seven.vercel.app/)

*Everyone deserves to learn.*

</div>
