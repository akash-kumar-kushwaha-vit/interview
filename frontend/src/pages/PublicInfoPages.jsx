import { Link } from "react-router-dom";
import { useState } from "react";
import { ArrowRight, CheckCircle2, Code2, Lock, Mail, Mic, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import ThemeToggle from "../components/ThemeToggle";
import { AnimatedButton, AnimatedCard, AnimatedPage } from "../components/ui/AnimatedPrimitives";
import { useInterview } from "../store/interviewStore";
import { getHomeRouteForUser } from "../utils/portalRouting";

function PublicHeader() {
  const { user } = useInterview();
  const home = user?.email ? getHomeRouteForUser(user) : "/";
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-header)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 text-[var(--text-heading)] no-underline">
          <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[var(--accent-soft)] border border-[rgba(99,102,241,0.3)] text-xs font-bold text-[var(--accent-text)]">
            IV
          </span>
          <span className="text-[15px] font-bold tracking-tight">IntelliView Pro</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-secondary)]" aria-label="Public navigation">
          <Link to="/features" className="hover:text-[var(--text-heading)] no-underline text-inherit">Features</Link>
          <Link to="/about" className="hover:text-[var(--text-heading)] no-underline text-inherit">About</Link>
          <Link to="/contact" className="hover:text-[var(--text-heading)] no-underline text-inherit">Contact</Link>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          {user?.email ? (
            <Link className="btn-primary btn-sm" to={home}>
              Open Portal <ArrowRight size={14} />
            </Link>
          ) : (
            <>
              <Link className="btn-ghost btn-sm" to="/candidate/login">Candidate Login</Link>
              <Link className="btn-primary btn-sm" to="/company/login">Company Login</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function FeaturesPage() {
  const cards = [
    {
      icon: Mic,
      title: "AI Technical & Behavioral Interviews",
      text: "Conduct structured voice and text interviews with resume context and adaptive follow-up questions.",
    },
    {
      icon: Code2,
      title: "Isolated Coding Execution",
      text: "Evaluate Python, C++, and Java solutions in container sandboxes with private hidden test cases.",
    },
    {
      icon: ShieldCheck,
      title: "Closed-Book Proctoring",
      text: "Tab inactivity tracking, camera presence verification, and clipboard restrictions recorded to server audit logs.",
    },
    {
      icon: Lock,
      title: "Strict Role & Company Isolation",
      text: "Dedicated Candidate, Company, and Admin portals backed by database-enforced RBAC and approval verification.",
    },
  ];

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-14 space-y-10">
        <div className="max-w-2xl space-y-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            <Sparkles size={13} /> Platform Features
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-heading)]">
            Enterprise interview &amp; coding infrastructure
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">
            Purpose-built separately for candidates practicing or completing assessments and verified companies evaluating talent.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <AnimatedCard key={card.title} className="p-6 space-y-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <Icon size={18} />
                </div>
                <h2 className="text-lg font-semibold text-[var(--text-heading)]">{card.title}</h2>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{card.text}</p>
              </AnimatedCard>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link className="btn-primary w-auto" to="/candidate/register">Candidate Registration</Link>
          <Link className="btn-ghost" to="/company/register">Company Registration</Link>
        </div>
      </main>
    </AnimatedPage>
  );
}

export function AboutPage() {
  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <PublicHeader />
      <main className="mx-auto max-w-4xl px-4 sm:px-6 py-14 space-y-8">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">About IntelliView Pro</p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-heading)]">
            Built for fair, verifiable technical hiring
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            IntelliView Pro separates candidate preparation and assessments from organization hiring workflows through verified company onboarding, deterministic container grading, and structured AI interviews.
          </p>
        </div>

        <AnimatedCard className="p-6 space-y-3">
          <h2 className="text-base font-semibold text-[var(--text-heading)]">Core Security Principles</h2>
          <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
            <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[var(--green)]" /> Strict separation between Candidate, Company, and Admin portals</li>
            <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[var(--green)]" /> Administrator review and approval required before companies access hiring controls</li>
            <li className="flex items-center gap-2"><CheckCircle2 size={15} className="text-[var(--green)]" /> Autosaved interview recovery with completed-only final report history</li>
          </ul>
        </AnimatedCard>
      </main>
    </AnimatedPage>
  );
}

export function ContactPage() {
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", message: "" });

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) return;
    setSent(true);
    toast.success("Message recorded.");
  };

  return (
    <AnimatedPage className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <PublicHeader />
      <main className="mx-auto max-w-xl px-4 sm:px-6 py-14 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">Contact</p>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-heading)]">Get in touch</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Questions about company verification, candidate support, or enterprise deployments?
          </p>
        </div>

        <AnimatedCard className="p-6">
          {sent ? (
            <div className="space-y-3 text-center py-4">
              <Mail size={28} className="mx-auto text-[var(--accent-text)]" />
              <h2 className="text-lg font-semibold text-[var(--text-heading)]">Thank you for reaching out</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Registered companies needing verification help can also submit requests directly from their Verification Status portal.
              </p>
              <Link className="btn-primary w-auto" to="/">Return home</Link>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={submit}>
              <div className="form-group">
                <label className="form-label" htmlFor="contact-name">Full name</label>
                <input id="contact-name" className="text-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="contact-email">Work email</label>
                <input id="contact-email" type="email" className="text-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="contact-message">Message</label>
                <textarea id="contact-message" rows={4} className="text-input" required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
              </div>
              <AnimatedButton type="submit" className="w-full">Send inquiry</AnimatedButton>
            </form>
          )}
        </AnimatedCard>
      </main>
    </AnimatedPage>
  );
}
