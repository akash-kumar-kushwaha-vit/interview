import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { AnimatePresence, motion as Motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Code2,
  FileText,
  History,
  LayoutDashboard,
  Mic,
  Play,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../store/interviewStore";
import ResumePreview from "../components/ResumePreview";
import ThemeToggle from "../components/ThemeToggle";
import { CandidateLayout } from "../components/layouts/PortalLayouts";
import { AnimatedButton, AnimatedCard, AnimatedPage, StatusBadge } from "../components/ui/AnimatedPrimitives";
import { MOTION_EASE, MOTION_SPRING } from "../utils/motion";

const PRESET_ROLES = [
  "Frontend Developer",
  "Backend Engineer",
  "Full Stack Developer",
  "DevOps Engineer",
  "Data Scientist",
  "HR Manager",
];

const WIZARD_STEPS = [
  { id: 0, title: "Role & Round" },
  { id: 1, title: "Resume Context" },
  { id: 2, title: "Mode & Checks" },
  { id: 3, title: "Review & Start" },
];

export default function LandingPage({ embedded = false }) {
  const navigate = useNavigate();
  const {
    interviewType,
    setInterviewType,
    jobRole,
    setJobRole,
    backendUrl,
    lmStudioUrl,
    setLmStudioUrl,
    reset,
    user,
    logout,
    isClosedBook,
    setIsClosedBook,
    setActiveSessionId,
  } = useInterview();

  const [step, setStep] = useState(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [resumeError, setResumeError] = useState("");
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [extractedText, setExtractedText] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [deviceCheck, setDeviceCheck] = useState({ mic: null, camera: null, testing: false });

  const loadHistory = useCallback(async () => {
    if (!user?.email) return;
    setLoadingHistory(true);
    setHistoryError("");
    try {
      const [reportsRes, sessionsRes] = await Promise.all([
        axios.get(`${backendUrl}/api/interview/reports`, { withCredentials: true }),
        axios.get(`${backendUrl}/api/interview/sessions`, { withCredentials: true }),
      ]);
      setHistoryList(Array.isArray(reportsRes.data) ? reportsRes.data : []);
      setActiveSessions(Array.isArray(sessionsRes.data) ? sessionsRes.data : []);
    } catch (err) {
      setHistoryError(
        err.response?.data?.detail
        || "Could not load your saved interviews. Retry when your connection is back.",
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [backendUrl, user?.email]);

  useEffect(() => {
    if (user?.email) {
      loadHistory();
    } else {
      setHistoryList([]);
      setActiveSessions([]);
    }
  }, [user?.email, loadHistory]);

  const uploadSelectedFile = async (selectedFile) => {
    if (!selectedFile) return;
    setResumeError("");
    setExtractedText("");
    setFile(selectedFile);
    setIsUploading(true);

    if (!user?.email) {
      setResumeError("Sign in to securely save resume context to your account.");
      setFile(null);
      setIsUploading(false);
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const res = await axios.post(`${backendUrl}/upload-resume`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        withCredentials: true,
      });

      if (res.data.status === "success") {
        setExtractedText(res.data.extracted_text);
        setShowPreview(true);
        toast.success("Resume analyzed and saved for this interview.");
      }
    } catch (err) {
      setResumeError(
        err.response?.data?.detail
        || "Could not analyze your resume. Check the file and connection, then retry.",
      );
      setFile(null);
    } finally {
      setIsUploading(false);
    }
  };

  const runDeviceCheck = async () => {
    setDeviceCheck((prev) => ({ ...prev, testing: true }));
    let micOk = false;
    let camOk = false;
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStream.getTracks().forEach((t) => t.stop());
      micOk = true;
    } catch {
      micOk = false;
    }
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
      camStream.getTracks().forEach((t) => t.stop());
      camOk = true;
    } catch {
      camOk = false;
    }
    setDeviceCheck({ mic: micOk, camera: camOk, testing: false });
  };

  const handleStart = async () => {
    setStartError("");
    if (!jobRole.trim()) {
      setStartError("Please enter or select a target job role before starting.");
      setStep(0);
      return;
    }

    if (isClosedBook && deviceCheck.camera !== true) {
      setDeviceCheck((prev) => ({ ...prev, testing: true }));
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera unavailable");
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        const hasLiveTrack = camStream.getVideoTracks().some((t) => t.readyState === "live");
        camStream.getTracks().forEach((t) => t.stop());
        if (!hasLiveTrack) throw new Error("No active camera track");
        setDeviceCheck((prev) => ({ ...prev, camera: true, testing: false }));
      } catch {
        setDeviceCheck((prev) => ({ ...prev, camera: false, testing: false }));
        setStartError("Closed-book interviews require camera access. Please allow camera permission and click Check devices.");
        setStep(2);
        return;
      }
    }

    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        const ctx = new AudioContext();
        if (ctx.state === "suspended") ctx.resume();
      }
    } catch {
      // Ignore audio context unlock failure
    }

    reset();
    setStarting(true);

    if (user?.email) {
      try {
        const params = new URLSearchParams(window.location.search);
        const assignmentId = params.get("assignment") || undefined;
        const res = await axios.post(
          `${backendUrl}/api/interview/sessions`,
          {
            interview_type: interviewType,
            job_role: jobRole.trim(),
            is_closed_book: Boolean(isClosedBook),
            assignment_id: assignmentId,
          },
          { withCredentials: true },
        );
        const createdId = res.data.id;
        setActiveSessionId(createdId);
        params.set("session", createdId);
        navigate(`/interview?${params.toString()}`);
      } catch (err) {
        setStartError(err.response?.data?.detail || "Unable to start interview session.");
        setStarting(false);
      }
      return;
    }

    setActiveSessionId(null);
    navigate(`/interview${window.location.search}`);
  };

  const goNextStep = () => {
    if (step === 0 && !jobRole.trim()) {
      setStartError("Enter or select a target job role to continue.");
      return;
    }
    setStartError("");
    setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
  };

  const body = (
    <>
      <main className={embedded ? "space-y-6" : "mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6 py-8"}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Setup Wizard */}
          <section className="lg:col-span-7 space-y-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
                AI Interview Setup
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-heading)]">
                Configure your interview session
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Choose your track, personalize with your resume, and verify readiness before starting.
              </p>
            </div>

            {/* Step Indicator */}
            <nav aria-label="Interview setup steps" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {WIZARD_STEPS.map((item) => {
                const active = step === item.id;
                const done = step > item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id > 0 && !jobRole.trim()) {
                        setStartError("Enter or select a target job role first.");
                        return;
                      }
                      setStartError("");
                      setStep(item.id);
                    }}
                    aria-current={active ? "step" : undefined}
                    className={`relative flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                      active
                        ? "border-[var(--primary)] text-[var(--text-heading)]"
                        : done
                          ? "border-[var(--border)] bg-[var(--surface)] text-[var(--green-text)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                    }`}
                  >
                    {active && (
                      <Motion.span
                        layoutId="wizard-step-bg"
                        transition={MOTION_SPRING}
                        className="absolute inset-0 rounded-[10px] bg-[var(--accent-soft)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current text-[11px]">
                      {done ? "✓" : item.id + 1}
                    </span>
                    <span className="relative z-10 truncate">{item.title}</span>
                  </button>
                );
              })}
            </nav>

            {/* Wizard Body */}
            <AnimatedCard className="p-6">
              <AnimatePresence mode="wait">
                {step === 0 && (
                  <Motion.div
                    key="step-0"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: MOTION_EASE }}
                    className="space-y-6"
                  >
                    <div className="space-y-2.5">
                      <span className="form-label block">Interview Track</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setInterviewType("hr")}
                          className={`flex items-start gap-3 rounded-[12px] border p-4 text-left transition-all ${
                            interviewType === "hr"
                              ? "border-[var(--primary)] bg-[var(--accent-soft)]"
                              : "border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--accent-text)]">
                            <UserCheck size={17} />
                          </div>
                          <div>
                            <strong className="block text-sm text-[var(--text-heading)]">HR / Behavioral</strong>
                            <span className="text-xs text-[var(--text-secondary)]">Communication, ownership &amp; STAR scenarios</span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setInterviewType("technical")}
                          className={`flex items-start gap-3 rounded-[12px] border p-4 text-left transition-all ${
                            interviewType === "technical"
                              ? "border-[var(--primary)] bg-[var(--accent-soft)]"
                              : "border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--border-strong)]"
                          }`}
                        >
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--accent-text)]">
                            <Code2 size={17} />
                          </div>
                          <div>
                            <strong className="block text-sm text-[var(--text-heading)]">Technical &amp; Coding</strong>
                            <span className="text-xs text-[var(--text-secondary)]">Conceptual Q&amp;A + progressive coding challenges</span>
                          </div>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <label className="form-label" htmlFor="target-job-role">Target Job Role</label>
                      <div className="flex flex-wrap gap-2">
                        {PRESET_ROLES.map((role) => (
                          <button
                            key={role}
                            type="button"
                            onClick={() => {
                              setJobRole(role);
                              setStartError("");
                            }}
                            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                              jobRole === role
                                ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-heading)]"
                            }`}
                          >
                            {role}
                          </button>
                        ))}
                      </div>
                      <input
                        id="target-job-role"
                        className="text-input mt-2"
                        type="text"
                        value={jobRole}
                        onChange={(e) => {
                          setJobRole(e.target.value);
                          setStartError("");
                        }}
                        placeholder="Or type a custom target role (e.g. Staff Platform Engineer)..."
                      />
                    </div>
                  </Motion.div>
                )}

                {step === 1 && (
                  <Motion.div
                    key="step-1"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: MOTION_EASE }}
                    className="space-y-4"
                  >
                    <div>
                      <h2 className="text-base font-semibold text-[var(--text-heading)]">Personalize with Resume (Optional)</h2>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Upload a PDF, DOCX, or TXT resume to tailor follow-up questions to your background.
                      </p>
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                        const dropped = e.dataTransfer.files?.[0];
                        if (dropped) uploadSelectedFile(dropped);
                      }}
                      className={`rounded-[12px] border-2 border-dashed p-8 text-center transition-colors ${
                        isDragging
                          ? "border-[var(--primary)] bg-[var(--accent-soft)]"
                          : file
                            ? "border-[var(--green)] bg-[var(--green-soft)]"
                            : "border-[var(--border-strong)] bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <input
                        type="file"
                        id="resume-input"
                        hidden
                        accept=".pdf,.docx,.txt"
                        onChange={(e) => uploadSelectedFile(e.target.files?.[0])}
                        disabled={isUploading || !user?.email}
                      />
                      <label htmlFor="resume-input" className="cursor-pointer flex flex-col items-center gap-2">
                        <UploadCloud size={26} className="text-[var(--accent-text)]" aria-hidden="true" />
                        {isUploading ? (
                          <span className="text-sm font-medium text-[var(--text-heading)]">
                            Processing resume text…
                          </span>
                        ) : file ? (
                          <span className="text-sm font-semibold text-[var(--green-text)]">
                            {file.name} · Context indexed
                          </span>
                        ) : !user?.email ? (
                          <span className="text-sm text-[var(--text-secondary)]">
                            Sign in to securely attach a resume to your account
                          </span>
                        ) : (
                          <>
                            <span className="text-sm font-medium text-[var(--text-heading)]">
                              Drop your resume here, or click to browse
                            </span>
                            <span className="text-xs text-[var(--text-muted)]">PDF, DOCX, or TXT up to 10 MB</span>
                          </>
                        )}
                      </label>
                    </div>

                    {extractedText && (
                      <div className="flex items-center justify-between rounded-lg border border-[rgba(21,128,61,0.3)] bg-[var(--green-soft)] px-3.5 py-2.5 text-xs text-[var(--green-text)]">
                        <span>Resume extracted and linked to your profile.</span>
                        <button type="button" className="font-semibold underline" onClick={() => setShowPreview(true)}>
                          View text
                        </button>
                      </div>
                    )}
                    {resumeError && (
                      <p className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-3 py-2 text-xs text-[var(--red-text)]" role="alert">
                        {resumeError}
                      </p>
                    )}
                  </Motion.div>
                )}

                {step === 2 && (
                  <Motion.div
                    key="step-2"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: MOTION_EASE }}
                    className="space-y-5"
                  >
                    <label className="flex items-start gap-3 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isClosedBook}
                        onChange={(e) => setIsClosedBook(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-[var(--primary)]"
                      />
                      <div>
                        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-heading)]">
                          <ShieldCheck size={15} className="text-[var(--accent-text)]" /> Closed-book round mode
                        </span>
                        <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                          Monitors tab switches (&gt;10s), camera absence (&gt;60s), multiple faces, and clipboard/DevTools shortcuts toward the 5-warning termination limit. Camera frames stay local in your browser.
                        </p>
                      </div>
                    </label>

                    <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--text-heading)]">Microphone &amp; Camera Check</h3>
                          <p className="text-xs text-[var(--text-muted)]">Verify browser permissions before joining the room.</p>
                        </div>
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={runDeviceCheck}
                          disabled={deviceCheck.testing}
                        >
                          {deviceCheck.testing ? "Checking…" : "Check devices"}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                          <Mic size={14} className="text-[var(--text-muted)]" />
                          <span className="flex-1">Microphone</span>
                          {deviceCheck.mic === null ? (
                            <span className="text-[var(--text-muted)]">Not checked</span>
                          ) : deviceCheck.mic ? (
                            <CheckCircle2 size={14} className="text-[var(--green-text)]" />
                          ) : (
                            <XCircle size={14} className="text-[var(--red-text)]" />
                          )}
                        </div>
                        <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                          <Camera size={14} className="text-[var(--text-muted)]" />
                          <span className="flex-1">Camera</span>
                          {deviceCheck.camera === null ? (
                            <span className="text-[var(--text-muted)]">Not checked</span>
                          ) : deviceCheck.camera ? (
                            <CheckCircle2 size={14} className="text-[var(--green-text)]" />
                          ) : (
                            <XCircle size={14} className="text-[var(--red-text)]" />
                          )}
                        </div>
                      </div>
                    </div>

                    {interviewType === "technical" && (
                      <div className="form-group">
                        <label className="form-label" htmlFor="lm-studio-url">
                          Local AI Analysis URL <span className="optional">(Optional LM Studio endpoint)</span>
                        </label>
                        <input
                          id="lm-studio-url"
                          className="text-input"
                          type="text"
                          value={lmStudioUrl}
                          onChange={(e) => setLmStudioUrl(e.target.value)}
                          placeholder="http://localhost:1234"
                        />
                      </div>
                    )}
                  </Motion.div>
                )}

                {step === 3 && (
                  <Motion.div
                    key="step-3"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: MOTION_EASE }}
                    className="space-y-4"
                  >
                    <h2 className="text-base font-semibold text-[var(--text-heading)]">Ready to begin</h2>
                    <dl className="divide-y divide-[var(--border-subtle)] rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-sm">
                      <div className="flex items-center justify-between py-3">
                        <dt className="text-[var(--text-secondary)]">Track</dt>
                        <dd className="font-semibold text-[var(--text-heading)]">
                          {interviewType === "technical" ? "Technical & Coding Round" : "HR / Behavioral Round"}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between py-3">
                        <dt className="text-[var(--text-secondary)]">Target role</dt>
                        <dd className="font-semibold text-[var(--text-heading)]">{jobRole || "Not specified"}</dd>
                      </div>
                      <div className="flex items-center justify-between py-3">
                        <dt className="text-[var(--text-secondary)]">Resume personalization</dt>
                        <dd className="font-medium text-[var(--text-heading)]">{file ? file.name : "Standard role context"}</dd>
                      </div>
                      <div className="flex items-center justify-between py-3">
                        <dt className="text-[var(--text-secondary)]">Closed-book mode</dt>
                        <dd><StatusBadge status={isClosedBook ? "warning" : "neutral"} label={isClosedBook ? "Enabled" : "Standard"} /></dd>
                      </div>
                    </dl>

                    {!user?.email && (
                      <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                        Tip: Sign in before starting if you want autosaved session recovery and saved Report History.
                      </p>
                    )}
                  </Motion.div>
                )}
              </AnimatePresence>

              {startError && (
                <p className="mt-4 rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-3 py-2 text-xs text-[var(--red-text)]" role="alert">
                  {startError}
                </p>
              )}

              {/* Wizard Footer Actions */}
              <div className="mt-6 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={step === 0 || starting}
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                >
                  <ArrowLeft size={14} /> Back
                </button>

                {step < WIZARD_STEPS.length - 1 ? (
                  <AnimatedButton onClick={goNextStep} className="w-auto">
                    Continue <ArrowRight size={14} />
                  </AnimatedButton>
                ) : (
                  <AnimatedButton onClick={handleStart} loading={starting} disabled={isUploading} className="w-auto">
                    <Play size={14} /> {starting ? "Starting session…" : "Start Interview"}
                  </AnimatedButton>
                )}
              </div>
            </AnimatedCard>
          </section>

          {/* Right Column: Active Sessions & Completed Report History */}
          <aside className="lg:col-span-5 space-y-5">
            {user && activeSessions.length > 0 && (
              <AnimatedCard className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--text-heading)]">Resume active interview</h2>
                  <StatusBadge status="in_progress" label={`${activeSessions.length} active`} />
                </div>
                <div className="space-y-2.5">
                  {activeSessions.slice(0, 3).map((sess) => (
                    <div
                      key={sess.id}
                      className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-heading)] truncate">
                          {sess.job_role} · {sess.interview_type.toUpperCase()}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Saved {new Date((sess.draft_updated_at || sess.updated_at) * 1000).toLocaleString()}
                        </p>
                      </div>
                      <Link
                        className="btn-primary btn-sm shrink-0"
                        to={`/interview?session=${encodeURIComponent(sess.id)}`}
                      >
                        Resume
                      </Link>
                    </div>
                  ))}
                </div>
              </AnimatedCard>
            )}

            <AnimatedCard className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-heading)]">Completed final reports</h2>
                {user?.role === "candidate" && (
                  <Link className="text-xs font-semibold text-[var(--accent-text)] hover:underline no-underline" to="/candidate/reports">
                    View all →
                  </Link>
                )}
              </div>

              {!user ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Sign in to view your completed evaluation reports and resume interrupted interviews.
                </p>
              ) : loadingHistory ? (
                <p className="text-xs text-[var(--text-muted)]" role="status">Loading saved sessions…</p>
              ) : historyError ? (
                <div className="space-y-2" role="alert">
                  <p className="text-xs text-[var(--red-text)]">{historyError}</p>
                  <button type="button" className="btn-ghost btn-sm" onClick={loadHistory}>Retry</button>
                </div>
              ) : historyList.length === 0 ? (
                <div className="flex items-center gap-3 rounded-[10px] border border-dashed border-[var(--border)] p-4 text-xs text-[var(--text-muted)]">
                  <FileText size={16} className="shrink-0" />
                  <span>No completed final reports yet. Unfinished sessions never appear here.</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {historyList.slice(0, 4).map((rep) => (
                    <Link
                      key={rep.id}
                      to={`/report?session=${encodeURIComponent(rep.id)}&view=1`}
                      className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 hover:border-[var(--primary)] no-underline transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-heading)] truncate">
                          {rep.job_role || "Interview"} · {rep.session_type.toUpperCase()}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Completed {new Date((rep.completed_at || rep.created_at) * 1000).toLocaleDateString()}
                        </p>
                      </div>
                      <StatusBadge
                        status="completed"
                        label={rep.overall_score != null ? `${rep.overall_score}/100` : "Completed"}
                      />
                    </Link>
                  ))}
                </div>
              )}
            </AnimatedCard>
          </aside>
        </div>
      </main>

      <ResumePreview
        text={showPreview ? extractedText : ""}
        onConfirm={() => setShowPreview(false)}
        onCancel={() => {
          setShowPreview(false);
          setFile(null);
          setExtractedText("");
        }}
      />
    </>
  );

  if (embedded) {
    return (
      <CandidateLayout breadcrumbs={[{ label: "AI Mock Interview" }]}>
        {body}
      </CandidateLayout>
    );
  }

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/candidate/dashboard" className="flex items-center gap-2.5 text-[var(--text-heading)] no-underline">
            <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
              IV
            </span>
            <span className="text-[15px] font-bold tracking-tight">IntelliView Pro</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <ThemeToggle compact />
            {user?.role === "candidate" && (
              <>
                <Link className="btn-ghost btn-sm" to="/candidate/dashboard">
                  <LayoutDashboard size={14} /> <span className="hidden sm:inline">Dashboard</span>
                </Link>
                <Link className="btn-ghost btn-sm" to="/candidate/reports">
                  <History size={14} /> <span className="hidden sm:inline">Reports</span>
                </Link>
              </>
            )}
            {user ? (
              <button type="button" className="btn-ghost btn-sm" onClick={() => logout()}>
                Sign Out
              </button>
            ) : (
              <Link className="btn-primary btn-sm" to="/candidate/login">Sign In</Link>
            )}
          </div>
        </div>
      </header>
      {body}
    </AnimatedPage>
  );
}
