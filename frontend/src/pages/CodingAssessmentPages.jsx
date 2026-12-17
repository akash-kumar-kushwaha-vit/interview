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
  const [step, setStep] = useState("details");
  const [configuration, setConfiguration] = useState(null);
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
          description: current.description || "",
          instructions: current.instructions || current.description || "",
          duration_minutes: current.duration_minutes || 60,
          language: current.language || "python",
        });
        setConfiguration(current.configuration || {
          job_role: "",
          job_description: "",
          experience_level: "Custom",
          required_skills: [],
          preferred_skills: [],
          start_at: "",
          expires_at: "",
          rounds: [
            { type: "hr", enabled: false, order: 0, duration_minutes: 15, weight: 20 },
            { type: "technical", enabled: false, order: 1, duration_minutes: 25, weight: 35 },
            { type: "coding", enabled: true, order: 2, duration_minutes: 45, weight: 45 },
          ],
          ai: {
            interviewer_name: "AI Interviewer",
            interviewer_role: "Professional interviewer",
            language: "English",
            communication_style: "Professional",
            difficulty: "Adaptive",
            question_count: 5,
            max_followups: 2,
            adaptive_questioning: true,
            resume_personalization: true,
            hr: { prompt: "", questions: [], question_mode: "ai" },
            technical: { prompt: "", questions: [], question_mode: "ai", technologies: [] },
          },
          policy: {
            resume_required: false,
            camera_required: false,
            microphone_required: false,
            fullscreen_preferred: false,
            tab_monitoring: true,
            face_missing_detection: true,
            multiple_face_detection: true,
            clipboard_restrictions: true,
            screenshot_monitoring: true,
            warning_threshold: 5,
          },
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

  const updateConfiguration = (key, value) => {
    setConfiguration((current) => ({ ...current, [key]: value }));
  };
  const updateAiConfiguration = (key, value) => {
    setConfiguration((current) => ({ ...current, ai: { ...current.ai, [key]: value } }));
  };
  const updateRound = (type, changes) => {
    setConfiguration((current) => {
      const hadEnabledAiRound = current.rounds.some((round) => round.enabled && ["hr", "technical"].includes(round.type));
      const rounds = current.rounds.map((round) => round.type === type ? { ...round, ...changes } : round);
      if (changes.enabled !== undefined) {
        const enabled = rounds.filter((round) => round.enabled);
        const equalWeight = enabled.length ? Math.floor(100 / enabled.length) : 0;
        let remainder = 100 - equalWeight * enabled.length;
        return {
          ...current,
          policy: !hadEnabledAiRound && enabled.some((round) => ["hr", "technical"].includes(round.type))
            ? { ...current.policy, resume_required: true }
            : current.policy,
          rounds: rounds.map((round) => {
            if (!round.enabled) return { ...round, weight: 0 };
            const weight = equalWeight + (remainder > 0 ? 1 : 0);
            remainder -= remainder > 0 ? 1 : 0;
            return { ...round, weight };
          }),
        };
      }
      return { ...current, rounds };
    });
  };
  const moveRound = (type, direction) => {
    setConfiguration((current) => {
      const rounds = [...current.rounds];
      const index = rounds.findIndex((round) => round.type === type);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= rounds.length) return current;
      [rounds[index], rounds[target]] = [rounds[target], rounds[index]];
      return { ...current, rounds: rounds.map((round, order) => ({ ...round, order })) };
    });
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
          configuration,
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

  const stepList = [
    { key: "details", label: "Assessment & rounds" },
    ...(configuration?.rounds?.some((round) => round.enabled && ["hr", "technical"].includes(round.type))
      ? [{ key: "ai", label: "AI interviews" }]
      : []),
    ...(configuration?.rounds?.some((round) => round.type === "coding" && round.enabled)
      ? [{ key: "coding", label: "Coding questions" }]
      : []),
    { key: "preview", label: "Preview & publish" },
  ];

  const goToStep = async (nextStep) => {
    if (await saveDraft()) setStep(nextStep);
  };
  const moveStep = (direction) => {
    const index = stepList.findIndex((item) => item.key === step);
    const next = stepList[index + direction];
    if (next) goToStep(next.key);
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
        {stepList.map((item, index) => (
          <button
            key={item.key}
            className={step === item.key ? "builder-step active" : "builder-step"}
            type="button"
            aria-current={step === item.key ? "step" : undefined}
            onClick={() => goToStep(item.key)}
          >
            <span>{index + 1}</span>{item.label}
          </button>
        ))}
      </nav>

      {step === "details" && (
        <section className="builder-panel" aria-labelledby="test-details-title">
          <h2 id="test-details-title">Test details</h2>
          <p className="muted-copy">Configure the assessment context and choose the interview and coding rounds your company needs.</p>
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
                <span>Job role</span>
                <input className="text-input" maxLength={120} value={configuration.job_role || ""} onChange={(event) => updateConfiguration("job_role", event.target.value)} placeholder="e.g. Backend Developer" />
              </label>
              <label className="builder-field">
                <span>Experience level</span>
                <select className="text-input" value={configuration.experience_level || "Custom"} onChange={(event) => updateConfiguration("experience_level", event.target.value)}>
                  {["Intern", "Fresher", "Junior", "Mid-level", "Senior", "Custom"].map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
            </div>
            <label className="builder-field">
              <span>Job description</span>
              <textarea className="text-input code-textarea" rows={4} maxLength={10000} value={configuration.job_description || ""} onChange={(event) => updateConfiguration("job_description", event.target.value)} />
            </label>
            <div className="builder-grid-two">
              <label className="builder-field">
                <span>Required skills (comma separated)</span>
                <input className="text-input" value={(configuration.required_skills || []).join(", ")} onChange={(event) => updateConfiguration("required_skills", event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="JavaScript, Node.js, SQL" />
              </label>
              <label className="builder-field">
                <span>Preferred skills (comma separated)</span>
                <input className="text-input" value={(configuration.preferred_skills || []).join(", ")} onChange={(event) => updateConfiguration("preferred_skills", event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} />
              </label>
            </div>
            <div className="builder-grid-two">
              <label className="builder-field">
                <span>Assessment start date/time (optional)</span>
                <input className="text-input" type="datetime-local" value={configuration.start_at || ""} onChange={(event) => updateConfiguration("start_at", event.target.value)} />
              </label>
              <label className="builder-field">
                <span>Assessment expiry date/time (optional)</span>
                <input className="text-input" type="datetime-local" value={configuration.expires_at || ""} onChange={(event) => updateConfiguration("expires_at", event.target.value)} />
              </label>
            </div>
            <div className="builder-grid-two">
              <label className="builder-field">
                <span>Coding language</span>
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
              <label className="builder-field">
                <span>Total duration</span>
                <input className="text-input" value={`${configuration.rounds.filter((round) => round.enabled).reduce((sum, round) => sum + Number(round.duration_minutes || 0), 0)} minutes`} readOnly />
              </label>
            </div>
            <div className="builder-panel-heading"><h3>Choose assessment rounds</h3><span className="muted-copy">Evaluation weights for active rounds must total 100%.</span></div>
            <div className="assessment-round-options">
              {configuration.rounds.slice().sort((a, b) => a.order - b.order).map((round) => {
                const names = { hr: "HR / Behavioral Interview", technical: "Technical Interview", coding: "Coding Assessment" };
                const index = configuration.rounds.findIndex((item) => item.type === round.type);
                return (
                  <article className={`assessment-round-option ${round.enabled ? "selected" : ""}`} key={round.type}>
                    <label className="assessment-round-toggle">
                      <input type="checkbox" checked={round.enabled} onChange={(event) => updateRound(round.type, { enabled: event.target.checked })} />
                      <span><strong>{names[round.type]}</strong><small>{round.type === "coding" ? "Code editor, test cases, and deterministic grading." : "AI-led, role-aware interview questions and follow-ups."}</small></span>
                    </label>
                    <div className="assessment-round-controls">
                      <label>Duration <input type="number" min="1" max="600" value={round.duration_minutes} onChange={(event) => updateRound(round.type, { duration_minutes: Number(event.target.value) })} /> min</label>
                      <label>Weight <input type="number" min="0" max="100" value={round.weight} disabled={!round.enabled} onChange={(event) => updateRound(round.type, { weight: Number(event.target.value) })} /> %</label>
                      <div className="question-reorder">
                        <button type="button" aria-label={`Move ${names[round.type]} earlier`} disabled={index === 0} onClick={() => moveRound(round.type, -1)}>↑</button>
                        <button type="button" aria-label={`Move ${names[round.type]} later`} disabled={index === configuration.rounds.length - 1} onClick={() => moveRound(round.type, 1)}>↓</button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="builder-panel-heading"><h3>Assessment requirements</h3></div>
            <div className="assessment-policy-options">
              {[
                ["resume_required", "Require resume upload"],
                ["camera_required", "Require camera"],
                ["microphone_required", "Require microphone"],
                ["fullscreen_preferred", "Recommend fullscreen"],
                ["tab_monitoring", "Monitor tab switching"],
                ["face_missing_detection", "Enable face presence detection"],
                ["multiple_face_detection", "Enable multiple-face detection"],
                ["clipboard_restrictions", "Restrict clipboard during closed-book rounds"],
                ["screenshot_monitoring", "Record supported screenshot-key attempts"],
              ].map(([key, label]) => (
                <label key={key}><input type="checkbox" checked={Boolean(configuration.policy[key])} onChange={(event) => setConfiguration((current) => ({ ...current, policy: { ...current.policy, [key]: event.target.checked } }))} />{label}</label>
              ))}
            </div>
          </div>
        </section>
      )}

      {step === "ai" && (
        <section className="builder-panel" aria-labelledby="ai-configuration-title">
          <h2 id="ai-configuration-title">AI interview configuration</h2>
          <p className="muted-copy">Prompts are recruiter-only and are not returned in candidate assessment endpoints. The platform retains safety and assessment rules.</p>
          <div className="builder-form">
            <div className="builder-grid-two">
              <label className="builder-field"><span>Interviewer name</span><input className="text-input" maxLength={80} value={configuration.ai.interviewer_name || ""} onChange={(event) => updateAiConfiguration("interviewer_name", event.target.value)} /></label>
              <label className="builder-field"><span>Interviewer role</span><input className="text-input" maxLength={120} value={configuration.ai.interviewer_role || ""} onChange={(event) => updateAiConfiguration("interviewer_role", event.target.value)} /></label>
              <label className="builder-field"><span>Interview language</span><input className="text-input" maxLength={60} value={configuration.ai.language || "English"} onChange={(event) => updateAiConfiguration("language", event.target.value)} /></label>
              <label className="builder-field"><span>Communication style</span><select className="text-input" value={configuration.ai.communication_style || "Professional"} onChange={(event) => updateAiConfiguration("communication_style", event.target.value)}>{["Friendly", "Professional", "Formal", "Challenging", "Supportive", "Custom"].map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="builder-field"><span>Question difficulty</span><select className="text-input" value={configuration.ai.difficulty || "Adaptive"} onChange={(event) => updateAiConfiguration("difficulty", event.target.value)}>{["Easy", "Medium", "Hard", "Adaptive"].map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="builder-field"><span>Main questions</span><input className="text-input" type="number" min="1" max="30" value={configuration.ai.question_count || 5} onChange={(event) => updateAiConfiguration("question_count", Number(event.target.value))} /></label>
              <label className="builder-field"><span>Maximum follow-ups</span><input className="text-input" type="number" min="0" max="10" value={configuration.ai.max_followups || 0} onChange={(event) => updateAiConfiguration("max_followups", Number(event.target.value))} /></label>
              <label className="assessment-round-toggle"><input type="checkbox" checked={Boolean(configuration.ai.resume_personalization)} onChange={(event) => updateAiConfiguration("resume_personalization", event.target.checked)} /> Personalize using the assessment resume</label>
              <label className="assessment-round-toggle"><input type="checkbox" checked={Boolean(configuration.ai.adaptive_questioning)} onChange={(event) => updateAiConfiguration("adaptive_questioning", event.target.checked)} /> Adapt difficulty to candidate responses</label>
            </div>
            {["hr", "technical"].filter((type) => configuration.rounds.some((round) => round.type === type && round.enabled)).map((type) => {
              const roundConfig = configuration.ai[type];
              const updateRoundAi = (field, value) => updateAiConfiguration(type, { ...roundConfig, [field]: value });
              const label = type === "hr" ? "HR / Behavioral" : "Technical";
              return (
                <section className="interview-prompt-config" key={type}>
                  <h3>{label} interviewer instructions</h3>
                  {type === "technical" && <label className="builder-field"><span>Required technologies and topics</span><input className="text-input" value={(roundConfig.technologies || []).join(", ")} onChange={(event) => updateRoundAi("technologies", event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} placeholder="Node.js, REST APIs, SQL" /></label>}
                  <label className="builder-field"><span>Question source</span><select className="text-input" value={roundConfig.question_mode || "ai"} onChange={(event) => updateRoundAi("question_mode", event.target.value)}><option value="ai">AI-generated</option><option value="company">Company-defined</option><option value="mixed">Mixed</option></select></label>
                  {roundConfig.question_mode !== "ai" && <label className="builder-field"><span>Company questions (one per line)</span><textarea className="text-input code-textarea" rows={5} value={(roundConfig.questions || []).join("\n")} onChange={(event) => updateRoundAi("questions", event.target.value.split("\n").map((item) => item.trim()).filter(Boolean))} placeholder="Enter one mandatory interview question per line." /></label>}
                  <label className="builder-field"><span>Custom {type} prompt <small>{(roundConfig.prompt || "").length}/12000</small></span><textarea className="text-input code-textarea" rows={9} maxLength={12000} value={roundConfig.prompt || ""} onChange={(event) => updateRoundAi("prompt", event.target.value)} placeholder={type === "hr" ? "Ask one behavioral question at a time. Focus on teamwork, ownership, communication, and STAR-based examples. Do not provide hints or answers." : "Ask role-specific conceptual and practical questions one at a time. Progress from fundamentals to relevant scenarios without starting a coding challenge."} /></label>
                  <button type="button" className="text-button" onClick={() => updateRoundAi("prompt", "")}>Reset to platform defaults</button>
                </section>
              );
            })}
          </div>
        </section>
      )}

      {step === "coding" && (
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

      {step === "preview" && (
        <section className="builder-panel" aria-labelledby="preview-title">
          <div className="builder-panel-heading">
            <div>
              <h2 id="preview-title">Preview &amp; publish</h2>
              <p className="muted-copy">Review the candidate view and the enabled round sequence before publishing.</p>
            </div>
          </div>
          <article className="assessment-candidate-preview">
            <p className="eyebrow">{configuration.experience_level} · {configuration.job_role || "Role not specified"}</p>
            <h3>{assessment.title}</h3>
            <p>{configuration.job_description || assessment.description}</p>
            <p><strong>Total duration:</strong> {configuration.rounds.filter((round) => round.enabled).reduce((sum, round) => sum + Number(round.duration_minutes || 0), 0)} minutes</p>
            <p><strong>Required skills:</strong> {(configuration.required_skills || []).join(", ") || "Not specified"}</p>
            <ol>
              {configuration.rounds.filter((round) => round.enabled).sort((a, b) => a.order - b.order).map((round) => (
                <li key={round.type}>{round.type === "hr" ? "HR / Behavioral Interview" : round.type === "technical" ? "Technical Interview" : "Coding Assessment"} — {round.duration_minutes} min · {round.weight}%</li>
              ))}
            </ol>
            <p><strong>Resume required:</strong> {configuration.policy.resume_required ? "Yes" : "No"} · <strong>Camera required:</strong> {configuration.policy.camera_required ? "Yes" : "No"}</p>
            <p className="preview-whitespace">{assessment.instructions}</p>
          </article>
          {configuration.rounds.some((round) => round.type === "coding" && round.enabled) && questions.length > 0 ? (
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
          ) : configuration.rounds.some((round) => round.type === "coding" && round.enabled) ? (
            <div className="coding-empty"><h3>Coding questions are required</h3><p>Add coding questions because the coding round is enabled.</p></div>
          ) : null}
          <div className="publish-checklist">
            <h3>Publishing requirements</h3>
            <ul>
              <li>{configuration.rounds.some((round) => round.enabled) ? "✓" : "○"} At least one round enabled</li>
              <li>{configuration.rounds.filter((round) => round.enabled).reduce((sum, round) => sum + Number(round.weight || 0), 0) === 100 ? "✓" : "○"} Enabled round weights total 100%</li>
              {!configuration.rounds.some((round) => round.type === "coding" && round.enabled) || questions.length > 0
                ? <li>✓ Coding question configuration is valid or not required</li>
                : <li>○ At least one coding question</li>}
              <li>Reference solutions run against sample and hidden cases when coding is enabled</li>
            </ul>
          </div>
        </section>
      )}

      {message && <p className="coding-error" role="alert">{message}</p>}
      <div className="builder-footer">
        <button type="button" className="btn-ghost" disabled={stepList.findIndex((item) => item.key === step) <= 0 || saving} onClick={() => moveStep(-1)}>Back</button>
        <p className="save-status" role="status">{saving ? "Saving draft…" : ""}</p>
        {stepList.findIndex((item) => item.key === step) < stepList.length - 1 ? (
          <button type="button" className="btn-primary" disabled={saving} onClick={() => moveStep(1)}>
            {saving ? "Saving…" : "Save & continue"}
          </button>
        ) : (
          <button type="button" className="btn-primary publish-button" disabled={publishing || saving} onClick={publish}>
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
  const [acknowledged, setAcknowledged] = useState(false);
  const [starting, setStarting] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumeMessage, setResumeMessage] = useState("");
  const [readiness, setReadiness] = useState(null);
  const [readinessBusy, setReadinessBusy] = useState(false);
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
      const overviewResponse = await axios.get(`${backendUrl}/api/workspaces/assignments/${assignmentId}/overview`, { headers });
      const overview = overviewResponse.data;
      if (overview.status === "in_progress" && overview.interview_session_id) {
        const type = overview.active_round?.type || "hr";
        navigate(`/interview?session=${encodeURIComponent(overview.interview_session_id)}&assignment=${encodeURIComponent(assignmentId)}&coding=0&round=${type}`, { replace: true });
        return;
      }
      if (overview.status === "in_progress" && overview.active_round?.type === "coding") {
        const response = await axios.get(`${backendUrl}/api/workspaces/assignments/${assignmentId}/coding`, { headers });
        setAttempt({
          ...overview,
          ...response.data,
          configuration: overview.configuration,
          rounds: overview.rounds,
          clientDeadline: Date.now() + response.data.remaining_seconds * 1000,
        });
        setAnswers(Object.fromEntries(response.data.questions.map((question) => [question.id, question.answer])));
      } else {
        setAttempt(overview);
      }
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setLoading(false);
    }
  }, [assignmentId, backendUrl, headers, navigate]);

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

  const uploadAssessmentResume = async (file) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setResumeMessage("Resume file must be 10 MB or smaller.");
      return;
    }
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) {
      setResumeMessage("Upload a PDF, DOCX, or TXT resume.");
      return;
    }
    setResumeBusy(true);
    setResumeMessage("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await axios.post(
        `${backendUrl}/api/workspaces/assignments/${assignmentId}/resume`,
        form,
        { headers: { Authorization: headers.Authorization } },
      );
      setAttempt((current) => ({ ...current, resume_uploaded: true }));
      setResumeMessage(`Processed ${response.data.filename}.`);
    } catch (requestError) {
      setResumeMessage(errorText(requestError));
    } finally {
      setResumeBusy(false);
    }
  };

  const checkReadiness = async () => {
    setReadinessBusy(true);
    setReadiness(null);
    const checks = [];
    try {
      const health = await axios.get(`${backendUrl}/`, { timeout: 8000 });
      checks.push({ label: "Interview service", ok: health.data?.status === "online" });
    } catch {
      checks.push({ label: "Interview service", ok: false });
    }
    checks.push({ label: "Internet connection", ok: navigator.onLine });

    const policy = attempt.configuration.policy;
    if (policy.camera_required) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        stream.getTracks().forEach((track) => track.stop());
        checks.push({ label: "Camera permission", ok: true });
      } catch {
        checks.push({ label: "Camera permission", ok: false, detail: "Allow camera access before starting." });
      }
    }
    if (policy.microphone_required) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        stream.getTracks().forEach((track) => track.stop());
        checks.push({ label: "Microphone permission", ok: true });
      } catch {
        checks.push({ label: "Microphone permission", ok: false, detail: "Allow microphone access before starting." });
      }
    }
    checks.push({ label: "Browser support", ok: Boolean(navigator.mediaDevices && window.fetch) });
    setReadiness(checks);
    setReadinessBusy(false);
  };

  const startAssessment = async () => {
    if (!attempt || starting || !acknowledged) return;
    if (attempt.configuration.policy.resume_required && !attempt.resume_uploaded) {
      setError("Upload and process the required resume before starting.");
      return;
    }
    if (attempt.configuration.policy.camera_required && !readiness?.find((item) => item.label === "Camera permission")?.ok) {
      setError("Complete the camera readiness check before starting.");
      return;
    }
    if (attempt.configuration.policy.microphone_required && !readiness?.find((item) => item.label === "Microphone permission")?.ok) {
      setError("Complete the microphone readiness check before starting.");
      return;
    }
    setStarting(true);
    setError("");
    try {
      await axios.post(`${backendUrl}/api/workspaces/assignments/${assignmentId}/start`, {}, { headers });
      const firstRound = attempt.active_round || attempt.rounds[attempt.active_round_index || 0];
      if (firstRound?.type === "coding") {
        await loadAttempt();
      } else if (firstRound && ["hr", "technical"].includes(firstRound.type)) {
        const response = await axios.post(`${backendUrl}/api/interview/sessions`, {
          interview_type: firstRound.type,
          job_role: attempt.configuration.job_role || "Software Engineer",
          assignment_id: assignmentId,
        }, { headers });
        const codingEnabled = attempt.rounds.some((round) => round.type === "coding");
        navigate(`/interview?session=${encodeURIComponent(response.data.id)}&assignment=${encodeURIComponent(assignmentId)}&coding=${codingEnabled ? "1" : "0"}&round=${firstRound.type}`, { replace: true });
      } else {
        throw new Error("The assessment has no supported starting round.");
      }
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setStarting(false);
    }
  };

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
      if (response.data.status === "in_progress" && response.data.next_round) {
        navigate(`/candidate/assignments/${encodeURIComponent(assignmentId)}`, { replace: true });
        return;
      }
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

  if (attempt.status === "assigned" || (
    attempt.status === "in_progress"
    && !attempt.interview_session_id
    && ["hr", "technical"].includes(attempt.active_round?.type)
  )) {
    const policy = attempt.configuration.policy;
    return (
      <main className="coding-page assessment-preparation-page">
        <header className="candidate-coding-header">
          <div><Link to="/candidate" className="brand-link"><span className="workspace-brand-mark" aria-hidden="true">IV</span><span>IntelliView Pro</span></Link><p className="eyebrow">{attempt.company}</p></div>
          <ThemeToggle />
        </header>
        <section className="assessment-preparation-card">
          <p className="eyebrow">Assessment instructions</p>
          <h1>{attempt.title}</h1>
          <p className="muted-copy">{attempt.configuration.job_role || "Role assessment"} · {attempt.duration_minutes} minutes</p>
          <p>{attempt.description}</p>
          <h2>Round sequence</h2>
          <ol className="assessment-preparation-rounds">
            {attempt.rounds.map((round, index) => (
              <li key={round.type}><span>{index + 1}</span><div><strong>{round.type === "hr" ? "HR / Behavioral Interview" : round.type === "technical" ? "Technical Interview" : "Coding Assessment"}</strong><small>{round.duration_minutes} minutes · {round.weight}% evaluation weight</small></div></li>
            ))}
          </ol>
          {attempt.status === "in_progress" && <p className="assessment-current-round">Current round: <strong>{attempt.active_round?.type === "hr" ? "HR / Behavioral Interview" : "Technical Interview"}</strong>. Your overall assessment timer continues.</p>}
          <section className="assessment-preparation-rules">
            <h2>Before you begin</h2>
            <p className="preview-whitespace">{attempt.instructions}</p>
            <ul>
              <li>{policy.resume_required ? "A resume is required before starting." : "Resume upload is optional."}</li>
              <li>{policy.camera_required ? "Camera permission is required." : "Camera is "}{!policy.camera_required && "not required for this assessment."}</li>
              <li>Tab switching {policy.tab_monitoring ? "is monitored in active rounds." : "is not monitored."}</li>
              <li>Raw camera frames are not stored. Browser monitoring cannot guarantee prevention or detection of all screenshots.</li>
              {attempt.coding_enabled && <li>Coding language: {attempt.language}</li>}
            </ul>
          </section>
          {policy.resume_required && (
            <div className="assessment-resume-upload">
              <label className="builder-field"><span>Required resume (PDF, DOCX, or TXT, max 10 MB)</span><input type="file" accept=".pdf,.docx,.txt" disabled={resumeBusy} onChange={(event) => uploadAssessmentResume(event.target.files?.[0])} /></label>
              <p role="status">{attempt.resume_uploaded ? "Resume processed for this assessment." : resumeBusy ? "Processing resume…" : resumeMessage}</p>
            </div>
          )}
          <button type="button" className="btn-ghost" onClick={checkReadiness} disabled={readinessBusy}>{readinessBusy ? "Checking system…" : "Check system readiness"}</button>
          {readiness && <ul className="readiness-check-list">{readiness.map((item) => <li key={item.label} className={item.ok ? "ready" : "not-ready"}>{item.ok ? "✓" : "!"} {item.label}{item.detail ? ` — ${item.detail}` : ""}</li>)}</ul>}
          <label className="assessment-acknowledgement"><input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} /> I have read and understood the assessment instructions and agree to follow the assessment rules.</label>
          {error && <p className="coding-error" role="alert">{error}</p>}
          <button type="button" className="btn-primary assessment-start-button" onClick={startAssessment} disabled={!acknowledged || starting || (policy.resume_required && !attempt.resume_uploaded)}>
            {starting ? "Starting assessment…" : attempt.status === "in_progress" ? "Continue to interview round" : "Start assessment"}
          </button>
          <p className="muted-copy">{attempt.status === "in_progress" ? "Your assessment timer continues from its original backend deadline." : "Your timer begins only after you select Start assessment."}</p>
        </section>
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
            <strong>{submission.weighted_score ?? submission.total_score ?? "Pending"}{submission.weighted_score != null || submission.total_score != null ? "%" : ""}</strong>
          </header>
          <p className="muted-copy">Submitted {new Date(submission.submitted_at * 1000).toLocaleString()}</p>
          {submission.assessment_report?.summary && (
            <section className="assessment-report-summary">
              <h3>Final assessment report</h3>
              <p>{submission.assessment_report.summary}</p>
              {submission.assessment_report.strengths?.length > 0 && <p><strong>Strengths:</strong> {submission.assessment_report.strengths.join(", ")}</p>}
              {submission.assessment_report.weaknesses?.length > 0 && <p><strong>Improvement areas:</strong> {submission.assessment_report.weaknesses.join(", ")}</p>}
              {submission.weighted_score == null && <p className="muted-copy">Weighted score is pending because one or more enabled rounds have no scoreable evaluation.</p>}
            </section>
          )}
          {submission.completed_rounds?.length > 0 && (
            <section className="assessment-round-results">
              <h3>Round progress</h3>
              <ul>{submission.completed_rounds.map((round) => <li key={`${round.type}-${round.session_id}`}>{round.type.toUpperCase()} · {round.score == null ? "Evaluation pending" : `${Math.round(round.score)} / 100`}</li>)}</ul>
            </section>
          )}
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
