# IntelliView Pro

IntelliView Pro is an AI-powered interview platform built to simulate both HR/behavioral interviews and technical coding interviews. It uses resume analysis, retrieval-augmented generation (RAG), and LLM-based evaluation to personalize the interview flow and generate automated feedback reports.

This project is split into two major parts:
- Backend: Python + FastAPI
- Frontend: React + Vite

---

## Why this project exists

The app is designed to help recruiters, hiring managers, and candidates in a few practical ways:

- Upload a resume and extract text from PDF, DOCX, or TXT files
- Build a candidate profile from the resume using vector storage
- Ask customized HR and technical interview questions
- Evaluate answers in real time with AI
- Run coding-related analysis and follow-up questions
- Generate a final report with strengths, weaknesses, and improvement plans

In short, this project acts like a smart interview assistant that can adapt questions based on the resume and previous answers.

---

## What technologies are used

### Backend
- Python
- FastAPI
- Uvicorn
- ChromaDB for vector storage
- Groq for LLM-powered interview generation and evaluation
- Google GenAI for additional AI features
- PyPDF2 + python-docx for resume parsing
- HTTPX for calling local or remote AI APIs
- Python-dotenv for environment variables

### Frontend
- React
- Vite
- React Router
- Axios for API calls

### Core ideas used in the app
- RAG (Retrieval Augmented Generation): resume text is chunked and stored in a vector database so the system can retrieve relevant context during interviews
- NLP: behavioral answer analysis and feedback
- AI orchestration: different model flows are combined for HR questions, technical questions, and report generation
- Streaming responses: interview questions are streamed to the frontend in real time

---

## How the app works

### 1. Resume upload
A user uploads a resume from the frontend.

Backend flow:
- File is received by FastAPI upload endpoint
- Text is extracted from the file
- Content is split into chunks
- Each chunk is stored in ChromaDB

This helps the system later retrieve relevant resume information about the candidate's experience, skills, and role fit.

### 2. Interview session starts
The frontend opens the interview screen and communicates with the backend.

The backend route handles interview states like:
- HR round
- Technical round
- Follow-up questions
- Long-term memory and history

The app uses previous interview history and resume context to generate more relevant questions.

### 3. AI-driven interview logic
The backend uses LLMs to:
- ask HR/behavioral questions
- generate technical conceptual questions
- evaluate candidate answers
- decide when to move to coding or follow-up rounds

For example:
- Groq is used for fast conversational flow and evaluation
- Google GenAI is configured for additional AI workflows
- Local models via LM Studio can also be used for code analysis/report generation

### 4. Technical evaluation
For coding rounds, the app can:
- present a coding problem in the editor
- analyze submitted code
- ask conceptual follow-up questions
- score the candidate's understanding of algorithms, complexity, and clean coding

### 5. Report generation
After the interview is complete, the backend produces a structured report with:
- overall score
- strengths
- weaknesses
- improvement plan

This report is assembled using transcript data, technical critiques, and performance summaries.

---

## Main project structure

```text
interview/
├── backend/
│   ├── main.py
│   ├── orchestrator.py
│   ├── prompts.py
│   ├── question.json
│   ├── requirements.txt
│   ├── .env
│   ├── core/
│   │   └── config.py
│   ├── db_data/
│   ├── intelligence/
│   │   ├── nlp_processor.py
│   │   └── rag_engine.py
│   ├── models/
│   │   └── schemas.py
│   ├── modules/
│   │   ├── nlp/
│   │   ├── rag/
│   │   └── reporting/
│   ├── routes/
│   │   ├── auth.py
│   │   ├── interview.py
│   │   ├── report.py
│   │   ├── technical.py
│   │   └── voice.py
│   ├── services/
│   │   ├── interview_service.py
│   │   ├── report_service.py
│   │   ├── technical_service.py
│   │   └── voice_service.py
│   └── utils/
│       ├── helpers.py
│       └── voice_utils.py
│
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── src/
│       ├── App.jsx
│       ├── components/
│       ├── pages/
│       ├── store/
│       └── styles/
│
└── README.md
```

---

## Important backend APIs

The app exposes several APIs via FastAPI.

Examples:
- `/` - health check
- `/upload-resume` - upload and store resume content
- `/api/interview/start-or-followup` - start or continue interview flow
- `/api/report/generate/{session_id}` - generate report
- `/api/technical/...` - technical interview supporting endpoints
- `/api/voice/...` - voice-related endpoints
- `/api/auth/...` - authentication and user-specific data separation

---

## Environment setup

Create a `.env` file inside the `backend` folder with values similar to:

```env
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_google_api_key
GROQ_MODEL=openai/gpt-oss-120b
```

If you want to use local LM Studio for code/report analysis, make sure your local service is running and that the app points to the correct URL.

---

## How to run the project

### 1. Backend
```bash
cd interview/backend
pip install -r requirements.txt
python main.py
```

By default, the backend runs on:
- http://localhost:8000

### 2. Frontend
```bash
cd interview/frontend
npm install
npm run dev
```

The frontend usually runs on:
- http://localhost:5173

## Candidate and company workspaces

