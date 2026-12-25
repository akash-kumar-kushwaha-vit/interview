import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, Building2, CheckCircle2, Eye, EyeOff, FileUp, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import { AnimatedButton, AnimatedCard, AnimatedPage } from "../components/ui/AnimatedPrimitives";

export default function CompanyRegisterPage() {
  const { backendUrl, setAuthenticatedUser } = useInterview();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [useInvite, setUseInvite] = useState(false);
  const [logoFile, setLogoFile] = useState(null);
  const [docFiles, setDocFiles] = useState([]);
  const [form, setForm] = useState({
    company_name: "",
    official_email: "",
    recruiter_name: "",
    contact_number: "",
    website: "",
    location: "",
    industry: "",
    company_size: "11-50",
    description: "",
    password: "",
    confirm_password: "",
    invitation_token: "",
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    if (form.password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (form.password !== form.confirm_password) {
      setError("Password and confirm password do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (!useInvite && k === "invitation_token") return;
        fd.append(k, v);
      });
      if (logoFile) fd.append("logo", logoFile);
      for (const f of docFiles) fd.append("verification_documents", f);

      const { data } = await axios.post(`${backendUrl}/api/auth/company/register`, fd, {
        withCredentials: true,
        headers: { "Content-Type": "multipart/form-data" },
      });

      const signedInUser = data.user;
      setAuthenticatedUser(signedInUser);
      toast.success("Company registration submitted for administrator review.");
      navigate(
        signedInUser.verification_status === "APPROVED" ? "/company/dashboard" : "/company/verification",
        { replace: true },
      );
    } catch (err) {
      setError(err.response?.data?.detail || "Unable to register company workspace. Verify all required fields.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] pb-14">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] no-underline">
            <ArrowLeft size={15} /> Back to home
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle compact />
            <Link className="btn-ghost btn-sm" to="/company/login">Company Sign In</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6 pt-10 space-y-6">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)]">
            <Building2 size={13} /> Company Portal Registration
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-heading)]">
            Register your company for verification
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Every newly registered organization begins in <strong>Pending Verification</strong> status until reviewed and approved by a platform administrator.
          </p>
        </div>

        <AnimatedCard className="p-6 sm:p-8">
          <div className="mb-6 flex items-center justify-between rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
            <span className="flex items-center gap-2 text-[var(--text-secondary)]">
              <ShieldCheck size={15} className="text-[var(--accent-text)]" />
              Registering as a new company or joining an approved team via invite?
            </span>
            <button
              type="button"
              className="font-semibold text-[var(--accent-text)] underline shrink-0"
              onClick={() => {
                setUseInvite((v) => !v);
                setError("");
              }}
            >
              {useInvite ? "Register new company" : "Use teammate invite"}
            </button>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            {useInvite ? (
              <div className="form-group">
                <label className="form-label" htmlFor="comp-invite">Company invitation token</label>
                <input
                  id="comp-invite"
                  className="text-input font-mono"
                  required
                  value={form.invitation_token}
                  onChange={(e) => setForm({ ...form, invitation_token: e.target.value })}
                  placeholder="Paste the 1-time teammate invitation token"
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="form-group">
                    <label className="form-label" htmlFor="comp-name">Company name</label>
                    <input
                      id="comp-name"
                      className="text-input"
                      required
                      value={form.company_name}
                      onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                      placeholder="Acme Engineering Pvt Ltd"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="comp-website">Company website</label>
                    <input
                      id="comp-website"
                      type="url"
                      className="text-input"
                      value={form.website}
                      onChange={(e) => setForm({ ...form, website: e.target.value })}
                      placeholder="https://acme.example.com"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="form-group">
                    <label className="form-label" htmlFor="comp-industry">Industry</label>
                    <input
                      id="comp-industry"
                      className="text-input"
                      required
                      value={form.industry}
                      onChange={(e) => setForm({ ...form, industry: e.target.value })}
                      placeholder="Software / FinTech"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="comp-size">Company size</label>
                    <select
                      id="comp-size"
                      className="text-input"
                      value={form.company_size}
                      onChange={(e) => setForm({ ...form, company_size: e.target.value })}
                    >
                      <option value="1-10">1–10 employees</option>
                      <option value="11-50">11–50 employees</option>
                      <option value="51-200">51–200 employees</option>
                      <option value="201-1000">201–1,000 employees</option>
                      <option value="1000+">1,000+ employees</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="comp-location">Company location</label>
                    <input
                      id="comp-location"
                      className="text-input"
                      required
                      value={form.location}
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
                      placeholder="Bengaluru / Remote"
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="comp-desc">Company description</label>
                  <textarea
                    id="comp-desc"
                    rows={3}
                    className="text-input"
                    required
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Describe your organization and hiring teams."
                  />
                </div>
              </>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[var(--border)] pt-4">
              <div className="form-group">
                <label className="form-label" htmlFor="comp-recruiter">Recruiter full name</label>
                <input
                  id="comp-recruiter"
                  className="text-input"
                  required
                  value={form.recruiter_name}
                  onChange={(e) => setForm({ ...form, recruiter_name: e.target.value })}
                  placeholder="Jordan Lee"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="comp-email">Official company email</label>
                <input
                  id="comp-email"
                  type="email"
                  className="text-input"
                  required
                  value={form.official_email}
                  onChange={(e) => setForm({ ...form, official_email: e.target.value })}
                  placeholder="hiring@company.com"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="comp-phone">Contact number</label>
                <input
                  id="comp-phone"
                  className="text-input"
                  value={form.contact_number}
                  onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                  placeholder="+1 (555) 234-5678"
                />
              </div>
            </div>

            {!useInvite && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label" htmlFor="comp-logo">Company logo (PNG/JPG/WEBP, max 1 MB)</label>
                  <input
                    id="comp-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="text-input py-2 text-xs"
                    onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="comp-docs">
                    Verification documents <span className="optional">(PDF/Image/DOCX, up to 5)</span>
                  </label>
                  <label
                    htmlFor="comp-docs"
                    className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--primary)]"
                  >
                    <FileUp size={15} className="text-[var(--accent-text)] shrink-0" />
                    <span className="truncate">
                      {docFiles.length ? `${docFiles.length} document(s) attached` : "Upload registration / authorization proof"}
                    </span>
                    <input
                      id="comp-docs"
                      type="file"
                      multiple
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt"
                      className="sr-only"
                      onChange={(e) => setDocFiles(Array.from(e.target.files || []))}
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-[var(--border)] pt-4">
              <div className="form-group">
                <label className="form-label" htmlFor="comp-pass">Password (min 10 chars)</label>
                <div className="relative">
                  <input
                    id="comp-pass"
                    type={showPassword ? "text" : "password"}
                    className="text-input pr-10"
                    required
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                  <button
                    type="button"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="comp-confirm">Confirm password</label>
                <input
                  id="comp-confirm"
                  type={showPassword ? "text" : "password"}
                  className="text-input"
                  required
                  value={form.confirm_password}
                  onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-4 py-3 text-xs text-[var(--red-text)]" role="alert">
                {error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <p className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <CheckCircle2 size={14} className="text-[var(--green)]" /> Admin review protects company assessments &amp; candidate privacy.
              </p>
              <AnimatedButton type="submit" loading={submitting} className="w-auto">
                {submitting ? "Submitting verification…" : "Register Company"}
              </AnimatedButton>
            </div>
          </form>
        </AnimatedCard>
      </main>
    </AnimatedPage>
  );
}
