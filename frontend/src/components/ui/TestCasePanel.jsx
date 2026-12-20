import { useState } from "react";
import { motion as Motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Clock, Loader2, Terminal, XCircle } from "lucide-react";
import { MOTION_SPRING } from "../../utils/motion";
import { StatusBadge } from "./AnimatedPrimitives";

function resultMeta(status) {
  const map = {
    completed: { label: "Completed", tone: "success", Icon: CheckCircle2 },
    passed: { label: "Passed", tone: "success", Icon: CheckCircle2 },
    wrong_answer: { label: "Wrong Answer", tone: "danger", Icon: XCircle },
    syntax_error: { label: "Syntax Error", tone: "danger", Icon: AlertTriangle },
    compilation_error: { label: "Compilation Error", tone: "danger", Icon: AlertTriangle },
    runtime_error: { label: "Runtime Error", tone: "danger", Icon: AlertTriangle },
    timeout: { label: "Timed Out", tone: "warning", Icon: Clock },
    output_limit: { label: "Output Limit Exceeded", tone: "warning", Icon: AlertTriangle },
    runner_unavailable: { label: "Runner Unavailable", tone: "warning", Icon: AlertTriangle },
  };
  return map[status] || { label: status || "Unknown", tone: "neutral", Icon: Terminal };
}

export default function TestCasePanel({
  sampleCases = [],
  runMode = "samples",
  onRunModeChange,
  customInput = "",
  onCustomInputChange,
  runResults = null,
  running = false,
}) {
  const [selectedTab, setSelectedTab] = useState("cases");
  const [prevResults, setPrevResults] = useState(runResults);
  const [prevRunning, setPrevRunning] = useState(running);

  if (runResults !== prevResults || running !== prevRunning) {
    setPrevResults(runResults);
    setPrevRunning(running);
    if (runResults || running) {
      setSelectedTab("results");
    }
  }
  const activeTab = selectedTab;
  const setActiveTab = setSelectedTab;

  const tabs = [
    { id: "cases", label: `Test Cases (${sampleCases.length})` },
    { id: "custom", label: "Custom Stdin" },
    { id: "results", label: "Execution Results" },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius)] shadow-[var(--shadow-card)]">
      {/* Tabs Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
        <div className="flex items-center gap-1" role="tablist" aria-label="Test cases and results">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "cases") onRunModeChange?.("samples");
                  if (tab.id === "custom") onRunModeChange?.("custom");
                }}
                className={`relative rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active ? "text-[var(--text-heading)]" : "text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                }`}
              >
                {active && (
                  <Motion.span
                    layoutId="coding-bottom-tab"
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

        <span className="text-[11px] text-[var(--text-muted)]">
          {runMode === "custom" ? "Mode: Custom stdin" : "Mode: Visible sample cases"}
        </span>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5" aria-live="polite">
        {activeTab === "cases" && (
          sampleCases.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No visible sample cases for this problem.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {sampleCases.map((tc, index) => (
                <article key={tc.id || index} className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 space-y-2">
                  <div className="text-xs font-semibold text-[var(--text-heading)]">Sample Case {index + 1}</div>
                  <div className="space-y-1.5 font-mono text-xs">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-0.5">Input (stdin)</span>
                      <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap text-[var(--text)]">{tc.input_text || "(empty)"}</pre>
                    </div>
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-0.5">Expected Output</span>
                      <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap text-[var(--text)]">{tc.expected_output}</pre>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )
        )}

        {activeTab === "custom" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="custom-stdin-box" className="text-xs font-semibold text-[var(--text-heading)]">
                Custom Standard Input (stdin)
              </label>
              <button
                type="button"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                onClick={() => onRunModeChange?.("custom")}
              >
                {runMode === "custom" ? "Active for next Run" : "Use custom input on next Run"}
              </button>
            </div>
            <textarea
              id="custom-stdin-box"
              className="text-input font-mono text-xs"
              rows={5}
              value={customInput}
              onChange={(e) => {
                onCustomInputChange?.(e.target.value);
                onRunModeChange?.("custom");
              }}
              placeholder="Enter stdin exactly as your program reads it, one line at a time."
              spellCheck="false"
              autoCapitalize="off"
              autoCorrect="off"
            />
          </div>
        )}

        {activeTab === "results" && (
          running ? (
            <div className="flex items-center gap-2.5 py-6 justify-center text-xs text-[var(--text-secondary)]">
              <Loader2 size={16} className="animate-spin text-[var(--primary)]" />
              <span>Running code in isolated container…</span>
            </div>
          ) : !runResults ? (
            <p className="text-xs text-[var(--text-muted)] py-4">
              Click <strong>Run Code</strong> to execute against visible sample cases or custom stdin. Hidden grading cases are never shown here.
            </p>
          ) : runResults.mode === "custom" ? (
            <article className="space-y-3">
              {(() => {
                const meta = resultMeta(runResults.status);
                return (
                  <div className="flex items-center justify-between">
                    <StatusBadge tone={meta.tone} label={meta.label} />
                    {Number.isFinite(runResults.duration_ms) && (
                      <span className="font-mono text-xs text-[var(--text-muted)]">{runResults.duration_ms} ms</span>
                    )}
                  </div>
                );
              })()}
              <div>
                <span className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">Actual Output</span>
                <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs overflow-x-auto whitespace-pre-wrap text-[var(--text)]">
                  {runResults.actual_output || "(no stdout)"}
                </pre>
              </div>
              {runResults.error && (
                <div>
                  <span className="block text-[11px] font-semibold text-[var(--red-text)] mb-1">Compiler / Runtime Output</span>
                  <pre className="rounded-md border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] p-3 font-mono text-xs overflow-x-auto whitespace-pre-wrap text-[var(--red-text)]">
                    {runResults.error}
                  </pre>
                </div>
              )}
            </article>
          ) : (
            <div className="space-y-3">
              {runResults.results.map((result, index) => {
                const meta = resultMeta(result.status);
                return (
                  <article key={result.case_id || index} className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-heading)]">Sample Case {index + 1}</span>
                      <div className="flex items-center gap-2">
                        {Number.isFinite(result.duration_ms) && (
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">{result.duration_ms} ms</span>
                        )}
                        <StatusBadge tone={meta.tone} label={meta.label} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs">
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Input</span>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap">{result.input || "(empty)"}</pre>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Expected</span>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap">{result.expected_output}</pre>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Actual</span>
                        <pre className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 overflow-x-auto whitespace-pre-wrap">{result.actual_output || "(empty)"}</pre>
                      </div>
                    </div>
                    {result.error && (
                      <pre className="rounded-md border border-[rgba(220,38,38,0.3)] bg-[var(--red-soft)] p-2.5 font-mono text-xs overflow-x-auto whitespace-pre-wrap text-[var(--red-text)]">
                        {result.error}
                      </pre>
                    )}
                  </article>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
