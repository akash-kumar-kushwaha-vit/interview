import { lazy, Suspense, useState, useEffect } from "react";
import axios from "axios";
import { ArrowRight, Code2, Loader2, Play, Sparkles, X } from "lucide-react";
import { useInterview } from "../store/interviewStore";
import { StatusBadge } from "./ui/AnimatedPrimitives";

const CodeEditorSurface = lazy(() => import("./CodeEditorSurface"));

const LANGS = ["python", "javascript", "java", "cpp", "go", "rust"];

const getStarterCode = (questionText, lang) => {
  if (!questionText || questionText === "Pending...") return "";

  let funcName = "solve";
  const cleanText = questionText.toLowerCase();

  if (cleanText.includes("two sum") || cleanText.includes("two-sum")) funcName = "twoSum";
  else if (cleanText.includes("reverse a string") || cleanText.includes("reverse string")) funcName = "reverseString";
  else if (cleanText.includes("palindrome")) funcName = "isPalindrome";
  else if (cleanText.includes("fizzbuzz") || cleanText.includes("fizz buzz")) funcName = "fizzBuzz";
  else if (cleanText.includes("anagram")) funcName = "isAnagram";
  else if (cleanText.includes("fibonacci")) funcName = "fibonacci";
  else if (cleanText.includes("factorial")) funcName = "factorial";
  else if (cleanText.includes("merge sorting") || cleanText.includes("merge sort")) funcName = "mergeSort";
  else if (cleanText.includes("binary search")) funcName = "binarySearch";
  else {
    const titleMatch = questionText.match(/^(?:Challenge|Question|Problem)?\s*\d*[:.]?\s*([a-zA-Z0-9\s]+)/);
    if (titleMatch?.[1]) {
      const words = titleMatch[1].trim().split(/\s+/);
      if (words.length > 0 && words[0].length > 1) {
        funcName = (words[0].toLowerCase() + words.slice(1).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(""))
          .replace(/[^a-zA-Z0-9]/g, "");
      }
    }
  }

  if (!funcName || funcName.length > 25) funcName = "solve";

  switch (lang) {
    case "python":
      return `def ${funcName}(*args, **kwargs):\n    # Write your Python code here\n    pass\n`;
    case "javascript":
      return `function ${funcName}() {\n    // Write your JavaScript code here\n    \n}\n`;
    case "java":
      return `public class Solution {\n    public void ${funcName}() {\n        // Write your Java code here\n        \n    }\n}`;
    case "cpp":
      return `#include <iostream>\nusing namespace std;\n\nclass Solution {\npublic:\n    void ${funcName}() {\n        // Write your C++ code here\n        \n    }\n};`;
    case "go":
      return `package main\n\nfunc ${funcName}() {\n    // Write your Go code here\n    \n}`;
    case "rust":
      return `impl Solution {\n    pub fn ${funcName}() {\n        // Write your Rust code here\n        \n    }\n}`;
    default:
      return "# Write your solution here...\n";
  }
};

