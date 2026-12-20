import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { ArrowRight, CheckCircle2, Clock, FileText, Mic, Play, RefreshCw } from "lucide-react";
import { useInterview } from "../store/interviewStore";
import DashboardLayout, { PageHeader } from "../components/ui/DashboardLayout";
import {
  AnimatedCard,
  AnimatedPage,
  EmptyState,
  SkeletonLoader,
  StaggerContainer,
  StatCard,
  StatusBadge,
} from "../components/ui/AnimatedPrimitives";

function formatTimestamp(unixSeconds) {
  if (!unixSeconds) return "Recently";
  return new Date(Number(unixSeconds) * 1000).toLocaleString();
}

export default function ReportHistoryPage() {
  const { backendUrl, user } = useInterview();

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
    <DashboardLayout workspace="candidate" breadcrumbs={[{ label: "Report History" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Candidate Workspace"
          title="Report History"
          description="Review completed final evaluation reports or resume an active interview session."
          actions={(
            <>
              <Link className="btn-ghost" to="/candidate">Assigned tests</Link>
              <Link className="btn-primary w-auto" to="/practice">
                <Mic size={15} /> Start new interview
              </Link>
            </>
          )}
        />

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red-text)]" role="alert">
            <p>{error}</p>
            <button type="button" className="btn-ghost btn-sm" onClick={loadHistory}>
              <RefreshCw size={13} /> Retry
            </button>
          </div>
        )}

        {loading ? (
          <>
            <SkeletonLoader rows={3} variant="cards" />
            <SkeletonLoader rows={3} />
          </>
        ) : (
          <>
            <StaggerContainer className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                icon={CheckCircle2}
                label="Completed final reports"
                value={reports.length}
                tone="success"
              />
              <StatCard
                icon={Play}
                label="Active sessions to resume"
                value={activeSessions.length}
                tone="accent"
              />
              <StatCard
                icon={Clock}
                label="Most recent report"
                value={latestReport ? formatTimestamp(latestReport.completed_at) : "None yet"}
                tone="neutral"
              />
            </StaggerContainer>

            {activeSessions.length > 0 && (
              <section className="space-y-3" aria-labelledby="resumable-sessions-title">
                <div>
                  <h2 id="resumable-sessions-title" className="text-base font-semibold text-[var(--text-heading)]">
                    Active interviews to resume
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Unfinished sessions stay separate here until completed and never appear in completed reports.
                  </p>
                </div>
                <div className="space-y-3">
                  {activeSessions.map((session) => (
                    <AnimatedCard key={session.id} interactive className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[var(--text-heading)]">{session.job_role || "Interview"}</h3>
                          <StatusBadge status="in_progress" />
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {session.interview_type === "technical" ? "Technical round" : "HR round"} ·{" "}
                          {session.phase === "quiz" ? "Coding Challenge" : session.technical_phase === "intro" ? "Conceptual Q&A" : "In Progress"}
                          {session.is_closed_book ? " · Closed-book round" : ""}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Last saved {formatTimestamp(session.draft_updated_at || session.updated_at)}
                        </p>
                      </div>
                      <Link
                        className="btn-primary w-auto shrink-0"
                        to={`/interview?session=${encodeURIComponent(session.id)}`}
                      >
                        Resume interview <ArrowRight size={14} />
                      </Link>
                    </AnimatedCard>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-3" aria-labelledby="completed-reports-title">
              <div>
                <h2 id="completed-reports-title" className="text-base font-semibold text-[var(--text-heading)]">
                  Completed final reports
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Only finished interviews with verified final evaluations appear here.
                </p>
              </div>

              {reports.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No completed interview reports yet"
                  description="Finish an interview session to generate and save your final report here."
                  action={<Link className="btn-primary w-auto" to="/practice">Start an interview</Link>}
                />
              ) : (
                <div className="space-y-3">
                  {reports.map((report) => (
                    <AnimatedCard key={report.id} interactive className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[var(--text-heading)]">{report.job_role || "Interview"}</h3>
                          <StatusBadge status="completed" label={report.recommendation || "Completed"} />
                          {report.overall_score !== null && report.overall_score !== undefined && (
                            <StatusBadge status="accent" label={`${report.overall_score}/100`} />
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-muted)]">
                          {report.session_type === "technical" ? "Technical round" : "HR round"} · Completed {formatTimestamp(report.completed_at)}
                          {report.is_closed_book ? ` · Closed-book warnings: ${report.tab_warning_count}` : ""}
                        </p>
                        <p className="text-sm text-[var(--text-secondary)] line-clamp-2">{report.summary}</p>
                      </div>
                      <Link
                        className="btn-primary w-auto shrink-0"
                        to={`/report?session=${encodeURIComponent(report.id)}&view=1`}
                      >
                        View report <ArrowRight size={14} />
                      </Link>
                    </AnimatedCard>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </AnimatedPage>
    </DashboardLayout>
  );
}
