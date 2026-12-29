import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { motion as Motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Code2,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import DashboardLayout, { PageHeader } from "../components/ui/DashboardLayout";
import DataTable from "../components/ui/DataTable";
import TestCasePanel from "../components/ui/TestCasePanel";
import { AnimatedScoreRing } from "../components/ui/AnalyticsCharts";
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedPage,
  ConfirmationDialog,
  EmptyState,
  SkeletonLoader,
  StatusBadge,
} from "../components/ui/AnimatedPrimitives";
import { useClosedBookVisibility } from "../hooks/useClosedBookVisibility";
import { useProctoringEvents } from "../hooks/useProctoringEvents";
import { useFaceDetection } from "../hooks/useFaceDetection";
import { useClipboardRestriction } from "../hooks/useClipboardRestriction";
import { ProctoringStatus, ProctoringWarningDialog, ClipboardNotice } from "../components/ProctoringStatus";
import { createEpisodeId } from "../utils/proctoringConfig";
import { computeClientScheduleState, formatCountdown, formatLocalDateTime, localInputToUtcIso, utcIsoToLocalInput } from "../utils/scheduleTime";
import { MOTION_SPRING } from "../utils/motion";
import "../styles/CodingAssessment.css";

const CodeEditorSurface = lazy(() => import("../components/CodeEditorSurface"));

const languageLabels = {
  python: "Python 3",
  cpp: "C++17",
  java: "Java 17",
};

const EMPTY_HEADERS = {};

