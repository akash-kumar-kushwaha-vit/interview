import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Building2, CheckCircle2, Eye, FileText, ShieldAlert, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../../store/interviewStore";
import { AdminLayout } from "../../components/layouts/PortalLayouts";
import { PageHeader } from "../../components/ui/DashboardLayout";
import DataTable from "../../components/ui/DataTable";
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedPage,
  ConfirmationDialog,
  SkeletonLoader,
  StatusBadge,
} from "../../components/ui/AnimatedPrimitives";

const EMPTY_HEADERS = {};

export default function AdminCompaniesPage({ mode = "all" }) {
  const { backendUrl } = useInterview();
  const headers = EMPTY_HEADERS;

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(
    mode === "approvals" ? "PENDING" : mode === "suspended" ? "SUSPENDED" : "ALL",
  );
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Action modal state
  const [actionModal, setActionModal] = useState(null); // { type: 'approve'|'reject'|'suspend'|'request-info'|'reactivate'|'archive', company }
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const endpoint = mode === "approvals" ? "/api/admin/companies/pending" : "/api/admin/companies";
      const params = mode === "all" && statusFilter !== "ALL" ? { status: statusFilter } : mode === "suspended" ? { status: "SUSPENDED" } : {};
      const { data } = await axios.get(`${backendUrl}${endpoint}`, { headers, params, withCredentials: true });
      setCompanies(Array.isArray(data) ? data : []);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to load companies.");
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers, mode, statusFilter]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  const openCompanyDetail = async (companyId) => {
    setDetailLoading(true);
    try {
      const { data } = await axios.get(`${backendUrl}/api/admin/companies/${companyId}`, { headers, withCredentials: true });
      setDetail(data);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to inspect company details.");
    } finally {
      setDetailLoading(false);
    }
  };

  const downloadDocument = async (companyId, doc) => {
    try {
      const response = await axios.get(
        `${backendUrl}/api/admin/companies/${companyId}/documents/${doc.id}`,
        { headers, responseType: "blob", withCredentials: true },
      );
      const url = URL.createObjectURL(response.data);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error("Unable to preview verification document.");
    }
  };

  const executeAction = async () => {
    if (!actionModal || acting) return;
    const { type, company } = actionModal;
    if (["reject", "suspend", "request-info"].includes(type) && reason.trim().length < 5) {
      toast.error("Enter a detailed reason (minimum 5 characters).");
      return;
    }
    setActing(true);
    try {
      await axios.patch(
        `${backendUrl}/api/admin/companies/${company.id}/${type}`,
        { reason: reason.trim() },
        { headers, withCredentials: true },
      );
      toast.success(`Company ${type.replace("-", " ")} completed.`);
      setActionModal(null);
      setReason("");
      await loadCompanies();
      if (detail?.company?.id === company.id) {
        await openCompanyDetail(company.id);
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || "Action could not be completed.");
    } finally {
      setActing(false);
    }
  };

  const columns = [
    {
      key: "name",
      label: "Company",
      sortable: true,
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.logo ? (
            <img src={row.logo} alt="" className="h-8 w-8 rounded-lg object-cover border border-[var(--border)]" />
          ) : (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Building2 size={14} />
            </span>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-[var(--text-heading)] truncate">{row.name}</p>
            <p className="text-xs text-[var(--text-muted)] truncate">{row.industry || "General"}</p>
          </div>
        </div>
      ),
    },
    { key: "recruiter_name", label: "Recruiter", render: (r) => r.recruiter_name || "—" },
    { key: "official_email", label: "Official Email", sortable: true },
    {
      key: "created_at",
      label: "Registered",
      sortable: true,
      render: (r) => new Date(r.created_at * 1000).toLocaleDateString(),
    },
    {
      key: "verification_status",
      label: "Verification",
      render: (r) => <StatusBadge status={r.verification_status.toLowerCase()} label={r.verification_status} />,
    },
    {
      key: "total_assessments",
      label: "Assessments",
      render: (r) => r.total_assessments ?? 0,
    },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="btn-ghost btn-sm" onClick={() => openCompanyDetail(r.id)}>
            <Eye size={13} /> Inspect
          </button>
          {(r.verification_status === "PENDING" || r.verification_status === "REJECTED") && (
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                setReason("");
                setActionModal({ type: "approve", company: r });
              }}
            >
              Approve
            </button>
          )}
          {r.verification_status === "PENDING" && (
            <button
              type="button"
              className="btn-ghost btn-sm text-[var(--red-text)]"
              onClick={() => {
                setReason("");
                setActionModal({ type: "reject", company: r });
              }}
            >
              Reject
            </button>
          )}
        </div>
      ),
    },
  ];

  const title = mode === "approvals"
    ? "Pending Company Approvals"
    : mode === "suspended"
      ? "Suspended Accounts"
      : "Company Management";

  return (
    <AdminLayout breadcrumbs={[{ label: title }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Administration"
          title={title}
          description="Verify company applications, inspect supporting documents, and enforce workspace lifecycle controls."
          actions={mode === "all" && (
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "PENDING", "APPROVED", "REJECTED", "SUSPENDED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-[8px] border px-3 py-1.5 text-xs font-semibold ${
                    statusFilter === st
                      ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          )}
        />

        {loading ? (
          <SkeletonLoader rows={5} />
        ) : (
          <DataTable
            rows={companies}
            columns={columns}
            searchFields={["name", "official_email", "recruiter_name", "industry"]}
            searchPlaceholder="Search company name, email, or recruiter…"
            emptyTitle="No matching companies"
            emptyDescription="Company records matching this filter will appear here."
          />
        )}

        {/* Company Inspection Drawer / Modal */}
        {(detail || detailLoading) && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
            <div className="w-full max-w-xl bg-[var(--surface)] border-l border-[var(--border)] h-full overflow-y-auto p-6 space-y-6 shadow-[var(--shadow-lift)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
                <h2 className="text-lg font-bold text-[var(--text-heading)]">
                  {detailLoading ? "Loading company details…" : detail.company.name}
                </h2>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setDetail(null)} aria-label="Close details">
                  <X size={16} />
                </button>
              </div>

              {detail && !detailLoading && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={detail.company.verification_status.toLowerCase()} label={detail.company.verification_status} />
                    <span className="text-xs text-[var(--text-muted)]">ID: {detail.company.id}</span>
                  </div>

                  <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-xs">
                    <div>
                      <dt className="text-[var(--text-muted)]">Official Email</dt>
                      <dd className="font-medium text-[var(--text-heading)] break-all">{detail.company.official_email}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Recruiter</dt>
                      <dd className="font-medium text-[var(--text-heading)]">{detail.company.recruiter_name || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Website</dt>
                      <dd className="font-medium text-[var(--text-heading)] break-all">{detail.company.website || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Location / Size</dt>
                      <dd className="font-medium text-[var(--text-heading)]">{detail.company.location || "—"} · {detail.company.company_size || "—"}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-[var(--text-muted)]">Description</dt>
                      <dd className="mt-1 text-[var(--text)] leading-relaxed">{detail.company.description || "—"}</dd>
                    </div>
                  </dl>

                  {/* Verification Documents */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Verification Documents</h3>
                    {detail.documents.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No uploaded documents.</p>
                    ) : (
                      <div className="space-y-2">
                        {detail.documents.map((doc) => (
                          <div key={doc.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs">
                            <span className="inline-flex items-center gap-2 font-mono truncate">
                              <FileText size={14} className="text-[var(--accent-text)] shrink-0" />
                              {doc.original_filename}
                            </span>
                            <button type="button" className="btn-ghost btn-sm" onClick={() => downloadDocument(detail.company.id, doc)}>
                              Preview
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Admin Governance Actions */}
                  <div className="flex flex-wrap gap-2 border-y border-[var(--border)] py-4">
                    {(detail.company.verification_status === "PENDING" || detail.company.verification_status === "REJECTED") && (
                      <AnimatedButton className="btn-sm w-auto" onClick={() => { setReason(""); setActionModal({ type: "approve", company: detail.company }); }}>
                        <CheckCircle2 size={14} /> Approve Company
                      </AnimatedButton>
                    )}
                    {detail.company.verification_status !== "REJECTED" && detail.company.verification_status !== "ARCHIVED" && (
                      <button type="button" className="btn-ghost btn-sm text-[var(--red-text)]" onClick={() => { setReason(""); setActionModal({ type: "reject", company: detail.company }); }}>
                        <XCircle size={14} /> Reject
                      </button>
                    )}
                    <button type="button" className="btn-ghost btn-sm" onClick={() => { setReason(""); setActionModal({ type: "request-info", company: detail.company }); }}>
                      Request Info
                    </button>
                    {detail.company.verification_status !== "SUSPENDED" && (
                      <button type="button" className="btn-ghost btn-sm text-[var(--red-text)]" onClick={() => { setReason(""); setActionModal({ type: "suspend", company: detail.company }); }}>
                        <ShieldAlert size={14} /> Suspend
                      </button>
                    )}
                    {(detail.company.verification_status === "SUSPENDED" || detail.company.verification_status === "ARCHIVED") && (
                      <AnimatedButton className="btn-sm w-auto" onClick={() => { setReason(""); setActionModal({ type: "reactivate", company: detail.company }); }}>
                        Reactivate
                      </AnimatedButton>
                    )}
                  </div>

                  {/* Company Assessments & Audit Activity */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Assessments ({detail.assessments.length})
                    </h3>
                    {detail.assessments.slice(0, 5).map((a) => (
                      <div key={a.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
                        <span className="font-medium text-[var(--text-heading)]">{a.title}</span>
                        <StatusBadge status={a.status} />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Audit History</h3>
                    {detail.activity.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">No audit events recorded yet.</p>
                    ) : (
                      detail.activity.map((ev) => (
                        <div key={ev.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 text-xs">
                          <p className="font-semibold text-[var(--text-heading)]">{ev.action} ({ev.previous_status || "—"} → {ev.new_status || "—"})</p>
                          {ev.reason && <p className="text-[var(--text-secondary)] mt-0.5">{ev.reason}</p>}
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{ev.admin_email} · {new Date(ev.created_at * 1000).toLocaleString()}</p>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Reason-required Action Dialog */}
        {actionModal && ["reject", "suspend", "request-info"].includes(actionModal.type) && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 backdrop-blur-[2px] p-4">
            <AnimatedCard className="w-full max-w-md p-6 space-y-4">
              <h2 className="text-lg font-bold text-[var(--text-heading)] capitalize">
                {actionModal.type.replace("-", " ")}: {actionModal.company.name}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Provide a clear audit reason (minimum 5 characters). This is recorded in the admin audit log and shared with the organization.
              </p>
              <textarea
                rows={3}
                className="text-input"
                placeholder="Enter reason…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
              <div className="flex justify-end gap-2.5">
                <button type="button" className="btn-ghost" onClick={() => setActionModal(null)}>Cancel</button>
                <AnimatedButton className="w-auto" loading={acting} onClick={executeAction}>
                  Confirm {actionModal.type.replace("-", " ")}
                </AnimatedButton>
              </div>
            </AnimatedCard>
          </div>
        )}

        <ConfirmationDialog
          open={Boolean(actionModal && !["reject", "suspend", "request-info"].includes(actionModal.type))}
          title={actionModal ? `Confirm ${actionModal.type}: ${actionModal.company.name}` : ""}
          description={
            actionModal?.type === "approve"
              ? "This will activate the company workspace, notify the organization, and write a permanent audit log entry."
              : "Confirm updating this company account status."
          }
          confirmLabel="Confirm"
          onConfirm={executeAction}
          onCancel={() => setActionModal(null)}
        />
      </AnimatedPage>
    </AdminLayout>
  );
}
