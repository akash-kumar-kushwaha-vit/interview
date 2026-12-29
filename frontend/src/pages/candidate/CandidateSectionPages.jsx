import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { CalendarClock, Code2, FileText, Mic, Save, UploadCloud, User } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../../store/interviewStore";
import { CandidateLayout } from "../../components/layouts/PortalLayouts";
import { PageHeader } from "../../components/ui/DashboardLayout";
import {
  AnimatedButton,
  AnimatedCard,
  AnimatedPage,
  EmptyState,
  SkeletonLoader,
  StatusBadge,
} from "../../components/ui/AnimatedPrimitives";
import { computeClientScheduleState, formatCountdown, formatLocalDateTime } from "../../utils/scheduleTime";
import LandingPage from "../LandingPage";

const EMPTY_HEADERS = {};

function useCandidateHeaders() {
  const { backendUrl, user, setUser, setTheme, themePreference } = useInterview();
  return { backendUrl, user, setUser, headers: EMPTY_HEADERS, setTheme, themePreference };
}

export function CandidateInterviewsPage() {
  return <LandingPage embedded />;
}

export function CandidateAssessmentsPage() {
  const { backendUrl, headers } = useCandidateHeaders();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    axios.get(`${backendUrl}/api/candidate/assessments`, { headers, withCredentials: true })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setRows(list);
        if (list[0]?.server_now) {
          setServerOffsetMs(Number(list[0].server_now) * 1000 - Date.now());
        }
      })
      .catch((err) => setError(err.response?.data?.detail || "Unable to load assigned assessments."))
      .finally(() => setLoading(false));
  }, [backendUrl, headers]);

  const serverNowMs = nowTick + serverOffsetMs;

  return (
    <CandidateLayout breadcrumbs={[{ label: "Assigned Assessments" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Candidate Portal"
          title="Assigned Assessments"
          description="Company evaluations assigned specifically to your candidate account."
        />
        {error && <p className="text-sm text-[var(--red-text)]">{error}</p>}
        {loading ? (
          <SkeletonLoader rows={3} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No assigned assessments"
            description="When a verified company invites you to an assessment, it will appear here."
          />
        ) : (
          <div className="space-y-3">
            {rows.map((item) => {
              const sched = computeClientScheduleState(item, serverNowMs);
              const isSubmitted = item.status === "submitted";
              const isCancelled = item.status === "cancelled";
              const badgeStatus = isSubmitted
                ? "submitted"
                : isCancelled
                  ? "cancelled"
                  : item.status === "in_progress"
                    ? "in_progress"
                    : sched.status === "upcoming"
                      ? "upcoming"
                      : sched.status === "expired"
                        ? "expired"
                        : "assigned";
              const blockedStart = item.status === "assigned" && !sched.canStart;
              return (
                <AnimatedCard key={item.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[var(--text-heading)]">{item.title}</h2>
                      <StatusBadge status={badgeStatus} />
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {item.company} · {item.duration_minutes || 60} min
                    </p>
                    {(item.schedule_start_at || item.schedule_expires_at) && (
                      <p className="text-xs text-[var(--text-muted)] inline-flex flex-wrap items-center gap-1.5">
                        <CalendarClock size={12} aria-hidden="true" />
                        <span>
                          {item.schedule_start_at ? `Opens: ${formatLocalDateTime(item.schedule_start_at)}` : "Open immediately"}
                          {item.schedule_expires_at ? ` · Closes: ${formatLocalDateTime(item.schedule_expires_at)}` : ""}
                        </span>
                      </p>
                    )}
                    {item.status === "assigned" && sched.status === "upcoming" && (
                      <p className="text-xs font-medium text-[var(--yellow-text)]">
                        Starts in {formatCountdown(sched.startsInSec)}
                      </p>
                    )}
                    {isCancelled && item.cancellation_reason && (
                      <p className="text-xs text-[var(--red-text)]">{item.cancellation_reason}</p>
                    )}
                  </div>
                  {isCancelled ? (
                    <span className="btn-ghost btn-sm opacity-60 cursor-not-allowed shrink-0">Cancelled</span>
                  ) : blockedStart ? (
                    <button type="button" className="btn-ghost btn-sm shrink-0" disabled>
                      {sched.status === "upcoming" ? `Starts in ${formatCountdown(sched.startsInSec)}` : "Expired"}
                    </button>
                  ) : (
                    <Link className="btn-primary btn-sm w-auto shrink-0" to={`/candidate/assignments/${encodeURIComponent(item.id)}`}>
                      {isSubmitted ? "View summary" : item.status === "in_progress" ? "Continue" : "Open assessment"}
                    </Link>
                  )}
                </AnimatedCard>
              );
            })}
          </div>
        )}
      </AnimatedPage>
    </CandidateLayout>
  );
}

export function CandidateCodingPracticePage() {
  return (
    <CandidateLayout breadcrumbs={[{ label: "Coding Practice" }]}>
      <AnimatedPage className="space-y-6">
        <PageHeader
          eyebrow="Candidate Portal"
          title="Coding Practice"
          description="Practice live technical coding rounds with CodeMirror, multi-language support, and AI follow-ups."
          actions={(
            <Link className="btn-primary w-auto" to="/practice">
              <Mic size={15} /> Launch Technical Coding Session
            </Link>
          )}
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AnimatedCard className="p-6 space-y-3">
            <Code2 size={22} className="text-[var(--accent-text)]" />
            <h2 className="text-lg font-semibold text-[var(--text-heading)]">AI Technical + Coding Round</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Work through conceptual questions followed by live coding in Python, JavaScript, Java, C++, Go, or Rust with autosaved drafts.
            </p>
            <Link className="btn-primary btn-sm w-auto" to="/practice">Start coding round</Link>
          </AnimatedCard>
          <AnimatedCard className="p-6 space-y-3">
            <FileText size={22} className="text-[var(--accent-text)]" />
            <h2 className="text-lg font-semibold text-[var(--text-heading)]">Assigned Coding Assessments</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Complete company coding evaluations with sample test cases and isolated container grading.
            </p>
            <Link className="btn-ghost btn-sm" to="/candidate/assessments">View assigned tests</Link>
          </AnimatedCard>
        </div>
      </AnimatedPage>
    </CandidateLayout>
  );
}

export function CandidateResumePage() {
  const { backendUrl, headers } = useCandidateHeaders();
  const [resume, setResume] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const fetchResume = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${backendUrl}/api/candidate/resume`, { headers, withCredentials: true });
      setResume(data);
    } catch {
      setResume(null);
    } finally {
      setLoading(false);
    }
  }, [backendUrl, headers]);

  useEffect(() => {
    fetchResume();
  }, [fetchResume]);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await axios.post(`${backendUrl}/upload-resume`, fd, { headers, withCredentials: true });
      toast.success("Resume indexed successfully.");
      await fetchResume();
    } catch (err) {
      toast.error(err.response?.data?.detail || "Resume upload failed.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <CandidateLayout breadcrumbs={[{ label: "My Resume" }]}>
      <AnimatedPage className="space-y-6 max-w-3xl">
        <PageHeader
          eyebrow="Candidate Portal"
          title="My Resume"
          description="Upload your PDF, DOCX, or TXT resume to personalize AI interview questions."
        />
        <AnimatedCard className="p-6 space-y-5">
          <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-8 text-center cursor-pointer hover:border-[var(--primary)]">
            <UploadCloud size={26} className="text-[var(--accent-text)]" />
            <span className="text-sm font-medium text-[var(--text-heading)]">
              {uploading ? "Processing resume…" : "Click to upload a new PDF, DOCX, or TXT resume"}
            </span>
            <input type="file" accept=".pdf,.docx,.txt" className="sr-only" onChange={upload} disabled={uploading} />
          </label>

          {loading ? (
            <SkeletonLoader rows={2} />
          ) : resume?.uploaded ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-heading)]">Indexed file: {resume.filename}</span>
                <StatusBadge status="completed" label={`${resume.chunks} context chunks`} />
              </div>
              <pre className="max-h-64 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 text-xs text-[var(--text-secondary)] whitespace-pre-wrap">
                {resume.preview}
              </pre>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">No resume uploaded yet.</p>
          )}
        </AnimatedCard>
      </AnimatedPage>
    </CandidateLayout>
  );
}

export function CandidateProfilePage() {
  const { backendUrl, headers, user, setUser } = useCandidateHeaders();
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const { data } = await axios.put(
        `${backendUrl}/api/candidate/profile`,
        { name: name.trim() },
        { headers, withCredentials: true },
      );
      const updated = { ...user, ...data };
      setUser(updated);
      toast.success("Profile updated.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CandidateLayout breadcrumbs={[{ label: "Profile" }]}>
      <AnimatedPage className="space-y-6 max-w-2xl">
        <PageHeader eyebrow="Account" title="Candidate Profile" description="Manage your personal display information." />
        <AnimatedCard className="p-6 space-y-4">
          <div className="flex items-center gap-3 pb-4 border-b border-[var(--border)]">
            <div className="grid h-12 w-12 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <User size={22} />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text-heading)]">{user?.email}</p>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                Role: Candidate
              </span>
            </div>
          </div>

          <form className="space-y-4" onSubmit={save}>
            <div className="form-group">
              <label className="form-label" htmlFor="cand-prof-name">Full name</label>
              <input id="cand-prof-name" className="text-input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <AnimatedButton type="submit" loading={saving} className="w-auto">
              <Save size={14} /> Save Profile
            </AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </CandidateLayout>
  );
}

export function CandidateSettingsPage() {
  const { backendUrl, headers, setTheme, themePreference } = useCandidateHeaders();
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axios.put(
        `${backendUrl}/api/candidate/settings`,
        { theme: themePreference, email_notifications: emailNotifications },
        { headers, withCredentials: true },
      );
      toast.success("Settings saved.");
    } catch (err) {
      toast.error(err.response?.data?.detail || "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CandidateLayout breadcrumbs={[{ label: "Settings" }]}>
      <AnimatedPage className="space-y-6 max-w-2xl">
        <PageHeader eyebrow="Account" title="Candidate Settings" description="Appearance and notification preferences." />
        <AnimatedCard className="p-6">
          <form className="space-y-5" onSubmit={save}>
            <div className="form-group">
              <label className="form-label" htmlFor="cand-theme">Theme preference</label>
              <select
                id="cand-theme"
                className="text-input"
                value={themePreference}
                onChange={(e) => setTheme(e.target.value)}
              >
                <option value="system">System default</option>
                <option value="light">Light theme</option>
                <option value="dark">Dark theme</option>
              </select>
            </div>
            <label className="flex items-center gap-3 text-sm text-[var(--text)] cursor-pointer">
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(e) => setEmailNotifications(e.target.checked)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              <span>Notify me when new assessments or reports are ready</span>
            </label>
            <AnimatedButton type="submit" loading={saving} className="w-auto">Save Preferences</AnimatedButton>
          </form>
        </AnimatedCard>
      </AnimatedPage>
    </CandidateLayout>
  );
}
