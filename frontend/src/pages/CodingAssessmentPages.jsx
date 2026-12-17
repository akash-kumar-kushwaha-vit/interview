import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import { useProctoringEvents } from "../hooks/useProctoringEvents";
import { useFaceDetection } from "../hooks/useFaceDetection";
import { useClipboardRestriction } from "../hooks/useClipboardRestriction";
import { ProctoringStatus, ProctoringWarningDialog, ClipboardNotice } from "../components/ProctoringStatus";
import { createEpisodeId } from "../utils/proctoringConfig";
import "../styles/CodingAssessment.css";

const CodeEditorSurface = lazy(() => import("../components/CodeEditorSurface"));

const languageLabels = {
  python: "Python 3",
  cpp: "C++17",
  java: "Java 17",
};

function useWorkspaceApi() {
  const { backendUrl, user } = useInterview();
  const headers = useMemo(
    () => ({ Authorization: `Bearer ${user?.access_token || ""}` }),
    [user?.access_token],
  );
  return { backendUrl, headers };
}

function errorText(error) {
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => `${item.loc?.join(".") || "input"}: ${item.msg}`).join("\n");
  }
  if (detail && typeof detail === "object") {
    const formatted = Object.entries(detail)
      .map(([key, value]) => `${key.replaceAll("_", " ")}: ${String(value)}`)
      .join("\n");
    return detail.status === "runner_unavailable"
      ? `${formatted}\nSaved answers are preserved; retry when the runner is available.`
      : formatted;
  }
  return "The request could not be completed. Please try again.";
}

function WorkspaceFrame({ title, children }) {
  const { user, logout } = useInterview();
  const navigate = useNavigate();
  return (
    <main className="coding-page">
      <header className="coding-header">
        <Link to="/company" className="brand-link">
          <span className="workspace-brand-mark" aria-hidden="true">IV</span>
          <span>IntelliView Pro</span>
        </Link>
        <div className="coding-header-actions">
          <span>{user?.name || user?.email}</span>
          <ThemeToggle />
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              logout();
              navigate("/", { replace: true });
            }}
          >
            Sign out
          </button>
        </div>
        <div className="coding-page-title">
          <p className="eyebrow">Company workspace</p>
          <h1>{title}</h1>
        </div>
      </header>
      <div className="coding-content">{children}</div>
    </main>
  );
}

const blankQuestion = (position) => ({
  id: `local-${Date.now()}-${Math.random()}`,
  position,
  title: "",
  statement: "",
  input_format: "",
  output_format: "",
  constraints: "",
  starter_code: "",
  reference_solution: "",
  marks: 100,
  test_cases: [],
});

