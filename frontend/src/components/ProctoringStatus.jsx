import { useEffect, useRef } from "react";
import "../styles/InterviewPage.css";

export function ProctoringStatus({ videoRef, status, message, remainingMs, warningCount }) {
  const stateClass = {
    detected: "success",
    return: "warning",
    warning: "danger",
    multiple: "danger",
    initializing: "neutral",
    camera_unavailable: "neutral",
    detection_unavailable: "neutral",
  }[status] || "neutral";

  return (
    <aside className={`proctoring-status proctoring-${stateClass}`} aria-label="Proctoring status">
      <video ref={videoRef} muted playsInline aria-label="Candidate camera preview" />
      <div className="proctoring-status-copy">
        <span className="proctoring-status-label">{message}</span>
        {(status === "warning" || status === "return") && remainingMs > 0 && (
          <span className="proctoring-countdown">{Math.ceil(remainingMs / 1000)}s remaining</span>
        )}
        <span className="proctoring-warning-count">Warnings: {warningCount}</span>
      </div>
    </aside>
  );
}

export function ProctoringWarningDialog({ warning, warningCount, onAcknowledge }) {
  const buttonRef = useRef(null);
  useEffect(() => {
    if (warning) window.setTimeout(() => buttonRef.current?.focus(), 50);
  }, [warning]);
  if (!warning) return null;
  return (
    <div className="proctoring-dialog-backdrop" role="presentation">
      <section className="proctoring-dialog" role="alertdialog" aria-modal="true" aria-labelledby="proctoring-warning-title">
        <div className="proctoring-dialog-icon" aria-hidden="true">!</div>
        <h2 id="proctoring-warning-title">Assessment warning</h2>
        <p>{warning}</p>
        <p className="proctoring-dialog-count">Current warning count: <strong>{warningCount}</strong></p>
        <button
          ref={buttonRef}
          type="button"
          className="btn-primary"
          onClick={() => {
            onAcknowledge?.();
          }}
        >
          I understand
        </button>
      </section>
    </div>
  );
}

export function ClipboardNotice({ visible }) {
  if (!visible) return null;
  return (
    <div className="clipboard-restricted-notice" role="status" aria-live="polite">
      Clipboard actions are disabled during this assessment.
    </div>
  );
}