const renderParsedQuestion = (text, currentIdx) => {
  if (!text) return null;

  if (text.trim() === "Pending...") {
    return (
      <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
        <Loader2 size={15} className="animate-spin text-[var(--primary)]" />
        <span>Generating coding challenge…</span>
      </div>
    );
  }

  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return <p className="text-sm text-[var(--text)]">{text}</p>;

  let title = `Challenge ${currentIdx + 1}`;
  const descriptionLines = [];
  const exampleLines = [];
  const constraintLines = [];
  let currentSection = "description";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lowerLine = line.toLowerCase();

    if (i === 0 && !lowerLine.startsWith("example") && !lowerLine.startsWith("constraint") && !line.startsWith("-") && !line.startsWith("*")) {
      title = line.replace(/^[#\d.\s-]+/, "");
      continue;
    }

    if (lowerLine.startsWith("example") || line.startsWith("### Example") || lowerLine.startsWith("input/output")) {
      currentSection = "examples";
      exampleLines.push(line);
    } else if (lowerLine.startsWith("constraint") || line.startsWith("### Constraint") || lowerLine.startsWith("rules:") || lowerLine.startsWith("note:")) {
      currentSection = "constraints";
      constraintLines.push(line);
    } else if (currentSection === "description") {
      descriptionLines.push(line);
    } else if (currentSection === "examples") {
      exampleLines.push(line);
    } else {
      constraintLines.push(line);
    }
  }

  return (
    <div className="space-y-2.5 text-sm">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
        Challenge {currentIdx + 1}
      </div>
      <h3 className="text-base font-bold text-[var(--text-heading)]">{title}</h3>
      {descriptionLines.length > 0 && (
        <p className="text-xs sm:text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
          {descriptionLines.join(" ")}
        </p>
      )}
      {exampleLines.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Examples</h4>
          <pre className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-xs overflow-x-auto whitespace-pre-wrap text-[var(--text)]">
            {exampleLines.join("\n")}
          </pre>
        </div>
      )}
      {constraintLines.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Constraints</h4>
          <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)] space-y-0.5">
            {constraintLines.map((c, idx) => (
              <li key={idx}>{c.replace(/^[-*\s•]+/, "")}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default function CodeEditor({
  backendUrl,
  lmStudioUrl,
  onCritique,
  onQuestion,
  isTechnical,
  isQuizMode,
  currentQuestion,
  questionText,
  starterCode,
  questionNumber,
  currentIdx,
  totalQuestions,
  jobRole,
  onSubmitResult,
  onNextQuestion,
  technicalPhase,
  codeDraft,
  hasSavedCodeDraft = false,
  onCodeChange,
  codeLanguage,
  onLanguageChange,
  lastResult = null,
}) {
  const [localCode, setLocalCode] = useState("");
  const [localLanguage, setLocalLanguage] = useState("python");
  const [editorTheme, setEditorTheme] = useState("dark");
  const [analyzing, setAnalyzing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verdict, setVerdict] = useState(null);
  const [submissionError, setSubmissionError] = useState("");
  const { theme } = useInterview();

  useEffect(() => {
    setEditorTheme(theme);
  }, [theme]);

  const code = codeDraft !== undefined ? codeDraft : localCode;
  const language = codeLanguage !== undefined ? codeLanguage : localLanguage;

  const setCode = (nextValue) => {
    if (onCodeChange) onCodeChange(nextValue);
    else setLocalCode(nextValue);
  };

  const setLanguage = (nextLang) => {
    if (onLanguageChange) onLanguageChange(nextLang);
    else setLocalLanguage(nextLang);
  };

  const displayQuestion = questionText || currentQuestion;
  const displayQuestionIdx = (questionNumber !== undefined && questionNumber !== null) ? (questionNumber - 1) : currentIdx;

  useEffect(() => {
    setVerdict(lastResult ? {
      verdict: lastResult.verdict,
      score: lastResult.score,
      feedback: lastResult.feedback,
      follow_up: lastResult.follow_up || "",
    } : null);
    setFeedbackVisible(false);
    if (hasSavedCodeDraft) return;
    if (isQuizMode && displayQuestion && displayQuestion !== "Pending...") {
      const template = starterCode || getStarterCode(displayQuestion, language);
      if (onCodeChange) onCodeChange(template, { isInitialTemplate: true });
      else setLocalCode(template);
    } else if (codeDraft === undefined) {
      setLocalCode("");
    }
  }, [displayQuestionIdx, language, displayQuestion, isQuizMode, starterCode, hasSavedCodeDraft, lastResult, codeDraft, onCodeChange]);

  const handleAnalyze = async () => {
    if (!code.trim() || analyzing) return;
    setAnalyzing(true);
    setFeedbackVisible(false);
    try {
      const res = await axios.post(`${backendUrl}/api/technical/analyze-code-and-ask`, {
        code,
        language,
        lm_studio_url: lmStudioUrl,
      });
      setFeedback(res.data.interviewer_question || res.data.follow_up_question || res.data.analysis || "Analysis complete.");
      setFeedbackVisible(true);
      if (res.data.technical_critique_hidden) onCritique(res.data.technical_critique_hidden);
      if (res.data.interviewer_question) onQuestion(res.data.interviewer_question);
    } catch (err) {
      setFeedback(err.response?.data?.detail || "Analysis failed. Check backend /api/technical route.");
      setFeedbackVisible(true);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmitCode = async () => {
    if (!code.trim() || submitting) return;
    setSubmitting(true);
    setVerdict(null);
    setSubmissionError("");
    try {
      const res = await axios.post(
        `${backendUrl}/api/technical/submit-code-answer`,
        {
          question: currentQuestion,
          code,
          language,
          job_role: jobRole,
        },
        { timeout: 75_000 },
      );
      const score = Number(res.data?.score);
      if (!Number.isFinite(score)) {
        throw new Error("The evaluator returned an incomplete result.");
      }
      const followUps = Array.isArray(res.data.follow_ups) ? res.data.follow_ups : [];
      const result = {
        verdict: "REVIEWED",
        score: Math.max(0, Math.min(100, Math.round(score))),
        feedback: String(res.data.critique || res.data.feedback || "AI review complete."),
        follow_up: String(res.data.follow_up || followUps[0] || ""),
        all_follow_ups: followUps,
      };
      setVerdict(result);
      onSubmitResult({ ...result, submittedCode: code });
    } catch (requestError) {
      setSubmissionError(
        requestError.code === "ECONNABORTED"
          ? "AI code review is taking longer than expected. Your editor contents are unchanged; please retry."
          : requestError.response?.data?.detail
            || "Could not evaluate this code. Check your connection and retry.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextQuestion = () => {
    if (codeDraft === undefined) setLocalCode("");
    setVerdict(null);
    setFeedbackVisible(false);
    onNextQuestion();
  };

  return (
    <div className={`panel flex-1 min-h-0 flex flex-col ${!isTechnical ? "opacity-90" : ""}`}>
      <div className="panel-header justify-between">
        <span className="panel-title inline-flex items-center gap-2">
          <Code2 size={15} className="text-[var(--accent-text)]" />
          {isQuizMode
            ? `Challenge ${displayQuestionIdx + 1} of ${totalQuestions}`
            : isTechnical
              ? "Code Editor"
              : "Scratch Pad"}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <select
            className="select-input select-sm"
            aria-label="Code language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {LANGS.map((l) => (
              <option key={l} value={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>
            ))}
          </select>

          <select
            className="select-input select-sm"
            aria-label="Editor theme"
            value={editorTheme}
            onChange={(e) => setEditorTheme(e.target.value)}
          >
            <option value="dark">One Dark</option>
            <option value="light">Light</option>
          </select>

          {isQuizMode && !verdict && (
            <button
              type="button"
              className="btn-primary btn-sm w-auto"
              onClick={handleSubmitCode}
              disabled={submitting || !code.trim()}
            >
              {submitting ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
              {submitting ? "Evaluating…" : "Submit Answer"}
            </button>
          )}

          {isQuizMode && verdict && technicalPhase === "done" && displayQuestionIdx < totalQuestions - 1 && (
            <button type="button" className="btn-primary btn-sm w-auto" onClick={handleNextQuestion}>
              Next Challenge <ArrowRight size={13} />
            </button>
          )}

          {isQuizMode && verdict && technicalPhase !== "done" && (
            <StatusBadge status="warning" label="Follow-up Q&A active" />
          )}

          {isQuizMode && verdict && technicalPhase === "done" && displayQuestionIdx === totalQuestions - 1 && (
            <StatusBadge status="completed" label="All challenges done" />
          )}

          {isTechnical && !isQuizMode && (
            <button
              type="button"
              className="btn-primary btn-sm w-auto"
              onClick={handleAnalyze}
              disabled={analyzing || !code.trim()}
            >
              {analyzing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              Analyze
            </button>
          )}
        </div>
      </div>

      {isQuizMode && displayQuestion && (
        <div className="max-h-48 overflow-y-auto border-b border-[var(--border)] bg-[var(--surface-subtle)] p-4">
          {renderParsedQuestion(displayQuestion, displayQuestionIdx)}
        </div>
      )}

      <div className="flex-1 min-h-[240px] overflow-hidden">
        <Suspense fallback={<div className="p-4 text-xs text-[var(--text-muted)]" role="status">Loading code editor…</div>}>
          <CodeEditorSurface
            value={code}
            onChange={setCode}
            language={language}
            theme={editorTheme}
            ariaLabel={isQuizMode ? "Coding answer editor" : "Code scratch pad"}
          />
        </Suspense>
      </div>

      {submissionError && (
        <p className="border-t border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-2 text-xs text-[var(--red-text)]" role="alert">
          {submissionError}
        </p>
      )}

      {verdict && (
        <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <StatusBadge status={verdict.verdict} label={verdict.verdict} />
            <span className="font-mono text-sm font-bold text-[var(--text-heading)]">{verdict.score}/100</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text)]">{verdict.feedback}</p>
          {verdict.follow_up && (
            <p className="text-xs text-[var(--accent-text)] font-medium">Follow-up: {verdict.follow_up}</p>
          )}
        </div>
      )}

      {feedbackVisible && !isQuizMode && (
        <div className="relative border-t border-[var(--border)] bg-[var(--accent-soft)] px-4 py-3 pr-9 text-xs text-[var(--text-heading)]">
          <div className="font-semibold text-[var(--accent-text)] mb-1">AI Follow-up</div>
          <p className="leading-relaxed">{feedback}</p>
          <button
            type="button"
            className="absolute right-2.5 top-2.5 p-1 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
            onClick={() => setFeedbackVisible(false)}
            aria-label="Close feedback"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {!isTechnical && (
        <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          Notes typed in the scratch pad are preserved for your active session.
        </div>
      )}
    </div>
  );
}
