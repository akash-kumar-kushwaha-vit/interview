import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { KeyRound, Save, ShieldCheck } from "lucide-react";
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

function useAdminHeaders() {
  const { backendUrl, user, setUser } = useInterview();
  return { backendUrl, user, setUser, headers: EMPTY_HEADERS };
}

export function AdminResourceTablePage({
  title,
  description,
  endpoint,
  columns,
  searchFields,
  filterFn = null,
}) {
  const { backendUrl, headers } = useAdminHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    axios.get(`${backendUrl}${endpoint}`, { headers, withCredentials: true })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setRows(filterFn ? list.filter(filterFn) : list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [backendUrl, endpoint, filterFn, headers]);

  return (
    <AdminLayout breadcrumbs={[{ label: title }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader eyebrow="Administration" title={title} description={description} />
        {loading ? <SkeletonLoader rows={5} /> : (
          <DataTable rows={rows} columns={columns} searchFields={searchFields} />
        )}
      </AnimatedPage>
    </AdminLayout>
  );
}

export function AdminAssessmentsPage() {
  return (
    <AdminResourceTablePage
      title="All Assessments"
      description="Platform-wide view of all draft and published assessments."
      endpoint="/api/admin/assessments"
      searchFields={["title", "company_name", "language"]}
      columns={[
        { key: "title", label: "Title", sortable: true },
        { key: "company_name", label: "Company", sortable: true },
        { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
        { key: "language", label: "Language", render: (r) => <span className="font-mono text-xs">{r.language}</span> },
        { key: "question_count", label: "Questions" },
        { key: "assigned_count", label: "Assigned" },
      ]}
    />
  );
}

export function AdminInterviewsPage() {
  return (
    <AdminResourceTablePage
      title="Interview Sessions"
      description="Active and completed AI interview sessions across the platform."
      endpoint="/api/admin/interviews"
      searchFields={["candidate_email", "job_role", "interview_type"]}
      columns={[
        { key: "candidate_email", label: "Candidate", sortable: true },
        { key: "job_role", label: "Role", sortable: true },
        { key: "interview_type", label: "Track", render: (r) => r.interview_type.toUpperCase() },
        { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
        { key: "tab_warning_count", label: "Warnings" },
      ]}
    />
  );
}

export function AdminQuestionsPage() {
  return (
    <AdminResourceTablePage
      title="Question Management"
      description="Coding questions configured across company assessments."
      endpoint="/api/admin/questions"
      searchFields={["title", "assessment_title", "company_name"]}
      columns={[
        { key: "title", label: "Question", sortable: true },
        { key: "assessment_title", label: "Assessment", sortable: true },
        { key: "company_name", label: "Company", sortable: true },
        { key: "marks", label: "Marks" },
        { key: "test_case_count", label: "Test Cases" },
      ]}
    />
  );
}

export function AdminSubmissionsPage() {
  return (
    <AdminResourceTablePage
      title="Coding Submissions"
      description="Submitted candidate coding & assessment evaluations."
      endpoint="/api/admin/submissions"
      searchFields={["candidate_name", "candidate_email", "assessment_title", "company_name"]}
      columns={[
        { key: "candidate_name", label: "Candidate", sortable: true },
        { key: "company_name", label: "Company", sortable: true },
        { key: "assessment_title", label: "Assessment", sortable: true },
        { key: "score", label: "Score", render: (r) => (r.score != null ? `${r.score}%` : "—") },
        { key: "submitted_at", label: "Submitted", render: (r) => (r.submitted_at ? new Date(r.submitted_at * 1000).toLocaleString() : "—") },
      ]}
    />
  );
}

export function AdminReportsPage() {
  return (
    <AdminResourceTablePage
      title="Final Reports"
      description="Completed candidate interview reports with available scores and recommendations."
      endpoint="/api/admin/reports"
      searchFields={["candidate_email", "job_role", "recommendation"]}
      columns={[
        { key: "candidate_email", label: "Candidate", sortable: true },
        { key: "job_role", label: "Role", sortable: true },
        { key: "interview_type", label: "Track", render: (r) => r.interview_type.toUpperCase() },
        { key: "overall_score", label: "Score", render: (r) => (r.overall_score != null ? `${r.overall_score}%` : "—") },
        { key: "recommendation", label: "Recommendation" },
        { key: "completed_at", label: "Completed", render: (r) => new Date(r.completed_at * 1000).toLocaleString() },
      ]}
    />
  );
}

export function AdminProctoringPage({ violationsOnly = false }) {
  return (
    <AdminResourceTablePage
      title={violationsOnly ? "Proctoring Violations" : "Proctoring Reports"}
      description="Recorded tab-switch, face-presence, and integrity signals across assessments."
      endpoint="/api/admin/proctoring"
      searchFields={["candidate_email", "event_type", "event_status"]}
      filterFn={violationsOnly ? (r) => Boolean(r.contributes_warning) : null}
      columns={[
        { key: "candidate_email", label: "Candidate", sortable: true },
        { key: "event_type", label: "Signal", render: (r) => <span className="font-mono text-xs">{r.event_type}</span> },
        { key: "contributes_warning", label: "Warning?", render: (r) => <StatusBadge status={r.contributes_warning ? "warning" : "neutral"} label={r.contributes_warning ? "Warning" : "Log only"} /> },
        { key: "duration_ms", label: "Duration", render: (r) => (r.duration_ms ? `${Math.round(r.duration_ms / 1000)}s` : "—") },
        { key: "created_at", label: "Time", render: (r) => new Date(r.created_at * 1000).toLocaleString() },
      ]}
    />
  );
}

export function AdminAuditLogsPage() {
  return (
    <AdminResourceTablePage
      title="Administrative Audit Logs"
      description="Immutable audit trail of approvals, rejections, suspensions, and platform configuration updates."
      endpoint="/api/admin/audit-logs"
      searchFields={["admin_email", "action", "target_type", "reason"]}
      columns={[
        { key: "action", label: "Action", sortable: true },
        { key: "admin_email", label: "Admin", sortable: true },
        { key: "target_type", label: "Target", render: (r) => `${r.target_type} (${r.target_id.slice(0, 8)})` },
        { key: "new_status", label: "Transition", render: (r) => `${r.previous_status || "—"} → ${r.new_status || "—"}` },
        { key: "reason", label: "Reason" },
        { key: "created_at", label: "Timestamp", render: (r) => new Date(r.created_at * 1000).toLocaleString() },
      ]}
    />
  );
}

export function AdminNotificationsPage() {
  const { backendUrl, headers } = useAdminHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await axios.get(`${backendUrl}/api/admin/notifications`, { headers, withCredentials: true });
    setRows(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [backendUrl, headers]);

  useEffect(() => {
    let active = true;
    axios.get(`${backendUrl}/api/admin/notifications`, { headers, withCredentials: true })
      .then(({ data }) => {
        if (!active) return;
        setRows(Array.isArray(data) ? data : []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [backendUrl, headers]);

  const markRead = async (id) => {
    await axios.patch(`${backendUrl}/api/admin/notifications/${id}/read`, {}, { headers, withCredentials: true });
    load();
  };

  return (
    <AdminLayout breadcrumbs={[{ label: "Notifications" }]}>
      <AnimatedPage className="space-y-6 max-w-3xl">
        <PageHeader eyebrow="Platform Management" title="Notifications" description="Real-time alerts from company registrations and support inquiries." />
        {loading ? <SkeletonLoader rows={3} /> : rows.length === 0 ? (
          <AnimatedCard className="p-6 text-sm text-[var(--text-muted)]">No notifications yet.</AnimatedCard>
        ) : (
          <div className="space-y-3">
            {rows.map((n) => (
              <AnimatedCard key={n.id} className="p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-[var(--text-heading)]">{n.title}</p>
                    {!n.is_read && <StatusBadge status="warning" label="Unread" />}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{n.message}</p>
                </div>
                {!n.is_read && (
                  <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => markRead(n.id)}>Mark read</button>
                )}
              </AnimatedCard>
            ))}
          </div>
        )}
      </AnimatedPage>
    </AdminLayout>
  );
}

export function AdminSupportPage() {
  const { backendUrl, headers } = useAdminHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await axios.get(`${backendUrl}/api/admin/support`, { headers, withCredentials: true });
    setRows(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [backendUrl, headers]);

  useEffect(() => {
    let active = true;
    axios.get(`${backendUrl}/api/admin/support`, { headers, withCredentials: true })
      .then(({ data }) => {
        if (!active) return;
        setRows(Array.isArray(data) ? data : []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [backendUrl, headers]);

  const resolve = async (id) => {
    await axios.patch(`${backendUrl}/api/admin/support/${id}`, { status: "resolved" }, { headers, withCredentials: true });
    toast.success("Support request resolved.");
    load();
  };

  return (
    <AdminLayout breadcrumbs={[{ label: "Support Requests" }]}>
      <AnimatedPage className="space-y-6 max-w-4xl">
        <PageHeader eyebrow="Platform Management" title="Support Requests" description="Verification and workspace inquiries submitted by organizations." />
        {loading ? <SkeletonLoader rows={3} /> : rows.length === 0 ? (
          <AnimatedCard className="p-6 text-sm text-[var(--text-muted)]">No open support requests.</AnimatedCard>
        ) : (
          <div className="space-y-3">
            {rows.map((req) => (
              <AnimatedCard key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-heading)]">{req.subject}</h2>
                    <StatusBadge status={req.status === "resolved" ? "completed" : "warning"} label={req.status} />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{req.company_name || req.user_email}</p>
                  <p className="text-xs text-[var(--text)] pt-1">{req.message}</p>
                </div>
                {req.status !== "resolved" && (
                  <button type="button" className="btn-primary btn-sm w-auto shrink-0" onClick={() => resolve(req.id)}>
                    Mark Resolved
                  </button>
                )}
              </AnimatedCard>
            ))}
          </div>
        )}
      </AnimatedPage>
    </AdminLayout>
  );
}

export function AdminSettingsPage() {
  const { backendUrl, headers } = useAdminHeaders();
  const [settings, setSettings] = useState({
    support_email: "support@intelliview.pro",
    maintenance_notice: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axios.get(`${backendUrl}/api/admin/settings`, { headers, withCredentials: true })
      .then((res) => setSettings((prev) => ({ ...prev, ...(res.data || {}) })));
  }, [backendUrl, headers]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(`${backendUrl}/api/admin/settings`, settings, { headers, withCredentials: true });
      toast.success("Platform settings saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout breadcrumbs={[{ label: "Platform Settings" }]}>
      <AnimatedPage className="max-w-2xl space-y-6">
        <PageHeader eyebrow="Platform Management" title="Platform Settings" description="Global governance configuration." />
        <AnimatedCard className="p-6">
          <form className="space-y-4" onSubmit={save}>
            <div className="form-group">
              <label className="form-label" htmlFor="ps-email">Support Email</label>
              <input id="ps-email" className="text-input" value={settings.support_email || ""} onChange={(e) => setSettings({ ...settings, support_email: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ps-notice">Platform Notice (Optional)</label>
              <input id="ps-notice" className="text-input" value={settings.maintenance_notice || ""} onChange={(e) => setSettings({ ...settings, maintenance_notice: e.target.value })} />
            </div>
            <AnimatedButton type="submit" loading={saving} className="w-auto"><Save size={14} /> Save Settings</AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </AdminLayout>
  );
}

export function AdminProfilePage() {
  const { backendUrl, user, setUser, headers } = useAdminHeaders();
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(`${backendUrl}/api/admin/profile`, { name }, { headers, withCredentials: true });
      const updated = { ...user, name };
      setUser(updated);
      toast.success("Admin profile updated.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout breadcrumbs={[{ label: "Admin Profile" }]}>
      <AnimatedPage className="max-w-xl space-y-6">
        <PageHeader eyebrow="Account" title="Admin Profile" description="Manage administrator display identity." />
        <AnimatedCard className="p-6">
          <form className="space-y-4" onSubmit={save}>
            <div className="form-group">
              <label className="form-label" htmlFor="adm-name">Administrator Name</label>
              <input id="adm-name" className="text-input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <p className="text-xs text-[var(--text-muted)]">Email: {user?.email} · Role: Admin</p>
            <AnimatedButton type="submit" loading={saving} className="w-auto"><Save size={14} /> Save Name</AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </AdminLayout>
  );
}

export function AdminSecurityPage() {
  const { backendUrl, user, setUser, headers } = useAdminHeaders();
  const [mfaSetup, setMfaSetup] = useState(null);
  const [otp, setOtp] = useState("");
  const [passwords, setPasswords] = useState({ current_password: "", new_password: "" });

  const startMfa = async () => {
    const { data } = await axios.post(`${backendUrl}/api/admin/security/mfa/setup`, {}, { headers, withCredentials: true });
    setMfaSetup(data);
  };

  const verifyMfa = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${backendUrl}/api/admin/security/mfa/verify`, { code: otp }, { headers, withCredentials: true });
      const updated = { ...user, mfa_enabled: true };
      setUser(updated);
      setMfaSetup(null);
      setOtp("");
      toast.success("Admin Multi-Factor Authentication enabled.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Invalid 6-digit code.");
    }
  };

  const disableMfa = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${backendUrl}/api/admin/security/mfa/disable`, { code: otp }, { headers, withCredentials: true });
      const updated = { ...user, mfa_enabled: false };
      setUser(updated);
      setOtp("");
      toast.success("MFA disabled.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Invalid 6-digit code.");
    }
  };

  const updatePassword = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${backendUrl}/api/admin/security/change-password`, passwords, { headers, withCredentials: true });
      toast.success("Password changed; other sessions revoked.");
      setPasswords({ current_password: "", new_password: "" });
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to update password.");
    }
  };

  return (
    <AdminLayout breadcrumbs={[{ label: "Security Settings" }]}>
      <AnimatedPage className="max-w-2xl space-y-6">
        <PageHeader eyebrow="Account" title="Security Settings" description="Configure Multi-Factor Authentication (TOTP) and password rotation." />

        <AnimatedCard className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={18} className="text-[var(--accent-text)]" />
              <div>
                <h2 className="text-base font-semibold text-[var(--text-heading)]">Multi-Factor Authentication (TOTP)</h2>
                <p className="text-xs text-[var(--text-muted)]">Required authenticator check on future admin logins.</p>
              </div>
            </div>
            <StatusBadge status={user?.mfa_enabled ? "approved" : "warning"} label={user?.mfa_enabled ? "Enabled" : "Not Enabled"} />
          </div>

          {!user?.mfa_enabled ? (
            mfaSetup ? (
              <form className="space-y-3 border-t border-[var(--border)] pt-4" onSubmit={verifyMfa}>
                <p className="text-xs text-[var(--text-secondary)]">
                  Add this Base32 secret to your authenticator app (Google Authenticator / 1Password / Authy):
                </p>
                <code className="block rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--accent-text)] break-all">
                  {mfaSetup.secret}
                </code>
                <div className="flex gap-2">
                  <input className="text-input font-mono" placeholder="6-digit code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} required />
                  <AnimatedButton type="submit" className="w-auto">Verify &amp; Enable</AnimatedButton>
                </div>
              </form>
            ) : (
              <AnimatedButton className="w-auto" onClick={startMfa}>
                <KeyRound size={14} /> Configure TOTP MFA
              </AnimatedButton>
            )
          ) : (
            <form className="flex gap-2 border-t border-[var(--border)] pt-4" onSubmit={disableMfa}>
              <input className="text-input font-mono" placeholder="Current 6-digit code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} required />
              <button type="submit" className="btn-ghost text-[var(--red-text)] shrink-0">Disable MFA</button>
            </form>
          )}
        </AnimatedCard>

        <AnimatedCard className="p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text-heading)]">Rotate Admin Password</h2>
          <form className="space-y-3" onSubmit={updatePassword}>
            <div className="form-group">
              <label className="form-label" htmlFor="adm-cur-pass">Current password</label>
              <input id="adm-cur-pass" type="password" className="text-input" required value={passwords.current_password} onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="adm-new-pass">New password (min 12 chars)</label>
              <input id="adm-new-pass" type="password" className="text-input" required value={passwords.new_password} onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })} />
            </div>
            <AnimatedButton type="submit" className="w-auto">Update Password</AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </AdminLayout>
  );
}
