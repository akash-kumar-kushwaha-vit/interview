import { useState } from "react";
import { Link } from "react-router-dom";
import { motion as Motion } from "motion/react";
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Code2,
  FileSearch,
  Layers,
  Mic,
  ShieldCheck,
  Terminal,
  UserCheck,
} from "lucide-react";
import { useInterview } from "../store/interviewStore";
import { getHomeRouteForUser } from "../utils/portalRouting";
import ThemeToggle from "../components/ThemeToggle";
import { AnimatedPage, AnimatedCard, StaggerContainer, StatusBadge } from "../components/ui/AnimatedPrimitives";
import { AnimatedProgressBar, AnimatedScoreRing } from "../components/ui/AnalyticsCharts";
import { MOTION_EASE, MOTION_SPRING } from "../utils/motion";

const FEATURES = [
  {
    icon: Mic,
    title: "AI-Powered Interviews",
    description: "Adaptive HR behavioral and technical interviews with real-time streaming prompts and contextual follow-ups.",
  },
  {
    icon: FileSearch,
    title: "Resume-Based Questioning",
    description: "Extracts PDF, DOCX, and TXT resumes into indexed context so interview questions reflect your real experience.",
  },
  {
    icon: Code2,
    title: "Sandboxed Coding Assessments",
    description: "Write and run Python, C++, and Java solutions in isolated execution containers against sample and hidden cases.",
  },
  {
    icon: ShieldCheck,
    title: "Real-Time Proctoring Signals",
    description: "Closed-book tab-inactivity monitoring, clipboard protections, and optional camera presence signals with clear notices.",
  },
  {
    icon: BarChart3,
    title: "Structured Performance Reports",
    description: "Score breakdowns, strengths, improvement plans, and verified report history separated from active session drafts.",
  },
  {
    icon: Layers,
    title: "Verified Company Hiring",
    description: "Dedicated company portals with administrator verification, multi-round assessment builders, and submission reviews.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Choose your dedicated portal",
    detail: "Candidates register on the Candidate portal; organizations register and undergo administrator verification.",
  },
  {
    step: "02",
    title: "Run interview & coding rounds",
    detail: "Real-time AI follow-ups, syntax-highlighted coding editor, autosaved drafts, and calm proctoring notices.",
  },
  {
    step: "03",
    title: "Review verified final reports",
    detail: "Completed evaluations appear in Candidate Report History and approved Company submission dashboards.",
  },
];

const FAQS = [
  {
    q: "Can a candidate account switch into a company workspace?",
    a: "No. Candidate, Company, and Admin accounts are strictly isolated at authentication, routing, and API layers.",
  },
  {
    q: "What happens if my browser refreshes during an interview?",
    a: "Authenticated candidate sessions autosave your latest answers, code drafts, question index, and phase to the backend so you can resume seamlessly.",
  },
  {
    q: "Are unfinished sessions shown in Report History?",
    a: "No. Report History displays only completed final evaluation reports. Active sessions remain separate under Resume Interview.",
  },
  {
    q: "How are new companies verified before hiring?",
    a: "Every newly registered company begins with a Pending verification status and is reviewed by platform administrators before dashboard access is granted.",
  },
];

