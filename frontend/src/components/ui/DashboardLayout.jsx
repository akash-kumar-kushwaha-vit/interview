import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion as Motion } from "motion/react";
import {
  Briefcase,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Code2,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PlusCircle,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useInterview } from "../../store/interviewStore";
import ThemeToggle from "../ThemeToggle";
import { MOTION_EASE, MOTION_SPRING } from "../../utils/motion";

const CANDIDATE_NAV = [
  { to: "/candidate", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/practice", label: "AI Interview", icon: Mic },
  { to: "/candidate/reports", label: "Reports & History", icon: History },
  { to: "/company/setup", label: "Company Setup", icon: Briefcase },
];

const COMPANY_NAV = [
  { to: "/company", label: "Overview", icon: LayoutDashboard, exact: true },
  { to: "/company/submissions", label: "Submissions & Reports", icon: ClipboardCheck },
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
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--text-heading)]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
      )}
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

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("intelliview_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef(null);

  const navItems = workspace === "company" ? COMPANY_NAV : CANDIDATE_NAV;
  const homePath = workspace === "company" ? "/company" : "/candidate";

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
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("intelliview_sidebar_collapsed", String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const handleSignOut = () => {
    logout();
    navigate("/", { replace: true });
  };

  const isActive = (item) => (
    item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to)
  );

  const renderNavContent = (isMobile = false) => (
    <div className="flex h-full flex-col justify-between p-3">
      <div>
        <div className={`flex items-center ${collapsed && !isMobile ? "justify-center" : "justify-between"} px-2 py-2 mb-4`}>
          <Link to={homePath} className="flex items-center gap-2.5 text-[var(--text-heading)] no-underline">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
              IV
            </span>
            {(!collapsed || isMobile) && (
              <span className="text-[15px] font-bold tracking-tight whitespace-nowrap">IntelliView Pro</span>
            )}
          </Link>
          {isMobile && (
            <button
              type="button"
              className="btn-ghost btn-sm"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="space-y-1" aria-label="Workspace navigation">
          {navItems.map((item) => {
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
                className={`relative flex items-center gap-3 rounded-[9px] px-3 py-2.5 text-sm font-medium no-underline transition-colors ${
                  active
                    ? "text-[var(--text-heading)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)]"
                } ${collapsed && !isMobile ? "justify-center px-2" : ""}`}
              >
                {active && (
                  <Motion.span
                    layoutId={`sidebar-active-${workspace}-${isMobile ? "mobile" : "desktop"}`}
                    transition={MOTION_SPRING}
                    className="absolute inset-0 rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.28)]"
                    aria-hidden="true"
                  />
                )}
                <Icon size={17} className="relative z-10 shrink-0" aria-hidden="true" />
                {(!collapsed || isMobile) && (
                  <span className="relative z-10 truncate">{item.label}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {(!collapsed || isMobile) && (
          <div className="mt-6 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-heading)]">
              <Sparkles size={14} className="text-[var(--accent-text)]" aria-hidden="true" />
              <span>{workspace === "company" ? "Company Workspace" : "Candidate Workspace"}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
              {workspace === "company"
                ? user?.company_name || "Recruiter controls & submissions"
                : "Practice AI rounds, assessments & verified reports."}
            </p>
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[var(--border)] space-y-1.5">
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
          title={collapsed && !isMobile ? "Sign out" : undefined}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-xs font-medium text-[var(--red-text)] hover:bg-[var(--red-soft)] ${
            collapsed && !isMobile ? "justify-center px-2" : ""
          }`}
        >
          <LogOut size={15} aria-hidden="true" />
          {(!collapsed || isMobile) && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <Motion.aside
        animate={{ width: collapsed ? 72 : 248 }}
        transition={{ duration: 0.22, ease: MOTION_EASE }}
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
              transition={{ duration: 0.22, ease: MOTION_EASE }}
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

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-[var(--text-secondary)] truncate">
              <Link to={homePath} className="font-medium hover:text-[var(--text-heading)] no-underline text-inherit">
                {workspace === "company" ? "Company" : "Candidate"}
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
                    className="absolute right-0 mt-1.5 w-56 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-lift)]"
                  >
                    <div className="px-2.5 py-2 border-b border-[var(--border)] mb-1">
                      <p className="text-xs font-semibold text-[var(--text-heading)] truncate">{user?.name || "Account"}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{user?.email}</p>
                    </div>
                    {workspace === "candidate" ? (
                      <>
                        <Link role="menuitem" to="/practice" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <Code2 size={14} /> Practice interview
                        </Link>
                        <Link role="menuitem" to="/candidate/reports" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <FileText size={14} /> Report history
                        </Link>
                      </>
                    ) : (
                      <>
                        <Link role="menuitem" to="/company" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <PlusCircle size={14} /> Manage assessments
                        </Link>
                        <Link role="menuitem" to="/company/submissions" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)] no-underline">
                          <Users size={14} /> Candidate submissions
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
                      <LogOut size={14} /> Sign out
                    </button>
                  </Motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
