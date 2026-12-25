import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion as Motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Code2,
  FileText,
  HelpCircle,
  History,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Menu,
  Mic,
  PlusCircle,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  X,
  LogOut,
} from "lucide-react";
import { useInterview } from "../../store/interviewStore";
import { normalizePortalRole } from "../../utils/portalRouting";
import ThemeToggle from "../ThemeToggle";
import { MOTION_EASE, MOTION_SPRING } from "../../utils/motion";

const CANDIDATE_SECTIONS = [
  {
    title: "Candidate Portal",
    items: [
      { to: "/candidate/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { to: "/candidate/interviews", label: "AI Mock Interview", icon: Mic },
      { to: "/candidate/assessments", label: "Assigned Assessments", icon: ClipboardCheck },
      { to: "/candidate/coding", label: "Coding Practice", icon: Code2 },
      { to: "/candidate/resume", label: "My Resume", icon: FileText },
      { to: "/candidate/reports", label: "Final Reports", icon: History },
    ],
  },
  {
    title: "Account",
    items: [
      { to: "/candidate/profile", label: "Profile", icon: User },
      { to: "/candidate/settings", label: "Settings", icon: Settings },
    ],
  },
];

const COMPANY_SECTIONS = [
  {
    title: "Hiring Workspace",
    items: [
      { to: "/company/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { to: "/company/create-assessment", label: "Create Assessment", icon: PlusCircle },
      { to: "/company/assessments", label: "Assessments", icon: Briefcase },
      { to: "/company/questions", label: "Question Bank", icon: ListChecks },
      { to: "/company/candidates", label: "Candidates", icon: Users },
      { to: "/company/interviews", label: "Interviews", icon: Mic },
      { to: "/company/reports", label: "Reports", icon: ClipboardCheck },
      { to: "/company/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    title: "Organization",
    items: [
      { to: "/company/profile", label: "Company Profile", icon: Building2 },
      { to: "/company/settings", label: "Settings", icon: Settings },
    ],
  },
];

const ADMIN_SECTIONS = [
  {
    title: "Overview",
    items: [
      { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    title: "User Management",
    items: [
      { to: "/admin/candidates", label: "Candidates", icon: Users },
      { to: "/admin/companies", label: "Companies", icon: Building2 },
      { to: "/admin/approvals", label: "Pending Approvals", icon: CheckCircle2 },
      { to: "/admin/suspended", label: "Suspended Accounts", icon: ShieldAlert },
    ],
  },
  {
    title: "Assessment Management",
    items: [
      { to: "/admin/assessments", label: "All Assessments", icon: Briefcase },
      { to: "/admin/interviews", label: "Interview Sessions", icon: Mic },
      { to: "/admin/questions", label: "Question Management", icon: ListChecks },
      { to: "/admin/submissions", label: "Coding Submissions", icon: Code2 },
      { to: "/admin/reports", label: "Final Reports", icon: FileText },
    ],
  },
  {
    title: "Monitoring",
    items: [
      { to: "/admin/proctoring", label: "Proctoring Reports", icon: ShieldCheck },
      { to: "/admin/violations", label: "Violations", icon: AlertTriangle },
      { to: "/admin/activity", label: "System Activity", icon: Activity },
      { to: "/admin/audit-logs", label: "Audit Logs", icon: ScrollText },
    ],
  },
  {
    title: "Platform Management",
    items: [
      { to: "/admin/notifications", label: "Notifications", icon: Bell },
      { to: "/admin/support", label: "Support Requests", icon: HelpCircle },
      { to: "/admin/settings", label: "Platform Settings", icon: Settings },
    ],
  },
  {
    title: "Account",
    items: [
      { to: "/admin/profile", label: "Admin Profile", icon: User },
      { to: "/admin/security", label: "Security Settings", icon: KeyRound },
    ],
  },
];

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div>
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)] mb-1">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl sm:text-[30px] font-bold tracking-tight text-[var(--text-heading)] leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export default function DashboardLayout({
  workspace = "candidate",
  breadcrumbs = [],
  navActions = null,
  children,
}) {
  const { user, logout } = useInterview();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef(null);

  const portal = normalizePortalRole(workspace) || "candidate";
  const sections = portal === "admin"
    ? ADMIN_SECTIONS
    : portal === "company"
      ? COMPANY_SECTIONS
      : CANDIDATE_SECTIONS;

  const homePath = portal === "admin"
    ? "/admin/dashboard"
    : portal === "company"
      ? "/company/dashboard"
      : "/candidate/dashboard";

  const portalLabel = portal === "admin"
    ? "Administration"
    : portal === "company"
      ? "Company Portal"
      : "Candidate Portal";

  const loginPath = portal === "admin"
    ? "/admin/login"
    : portal === "company"
      ? "/company/login"
      : "/candidate/login";

  useEffect(() => {
    const onDocClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const toggleCollapse = () => {
    setCollapsed((prev) => !prev);
  };

  const handleSignOut = async () => {
    await logout();
    navigate(loginPath, { replace: true });
  };

  const isActive = (item) => {
    if (item.exact) return location.pathname === item.to;
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  const renderNavContent = (isMobile = false) => (
    <div className="flex h-full flex-col justify-between p-3 overflow-y-auto">
      <div>
        <div className={`flex items-center ${collapsed && !isMobile ? "justify-center" : "justify-between"} px-2 py-2.5 mb-3`}>
          <Link to={homePath} className="flex items-center gap-2.5 text-[var(--text-heading)] no-underline min-w-0">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
              IV
            </span>
            {(!collapsed || isMobile) && (
              <div className="min-w-0">
                <span className="block truncate text-[14.5px] font-bold tracking-tight leading-none">
                  IntelliView Pro
                </span>
                <span className="mt-1 inline-block text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                  {portalLabel}
                </span>
              </div>
            )}
          </Link>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="btn-ghost btn-sm p-1.5"
              aria-label="Close navigation menu"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="space-y-4" aria-label={`${portalLabel} navigation`}>
          {sections.map((section) => (
            <div key={section.title} className="space-y-1">
              {(!collapsed || isMobile) && (
                <p className="px-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  {section.title}
                </p>
              )}
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => {
                      setMobileOpen(false);
                      setProfileMenuOpen(false);
                    }}
                    title={collapsed && !isMobile ? item.label : undefined}
                    className={`relative flex items-center gap-3 rounded-[9px] px-3 py-2 text-[13.5px] font-medium no-underline transition-colors ${
                      active
                        ? "text-[var(--text-heading)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)]"
                    } ${collapsed && !isMobile ? "justify-center px-2" : ""}`}
                  >
                    {active && (
                      <Motion.span
                        layoutId={`sidebar-active-${portal}-${isMobile ? "mobile" : "desktop"}`}
                        transition={MOTION_SPRING}
                        className="absolute inset-0 rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.28)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon size={16} className="relative z-10 shrink-0" aria-hidden="true" />
                    {(!collapsed || isMobile) && (
                      <span className="relative z-10 truncate">{item.label}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {(!collapsed || isMobile) && (
          <div className="mt-5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-heading)]">
              <Sparkles size={14} className="text-[var(--accent-text)]" aria-hidden="true" />
              <span>{portalLabel}</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
              {portal === "admin"
                ? "Platform governance, approvals, and audit controls."
                : portal === "company"
                  ? user?.company_name || "Approved hiring organization workspace"
                  : "Mock interviews, assigned tests & verified reports."}
            </p>
          </div>
        )}
      </div>

      <div className="pt-3 mt-4 border-t border-[var(--border)] space-y-1.5">
        {!isMobile && (
          <button
            type="button"
            onClick={toggleCollapse}
            className={`flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] ${
              collapsed ? "justify-center px-2" : ""
            }`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          title={collapsed && !isMobile ? "Logout" : undefined}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-xs font-medium text-[var(--red-text)] hover:bg-[var(--red-soft)] ${
            collapsed && !isMobile ? "justify-center px-2" : ""
          }`}
        >
          <LogOut size={15} aria-hidden="true" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <Motion.aside
        animate={{ width: collapsed ? 72 : 256 }}
        transition={{ duration: 0.25, ease: MOTION_EASE }}
        className="hidden md:block shrink-0 border-r border-[var(--border)] bg-[var(--surface)] sticky top-0 h-screen"
      >
        {renderNavContent(false)}
      </Motion.aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <Motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex md:hidden"
          >
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <Motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.25, ease: MOTION_EASE }}
              className="relative z-10 w-64 max-w-[82vw] bg-[var(--surface)] border-r border-[var(--border)] h-full"
            >
              {renderNavContent(true)}
            </Motion.aside>
          </Motion.div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 h-14 px-4 sm:px-6 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="btn-ghost btn-sm md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>

            <span
              className="hidden sm:inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)] select-none"
              aria-label={`Portal: ${portalLabel}`}
            >
              {portalLabel}
            </span>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-[var(--text-secondary)] truncate">
              <Link to={homePath} className="font-medium hover:text-[var(--text-heading)] no-underline text-inherit">
                {portal === "admin" ? "Admin" : portal === "company" ? "Company" : "Candidate"}
              </Link>
              {breadcrumbs.map((crumb, idx) => (
                <span key={idx} className="flex items-center gap-1.5 truncate">
                  <span aria-hidden="true" className="text-[var(--text-muted)]">/</span>
                  {crumb.to ? (
                    <Link to={crumb.to} className="hover:text-[var(--text-heading)] no-underline text-inherit truncate">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="font-medium text-[var(--text-heading)] truncate">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {navActions}
            <ThemeToggle compact />
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-heading)] hover:bg-[var(--surface-hover)]"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
              >
                <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--accent-soft)] text-[11px] font-bold text-[var(--accent-text)]">
                  {(user?.name || user?.email || "U").charAt(0).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[140px] truncate">{user?.name || user?.email}</span>
                <ChevronDown size={14} className="text-[var(--text-muted)]" />
              </button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <Motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.97 }}
                    transition={{ duration: 0.14 }}
                    role="menu"
                    className="absolute right-0 mt-1.5 w-60 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-lift)]"
                  >
                    <div className="px-2.5 py-2 border-b border-[var(--border)] mb-1">
                      <p className="text-xs font-semibold text-[var(--text-heading)] truncate">{user?.name || "Account"}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</p>
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                        Role: {portal}
                      </p>
                    </div>
                    {portal === "candidate" && (
                      <>
                        <Link role="menuitem" to="/candidate/profile" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <User size={14} /> Profile
                        </Link>
                        <Link role="menuitem" to="/candidate/settings" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <Settings size={14} /> Settings
                        </Link>
                      </>
                    )}
                    {portal === "company" && (
                      <>
                        <Link role="menuitem" to="/company/profile" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <Building2 size={14} /> Company profile
                        </Link>
                        <Link role="menuitem" to="/company/settings" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <Settings size={14} /> Settings
                        </Link>
                      </>
                    )}
                    {portal === "admin" && (
                      <>
                        <Link role="menuitem" to="/admin/profile" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <User size={14} /> Admin profile
                        </Link>
                        <Link role="menuitem" to="/admin/security" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <KeyRound size={14} /> Security settings
                        </Link>
                      </>
                    )}
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        handleSignOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--red-text)] hover:bg-[var(--red-soft)] mt-1"
                    >
                      <LogOut size={14} /> Logout
                    </button>
                  </Motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
