import { useState, useRef, useEffect, useCallback } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
} from "lucide-react";
import { useInterview } from "../store/interviewStore";
import { useClosedBookVisibility } from "../hooks/useClosedBookVisibility";
import ChatMessage from "../components/ChatMessage";
import CodeEditor from "../components/CodeEditor";
import QuestionTracker from "../components/QuestionTracker";
import ThemeToggle from "../components/ThemeToggle";
import { ConfirmationDialog, StatusBadge } from "../components/ui/AnimatedPrimitives";
import { useProctoringEvents } from "../hooks/useProctoringEvents";
import { useFaceDetection } from "../hooks/useFaceDetection";
import { useClipboardRestriction } from "../hooks/useClipboardRestriction";
import { ProctoringStatus, ProctoringWarningDialog, ClipboardNotice } from "../components/ProctoringStatus";
import { createEpisodeId } from "../utils/proctoringConfig";
import { buildApiHeaders } from "../utils/apiClient";

const FALLBACK_Q1 = "Given an array of integers, return indices of the two numbers such that they add up to a specific target.";

const interviewRequestError = (status) => {
  if (status === 401) return "Your sign-in may have expired. Please sign in again and retry.";
  if (status === 503) return "The AI interview service is temporarily unavailable. Please retry shortly.";
  if (status) return "The interview service couldn’t complete that request. Please retry.";
  return "Couldn’t connect to the interview service. Check your connection and retry.";
};

