import { useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, CheckCircle2, KeyRound, Mail } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import { AnimatedButton, AnimatedCard, AnimatedPage } from "../components/ui/AnimatedPrimitives";

export function ForgotPasswordPage({ portal = "candidate" }) {
  const { backendUrl } = useInterview();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loginPath = portal === "company" ? "/company/login" : "/candidate/login";
  const resetPath = portal === "company" ? "/company/reset-password" : "/candidate/reset-password";

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const { data } = await axios.post(`${backendUrl}/api/auth/${portal}/forgot-password`, { email });
      setMessage(data.message);
      toast.success("Password reset request processed.");
    } catch (err) {
      setError(err.response?.data?.detail || "Unable to process password reset request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] p-6 flex flex-col justify-between">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <Link to={loginPath} className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-heading)] no-underline">
          <ArrowLeft size={15} /> Back to {portal === "company" ? "Company" : "Candidate"} Login
        </Link>
        <ThemeToggle compact />
      </div>

      <AnimatedCard className="mx-auto w-full max-w-md p-7 space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            {portal === "company" ? "Company Portal" : "Candidate Portal"}
          </p>
          <h1 className="text-2xl font-bold text-[var(--text-heading)]">Forgot password</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Enter your registered {portal} email to initiate password recovery.
          </p>
        </div>

        {message ? (
          <div className="space-y-3 rounded-lg border border-[rgba(21,128,61,0.3)] bg-[var(--green-soft)] p-4 text-xs text-[var(--green-text)]">
            <p className="flex items-center gap-2 font-semibold"><CheckCircle2 size={15} /> Request submitted</p>
            <p>{message}</p>
            <Link className="btn-ghost btn-sm inline-flex" to={resetPath}>Have a reset token? Reset password</Link>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <div className="form-group">
              <label className="form-label" htmlFor="fp-email">Email address</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input id="fp-email" type="email" className="text-input pl-10" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            {error && <p className="text-xs text-[var(--red-text)]" role="alert">{error}</p>}
            <AnimatedButton type="submit" loading={submitting} className="w-full">
              {submitting ? "Sending…" : "Send reset instructions"}
            </AnimatedButton>
          </form>
        )}
      </AnimatedCard>
      <div />
    </AnimatedPage>
  );
}

export function ResetPasswordPage({ portal = "candidate" }) {
  const { backendUrl } = useInterview();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const loginPath = portal === "company" ? "/company/login" : "/candidate/login";

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await axios.post(`${backendUrl}/api/auth/${portal}/reset-password`, { token, password });
      setDone(true);
      toast.success("Password updated. Please sign in again.");
    } catch (err) {
      setError(err.response?.data?.detail || "Unable to reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] p-6 flex flex-col justify-between">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <Link to={loginPath} className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-heading)] no-underline">
          <ArrowLeft size={15} /> Back to Sign In
        </Link>
        <ThemeToggle compact />
      </div>

      <AnimatedCard className="mx-auto w-full max-w-md p-7 space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            {portal === "company" ? "Company Portal" : "Candidate Portal"}
          </p>
          <h1 className="text-2xl font-bold text-[var(--text-heading)]">Reset password</h1>
        </div>

        {done ? (
          <div className="space-y-3 text-center">
            <KeyRound size={26} className="mx-auto text-[var(--green)]" />
            <p className="text-sm text-[var(--text-secondary)]">Your password has been reset and existing sessions were revoked.</p>
            <Link className="btn-primary w-full" to={loginPath}>Sign In Now</Link>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <div className="form-group">
              <label className="form-label" htmlFor="rp-token">Reset token</label>
              <input id="rp-token" className="text-input font-mono" required value={token} onChange={(e) => setToken(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="rp-pass">New password (min 10 chars)</label>
              <input id="rp-pass" type="password" className="text-input" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="rp-confirm">Confirm new password</label>
              <input id="rp-confirm" type="password" className="text-input" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            {error && <p className="text-xs text-[var(--red-text)]" role="alert">{error}</p>}
            <AnimatedButton type="submit" loading={submitting} className="w-full">
              Reset Password
            </AnimatedButton>
          </form>
        )}
      </AnimatedCard>
      <div />
    </AnimatedPage>
  );
}