export default function EntryPage() {
  const { user } = useInterview();
  const [previewTab, setPreviewTab] = useState("coding");
  const [openFaq, setOpenFaq] = useState(0);

  const dashboardHref = user?.email ? getHomeRouteForUser(user) : "/";

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)] relative overflow-x-hidden">
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[480px] opacity-60 dark:opacity-35"
        style={{
          background: "radial-gradient(ellipse 70% 50% at 50% -10%, rgba(79,70,229,0.22), transparent)",
        }}
        aria-hidden="true"
      />

      {/* Sticky Public Navbar — strictly Candidate & Company portals only (never Admin link) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-[var(--text-heading)] no-underline">
            <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
              IV
            </span>
            <span className="text-[15px] font-bold tracking-tight">IntelliView Pro</span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-secondary)]" aria-label="Landing navigation">
            <Link to="/features" className="hover:text-[var(--text-heading)] no-underline text-inherit transition-colors">Features</Link>
            <a href="#how-it-works" className="hover:text-[var(--text-heading)] no-underline text-inherit transition-colors">How It Works</a>
            <Link to="/about" className="hover:text-[var(--text-heading)] no-underline text-inherit transition-colors">About</Link>
            <Link to="/contact" className="hover:text-[var(--text-heading)] no-underline text-inherit transition-colors">Contact</Link>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            {user?.email ? (
              <Link className="btn-primary btn-sm" to={dashboardHref}>
                Open Portal <ArrowRight size={14} />
              </Link>
            ) : (
              <>
                <Link className="btn-ghost btn-sm hidden sm:inline-flex" to="/candidate/login">
                  Candidate Login
                </Link>
                <Link className="btn-ghost btn-sm hidden sm:inline-flex" to="/company/login">
                  Company Login
                </Link>
                <Link className="btn-primary btn-sm" to="/candidate/register">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24">
        <Motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: MOTION_EASE }}
          className="mx-auto max-w-3xl text-center"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1 text-xs font-medium text-[var(--text-secondary)] shadow-sm">
            <Terminal size={13} className="text-[var(--accent-text)]" aria-hidden="true" />
            AI Interviews &amp; Sandboxed Coding Assessments
          </span>

          <h1 className="mt-5 text-3xl sm:text-5xl font-bold tracking-tight text-[var(--text-heading)] leading-[1.12]">
            Smarter Interviews. Better Hiring.
          </h1>

          <p className="mt-4 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
            Practice technical interviews, assess coding skills, and make informed hiring decisions with strict role-isolated portals.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link className="btn-primary px-6 py-2.5 text-sm w-auto" to="/candidate/register">
              Candidate Registration <ArrowRight size={15} />
            </Link>
            <Link className="btn-ghost px-6 py-2.5 text-sm" to="/company/register">
              Company Registration
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-5 text-xs text-[var(--text-muted)]">
            <Link className="hover:text-[var(--text-heading)] underline" to="/candidate/login">Already a candidate? Candidate Login</Link>
            <Link className="hover:text-[var(--text-heading)] underline" to="/company/login">Hiring organization? Company Login</Link>
          </div>
        </Motion.div>

        {/* Interactive Product Preview */}
        <Motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1, ease: MOTION_EASE }}
          className="mt-12 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-lift)] overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-strong)]" />
              <span className="ml-2 text-xs font-medium text-[var(--text-muted)]">Workspace Preview</span>
            </div>

            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5" role="tablist" aria-label="Product preview modes">
              {[
                { id: "coding", label: "Coding Workspace" },
                { id: "interview", label: "AI Interview" },
                { id: "report", label: "Evaluation Report" },
              ].map((tab) => {
                const active = previewTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPreviewTab(tab.id)}
                    className={`relative rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      active ? "text-[var(--text-heading)]" : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                    }`}
                  >
                    {active && (
                      <Motion.span
                        layoutId="landing-preview-tab"
                        transition={MOTION_SPRING}
                        className="absolute inset-0 rounded-md bg-[var(--surface)] border border-[var(--border)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {previewTab === "coding" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-5 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">Problem 1 · Python 3</span>
                    <StatusBadge status="approved" label="Verified Cases" />
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-heading)]">Two Sum Index Pair</h3>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    Given an integer array and target value, output indices of the two entries whose sum equals target.
                  </p>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--code-bg)] p-3 font-mono text-xs text-[var(--code-text)]">
                    <div>Input: nums = [2, 7, 11, 15], target = 9</div>
                    <div className="mt-1 text-emerald-400">Output: 0 1</div>
                  </div>
                </div>
                <div className="lg:col-span-7 rounded-[var(--radius)] border border-[var(--border)] bg-[#0f172a] text-slate-100 p-4 font-mono text-xs space-y-2.5">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2 text-[11px] text-slate-400">
                    <span>solution.py</span>
                    <span>Sandboxed Runner · Sample + Hidden Cases</span>
                  </div>
                  <pre className="overflow-x-auto leading-relaxed text-indigo-200">{`def two_sum(nums, target):
    seen = {}
    for idx, val in enumerate(nums):
        if target - val in seen:
            return [seen[target - val], idx]
        seen[val] = idx`}</pre>
                  <div className="flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px]">
                    <span className="text-emerald-400 inline-flex items-center gap-1.5">
                      <CheckCircle2 size={13} /> Sample Case 1 Passed
                    </span>
                    <span className="text-zinc-400">Isolated container execution</span>
                  </div>
                </div>
              </div>
            )}

            {previewTab === "interview" && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-8 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--text-heading)]">Technical Interview Room</span>
                    <StatusBadge status="in_progress" label="Session Autosaved" />
                  </div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text)]">
                    <span className="font-semibold text-[var(--accent-text)]">AI Interviewer:</span> Walk me through how you designed caching and invalidation in your most recent backend service.
                  </div>
                  <div className="rounded-lg border border-[rgba(99,102,241,0.25)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--text-heading)]">
                    <span className="font-semibold">Candidate draft:</span> We paired short TTL cache keys with explicit write-through invalidation on record updates…
                  </div>
                </div>
                <div className="md:col-span-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-2.5 text-xs">
                  <div className="font-semibold text-[var(--text-heading)]">Session Guardrails</div>
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span>Draft recovery</span>
                    <StatusBadge status="completed" label="Active" />
                  </div>
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span>Closed-book tab guard</span>
                    <StatusBadge status="assigned" label="10s rule" />
                  </div>
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span>Report history</span>
                    <StatusBadge status="neutral" label="Final only" />
                  </div>
                </div>
              </div>
            )}

            {previewTab === "report" && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-4 flex justify-center">
                  <AnimatedScoreRing score={86} label="Evaluation preview" />
                </div>
                <div className="md:col-span-8 space-y-3">
                  <AnimatedProgressBar label="Technical Knowledge" score={88} />
                  <AnimatedProgressBar label="Problem Solving" score={84} />
                  <AnimatedProgressBar label="Communication & STAR Structure" score={85} />
                  <p className="text-xs text-[var(--text-muted)] pt-1">
                    Illustration only — live reports are generated from your completed session transcript and test results.
                  </p>
                </div>
              </div>
            )}
          </div>
        </Motion.div>
      </section>

      {/* Bento Feature Grid */}
      <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6 py-14 border-t border-[var(--border)]">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">Platform capabilities</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-heading)]">
            Built for realistic practice and rigorous technical hiring
          </h2>
        </div>

        <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((feature) => {
            const FeatureIcon = feature.icon;
            return (
              <AnimatedCard key={feature.title} staggered interactive className="p-6">
                <div className="grid h-10 w-10 place-items-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent-text)] mb-4">
                  <FeatureIcon size={19} aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold text-[var(--text-heading)]">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{feature.description}</p>
              </AnimatedCard>
            );
          })}
        </StaggerContainer>
      </section>

      {/* Workspaces Split */}
      <section id="workspaces" className="mx-auto max-w-6xl px-4 sm:px-6 py-14 border-t border-[var(--border)]">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <AnimatedCard interactive className="p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                <UserCheck size={15} /> For Candidates
              </div>
              <h2 className="mt-3 text-xl font-bold text-[var(--text-heading)]">Practice, resume safely, and review reports</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                Upload your resume, run adaptive HR or technical rounds, take assigned company coding assessments, and track completed reports separately from unfinished sessions.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className="btn-primary w-auto" to="/candidate/login">
                Candidate Login <ArrowRight size={15} />
              </Link>
              <Link className="btn-ghost" to="/candidate/register">
                Candidate Register
              </Link>
            </div>
          </AnimatedCard>

          <AnimatedCard interactive className="p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                <Briefcase size={15} /> For Companies &amp; Organizations
              </div>
              <h2 className="mt-3 text-xl font-bold text-[var(--text-heading)]">Verified company hiring workspaces</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                Register your organization for admin verification, build multi-round HR, technical, and coding assessments, and evaluate candidate submissions in isolation.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className="btn-primary w-auto" to="/company/login">
                Company Login <ArrowRight size={15} />
              </Link>
              <Link className="btn-ghost" to="/company/register">
                Company Register
              </Link>
            </div>
          </AnimatedCard>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 sm:px-6 py-14 border-t border-[var(--border)]">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">How it works</p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-heading)]">
            End-to-end interview workflow
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {WORKFLOW_STEPS.map((item) => (
            <AnimatedCard key={item.step} className="p-6">
              <span className="font-mono text-xs font-semibold text-[var(--accent-text)]">{item.step}</span>
              <h3 className="mt-2 text-base font-semibold text-[var(--text-heading)]">{item.title}</h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">{item.detail}</p>
            </AnimatedCard>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 sm:px-6 py-14 border-t border-[var(--border)]">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-heading)] text-center mb-8">
          Frequently asked questions
        </h2>
        <div className="space-y-2.5">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div key={item.q} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? -1 : idx)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-semibold text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown size={16} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {open && (
                  <p className="px-5 pb-4 text-sm text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border-subtle)] pt-3">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[var(--text-heading)]">IntelliView Pro</span>
            <span>· Role-Isolated AI Interview &amp; Coding Assessment Platform</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/candidate/login" className="hover:text-[var(--text-heading)] no-underline text-inherit">Candidate Login</Link>
            <Link to="/company/login" className="hover:text-[var(--text-heading)] no-underline text-inherit">Company Login</Link>
            <Link to="/candidate/register" className="hover:text-[var(--text-heading)] no-underline text-inherit">Candidate Register</Link>
            <Link to="/company/register" className="hover:text-[var(--text-heading)] no-underline text-inherit">Company Register</Link>
          </div>
        </div>
      </footer>
    </AnimatedPage>
  );
}