export default function InterviewPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const urlSessionId = searchParams.get("session");
  const urlAssignmentId = searchParams.get("assignment");

  const {
    interviewType,
    setInterviewType,
    currentQuestionId,
    backendUrl,
    lmStudioUrl,
    history,
    setHistory,
    addMessage,
    technicalCritiques,
    setTechnicalCritiques,
    addCritique,
    jobRole,
    setJobRole,
    questions,
    setQuestions,
    currentQuestionIdx,
    setCurrentQuestionIdx,
    questionResults,
    setQuestionResults,
    addQuestionResult,
    phase,
    setPhase,
    user,
    technicalPhase,
    setTechnicalPhase,
    submittedCode,
    setSubmittedCode,
    followUps,
    setFollowUps,
    currentScore,
    setCurrentScore,
    technicalIntroStage,
    setTechnicalIntroStage,
    isClosedBook,
    setIsClosedBook,
    activeSessionId,
    setActiveSessionId,
  } = useInterview();

  const [sessionId, setSessionId] = useState(urlSessionId || activeSessionId || null);
  const [sessionStatus, setSessionStatus] = useState("in_progress");
  const [terminationReason, setTerminationReason] = useState("");
  const [warningLimit, setWarningLimit] = useState(5);
  const [sessionLoading, setSessionLoading] = useState(Boolean(urlSessionId && user?.email));
  const [sessionError, setSessionError] = useState("");
  const [closedBookActiveServer, setClosedBookActiveServer] = useState(false);
  const [initialWarningCount, setInitialWarningCount] = useState(0);
  const [isCompleting, setIsCompleting] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [openingError, setOpeningError] = useState("");

  const [userInput, setUserInput] = useState("");
  const [codeDrafts, setCodeDrafts] = useState({});
  const [codeLanguage, setCodeLanguage] = useState("python");
  const [saveStatus, setSaveStatus] = useState("idle"); // 'idle' | 'saving' | 'saved' | 'failed'
  const [saveErrorMsg, setSaveErrorMsg] = useState("");

  const [isSending, setIsSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [initialized, setInitialized] = useState(false);

  // --- TIMER STATES ---
  const [timeLeft, setTimeLeft] = useState(1800);
  const timerRef = useRef(null);
  const timeLeftRef = useRef(1800);
  timeLeftRef.current = timeLeft;

  const messagesEndRef = useRef(null);
  const effectRan = useRef(false);
  const isHydratingRef = useRef(false);
  const saveSeqRef = useRef(0);
  const lastSavedDraftRef = useRef("");
  const currentAudioRef = useRef(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const [lastAnalysis, setLastAnalysis] = useState(null);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const isTechnical = interviewType === "technical";
  const questionKey = isTechnical ? `q_${currentQuestionIdx}` : "scratch";
  const currentCodeDraft = codeDrafts[questionKey] ?? "";
  const hasSavedCodeDraft = Object.prototype.hasOwnProperty.call(codeDrafts, questionKey);

  const authHeaders = useCallback(() => ({}), []);

  const isClosedBookRoundActive = Boolean(
    sessionId
    && user?.email
    && isClosedBook
    && closedBookActiveServer
    && sessionStatus === "in_progress"
    && initialized
    && !sessionLoading
    && !sessionError
    && phase !== "done"
    && technicalPhase !== "done"
    && !isCompleting,
  );

  const handleTerminated = useCallback((reason) => {
    setSessionStatus("cancelled");
    setClosedBookActiveServer(false);
    setTerminationReason(
      reason || "This assessment was automatically terminated after reaching the maximum warning limit.",
    );
    setProctorWarningMessage("");
  }, []);

  const {
    warningCount,
    bannerVisible,
    tabHidden,
    failedWarning,
    retrying: retryingWarning,
    retryFailedWarning,
    dismissBanner,
  } = useClosedBookVisibility({
    active: isClosedBookRoundActive,
    sessionId,
    backendUrl,
    isAuthenticated: Boolean(user?.email),
    initialWarningCount,
    onTerminated: handleTerminated,
  });

  const [proctorWarningMessage, setProctorWarningMessage] = useState("");
  const proctoringEvents = useProctoringEvents({
    active: isClosedBookRoundActive,
    sessionId,
    backendUrl,
    isAuthenticated: Boolean(user?.email),
    initialWarningCount,
    onTerminated: handleTerminated,
  });
  const faceDetection = useFaceDetection({
    active: isClosedBookRoundActive,
    persistEvent: proctoringEvents.persistEvent,
    onWarning: (message) => setProctorWarningMessage(message),
    onFaceRestored: () => {
      setProctorWarningMessage((current) =>
        current && /no face detected|face missing/i.test(current) ? "" : current,
      );
    },
  });
  const clipboardRestriction = useClipboardRestriction({
    active: isClosedBookRoundActive,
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
  const combinedWarningCount = Math.max(warningCount, proctoringEvents.warningCount);

  const speakText = useCallback(async (text) => {
    if (!text) return;

    if (currentAudioRef.current) {
      try {
        currentAudioRef.current.pause();
      } catch {
        // Ignore browsers that block pausing an old TTS clip.
      }
    }

    const cleanText = text
      .replace(/[#*`_-]/g, " ")
      .replace(/\[METADATA:.*?\]/g, "")
      .trim();

    if (!cleanText) return;

    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        const tempCtx = new AudioContext();
        if (tempCtx.state === "suspended") {
          await tempCtx.resume();
        }
      }

      const res = await axios.post(`${backendUrl}/api/voice/tts`, { text: cleanText });
      if (res.data && res.data.audio) {
        const audio = new Audio("data:audio/mp3;base64," + res.data.audio);
        currentAudioRef.current = audio;
        await new Promise((resolve) => {
          audio.onended = resolve;
          audio.onerror = resolve;
          audio.play().catch(() => resolve());
        });
      }
    } catch {
      // Non-fatal TTS failure
    }
  }, [backendUrl]);

  const persistSessionState = useCallback(async (overrides = {}) => {
    if (!sessionId || !user?.email || sessionStatus !== "in_progress") return true;
    const payload = {
      phase: overrides.phase ?? phase,
      technical_phase: overrides.technical_phase ?? technicalPhase,
      technical_intro_stage: overrides.technical_intro_stage ?? technicalIntroStage,
      current_question_idx: overrides.current_question_idx ?? currentQuestionIdx,
      questions: overrides.questions ?? questions,
      history: overrides.history ?? history,
      critiques: overrides.critiques ?? technicalCritiques,
      results: overrides.results ?? questionResults,
      follow_ups: overrides.follow_ups ?? followUps,
      current_score: overrides.current_score ?? currentScore,
      submitted_code: overrides.submitted_code ?? submittedCode,
      answer_draft: overrides.answer_draft ?? userInput,
      code_drafts: overrides.code_drafts ?? codeDrafts,
      code_language: overrides.code_language ?? codeLanguage,
      remaining_seconds: overrides.remaining_seconds ?? timeLeftRef.current,
    };

    try {
      const res = await axios.put(
        `${backendUrl}/api/interview/sessions/${sessionId}/state`,
        payload,
        { headers: authHeaders() },
      );
      if (typeof res.data?.closed_book_active === "boolean") {
        setClosedBookActiveServer(res.data.closed_book_active);
      }
      lastSavedDraftRef.current = JSON.stringify({
        answer_draft: payload.answer_draft,
        code_draft: (payload.code_drafts || {})[questionKey] ?? "",
        code_language: payload.code_language,
        question_key: questionKey,
      });
      setSaveStatus("saved");
      setSaveErrorMsg("");
      return true;
    } catch (err) {
      const status = err.response?.status;
      setSaveStatus("failed");
      if (status === 401) {
        setSaveErrorMsg("Your sign-in expired. Your unsaved work is preserved in this window.");
      } else if (status === 409) {
        setSessionStatus("completed");
        setClosedBookActiveServer(false);
        setSaveErrorMsg("This interview session has already been completed.");
      } else {
        setSaveErrorMsg("Couldn’t save your progress. Retry when connected.");
      }
      return false;
    }
  }, [
    sessionId,
    user?.email,
    sessionStatus,
    phase,
    technicalPhase,
    technicalIntroStage,
    currentQuestionIdx,
    questions,
    history,
    technicalCritiques,
    questionResults,
    followUps,
    currentScore,
    submittedCode,
    userInput,
    codeDrafts,
    codeLanguage,
    questionKey,
    backendUrl,
    authHeaders,
  ]);

  const saveDraftNow = useCallback(async (draftOverride = null) => {
    if (!sessionId || !user?.email || sessionStatus !== "in_progress") return true;
    const answerVal = draftOverride?.answer_draft ?? userInput;
    const codeVal = draftOverride?.code_draft ?? currentCodeDraft;
    const langVal = draftOverride?.code_language ?? codeLanguage;
    const qKeyVal = draftOverride?.question_key ?? questionKey;

    const seq = ++saveSeqRef.current;
    setSaveStatus("saving");
    setSaveErrorMsg("");

    try {
      await axios.put(
        `${backendUrl}/api/interview/sessions/${sessionId}/draft`,
        {
          answer_draft: answerVal,
          code_draft: codeVal,
          code_language: langVal,
          question_key: qKeyVal,
          remaining_seconds: timeLeftRef.current,
        },
        { headers: authHeaders() },
      );
      if (seq === saveSeqRef.current) {
        lastSavedDraftRef.current = JSON.stringify({
          answer_draft: answerVal,
          code_draft: codeVal,
          code_language: langVal,
          question_key: qKeyVal,
        });
        setSaveStatus("saved");
        setSaveErrorMsg("");
      }
      return true;
    } catch (err) {
      if (seq === saveSeqRef.current) {
        const status = err.response?.status;
        setSaveStatus("failed");
        if (status === 401) {
          setSaveErrorMsg("Sign-in expired. Your unsaved answer and code draft remain in this window.");
        } else if (status === 409) {
          setSessionStatus("completed");
          setClosedBookActiveServer(false);
          setSaveErrorMsg("This interview session is already completed.");
        } else {
          setSaveErrorMsg("Could not reach the server. Your unsaved work is preserved here.");
        }
      }
      return false;
    }
  }, [sessionId, user?.email, sessionStatus, userInput, currentCodeDraft, codeLanguage, questionKey, backendUrl, authHeaders]);

  // Debounced autosave for answer draft & code draft
  useEffect(() => {
    if (!initialized || isHydratingRef.current || !sessionId || !user?.email || sessionStatus !== "in_progress") {
      return undefined;
    }
    const serialized = JSON.stringify({
      answer_draft: userInput,
      code_draft: currentCodeDraft,
      code_language: codeLanguage,
      question_key: questionKey,
    });
    if (serialized === lastSavedDraftRef.current) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      saveDraftNow();
    }, 650);
    return () => window.clearTimeout(timer);
  }, [initialized, sessionId, user?.email, sessionStatus, userInput, currentCodeDraft, codeLanguage, questionKey, saveDraftNow]);

  // Automatically retry failed autosave when back online
  useEffect(() => {
    const onOnline = () => {
      if (saveStatus === "failed" && sessionStatus === "in_progress") {
        saveDraftNow();
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [saveStatus, sessionStatus, saveDraftNow]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history, streamingText]);

  // ================= TIMER LOGIC =================
  useEffect(() => {
    if (!initialized || sessionStatus !== "in_progress" || sessionError) return undefined;

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          setIsCompleting(true);
          const target = sessionId
            ? `/report?session=${encodeURIComponent(sessionId)}${urlAssignmentId ? `&assignment=${encodeURIComponent(urlAssignmentId)}` : ""}`
            : `/report${location.search}`;
          navigate(target);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [initialized, sessionStatus, sessionError, sessionId, urlAssignmentId, navigate, location.search]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  // ================= OPENING QUESTION =================
  const startOpeningTurn = useCallback(async ({
    activeId,
    typeValue,
    roleValue,
    closedBookValue,
  }) => {
    const displayRole = roleValue || "Software Engineer";
    const techRound = typeValue === "technical";
    setIsSending(true);
    setOpeningError("");

    try {
      const response = await fetch(
        `${backendUrl}/api/interview/start-or-followup`,
        {
          method: "POST",
          credentials: "include",
          headers: buildApiHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            user_input: "",
            history: [],
            interview_type: typeValue,
            job_role: displayRole,
            session_id: activeId,
            current_question_id: currentQuestionId,
            technical_phase: techRound ? "intro" : "coding",
            technical_intro_stage: 0,
            remaining_seconds: timeLeftRef.current,
          }),
        },
      );

      if (!response.ok) throw Object.assign(new Error(interviewRequestError(response.status)), { status: response.status });
      if (!response.body) throw new Error(interviewRequestError());
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullContent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        fullContent += chunk;
        setStreamingText(fullContent);
      }
      if (!fullContent.trim()) throw new Error(interviewRequestError());

      const initialHistory = [{ role: "assistant", content: fullContent }];
      setHistory(initialHistory);
      setStreamingText("");
      speakText(fullContent);

      let initialQuestions = [];
      let nextTechPhase = techRound ? "intro" : "coding";
      let nextIntroStage = techRound ? 1 : 0;

      if (techRound) {
        setTechnicalPhase("intro");
        setTechnicalIntroStage(1);
        initialQuestions = ["Pending...", "Pending...", "Pending..."];
        setQuestions(initialQuestions);
        setCurrentQuestionIdx(0);

        try {
          const qRes = await axios.post(`${backendUrl}/api/technical/generate-questions`, {
            job_role: displayRole,
            count: 1,
            difficulty: "easy",
          });
          const q1 = qRes.data.questions?.[0];
          if (!q1) throw new Error("Question generation returned no questions.");
          initialQuestions = [q1, "Pending...", "Pending..."];
          setQuestions(initialQuestions);
        } catch {
          initialQuestions = [FALLBACK_Q1, "Pending...", "Pending..."];
          setQuestions(initialQuestions);
          addMessage("assistant", "AI question generation is unavailable, so this round is using a built-in practice prompt.");
        }
      }

      if (activeId && user?.email) {
        await axios.put(
          `${backendUrl}/api/interview/sessions/${activeId}/state`,
          {
            phase: "intro",
            technical_phase: nextTechPhase,
            technical_intro_stage: nextIntroStage,
            current_question_idx: 0,
            questions: initialQuestions,
            history: initialHistory,
            closed_book_active: Boolean(closedBookValue),
            remaining_seconds: 1800,
          },
          { headers: authHeaders() },
        );
        setSaveStatus("saved");
      }
    } catch (error) {
      setStreamingText("");
      const message = error.status ? error.message : interviewRequestError();
      setOpeningError(message);
    } finally {
      setIsSending(false);
    }
  }, [
    backendUrl,
    currentQuestionId,
    user?.email,
    authHeaders,
    setHistory,
    speakText,
    setTechnicalPhase,
    setTechnicalIntroStage,
    setQuestions,
    setCurrentQuestionIdx,
    addMessage,
  ]);

  // ================= INITIALIZATION / RECOVERY =================
  useEffect(() => {
    if (effectRan.current || initialized) return;
    effectRan.current = true;

    const bootstrapSession = async () => {
      if (urlSessionId && !user?.email) {
        setSessionLoading(false);
        setSessionError("Please sign in to resume your saved interview session.");
        return;
      }

      if (user?.email) {
        let targetSessionId = urlSessionId || activeSessionId;
        if (!targetSessionId) {
          try {
            const created = await axios.post(
              `${backendUrl}/api/interview/sessions`,
              {
                interview_type: interviewType,
                job_role: jobRole || "Software Engineer",
                is_closed_book: Boolean(isClosedBook),
                assignment_id: urlAssignmentId || undefined,
              },
              { headers: authHeaders() },
            );
            targetSessionId = created.data.id;
            setSessionId(targetSessionId);
            setActiveSessionId(targetSessionId);
            setClosedBookActiveServer(Boolean(created.data.closed_book_active));
            const nextParams = new URLSearchParams(location.search);
            nextParams.set("session", targetSessionId);
            navigate(`/interview?${nextParams.toString()}`, { replace: true });
          } catch (err) {
            setSessionLoading(false);
            setSessionError(err.response?.data?.detail || "Unable to initialize an interview session.");
            return;
          }
        }

        if (targetSessionId) {
          setSessionLoading(true);
          try {
            const res = await axios.get(
              `${backendUrl}/api/interview/sessions/${targetSessionId}`,
              { headers: authHeaders() },
            );
            const data = res.data;
            isHydratingRef.current = true;

            setSessionId(data.id);
            setActiveSessionId(data.id);
            setSessionStatus(data.status);
            setInterviewType(data.interview_type);
            setJobRole(data.job_role);
            setPhase(data.phase || "intro");
            setTechnicalPhase(data.technical_phase || "intro");
            setTechnicalIntroStage(Number(data.technical_intro_stage || 0));
            setCurrentQuestionIdx(Number(data.current_question_idx || 0));
            setQuestions(Array.isArray(data.questions) ? data.questions : []);
            setHistory(Array.isArray(data.history) ? data.history : []);
            setTechnicalCritiques(Array.isArray(data.critiques) ? data.critiques : []);
            setQuestionResults(Array.isArray(data.results) ? data.results : []);
            setFollowUps(Array.isArray(data.follow_ups) ? data.follow_ups : []);
            setCurrentScore(Number(data.current_score || 0));
            setSubmittedCode(data.submitted_code || "");
            setIsClosedBook(Boolean(data.is_closed_book));
            setClosedBookActiveServer(Boolean(data.closed_book_active));
            setInitialWarningCount(Number(data.tab_warning_count || 0));
            setWarningLimit(Number(data.warning_limit || 5));
            setTerminationReason(data.cancellation_reason || "");
            setTimeLeft(Number.isFinite(data.remaining_seconds) ? data.remaining_seconds : 1800);

            const qKey = data.interview_type === "technical" ? `q_${data.current_question_idx || 0}` : "scratch";
            const restoredDrafts = data.code_drafts && Object.keys(data.code_drafts).length
              ? data.code_drafts
              : (data.code_draft ? { [qKey]: data.code_draft } : {});
            const restoredAnswer = data.answer_draft || "";
            const restoredLang = data.code_language || "python";

            setUserInput(restoredAnswer);
            setCodeDrafts(restoredDrafts);
            setCodeLanguage(restoredLang);

            lastSavedDraftRef.current = JSON.stringify({
              answer_draft: restoredAnswer,
              code_draft: restoredDrafts[qKey] ?? "",
              code_language: restoredLang,
              question_key: qKey,
            });
            setSaveStatus("saved");
            setSessionLoading(false);
            setInitialized(true);
            isHydratingRef.current = false;

            if (data.status === "in_progress" && (!data.history || data.history.length === 0)) {
              await startOpeningTurn({
                activeId: data.id,
                typeValue: data.interview_type,
                roleValue: data.job_role,
                closedBookValue: Boolean(data.is_closed_book),
              });
            }
            return;
          } catch (err) {
            isHydratingRef.current = false;
            setSessionLoading(false);
            setSessionError(err.response?.data?.detail || "Unable to load this interview session.");
            return;
          }
        }
      }

      // Unauthenticated local practice fallback
      setSessionLoading(false);
      setInitialized(true);
      await startOpeningTurn({
        activeId: null,
        typeValue: interviewType,
        roleValue: jobRole,
        closedBookValue: false,
      });
    };

    bootstrapSession();
  }, [
    initialized,
    urlSessionId,
    activeSessionId,
    user?.email,
    backendUrl,
    interviewType,
    jobRole,
    isClosedBook,
    urlAssignmentId,
    location.search,
    navigate,
    authHeaders,
    setActiveSessionId,
    setInterviewType,
    setJobRole,
    setPhase,
    setTechnicalPhase,
    setTechnicalIntroStage,
    setCurrentQuestionIdx,
    setQuestions,
    setHistory,
    setTechnicalCritiques,
    setQuestionResults,
    setFollowUps,
    setCurrentScore,
    setSubmittedCode,
    setIsClosedBook,
    startOpeningTurn,
  ]);

  const handleEndInterview = () => setConfirmEnd(true);

  const confirmFinishInterview = async () => {
    if (isCompleting) return;
    setIsCompleting(true);
    if (sessionId && user?.email && sessionStatus === "in_progress") {
      const saved = await persistSessionState({
        phase: "done",
        technical_phase: "done",
        closed_book_active: false,
      });
      if (!saved) {
        setIsCompleting(false);
        return;
      }
    }
    if (urlAssignmentId && sessionId && user?.email) {
      try {
        const response = await axios.post(
          `${backendUrl}/api/workspaces/assignments/${urlAssignmentId}/rounds/complete`,
          { session_id: sessionId },
          { headers: authHeaders() },
        );
        if (response.data.next_round) {
          navigate(`/candidate/assignments/${encodeURIComponent(urlAssignmentId)}`, { replace: true });
          return;
        }
      } catch (error) {
        setSaveErrorMsg(error.response?.data?.detail || "Could not save this assessment round. Your interview remains recoverable.");
        setSaveStatus("failed");
        setIsCompleting(false);
        return;
      }
    }
    setConfirmEnd(false);
    const target = sessionId
      ? `/report?session=${encodeURIComponent(sessionId)}${urlAssignmentId ? `&assignment=${encodeURIComponent(urlAssignmentId)}` : ""}`
      : `/report${location.search}`;
    navigate(target);
  };

  // ================= TEXT LOGIC =================
  const sendMessage = async () => {
    const text = userInput.trim();
    if (!text || isSending || sessionStatus !== "in_progress") return;

    const updatedHistory = [...history, { role: "user", content: text }];
    addMessage("user", text);
    setUserInput("");
    setIsSending(true);
    setStreamingText("");

    try {
      const res = await fetch(`${backendUrl}/api/interview/start-or-followup`, {
        method: "POST",
        credentials: "include",
        headers: buildApiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          user_input: text,
          session_id: sessionId,
          history,
          interview_type: interviewType,
          job_role: jobRole,
          technical_phase: technicalPhase,
          technical_intro_stage: isTechnical && technicalPhase === "intro" ? technicalIntroStage : undefined,
          current_question_idx: currentQuestionIdx,
          current_question_text: questions[currentQuestionIdx] || "",
          submitted_code: submittedCode,
          current_score: currentScore,
          follow_ups: followUps,
          remaining_seconds: timeLeftRef.current,
        }),
      });

      if (!res.ok) throw Object.assign(new Error(interviewRequestError(res.status)), { status: res.status });
      if (!res.body) throw new Error(interviewRequestError());
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        full += chunk;
        setStreamingText(full);
      }
      if (!full.trim()) throw new Error(interviewRequestError());

      let assistantMessage = full;
      let meta = null;

      const metadataMatch = full.match(/\[METADATA:\s*(\{[\s\S]*?\})\]/);
      if (metadataMatch) {
        try {
          meta = JSON.parse(metadataMatch[1]);
          assistantMessage = full.replace(/\[METADATA:\s*\{[\s\S]*?\}\]/, "").trim();
        } catch {
          // Ignore malformed metadata
        }
      }

      let nextHistory = [...updatedHistory, { role: "assistant", content: assistantMessage }];
      addMessage("assistant", assistantMessage);
      setStreamingText("");
      speakText(assistantMessage);

      let nextIntroStage = technicalIntroStage;
      if (isTechnical && technicalPhase === "intro") {
        nextIntroStage = technicalIntroStage + 1;
        setTechnicalIntroStage(nextIntroStage);
      }

      let nextTechPhase = technicalPhase;
      let nextPhase = phase;
      let nextQuestions = [...questions];
      let nextQuestionIdx = currentQuestionIdx;
      let nextResults = [...questionResults];

      if (meta) {
        if (meta.score_adjustment !== undefined) {
          const currentResult = questionResults[currentQuestionIdx];
          if (currentResult) {
            const adjustedScore = Math.max(0, Math.min(100, currentResult.score + meta.score_adjustment));
            const updatedResult = { ...currentResult, score: adjustedScore };
            addQuestionResult(currentQuestionIdx, updatedResult);
            nextResults[currentQuestionIdx] = updatedResult;
          }
        }

        if (meta.next_phase) {
          nextTechPhase = meta.next_phase;
          setTechnicalPhase(meta.next_phase);
        }

        if (meta.transition_to_coding && new URLSearchParams(location.search).get("coding") !== "0") {
          nextTechPhase = "coding";
          nextPhase = "quiz";
          setTechnicalPhase("coding");
          setPhase("quiz");

          const currentQ1 = questions[0];
          if (currentQ1 && currentQ1 !== "Pending...") {
            const welcomeCodingMsg = `### Coding Challenge 1 (EASY)\n\n${currentQ1}`;
            nextHistory = [...nextHistory, { role: "assistant", content: welcomeCodingMsg }];
            addMessage("assistant", welcomeCodingMsg);
            const shortQTitle = currentQ1.split("\n")[0] || "Coding Challenge 1";
            speakText(`I have generated Coding Challenge 1: ${shortQTitle}. Please review the description and write your solution in the editor panel on the right.`);
          } else {
            nextQuestions = ["Pending...", "Pending...", "Pending..."];
            nextQuestionIdx = 0;
            setQuestions(nextQuestions);
            setCurrentQuestionIdx(0);
            try {
              const qRes = await axios.post(`${backendUrl}/api/technical/generate-questions`, {
                job_role: jobRole || "Software Engineer",
                count: 1,
                difficulty: "easy",
              });
              const q1 = qRes.data.questions?.[0];
              if (!q1) throw new Error("Question generation returned no questions.");
              nextQuestions = [q1, "Pending...", "Pending..."];
              setQuestions(nextQuestions);
              const welcomeCodingMsg = `### Coding Challenge 1 (EASY)\n\n${q1}`;
              nextHistory = [...nextHistory, { role: "assistant", content: welcomeCodingMsg }];
              addMessage("assistant", welcomeCodingMsg);
              const shortQTitle = q1.split("\n")[0] || "Coding Challenge 1";
              speakText(`I have generated Coding Challenge 1: ${shortQTitle}. Please review the description and write your solution in the editor panel on the right.`);
            } catch {
              nextQuestions = [FALLBACK_Q1, "Pending...", "Pending..."];
              setQuestions(nextQuestions);
              nextHistory = [...nextHistory, {
                role: "assistant",
                content: "AI question generation is unavailable, so this round is using a built-in practice prompt.",
              }];
              addMessage("assistant", "AI question generation is unavailable, so this round is using a built-in practice prompt.");
              const welcomeCodingMsg = `### Coding Challenge 1 (EASY)\n\n${FALLBACK_Q1}`;
              nextHistory = [...nextHistory, { role: "assistant", content: welcomeCodingMsg }];
              addMessage("assistant", welcomeCodingMsg);
            }
          }
        }
      }

      await persistSessionState({
        history: nextHistory,
        answer_draft: "",
        technical_intro_stage: nextIntroStage,
        technical_phase: nextTechPhase,
        phase: nextPhase,
        questions: nextQuestions,
        current_question_idx: nextQuestionIdx,
        results: nextResults,
      });
    } catch (error) {
      const message = error.status ? error.message : interviewRequestError();
      const errHistory = [...updatedHistory, { role: "assistant", content: message }];
      addMessage("assistant", message);
      await persistSessionState({ history: errHistory, answer_draft: "" });
    } finally {
      setIsSending(false);
    }
  };

  // ================= VOICE LOGIC =================
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        handleVoiceSend();
      };

      recorder.start();
      setIsRecording(true);
    } catch {
      addMessage(
        "assistant",
        "⚠️ Mic error. Please ensure permissions are granted.",
      );
      setIsRecording(false);
    }
  };

  const handleVoiceSend = async () => {
    if (audioChunksRef.current.length === 0) {
      setIsRecording(false);
      return;
    }

    setIsSending(true);
    try {
      const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
      const base64 = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.readAsDataURL(blob);
        fr.onloadend = () => resolve(fr.result.split(",")[1]);
      });

      const res = await fetch(`${backendUrl}/api/voice/voice-interview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audio_input: base64,
          history,
          interview_type: interviewType,
          job_role: jobRole,
        }),
      });

      if (!res.ok) throw Object.assign(new Error(interviewRequestError(res.status)), { status: res.status });
      if (!res.body) throw new Error(interviewRequestError());
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const lines = decoder.decode(value).split("\n");
        for (const line of lines) {
          if (!line.trim() || !line.startsWith("data:")) continue;
          try {
            const data = JSON.parse(line.replace("data:", ""));
            if (data.user_transcription) {
              addMessage("user", data.user_transcription);
            }
            if (data.text) {
              fullText += data.text;
              setStreamingText(fullText);
              if (data.audio) {
                const audio = new Audio("data:audio/mp3;base64," + data.audio);
                await new Promise((resolveAudio) => {
                  audio.onended = resolveAudio;
                  audio.play().catch(() => resolveAudio());
                });
              }
            }
            if (data.analysis) {
              setLastAnalysis(data.analysis);
            }
          } catch {
            // Ignore malformed JSON lines in the stream
          }
        }
      }
      if (fullText) {
        addMessage("assistant", fullText);
      }
    } catch (error) {
      addMessage("assistant", error.status ? error.message : "Voice processing failed. Check your connection and retry.");
    } finally {
      setIsSending(false);
      setIsRecording(false);
      setStreamingText("");
    }
  };

  const goToQuestion = (idx) => {
    if (questions[idx] === "Pending...") return;
    setCurrentQuestionIdx(idx);
    const msg = `📝 Question ${idx + 1}: ${questions[idx]}`;
    addMessage("assistant", msg);
    persistSessionState({
      current_question_idx: idx,
      history: [...history, { role: "assistant", content: msg }],
    });
  };

  const handleSubmitResult = (result) => {
    const newResult = {
      verdict: result.verdict,
      score: result.score,
      feedback: result.feedback,
      follow_up: result.follow_up || "",
      difficulty: currentQuestionIdx === 0 ? "easy" : (currentQuestionIdx === 1 ? "medium" : "hard"),
    };
    addQuestionResult(currentQuestionIdx, newResult);

    const nextResults = [...questionResults];
    nextResults[currentQuestionIdx] = newResult;
    const nextFollowUps = result.all_follow_ups || (result.follow_up ? [result.follow_up] : []);
    const nextSubCode = result.submittedCode || currentCodeDraft;

    setTechnicalPhase("followup1");
    setSubmittedCode(nextSubCode);
    setFollowUps(nextFollowUps);
    setCurrentScore(result.score);

    const subMessage = `### AI Code Review Complete\n\n**Review status:** ${result.verdict}\n**Score:** ${result.score}/100\n\n**Critique:**\n${result.feedback}\n\n**Follow-up Question 1:** ${result.follow_up || "Walk through your time and space complexity."}`;
    addMessage("assistant", subMessage);
    speakText(`Your code was reviewed with a score of ${result.score} points.`);

    persistSessionState({
      technical_phase: "followup1",
      submitted_code: nextSubCode,
      follow_ups: nextFollowUps,
      current_score: result.score,
      results: nextResults,
      history: [...history, { role: "assistant", content: subMessage }],
    });
  };

  const handleNextQuestion = async () => {
    if (currentQuestionIdx >= 2) {
      setPhase("done");
      setTechnicalPhase("done");
      const doneMsg = "Excellent! You have successfully completed all progressive coding rounds. You can now wrap up the session and generate your report by clicking the **'Finish Interview'** button.";
      addMessage("assistant", doneMsg);
      speakText(doneMsg);
      await persistSessionState({
        phase: "done",
        technical_phase: "done",
        closed_book_active: false,
        history: [...history, { role: "assistant", content: doneMsg }],
      });
      return;
    }

    const nextIdx = currentQuestionIdx + 1;
    const skeletonQuestions = [...questions];
    skeletonQuestions[nextIdx] = "Pending...";
    setQuestions(skeletonQuestions);
    setCurrentQuestionIdx(nextIdx);
    setTechnicalPhase("coding");
    setSubmittedCode("");
    setFollowUps([]);
    setCurrentScore(0);

    setIsSending(true);
    setStreamingText("Analyzing performance & generating next progressive coding challenge...");

    try {
      const prevResult = questionResults[currentQuestionIdx];
      if (!prevResult) throw new Error("Submit the current coding answer before moving on.");
      const res = await axios.post(`${backendUrl}/api/technical/next-question`, {
        job_role: jobRole || "Software Engineer",
        current_question_idx: nextIdx,
        previous_score: prevResult.score,
        previous_difficulty: prevResult.difficulty || "easy",
      });

      const nextQ = res.data.question || res.data.questions?.[0] || "Solve the next coding challenge.";
      const nextDifficulty = res.data.difficulty || "medium";
      const updatedQuestions = [...skeletonQuestions];
      updatedQuestions[nextIdx] = nextQ;
      setQuestions(updatedQuestions);

      const introMessage = `### Coding Challenge ${nextIdx + 1} (${nextDifficulty.toUpperCase()})\n\n${nextQ}`;
      addMessage("assistant", introMessage);
      const shortQTitle = nextQ.split("\n")[0] || `Coding Challenge ${nextIdx + 1}`;
      speakText(`I have generated Coding Challenge ${nextIdx + 1}: ${shortQTitle}. Please review the details in the editor panel.`);

      await persistSessionState({
        current_question_idx: nextIdx,
        technical_phase: "coding",
        submitted_code: "",
        follow_ups: [],
        current_score: 0,
        questions: updatedQuestions,
        history: [...history, { role: "assistant", content: introMessage }],
      });
    } catch {
      const fallbackQuestions = [
        "Given a string containing just the characters '(', ')', '{', '}', '[' and ']', determine if the input string is valid.",
        "Given an unsorted integer array, find the smallest missing positive integer.",
      ];
      const fallbackQ = fallbackQuestions[nextIdx - 1] || fallbackQuestions[0];
      const updatedQuestions = [...skeletonQuestions];
      updatedQuestions[nextIdx] = `AI question generation is unavailable. Built-in practice prompt:\n${fallbackQ}`;
      setQuestions(updatedQuestions);
      const introMessage = `### Coding Challenge ${nextIdx + 1} (MEDIUM)\n\n${updatedQuestions[nextIdx]}`;
      addMessage("assistant", introMessage);
      await persistSessionState({
        current_question_idx: nextIdx,
        technical_phase: "coding",
        submitted_code: "",
        follow_ups: [],
        current_score: 0,
        questions: updatedQuestions,
        history: [...history, { role: "assistant", content: introMessage }],
      });
    } finally {
      setStreamingText("");
      setIsSending(false);
    }
  };

  const handleCodeChange = useCallback((nextCode, meta) => {
    setCodeDrafts((prev) => {
      if (meta?.isInitialTemplate && Object.prototype.hasOwnProperty.call(prev, questionKey)) {
        return prev;
      }
      return { ...prev, [questionKey]: nextCode };
    });
  }, [questionKey]);

  const handleLanguageChange = useCallback((nextLang) => {
    setCodeLanguage(nextLang);
  }, []);

  if (sessionLoading) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6" role="status">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="spinner-large" />
          <p className="text-sm font-medium text-[var(--text-secondary)]">Restoring your interview session…</p>
        </div>
      </main>
    );
  }

  if (sessionError) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6">
        <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-[var(--shadow-card)]" role="alert">
          <h1 className="text-xl font-bold text-[var(--text-heading)]">Unable to open interview session</h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{sessionError}</p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link className="btn-ghost" to="/candidate/reports">Report History</Link>
            <Link className="btn-ghost" to="/practice">New Interview</Link>
            <Link className="btn-primary w-auto" to="/candidate/login">Sign in</Link>
          </div>
        </section>
      </main>
    );
  }

  if (sessionStatus === "cancelled" && sessionId) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6">
        <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--red)] bg-[var(--surface)] p-6 space-y-4 shadow-[var(--shadow-card)]" role="alert">
          <StatusBadge status="cancelled" label={`Terminated · ${combinedWarningCount}/${warningLimit} warnings`} />
          <h1 className="text-xl font-bold text-[var(--text-heading)]">Assessment terminated</h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {terminationReason || `Your closed-book interview was automatically terminated after reaching ${warningLimit} proctoring warnings.`}
          </p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link className="btn-primary w-auto" to="/candidate/dashboard">Return to Dashboard</Link>
            <Link className="btn-ghost" to="/candidate/reports">Report History</Link>
          </div>
        </section>
      </main>
    );
  }

  if (sessionStatus === "completed" && sessionId) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6">
        <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-[var(--shadow-card)]">
          <StatusBadge status="completed" label="Session completed" />
          <h1 className="text-xl font-bold text-[var(--text-heading)]">This interview has already finished</h1>
          <p className="text-sm text-[var(--text-secondary)]">Your final evaluation report is saved in your Report History.</p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link className="btn-primary w-auto" to={`/report?session=${encodeURIComponent(sessionId)}`}>View Final Report</Link>
            <Link className="btn-ghost" to="/candidate/reports">Report History</Link>
          </div>
        </section>
      </main>
    );
  }

  const isQuizMode = isTechnical && searchParams.get("coding") !== "0";
  const showEditorPanel = !isTechnical || isQuizMode;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] lg:overflow-hidden">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md px-4 sm:px-6 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
            IV
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[var(--text-heading)] truncate">
                {jobRole || "Interview Room"}
              </span>
              <StatusBadge status="accent" label={interviewType === "technical" ? "Technical" : "HR Round"} />
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isTechnical ? (phase === "quiz" ? `Coding Challenge ${currentQuestionIdx + 1}` : `Conceptual Stage ${Math.max(1, technicalIntroStage)}`) : "Behavioral Interview"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(220,38,38,0.35)] bg-[var(--red-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--red-text)]">
              <WifiOff size={12} /> Offline
            </span>
          )}

          {user?.email && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium" role="status" aria-live="polite">
              {saveStatus === "saving" && (
                <span className="inline-flex items-center gap-1.5 text-[var(--accent-text)]">
                  <Loader2 size={12} className="animate-spin" /> Saving…
                </span>
              )}
              {saveStatus === "saved" && (
                <span className="inline-flex items-center gap-1 text-[var(--green-text)]">
                  <CheckCircle2 size={12} /> Saved
                </span>
              )}
              {saveStatus === "failed" && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--red-text)] underline"
                  onClick={() => saveDraftNow()}
                >
                  <AlertTriangle size={12} /> Couldn’t save — retry
                </button>
              )}
            </div>
          )}

          {isClosedBook && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                isClosedBookRoundActive
                  ? "border-[rgba(180,83,9,0.35)] bg-[var(--yellow-soft)] text-[var(--yellow-text)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)]"
              }`}
              aria-label={`Closed-book round ${isClosedBookRoundActive ? "active" : "inactive"}, warnings ${combinedWarningCount}`}
            >
              <ShieldCheck size={13} />
              {isClosedBookRoundActive ? "Closed-book" : "Ended"}
              {combinedWarningCount > 0 ? ` · ${combinedWarningCount}/5` : ""}
            </span>
          )}

          <div
            className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-sm font-semibold tabular-nums ${
              timeLeft < 300
                ? "border-[rgba(220,38,38,0.45)] bg-[var(--red-soft)] text-[var(--red-text)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-heading)]"
            }`}
            aria-live="off"
          >
            <Clock size={13} aria-hidden="true" />
            {formatTime(timeLeft)}
          </div>

          <ThemeToggle compact />

          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[rgba(220,38,38,0.35)] bg-[var(--red-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--red-text)] hover:opacity-90"
            onClick={handleEndInterview}
          >
            Finish Interview
          </button>
        </div>
      </header>

      {/* Banners */}
      {saveStatus === "failed" && saveErrorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 sm:px-6 py-2.5 text-xs text-[var(--red-text)]" role="alert">
          <p>{saveErrorMsg}</p>
          <button type="button" className="btn-ghost btn-sm" onClick={() => saveDraftNow()}>
            Retry save
          </button>
        </div>
      )}

      {bannerVisible && isClosedBook && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(180,83,9,0.35)] bg-[var(--yellow-soft)] px-4 sm:px-6 py-2.5 text-xs text-[var(--text-heading)]"
          role="alert"
          aria-live="polite"
          onKeyDown={(e) => {
            if (e.key === "Escape") dismissBanner();
          }}
        >
          <div className="space-y-0.5">
            <strong className="inline-flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-[var(--yellow-text)]" /> Closed-book round notice
            </strong>
            <p className="text-[var(--text-secondary)]">
              The closed-book interview tab was inactive for over 10 continuous seconds. Keep this tab focused. Current warning count:{" "}
              <strong>{combinedWarningCount}</strong>.
            </p>
            {failedWarning && <p className="text-[var(--red-text)]">{failedWarning.message}</p>}
          </div>
          <div className="flex items-center gap-2">
            {failedWarning && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={retryFailedWarning}
                disabled={retryingWarning}
              >
                {retryingWarning ? "Retrying…" : "Retry saving"}
              </button>
            )}
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={dismissBanner}
              aria-label="Dismiss closed-book tab inactivity notice"
            >
              <X size={13} /> Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div
        className={`flex-1 min-h-0 p-3 sm:p-4 grid gap-4 ${
          isQuizMode
            ? "grid-cols-1 lg:grid-cols-[190px_minmax(0,1fr)_minmax(0,1.05fr)]"
            : showEditorPanel
              ? "grid-cols-1 lg:grid-cols-2"
              : "grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]"
        }`}
        data-closed-book-restricted={isClosedBookRoundActive ? "true" : "false"}
      >
        {isQuizMode && (
          <QuestionTracker
            questions={questions}
            results={questionResults}
            currentIdx={currentQuestionIdx}
            onSelect={goToQuestion}
          />
        )}

        {/* Chat & AI Interviewer Panel */}
        <section className="panel min-h-[460px] lg:min-h-0 flex flex-col">
          <div className="panel-header justify-between">
            <div className="flex items-center gap-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Bot size={15} />
              </span>
              <div>
                <div className="panel-title">AI Interviewer</div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isSending ? "Evaluating and responding…" : isRecording ? "Listening to microphone…" : "Ready for your response"}
                </p>
              </div>
            </div>
            {lastAnalysis?.tone && (
              <span className="badge">
                <Sparkles size={11} /> Tone: {lastAnalysis.tone}
              </span>
            )}
          </div>

          <div className={`flex-1 overflow-y-auto p-4 space-y-4 ${isClosedBookRoundActive ? "restricted-assessment-prompt" : ""}`}>
            {history.map((msg, i) => (
              <ChatMessage key={i} role={msg.role} content={msg.content} />
            ))}
            {streamingText && (
              <ChatMessage role="assistant" content={streamingText} streaming />
            )}
            {isSending && !streamingText && (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] px-2">
                <Loader2 size={14} className="animate-spin text-[var(--primary)]" />
                <span>AI interviewer is thinking…</span>
              </div>
            )}
            {openingError && (
              <div className="rounded-[10px] border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] p-3.5 text-xs text-[var(--red-text)] space-y-2" role="alert">
                <p>{openingError}</p>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  disabled={isSending}
                  onClick={() => startOpeningTurn({
                    activeId: sessionId,
                    typeValue: interviewType,
                    roleValue: jobRole,
                    closedBookValue: isClosedBook,
                  })}
                >
                  {isSending ? "Retrying…" : "Retry AI prompt"}
                </button>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] p-3 sm:p-4 space-y-2">
            {isRecording && (
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--red-text)]">
                <span className="h-2 w-2 rounded-full bg-[var(--red)] animate-pulse" />
                Recording voice response… Click the mic button to stop and submit.
              </div>
            )}
            <div className="flex items-end gap-2.5">
              <textarea
                className="text-input min-h-[48px] max-h-32 resize-y py-2.5"
                rows={2}
                aria-label="Your interview answer"
                placeholder={isRecording ? "Listening…" : "Type your answer (Enter to send, Shift+Enter for new line)…"}
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                disabled={isSending}
              />
              <button
                type="button"
                className={`h-11 w-11 shrink-0 grid place-items-center rounded-[10px] border transition-colors ${
                  isRecording
                    ? "border-[var(--red)] bg-[var(--red)] text-white"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
                }`}
                aria-label={isRecording ? "Stop voice recording" : "Start voice recording"}
                onClick={() =>
                  isRecording
                    ? mediaRecorderRef.current.stop()
                    : startRecording()
                }
              >
                {isRecording ? <MicOff size={17} /> : <Mic size={17} />}
              </button>
              <button
                type="button"
                className="btn-primary h-11 w-auto px-4 shrink-0"
                onClick={sendMessage}
                disabled={isSending || !userInput.trim()}
              >
                {isSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right Side: Code Editor and/or Proctoring Status */}
        <div className="flex flex-col gap-3 min-h-0">
          {isClosedBookRoundActive && (
            <ProctoringStatus
              videoRef={faceDetection.videoRef}
              status={faceDetection.status}
              message={faceDetection.message}
              remainingMs={faceDetection.remainingMs}
              warningCount={combinedWarningCount}
              warningLimit={warningLimit}
              micActive={true}
              tabActive={!tabHidden && !bannerVisible}
              windowFocused={clipboardRestriction.windowFocused}
              connected={isOnline}
              onRetryCamera={faceDetection.retryCamera}
            />
          )}

          {showEditorPanel && (
            <div className="flex-1 min-h-[420px] flex flex-col">
              <CodeEditor
                backendUrl={backendUrl}
                lmStudioUrl={lmStudioUrl}
                onCritique={addCritique}
                onQuestion={(q) => addMessage("assistant", q)}
                isTechnical={isTechnical}
                isQuizMode={isQuizMode}
                currentQuestion={questions[currentQuestionIdx] || ""}
                questionText={questions[currentQuestionIdx] || ""}
                questionNumber={currentQuestionIdx + 1}
                currentIdx={currentQuestionIdx}
                totalQuestions={questions.length}
                jobRole={jobRole}
                onSubmitResult={handleSubmitResult}
                onNextQuestion={handleNextQuestion}
                lastResult={questionResults[currentQuestionIdx] || null}
                technicalPhase={technicalPhase}
                codingRoundStarted={phase === "quiz"}
                codeDraft={currentCodeDraft}
                hasSavedCodeDraft={hasSavedCodeDraft}
                onCodeChange={handleCodeChange}
                codeLanguage={codeLanguage}
                onLanguageChange={handleLanguageChange}
              />
            </div>
          )}

          {!showEditorPanel && !isClosedBookRoundActive && (
            <aside className="panel p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-heading)]">Interview guidance</h2>
              <ul className="space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                <li>• Use the STAR method (Situation, Task, Action, Result) for behavioral questions.</li>
                <li>• Your draft responses autosave automatically while you type.</li>
                <li>• Click <strong>Finish Interview</strong> when ready to generate your final evaluation report.</li>
              </ul>
            </aside>
          )}
        </div>
      </div>

      {isClosedBookRoundActive && (
        <>
          <ProctoringWarningDialog
            warning={proctorWarningMessage}
            warningCount={combinedWarningCount}
            warningLimit={warningLimit}
            onAcknowledge={() => setProctorWarningMessage("")}
          />
          <ClipboardNotice visible={clipboardRestriction.noticeVisible} text={clipboardRestriction.noticeText} />
        </>
      )}

      <ConfirmationDialog
        open={confirmEnd}
        title="Finish interview and generate report?"
        description="Your saved transcript and evaluations will be compiled into a final report in your Report History."
        confirmLabel={isCompleting ? "Saving interview…" : "Finish & view report"}
        cancelLabel="Keep working"
        busy={isCompleting}
        error={saveStatus === "failed" ? "Your latest work hasn’t synced. Retry saving before finishing." : ""}
        onCancel={() => !isCompleting && setConfirmEnd(false)}
        onConfirm={confirmFinishInterview}
      >
        {saveStatus === "failed" && (
          <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => saveDraftNow()}>
            Retry save
          </button>
        )}
      </ConfirmationDialog>
    </div>
  );
}
