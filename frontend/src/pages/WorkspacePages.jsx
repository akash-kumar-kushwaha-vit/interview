import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import {
  ArrowRight,
  Award,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  Copy,
  FileText,
  History,
  Mic,
  Play,
  Plus,
  TrendingUp,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../store/interviewStore";
import { CandidateLayout, CompanyLayout } from "../components/layouts/PortalLayouts";
import { PageHeader } from "../components/ui/DashboardLayout";
import DataTable from "../components/ui/DataTable";
import { TrendBarChart } from "../components/ui/AnalyticsCharts";
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedPage,
  ChartCard,
  ConfirmationDialog,
  EmptyState,
  SkeletonLoader,
  StaggerContainer,
  StatCard,
  StatusBadge,
} from "../components/ui/AnimatedPrimitives";
import {
  computeClientScheduleState,
  formatCountdown,
  formatLocalDateTime,
  localInputToUtcIso,
  utcIsoToLocalInput,
} from "../utils/scheduleTime";

const EMPTY_HEADERS = {};

function useWorkspaceApi() {
  const { backendUrl } = useInterview();
  return { backendUrl, headers: EMPTY_HEADERS };
}

function formatDuration(minutes) {
  return minutes ? `${minutes} min` : "Not specified";
}

export function CompanyDashboard() {
  const { backendUrl, headers } = useWorkspaceApi();
  const navigate = useNavigate();
  const [assessments, setAssessments] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({ title: "", description: "" });
  const [assignmentAssessmentId, setAssignmentAssessmentId] = useState(null);
  const [candidateEmail, setCandidateEmail] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [assignmentMessage, setAssignmentMessage] = useState("");
  const [invitationToken, setInvitationToken] = useState("");
  const [invitationError, setInvitationError] = useState("");
  const [creatingInvitation, setCreatingInvitation] = useState(false);
  const [scheduleEditId, setScheduleEditId] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({ start_at: "", expires_at: "" });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancellingAssessment, setCancellingAssessment] = useState(false);
  const [rosterAssessmentId, setRosterAssessmentId] = useState(null);
  const [rosterRows, setRosterRows] = useState([]);
  const [loadingRoster, setLoadingRoster] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [assessmentsRes, submissionsRes] = await Promise.all([
        axios.get(`${backendUrl}/api/workspaces/assessments`, { headers }),
        axios.get(`${backendUrl}/api/workspaces/submissions`, { headers }).catch(() => ({ data: [] })),
      ]);
      setAssessments(Array.isArray(assessmentsRes.data) ? assessmentsRes.data : []);
      setSubmissions(Array.isArray(submissionsRes.data) ? submissionsRes.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to load assessments.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const saveAssessment = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!form.title.trim() || !form.description.trim()) {
      setFormError("Add both a title and description to save this draft.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const response = await axios.post(`${backendUrl}/api/workspaces/assessments`, form, { headers });
      setForm({ title: "", description: "" });
      setShowForm(false);
      toast.success("Assessment draft created.");
      await loadWorkspaceData();
      navigate(`/company/assessments/${response.data.id}`);
    } catch (requestError) {
      setFormError(requestError.response?.data?.detail || "Unable to save this draft.");
    } finally {
      setSaving(false);
    }
  };

  const createInvitation = async () => {
    if (creatingInvitation) return;
    setCreatingInvitation(true);
    setInvitationError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/workspaces/companies/invitations`,
        {},
        { headers },
      );
      setInvitationToken(response.data.token);
      toast.success("One-time teammate invitation generated.");
    } catch (requestError) {
      setInvitationError(requestError.response?.data?.detail || "Unable to create an invitation.");
    } finally {
      setCreatingInvitation(false);
    }
  };

  const assignAssessment = async (event, assessmentId) => {
    event.preventDefault();
    if (assigning) return;
    setAssigning(true);
    setAssignmentMessage("");
    try {
      await axios.post(
        `${backendUrl}/api/workspaces/assessments/${assessmentId}/assignments`,
        { candidate_email: candidateEmail },
        { headers },
      );
      setAssignmentMessage("Assessment assigned to the candidate.");
      toast.success("Assessment assigned to candidate.");
      setCandidateEmail("");
      setAssignmentAssessmentId(null);
      await loadWorkspaceData();
      if (rosterAssessmentId === assessmentId) {
        await openRoster(assessmentId);
      }
    } catch (requestError) {
      setAssignmentMessage(requestError.response?.data?.detail || "Unable to assign this test.");
    } finally {
      setAssigning(false);
    }
  };

  const openRoster = async (assessmentId) => {
    setRosterAssessmentId(assessmentId);
    setLoadingRoster(true);
    try {
      const { data } = await axios.get(`${backendUrl}/api/workspaces/assessments/${assessmentId}/assignments`, { headers });
      setRosterRows(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to load assigned candidates.");
    } finally {
      setLoadingRoster(false);
    }
  };

  const revokeCandidateAssignment = async (assessmentId, assignmentId) => {
    try {
      await axios.delete(`${backendUrl}/api/workspaces/assessments/${assessmentId}/assignments/${assignmentId}`, { headers });
      toast.success("Candidate assignment cancelled.");
      await openRoster(assessmentId);
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to cancel candidate assignment.");
    }
  };

  const saveSchedule = async (event, assessmentId) => {
    event.preventDefault();
    if (savingSchedule) return;
    const startUtc = scheduleForm.start_at ? localInputToUtcIso(scheduleForm.start_at) : "";
    const expiresUtc = scheduleForm.expires_at ? localInputToUtcIso(scheduleForm.expires_at) : "";
    if (startUtc && expiresUtc && Date.parse(expiresUtc) <= Date.parse(startUtc)) {
      toast.error("Expiry date/time must be after start date/time.");
      return;
    }
    setSavingSchedule(true);
    try {
      await axios.patch(
        `${backendUrl}/api/workspaces/assessments/${assessmentId}/schedule`,
        { start_at: startUtc, expires_at: expiresUtc },
        { headers },
      );
      toast.success("Assessment schedule updated.");
      setScheduleEditId(null);
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to update schedule.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const confirmCancelAssessment = async () => {
    if (!cancelTarget || cancellingAssessment) return;
    setCancellingAssessment(true);
    try {
      await axios.post(`${backendUrl}/api/workspaces/assessments/${cancelTarget.id}/cancel`, {}, { headers });
      toast.success("Assessment cancelled.");
      setCancelTarget(null);
      await loadWorkspaceData();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to cancel assessment.");
    } finally {
      setCancellingAssessment(false);
    }
  };

  const publishedCount = assessments.filter((a) => a.status === "published").length;
  const draftCount = assessments.filter((a) => a.status === "draft").length;
  const scoredSubmissions = submissions.filter((s) => Number.isFinite(Number(s.score)));
  const avgScore = scoredSubmissions.length
    ? Math.round(scoredSubmissions.reduce((sum, s) => sum + Number(s.score), 0) / scoredSubmissions.length)
    : null;

  const submissionChartItems = submissions.slice(0, 6).reverse().map((s) => ({
    id: s.id,
    label: (s.candidate_name || s.candidate_email || "Candidate").split(" ")[0],
    score: s.score,
  }));

  const submissionColumns = [
    {
      key: "candidate_name",
      label: "Candidate",
      sortable: true,
      render: (row) => (
        <div>
          <p className="font-semibold text-[var(--text-heading)]">{row.candidate_name || row.candidate_email}</p>
          <p className="text-xs text-[var(--text-muted)]">{row.candidate_email}</p>
        </div>
      ),
    },
    {
      key: "assessment_title",
      label: "Assessment",
      sortable: true,
    },
    {
      key: "score",
      label: "Score",
      sortable: true,
      render: (row) => <StatusBadge status="submitted" label={row.score != null ? `${row.score}%` : "Pending"} />,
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
    <CompanyLayout breadcrumbs={[{ label: "Dashboard" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Company Workspace"
          title="Assessments & Hiring"
          description="Create multi-round assessments, invite teammates, assign candidates, and review submissions."
          actions={(
            <>
              <button className="btn-ghost" type="button" onClick={createInvitation} disabled={creatingInvitation}>
                <UserPlus size={15} />
                {creatingInvitation ? "Creating invite…" : "Invite teammate"}
              </button>
              <Link className="btn-ghost" to="/company/submissions">
                <ClipboardCheck size={15} /> All submissions
              </Link>
              <AnimatedButton
                className="w-auto"
                onClick={() => {
                  setForm({ title: "", description: "" });
                  setShowForm(true);
                }}
              >
                <Plus size={15} /> Create assessment
              </AnimatedButton>
            </>
          )}
        />

        {error && (
          <div className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red-text)]" role="alert">
            {error}
          </div>
        )}
        {invitationError && (
          <div className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red-text)]" role="alert">
            {invitationError}
          </div>
        )}

        {invitationToken && (
          <AnimatedCard className="p-5 border-[rgba(99,102,241,0.35)] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[var(--text-heading)]">One-time teammate invitation</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(invitationToken);
                    toast.success("Invitation token copied.");
                  }}
                >
                  <Copy size={13} /> Copy
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setInvitationToken("")}>
                  Dismiss
                </button>
              </div>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Share this one-time token with a teammate. It expires in 7 days.
            </p>
            <code className="block rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 font-mono text-xs text-[var(--accent-text)] break-all">
              {invitationToken}
            </code>
          </AnimatedCard>
        )}

        {showForm && (
          <AnimatedCard className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text-heading)]">Create an assessment draft</h2>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
            <form className="space-y-4" onSubmit={saveAssessment}>
              <div className="form-group">
                <label className="form-label" htmlFor="assessment-title">Title</label>
                <input
                  autoFocus
                  className="text-input"
                  id="assessment-title"
                  maxLength={200}
                  placeholder="e.g. Senior Backend Engineer Assessment"
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="assessment-description">Description</label>
                <textarea
                  className="text-input"
                  id="assessment-description"
                  maxLength={10000}
                  rows={3}
                  placeholder="Summarize role scope, expected skills, and round expectations."
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  required
                />
              </div>
              {formError && <p className="text-xs text-[var(--red-text)]" role="alert">{formError}</p>}
              <AnimatedButton type="submit" loading={saving} className="w-auto">
                {saving ? "Saving draft…" : "Save draft & open builder"}
              </AnimatedButton>
            </form>
          </AnimatedCard>
        )}

        {loading ? (
          <>
            <SkeletonLoader rows={4} variant="cards" />
            <SkeletonLoader rows={3} />
          </>
        ) : (
          <>
            {/* KPI Bento Row */}
            <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                icon={Briefcase}
                label="Published assessments"
                value={publishedCount}
                sublabel={`${draftCount} draft${draftCount === 1 ? "" : "s"} in progress`}
              />
              <StatCard
                icon={ClipboardCheck}
                label="Completed submissions"
                value={submissions.length}
                sublabel="Ready for recruiter review"
                tone="success"
              />
              <StatCard
                icon={Award}
                label="Average submission score"
                value={avgScore != null ? avgScore : "—"}
                suffix={avgScore != null ? "%" : ""}
                sublabel={scoredSubmissions.length ? `Across ${scoredSubmissions.length} scored` : "No scored submissions yet"}
                tone="accent"
              />
              <StatCard
                icon={Users}
                label="Total assessments"
                value={assessments.length}
                sublabel="Company test library"
                tone="neutral"
              />
            </StaggerContainer>

            {/* Assessments List + Recent Submission Trend */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <section className="lg:col-span-8 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-heading)]">Your assessments</h2>
                  <span className="text-xs text-[var(--text-muted)]">{assessments.length} total</span>
                </div>

                {assessments.length === 0 ? (
                  <EmptyState
                    icon={Briefcase}
                    title="No assessments yet"
                    description="Create your first assessment to configure interview rounds, coding questions, and candidate invitations."
                    action={(
                      <AnimatedButton onClick={() => setShowForm(true)} className="w-auto">
                        <Plus size={15} /> Create assessment
                      </AnimatedButton>
                    )}
                  />
                ) : (
                  <div className="space-y-3">
                    {assessments.map((assessment) => (
                      <AnimatedCard key={assessment.id} className="p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold text-[var(--text-heading)]">{assessment.title}</h3>
                              <StatusBadge status={assessment.status} />
                              {assessment.status !== "cancelled" && assessment.schedule_status && assessment.schedule_status !== "always_open" && (
                                <StatusBadge
                                  status={assessment.schedule_status}
                                  label={
                                    assessment.schedule_status === "upcoming"
                                      ? "Scheduled"
                                      : assessment.schedule_status === "expired"
                                        ? "Window ended"
                                        : "Window open"
                                  }
                                />
                              )}
                            </div>
                            <p className="text-sm text-[var(--text-secondary)] line-clamp-2">{assessment.description}</p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)] pt-1">
                              <span className="inline-flex items-center gap-1">
                                <Clock size={12} aria-hidden="true" /> {formatDuration(assessment.duration_minutes)}
                              </span>
                              <span>{assessment.assigned_count || 0} assigned · {assessment.submitted_count || 0} submitted</span>
                              {(assessment.schedule_start_at || assessment.schedule_expires_at) && (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock size={12} aria-hidden="true" />
                                  {assessment.schedule_start_at ? `Start: ${formatLocalDateTime(assessment.schedule_start_at)}` : "Starts anytime"}
                                  {assessment.schedule_expires_at ? ` · Ends: ${formatLocalDateTime(assessment.schedule_expires_at)}` : ""}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {assessment.status === "draft" && (
                              <Link className="btn-primary btn-sm" to={`/company/assessments/${assessment.id}`}>
                                Continue building
                              </Link>
                            )}
                            {assessment.status !== "cancelled" && (
                              <button
                                className="btn-ghost btn-sm"
                                type="button"
                                onClick={() => {
                                  if (scheduleEditId === assessment.id) {
                                    setScheduleEditId(null);
                                  } else {
                                    setScheduleEditId(assessment.id);
                                    setScheduleForm({
                                      start_at: utcIsoToLocalInput(assessment.schedule_start_at),
                                      expires_at: utcIsoToLocalInput(assessment.schedule_expires_at),
                                    });
                                  }
                                }}
                              >
                                <CalendarClock size={13} /> Schedule
                              </button>
                            )}
                            {assessment.status === "published" && assessment.coding_enabled && (
                              <button
                                className="btn-ghost btn-sm"
                                type="button"
                                onClick={() => {
                                  setAssignmentMessage("");
                                  setAssignmentAssessmentId(
                                    assignmentAssessmentId === assessment.id ? null : assessment.id,
                                  );
                                }}
                              >
                                Assign candidate
                              </button>
                            )}
                            {(assessment.assigned_count || 0) > 0 && (
                              <button
                                className="btn-ghost btn-sm"
                                type="button"
                                onClick={() => {
                                  if (rosterAssessmentId === assessment.id) setRosterAssessmentId(null);
                                  else openRoster(assessment.id);
                                }}
                              >
                                <Users size={13} /> Candidates ({assessment.assigned_count})
                              </button>
                            )}
                            {assessment.status !== "cancelled" && (
                              <button
                                className="btn-ghost btn-sm text-[var(--red-text)]"
                                type="button"
                                onClick={() => setCancelTarget(assessment)}
                              >
                                <XCircle size={13} /> Cancel
                              </button>
                            )}
                          </div>
                        </div>

                        {scheduleEditId === assessment.id && (
                          <form
                            className="border-t border-[var(--border)] pt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end"
                            onSubmit={(e) => saveSchedule(e, assessment.id)}
                          >
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-[var(--text-secondary)]">Start date/time (local)</label>
                              <input
                                type="datetime-local"
                                className="text-input min-h-[38px] h-[38px]"
                                value={scheduleForm.start_at}
                                onChange={(e) => setScheduleForm((p) => ({ ...p, start_at: e.target.value }))}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-medium text-[var(--text-secondary)]">End date/time (local)</label>
                              <input
                                type="datetime-local"
                                className="text-input min-h-[38px] h-[38px]"
                                value={scheduleForm.expires_at}
                                onChange={(e) => setScheduleForm((p) => ({ ...p, expires_at: e.target.value }))}
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <AnimatedButton className="btn-sm w-auto h-[38px]" type="submit" loading={savingSchedule}>
                                Save schedule
                              </AnimatedButton>
                              <button type="button" className="btn-ghost btn-sm h-[38px]" onClick={() => setScheduleEditId(null)}>
                                Close
                              </button>
                            </div>
                          </form>
                        )}

                        {rosterAssessmentId === assessment.id && (
                          <div className="border-t border-[var(--border)] pt-3 space-y-2">
                            <p className="text-xs font-semibold text-[var(--text-heading)]">Assigned Candidates</p>
                            {loadingRoster ? (
                              <p className="text-xs text-[var(--text-muted)]">Loading candidates…</p>
                            ) : rosterRows.length === 0 ? (
                              <p className="text-xs text-[var(--text-muted)]">No candidates assigned.</p>
                            ) : (
                              <ul className="space-y-1.5 text-xs">
                                {rosterRows.map((cand) => (
                                  <li key={cand.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
                                    <div>
                                      <strong className="text-[var(--text-heading)]">{cand.candidate_name}</strong>{" "}
                                      <span className="text-[var(--text-muted)]">({cand.candidate_email})</span>
                                      {cand.warning_count > 0 && (
                                        <span className="ml-2 text-[var(--yellow-text)]">· {cand.warning_count} warnings</span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <StatusBadge status={cand.status} />
                                      {cand.status !== "submitted" && cand.status !== "cancelled" && (
                                        <button
                                          type="button"
                                          className="btn-ghost btn-sm text-[var(--red-text)]"
                                          onClick={() => revokeCandidateAssignment(assessment.id, cand.id)}
                                        >
                                          Revoke
                                        </button>
                                      )}
                                    </div>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}

                        {assignmentAssessmentId === assessment.id && (
                          <form
                            className="border-t border-[var(--border)] pt-3 flex flex-col sm:flex-row sm:items-end gap-2.5"
                            onSubmit={(event) => assignAssessment(event, assessment.id)}
                          >
                            <div className="flex-1 space-y-1">
                              <label className="text-xs font-medium text-[var(--text-secondary)]" htmlFor={`candidate-email-${assessment.id}`}>
                                Candidate account email
                              </label>
                              <input
                                className="text-input min-h-[38px] h-[38px]"
                                id={`candidate-email-${assessment.id}`}
                                type="email"
                                placeholder="candidate@example.com"
                                value={candidateEmail}
                                onChange={(event) => setCandidateEmail(event.target.value)}
                                required
                              />
                            </div>
                            <AnimatedButton className="btn-sm w-auto h-[38px]" type="submit" loading={assigning}>
                              Assign test
                            </AnimatedButton>
                          </form>
                        )}
                      </AnimatedCard>
                    ))}
                  </div>
                )}

                {assignmentMessage && (
                  <p className="text-xs font-medium text-[var(--accent-text)]" role="status">{assignmentMessage}</p>
                )}
              </section>

              <aside className="lg:col-span-4 space-y-4">
                <ChartCard
                  title="Recent Submission Scores"
                  subtitle="Latest evaluated candidate submissions"
                >
                  <TrendBarChart
                    items={submissionChartItems}
                    emptyText="Submission scores appear once candidates complete assigned assessments."
                  />
                </ChartCard>
              </aside>
            </div>

            {submissions.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-heading)]">Recent Candidate Submissions</h2>
                  <Link className="text-xs font-semibold text-[var(--accent-text)] hover:underline no-underline" to="/company/submissions">
                    Open full queue →
                  </Link>
                </div>
                <DataTable
                  rows={submissions.slice(0, 8)}
                  columns={submissionColumns}
                  searchFields={["candidate_name", "candidate_email", "assessment_title"]}
                  searchPlaceholder="Filter recent candidates…"
                  pageSize={5}
                />
              </section>
            )}
            <ConfirmationDialog
              open={Boolean(cancelTarget)}
              title="Cancel this assessment?"
              description={`Cancelling "${cancelTarget?.title || ""}" prevents candidates from starting unattempted invitations. Existing submissions stay intact.`}
              confirmLabel={cancellingAssessment ? "Cancelling…" : "Confirm cancel"}
              cancelLabel="Keep active"
              tone="danger"
              busy={cancellingAssessment}
              onCancel={() => !cancellingAssessment && setCancelTarget(null)}
              onConfirm={confirmCancelAssessment}
            />
          </>
        )}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CandidateDashboard() {
  const { backendUrl, headers } = useWorkspaceApi();
  const { user } = useInterview();
  const [assignments, setAssignments] = useState([]);
  const [activeInterviews, setActiveInterviews] = useState([]);
  const [completedReports, setCompletedReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submission, setSubmission] = useState(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [assignmentsRes, activeRes, reportsRes] = await Promise.all([
        axios.get(`${backendUrl}/api/workspaces/assignments`, { headers }),
        axios.get(`${backendUrl}/api/interview/sessions`, { headers }).catch(() => ({ data: [] })),
        axios.get(`${backendUrl}/api/interview/reports`, { headers }).catch(() => ({ data: [] })),
      ]);
      const list = Array.isArray(assignmentsRes.data) ? assignmentsRes.data : [];
      setAssignments(list);
      if (list[0]?.server_now) {
        setServerOffsetMs(Number(list[0].server_now) * 1000 - Date.now());
      }
      setActiveInterviews(Array.isArray(activeRes.data) ? activeRes.data : []);
      setCompletedReports(Array.isArray(reportsRes.data) ? reportsRes.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to load assigned tests.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const serverNowMs = nowTick + serverOffsetMs;

  const openAssignment = async (assignment) => {
    if (assignment.status === "submitted") {
      setError("");
      try {
        const response = await axios.get(
          `${backendUrl}/api/workspaces/assignments/${assignment.id}/${assignment.coding_enabled ? "coding" : "submission"}`,
          { headers },
        );
        setSubmission(assignment.coding_enabled
          ? {
            title: response.data.title,
            company: response.data.company,
            submission: response.data.submission,
          }
          : response.data);
      } catch (requestError) {
        setError(requestError.response?.data?.detail || "Unable to view the submission.");
      }
      return;
    }
    navigate(`/candidate/assignments/${encodeURIComponent(assignment.id)}`);
  };

  const scoredReports = completedReports.filter((r) => Number.isFinite(Number(r.overall_score)));
  const avgReportScore = scoredReports.length
    ? Math.round(scoredReports.reduce((sum, r) => sum + Number(r.overall_score), 0) / scoredReports.length)
    : null;
  const submittedAssignments = assignments.filter((a) => a.status === "submitted");
  const pendingAssignments = assignments.filter((a) => a.status !== "submitted");

  const trendItems = completedReports.slice(0, 6).reverse().map((r) => ({
    id: r.id,
    label: (r.job_role || r.session_type || "Session").split(" ")[0],
    score: r.overall_score,
  }));

  return (
    <CandidateLayout breadcrumbs={[{ label: "Dashboard" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Candidate Portal"
          title={`Welcome back, ${user?.name?.split(" ")[0] || "Candidate"}`}
          description="Track upcoming company assessments, resume active sessions, and review your completed reports."
          actions={(
            <>
              <Link className="btn-ghost" to="/candidate/reports">
                <History size={15} /> Report History
              </Link>
              <Link className="btn-primary w-auto" to="/candidate/interviews">
                <Mic size={15} /> Start Mock Interview
              </Link>
            </>
          )}
        />

        {error && (
          <div className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-3 text-sm text-[var(--red-text)]" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <>
            <SkeletonLoader rows={4} variant="cards" />
            <SkeletonLoader rows={3} />
          </>
        ) : (
          <>
            {/* Bento KPI Row */}
            <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                icon={CheckCircle2}
                label="Interviews completed"
                value={completedReports.length}
                sublabel="Verified final reports"
                tone="success"
              />
              <StatCard
                icon={TrendingUp}
                label="Average interview score"
                value={avgReportScore != null ? avgReportScore : "—"}
                suffix={avgReportScore != null ? "%" : ""}
                sublabel={scoredReports.length ? `Based on ${scoredReports.length} reports` : "Complete an interview to score"}
              />
              <StatCard
                icon={Code2}
                label="Assigned assessments"
                value={pendingAssignments.length}
                sublabel={`${submittedAssignments.length} submitted`}
                tone="warning"
              />
              <StatCard
                icon={Play}
                label="Active sessions to resume"
                value={activeInterviews.length}
                sublabel={activeInterviews.length ? "Drafts saved on server" : "No unfinished drafts"}
                tone="neutral"
              />
            </StaggerContainer>

            {/* Active Interviews Banner */}
            {activeInterviews.length > 0 && (
              <section className="space-y-3" aria-labelledby="candidate-resume-title">
                <div className="flex items-center justify-between">
                  <h2 id="candidate-resume-title" className="text-base font-semibold text-[var(--text-heading)]">
                    Active interviews in progress
                  </h2>
                  <span className="text-xs text-[var(--text-muted)]">Resumes with latest saved answer &amp; code draft</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeInterviews.map((session) => (
                    <AnimatedCard key={session.id} interactive className="p-5 flex items-center justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-[var(--text-heading)] truncate">{session.job_role}</h3>
                          <StatusBadge status="in_progress" />
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {session.interview_type === "technical" ? "Technical Round" : "HR Round"}
                          {session.is_closed_book ? " · Closed-book" : ""}
                        </p>
                      </div>
                      <Link className="btn-primary btn-sm shrink-0" to={`/interview?session=${encodeURIComponent(session.id)}`}>
                        Resume <ArrowRight size={13} />
                      </Link>
                    </AnimatedCard>
                  ))}
                </div>
              </section>
            )}

            {/* Main Bento Split: Assigned Tests + Trends & Quick Practice */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <section className="lg:col-span-8 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-heading)]">Your assigned tests</h2>
                  <span className="text-xs text-[var(--text-muted)]">{assignments.length} assigned</span>
                </div>

                {assignments.length === 0 ? (
                  <EmptyState
                    icon={FileText}
                    title="No tests assigned yet"
                    description="When a company invites you to an assessment, it will appear here with instructions and duration details."
                    action={(
                      <Link className="btn-primary w-auto" to="/practice">
                        Practice mock interview
                      </Link>
                    )}
                  />
                ) : (
                  <div className="space-y-3">
                    {assignments.map((assignment) => {
                      const sched = computeClientScheduleState(assignment, serverNowMs);
                      const isCancelled = assignment.status === "cancelled";
                      const isSubmitted = assignment.status === "submitted";
                      const badgeStatus = isSubmitted
                        ? "submitted"
                        : isCancelled
                          ? "cancelled"
                          : assignment.status === "in_progress"
                            ? "in_progress"
                            : sched.status === "upcoming"
                              ? "upcoming"
                              : sched.status === "expired"
                                ? "expired"
                                : "assigned";
                      const blocked = assignment.status === "assigned" && !sched.canStart;

                      return (
                        <AnimatedCard key={assignment.id} interactive className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-semibold text-[var(--text-heading)]">{assignment.title}</h3>
                              <StatusBadge status={badgeStatus} />
                            </div>
                            <p className="text-sm text-[var(--text-secondary)]">{assignment.company}</p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)] pt-0.5">
                              <span className="inline-flex items-center gap-1">
                                <Clock size={12} aria-hidden="true" /> Duration: {formatDuration(assignment.duration_minutes)}
                              </span>
                              {(assignment.schedule_start_at || assignment.schedule_expires_at) && (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock size={12} aria-hidden="true" />
                                  {assignment.schedule_start_at ? `Opens: ${formatLocalDateTime(assignment.schedule_start_at)}` : "Open"}
                                  {assignment.schedule_expires_at ? ` · Closes: ${formatLocalDateTime(assignment.schedule_expires_at)}` : ""}
                                </span>
                              )}
                            </div>
                            {assignment.status === "assigned" && sched.status === "upcoming" && (
                              <p className="text-xs font-medium text-[var(--yellow-text)]">
                                Starts in {formatCountdown(sched.startsInSec)}
                              </p>
                            )}
                            {isCancelled && assignment.cancellation_reason && (
                              <p className="text-xs text-[var(--red-text)]">{assignment.cancellation_reason}</p>
                            )}
                          </div>

                          <button
                            className={isSubmitted || isCancelled || blocked ? "btn-ghost shrink-0" : "btn-primary w-auto shrink-0"}
                            type="button"
                            disabled={isCancelled || blocked}
                            onClick={() => openAssignment(assignment)}
                          >
                            {isCancelled
                              ? "Cancelled"
                              : isSubmitted
                                ? "View submission"
                                : assignment.status === "in_progress"
                                  ? "Continue"
                                  : blocked
                                    ? (sched.status === "upcoming" ? `Starts in ${formatCountdown(sched.startsInSec)}` : "Expired")
                                    : "Start"}
                          </button>
                        </AnimatedCard>
                      );
                    })}
                  </div>
                )}

                {submission && (
                  <AnimatedCard className="p-5 space-y-2 border-[var(--primary)]" aria-labelledby="submission-title">
                    <div className="flex items-center justify-between">
                      <h3 id="submission-title" className="text-base font-semibold text-[var(--text-heading)]">
                        {submission.title} · Submission
                      </h3>
                      <button className="btn-ghost btn-sm" type="button" onClick={() => setSubmission(null)}>Close</button>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">{submission.company} · Submitted</p>
                    {submission.submission?.total_score !== undefined ? (
                      <p className="text-sm text-[var(--text)]">
                        Your assessment score: <strong>{submission.submission.total_score}%</strong>
                      </p>
                    ) : (
                      <>
                        <p className="text-sm text-[var(--text-secondary)]">{submission.description}</p>
                        {submission.submission?.executive_summary?.performance && (
                          <p className="text-sm text-[var(--text)]">{submission.submission.executive_summary.performance}</p>
                        )}
                      </>
                    )}
                  </AnimatedCard>
                )}
              </section>

              <aside className="lg:col-span-4 space-y-4">
                <ChartCard
                  title="Performance Trend"
                  subtitle="Recent completed interview scores"
                  action={(
                    <Link className="text-xs font-semibold text-[var(--accent-text)] hover:underline no-underline" to="/candidate/reports">
                      Reports →
                    </Link>
                  )}
                >
                  <TrendBarChart
                    items={trendItems}
                    emptyText="Finish a mock interview to see your score progression."
                  />
                </ChartCard>

                <AnimatedCard className="p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[var(--text-heading)]">Resume &amp; Preparation</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Keep your resume indexed for personalized technical questions and practice anytime in the coding workspace.
                  </p>
                  <div className="flex flex-col gap-2 pt-1">
                    <Link className="btn-ghost w-full justify-start" to="/candidate/resume">
                      <FileText size={14} /> Manage my resume
                    </Link>
                    <Link className="btn-ghost w-full justify-start" to="/candidate/coding">
                      <Code2 size={14} /> Coding practice
                    </Link>
                  </div>
                </AnimatedCard>
              </aside>
            </div>
          </>
        )}
      </AnimatedPage>
    </CandidateLayout>
  );
}
