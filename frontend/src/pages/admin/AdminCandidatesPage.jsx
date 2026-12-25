import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Eye, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../../store/interviewStore";
import { AdminLayout } from "../../components/layouts/PortalLayouts";
import { PageHeader } from "../../components/ui/DashboardLayout";
import DataTable from "../../components/ui/DataTable";
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedPage,
  SkeletonLoader,
  StatusBadge,
} from "../../components/ui/AnimatedPrimitives";

const EMPTY_HEADERS = {};

export default function AdminCandidatesPage() {
  const { backendUrl } = useInterview();
  const headers = EMPTY_HEADERS;

  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${backendUrl}/api/admin/candidates`, { headers, withCredentials: true });
      setCandidates(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to load candidates.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  const inspectCandidate = async (id) => {
    try {
      const { data } = await axios.get(`${backendUrl}/api/admin/candidates/${id}`, { headers, withCredentials: true });
      setDetail(data);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to load candidate profile.");
    }
  };

  const reactivateCandidate = async (cand) => {
    try {
      await axios.patch(`${backendUrl}/api/admin/candidates/${cand.id}/reactivate`, {}, { headers, withCredentials: true });
      toast.success("Candidate account reactivated.");
      await loadCandidates();
      if (detail?.candidate?.id === cand.id) inspectCandidate(cand.id);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to reactivate account.");
    }
  };

  const confirmSuspend = async () => {
    if (!suspendTarget || reason.trim().length < 5) {
      toast.error("Enter a suspension reason (at least 5 characters).");
      return;
    }
    setActing(true);
    try {
      await axios.patch(
        `${backendUrl}/api/admin/candidates/${suspendTarget.id}/suspend`,
        { reason: reason.trim() },
        { headers, withCredentials: true },
      );
      toast.success("Candidate account suspended and active sessions revoked.");
      setSuspendTarget(null);
      setReason("");
      await loadCandidates();
      if (detail?.candidate?.id === suspendTarget.id) inspectCandidate(suspendTarget.id);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to suspend account.");
    } finally {
      setActing(false);
    }
  };

  const columns = [
    {
      key: "name",
      label: "Candidate",
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-[var(--text-heading)]">{r.name}</p>
          <p className="text-xs text-[var(--text-muted)]">{r.email}</p>
        </div>
      ),
    },
    {
      key: "account_status",
      label: "Status",
      render: (r) => <StatusBadge status={r.account_status === "active" ? "approved" : "rejected"} label={r.account_status} />,
    },
    { key: "interviews_completed", label: "Completed Interviews", sortable: true },
    { key: "assessments_attempted", label: "Assessments", sortable: true },
    {
      key: "created_at",
      label: "Registered",
      sortable: true,
      render: (r) => new Date(r.created_at * 1000).toLocaleDateString(),
    },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div className="flex items-center gap-2">
          <button type="button" className="btn-ghost btn-sm" onClick={() => inspectCandidate(r.id)}>
            <Eye size={13} /> Inspect
          </button>
          {r.account_status === "active" ? (
            <button type="button" className="btn-ghost btn-sm text-[var(--red-text)]" onClick={() => { setReason(""); setSuspendTarget(r); }}>
              <ShieldAlert size={13} /> Suspend
            </button>
          ) : (
            <button type="button" className="btn-primary btn-sm" onClick={() => reactivateCandidate(r)}>
              Reactivate
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AdminLayout breadcrumbs={[{ label: "Candidates" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Administration"
          title="Candidate Management"
          description="Monitor registered candidates, completed interview counts, proctoring incidents, and account status."
        />
        {loading ? (
          <SkeletonLoader rows={5} />
        ) : (
          <DataTable
            rows={candidates}
            columns={columns}
            searchFields={["name", "email"]}
            searchPlaceholder="Search candidate name or email…"
          />
        )}

        {detail && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
            <div className="w-full max-w-lg bg-[var(--surface)] border-l border-[var(--border)] h-full overflow-y-auto p-6 space-y-5 shadow-[var(--shadow-lift)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-heading)]">{detail.candidate.name}</h2>
                  <p className="text-xs text-[var(--text-muted)]">{detail.candidate.email}</p>
                </div>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setDetail(null)} aria-label="Close details">
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Interview Sessions ({detail.interviews.length})
                </h3>
                {detail.interviews.map((i) => (
                  <div key={i.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold text-[var(--text-heading)]">{i.job_role} · {i.interview_type.toUpperCase()}</p>
                      <p className="text-[var(--text-muted)]">Warnings: {i.tab_warning_count || 0}</p>
                    </div>
                    <StatusBadge status={i.status} />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Proctoring Incidents ({detail.incidents.length})
                </h3>
                {detail.incidents.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No proctoring events recorded.</p>
                ) : (
                  detail.incidents.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
                      <span className="font-mono">{ev.event_type}</span>
                      <span className="text-[var(--text-muted)]">{new Date(ev.created_at * 1000).toLocaleString()}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {suspendTarget && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 backdrop-blur-[2px] p-4">
            <AnimatedCard className="w-full max-w-md p-6 space-y-4">
              <h2 className="text-lg font-bold text-[var(--text-heading)]">Suspend {suspendTarget.name}</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Suspending immediately revokes active sessions and blocks candidate sign-in.
              </p>
              <textarea
                rows={3}
                className="text-input"
                placeholder="Reason for suspension…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-ghost" onClick={() => setSuspendTarget(null)}>Cancel</button>
                <AnimatedButton className="w-auto" loading={acting} onClick={confirmSuspend}>Suspend Account</AnimatedButton>
              </div>
            </AnimatedCard>
          </div>
        )}
      </AnimatedPage>
    </AdminLayout>
  );
}
