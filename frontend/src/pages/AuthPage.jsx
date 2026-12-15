import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { useInterview } from "../store/interviewStore";
import ThemeToggle from "../components/ThemeToggle";
import "../styles/Workspace.css";

export default function AuthPage({ workspace }) {
  const { backendUrl, setUser } = useInterview();
  const navigate = useNavigate();
  const loadingRef = useRef(false);
  const googleSignInRef = useRef(null);
  const isCompany = workspace === "company";
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const [isRegistering, setIsRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [values, setValues] = useState({ name: "", email: "", password: "" });

  const completeSignIn = useCallback((response) => {
    const signedInUser = {
      ...response.data.user,
      access_token: response.data.access_token,
      token: response.data.access_token,
    };
    setUser(signedInUser);
    localStorage.setItem("openmock_user", JSON.stringify(signedInUser));
    navigate(signedInUser.role === "recruiter" ? "/company" : "/candidate", { replace: true });
  }, [navigate, setUser]);

  const signInWithGoogle = useCallback(async (credential) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const response = await axios.post(`${backendUrl}/api/auth/google-login`, { credential });
      completeSignIn(response);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Unable to verify Google sign-in. Please try again.");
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
    if (isRegistering && !values.name.trim()) errors.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (values.password.length < (isRegistering ? 10 : 1)) {
      errors.password = isRegistering
        ? "Use at least 10 characters."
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
      const endpoint = isRegistering ? "register" : "login";
      const payload = isRegistering
        ? values
        : { email: values.email, password: values.password };
      const response = await axios.post(`${backendUrl}/api/auth/${endpoint}`, payload);
      completeSignIn(response);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || "Sign-in failed. Please try again.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <header className="workspace-brand">
        <Link to="/" className="brand-link">
          <span className="workspace-brand-mark" aria-hidden="true">IV</span>
          <span>IntelliView Pro</span>
        </Link>
        <ThemeToggle />
      </header>
      <section className="auth-panel" aria-labelledby="auth-title">
        <Link to="/" className="back-link">← All workspaces</Link>
        <p className="eyebrow">{isCompany ? "Company workspace" : "Candidate workspace"}</p>
        <h1 id="auth-title">{isRegistering ? "Create your account" : `Sign in${isCompany ? " to manage assessments" : " to take your test"}`}</h1>
        <p className="auth-description">
          {isCompany
            ? "Company access is granted only after workspace setup or an invitation."
            : "Use your account to view and take tests assigned to you."}
        </p>
        <form className="auth-form" onSubmit={submit} noValidate>
          {isRegistering && (
            <div className="form-group">
              <label className="form-label" htmlFor="auth-name">Full name</label>
              <input
                autoComplete="name"
                className="text-input"
                id="auth-name"
                value={values.name}
                onChange={(event) => setValues({ ...values, name: event.target.value })}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "auth-name-error" : undefined}
              />
              {fieldErrors.name && <span className="field-error" id="auth-name-error">{fieldErrors.name}</span>}
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="auth-email">Email address</label>
            <input
              autoComplete="email"
              className="text-input"
              id="auth-email"
              type="email"
              value={values.email}
              onChange={(event) => setValues({ ...values, email: event.target.value })}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "auth-email-error" : undefined}
            />
            {fieldErrors.email && <span className="field-error" id="auth-email-error">{fieldErrors.email}</span>}
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="auth-password">Password</label>
            <div className="password-field">
              <input
                autoComplete={isRegistering ? "new-password" : "current-password"}
                className="text-input"
                id="auth-password"
                type={showPassword ? "text" : "password"}
                value={values.password}
                onChange={(event) => setValues({ ...values, password: event.target.value })}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "auth-password-error" : undefined}
              />
              <button
                className="password-toggle"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {fieldErrors.password && <span className="field-error" id="auth-password-error">{fieldErrors.password}</span>}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn-primary auth-submit" type="submit" disabled={loading}>
            {loading && <span className="spinner-sm" aria-hidden="true" />}
            {loading ? "Signing in…" : isRegistering ? "Create account" : "Sign in"}
          </button>
        </form>
        <p className="auth-switch">
          {isRegistering ? "Already have an account?" : "New to IntelliView Pro?"}{" "}
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setIsRegistering((registering) => !registering);
              setError("");
              setFieldErrors({});
            }}
          >
            {isRegistering ? "Sign in" : "Create an account"}
          </button>
        </p>
        {googleClientId && (
          <>
            <div className="auth-divider"><span>or continue with</span></div>
            <div id="workspace-google-button" className="google-login-button" aria-label="Continue with Google" />
          </>
        )}
      </section>
    </main>
  );
}