The entry page offers separate candidate and company sign-in routes. Accounts can be
created with email and password or signed in with Google. The backend decides the
role after authentication; visiting the company sign-in page does not grant recruiter
access. A candidate can explicitly create a new company workspace, or join an existing
one using a one-time invitation generated from its Company dashboard.

Set `GOOGLE_CLIENT_ID` in the backend environment and `VITE_GOOGLE_CLIENT_ID` in
`frontend/.env.local` to the same Google Identity Services client ID when enabling
Google sign-in. Password authentication remains available without Google credentials.
The backend verifies Google credentials with Google's token verification endpoint.

Workspace data uses an additive SQLite database at `backend/db_data/workspaces.sqlite3`.
On startup, existing `backend/db_data/users/*/profile.json` accounts are imported as
candidate accounts if they are not already present. Existing profile and session files
are not rewritten by the migration. The database creates company, assessment,
invitation, and assignment tables and adds submission storage when upgrading an earlier
workspace database. A local signing key is created at
`backend/db_data/.workspace_auth_secret`; keep both generated files out of source
control and preserve the key across deployments so existing sessions remain valid.

Useful routes:
- `/` - choose a workspace
- `/candidate/login` and `/company/login` - shared sign-in UI with workspace-specific copy
- `/candidate` - assigned tests
- `/company` - company assessments and invitations
- `/company/setup` - create a new company workspace

Run the backend and frontend using the setup commands above. Backend workspace API
checks can be run with `cd interview/backend && .venv\Scripts\python -m unittest -v test_workspaces`.
The frontend production bundle can be checked with `cd interview/frontend && npm run build`.

## Coding assessments

Company drafts can be opened from the Company dashboard to configure test details,
Python questions, sample and hidden test cases, and recruiter-only reference solutions.
Publishing validates each reference solution against every case. Assignments pin the
published version so later draft edits cannot change an attempt. Candidate runs use
visible sample cases or custom stdin; submission grades saved answers against hidden
cases and can be reviewed from **Review submissions** in the Company workspace.

Candidate and reference programs use this execution contract:

- Read input from stdin and write output to stdout.
- CRLF and CR line endings are normalized to LF before comparison. Spaces and trailing
  newlines remain significant.
- The isolated runner enforces a 3-second execution limit, 256 MiB container memory,
  half a CPU core, 32 processes, no network, a read-only root filesystem, and a 64 KiB
  limit on each output stream. Syntax errors, runtime errors, timeouts, output limits,
  wrong answers, and runner outages are reported separately.
- Candidate code runs only in ephemeral Docker sandbox containers, never in the FastAPI
  process. The runner service requires access to the Docker socket; keep it on a trusted
  host and do not expose its port publicly.

Run Docker Desktop with the Linux container engine enabled. In a PowerShell window at
the repository root, set a private key and start the isolated runner:

```powershell
$env:RUNNER_API_KEY = "replace-with-a-long-random-secret"
docker compose -f backend/runner/compose.yaml up --build
```

In a second PowerShell window, use the same key when starting FastAPI:

```powershell
$env:RUNNER_URL = "http://127.0.0.1:8090"
$env:RUNNER_API_KEY = "replace-with-a-long-random-secret"
Set-Location backend
.\.venv\Scripts\python.exe main.py
```

The runner builds `intelliview-python-sandbox:latest` on startup if the sandbox image
does not exist. The runner API listens on localhost port 8090. If Docker is stopped or
the runner environment is missing, Run and Publish report an actionable unavailable
state; answer autosaves remain stored and submission is not finalized or assigned zero
marks. Python 3 is the only language currently offered for these assessments.

The SQLite upgrade is additive: it adds assessment instructions/language/version
metadata, immutable published snapshots, coding questions/test cases, attempt timers
and scores, and per-question saved answers. Existing accounts, interviews, assessment
rows, and legacy assignments are preserved. Legacy published assessments without a
coding version cannot be newly assigned as coding assessments; create a new draft,
add coding questions, then publish it. Assignments require an existing candidate
account matching the supplied email address.

Run workspace and coding API tests with:

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m unittest -v test_workspaces test_coding_assessments
```

Build the frontend with:

```powershell
Set-Location frontend
npm run build
```

---

## Typical flow of the app

1. Candidate uploads resume
2. Resume text is extracted and stored in ChromaDB
3. Candidate starts interview
4. HR or technical questions are generated using resume context + LLM
5. The system tracks history and personalization
6. Coding and follow-up answers are evaluated
7. Final report is generated with feedback and score

---

## What makes this project useful

This project is a good example of:
- AI interview automation
- resume-aware conversational interviewing
- RAG-based contextual personalization
- multi-step AI orchestration
- end-to-end product flow from resume upload to final report generation

It is especially suitable as a learning project or prototype for AI-driven hiring platforms.

---

## Notes

This project is a prototype and is not a production-grade hiring system out of the box. Some parts are experimental and may depend on external APIs or local tooling like LM Studio.

If you want to improve it further, the next steps could be:
- database persistence for interviews
- user authentication and session management
- secure API key management
- better scoring models
- no-code admin dashboard for recruiters

---

## Summary

IntelliView Pro combines resume parsing, vector search, AI conversation, coding analysis, and report generation to create a smart interview assistant for modern hiring workflows.

It is useful because it transforms a normal interview process into a personalized, data-driven, AI-assisted experience.
