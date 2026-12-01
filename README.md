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