function useWorkspaceApi() {
  const { backendUrl } = useInterview();
  return { backendUrl, headers: EMPTY_HEADERS };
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
    const startUtc = configuration?.start_at ? localInputToUtcIso(configuration.start_at) : "";
    const expiresUtc = configuration?.expires_at ? localInputToUtcIso(configuration.expires_at) : "";
    if (startUtc && expiresUtc && Date.parse(expiresUtc) <= Date.parse(startUtc)) {
      setMessage("Assessment expiry date/time must be after its start date/time.");
      setSaving(false);
      return false;
    }
    try {
      await axios.put(
        `${backendUrl}/api/workspaces/assessments/${assessmentId}/builder`,
        {
          ...assessment,
          duration_minutes: Number(assessment.duration_minutes),
          configuration: {
            ...configuration,
            start_at: startUtc,
            expires_at: expiresUtc,
          },
          questions: questions.map((question, position) => ({
            ...question,
            position,
            marks: Number(question.marks),
          })),
        },
        { headers },
      );
      toast.success("Assessment draft saved.");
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
      toast.success("Assessment validated and published.");
      navigate("/company/dashboard", { replace: true });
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
    return (
      <DashboardLayout workspace="company" breadcrumbs={[{ label: "Assessments", to: "/company/dashboard" }, { label: "Builder" }]}>
        <SkeletonLoader rows={4} />
      </DashboardLayout>
    );
  }
  if (!assessment) {
    return (
      <DashboardLayout workspace="company" breadcrumbs={[{ label: "Assessments", to: "/company/dashboard" }, { label: "Builder" }]}>
        <div className="space-y-4">
          <p className="coding-error" role="alert">{message || "Draft not found."}</p>
          <Link className="btn-ghost" to="/company/dashboard">Back to assessments</Link>
        </div>
      </DashboardLayout>
    );
  }

  const activeQuestion = questions[selectedQuestion];
  return (
    <DashboardLayout
      workspace="company"
      breadcrumbs={[{ label: "Assessments", to: "/company/dashboard" }, { label: assessment.title || "Builder" }]}
    >
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Assessment Builder"
          title={assessment.title || "Untitled assessment"}
          description="Configure rounds, questions, test cases, and proctoring policies before publishing."
          actions={(
            <div className="flex items-center gap-2">
              <button type="button" className="btn-ghost" disabled={saving} onClick={saveDraft}>
                {saving ? "Saving…" : "Save draft"}
              </button>
              <Link className="btn-ghost" to="/company/dashboard">Exit builder</Link>
            </div>
          )}
        />

        <nav className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Assessment setup steps">
          {stepList.map((item, index) => {
            const active = step === item.key;
            return (
              <button
                key={item.key}
                className={`relative flex items-center gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? "border-[var(--primary)] text-[var(--text-heading)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
                }`}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => goToStep(item.key)}
              >
                {active && (
                  <Motion.span
                    layoutId="builder-step-pill"
                    transition={MOTION_SPRING}
                    className="absolute inset-0 rounded-[10px] bg-[var(--accent-soft)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current text-[11px]">
                  {index + 1}
                </span>
                <span className="relative z-10 truncate">{item.label}</span>
              </button>
            );
          })}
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
                  rows={4}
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
                <textarea className="text-input code-textarea" rows={3} maxLength={10000} value={configuration.job_description || ""} onChange={(event) => updateConfiguration("job_description", event.target.value)} />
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
                  <span>Assessment start date/time (local, optional)</span>
                  <input
                    className="text-input"
                    type="datetime-local"
                    value={utcIsoToLocalInput(configuration.start_at)}
                    onChange={(event) => updateConfiguration("start_at", event.target.value ? localInputToUtcIso(event.target.value) : "")}
                  />
                </label>
                <label className="builder-field">
                  <span>Assessment expiry date/time (local, optional)</span>
                  <input
                    className="text-input"
                    type="datetime-local"
                    value={utcIsoToLocalInput(configuration.expires_at)}
                    onChange={(event) => updateConfiguration("expires_at", event.target.value ? localInputToUtcIso(event.target.value) : "")}
                  />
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
                    <label className="builder-field"><span>Custom {type} prompt <small>{(roundConfig.prompt || "").length}/12000</small></span><textarea className="text-input code-textarea" rows={7} maxLength={12000} value={roundConfig.prompt || ""} onChange={(event) => updateRoundAi("prompt", event.target.value)} placeholder={type === "hr" ? "Ask one behavioral question at a time. Focus on teamwork, ownership, communication, and STAR-based examples." : "Ask role-specific conceptual and practical questions one at a time."} /></label>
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
                className="btn-primary w-auto"
                onClick={() => {
                  setQuestions((current) => [...current, blankQuestion(current.length)]);
                  setSelectedQuestion(questions.length);
                }}
              >
                <Plus size={15} /> Add question
              </button>
            </div>
            {questions.length === 0 ? (
              <EmptyState
                icon={Code2}
                title="No coding questions yet"
                description="Add a coding problem with sample and hidden test cases."
              />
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
                        className="btn-ghost btn-sm text-[var(--red-text)]"
                        onClick={() => {
                          setQuestions((current) => current.filter((_, index) => index !== selectedQuestion));
                          setSelectedQuestion(Math.max(0, selectedQuestion - 1));
                        }}
                      >
                        <Trash2 size={13} /> Remove question
                      </button>
                    </div>
                    <div className="builder-form">
                      <label className="builder-field">
                        <span>Question title</span>
                        <input className="text-input" value={activeQuestion.title} onChange={(event) => changeQuestion(selectedQuestion, "title", event.target.value)} required />
                      </label>
                      <label className="builder-field">
                        <span>Problem statement</span>
                        <textarea className="text-input code-textarea" rows={5} value={activeQuestion.statement} onChange={(event) => changeQuestion(selectedQuestion, "statement", event.target.value)} required />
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
                        <textarea className="text-input code-textarea font-mono text-xs" rows={5} spellCheck="false" value={activeQuestion.starter_code} onChange={(event) => changeQuestion(selectedQuestion, "starter_code", event.target.value)} />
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
                          <Plus size={14} /> Add test case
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
                              <textarea className="text-input code-textarea font-mono text-xs" rows={3} value={testCase.input_text} onChange={(event) => changeCase(selectedQuestion, caseIndex, "input_text", event.target.value)} />
                            </label>
                            <label className="builder-field">
                              <span>Expected output (stdout)</span>
                              <textarea className="text-input code-textarea font-mono text-xs" rows={3} value={testCase.expected_output} onChange={(event) => changeCase(selectedQuestion, caseIndex, "expected_output", event.target.value)} />
                            </label>
                          </div>
                        </fieldset>
                      ))}
                      <label className="builder-field">
                        <span>Reference solution (recruiter only)</span>
                        <textarea className="text-input code-textarea font-mono text-xs" rows={7} spellCheck="false" value={activeQuestion.reference_solution} onChange={(event) => changeQuestion(selectedQuestion, "reference_solution", event.target.value)} />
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
              <ol className="list-decimal pl-5 space-y-1 text-sm text-[var(--text-secondary)]">
                {configuration.rounds.filter((round) => round.enabled).sort((a, b) => a.order - b.order).map((round) => (
                  <li key={round.type}>{round.type === "hr" ? "HR / Behavioral Interview" : round.type === "technical" ? "Technical Interview" : "Coding Assessment"} — {round.duration_minutes} min · {round.weight}%</li>
                ))}
              </ol>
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
                  <p className="eyebrow">Candidate preview · {languageLabels[assessment.language] || assessment.language}</p>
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
                  <button className="text-button mt-3" type="button" onClick={() => setShowReference(!showReference)}>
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button type="button" className="btn-ghost" disabled={stepList.findIndex((item) => item.key === step) <= 0 || saving} onClick={() => moveStep(-1)}>
            <ArrowLeft size={14} /> Back
          </button>
          <span className="text-xs text-[var(--text-muted)]" role="status">{saving ? "Saving draft…" : ""}</span>
          {stepList.findIndex((item) => item.key === step) < stepList.length - 1 ? (
            <AnimatedButton type="button" className="w-auto" disabled={saving} onClick={() => moveStep(1)}>
              {saving ? "Saving…" : "Save & continue"} <ArrowRight size={14} />
            </AnimatedButton>
          ) : (
            <AnimatedButton type="button" className="w-auto" loading={publishing} disabled={saving} onClick={publish}>
              {publishing ? "Validating & publishing…" : "Validate & publish"}
            </AnimatedButton>
          )}
        </div>
      </AnimatedPage>
    </DashboardLayout>
  );
}

