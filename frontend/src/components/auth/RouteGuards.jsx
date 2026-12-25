import { useEffect, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import axios from "axios";
import { ShieldAlert } from "lucide-react";
import { useInterview } from "../../store/interviewStore";
import { getHomeRouteForUser, resolveRouteAccess } from "../../utils/portalRouting";
import { SkeletonLoader } from "../ui/AnimatedPrimitives";

export function AuthLoadingScreen({ label = "Verifying portal authorization…" }) {
  return (
    <main className="min-h-screen bg-[var(--bg)] p-6 sm:p-10 max-w-5xl mx-auto" role="status" aria-live="polite">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
          IV
        </span>
        <p className="text-sm font-medium text-[var(--text-secondary)]">{label}</p>
      </div>
      <SkeletonLoader rows={3} variant="cards" />
      <div className="mt-6">
        <SkeletonLoader rows={3} />
      </div>
    </main>
  );
}

export function UnauthorizedPage({ message = "You do not have permission to access this portal." }) {
  const { user } = useInterview();
  const home = user?.email ? getHomeRouteForUser(user) : "/";
  return (
    <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6">
      <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-7 space-y-4 shadow-[var(--shadow-card)] text-center" role="alert">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--red-soft)] text-[var(--red-text)]">
          <ShieldAlert size={22} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-[var(--text-heading)]">Access Denied</h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{message}</p>
        <div className="pt-2 flex justify-center gap-3">
          <Link className="btn-primary w-auto" to={home}>
            Return to authorized workspace
          </Link>
        </div>
      </section>
    </main>
  );
}

function useVerifiedSession() {
  const { backendUrl, setUser, logout } = useInterview();
  const location = useLocation();
  const [state, setState] = useState({
    verifiedPath: null,
    identity: null,
    error: "",
  });
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    axios.get(`${backendUrl}/api/auth/me`, { withCredentials: true })
      .then((response) => {
        if (!active) return;
        const verifiedUser = response.data || null;
        setUser(verifiedUser);
        setState({
          verifiedPath: location.pathname,
          identity: verifiedUser,
          error: "",
        });
      })
      .catch((err) => {
        if (!active) return;
        const status = err.response?.status;
        if (status === 401 || status === 403) {
          logout({ skipServer: true });
          setState({
            verifiedPath: location.pathname,
            identity: null,
            error: status === 403 ? (err.response?.data?.detail || "Account access is blocked.") : "",
          });
          return;
        }
        setState({
          verifiedPath: location.pathname,
          identity: null,
          error: "Unable to verify your session with the server. Check your connection and retry.",
        });
      });

    return () => { active = false; };
  }, [backendUrl, location.pathname, logout, retryCount, setUser]);

  return {
    pending: state.verifiedPath !== location.pathname,
    identity: state.identity,
    error: state.error,
    retry: () => setRetryCount((n) => n + 1),
  };
}

export function ProtectedRoute({ role, requireApproved = false, children }) {
  const { pending, identity, error, retry } = useVerifiedSession();
  const loginPath = role === "admin"
    ? "/admin/login"
    : role === "company"
      ? "/company/login"
      : "/candidate/login";

  if (pending) {
    return <AuthLoadingScreen />;
  }
  if (error && !identity) {
    return (
      <main className="min-h-screen grid place-items-center bg-[var(--bg)] p-6">
        <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-[var(--shadow-card)]" role="alert">
          <h1 className="text-xl font-bold text-[var(--text-heading)]">Session check notice</h1>
          <p className="text-sm text-[var(--text-secondary)]">{error}</p>
          <div className="flex items-center gap-3">
            <button type="button" className="btn-primary w-auto" onClick={retry}>Retry</button>
            <Link className="btn-ghost" to={loginPath}>Back to sign in</Link>
          </div>
        </section>
      </main>
    );
  }

  const decision = resolveRouteAccess({ user: identity, requiredRole: role, requireApproved });
  if (!decision.allowed) {
    return <Navigate to={decision.redirectTo} replace />;
  }

  return children;
}

export function CandidateRoute({ children }) {
  return <ProtectedRoute role="candidate">{children}</ProtectedRoute>;
}

export function CompanyRoute({ children }) {
  return <ProtectedRoute role="company" requireApproved={false}>{children}</ProtectedRoute>;
}

export function ApprovedCompanyRoute({ children }) {
  return <ProtectedRoute role="company" requireApproved>{children}</ProtectedRoute>;
}

export function AdminRoute({ children }) {
  return <ProtectedRoute role="admin">{children}</ProtectedRoute>;
}

export function PublicOnlyRoute({ children }) {
  const { pending, identity } = useVerifiedSession();
  if (pending) return <AuthLoadingScreen label="Checking active session…" />;
  if (identity) return <Navigate to={getHomeRouteForUser(identity)} replace />;
  return children;
}
