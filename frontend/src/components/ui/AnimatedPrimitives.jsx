import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2 } from "lucide-react";
import {
  MOTION_EASE,
  modalBackdropVariants,
  modalPanelVariants,
  pageVariants,
  staggerContainerVariants,
  staggerItemVariants,
} from "../../utils/motion";

export function AnimatedPage({ children, className = "" }) {
  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({ children, className = "" }) {
  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedCard({
  children,
  interactive = false,
  staggered = false,
  className = "",
  onClick,
  style,
}) {
  const Component = onClick ? motion.button : motion.div;
  return (
    <Component
      variants={staggered ? staggerItemVariants : undefined}
      whileHover={interactive ? { y: -3, transition: { duration: 0.2, ease: MOTION_EASE } } : undefined}
      onClick={onClick}
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        boxShadow: "var(--shadow-card)",
        ...style,
      }}
      className={`transition-[border-color,box-shadow] duration-200 ${interactive ? "hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-lift)]" : ""} ${className}`.trim()}
    >
      {children}
    </Component>
  );
}

export function AnimatedButton({
  children,
  variant = "primary",
  loading = false,
  success = false,
  disabled = false,
  className = "",
  type = "button",
  onClick,
  ...rest
}) {
  const baseClass = variant === "ghost"
    ? "btn-ghost"
    : variant === "accent"
      ? "btn-accent"
      : variant === "danger"
        ? "inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] px-4 py-2 text-sm font-semibold bg-[var(--red)] text-white hover:opacity-90 disabled:opacity-50"
        : "btn-primary";

  return (
    <motion.button
      type={type}
      whileHover={!disabled && !loading ? { scale: 1.02 } : undefined}
      whileTap={!disabled && !loading ? { scale: 0.97 } : undefined}
      transition={{ duration: 0.14 }}
      disabled={disabled || loading}
      onClick={onClick}
      className={`${baseClass} ${className}`.trim()}
      {...rest}
    >
      {loading && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
      {!loading && success && <Check size={15} aria-hidden="true" />}
      {children}
    </motion.button>
  );
}

export function AnimatedCounter({ value, suffix = "", duration = 700 }) {
  const numericTarget = Number(value);
  const [display, setDisplay] = useState(Number.isFinite(numericTarget) ? numericTarget : 0);
  const prevRef = useRef(0);

  useEffect(() => {
    if (!Number.isFinite(numericTarget)) return undefined;
    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const startVal = reduced ? numericTarget : prevRef.current;
    const startTime = performance.now();
    let frameId = null;

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = reduced ? 1 : Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startVal + (numericTarget - startVal) * eased);
      setDisplay(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        prevRef.current = numericTarget;
      }
    };
    frameId = requestAnimationFrame(tick);
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [numericTarget, duration]);

  if (!Number.isFinite(numericTarget)) return <span>—</span>;
  return <span>{display}{suffix}</span>;
}

export function StatusBadge({ status, label, tone }) {
  const resolvedTone = tone || (() => {
    const s = String(status || "").toLowerCase();
    if (["published", "submitted", "completed", "passed", "ready", "detected", "hire", "strong hire", "open", "always_open"].includes(s)) return "success";
    if (["draft", "assigned", "pending", "warning", "partial", "return", "upcoming"].includes(s)) return "warning";
    if (["failed", "error", "wrong_answer", "runtime_error", "syntax_error", "compilation_error", "timeout", "multiple", "expired", "cancelled", "terminated", "rejected", "suspended"].includes(s)) return "danger";
    if (["in_progress", "active", "reviewed"].includes(s)) return "accent";
    return "neutral";
  })();

  const toneClasses = {
    success: "bg-[var(--green-soft)] text-[var(--green-text)] border-[rgba(21,128,61,0.28)]",
    warning: "bg-[var(--yellow-soft)] text-[var(--yellow-text)] border-[rgba(180,83,9,0.3)]",
    danger: "bg-[var(--red-soft)] text-[var(--red-text)] border-[rgba(220,38,38,0.3)]",
    accent: "bg-[var(--accent-soft)] text-[var(--accent-text)] border-[rgba(99,102,241,0.35)]",
    neutral: "bg-[var(--surface-subtle)] text-[var(--text-secondary)] border-[var(--border)]",
  }[resolvedTone];

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${toneClasses}`}>
      {label || String(status || "").replaceAll("_", " ")}
    </span>
  );
}

export function StatCard({ label, value, suffix = "", sublabel, icon: Icon, tone = "accent" }) {
  const iconTone = {
    accent: "bg-[var(--accent-soft)] text-[var(--accent-text)]",
    success: "bg-[var(--green-soft)] text-[var(--green-text)]",
    warning: "bg-[var(--yellow-soft)] text-[var(--yellow-text)]",
    neutral: "bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
  }[tone];

  return (
    <AnimatedCard staggered className="p-5 flex items-start gap-3.5">
      {Icon && (
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ${iconTone}`}>
          <Icon size={18} aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-[var(--text-secondary)]">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-heading)]">
          {typeof value === "number" ? <AnimatedCounter value={value} suffix={suffix} /> : value}
        </p>
        {sublabel && <p className="mt-1 text-xs text-[var(--text-muted)] truncate">{sublabel}</p>}
      </div>
    </AnimatedCard>
  );
}

export function ChartCard({ title, subtitle, action, children, className = "" }) {
  return (
    <AnimatedCard staggered className={`p-5 ${className}`.trim()}>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-semibold text-[var(--text-heading)]">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </AnimatedCard>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div
      className="flex flex-col items-center justify-center text-center rounded-[var(--radius)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-12"
    >
      {Icon && (
        <div className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
          <Icon size={20} aria-hidden="true" />
        </div>
      )}
      <h3 className="text-base font-semibold text-[var(--text-heading)]">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SkeletonLoader({ rows = 3, variant = "list" }) {
  if (variant === "cards") {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" role="status" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
            <div className="skeleton-shimmer h-4 w-24" />
            <div className="skeleton-shimmer h-7 w-16" />
            <div className="skeleton-shimmer h-3 w-32" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5 flex items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <div className="skeleton-shimmer h-4 w-48" />
            <div className="skeleton-shimmer h-3 w-72 max-w-full" />
          </div>
          <div className="skeleton-shimmer h-8 w-24" />
        </div>
      ))}
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
  error = "",
  onConfirm,
  onCancel,
  children,
}) {
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 40);
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !busy) onCancel?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={modalBackdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-[2px] p-4"
          role="presentation"
        >
          <motion.section
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-lift)]"
          >
            <h2 id="confirm-dialog-title" className="text-lg font-semibold text-[var(--text-heading)]">
              {title}
            </h2>
            {description && (
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                {description}
              </p>
            )}
            {children && <div className="mt-3">{children}</div>}
            {error && (
              <p className="mt-3 rounded-lg border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] px-3 py-2 text-xs text-[var(--red-text)]" role="alert">
                {error}
              </p>
            )}
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                ref={cancelRef}
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
              <AnimatedButton
                variant={tone === "danger" ? "danger" : "primary"}
                loading={busy}
                onClick={onConfirm}
                className="w-auto"
              >
                {confirmLabel}
              </AnimatedButton>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
