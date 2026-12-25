import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, Briefcase, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { useInterview } from "../store/interviewStore";
import { getHomeRouteForUser } from "../utils/portalRouting";
import ThemeToggle from "../components/ThemeToggle";
import { AnimatedButton, AnimatedPage } from "../components/ui/AnimatedPrimitives";

function passwordStrength(password) {
  if (!password) return { score: 0, label: "", color: "var(--border)" };
  let score = 0;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  if (score <= 1) return { score: 1, label: "Needs at least 10 characters", color: "var(--red)" };
  if (score === 2) return { score: 2, label: "Fair password", color: "var(--yellow)" };
  if (score === 3) return { score: 3, label: "Good password", color: "var(--primary)" };
  return { score: 4, label: "Strong password", color: "var(--green)" };
}

export default function AuthPage({ portal = "candidate", mode = "login" }) {
  const { backendUrl, setAuthenticatedUser } = useInterview();
  const navigate = useNavigate();
  const loadingRef = useRef(false);
  const googleSignInRef = useRef(null);

  const isAdmin = portal === "admin";
  const isCompany = portal === "company";
  const isRegistering = portal === "candidate" && mode === "register";
  const googleClientId = portal === "candidate" ? import.meta.env.VITE_GOOGLE_CLIENT_ID : null;

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [mfaChallenge, setMfaChallenge] = useState(null);
  const [mfaCode, setMfaCode] = useState("");

  const strength = useMemo(() => passwordStrength(values.password), [values.password]);

  const completeSignIn = useCallback((payload) => {
    const signedInUser = payload.user;
    setAuthenticatedUser(signedInUser);
    toast.success(`Signed in as ${signedInUser.name || signedInUser.email}`);
    navigate(getHomeRouteForUser(signedInUser), { replace: true });
  }, [navigate, setAuthenticatedUser]);

  const signInWithGoogle = useCallback(async (credential) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/auth/google-login`,
        { credential, workspace: "candidate" },
        { withCredentials: true },
      );
      completeSignIn(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to verify Google sign-in.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [backendUrl, completeSignIn]);
  googleSignInRef.current = signInWithGoogle;

  useEffect(() => {
    let active = true;
    const initializeGoogle = () => {
      const button = document.getElementById("workspace-google-button");
      if (!active || !googleClientId || !button || !window.google?.accounts?.id) return;
      window.workspaceGoogleSignIn = (credential) => googleSignInRef.current?.(credential);
      if (!window.workspaceGoogleInitialized) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: (response) => window.workspaceGoogleSignIn?.(response.credential),
        });
        window.workspaceGoogleInitialized = true;
      }
      window.google.accounts.id.renderButton(button, {
        theme: "outline",
        size: "large",
        width: Math.min(button.clientWidth || 360, 360),
        shape: "pill",
        text: "signin_with",
      });
    };
    const script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (window.google?.accounts?.id) initializeGoogle();
    else if (script) script.addEventListener("load", initializeGoogle, { once: true });
    return () => {
      active = false;
      script?.removeEventListener("load", initializeGoogle);
    };
  }, [googleClientId]);

  const validate = () => {
    const errors = {};
    if (isRegistering && !values.name.trim()) errors.name = "Enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (values.password.length < (isRegistering ? 10 : 1)) {
      errors.password = isRegistering
        ? "Password must be at least 10 characters."
        : "Enter your password.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (loadingRef.current || !validate()) return;
    loadingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const endpoint = isAdmin
        ? "/api/auth/admin/login"
        : isCompany
          ? "/api/auth/company/login"
          : isRegistering
            ? "/api/auth/candidate/register"
            : "/api/auth/candidate/login";
      const payload = isRegistering
        ? { name: values.name, email: values.email, password: values.password }
        : { email: values.email, password: values.password };
      const response = await axios.post(`${backendUrl}${endpoint}`, payload, { withCredentials: true });
      if (response.data?.mfa_required) {
        setMfaChallenge(response.data.mfa_token);
        toast.info("Enter the 6-digit authenticator code to complete admin login.");
        return;
      }
      completeSignIn(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Authentication failed. Check your credentials.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  const submitMfa = async (event) => {
    event.preventDefault();
    if (loadingRef.current || !mfaChallenge) return;
    loadingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const response = await axios.post(
        `${backendUrl}/api/auth/admin/login/verify-mfa`,
        { mfa_token: mfaChallenge, code: mfaCode.trim() },
        { withCredentials: true },
      );
      completeSignIn(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Invalid verification code.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  const portalBadge = isAdmin ? "Administration" : isCompany ? "Company Portal" : "Candidate Portal";
  const heading = isAdmin
    ? "Administrator sign in"
    : isCompany
      ? "Company sign in"
      : isRegistering
        ? "Create candidate account"
        : "Candidate sign in";

  return (
    <AnimatedPage className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--bg)] text-[var(--text)]">
      {/* Left Brand Panel */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between border-r border-[var(--border)] bg-[var(--surface)] p-10 relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full opacity-40 blur-3xl"
          style={{ background: "var(--accent-soft)" }}
          aria-hidden="true"
        />
        <Link to="/" className="relative z-10 inline-flex items-center gap-2.5 text-[var(--text-heading)] no-underline">
          <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
            IV
          </span>
          <span className="text-base font-bold tracking-tight">IntelliView Pro</span>
        </Link>

        <div className="relative z-10 space-y-6 max-w-md">
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)]">
            {isAdmin ? <KeyRound size={13} /> : isCompany ? <Briefcase size={13} /> : <User size={13} />}
            {portalBadge}
          </span>
          <h2 className="text-3xl font-bold tracking-tight text-[var(--text-heading)] leading-tight">
            {isAdmin
              ? "Platform governance, company approvals, and security controls."
              : isCompany
                ? "Verified company assessments and candidate evaluation."
                : "Prepare, perform, and review your verified interview feedback."}
          </h2>
          <ul className="space-y-3 text-sm text-[var(--text-secondary)]">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 size={16} className="text-[var(--green)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Strict portal isolation enforced on every server endpoint</span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck size={16} className="text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {isAdmin
                  ? "Audit-logged administrative controls with optional MFA"
                  : isCompany
                    ? "New company registrations undergo admin verification before activation"
                    : "Autosaved session recovery and completed-only report history"}
              </span>
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-xs text-[var(--text-muted)]">
          IntelliView Pro · {portalBadge}
        </p>
      </aside>

      {/* Right Auth Form Column */}
      <main className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-8">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-heading)] no-underline">
            <ArrowLeft size={15} /> Back to home
          </Link>
          <ThemeToggle compact />
        </div>

        <div className="mx-auto w-full max-w-[440px] py-8">
          <div className="mb-4 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)]">
              {portalBadge}
            </span>
          </div>

          <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 shadow-[var(--shadow-card)]">
            <h1 id="auth-title" className="text-2xl font-bold tracking-tight text-[var(--text-heading)]">
              {heading}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              {isAdmin
                ? "Restricted portal for authorized platform administrators only."
                : isCompany
                  ? "Sign in with your organization credentials. New companies require admin verification."
                  : isRegistering
                    ? "Register a dedicated Candidate account for mock interviews and assigned tests."
                    : "Sign in to your Candidate portal."}
            </p>

            {mfaChallenge ? (
              <form className="mt-6 space-y-4" onSubmit={submitMfa}>
                <div className="form-group">
                  <label className="form-label" htmlFor="admin-mfa-code">Authenticator 6-digit code</label>
                  <input
                    id="admin-mfa-code"
                    className="text-input font-mono text-center tracking-[0.25em]"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456"
                    required
                    autoFocus
                  />
                </div>
                {error && (
                  <div className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-3.5 py-2.5 text-xs text-[var(--red-text)]" role="alert">
                    {error}
                  </div>
                )}
                <AnimatedButton className="w-full min-h-[44px]" type="submit" loading={loading}>
                  Verify MFA &amp; Sign In
                </AnimatedButton>
              </form>
            ) : (
              <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
                {isRegistering && (
                  <div className="form-group">
                    <label className="form-label" htmlFor="auth-name">Full name</label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                      <input
                        autoComplete="name"
                        className="text-input pl-10"
                        id="auth-name"
                        placeholder="Alex Rivera"
                        value={values.name}
                        onChange={(event) => {
                          setValues({ ...values, name: event.target.value });
                          if (fieldErrors.name) setFieldErrors({ ...fieldErrors, name: "" });
                        }}
                        aria-invalid={Boolean(fieldErrors.name)}
                      />
                    </div>
                    {fieldErrors.name && <span className="text-xs text-[var(--red-text)]">{fieldErrors.name}</span>}
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="auth-email">Email address</label>
                  <div className="relative">
                    <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                    <input
                      autoComplete="email"
                      className="text-input pl-10"
                      id="auth-email"
                      type="email"
                      placeholder={isCompany ? "recruiter@company.com" : "you@example.com"}
                      value={values.email}
                      onChange={(event) => {
                        setValues({ ...values, email: event.target.value });
                        if (fieldErrors.email) setFieldErrors({ ...fieldErrors, email: "" });
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                    />
                  </div>
                  {fieldErrors.email && <span className="text-xs text-[var(--red-text)]">{fieldErrors.email}</span>}
                </div>

                <div className="form-group">
                  <div className="flex items-center justify-between">
                    <label className="form-label" htmlFor="auth-password">Password</label>
                    {!isRegistering && !isAdmin && (
                      <Link
                        className="text-xs font-medium text-[var(--accent-text)] hover:underline no-underline"
                        to={isCompany ? "/company/forgot-password" : "/candidate/forgot-password"}
                      >
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
                    <input
                      autoComplete={isRegistering ? "new-password" : "current-password"}
                      className="text-input pl-10 pr-11"
                      id="auth-password"
                      type={showPassword ? "text" : "password"}
                      placeholder={isRegistering ? "At least 10 characters" : "Enter your password"}
                      value={values.password}
                      onChange={(event) => {
                        setValues({ ...values, password: event.target.value });
                        if (fieldErrors.password) setFieldErrors({ ...fieldErrors, password: "" });
                      }}
                      aria-invalid={Boolean(fieldErrors.password)}
                    />
                    <button
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  {fieldErrors.password && <span className="text-xs text-[var(--red-text)]">{fieldErrors.password}</span>}

                  {isRegistering && values.password.length > 0 && (
                    <div className="pt-1 space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className="h-1 rounded-full transition-colors"
                            style={{ background: strength.score >= step ? strength.color : "var(--border)" }}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">{strength.label}</p>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-3.5 py-2.5 text-xs text-[var(--red-text)]" role="alert">
                    {error}
                  </div>
                )}

                <AnimatedButton className="w-full min-h-[44px]" type="submit" loading={loading}>
                  {loading ? "Authenticating…" : isRegistering ? "Create Candidate Account" : "Sign In"}
                </AnimatedButton>
              </form>
            )}

            {!isAdmin && (
              <div className="mt-5 text-center text-xs text-[var(--text-secondary)] space-y-2">
                {isCompany ? (
                  <p>
                    New hiring organization?{" "}
                    <Link className="font-semibold text-[var(--accent-text)] hover:underline" to="/company/register">
                      Register company for verification
                    </Link>
                  </p>
                ) : isRegistering ? (
                  <p>
                    Already have a candidate account?{" "}
                    <Link className="font-semibold text-[var(--accent-text)] hover:underline" to="/candidate/login">
                      Candidate Sign In
                    </Link>
                  </p>
                ) : (
                  <p>
                    Need a candidate account?{" "}
                    <Link className="font-semibold text-[var(--accent-text)] hover:underline" to="/candidate/register">
                      Candidate Register
                    </Link>
                  </p>
                )}
              </div>
            )}

            {googleClientId && (
              <>
                <div className="my-5 flex items-center gap-3 text-xs text-[var(--text-muted)]">
                  <span className="h-px flex-1 bg-[var(--border)]" />
                  <span>or continue with</span>
                  <span className="h-px flex-1 bg-[var(--border)]" />
                </div>
                <div id="workspace-google-button" className="flex min-h-[40px] justify-center" aria-label="Continue with Google" />
              </>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-[var(--text-muted)]">
          Role and portal permissions are strictly verified on the server.
        </p>
      </main>
    </AnimatedPage>
  );
}
