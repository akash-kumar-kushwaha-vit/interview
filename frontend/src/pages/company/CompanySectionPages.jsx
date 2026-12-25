import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { BarChart3, Briefcase, Building2, ListChecks, Mic, Plus, Save, Users } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../../store/interviewStore";
import { CompanyLayout } from "../../components/layouts/PortalLayouts";
import { PageHeader } from "../../components/ui/DashboardLayout";
import DataTable from "../../components/ui/DataTable";
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedPage,
  EmptyState,
  SkeletonLoader,
  StatCard,
  StatusBadge,
} from "../../components/ui/AnimatedPrimitives";

const EMPTY_HEADERS = {};

function useCompanyHeaders() {
  const { backendUrl, user, setUser, setTheme, themePreference } = useInterview();
  return { backendUrl, user, setUser, headers: EMPTY_HEADERS, setTheme, themePreference };
}

export function CompanyCreateAssessmentPage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", description: "" });
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (saving || !form.title.trim() || !form.description.trim()) return;
    setSaving(true);
    try {
      const { data } = await axios.post(`${backendUrl}/api/company/assessments`, form, { headers, withCredentials: true });
      toast.success("Assessment draft created.");
      navigate(`/company/assessments/${data.id}`);
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to create assessment draft.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CompanyLayout breadcrumbs={[{ label: "Create Assessment" }]}>
      <AnimatedPage className="max-w-2xl space-y-6">
        <PageHeader
          eyebrow="Company Portal"
          title="Create Assessment"
          description="Start a multi-round assessment draft, then configure AI rounds, coding questions, and test cases."
        />
        <AnimatedCard className="p-6">
          <form className="space-y-4" onSubmit={submit}>
            <div className="form-group">
              <label className="form-label" htmlFor="new-assess-title">Assessment title</label>
              <input id="new-assess-title" className="text-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Senior Backend Engineer Screen" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="new-assess-desc">Description</label>
              <textarea id="new-assess-desc" rows={4} className="text-input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe round structure, skills, and expectations." />
            </div>
            <AnimatedButton type="submit" loading={saving} className="w-auto">
              <Plus size={15} /> Create Draft &amp; Open Builder
            </AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanyAssessmentsPage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/company/assessments`, { headers, withCredentials: true })
      .then((res) => setRows(Array.isArray(res.data) ? res.data : []))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  const columns = [
    { key: "title", label: "Assessment", sortable: true },
    { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
    { key: "language", label: "Language", render: (r) => <span className="font-mono text-xs uppercase">{r.language || "python"}</span> },
    { key: "duration_minutes", label: "Duration", render: (r) => `${r.duration_minutes || 60} min` },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (r.status === "draft" ? (
        <Link className="btn-primary btn-sm" to={`/company/assessments/${r.id}`}>Edit Draft</Link>
      ) : (
        <Link className="btn-ghost btn-sm" to="/company/dashboard">Assign Candidate</Link>
      )),
    },
  ];

  return (
    <CompanyLayout breadcrumbs={[{ label: "Assessments" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Company Portal"
          title="Assessments"
          description="All draft and published assessments belonging strictly to your company."
          actions={<Link className="btn-primary w-auto" to="/company/create-assessment"><Plus size={15} /> New Assessment</Link>}
        />
        {loading ? <SkeletonLoader rows={4} /> : <DataTable rows={rows} columns={columns} searchFields={["title", "description"]} emptyTitle="No assessments created yet" />}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanyQuestionBankPage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/company/questions`, { headers, withCredentials: true })
      .then((res) => setRows(Array.isArray(res.data) ? res.data : []))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  const columns = [
    { key: "title", label: "Question", sortable: true },
    { key: "assessment_title", label: "Assessment", sortable: true },
    { key: "marks", label: "Marks", sortable: true },
    { key: "sample_cases", label: "Sample / Hidden", render: (r) => `${r.sample_cases} sample · ${r.hidden_cases} hidden` },
  ];

  return (
    <CompanyLayout breadcrumbs={[{ label: "Question Bank" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader eyebrow="Company Portal" title="Question Bank" description="Coding questions and test case coverage across your company's assessments." />
        {loading ? <SkeletonLoader rows={4} /> : rows.length === 0 ? (
          <EmptyState icon={ListChecks} title="No coding questions yet" description="Add coding problems inside an assessment draft." />
        ) : (
          <DataTable rows={rows} columns={columns} searchFields={["title", "assessment_title"]} />
        )}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanyCandidatesPage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/company/candidates`, { headers, withCredentials: true })
      .then((res) => setRows(Array.isArray(res.data) ? res.data : []))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  const columns = [
    {
      key: "candidate_name",
      label: "Candidate",
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-[var(--text-heading)]">{r.candidate_name}</p>
          <p className="text-xs text-[var(--text-muted)]">{r.candidate_email}</p>
        </div>
      ),
    },
    { key: "assessment_title", label: "Assessment", sortable: true },
    { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
    { key: "score", label: "Score", render: (r) => (r.score != null ? `${r.score}%` : "—") },
    {
      key: "action",
      label: "Report",
      render: (r) => (r.status === "submitted" ? (
        <Link className="btn-ghost btn-sm" to={`/company/submissions/${r.assignment_id}`}>View Report</Link>
      ) : "In queue"),
    },
  ];

  return (
    <CompanyLayout breadcrumbs={[{ label: "Candidates" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader eyebrow="Company Portal" title="Assigned Candidates" description="Only candidates assigned to your company's assessments appear here." />
        {loading ? <SkeletonLoader rows={4} /> : rows.length === 0 ? (
          <EmptyState icon={Users} title="No candidates assigned yet" description="Assign a published assessment to a candidate from your dashboard." />
        ) : (
          <DataTable rows={rows} columns={columns} searchFields={["candidate_name", "candidate_email", "assessment_title"]} />
        )}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanyInterviewsPage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/company/interviews`, { headers, withCredentials: true })
      .then((res) => setRows(Array.isArray(res.data) ? res.data : []))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  const columns = [
    { key: "candidate_name", label: "Candidate", sortable: true },
    { key: "assessment_title", label: "Assessment", sortable: true },
    { key: "interview_type", label: "Round", render: (r) => r.interview_type.toUpperCase() },
    { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
    { key: "tab_warning_count", label: "Warnings", render: (r) => `${r.tab_warning_count || 0}` },
  ];

  return (
    <CompanyLayout breadcrumbs={[{ label: "Interviews" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader eyebrow="Company Portal" title="Interview Rounds" description="HR and technical AI interview rounds linked to your company assessments." />
        {loading ? <SkeletonLoader rows={4} /> : rows.length === 0 ? (
          <EmptyState icon={Mic} title="No assessment interviews yet" description="Interview sessions appear once candidates start an AI interview round." />
        ) : (
          <DataTable rows={rows} columns={columns} searchFields={["candidate_name", "candidate_email", "assessment_title"]} />
        )}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanyAnalyticsPage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${backendUrl}/api/company/analytics`, { headers, withCredentials: true })
      .then((res) => setStats(res.data))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  return (
    <CompanyLayout breadcrumbs={[{ label: "Analytics" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader eyebrow="Company Portal" title="Hiring Analytics" description="Assessment throughput, completion rate, and proctoring signals." />
        {loading ? (
          <SkeletonLoader rows={4} variant="cards" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard icon={Users} label="Total Assigned" value={stats?.total_assigned ?? 0} />
            <StatCard icon={Briefcase} label="Completed Submissions" value={stats?.submitted_count ?? 0} tone="success" />
            <StatCard icon={BarChart3} label="Completion Rate" value={stats?.completion_rate ?? 0} suffix="%" tone="accent" />
            <StatCard icon={BarChart3} label="Average Score" value={stats?.average_score ?? "—"} suffix={stats?.average_score != null ? "%" : ""} />
          </div>
        )}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanyProfilePage() {
  const { backendUrl, headers } = useCompanyHeaders();
  const [form, setForm] = useState({
    company_name: "",
    recruiter_name: "",
    website: "",
    location: "",
    industry: "",
    company_size: "",
    contact_number: "",
    description: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axios.get(`${backendUrl}/api/company/profile`, { headers, withCredentials: true })
      .then(({ data }) => {
        const c = data.company || {};
        setForm({
          company_name: c.name || "",
          recruiter_name: c.recruiter_name || data.user?.name || "",
          website: c.website || "",
          location: c.location || "",
          industry: c.industry || "",
          company_size: c.company_size || "",
          contact_number: c.contact_number || "",
          description: c.description || "",
        });
      })
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(`${backendUrl}/api/company/profile`, form, { headers, withCredentials: true });
      toast.success("Company profile updated.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to save company profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CompanyLayout breadcrumbs={[{ label: "Company Profile" }]}>
      <AnimatedPage className="max-w-2xl space-y-6">
        <PageHeader eyebrow="Organization" title="Company Profile" description="Manage approved company workspace details." />
        {loading ? <SkeletonLoader rows={3} /> : (
          <AnimatedCard className="p-6">
            <form className="space-y-4" onSubmit={save}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label" htmlFor="cp-name">Company name</label>
                  <input id="cp-name" className="text-input" required value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="cp-rec">Recruiter name</label>
                  <input id="cp-rec" className="text-input" value={form.recruiter_name} onChange={(e) => setForm({ ...form, recruiter_name: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="cp-web">Website</label>
                  <input id="cp-web" className="text-input" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="cp-loc">Location</label>
                  <input id="cp-loc" className="text-input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cp-desc">Description</label>
                <textarea id="cp-desc" rows={3} className="text-input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <AnimatedButton type="submit" loading={saving} className="w-auto">
                <Save size={14} /> Save Company Profile
              </AnimatedButton>
            </form>
          </AnimatedCard>
        )}
      </AnimatedPage>
    </CompanyLayout>
  );
}

export function CompanySettingsPage() {
  const { backendUrl, headers, setTheme, themePreference } = useCompanyHeaders();
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(
        `${backendUrl}/api/company/settings`,
        { theme: themePreference, email_notifications: emailNotifications },
        { headers, withCredentials: true },
      );
      toast.success("Company settings updated.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to update settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CompanyLayout breadcrumbs={[{ label: "Settings" }]}>
      <AnimatedPage className="max-w-2xl space-y-6">
        <PageHeader eyebrow="Organization" title="Workspace Settings" description="Configure appearance and workspace notifications." />
        <AnimatedCard className="p-6">
          <form className="space-y-5" onSubmit={save}>
            <div className="form-group">
              <label className="form-label" htmlFor="co-theme">Theme preference</label>
              <select id="co-theme" className="text-input" value={themePreference} onChange={(e) => setTheme(e.target.value)}>
                <option value="system">System default</option>
                <option value="light">Light theme</option>
                <option value="dark">Dark theme</option>
              </select>
            </div>
            <label className="flex items-center gap-3 text-sm text-[var(--text)] cursor-pointer">
              <input type="checkbox" checked={emailNotifications} onChange={(e) => setEmailNotifications(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
              <span>Notify team on completed candidate submissions</span>
            </label>
            <AnimatedButton type="submit" loading={saving} className="w-auto">
              <Building2 size={14} /> Save Workspace Settings
            </AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </CompanyLayout>
  );
}
