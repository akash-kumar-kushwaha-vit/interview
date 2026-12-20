import { useEffect, useRef } from "react";
import { AnimatePresence, motion as Motion } from "motion/react";
import { Check, FileText, RotateCcw } from "lucide-react";
import { modalBackdropVariants, modalPanelVariants } from "../utils/motion";

export default function ResumePreview({ text, onConfirm, onCancel }) {
  const confirmRef = useRef(null);

  useEffect(() => {
    if (!text) return undefined;
    const timer = window.setTimeout(() => confirmRef.current?.focus(), 40);
    const onKeyDown = (e) => {
      if (e.key === "Escape") onCancel?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [text, onCancel]);

  return (
    <AnimatePresence>
      {Boolean(text) && (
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
            role="dialog"
            aria-modal="true"
            aria-labelledby="resume-preview-title"
            className="w-full max-w-2xl rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-lift)]"
          >
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <FileText size={18} aria-hidden="true" />
              </div>
              <div>
                <h3 id="resume-preview-title" className="text-lg font-semibold text-[var(--text-heading)]">
                  Resume Content Extracted
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Verify the extracted text below. This context personalizes your interview questions.
                </p>
              </div>
            </div>

            <div className="mt-4 max-h-80 overflow-y-auto rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 font-mono text-xs leading-relaxed text-[var(--text)] whitespace-pre-wrap">
              {text}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button type="button" className="btn-ghost" onClick={onCancel}>
                <RotateCcw size={14} /> Re-upload
              </button>
              <button ref={confirmRef} type="button" className="btn-primary w-auto" onClick={onConfirm}>
                <Check size={15} /> Looks good
              </button>
            </div>
          </Motion.section>
        </Motion.div>
      )}
    </AnimatePresence>
  );
}