export function AssessmentBuilderPage() {
  const { assessmentId } = useParams();
  const { backendUrl, headers } = useWorkspaceApi();
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [step, setStep] = useState(0);
  const [selectedQuestion, setSelectedQuestion] = useState(0);
  const [previewQuestion, setPreviewQuestion] = useState(0);
  const [showReference, setShowReference] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    axios.get(`${backendUrl}/api/workspaces/assessments/${assessmentId}/builder`, { headers })
      .then(({ data }) => {
        if (!active) return;
        const current = data.assessment;
        setAssessment({
          title: current.title,
          instructions: current.instructions || current.description || "",
          duration_minutes: current.duration_minutes || 60,
          language: current.language || "python",
        });
        setQuestions(data.questions.map((question) => ({
          ...question,
          id: question.id || `local-${Date.now()}-${question.position}`,
          test_cases: question.test_cases || [],
        })));
      })
      .catch((error) => {
        if (active) setMessage(errorText(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [assessmentId, backendUrl, headers]);

  const changeQuestion = (index, key, value) => {
    setQuestions((current) => current.map((question, itemIndex) => (
      itemIndex === index ? { ...question, [key]: value } : question
    )));
  };

  const changeCase = (questionIndex, caseIndex, key, value) => {
    setQuestions((current) => current.map((question, itemIndex) => (
      itemIndex === questionIndex
        ? {
          ...question,
          test_cases: question.test_cases.map((testCase, itemCaseIndex) => (
            itemCaseIndex === caseIndex ? { ...testCase, [key]: value } : testCase
          )),
        }
        : question
    )));
  };

  const saveDraft = async () => {
    if (!assessment || saving) return false;
    setSaving(true);
    setMessage("");
    try {
      await axios.put(
        `${backendUrl}/api/workspaces/assessments/${assessmentId}/builder`,
        {
          ...assessment,
          duration_minutes: Number(assessment.duration_minutes),
          questions: questions.map((question, position) => ({
            ...question,
            position,
            marks: Number(question.marks),
          })),
        },
        { headers },
      );
      return true;
    } catch (error) {
      setMessage(errorText(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const goToStep = async (nextStep) => {
    if (await saveDraft()) setStep(nextStep);
  };

  const publish = async () => {
    if (!(await saveDraft())) return;
    setPublishing(true);
    setMessage("");
    try {
      await axios.post(
        `${backendUrl}/api/workspaces/assessments/${assessmentId}/publish`,
        {},
        { headers },
      );
      navigate("/company", { replace: true });
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setPublishing(false);
    }
  };

  const moveQuestion = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    setQuestions((current) => {
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered.map((question, position) => ({ ...question, position }));
    });
    setSelectedQuestion(target);
  };

  if (loading) {
    return <WorkspaceFrame title="Assessment builder"><p role="status">Loading draft…</p></WorkspaceFrame>;
  }
  if (!assessment) {
    return (
      <WorkspaceFrame title="Assessment builder">
        <p className="coding-error" role="alert">{message || "Draft not found."}</p>
        <Link className="btn-ghost" to="/company">Back to assessments</Link>
      </WorkspaceFrame>
    );
  }

  const activeQuestion = questions[selectedQuestion];
  return (
    <WorkspaceFrame title="Assessment builder">
      <div className="builder-toolbar">
        <div>
          <p className="eyebrow">Draft assessment</p>
          <h2>{assessment.title || "Untitled assessment"}</h2>
        </div>
        <Link className="btn-ghost" to="/company">Exit builder</Link>
      </div>
      <nav className="builder-steps" aria-label="Assessment setup steps">
        {["Test details", "Questions & test cases", "Preview & publish"].map((label, index) => (
          <button
            key={label}
            className={step === index ? "builder-step active" : "builder-step"}
            type="button"
            aria-current={step === index ? "step" : undefined}
            onClick={() => goToStep(index)}
          >
            <span>{index + 1}</span>{label}
          </button>
        ))}
      </nav>

      {step === 0 && (
        <section className="builder-panel" aria-labelledby="test-details-title">
          <h2 id="test-details-title">Test details</h2>
          <p className="muted-copy">Choose one language for every question in this assessment. Candidates and reference solutions use the selected language.</p>
          <div className="builder-form">
            <label className="builder-field">
              <span>Assessment title</span>
              <input
                className="text-input"
                maxLength={200}
                value={assessment.title}
                onChange={(event) => setAssessment({ ...assessment, title: event.target.value })}
                required
              />
            </label>
            <label className="builder-field">
              <span>Candidate instructions</span>
              <textarea
                className="text-input code-textarea"
                rows={5}
                value={assessment.instructions}
                onChange={(event) => setAssessment({ ...assessment, instructions: event.target.value })}
              />
            </label>
            <div className="builder-grid-two">
              <label className="builder-field">
                <span>Duration (minutes)</span>
                <input
                  className="text-input"
                  type="number"
                  min="1"
                  max="600"
                  value={assessment.duration_minutes}
                  onChange={(event) => setAssessment({ ...assessment, duration_minutes: event.target.value })}
                />
              </label>
              <label className="builder-field">
                <span>Language</span>
                <select
                  className="text-input"
                  value={assessment.language}
                  onChange={(event) => setAssessment({ ...assessment, language: event.target.value })}
                >
                  <option value="python">Python 3</option>
                  <option value="cpp">C++17</option>
                  <option value="java">Java 17</option>
                </select>
              </label>
            </div>
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="builder-panel" aria-labelledby="question-editor-title">
          <div className="builder-panel-heading">
            <div>
              <h2 id="question-editor-title">Questions &amp; test cases</h2>
              <p className="muted-copy">Add at least one sample and one hidden test case per question before publishing.</p>
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setQuestions((current) => [...current, blankQuestion(current.length)]);
                setSelectedQuestion(questions.length);
              }}
            >
              Add question
            </button>
          </div>
          {questions.length === 0 ? (
            <div className="coding-empty">
              <h3>No coding questions yet</h3>
              <p>Add a question to start building the assessment.</p>
            </div>
          ) : (
            <div className="question-builder">
              <nav className="question-nav" aria-label="Assessment questions">
                {questions.map((question, index) => (
                  <div className={selectedQuestion === index ? "question-nav-item selected" : "question-nav-item"} key={question.id}>
                    <button type="button" onClick={() => setSelectedQuestion(index)}>
                      {index + 1}. {question.title || "Untitled question"}
                    </button>
                    <div className="question-reorder">
                      <button type="button" aria-label={`Move question ${index + 1} up`} disabled={index === 0} onClick={() => moveQuestion(index, -1)}>↑</button>
                      <button type="button" aria-label={`Move question ${index + 1} down`} disabled={index === questions.length - 1} onClick={() => moveQuestion(index, 1)}>↓</button>
                    </div>
                  </div>
                ))}
              </nav>
              {activeQuestion && (
                <div className="question-editor">
                  <div className="builder-panel-heading">
                    <h3>Question {selectedQuestion + 1}</h3>
                    <button
                      type="button"
                      className="text-button danger-text"
                      onClick={() => {
                        setQuestions((current) => current.filter((_, index) => index !== selectedQuestion));
                        setSelectedQuestion(Math.max(0, selectedQuestion - 1));
                      }}
                    >
                      Remove question
                    </button>
                  </div>
                  <div className="builder-form">
                    <label className="builder-field">
                      <span>Question title</span>
                      <input className="text-input" value={activeQuestion.title} onChange={(event) => changeQuestion(selectedQuestion, "title", event.target.value)} required />
                    </label>
                    <label className="builder-field">
                      <span>Problem statement</span>
                      <textarea className="text-input code-textarea" rows={6} value={activeQuestion.statement} onChange={(event) => changeQuestion(selectedQuestion, "statement", event.target.value)} required />
                    </label>
                    <div className="builder-grid-two">
                      <label className="builder-field">
                        <span>Input format</span>
                        <textarea className="text-input code-textarea" rows={3} value={activeQuestion.input_format} onChange={(event) => changeQuestion(selectedQuestion, "input_format", event.target.value)} />
                      </label>
                      <label className="builder-field">
                        <span>Output format</span>
                        <textarea className="text-input code-textarea" rows={3} value={activeQuestion.output_format} onChange={(event) => changeQuestion(selectedQuestion, "output_format", event.target.value)} />
                      </label>
                    </div>
                    <label className="builder-field">
                      <span>Constraints</span>
                      <textarea className="text-input code-textarea" rows={3} value={activeQuestion.constraints} onChange={(event) => changeQuestion(selectedQuestion, "constraints", event.target.value)} />
                    </label>
                    <label className="builder-field">
                      <span>Starter code</span>
                      <textarea className="text-input code-textarea" rows={5} spellCheck="false" value={activeQuestion.starter_code} onChange={(event) => changeQuestion(selectedQuestion, "starter_code", event.target.value)} />
                    </label>
                    <label className="builder-field">
                      <span>Marks</span>
                      <input className="text-input" type="number" min="1" max="10000" value={activeQuestion.marks} onChange={(event) => changeQuestion(selectedQuestion, "marks", event.target.value)} />
                    </label>
                    <div className="test-cases-heading">
                      <div>
                        <h3>Test cases</h3>
                        <p className="muted-copy">Expected output comparison preserves trailing newlines; CRLF and CR are normalized to LF.</p>
                      </div>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => changeQuestion(selectedQuestion, "test_cases", [
                          ...activeQuestion.test_cases,
                          { visibility: "sample", input_text: "", expected_output: "" },
                        ])}
                      >
                        Add test case
                      </button>
                    </div>
                    {activeQuestion.test_cases.map((testCase, caseIndex) => (
                      <fieldset className="test-case-card" key={testCase.id || `${activeQuestion.id}-${caseIndex}`}>
                        <legend>Test case {caseIndex + 1}</legend>
                        <div className="test-case-controls">
                          <label className="builder-field">
                            <span>Visibility</span>
                            <select className="text-input" value={testCase.visibility} onChange={(event) => changeCase(selectedQuestion, caseIndex, "visibility", event.target.value)}>
                              <option value="sample">Sample (visible to candidate)</option>
                              <option value="hidden">Hidden (grading only)</option>
                            </select>
                          </label>
                          <button
                            type="button"
                            className="text-button danger-text"
                            onClick={() => changeQuestion(selectedQuestion, "test_cases", activeQuestion.test_cases.filter((_, index) => index !== caseIndex))}
                          >
                            Remove case
                          </button>
                        </div>
                        <div className="builder-grid-two">
                          <label className="builder-field">
                            <span>Input (stdin)</span>
                            <textarea className="text-input code-textarea" rows={4} value={testCase.input_text} onChange={(event) => changeCase(selectedQuestion, caseIndex, "input_text", event.target.value)} />
                          </label>
                          <label className="builder-field">
                            <span>Expected output (stdout)</span>
                            <textarea className="text-input code-textarea" rows={4} value={testCase.expected_output} onChange={(event) => changeCase(selectedQuestion, caseIndex, "expected_output", event.target.value)} />
                          </label>
                        </div>
                      </fieldset>
                    ))}
                    <label className="builder-field">
                      <span>Reference solution (recruiter only)</span>
                      <textarea className="text-input code-textarea" rows={7} spellCheck="false" value={activeQuestion.reference_solution} onChange={(event) => changeQuestion(selectedQuestion, "reference_solution", event.target.value)} />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {step === 2 && (
        <section className="builder-panel" aria-labelledby="preview-title">
          <div className="builder-panel-heading">
            <div>
              <h2 id="preview-title">Preview &amp; publish</h2>
              <p className="muted-copy">Review the candidate view. Publishing runs each reference solution against every sample and hidden case.</p>
            </div>
          </div>
          {questions.length === 0 ? (
            <div className="coding-empty"><h3>Add at least one question</h3><p>Questions are required before the assessment can be published.</p></div>
          ) : (
            <div className="candidate-preview">
              <div className="preview-question-picker">
                {questions.map((question, index) => (
                  <button type="button" className={previewQuestion === index ? "btn-ghost selected" : "btn-ghost"} key={question.id} onClick={() => setPreviewQuestion(index)}>
                    Question {index + 1}
                  </button>
                ))}
              </div>
              <article className="preview-question">
                <p className="eyebrow">Candidate preview · {assessment.language}</p>
                <h3>{questions[previewQuestion]?.title || "Untitled question"}</h3>
                <p className="preview-whitespace">{questions[previewQuestion]?.statement}</p>
                {questions[previewQuestion]?.input_format && <p><strong>Input format:</strong><span className="preview-whitespace">{questions[previewQuestion].input_format}</span></p>}
                {questions[previewQuestion]?.output_format && <p><strong>Output format:</strong><span className="preview-whitespace">{questions[previewQuestion].output_format}</span></p>}
                {questions[previewQuestion]?.constraints && <p><strong>Constraints:</strong><span className="preview-whitespace">{questions[previewQuestion].constraints}</span></p>}
                {(questions[previewQuestion]?.test_cases || []).filter((item) => item.visibility === "sample").map((testCase, index) => (
                  <div className="preview-sample" key={testCase.id || index}>
                    <strong>Sample {index + 1}</strong>
                    <div className="builder-grid-two">
                      <pre><span>Input</span>{testCase.input_text}</pre>
                      <pre><span>Expected output</span>{testCase.expected_output}</pre>
                    </div>
                  </div>
                ))}
                <button className="text-button" type="button" onClick={() => setShowReference(!showReference)}>
                  {showReference ? "Hide recruiter reference solution" : "Show recruiter reference solution"}
                </button>
                {showReference && <pre className="reference-solution">{questions[previewQuestion]?.reference_solution}</pre>}
              </article>
            </div>
          )}
          <div className="publish-checklist">
            <h3>Publishing requirements</h3>
            <ul>
              <li>{questions.length > 0 ? "✓" : "○"} At least one coding question</li>
              <li>{questions.every((question) => question.test_cases?.some((item) => item.visibility === "sample")) ? "✓" : "○"} One or more sample cases for every question</li>
              <li>{questions.every((question) => question.test_cases?.some((item) => item.visibility === "hidden")) ? "✓" : "○"} One or more hidden cases for every question</li>
              <li>Reference solutions pass every case when you publish</li>
            </ul>
          </div>
        </section>
      )}

      {message && <p className="coding-error" role="alert">{message}</p>}
      <div className="builder-footer">
        <button type="button" className="btn-ghost" disabled={step === 0 || saving} onClick={() => goToStep(step - 1)}>Back</button>
        <p className="save-status" role="status">{saving ? "Saving draft…" : ""}</p>
        {step < 2 ? (
          <button type="button" className="btn-primary" disabled={saving} onClick={() => goToStep(step + 1)}>
            {saving ? "Saving…" : "Save & continue"}
          </button>
        ) : (
          <button type="button" className="btn-primary publish-button" disabled={publishing || saving || questions.length === 0} onClick={publish}>
            {publishing ? "Validating and publishing…" : "Validate & publish"}
          </button>
        )}
      </div>
    </WorkspaceFrame>
  );
}

function formatTime(seconds) {
  const remaining = Math.max(0, seconds);
  const minutes = Math.floor(remaining / 60);
  return `${String(minutes).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
}

function resultLabel(status) {
  const labels = {
    completed: "✓ Completed",
    passed: "✓ Passed",
    wrong_answer: "✕ Wrong answer",
    syntax_error: "⚠ Syntax error",
    runtime_error: "⚠ Runtime error",
    timeout: "⚠ Timed out",
    output_limit: "⚠ Output limit exceeded",
    compilation_error: "⚠ Compilation error",
    runner_unavailable: "⚠ Runner unavailable",
  };
  return labels[status] || status;
}

export function CandidateCodingWorkspace() {
  const { assignmentId } = useParams();
  const { backendUrl, headers } = useWorkspaceApi();
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [saveStates, setSaveStates] = useState({});
  const [activeQuestion, setActiveQuestion] = useState(0);
  const [mobileTab, setMobileTab] = useState("problem");
  const [runMode, setRunMode] = useState("samples");
  const [customInput, setCustomInput] = useState("");
  const [runResults, setRunResults] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const { logout, theme, user } = useInterview();
  const navigate = useNavigate();
  const [proctorWarningMessage, setProctorWarningMessage] = useState("");
  const codingProctorActive = Boolean(attempt?.status === "in_progress" && user?.access_token);
  const proctoringEvents = useProctoringEvents({
    active: codingProctorActive,
    assignmentId,
    backendUrl,
    accessToken: user?.access_token || "",
  });
  const faceDetection = useFaceDetection({
    active: codingProctorActive,
    persistEvent: proctoringEvents.persistEvent,
    onWarning: (message) => setProctorWarningMessage(message),
  });
  const clipboardRestriction = useClipboardRestriction({
    active: codingProctorActive,
    onRestrictedAction: ({ actionType, metadata }) => {
      const screenshotAttempt = actionType === "screenshot_attempt";
      proctoringEvents.persistEvent({
        eventId: createEpisodeId("clipboard"),
        episodeId: createEpisodeId("clipboard_episode"),
        eventType: screenshotAttempt ? "SCREENSHOT_ATTEMPT" : "CLIPBOARD_ATTEMPT",
        durationMs: 0,
        metadata: { action_type: actionType, ...metadata },
        contributesWarning: screenshotAttempt,
        eventStatus: "reviewable",
      });
      if (screenshotAttempt) {
        setProctorWarningMessage("A screenshot key was detected. Browser-based monitoring cannot detect every screenshot method.");
      }
    },
  });

  const loadAttempt = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await axios.post(`${backendUrl}/api/workspaces/assignments/${assignmentId}/coding/start`, {}, { headers });
      const response = await axios.get(`${backendUrl}/api/workspaces/assignments/${assignmentId}/coding`, { headers });
      setAttempt({
        ...response.data,
        clientDeadline: Date.now() + response.data.remaining_seconds * 1000,
      });
      setAnswers(Object.fromEntries(response.data.questions.map((question) => [question.id, question.answer])));
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setLoading(false);
    }
  }, [assignmentId, backendUrl, headers]);

  useEffect(() => { loadAttempt(); }, [loadAttempt]);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const questions = attempt?.questions || [];
  const question = questions[activeQuestion];
  const saveAnswer = useCallback(async (questionId, code) => {
    setSaveStates((current) => ({ ...current, [questionId]: "saving" }));
    try {
      await axios.put(
        `${backendUrl}/api/workspaces/assignments/${assignmentId}/coding/answers/${questionId}`,
        { code },
        { headers },
      );
      setSaveStates((current) => ({ ...current, [questionId]: "saved" }));
      return true;
    } catch (requestError) {
      setSaveStates((current) => ({ ...current, [questionId]: "failed" }));
      setError(errorText(requestError));
      return false;
    }
  }, [assignmentId, backendUrl, headers]);

  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress" || !question) return undefined;
    const timer = window.setTimeout(() => {
      saveAnswer(question.id, answers[question.id] || "");
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answers, attempt, question, saveAnswer]);

  const remainingSeconds = attempt?.clientDeadline
    ? Math.max(0, Math.ceil((attempt.clientDeadline - clock) / 1000))
    : attempt?.remaining_seconds || 0;

  const runCode = async () => {
    if (running) return;
    if (!question) return;
    setRunning(true);
    if (!await saveAnswer(question.id, answers[question.id] || "")) {
      setRunning(false);
      return;
    }
    setRunResults(null);
    setError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/workspaces/assignments/${assignmentId}/coding/run`,
        {
          question_id: question.id,
          code: answers[question.id] || "",
          mode: runMode,
          custom_input: customInput,
        },
        { headers },
      );
      setRunResults(response.data);
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setRunning(false);
    }
  };

  const saveAndNext = async () => {
    if (!question || !await saveAnswer(question.id, answers[question.id] || "")) return;
    setActiveQuestion((current) => Math.min(current + 1, questions.length - 1));
    setMobileTab("problem");
    setRunResults(null);
  };

  const submit = async () => {
    setSubmitting(true);
    setError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/workspaces/assignments/${assignmentId}/coding/submit`,
        { answers },
        { headers },
      );
      setAttempt((current) => ({
        ...current,
        status: "submitted",
        submission: {
          total_score: response.data.total_score,
          submitted_at: response.data.submitted_at,
          status: "submitted",
        },
      }));
      setConfirmSubmit(false);
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <main className="coding-page"><p className="workspace-message" role="status">Loading coding workspace…</p></main>;
  }
  if (!attempt) {
    return (
      <main className="coding-page coding-content">
        <p className="coding-error" role="alert">{error || "Unable to open this assignment."}</p>
        <button type="button" className="btn-ghost" onClick={() => navigate("/candidate")}>Back to candidate workspace</button>
      </main>
    );
  }

  const unanswered = questions.filter((item) => !(answers[item.id] || "").trim()).length;
  if (attempt.status === "submitted") {
    return (
      <main className="coding-page">
        <header className="coding-header candidate-header">
          <Link to="/candidate" className="brand-link"><span className="workspace-brand-mark" aria-hidden="true">IV</span><span>IntelliView Pro</span></Link>
          <span className="eyebrow">Candidate workspace</span>
        </header>
        <section className="submission-summary">
          <p className="eyebrow">Assessment submitted</p>
          <h1>{attempt.title}</h1>
          <p>{attempt.company}</p>
          <div className="score-summary">
            <span>Your score</span>
            <strong>{attempt.submission?.total_score ?? "—"}%</strong>
          </div>
          <p className="muted-copy">Your submission is final. Detailed test cases are available only to the hiring company.</p>
          <Link className="btn-primary" to="/candidate">Back to assigned tests</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="coding-page candidate-coding-page">
      <header className="candidate-coding-header">
        <div>
          <Link to="/candidate" className="brand-link"><span className="workspace-brand-mark" aria-hidden="true">IV</span><span>IntelliView Pro</span></Link>
          <p className="eyebrow">Candidate workspace · {attempt.company}</p>
          <h1>{attempt.title}</h1>
        </div>
        <div className="candidate-header-actions">
          <ThemeToggle />
          <div className={remainingSeconds < 300 ? "timer-warning" : "timer-display"} aria-live="polite">
            <span>Time remaining</span><strong>{formatTime(remainingSeconds)}</strong>
          </div>
          <div className="autosave-indicator" role="status">
            {saveStates[question?.id] === "saving" ? "Saving…" : saveStates[question?.id] === "failed" ? (
              <button
                type="button"
                className="text-button"
                onClick={() => question && saveAnswer(question.id, answers[question.id] || "")}
              >
                Couldn’t save — retry
              </button>
            ) : saveStates[question?.id] === "saved" ? "Saved" : "Autosave on"}
          </div>
          <button type="button" className="btn-ghost" onClick={() => { logout(); navigate("/", { replace: true }); }}>Sign out</button>
        </div>
      </header>
      {codingProctorActive && (
        <>
          <ProctoringStatus
            videoRef={faceDetection.videoRef}
            status={faceDetection.status}
            message={faceDetection.message}
            remainingMs={faceDetection.remainingMs}
            warningCount={proctoringEvents.warningCount}
          />
          <ProctoringWarningDialog
            warning={proctorWarningMessage}
            warningCount={proctoringEvents.warningCount}
            onAcknowledge={() => setProctorWarningMessage("")}
          />
          <ClipboardNotice visible={clipboardRestriction.noticeVisible} />
        </>
      )}
      {attempt.instructions && <p className="candidate-instructions">{attempt.instructions}</p>}
      <nav className="coding-mobile-tabs" aria-label="Coding workspace panels">
        {["problem", "code", "results"].map((tab) => (
          <button key={tab} type="button" className={mobileTab === tab ? "active" : ""} onClick={() => setMobileTab(tab)}>
            {tab === "problem" ? "Problem" : tab === "code" ? "Code" : "Results"}
          </button>
        ))}
      </nav>
      <div className="coding-layout" data-closed-book-restricted={codingProctorActive ? "true" : "false"}>
        <section className={`coding-pane problem-pane ${mobileTab === "problem" ? "mobile-active" : ""}`}>
          <div className="question-switcher">
            {questions.map((item, index) => (
              <button
                type="button"
                key={item.id}
                aria-current={activeQuestion === index ? "step" : undefined}
                className={activeQuestion === index ? "active" : ""}
                onClick={async () => {
                  if (question && !await saveAnswer(question.id, answers[question.id] || "")) return;
                  setActiveQuestion(index);
                  setMobileTab("problem");
                  setRunResults(null);
                }}
              >
                {index + 1}
              </button>
            ))}
          </div>
          {question && (
            <article className="candidate-problem">
              <p className="eyebrow">Question {activeQuestion + 1} · {question.marks} marks</p>
              <h2>{question.title}</h2>
              <p className="preview-whitespace">{question.statement}</p>
              {question.input_format && <div className="problem-detail"><h3>Input format</h3><p className="preview-whitespace">{question.input_format}</p></div>}
              {question.output_format && <div className="problem-detail"><h3>Output format</h3><p className="preview-whitespace">{question.output_format}</p></div>}
              {question.constraints && <div className="problem-detail"><h3>Constraints</h3><p className="preview-whitespace">{question.constraints}</p></div>}
              {question.test_cases.map((testCase, index) => (
                <div className="candidate-sample" key={testCase.id}>
                  <h3>Sample {index + 1}</h3>
                  <pre><span>Input</span>{testCase.input_text}</pre>
                  <pre><span>Expected output</span>{testCase.expected_output}</pre>
                </div>
              ))}
            </article>
          )}
        </section>

        <div className="coding-editor-stack">
          <section className={`coding-pane editor-pane ${mobileTab === "code" ? "mobile-active" : ""}`}>
            <div className="coding-pane-heading">
              <div><h2>Code</h2><span>{languageLabels[attempt.language] || attempt.language}</span></div>
              <span>{saveStates[question?.id] === "saving" ? "Saving…" : saveStates[question?.id] === "failed" ? "Couldn’t save — retry" : saveStates[question?.id] === "saved" ? "Saved" : ""}</span>
            </div>
            <label className="sr-only" htmlFor="candidate-code">{languageLabels[attempt.language] || attempt.language} code for {question?.title || "current question"}</label>
            <Suspense fallback={<div role="status">Loading code editor…</div>}>
              <CodeEditorSurface
                value={question ? answers[question.id] || "" : ""}
                onChange={(value) => question && setAnswers((current) => ({ ...current, [question.id]: value }))}
                language={attempt.language || "python"}
                theme={theme}
                ariaLabel={`${languageLabels[attempt.language] || attempt.language} code for ${question?.title || "current question"}`}
                className="candidate-code-editor"
              />
            </Suspense>
            <div className="editor-actions">
              <button type="button" className="btn-primary run-code-button" onClick={runCode} disabled={!question || submitting || running}>
                {running ? "Running…" : "Run code"}
              </button>
              <div className="practice-mode">
                <label><input type="radio" name="run-mode" checked={runMode === "samples"} onChange={() => setRunMode("samples")} /> Run sample cases</label>
                <label><input type="radio" name="run-mode" checked={runMode === "custom"} onChange={() => setRunMode("custom")} /> Custom input</label>
              </div>
            </div>
            {runMode === "custom" && (
              <label className="custom-input-field">
                <span>Custom stdin</span>
                <textarea
                  className="text-input code-textarea"
                  rows={4}
                  value={customInput}
                  onChange={(event) => setCustomInput(event.target.value)}
                  placeholder="Enter stdin exactly as your program expects it, one line at a time."
                  spellCheck="false"
                  autoCapitalize="off"
                  autoCorrect="off"
                />
              </label>
            )}
          </section>
          <section className={`coding-pane results-pane ${mobileTab === "results" ? "mobile-active" : ""}`} aria-live="polite">
            <div className="coding-pane-heading"><h2>Results</h2><span>Practice runs do not submit your assessment</span></div>
            {!runResults ? (
              <p className="muted-copy">Run your code to see output. Hidden tests are never included in practice runs.</p>
            ) : runResults.mode === "custom" ? (
              <article className="custom-result">
                <p className={`result-status status-${runResults.status}`}>{resultLabel(runResults.status)}</p>
                <pre><span>Actual output</span>{runResults.actual_output}</pre>
                {runResults.error && <pre><span>Execution error</span>{runResults.error}</pre>}
              </article>
            ) : (
              <div className="run-results-list">
                {runResults.results.map((result, index) => (
                  <article className="run-result" key={result.case_id}>
                    <h3>Sample {index + 1} · <span className={`result-status status-${result.status}`}>{resultLabel(result.status)}</span></h3>
                    <div className="builder-grid-two">
                      <pre><span>Input</span>{result.input}</pre>
                      <pre><span>Expected output</span>{result.expected_output}</pre>
                      <pre><span>Actual output</span>{result.actual_output}</pre>
                      {result.error && <pre><span>Execution error</span>{result.error}</pre>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      {error && <p className="coding-error" role="alert">{error}</p>}
      <div className="candidate-assessment-actions">
        <p>Question {activeQuestion + 1} of {questions.length}</p>
        <div>
          <button
            type="button"
            className="btn-ghost"
            disabled={activeQuestion === 0}
            onClick={async () => {
              if (question && !await saveAnswer(question.id, answers[question.id] || "")) return;
              setActiveQuestion((current) => Math.max(0, current - 1));
              setMobileTab("problem");
            }}
          >
            Previous
          </button>
          <button type="button" className="btn-ghost" disabled={activeQuestion >= questions.length - 1} onClick={saveAndNext}>Save &amp; next</button>
          <button type="button" className="submit-assessment-button" onClick={() => setConfirmSubmit(true)}>Submit assessment</button>
        </div>
      </div>
      {confirmSubmit && (
        <div className="confirmation-backdrop">
          <section className="confirmation-dialog" role="dialog" aria-modal="true" aria-labelledby="submit-confirm-title">
            <h2 id="submit-confirm-title">Submit this assessment?</h2>
            <p>This action is final. You have {unanswered} unanswered {unanswered === 1 ? "question" : "questions"}.</p>
            <p>Your saved answers will be graded against hidden tests.</p>
            {error && <p className="coding-error" role="alert">{error}</p>}
            <div className="confirmation-actions">
              <button type="button" className="btn-ghost" disabled={submitting} onClick={() => setConfirmSubmit(false)}>Keep working</button>
              <button type="button" className="submit-assessment-button" disabled={submitting} onClick={submit}>
                {submitting ? "Submitting…" : "Confirm submission"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export function CompanySubmissionsPage() {
  const { backendUrl, headers } = useWorkspaceApi();
  const [submissions, setSubmissions] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/workspaces/submissions`, { headers })
      .then((response) => setSubmissions(response.data))
      .catch((requestError) => setError(errorText(requestError)))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  return (
    <WorkspaceFrame title="Submissions">
      <div className="builder-toolbar">
        <div><p className="eyebrow">Company workspace</p><h2>Candidate submissions</h2></div>
        <Link className="btn-ghost" to="/company">Back to assessments</Link>
      </div>
      {error && <p className="coding-error" role="alert">{error}</p>}
      {loading ? <p role="status">Loading submissions…</p> : submissions.length === 0 ? (
        <div className="coding-empty"><h3>No submissions yet</h3><p>Completed assessment submissions will appear here.</p></div>
      ) : (
        <div className="submission-list">
          {submissions.map((submission) => (
            <article className="submission-list-row" key={submission.id}>
              <div>
                <h3>{submission.assessment_title}</h3>
                <p>{submission.candidate_name} · {submission.candidate_email}</p>
                <span>{submission.submitted_at ? new Date(submission.submitted_at * 1000).toLocaleString() : "Submission time unavailable"}</span>
              </div>
              <strong>{submission.score ?? 0}%</strong>
              <Link className="btn-ghost" to={`/company/submissions/${submission.id}`}>Review submission</Link>
            </article>
          ))}
        </div>
      )}
    </WorkspaceFrame>
  );
}

export function CompanySubmissionDetailPage() {
  const { assignmentId } = useParams();
  const { backendUrl, headers } = useWorkspaceApi();
  const [submission, setSubmission] = useState(null);
  const [proctorEvents, setProctorEvents] = useState({ warning_count: 0, events: [] });
  const [error, setError] = useState("");

  useEffect(() => {
    axios.get(`${backendUrl}/api/workspaces/submissions/${assignmentId}`, { headers })
      .then((response) => setSubmission(response.data))
      .catch((requestError) => setError(errorText(requestError)));
    axios.get(`${backendUrl}/api/workspaces/submissions/${assignmentId}/proctoring-events`, { headers })
      .then((response) => setProctorEvents(response.data))
      .catch(() => setProctorEvents({ warning_count: 0, events: [] }));
  }, [assignmentId, backendUrl, headers]);

  return (
    <WorkspaceFrame title="Submission review">
      <Link className="back-link" to="/company/submissions">Back to submissions</Link>
      {error && <p className="coding-error" role="alert">{error}</p>}
      {!submission ? <p role="status">Loading submission…</p> : (
        <div className="submission-review">
          <header className="review-summary">
            <div><p className="eyebrow">{submission.candidate_name} · {submission.candidate_email}</p><h2>{submission.assessment_title}</h2></div>
            <strong>{submission.total_score}%</strong>
          </header>
          <p className="muted-copy">Submitted {new Date(submission.submitted_at * 1000).toLocaleString()}</p>
          <section className="submission-proctoring">
            <header><h3>Proctoring review</h3><strong>{proctorEvents.warning_count} warnings</strong></header>
            {proctorEvents.events.length === 0 ? (
              <p className="muted-copy">No proctoring policy events were recorded.</p>
            ) : (
              <div className="proctoring-event-list">
                {proctorEvents.events.map((event) => (
                  <article key={event.id}>
                    <div>
                      <strong>{event.event_type.replaceAll("_", " ")}</strong>
                      <span>{event.review_status}</span>
                    </div>
                    <time>{new Date(event.created_at * 1000).toLocaleString()}</time>
                    {event.duration_ms > 0 && <p>{Math.round(event.duration_ms / 1000)} seconds</p>}
                  </article>
                ))}
              </div>
            )}
            <p className="muted-copy">Camera and detection events are reviewable technical signals, not proof of misconduct. Raw camera frames are not stored.</p>
          </section>
          {submission.questions.map((question, index) => (
            <article className="review-question" key={question.question_id}>
              <header><div><p className="eyebrow">Question {index + 1}</p><h3>{question.title}</h3></div><strong>{question.score} / {question.marks} marks</strong></header>
              <p className="muted-copy">{question.passed_hidden} of {question.total_hidden} hidden tests passed. Score: {question.marks} × {question.passed_hidden} / {question.total_hidden}.</p>
              <h4>Submitted code</h4>
              <pre className="review-code">{question.code}</pre>
              {question.tests.map((test, testIndex) => (
                <section className="review-test" key={test.case_id}>
                  <h4>{test.visibility === "hidden" ? "Hidden" : "Sample"} case {testIndex + 1} · {resultLabel(test.status)}</h4>
                  <div className="builder-grid-two">
                    <pre><span>Input</span>{test.input}</pre>
                    <pre><span>Expected output</span>{test.expected_output}</pre>
                    <pre><span>Actual output</span>{test.actual_output}</pre>
                    {test.stderr && <pre><span>Execution error</span>{test.stderr}</pre>}
                  </div>
                </section>
              ))}
            </article>
          ))}
        </div>
      )}
    </WorkspaceFrame>
  );
}
