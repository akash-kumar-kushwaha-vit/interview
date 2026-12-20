import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, History, Printer, RotateCcw } from "lucide-react";
import { useInterview } from "../store/interviewStore";
import ReportCard from "../components/ReportCard";
import ThemeToggle from "../components/ThemeToggle";
import { AnimatedButton, AnimatedPage, SkeletonLoader, StatusBadge } from "../components/ui/AnimatedPrimitives";

export default function ReportPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const assignmentId = params.get("assignment");
  const sessionId = params.get("session");
  const isViewOnly = params.get("view") === "1";

  const {
    backendUrl,
    history,
    technicalCritiques,
    questionResults,
    jobRole,
    reset,
    interviewType,
    user,
    setActiveSessionId,
  } = useInterview();

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const generateReport = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      if (sessionId) {
        if (!user?.access_token) {
          setError("Please sign in to view your final interview report.");
          setLoading(false);
          return;
        }
        const headers = { Authorization: `Bearer ${user.access_token}` };
        const res = isViewOnly
          ? await axios.get(`${backendUrl}/api/interview/reports/${sessionId}`, { headers })
          : await axios.post(`${backendUrl}/api/interview/sessions/${sessionId}/complete`, {}, { headers });

        if (!res.data?.report) {
          throw new Error("Final report data was not returned by the server.");
        }
        setReportData(res.data.report);
        setActiveSessionId(null);

        if (assignmentId && !isViewOnly) {
          try {
            await axios.post(
              `${backendUrl}/api/workspaces/assignments/${assignmentId}/submit`,
              { submission: res.data.report },
              { headers },
            );
          } catch {
            // Assignment endpoint may not exist for practice interviews
          }
        }
        return;
      }

      const res = await axios.post(`${backendUrl}/api/report/generate-final-report`, {
        interview_type: interviewType,
        job_role: jobRole || "Software Engineer",
        transcript: history,
        technical_critiques: technicalCritiques || [],
        question_results: questionResults || [],
      });

      if (!res.data) {
        throw new Error("Invalid response from backend");
      }

      setReportData(res.data);

      if (user?.email && user?.access_token) {
        try {
          await axios.post(`${backendUrl}/api/auth/save-session`, {
            user_email: user.email,
            session_type: interviewType,
            history: history,
            critiques: technicalCritiques || [],
            results: questionResults || [],
            report: res.data.executive_summary?.performance || res.data.summary || "Session completed successfully.",
          }, {
            headers: { Authorization: `Bearer ${user.access_token}` },
          });
        } catch {
          // Non-fatal fallback
        }
      }
      if (assignmentId && user?.access_token) {
        await axios.post(
          `${backendUrl}/api/workspaces/assignments/${assignmentId}/submit`,
          { submission: res.data },
          { headers: { Authorization: `Bearer ${user.access_token}` } },
        );
      }
    } catch (err) {
      setError(
        err.response?.data?.detail
        || err.message
        || "Failed to load report. Please retry.",
      );
    } finally {
      setLoading(false);
    }
  }, [
    sessionId,
    isViewOnly,
    assignmentId,
    backendUrl,
    history,
    interviewType,
    jobRole,
    questionResults,
    technicalCritiques,
    user,
    setActiveSessionId,
  ]);

  useEffect(() => {
    if (!sessionId && (!history || history.length === 0)) {
      navigate("/");
      return;
    }
    generateReport();
  }, [generateReport, history, navigate, sessionId]);

  const handleRestart = () => {
    setActiveSessionId(null);
    reset();
    navigate("/practice");
  };

  const displayType = reportData?.interview_type || interviewType;

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to={user?.role === "candidate" ? "/candidate" : "/"} className="flex items-center gap-2 text-[var(--text-heading)] no-underline font-bold text-sm">
            <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-text)]">IV</span>
            <span>IntelliView Pro</span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            {user?.role === "candidate" && (
              <Link className="btn-ghost btn-sm" to="/candidate/reports">
                <History size={14} /> Report History
              </Link>
            )}
            <button type="button" className="btn-ghost btn-sm" onClick={handleRestart}>
              <ArrowLeft size={14} /> New Session
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <StatusBadge status="completed" label={isViewOnly ? "Final Report" : "Session Complete"} />
              <StatusBadge status="accent" label={displayType === "hr" ? "HR Round" : "Technical Round"} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-heading)]">
              {reportData?.job_role ? `${reportData.job_role} Evaluation` : "Interview Evaluation Report"}
            </h1>
            {reportData?.completed_at && (
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Completed {new Date(reportData.completed_at * 1000).toLocaleString()}
              </p>
            )}
          </div>

          {!loading && !error && reportData && (
            <div className="flex items-center gap-2 print:hidden">
              <AnimatedButton variant="ghost" onClick={() => window.print()} className="w-auto">
                <Printer size={14} /> Print / PDF
              </AnimatedButton>
              <AnimatedButton onClick={handleRestart} className="w-auto">
                <RotateCcw size={14} /> Practice Again
              </AnimatedButton>
            </div>
          )}
        </div>

        {loading && (
          <div className="space-y-4" role="status">
            <p className="text-sm text-[var(--text-secondary)]">Preparing your final evaluation report…</p>
            <SkeletonLoader rows={3} variant="cards" />
            <SkeletonLoader rows={3} />
          </div>
        )}

        {error && (
          <div className="rounded-[var(--radius)] border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] p-6 text-center space-y-4" role="alert">
            <p className="text-sm text-[var(--red-text)]">{error}</p>
            <AnimatedButton onClick={generateReport} className="w-auto">
              Retry loading report
            </AnimatedButton>
          </div>
        )}

        {!loading && !error && reportData && <ReportCard data={reportData} />}
      </main>
    </AnimatedPage>
  );
}
