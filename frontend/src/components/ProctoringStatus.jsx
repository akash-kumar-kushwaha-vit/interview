import { useEffect, useRef } from "react";
import { AnimatePresence, motion as Motion } from "motion/react";
import { AlertTriangle, Camera, Eye, Mic, RefreshCw, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { proctoringConfig } from "../utils/proctoringConfig";
import { modalBackdropVariants, modalPanelVariants } from "../utils/motion";

export function ProctoringStatus({
  videoRef,
  status,
  message,
  remainingMs,
  warningCount = 0,
  warningLimit = proctoringConfig.maxWarnings || 5,
  micActive = true,
  tabActive = true,
  windowFocused = true,
  connected = true,
  compact = false,
  onRetryCamera = null,
}) {
  const maxWarnings = Number(warningLimit || proctoringConfig.maxWarnings || 5);
  const stateTone = {
    detected: "border-[rgba(21,128,61,0.35)] bg-[var(--green-soft)] text-[var(--green-text)]",
    return: "border-[rgba(180,83,9,0.35)] bg-[var(--yellow-soft)] text-[var(--yellow-text)]",
    warning: "border-[rgba(220,38,38,0.4)] bg-[var(--red-soft)] text-[var(--red-text)]",
    multiple: "border-[rgba(220,38,38,0.4)] bg-[var(--red-soft)] text-[var(--red-text)]",
    initializing: "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
    camera_unavailable: "border-[rgba(220,38,38,0.4)] bg-[var(--red-soft)] text-[var(--red-text)]",
    detection_unavailable: "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
  }[status] || "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]";

  const isCritical = warningCount >= maxWarnings - 1 || status === "warning" || status === "multiple";

  return (
    <aside
      aria-label="Proctoring status"
      className={`rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] ${
        compact ? "flex items-center gap-3 flex-wrap justify-between" : "space-y-3"
      }`}
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-[8px] border border-[var(--border)] bg-black/80">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Candidate camera preview"
            className="h-full w-full object-cover"
          />
          <span
            className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ${
              status === "detected" ? "bg-[var(--green)]" : status === "camera_unavailable" || status === "multiple" ? "bg-[var(--red)]" : "bg-[var(--yellow)]"
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stateTone}`}>
              {isCritical ? <ShieldAlert size={12} /> : <ShieldCheck size={12} />}
              <span className="truncate">{message}</span>
            </span>
          </div>
          {(status === "warning" || status === "return") && remainingMs > 0 && (
            <p className="text-[11px] font-medium text-[var(--yellow-text)]">
              {Math.ceil(remainingMs / 1000)}s remaining before warning
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1">
              <Camera size={12} aria-hidden="true" />
              {status === "camera_unavailable" ? "Cam disconnected" : "Cam ready"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Mic size={12} aria-hidden="true" />
              {micActive ? "Mic active" : "Mic muted"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Eye size={12} aria-hidden="true" />
              {!tabActive ? "Tab hidden" : !windowFocused ? "Focus lost" : "Focused"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users size={12} aria-hidden="true" />
              {status === "multiple" ? "Multiple faces" : "Single view"}
            </span>
            <span className={`font-semibold ${warningCount > 0 ? "text-[var(--yellow-text)]" : "text-[var(--text-heading)]"}`}>
              Warnings: {warningCount}/{maxWarnings}
            </span>
            {!connected && <span className="text-[var(--red-text)] font-semibold">Offline</span>}
          </div>
        </div>
      </div>

      {status === "camera_unavailable" && onRetryCamera && (
        <button
          type="button"
          className="btn-ghost btn-sm shrink-0"
          onClick={onRetryCamera}
        >
          <RefreshCw size={12} /> Restore Camera
        </button>
      )}
    </aside>
  );
}

export function ProctoringWarningDialog({
  warning,
  warningCount,
  warningLimit = proctoringConfig.maxWarnings || 5,
  onAcknowledge,
}) {
  const buttonRef = useRef(null);
  const maxWarnings = Number(warningLimit || proctoringConfig.maxWarnings || 5);
  const remaining = Math.max(0, maxWarnings - Number(warningCount || 0));
  const isSevere = remaining <= 1;

  useEffect(() => {
    if (warning) {
      const timer = window.setTimeout(() => buttonRef.current?.focus(), 50);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [warning]);

  return (
    <AnimatePresence>
      {warning && (
        <Motion.div
          variants={modalBackdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="fixed inset-0 z-50 grid place-items-center bg-black/65 backdrop-blur-[2px] p-4"
          role="presentation"
        >
          <Motion.section
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="proctoring-warning-title"
            className={`w-full max-w-md rounded-[var(--radius-lg)] border bg-[var(--surface)] p-6 shadow-[var(--shadow-lift)] ${
              isSevere ? "border-[var(--red)]" : "border-[var(--yellow)]"
            }`}
          >
            <div className="flex items-start gap-3">
              <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                isSevere ? "bg-[var(--red-soft)] text-[var(--red-text)]" : "bg-[var(--yellow-soft)] text-[var(--yellow-text)]"
              }`}>
                <AlertTriangle size={20} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Proctoring notice
                </p>
                <h2 id="proctoring-warning-title" className="text-lg font-semibold text-[var(--text-heading)]">
                  Assessment warning recorded
                </h2>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--text)]">{warning}</p>

            <div className="mt-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Recorded warnings</span>
                <strong className={isSevere ? "text-[var(--red-text)]" : "text-[var(--yellow-text)]"}>
                  {warningCount}/{maxWarnings}
                </strong>
              </div>
              <p className="text-[var(--text-muted)]">
                {remaining > 0
                  ? `${remaining} ${remaining === 1 ? "warning" : "warnings"} remaining before automatic termination (${maxWarnings}/${maxWarnings}). Keep this tab focused and stay in camera view.`
                  : "Maximum warning threshold reached. This assessment has been terminated."}
              </p>
            </div>

            <button
              ref={buttonRef}
              type="button"
              className="btn-primary mt-5 w-full"
              onClick={() => onAcknowledge?.()}
            >
              Acknowledge &amp; continue
            </button>
          </Motion.section>
        </Motion.div>
      )}
    </AnimatePresence>
  );
}

export function ClipboardNotice({ visible, text }) {
  return (
    <AnimatePresence>
      {visible && (
        <Motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 rounded-[10px] border border-[var(--yellow)] bg-[var(--surface)] px-4 py-2.5 text-xs font-medium text-[var(--yellow-text)] shadow-[var(--shadow-lift)]"
        >
          {text || "Clipboard actions are disabled during this closed-book assessment."}
        </Motion.div>
      )}
    </AnimatePresence>
  );
}
