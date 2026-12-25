export function normalizePortalRole(role) {
  if (role === "recruiter" || role === "company") return "company";
  if (role === "admin") return "admin";
  if (role === "candidate") return "candidate";
  return null;
}

export function getHomeRouteForUser(user) {
  const role = normalizePortalRole(user?.role);
  if (role === "admin") return "/admin/dashboard";
  if (role === "company") {
    return user?.verification_status === "APPROVED" ? "/company/dashboard" : "/company/verification";
  }
  if (role === "candidate") return "/candidate/dashboard";
  return "/";
}

export function resolveRouteAccess({ user, requiredRole = null, requireApproved = false }) {
  const loginPath = requiredRole === "admin"
    ? "/admin/login"
    : requiredRole === "company"
      ? "/company/login"
      : "/candidate/login";

  if (!user || !user.email) {
    return { allowed: false, redirectTo: loginPath };
  }

  const normalizedRole = normalizePortalRole(user.role);
  if (!normalizedRole) {
    return { allowed: false, redirectTo: loginPath };
  }

  if (requiredRole && normalizedRole !== requiredRole) {
    return { allowed: false, redirectTo: getHomeRouteForUser(user) };
  }

  if (normalizedRole === "company" && requireApproved && user.verification_status !== "APPROVED") {
    return { allowed: false, redirectTo: "/company/verification" };
  }

  return { allowed: true, redirectTo: null };
}
