import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { motion as Motion } from "motion/react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileUp,
  HelpCircle,
  LogOut,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../../store/interviewStore";
import ThemeToggle from "../../components/ThemeToggle";
import { AnimatedButton, AnimatedCard, AnimatedPage, SkeletonLoader, StatusBadge } from "../../components/ui/AnimatedPrimitives";
import { MOTION_EASE } from "../../utils/motion";

const TIMELINE_STEPS = [
  { key: "registered", label: "Registration Completed" },
  { key: "submitted", label: "Details Submitted" },
  { key: "review", label: "Admin Review" },
  { key: "active", label: "Account Activated" },
];

const EMPTY_HEADERS = {};

export default function CompanyVerificationPage() {
  const { backendUrl, user, setUser, logout } = useInterview();
  const navigate = useNavigate();
  const headers = EMPTY_HEADERS;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [showSupport, setShowSupport] = useState(false);
  const [supportForm, setSupportForm] = useState({ subject: "", message: "" });
  const [sendingSupport, setSendingSupport] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [reapplyForm, setReapplyForm] = useState({
    company_name: "",
    website: "",
    industry: "",
    location: "",
    company_size: "",
    contact_number: "",
    description: "",
  });
  const [reapplyDocs, setReapplyDocs] = useState([]);

  const loadStatus = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const res = await axios.get(`${backendUrl}/api/company/status`, { headers, withCredentials: true });
      setData(res.data);
      const comp = res.data.company;
      setReapplyForm({
        company_name: comp.name || "",
        website: comp.website || "",
        industry: comp.industry || "",
        location: comp.location || "",
        company_size: comp.company_size || "",
        contact_number: comp.contact_number || "",
        description: comp.description || "",
      });
      if (comp.verification_status === "APPROVED") {
        const updatedUser = { ...user, verification_status: "APPROVED", company_name: comp.name };
        setUser(updatedUser);
        toast.success("Your company verification is approved!");
        navigate("/company/dashboard", { replace: true });
      }
    } catch (err) {
      if (err.response?.status === 401) {
        await logout({ skipServer: true });
        navigate("/company/login", { replace: true });
        return;
      }
      setError(err.response?.data?.detail || "Unable to load verification status.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [backendUrl, headers, logout, navigate, setUser, user]);

  useEffect(() => {
    loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/company/login", { replace: true });
  };

  const submitSupport = async (e) => {
    e.preventDefault();
    if (sendingSupport) return;
    setSendingSupport(true);
    try {
      await axios.post(`${backendUrl}/api/company/support`, supportForm, { headers, withCredentials: true });
      toast.success("Support request sent to administrators.");
      setSupportForm({ subject: "", message: "" });
      setShowSupport(false);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Failed to send support request.");
    } finally {
      setSendingSupport(false);
    }
  };

  const submitReapplication = async (e) => {
    e.preventDefault();
    if (resubmitting) return;
    setResubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(reapplyForm).forEach(([k, v]) => fd.append(k, v));
      for (const f of reapplyDocs) fd.append("verification_documents", f);
      await axios.post(`${backendUrl}/api/company/resubmit`, fd, {
        headers: { ...headers, "Content-Type": "multipart/form-data" },
        withCredentials: true,
      });
      toast.success("Application updated and returned to Pending Verification.");
      setReapplyDocs([]);
      await loadStatus({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to resubmit verification details.");
    } finally {
      setResubmitting(false);
    }
  };

  const company = data?.company;
  const status = company?.verification_status || "PENDING";
  const isRejected = status === "REJECTED";
  const isSuspended = status === "SUSPENDED";
  const isApproved = status === "APPROVED";

  const activeStepIndex = isApproved ? 3 : isRejected || isSuspended ? 2 : 2;

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] pb-16">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5 text-[var(--text-heading)]">
            <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
              IV
            </span>
            <div>
              <span className="text-sm font-bold tracking-tight block leading-none">IntelliView Pro</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                Company Verification
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <button type="button" className="btn-ghost btn-sm text-[var(--red-text)]" onClick={handleLogout}>
              <LogOut size={14} /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8 space-y-6">
        {loading ? (
          <SkeletonLoader rows={4} />
        ) : error ? (
          <AnimatedCard className="p-6 space-y-4">
            <p className="text-sm text-[var(--red-text)]">{error}</p>
            <button type="button" className="btn-primary w-auto" onClick={() => loadStatus()}>Retry</button>
          </AnimatedCard>
        ) : (
          <>
            <AnimatedCard className="p-6 sm:p-8 space-y-6">
              {/* Top Header Row */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
                <div className="flex items-center gap-4">
                  {company?.logo ? (
                    <img
                      src={company.logo}
                      alt={`${company.name} logo`}
                      className="h-14 w-14 rounded-xl border border-[var(--border)] object-cover bg-[var(--surface-subtle)]"
                    />
                  ) : (
                    <div className="grid h-14 w-14 place-items-center rounded-xl border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                      <Building2 size={24} />
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-heading)]">{company?.name}</h1>
                      <StatusBadge
                        status={isApproved ? "approved" : isRejected || isSuspended ? "rejected" : "warning"}
                        label={status}
                      />
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Reference ID: <span className="font-mono text-[var(--text-secondary)]">{company?.id}</span> · Submitted{" "}
                      {company?.created_at ? new Date(company.created_at * 1000).toLocaleString() : "Recently"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => loadStatus({ silent: true })}
                    disabled={refreshing}
                  >
                    <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
                    {refreshing ? "Refreshing…" : "Refresh status"}
                  </button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setShowSupport((s) => !s)}>
                    <HelpCircle size={14} /> Support
                  </button>
                </div>
              </div>

              {/* Animated Verification Progress Timeline */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  {TIMELINE_STEPS.map((step, index) => {
                    const completed = index < activeStepIndex || isApproved;
                    const current = index === activeStepIndex && !isApproved;
                    const failedStep = current && (isRejected || isSuspended);
                    return (
                      <div
                        key={step.key}
                        className={`rounded-[10px] border p-3.5 transition-colors ${
                          failedStep
                            ? "border-[var(--red)] bg-[var(--red-soft)]"
                            : completed
                              ? "border-[rgba(21,128,61,0.35)] bg-[var(--green-soft)]"
                              : current
                                ? "border-[rgba(180,83,9,0.4)] bg-[var(--yellow-soft)]"
                                : "border-[var(--border)] bg-[var(--surface-subtle)]"
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          {failedStep ? (
                            <XCircle size={15} className="text-[var(--red-text)] shrink-0" />
                          ) : completed ? (
                            <CheckCircle2 size={15} className="text-[var(--green-text)] shrink-0" />
                          ) : current ? (
                            <Motion.span
                              animate={{ scale: [1, 1.15, 1] }}
                              transition={{ duration: 2, repeat: Infinity, ease: MOTION_EASE }}
                              className="inline-flex text-[var(--yellow-text)] shrink-0"
                            >
                              <Clock size={15} />
                            </Motion.span>
                          ) : (
                            <span className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] shrink-0" />
                          )}
                          <span className="text-[var(--text-heading)]">{step.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Status Banner */}
              {status === "PENDING" && (
                <div className="rounded-[12px] border border-[rgba(180,83,9,0.35)] bg-[var(--yellow-soft)] p-4 flex items-start gap-3">
                  <Clock size={18} className="text-[var(--yellow-text)] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <h2 className="font-semibold text-[var(--yellow-text)]">Verification pending administrator review</h2>
                    <p className="text-xs leading-relaxed text-[var(--text)]">
                      Your organization profile and submitted verification details are in the admin review queue. Creating assessments and accessing candidate data remain locked until your company is approved.
                    </p>
                  </div>
                </div>
              )}

              {isRejected && (
                <div className="rounded-[12px] border border-[rgba(220,38,38,0.4)] bg-[var(--red-soft)] p-4 flex items-start gap-3">
                  <AlertTriangle size={18} className="text-[var(--red-text)] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <h2 className="font-semibold text-[var(--red-text)]">Verification declined — action required</h2>
                    <p className="text-xs text-[var(--text)]">
                      <strong>Reason:</strong> {company.rejection_reason || "Additional verification details were requested."}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Update your company verification information or attach additional proof below to resubmit for approval.
                    </p>
                  </div>
                </div>
              )}

              {isSuspended && (
                <div className="rounded-[12px] border border-[rgba(220,38,38,0.4)] bg-[var(--red-soft)] p-4 flex items-start gap-3">
                  <ShieldAlert size={18} className="text-[var(--red-text)] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <h2 className="font-semibold text-[var(--red-text)]">Company workspace suspended</h2>
                    <p className="text-xs text-[var(--text)]">
                      <strong>Reason:</strong> {company.suspension_reason || "Suspended by platform administrator."}
                    </p>
                  </div>
                </div>
              )}

              {/* Company Details Summary */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-xs">
                <div>
                  <dt className="text-[var(--text-muted)]">Official Email</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-heading)]">{company?.official_email}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Recruiter Name</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-heading)]">{company?.recruiter_name || user?.name}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Industry &amp; Size</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-heading)]">
                    {company?.industry || "—"} {company?.company_size ? `· ${company.company_size}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Location &amp; Website</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-heading)]">
                    {company?.location || "—"} {company?.website ? `· ${company.website}` : ""}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[var(--text-muted)]">Attached Verification Documents</dt>
                  <dd className="mt-1 flex flex-wrap gap-2">
                    {(data?.documents || []).length === 0 ? (
                      <span className="text-[var(--text-secondary)]">No documents uploaded yet</span>
                    ) : (
                      data.documents.map((doc) => (
                        <span key={doc.id} className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[11px]">
                          {doc.original_filename}
                        </span>
                      ))
                    )}
                  </dd>
                </div>
              </dl>

              {data?.notifications?.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Recent Notifications</h3>
                  <div className="space-y-2">
                    {data.notifications.slice(0, 4).map((note) => (
                      <div key={note.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                        <p className="font-semibold text-[var(--text-heading)]">{note.title}</p>
                        <p className="mt-0.5 text-[var(--text-secondary)]">{note.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </AnimatedCard>

            {/* Support Request Card */}
            {showSupport && (
              <AnimatedCard className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-heading)]">Contact Admin Verification Support</h2>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setShowSupport(false)}>Close</button>
                </div>
                <form className="space-y-3" onSubmit={submitSupport}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="sup-subject">Subject</label>
                    <input
                      id="sup-subject"
                      className="text-input"
                      required
                      value={supportForm.subject}
                      onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                      placeholder="Question regarding verification documents"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="sup-msg">Message</label>
                    <textarea
                      id="sup-msg"
                      rows={3}
                      className="text-input"
                      required
                      value={supportForm.message}
                      onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                    />
                  </div>
                  <AnimatedButton type="submit" loading={sendingSupport} className="w-auto">
                    Send Support Request
                  </AnimatedButton>
                </form>
              </AnimatedCard>
            )}

            {/* Reapplication Form when Rejected */}
            {isRejected && (
              <AnimatedCard className="p-6 space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-heading)]">Update Verification Details &amp; Reapply</h2>
                <form className="space-y-4" onSubmit={submitReapplication}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="form-group">
                      <label className="form-label" htmlFor="re-name">Company name</label>
                      <input id="re-name" className="text-input" required value={reapplyForm.company_name} onChange={(e) => setReapplyForm({ ...reapplyForm, company_name: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="re-web">Website</label>
                      <input id="re-web" className="text-input" value={reapplyForm.website} onChange={(e) => setReapplyForm({ ...reapplyForm, website: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="re-ind">Industry</label>
                      <input id="re-ind" className="text-input" value={reapplyForm.industry} onChange={(e) => setReapplyForm({ ...reapplyForm, industry: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="re-loc">Location</label>
                      <input id="re-loc" className="text-input" value={reapplyForm.location} onChange={(e) => setReapplyForm({ ...reapplyForm, location: e.target.value })} />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="re-desc">Company description</label>
                    <textarea id="re-desc" rows={3} className="text-input" value={reapplyForm.description} onChange={(e) => setReapplyForm({ ...reapplyForm, description: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="re-docs">Attach updated verification documents</label>
                    <label htmlFor="re-docs" className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-[var(--border-strong)] px-3 text-xs text-[var(--text-secondary)]">
                      <FileUp size={15} className="text-[var(--accent-text)]" />
                      <span>{reapplyDocs.length ? `${reapplyDocs.length} new document(s) selected` : "Choose files to attach"}</span>
                      <input id="re-docs" type="file" multiple className="sr-only" onChange={(e) => setReapplyDocs(Array.from(e.target.files || []))} />
                    </label>
                  </div>
                  <AnimatedButton type="submit" loading={resubmitting} className="w-auto">
                    {resubmitting ? "Resubmitting…" : "Resubmit for Verification"}
                  </AnimatedButton>
                </form>
              </AnimatedCard>
            )}
          </>
        )}
      </main>
    </AnimatedPage>
  );
}
