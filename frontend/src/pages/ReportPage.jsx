import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { useInterview } from "../store/interviewStore";
import ReportCard from "../components/ReportCard";
import ThemeToggle from "../components/ThemeToggle";
import "../styles/ReportPage.css";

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
    <div className="report-page">
      <div className="orb orb-r1" />
      <div className="orb orb-r2" />

      <div className="report-layout">
        <header className="report-header">
          <div className="logo">
            <span className="logo-icon">⚡</span> IntelliView Pro
          </div>
          <h2>{isViewOnly ? "Final Interview Report" : "Session Complete"}</h2>
          <p className="report-type">
            {displayType === "hr" ? "👤 HR Round" : "💻 Technical Round"}
            {reportData?.job_role ? ` · ${reportData.job_role}` : ""}
            {reportData?.is_closed_book ? ` · Closed-book warnings: ${reportData.tab_warning_count ?? 0}` : ""}
          </p>
          <div className="report-actions">
            <ThemeToggle />
            {user?.role === "candidate" && (
              <Link className="btn-ghost" to="/candidate/reports">
                Report History
              </Link>
            )}
            <button type="button" className="btn-ghost" onClick={handleRestart}>
              ← New Session
            </button>
          </div>
        </header>

        {loading && (
          <div className="report-loading" role="status">
            <div className="spinner-large" />
            <p>Preparing your final evaluation report...</p>
          </div>
        )}

        {error && (
          <div className="report-error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="btn-primary"
              onClick={generateReport}
              style={{ marginTop: "20px", maxWidth: "220px" }}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && reportData && (
          <div className="report-content">
            <ReportCard data={reportData} />

            <div className="report-actions">
              <button type="button" className="btn-primary" onClick={() => window.print()}>
                🖨️ Print Report
              </button>
              {user?.role === "candidate" && (
                <Link className="btn-ghost" to="/candidate/reports">
                  View Report History
                </Link>
              )}
              <button type="button" className="btn-ghost" onClick={handleRestart}>
                🔄 Start Over
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
