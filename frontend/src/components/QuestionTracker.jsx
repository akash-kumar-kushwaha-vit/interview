import { Check, CircleDashed, Minus, X } from "lucide-react";

export default function QuestionTracker({ questions, results, currentIdx, onSelect }) {
  const getIcon = (idx) => {
    const r = results[idx];
    if (!r) return <Minus size={13} className="text-[var(--text-muted)]" aria-hidden="true" />;
    if (r.verdict === "PASS" || r.verdict === "REVIEWED") {
      return <Check size={13} className="text-[var(--green-text)]" aria-hidden="true" />;
    }
    if (r.verdict === "PARTIAL") {
      return <CircleDashed size={13} className="text-[var(--yellow-text)]" aria-hidden="true" />;
    }
    return <X size={13} className="text-[var(--red-text)]" aria-hidden="true" />;
  };

  const passCount = results.filter((r) => r && (r.verdict === "PASS" || r.verdict === "REVIEWED")).length;
  const attemptedCount = results.filter((r) => r).length;
  const progressPct = (attemptedCount / Math.max(questions.length, 1)) * 100;

  return (
    <aside className="panel flex flex-col overflow-hidden" aria-label="Coding question tracker">
      <div className="panel-header flex-col items-start gap-1">
        <div className="panel-title">Challenges</div>
        <div className="text-xs font-semibold text-[var(--green-text)]">
          {passCount}/{attemptedCount} evaluated
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 grid grid-cols-3 lg:grid-cols-2 gap-1.5 content-start">
        {questions.map((q, i) => {
          const isPending = q === "Pending...";
          const isActive = i === currentIdx;
          return (
            <button
              key={i}
              type="button"
              className={`flex items-center justify-between gap-1.5 rounded-[8px] border px-2.5 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--text-heading)]"
                  : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-heading)]"
              } disabled:opacity-40 disabled:cursor-not-allowed`}
              onClick={() => !isPending && onSelect(i)}
              disabled={isPending}
              title={isPending ? "Challenge not generated yet" : `Challenge ${i + 1}`}
            >
              <span>Q{i + 1}</span>
              {getIcon(i)}
            </button>
          );
        })}
      </div>

      <div className="border-t border-[var(--border)] p-3 space-y-1.5">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-[11px] text-center text-[var(--text-muted)]">
          {attemptedCount}/{questions.length} attempted
        </p>
      </div>
    </aside>
  );
}
