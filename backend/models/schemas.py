from pydantic import BaseModel, Field
from typing import Dict, List, Literal, Optional

class Message(BaseModel):
    role: str
    content: str

class InterviewState(BaseModel):
    user_input: Optional[str] = ""   # ✅ make optional
    history: List[Message]
    job_role: Optional[str] 
    interview_type: str
    current_question_id: Optional[str] = None
    audio_input: Optional[str] = None
    
    # Auth & Progressive Technical round tracking
    user_email: Optional[str] = None
    technical_phase: Optional[str] = "coding"
    current_question_idx: Optional[int] = 0
    current_question_text: Optional[str] = ""
    submitted_code: Optional[str] = ""
    current_score: Optional[int] = 0
    follow_ups: Optional[List[str]] = []
    technical_intro_stage: Optional[int] = 0

class CodeAnalysisRequest(BaseModel):
    code: str
    language: str
    lm_studio_url: str

class ReportRequest(BaseModel):
    transcript: List[Message]
    technical_critiques: List[str]
    question_results: Optional[List[dict]] = []
    user_email: Optional[str] = None

class GenerateQuestionsRequest(BaseModel):
    job_role: str
    count: int = 30
    difficulty: Optional[str] = "easy"

class CodeSubmitRequest(BaseModel):
    question: str
    code: str
    language: str
    job_role: str
    lm_studio_url: Optional[str] = "http://localhost:1234"
    user_email: Optional[str] = None
    current_question_idx: Optional[int] = 0

class AuthRequest(BaseModel):
    credential: str

class PasswordAuthRequest(BaseModel):
    email: str
    password: str

class RegisterRequest(BaseModel):
    email: str
    name: str
    password: str

class CompanyRequest(BaseModel):
    name: str

class InvitationRequest(BaseModel):
    token: str

class AssessmentCreateRequest(BaseModel):
    title: str
    description: str
    duration_minutes: Optional[int] = None

class AssessmentUpdateRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    duration_minutes: Optional[int] = None

class AssignmentCreateRequest(BaseModel):
    candidate_email: str

class AssignmentSubmissionRequest(BaseModel):
    submission: Optional[dict] = None

class CodingTestCaseInput(BaseModel):
    id: Optional[str] = None
    visibility: Literal["sample", "hidden"]
    input_text: str
    expected_output: str

class CodingQuestionInput(BaseModel):
    id: Optional[str] = None
    position: int
    title: str
    statement: str
    input_format: str = ""
    output_format: str = ""
    constraints: str = ""
    starter_code: str = ""
    reference_solution: str = ""
    marks: int = 100
    test_cases: List[CodingTestCaseInput] = Field(default_factory=list)

class AssessmentBuilderUpdateRequest(BaseModel):
    title: str
    instructions: str
    duration_minutes: int
    language: Literal["python"] = "python"
    questions: List[CodingQuestionInput] = Field(default_factory=list)

class CodingAnswerUpdateRequest(BaseModel):
    code: str

class CodingRunRequest(BaseModel):
    question_id: str
    code: str
    mode: Literal["samples", "custom"] = "samples"
    custom_input: str = ""

class CodingSubmitRequest(BaseModel):
    answers: Dict[str, str] = Field(default_factory=dict)

class SaveSessionRequest(BaseModel):
    user_email: str
    session_type: str
    history: List[Message]
    critiques: Optional[List[str]] = []
    results: Optional[List[dict]] = []
    report: Optional[str] = ""

class NextQuestionRequest(BaseModel):
    job_role: str
    current_question_idx: int
    previous_score: int
    previous_difficulty: str
    lm_studio_url: Optional[str] = "http://localhost:1234"
    user_email: Optional[str] = None