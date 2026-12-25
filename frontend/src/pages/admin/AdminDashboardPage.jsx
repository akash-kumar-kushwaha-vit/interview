import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  Activity,
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Code2,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { useInterview } from "../../store/interviewStore";
import { AdminLayout } from "../../components/layouts/PortalLayouts";
import { PageHeader } from "../../components/ui/DashboardLayout";
import { TrendBarChart } from "../../components/ui/AnalyticsCharts";
import {
  AnimatedCard,
  AnimatedPage,
  ChartCard,
  SkeletonLoader,
  StaggerContainer,
  StatCard,
  StatusBadge,
} from "../../components/ui/AnimatedPrimitives";

const RANGE_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "custom", label: "Custom" },
];

const EMPTY_HEADERS = {};

function useAdminHeaders() {
  const { backendUrl } = useInterview();
  return { backendUrl, headers: EMPTY_HEADERS };
}

export function AdminDashboardPage() {
  const { backendUrl, headers } = useAdminHeaders();
  const [range, setRange] = useState("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { range };
      if (range === "custom" && customFrom) params.from = customFrom;
      if (range === "custom" && customTo) params.to = customTo;
      const res = await axios.get(`${backendUrl}/api/admin/dashboard`, {
        headers,
        params,
        withCredentials: true,
      });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.detail || "Unable to load admin overview.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, customFrom, customTo, headers, range]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const stats = data?.stats || {};
  const charts = data?.charts || {};

  return (
    <AdminLayout breadcrumbs={[{ label: "Dashboard" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Administration"
          title="Platform Overview"
          description="Live governance across registered candidates, company verifications, assessments, and proctoring signals."
          actions={(
            <div className="flex flex-wrap items-center gap-2">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    range === opt.id
                      ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {range === "custom" && (
                <div className="flex items-center gap-2">
                  <input type="date" className="text-input h-8 min-h-8 text-xs" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label="Start date" />
                  <input type="date" className="text-input h-8 min-h-8 text-xs" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label="End date" />
                </div>
              )}
            </div>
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
            <SkeletonLoader rows={4} />
          </>
        ) : (
          <>
            {/* Dynamic Bento Statistics */}
            <StaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard icon={Users} label="Total candidates" value={stats.total_candidates ?? 0} tone="accent" />
              <StatCard icon={Building2} label="Total companies" value={stats.total_companies ?? 0} sublabel={`${stats.approved_companies ?? 0} approved`} />
              <StatCard icon={Clock} label="Pending approvals" value={stats.pending_approvals ?? 0} tone="warning" sublabel="Awaiting admin review" />
              <StatCard icon={ShieldAlert} label="Suspended accounts" value={stats.suspended_accounts ?? 0} tone="danger" sublabel={`${stats.rejected_companies ?? 0} rejected companies`} />
              <StatCard icon={Briefcase} label="Active assessments" value={stats.active_assessments ?? 0} />
              <StatCard icon={Mic} label="Interview sessions" value={stats.total_interviews ?? 0} sublabel={`${stats.completed_interviews ?? 0} completed`} tone="success" />
              <StatCard icon={Code2} label="Coding submissions" value={stats.coding_submissions ?? 0} tone="accent" />
              <StatCard icon={AlertTriangle} label="Proctoring violations" value={stats.proctoring_violations ?? 0} tone="warning" />
            </StaggerContainer>

            {/* Analytics Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <ChartCard title="Candidate Registrations" subtitle="Daily account registrations in selected period">
                <TrendBarChart
                  items={(charts.candidate_growth || []).slice(-10).map((d) => ({ id: d.date, label: d.date, score: d.count }))}
                  emptyText="No candidate registrations recorded in this range."
                />
              </ChartCard>
              <ChartCard title="Company Registrations" subtitle="Daily organization applications in selected period">
                <TrendBarChart
                  items={(charts.company_growth || []).slice(-10).map((d) => ({ id: d.date, label: d.date, score: d.count }))}
                  emptyText="No company registrations recorded in this range."
                />
              </ChartCard>
              <ChartCard title="Interview Activity" subtitle="AI interview sessions initiated">
                <TrendBarChart
                  items={(charts.interview_activity || []).slice(-10).map((d) => ({ id: d.date, label: d.date, score: d.count }))}
                  emptyText="No interview sessions recorded in this range."
                />
              </ChartCard>
              <ChartCard title="Company Approval Distribution" subtitle="Current verification breakdown">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  {(charts.approval_distribution || []).map((item) => (
                    <div key={item.status} className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-center space-y-1.5">
                      <StatusBadge status={item.status.toLowerCase()} label={item.label} />
                      <p className="text-2xl font-bold text-[var(--text-heading)]">{item.count}</p>
                    </div>
                  ))}
                </div>
              </ChartCard>
            </div>

            {/* Operational Queues */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <AnimatedCard className="lg:col-span-6 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-heading)]">Pending Company Approvals</h2>
                  <Link className="text-xs font-semibold text-[var(--accent-text)] hover:underline no-underline" to="/admin/approvals">
                    Review queue →
                  </Link>
                </div>
                {(data?.pending_requests || []).length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4">No pending company verification requests.</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.pending_requests.map((comp) => (
                      <div key={comp.id} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-heading)] truncate">{comp.name}</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">{comp.official_email} · {comp.industry || "Organization"}</p>
                        </div>
                        <Link className="btn-primary btn-sm shrink-0" to="/admin/approvals">Review</Link>
                      </div>
                    ))}
                  </div>
                )}
              </AnimatedCard>

              <AnimatedCard className="lg:col-span-6 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-heading)]">Recent Administrative Audit Logs</h2>
                  <Link className="text-xs font-semibold text-[var(--accent-text)] hover:underline no-underline" to="/admin/audit-logs">
                    All logs →
                  </Link>
                </div>
                {(data?.recent_activity || []).length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4">No administrative actions recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {data.recent_activity.slice(0, 6).map((log) => (
                      <div key={log.id} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-[var(--text-heading)]">{log.action}</span>
                          <p className="text-[var(--text-muted)] truncate">{log.admin_email} · {log.target_type} {log.target_id.slice(0, 8)}</p>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                          {new Date(log.created_at * 1000).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </AnimatedCard>
            </div>
          </>
        )}
      </AnimatedPage>
    </AdminLayout>
  );
}

export function AdminAnalyticsPage() {
  const { backendUrl, headers } = useAdminHeaders();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/admin/analytics?range=30d`, { headers, withCredentials: true })
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  return (
    <AdminLayout breadcrumbs={[{ label: "Analytics" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader eyebrow="Administration" title="Platform Analytics" description="Cross-platform assessment completion, proctoring breakdowns, and 30-day growth trends." />
        {loading ? <SkeletonLoader rows={4} variant="cards" /> : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard icon={Users} label="Candidates" value={data?.summary?.candidate_count ?? 0} />
              <StatCard icon={Building2} label="Companies" value={data?.summary?.company_count ?? 0} />
              <StatCard icon={CheckCircle2} label="Completion Rate" value={data?.summary?.completion_rate ?? 0} suffix="%" tone="success" />
              <StatCard icon={Activity} label="Avg Coding Score" value={data?.summary?.average_assignment_score ?? "—"} suffix={data?.summary?.average_assignment_score != null ? "%" : ""} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <ChartCard title="Interview Activity (30d)">
                <TrendBarChart items={(data?.interview_activity || []).slice(-10).map((d) => ({ id: d.date, label: d.date, score: d.count }))} />
              </ChartCard>
              <ChartCard title="Proctoring Event Breakdown">
                {(data?.violation_breakdown || []).length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">No proctoring events recorded in the last 30 days.</p>
                ) : (
                  <div className="space-y-2.5 pt-2">
                    {data.violation_breakdown.map((row) => (
                      <div key={row.event_type} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs">
                        <span className="font-mono font-medium text-[var(--text-heading)]">{row.event_type}</span>
                        <span className="font-bold text-[var(--accent-text)]">{row.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </ChartCard>
            </div>
          </>
        )}
      </AnimatedPage>
    </AdminLayout>
  );
}
