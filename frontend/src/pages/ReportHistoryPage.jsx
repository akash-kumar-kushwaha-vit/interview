import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import "../styles/Workspace.css";

function formatTimestamp(unixSeconds) {
  if (!unixSeconds) return "Recently";
  return new Date(Number(unixSeconds) * 1000).toLocaleString();
}

export default function ReportHistoryPage() {
  const { backendUrl, user, logout } = useInterview();
  const navigate = useNavigate();

  const headers = useMemo(
    () => ({ Authorization: `Bearer ${user?.access_token || ""}` }),
    [user?.access_token],
  );

  const [reports, setReports] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latestReport = reports[0];

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [reportsRes, sessionsRes] = await Promise.all([
        axios.get(`${backendUrl}/api/interview/reports`, { headers }),
        axios.get(`${backendUrl}/api/interview/sessions`, { headers }),
      ]);
      setReports(Array.isArray(reportsRes.data) ? reportsRes.data : []);
      setActiveSessions(Array.isArray(sessionsRes.data) ? sessionsRes.data : []);
    } catch (requestError) {
      setError(
        requestError.response?.data?.detail
        || "Unable to load your report history right now. Please retry.",
      );
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <main className="dashboard-page report-history-page">
      <header className="dashboard-header">
        <Link to="/candidate" className="brand-link">
          <span className="workspace-brand-mark" aria-hidden="true">IV</span>
          <span>IntelliView Pro</span>
        </Link>
        <div className="header-account">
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
        <div className="dashboard-heading">
          <p className="eyebrow">Candidate workspace</p>
          <h1>Report History</h1>
          <p>Review your completed final interview reports or resume an active session.</p>
        </div>
      </header>

      <section className="dashboard-content">
        <div className="section-toolbar">
          <div>
            <p className="eyebrow">Your progress</p>
            <h2>Interview history</h2>
          </div>
          <div className="toolbar-actions">
            <Link className="btn-ghost" to="/candidate">Assigned tests</Link>
            <Link className="btn-primary" to="/practice">Start new interview</Link>
          </div>
        </div>

        {error && (
          <div className="history-error-box" role="alert">
            <p className="form-error">{error}</p>
            <button type="button" className="btn-ghost" onClick={loadHistory}>
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <p className="workspace-message" role="status">Loading report history…</p>
        ) : (
          <>
            <section className="history-overview" aria-label="Interview history summary">
              <article className="history-overview-card">
                <span className="history-overview-icon" aria-hidden="true">✓</span>
                <div>
                  <p>Completed reports</p>
                  <strong>{reports.length}</strong>
                </div>
              </article>
              <article className="history-overview-card">
                <span className="history-overview-icon active" aria-hidden="true">↻</span>
                <div>
                  <p>Interviews to resume</p>
                  <strong>{activeSessions.length}</strong>
                </div>
              </article>
              <article className="history-overview-card latest">
                <span className="history-overview-icon latest" aria-hidden="true">◷</span>
                <div>
                  <p>Most recent report</p>
                  <strong>{latestReport ? formatTimestamp(latestReport.completed_at) : "Not yet available"}</strong>
                </div>
              </article>
            </section>

            {activeSessions.length > 0 && (
              <section className="history-block" aria-labelledby="resumable-sessions-title">
                <div className="history-block-heading">
                  <h2 id="resumable-sessions-title">Active interviews to resume</h2>
                  <p>Unfinished sessions stay here until completed and are never listed in completed reports.</p>
                </div>
                <div className="assignment-list">
                  {activeSessions.map((session) => (
                    <article className="workspace-row history-session-card" key={session.id}>
                      <div className="row-main">
                        <span className="history-card-kicker">Saved session</span>
                        <h3>{session.job_role || "Interview"}</h3>
                        <span className="history-round-label">{session.interview_type === "technical" ? "Technical round" : "HR round"}</span>
                        <p>
                          Phase: {session.phase === "quiz" ? "Coding Challenge" : session.technical_phase === "intro" ? "Conceptual Q&A" : "In Progress"}
                          {session.is_closed_book ? " · Closed-book round" : ""}
                        </p>
                        <span className="row-detail">Last saved {formatTimestamp(session.draft_updated_at || session.updated_at)}</span>
                      </div>
                      <div className="row-actions">
                        <span className="status-badge status-in_progress">In progress</span>
                        <Link
                          className="btn-primary resume-button"
                          to={`/interview?session=${encodeURIComponent(session.id)}`}
                        >
                          Resume interview
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <section className="history-block" aria-labelledby="completed-reports-title">
              <div className="history-block-heading">
                <h2 id="completed-reports-title">Completed final reports</h2>
                <p>Only finished interviews with generated final reports appear here.</p>
              </div>

              {reports.length === 0 ? (
                <div className="workspace-empty">
                  <h3>No completed interview reports yet</h3>
                  <p>Finish an interview session to generate and save your final report here.</p>
                </div>
              ) : (
                <div className="assignment-list">
                  {reports.map((report) => (
                    <article className="workspace-row history-report-card" key={report.id}>
                      <div className="row-main history-report-main">
                        <span className="history-card-kicker">Final report</span>
                        <h3>{report.job_role || "Interview"}</h3>
                        <div className="history-report-meta">
                          <span>{report.session_type === "technical" ? "Technical round" : "HR round"}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatTimestamp(report.completed_at)}</span>
                        </div>
                        <p className="history-report-summary">{report.summary}</p>
                        {report.is_closed_book && (
                          <span className="history-warning-note">Closed-book warnings: {report.tab_warning_count}</span>
                        )}
                      </div>
                      <div className="row-actions history-report-actions">
                        <span className="history-complete-label">Completed</span>
                        <span className="status-badge status-published">{report.recommendation || "Report ready"}</span>
                        {report.overall_score !== null && report.overall_score !== undefined && (
                          <span className="history-score" aria-label={`Overall score ${report.overall_score} out of 100`}>
                            <strong>{report.overall_score}</strong><span>/100</span>
                          </span>
                        )}
                        <Link
                          className="btn-primary history-view-button"
                          to={`/report?session=${encodeURIComponent(report.id)}&view=1`}
                        >
                          View report
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </section>
    </main>
  );
}