function formatTime(seconds) {
  const remaining = Math.max(0, seconds);
  const minutes = Math.floor(remaining / 60);
  return `${String(minutes).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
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
  const [confirmReset, setConfirmReset] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [clock, setClock] = useState(Date.now());
  const [acknowledged, setAcknowledged] = useState(false);
  const [starting, setStarting] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumeMessage, setResumeMessage] = useState("");
  const [readiness, setReadiness] = useState(null);
  const [readinessBusy, setReadinessBusy] = useState(false);

  // IDE Preferences & Resizable Panes
  const [editorTheme, setEditorTheme] = useState("dark");
  const [fontSize, setFontSize] = useState(13.5);
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [leftSplitPct, setLeftSplitPct] = useState(40);
  const [editorHeightPct, setEditorHeightPct] = useState(58);
  const workspaceRef = useRef(null);
  const rightStackRef = useRef(null);

  const { logout, user } = useInterview();
  const navigate = useNavigate();
  const [proctorWarningMessage, setProctorWarningMessage] = useState("");
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [tabWarningBanner, setTabWarningBanner] = useState(false);

  const policy = attempt?.configuration?.policy || {};
  const codingProctorActive = Boolean(attempt?.status === "in_progress" && user?.email);
  const faceProctorActive = Boolean(
    codingProctorActive && (policy.camera_required || policy.face_missing_detection !== false || policy.multiple_face_detection !== false),
  );
  const tabProctorActive = Boolean(codingProctorActive && policy.tab_monitoring !== false);
  const clipboardProctorActive = Boolean(codingProctorActive && policy.clipboard_restrictions !== false);
  const warningLimit = Number(attempt?.warning_limit || policy.warning_threshold || 5);

  const handleAssignmentTerminated = useCallback((reason) => {
    setProctorWarningMessage("");
    setTabWarningBanner(false);
    setAttempt((current) => (
      current
        ? {
          ...current,
          status: "cancelled",
          cancellation_reason: reason || `Assessment terminated after reaching ${warningLimit} proctoring warnings.`,
        }
        : current
    ));
  }, [warningLimit]);

  const proctoringEvents = useProctoringEvents({
    active: codingProctorActive,
    assignmentId,
    backendUrl,
    isAuthenticated: Boolean(user?.email),
    initialWarningCount: Number(attempt?.warning_count || 0),
    onTerminated: handleAssignmentTerminated,
  });

  const closedBookVisibility = useClosedBookVisibility({
    active: tabProctorActive,
    assignmentId,
    backendUrl,
    isAuthenticated: Boolean(user?.email),
    initialWarningCount: Number(attempt?.warning_count || 0),
    onWarningCountChange: (count) => {
      proctoringEvents.setWarningCount(count);
      setTabWarningBanner(true);
    },
    onTerminated: handleAssignmentTerminated,
  });

  const combinedWarningCount = Math.max(proctoringEvents.warningCount, closedBookVisibility.warningCount);

  const faceDetection = useFaceDetection({
    active: faceProctorActive,
    persistEvent: proctoringEvents.persistEvent,
    onWarning: (message) => setProctorWarningMessage(message),
    onFaceRestored: () => {
      setProctorWarningMessage((current) =>
        current && /no face detected|face missing/i.test(current) ? "" : current,
      );
    },
  });
  const clipboardRestriction = useClipboardRestriction({
    active: clipboardProctorActive,
    onRestrictedAction: ({ actionType, metadata }) => {
      const screenshotAttempt = actionType === "screenshot_attempt";
      const devToolsAttempt = actionType === "devtools_shortcut";
      const windowBlur = actionType === "window_blur";
      const eventType = screenshotAttempt
        ? "SCREENSHOT_ATTEMPT"
        : devToolsAttempt
          ? "DEVTOOLS_SHORTCUT"
          : windowBlur
            ? "WINDOW_BLUR"
            : "CLIPBOARD_ATTEMPT";
      proctoringEvents.persistEvent({
        eventId: createEpisodeId(windowBlur ? "blur" : devToolsAttempt ? "devtools" : "clipboard"),
        episodeId: createEpisodeId(windowBlur ? "blur_ep" : devToolsAttempt ? "devtools_ep" : "clipboard_ep"),
        eventType,
        durationMs: 0,
        metadata: { action_type: actionType, ...metadata },
        contributesWarning: screenshotAttempt || devToolsAttempt,
        eventStatus: screenshotAttempt || devToolsAttempt ? "confirmed" : "reviewable",
      });
      if (screenshotAttempt) {
        setProctorWarningMessage("A screenshot key was detected. Browser-based monitoring cannot detect every screenshot method.");
      } else if (devToolsAttempt) {
        setProctorWarningMessage("Developer tools / page inspection shortcut detected. This is prohibited during closed-book assessments.");
      }
    },
  });

  const loadAttempt = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const overviewResponse = await axios.get(`${backendUrl}/api/workspaces/assignments/${assignmentId}/overview`, { headers });
      const overview = overviewResponse.data;
      if (overview.server_now) {
        setServerOffsetMs(Number(overview.server_now) * 1000 - Date.now());
      }
      if (overview.status === "in_progress" && overview.interview_session_id) {
        const type = overview.active_round?.type || "hr";
        navigate(`/interview?session=${encodeURIComponent(overview.interview_session_id)}&assignment=${encodeURIComponent(assignmentId)}&coding=0&round=${type}`, { replace: true });
        return;
      }
      if (overview.status === "in_progress" && overview.active_round?.type === "coding") {
        const response = await axios.get(`${backendUrl}/api/workspaces/assignments/${assignmentId}/coding`, { headers });
        const syncNow = Number(response.data.server_now || overview.server_now || Math.floor(Date.now() / 1000));
        const offset = syncNow * 1000 - Date.now();
        setServerOffsetMs(offset);
        setAttempt({
          ...overview,
          ...response.data,
          configuration: overview.configuration,
          rounds: overview.rounds,
          clientDeadline: Date.now() + offset + response.data.remaining_seconds * 1000,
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

  const serverNowMs = clock + serverOffsetMs;
  const scheduleState = computeClientScheduleState(attempt, serverNowMs);
  const remainingSeconds = attempt?.clientDeadline
    ? Math.max(0, Math.ceil((attempt.clientDeadline - serverNowMs) / 1000))
    : attempt?.remaining_seconds || 0;

  const startHorizontalDrag = (event) => {
    event.preventDefault();
    const container = workspaceRef.current;
    if (!container) return;
    const onMove = (moveEvent) => {
      const rect = container.getBoundingClientRect();
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setLeftSplitPct(Math.max(28, Math.min(60, pct)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startVerticalDrag = (event) => {
    event.preventDefault();
    const container = rightStackRef.current;
    if (!container) return;
    const onMove = (moveEvent) => {
      const rect = container.getBoundingClientRect();
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      setEditorHeightPct(Math.max(32, Math.min(76, pct)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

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
        { withCredentials: true },
      );
      setAttempt((current) => ({ ...current, resume_uploaded: true }));
      setResumeMessage(`Processed ${response.data.filename}.`);
      toast.success("Assessment resume uploaded.");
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
    if (running || !question) return;
    setRunning(true);
    if (!await saveAnswer(question.id, answers[question.id] || "")) {
      setRunning(false);
      return;
    }
    setRunResults(null);
    setError("");
    setMobileTab("results");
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
      toast.success("Assessment submitted for grading.");
    } catch (requestError) {
      setError(errorText(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--bg)] p-6 sm:p-10 max-w-5xl mx-auto space-y-4">
        <SkeletonLoader rows={3} />
      </main>
    );
  }

  if (!attempt) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6">
        <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <p className="text-sm text-[var(--red-text)]" role="alert">{error || "Unable to open this assignment."}</p>
          <button type="button" className="btn-ghost" onClick={() => navigate("/candidate/dashboard")}>Back to candidate workspace</button>
        </section>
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
      <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <header className="border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
            <Link to="/candidate/dashboard" className="flex items-center gap-2.5 text-[var(--text-heading)] no-underline">
              <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)]">IV</span>
              <span className="text-sm font-bold">{attempt.company}</span>
            </Link>
            <ThemeToggle compact />
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 sm:px-6 py-8">
          <AnimatedCard className="p-6 sm:p-8 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">Assessment instructions</p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[var(--text-heading)]">{attempt.title}</h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {attempt.configuration.job_role || "Role assessment"} · {attempt.duration_minutes} minutes
              </p>
              {attempt.description && <p className="mt-3 text-sm text-[var(--text)] leading-relaxed">{attempt.description}</p>}
            </div>

            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold text-[var(--text-heading)]">Round sequence</h2>
              <ol className="space-y-2">
                {attempt.rounds.map((round, index) => (
                  <li key={round.type} className="flex items-center gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)]">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <strong className="block text-sm text-[var(--text-heading)]">
                        {round.type === "hr" ? "HR / Behavioral Interview" : round.type === "technical" ? "Technical Interview" : "Coding Assessment"}
                      </strong>
                      <small className="text-xs text-[var(--text-muted)]">{round.duration_minutes} minutes · {round.weight}% evaluation weight</small>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {attempt.status === "in_progress" && (
              <div className="rounded-[10px] border border-[rgba(99,102,241,0.3)] bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-heading)]">
                Current round: <strong>{attempt.active_round?.type === "hr" ? "HR / Behavioral Interview" : "Technical Interview"}</strong>. Your overall assessment timer continues.
              </div>
            )}

            {(attempt.schedule_start_at || attempt.schedule_expires_at) && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-[var(--text-heading)]">Assessment Schedule</strong>
                  <StatusBadge
                    status={scheduleState.status}
                    label={
                      scheduleState.status === "upcoming"
                        ? `Starts in ${formatCountdown(scheduleState.startsInSec)}`
                        : scheduleState.status === "expired"
                          ? "Expired"
                          : "Window open"
                    }
                  />
                </div>
                <p className="text-[var(--text-secondary)]">
                  {attempt.schedule_start_at ? `Opens: ${formatLocalDateTime(attempt.schedule_start_at)}` : "Open immediately"}
                  {attempt.schedule_expires_at ? ` · Closes: ${formatLocalDateTime(attempt.schedule_expires_at)}` : ""}
                </p>
              </div>
            )}

            <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-2 text-xs text-[var(--text-secondary)]">
              <h2 className="text-sm font-semibold text-[var(--text-heading)]">Before you begin</h2>
              {attempt.instructions && <p className="whitespace-pre-wrap leading-relaxed">{attempt.instructions}</p>}
              <ul className="list-disc pl-5 space-y-1">
                <li>{policy.resume_required ? "A resume is required before starting." : "Resume upload is optional."}</li>
                <li>{policy.camera_required ? "Camera permission is required." : "Camera is not required for this assessment."}</li>
                <li>Tab switching {policy.tab_monitoring ? "is monitored in active rounds." : "is not monitored."}</li>
                <li>Raw camera frames are never stored.</li>
                {attempt.coding_enabled && <li>Supported coding language: {languageLabels[attempt.language] || attempt.language}</li>}
              </ul>
            </section>

            {policy.resume_required && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-2">
                <label className="form-label block">Required resume (PDF, DOCX, or TXT, max 10 MB)</label>
                <input type="file" accept=".pdf,.docx,.txt" disabled={resumeBusy} onChange={(event) => uploadAssessmentResume(event.target.files?.[0])} />
                <p className="text-xs text-[var(--text-secondary)]" role="status">
                  {attempt.resume_uploaded ? "✓ Resume processed for this assessment." : resumeBusy ? "Processing resume…" : resumeMessage}
                </p>
              </div>
            )}

            <div className="space-y-3">
              <button type="button" className="btn-ghost" onClick={checkReadiness} disabled={readinessBusy}>
                {readinessBusy ? "Checking system…" : "Check system readiness"}
              </button>
              {readiness && (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {readiness.map((item) => (
                    <li
                      key={item.label}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${
                        item.ok
                          ? "border-[rgba(21,128,61,0.3)] bg-[var(--green-soft)] text-[var(--green-text)]"
                          : "border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] text-[var(--red-text)]"
                      }`}
                    >
                      {item.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                      <span>{item.label}{item.detail ? ` — ${item.detail}` : ""}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label className="flex items-start gap-2.5 text-sm text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
                className="mt-1 h-4 w-4 accent-[var(--primary)]"
              />
              <span>I have read and understood the assessment instructions and agree to follow the assessment rules.</span>
            </label>

            {error && <p className="coding-error" role="alert">{error}</p>}

            <div className="space-y-2">
              <AnimatedButton
                type="button"
                className="w-full min-h-[44px]"
                loading={starting}
                onClick={startAssessment}
                disabled={
                  !acknowledged
                  || (policy.resume_required && !attempt.resume_uploaded)
                  || (attempt.status === "assigned" && !scheduleState.canStart)
                }
              >
                {starting
                  ? "Starting assessment…"
                  : attempt.status === "assigned" && scheduleState.status === "upcoming"
                    ? `Opens in ${formatCountdown(scheduleState.startsInSec)}`
                    : attempt.status === "assigned" && scheduleState.status === "expired"
                      ? "Assessment expired"
                      : attempt.status === "in_progress"
                        ? "Continue to interview round"
                        : "Start assessment"}
              </AnimatedButton>
              <p className="text-center text-xs text-[var(--text-muted)]">
                {attempt.status === "in_progress" ? "Your assessment timer continues from its original backend deadline." : "Your timer begins only after you select Start assessment."}
              </p>
            </div>
          </AnimatedCard>
        </main>
      </AnimatedPage>
    );
  }

  if (attempt.status === "cancelled") {
    return (
      <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] grid place-items-center p-6">
        <AnimatedCard className="w-full max-w-md p-7 text-center space-y-4 border-[var(--red)]">
          <StatusBadge status="cancelled" label={`Terminated · ${combinedWarningCount}/${warningLimit} warnings`} />
          <h1 className="text-xl font-bold text-[var(--text-heading)]">{attempt.title}</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {attempt.cancellation_reason || "This assessment has been terminated or cancelled and can no longer be resumed."}
          </p>
          <Link className="btn-primary w-auto" to="/candidate/dashboard">Back to assigned tests</Link>
        </AnimatedCard>
      </AnimatedPage>
    );
  }

  const unanswered = questions.filter((item) => !(answers[item.id] || "").trim()).length;
  if (attempt.status === "submitted") {
    return (
      <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <header className="border-b border-[var(--border)] bg-[var(--bg-header)]">
          <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
            <Link to="/candidate/dashboard" className="flex items-center gap-2 text-[var(--text-heading)] no-underline font-bold">
              <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)]">IV</span>
              <span>IntelliView Pro</span>
            </Link>
            <ThemeToggle compact />
          </div>
        </header>
        <main className="mx-auto max-w-lg px-4 py-16">
          <AnimatedCard className="p-8 text-center space-y-5">
            <StatusBadge status="submitted" label="Assessment submitted" />
            <h1 className="text-2xl font-bold text-[var(--text-heading)]">{attempt.title}</h1>
            <p className="text-sm text-[var(--text-secondary)]">{attempt.company}</p>
            <div className="flex justify-center py-2">
              <AnimatedScoreRing score={attempt.submission?.total_score} label="Coding Score" />
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Your submission is final. Detailed hidden test cases are available only to the hiring company.
            </p>
            <Link className="btn-primary w-auto" to="/candidate/dashboard">Back to assigned tests</Link>
          </AnimatedCard>
        </main>
      </AnimatedPage>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] lg:overflow-hidden">
      {/* Top IDE Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-header)] px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/candidate/dashboard" className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)] no-underline" title="Back to dashboard">
            IV
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-[var(--text-heading)] truncate">{attempt.title}</h1>
              <span className="hidden sm:inline text-xs text-[var(--text-muted)]">· {attempt.company}</span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Problem {activeQuestion + 1} of {questions.length} · {languageLabels[attempt.language] || attempt.language}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Autosave state */}
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium" role="status">
            {saveStates[question?.id] === "saving" ? (
              <span className="text-[var(--accent-text)]">Saving…</span>
            ) : saveStates[question?.id] === "failed" ? (
              <button
                type="button"
                className="text-[var(--red-text)] underline font-semibold"
                onClick={() => question && saveAnswer(question.id, answers[question.id] || "")}
              >
                Couldn’t save — retry
              </button>
            ) : saveStates[question?.id] === "saved" ? (
              <span className="text-[var(--green-text)]">Saved</span>
            ) : (
              <span className="text-[var(--text-muted)]">Autosave on</span>
            )}
          </div>

          {/* Timer */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-sm font-semibold tabular-nums ${
              remainingSeconds < 300
                ? "border-[rgba(220,38,38,0.45)] bg-[var(--red-soft)] text-[var(--red-text)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-heading)]"
            }`}
            aria-live="polite"
          >
            <Clock size={13} aria-hidden="true" />
            {formatTime(remainingSeconds)}
          </div>

          {/* Editor Settings Toggle */}
          <div className="relative">
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => setShowSettings((s) => !s)}
              aria-expanded={showSettings}
              aria-label="Editor settings"
            >
              <Settings size={14} />
            </button>
            {showSettings && (
              <div className="absolute right-0 mt-1.5 z-40 w-56 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[var(--shadow-lift)] space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]" htmlFor="ide-theme-select">Editor Theme</label>
                  <select
                    id="ide-theme-select"
                    className="select-input select-sm w-full"
                    value={editorTheme}
                    onChange={(e) => setEditorTheme(e.target.value)}
                  >
                    <option value="dark">One Dark</option>
                    <option value="light">Light</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]" htmlFor="ide-font-select">Font Size</label>
                  <select
                    id="ide-font-select"
                    className="select-input select-sm w-full"
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                  >
                    <option value={12}>12 px</option>
                    <option value={13.5}>13.5 px</option>
                    <option value={15}>15 px</option>
                    <option value={16.5}>16.5 px</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-ghost btn-sm hidden sm:inline-flex"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => { logout(); navigate("/", { replace: true }); }}
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Proctoring Strip */}
      {codingProctorActive && (
        <div className="px-3 sm:px-4 pt-2.5 space-y-2">
          <ProctoringStatus
            compact
            videoRef={faceDetection.videoRef}
            status={faceProctorActive ? faceDetection.status : "inactive"}
            message={faceProctorActive ? faceDetection.message : "Camera monitoring off"}
            remainingMs={faceDetection.remainingMs}
            warningCount={combinedWarningCount}
            warningLimit={warningLimit}
            tabActive={!closedBookVisibility.tabHidden && !tabWarningBanner}
            windowFocused={clipboardRestriction.windowFocused}
            connected={navigator.onLine}
            onRetryCamera={faceProctorActive ? faceDetection.retryCamera : null}
          />
          {(closedBookVisibility.bannerVisible || tabWarningBanner) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(180,83,9,0.35)] bg-[var(--yellow-soft)] px-4 py-2 text-xs text-[var(--text-heading)]" role="alert">
              <p>
                <strong>Tab inactivity warning:</strong> The assessment tab was inactive for over 10 seconds. Warnings: <strong>{combinedWarningCount}/{warningLimit}</strong>.
              </p>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => {
                  closedBookVisibility.dismissBanner();
                  setTabWarningBanner(false);
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          <ProctoringWarningDialog
            warning={proctorWarningMessage}
            warningCount={combinedWarningCount}
            warningLimit={warningLimit}
            onAcknowledge={() => setProctorWarningMessage("")}
          />
          <ClipboardNotice visible={clipboardRestriction.noticeVisible} text={clipboardRestriction.noticeText} />
        </div>
      )}

      {/* Mobile View Switcher */}
      <nav className="flex lg:hidden border-b border-[var(--border)] bg-[var(--surface)] px-3 pt-2 gap-1" aria-label="Coding workspace panels">
        {["problem", "code", "results"].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`flex-1 rounded-t-lg px-3 py-2 text-xs font-semibold capitalize border-b-2 transition-colors ${
              mobileTab === tab
                ? "border-[var(--primary)] text-[var(--text-heading)] bg-[var(--surface-subtle)]"
                : "border-transparent text-[var(--text-muted)]"
            }`}
          >
            {tab === "problem" ? "Problem" : tab === "code" ? "Code" : "Results"}
          </button>
        ))}
      </nav>

      {/* Resizable Desktop / Stacked Mobile IDE Workspace */}
      <div
        ref={workspaceRef}
        className="flex-1 min-h-0 flex flex-col lg:flex-row p-3 gap-2"
        data-closed-book-restricted={codingProctorActive ? "true" : "false"}
      >
        {/* Left Problem Panel */}
        <section
          style={{ flexBasis: `${leftSplitPct}%` }}
          className={`panel min-w-0 lg:shrink-0 lg:max-w-[60%] ${mobileTab === "problem" ? "flex" : "hidden lg:flex"}`}
        >
          <div className="panel-header justify-between">
            <div className="flex items-center gap-1.5 flex-wrap">
              {questions.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  aria-current={activeQuestion === index ? "step" : undefined}
                  onClick={async () => {
                    if (question && !await saveAnswer(question.id, answers[question.id] || "")) return;
                    setActiveQuestion(index);
                    setMobileTab("problem");
                    setRunResults(null);
                  }}
                  className={`h-7 min-w-[28px] px-2 rounded-md border text-xs font-semibold transition-colors ${
                    activeQuestion === index
                      ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--text-heading)]"
                      : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  Q{index + 1}
                </button>
              ))}
            </div>
            {question && <StatusBadge status="accent" label={`${question.marks} marks`} />}
          </div>

          <div className={`flex-1 overflow-y-auto p-5 space-y-5 ${codingProctorActive ? "restricted-assessment-prompt" : ""}`}>
            {attempt.instructions && (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)] whitespace-pre-wrap">
                {attempt.instructions}
              </div>
            )}

            {question && (
              <article className="space-y-4">
                <h2 className="text-xl font-bold text-[var(--text-heading)]">{question.title}</h2>
                <p className="text-sm leading-relaxed text-[var(--text)] whitespace-pre-wrap">{question.statement}</p>

                {question.input_format && (
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Input Format</h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">{question.input_format}</p>
                  </div>
                )}

                {question.output_format && (
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Output Format</h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">{question.output_format}</p>
                  </div>
                )}

                {question.constraints && (
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Constraints</h3>
                    <pre className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 font-mono text-xs whitespace-pre-wrap text-[var(--text-secondary)]">
                      {question.constraints}
                    </pre>
                  </div>
                )}

                {question.test_cases.map((testCase, index) => (
                  <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 space-y-2" key={testCase.id}>
                    <h3 className="text-xs font-semibold text-[var(--text-heading)]">Example {index + 1}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs">
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Input</span>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap">{testCase.input_text || "(empty)"}</pre>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Output</span>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap">{testCase.expected_output}</pre>
                      </div>
                    </div>
                  </div>
                ))}
              </article>
            )}
          </div>
        </section>

        {/* Horizontal Resize Divider (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize problem and editor panels"
          onMouseDown={startHorizontalDrag}
          className="hidden lg:flex w-1.5 cursor-col-resize items-center justify-center rounded-full hover:bg-[var(--primary)] transition-colors"
        />

        {/* Right Stack: Code Editor + Resizable TestCasePanel */}
        <div
          ref={rightStackRef}
          className={`flex-1 min-w-0 flex flex-col gap-2 min-h-0 ${mobileTab === "problem" ? "hidden lg:flex" : "flex"}`}
        >
          <section
            style={{ flexBasis: `${editorHeightPct}%` }}
            className={`panel min-h-[260px] flex flex-col ${mobileTab === "code" ? "flex" : "hidden lg:flex"}`}
          >
            <div className="panel-header justify-between">
              <div className="flex items-center gap-2">
                <Code2 size={15} className="text-[var(--accent-text)]" />
                <span className="panel-title">{languageLabels[attempt.language] || attempt.language}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setConfirmReset(true)}
                  disabled={!question || submitting}
                  title="Reset editor to starter code"
                >
                  <RotateCcw size={13} /> Reset
                </button>
                <AnimatedButton
                  type="button"
                  className="btn-sm w-auto"
                  loading={running}
                  disabled={!question || submitting}
                  onClick={runCode}
                >
                  {!running && <Play size={13} />}
                  {running ? "Running…" : "Run Code"}
                </AnimatedButton>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              <Suspense fallback={<div className="p-4 text-xs text-[var(--text-muted)]" role="status">Loading code editor…</div>}>
                <CodeEditorSurface
                  value={question ? answers[question.id] || "" : ""}
                  onChange={(value) => question && setAnswers((current) => ({ ...current, [question.id]: value }))}
                  language={attempt.language || "python"}
                  theme={editorTheme}
                  fontSize={fontSize}
                  ariaLabel={`${languageLabels[attempt.language] || attempt.language} code for ${question?.title || "current question"}`}
                />
              </Suspense>
            </div>
          </section>

          {/* Vertical Resize Divider (Desktop) */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize code editor and results panel"
            onMouseDown={startVerticalDrag}
            className="hidden lg:flex h-1.5 cursor-row-resize items-center justify-center rounded-full hover:bg-[var(--primary)] transition-colors"
          />

          <div className={`flex-1 min-h-[180px] ${mobileTab === "results" ? "flex flex-col" : "hidden lg:flex lg:flex-col"}`}>
            <TestCasePanel
              sampleCases={question?.test_cases || []}
              runMode={runMode}
              onRunModeChange={setRunMode}
              customInput={customInput}
              onCustomInputChange={setCustomInput}
              runResults={runResults}
              running={running}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-3 mb-2 rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-2 text-xs text-[var(--red-text)] whitespace-pre-wrap" role="alert">
          {error}
        </div>
      )}

      {/* Bottom Action Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-header)] px-4 py-2.5">
        <span className="text-xs text-[var(--text-secondary)]">
          Question {activeQuestion + 1} of {questions.length} · Hidden tests run only when you submit.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={activeQuestion === 0}
            onClick={async () => {
              if (question && !await saveAnswer(question.id, answers[question.id] || "")) return;
              setActiveQuestion((current) => Math.max(0, current - 1));
              setMobileTab("problem");
            }}
          >
            <ArrowLeft size={13} /> Previous
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            disabled={activeQuestion >= questions.length - 1}
            onClick={saveAndNext}
          >
            Save &amp; Next <ArrowRight size={13} />
          </button>
          <AnimatedButton
            type="button"
            className="btn-sm w-auto"
            onClick={() => setConfirmSubmit(true)}
          >
            <Send size={13} /> Submit Assessment
          </AnimatedButton>
        </div>
      </footer>

      {/* Reset Code Confirmation */}
      <ConfirmationDialog
        open={confirmReset}
        title="Reset code to starter template?"
        description="Your current code for this question will be replaced with the original starter template."
        confirmLabel="Reset code"
        cancelLabel="Keep code"
        tone="danger"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          if (question) {
            setAnswers((current) => ({ ...current, [question.id]: question.starter_code || "" }));
            toast.info("Editor reset to starter code.");
          }
          setConfirmReset(false);
        }}
      />

      {/* Submit Assessment Confirmation */}
      <ConfirmationDialog
        open={confirmSubmit}
        title="Submit this assessment?"
        description={`This action is final. You have ${unanswered} unanswered ${unanswered === 1 ? "question" : "questions"}. Your saved answers will be graded against hidden test cases.`}
        confirmLabel={submitting ? "Submitting…" : "Confirm submission"}
        cancelLabel="Keep working"
        tone="danger"
        busy={submitting}
        error={error}
        onCancel={() => !submitting && setConfirmSubmit(false)}
        onConfirm={submit}
      />
    </div>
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

  const columns = [
    {
      key: "candidate_name",
      label: "Candidate",
      sortable: true,
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--text-heading)]">{row.candidate_name}</p>
          <p className="text-xs text-[var(--text-muted)]">{row.candidate_email}</p>
        </div>
      ),
    },
    {
      key: "assessment_title",
      label: "Assessment",
      sortable: true,
      render: (row) => <span className="text-[var(--text)]">{row.assessment_title}</span>,
    },
    {
      key: "submitted_at",
      label: "Submitted",
      sortable: true,
      render: (row) => (
        <span className="text-xs text-[var(--text-secondary)]">
          {row.submitted_at ? new Date(row.submitted_at * 1000).toLocaleString() : "Unavailable"}
        </span>
      ),
    },
    {
      key: "score",
      label: "Score",
      sortable: true,
      render: (row) => <StatusBadge status="submitted" label={`${row.score ?? 0}%`} />,
    },
    {
      key: "actions",
      label: "Review",
      render: (row) => (
        <Link className="btn-ghost btn-sm" to={`/company/submissions/${row.id}`}>
          View report
        </Link>
      ),
    },
  ];

  return (
    <DashboardLayout workspace="company" breadcrumbs={[{ label: "Submissions" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Company Workspace"
          title="Candidate Submissions"
          description="Review completed assessment scores, code submissions, and proctoring signals."
          actions={<Link className="btn-ghost" to="/company/dashboard">Back to assessments</Link>}
        />

        {error && <p className="coding-error" role="alert">{error}</p>}

        {loading ? (
          <SkeletonLoader rows={4} />
        ) : (
          <DataTable
            rows={submissions}
            columns={columns}
            searchFields={["candidate_name", "candidate_email", "assessment_title"]}
            searchPlaceholder="Search by candidate or assessment…"
            emptyState={(
              <EmptyState
                icon={ShieldCheck}
                title="No submissions yet"
                description="Completed candidate assessments will appear here for review."
              />
            )}
          />
        )}
      </AnimatedPage>
    </DashboardLayout>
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
    <DashboardLayout
      workspace="company"
      breadcrumbs={[{ label: "Submissions", to: "/company/submissions" }, { label: submission?.candidate_name || "Review" }]}
    >
      <AnimatedPage className="space-y-6">
        <Link className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-text)] hover:underline no-underline" to="/company/submissions">
          <ArrowLeft size={14} /> Back to submissions
        </Link>

        {error && <p className="coding-error" role="alert">{error}</p>}

        {!submission ? (
          <SkeletonLoader rows={4} />
        ) : (
          <div className="space-y-6">
            <AnimatedCard className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                  {submission.candidate_name} · {submission.candidate_email}
                </p>
                <h1 className="mt-1 text-2xl font-bold text-[var(--text-heading)]">{submission.assessment_title}</h1>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Submitted {new Date(submission.submitted_at * 1000).toLocaleString()}
                </p>
              </div>
              <AnimatedScoreRing
                score={submission.weighted_score ?? submission.total_score}
                size={112}
                label="Final Score"
              />
            </AnimatedCard>

            {submission.assessment_report?.summary && (
              <AnimatedCard className="p-6 space-y-3">
                <h2 className="text-base font-semibold text-[var(--text-heading)]">Final Evaluation Summary</h2>
                <p className="text-sm text-[var(--text)] leading-relaxed">{submission.assessment_report.summary}</p>
                {submission.assessment_report.strengths?.length > 0 && (
                  <p className="text-xs text-[var(--green-text)]"><strong>Strengths:</strong> {submission.assessment_report.strengths.join(", ")}</p>
                )}
                {submission.assessment_report.weaknesses?.length > 0 && (
                  <p className="text-xs text-[var(--yellow-text)]"><strong>Improvement areas:</strong> {submission.assessment_report.weaknesses.join(", ")}</p>
                )}
              </AnimatedCard>
            )}

            {submission.completed_rounds?.length > 0 && (
              <AnimatedCard className="p-6 space-y-3">
                <h2 className="text-base font-semibold text-[var(--text-heading)]">Round Progress</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {submission.completed_rounds.map((round) => (
                    <div key={`${round.type}-${round.session_id}`} className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase text-[var(--text-heading)]">{round.type}</span>
                      <StatusBadge
                        status={round.score != null ? "completed" : "pending"}
                        label={round.score == null ? "Pending" : `${Math.round(round.score)}/100`}
                      />
                    </div>
                  ))}
                </div>
              </AnimatedCard>
            )}

            <AnimatedCard className="p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-heading)]">Proctoring Signals</h2>
                <StatusBadge
                  status={proctorEvents.warning_count > 0 ? "warning" : "completed"}
                  label={`${proctorEvents.warning_count} warnings`}
                />
              </div>
              {proctorEvents.events.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No proctoring policy events were recorded.</p>
              ) : (
                <div className="space-y-2">
                  {proctorEvents.events.map((event) => (
                    <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <strong className="text-[var(--text-heading)]">{event.event_type.replaceAll("_", " ")}</strong>
                        <StatusBadge status={event.review_status} />
                      </div>
                      <span className="text-[var(--text-muted)]">
                        {event.duration_ms > 0 ? `${Math.round(event.duration_ms / 1000)}s · ` : ""}
                        {new Date(event.created_at * 1000).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-[var(--text-muted)]">
                Camera and visibility signals are reviewable indicators, not automated proof of misconduct. Raw camera frames are never stored.
              </p>
            </AnimatedCard>

            {submission.questions.map((question, index) => (
              <AnimatedCard className="p-6 space-y-4" key={question.question_id}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">Question {index + 1}</p>
                    <h3 className="text-lg font-bold text-[var(--text-heading)]">{question.title}</h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      {question.passed_hidden} of {question.total_hidden} hidden tests passed.
                    </p>
                  </div>
                  <StatusBadge status="accent" label={`${question.score} / ${question.marks} marks`} />
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">Submitted Code</h4>
                  <pre className="rounded-[10px] border border-[var(--border)] bg-[var(--code-bg)] p-4 font-mono text-xs text-[var(--code-text)] overflow-x-auto whitespace-pre-wrap">
                    {question.code || "(empty submission)"}
                  </pre>
                </div>

                <div className="space-y-2.5">
                  {question.tests.map((test, testIndex) => (
                    <section className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 space-y-2" key={test.case_id}>
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold text-[var(--text-heading)]">
                          {test.visibility === "hidden" ? "Hidden" : "Sample"} Case {testIndex + 1}
                        </h4>
                        <StatusBadge status={test.status} />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-xs">
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap"><span className="block text-[10px] text-[var(--text-muted)]">Input</span>{test.input}</pre>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap"><span className="block text-[10px] text-[var(--text-muted)]">Expected</span>{test.expected_output}</pre>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap"><span className="block text-[10px] text-[var(--text-muted)]">Actual</span>{test.actual_output}</pre>
                      </div>
                      {test.stderr && (
                        <pre className="rounded-md border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] p-2.5 font-mono text-xs text-[var(--red-text)] overflow-x-auto whitespace-pre-wrap">
                          {test.stderr}
                        </pre>
                      )}
                    </section>
                  ))}
                </div>
              </AnimatedCard>
            ))}
          </div>
        )}
      </AnimatedPage>
    </DashboardLayout>
  );
}
