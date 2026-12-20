import { CheckCircle2, AlertTriangle, Sparkles, Target, Code2 } from "lucide-react";
import { useInterview } from "../store/interviewStore";
import { AnimatedCard, ChartCard, StatusBadge } from "./ui/AnimatedPrimitives";
import { AnimatedProgressBar, AnimatedScoreRing, RadarSkillChart } from "./ui/AnalyticsCharts";

export default function ReportCard({ data }) {
  const { questionResults, interviewType } = useInterview();
  if (!data) return null;

  const effectiveType = data.interview_type || interviewType;
  const effectiveResults = Array.isArray(data.question_results) && data.question_results.length > 0
    ? data.question_results
    : questionResults;

  const scores = data.scores || {};
  const radarMetrics = [
    { label: "Technical", value: scores.technical },
    { label: "Problem Solving", value: scores.problem_solving },
    { label: "Communication", value: scores.communication },
    { label: "Confidence", value: scores.confidence },
    { label: "Code Quality", value: scores.code_quality },
  ];

  const overallScore = Number.isFinite(Number(data.overall_score))
    ? Number(data.overall_score)
    : (() => {
      const vals = radarMetrics.map((m) => m.value).filter((v) => typeof v === "number" && Number.isFinite(v));
      return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    })();

  return (
    <div className="space-y-6 text-left">
      {/* Top Overview Bento */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        <AnimatedCard className="md:col-span-4 p-6 flex flex-col items-center justify-center text-center gap-3">
          <AnimatedScoreRing score={overallScore} size={136} label="Overall Score" />
          <StatusBadge
            status={data.executive_summary?.final_recommendation}
            label={data.executive_summary?.final_recommendation || "Evaluated"}
          />
          {data.is_closed_book && (
            <p className="text-xs text-[var(--text-muted)]">
              Closed-book warnings: <strong>{data.tab_warning_count ?? 0}</strong>
            </p>
          )}
        </AnimatedCard>

        <AnimatedCard className="md:col-span-8 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-[var(--accent-text)]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[var(--text-heading)]">Executive Summary</h3>
          </div>
          <div className="space-y-3 text-sm leading-relaxed text-[var(--text)]">
            <p>
              <strong className="text-[var(--text-heading)]">Performance: </strong>
              <span className="text-[var(--text-secondary)]">{data.executive_summary?.performance || data.summary}</span>
            </p>
            <p>
              <strong className="text-[var(--text-heading)]">Strengths: </strong>
              <span className="text-[var(--text-secondary)]">{data.executive_summary?.strengths || "—"}</span>
            </p>
            <p>
              <strong className="text-[var(--text-heading)]">Areas to improve: </strong>
              <span className="text-[var(--text-secondary)]">{data.executive_summary?.weaknesses || "—"}</span>
            </p>
          </div>
        </AnimatedCard>
      </div>

      {/* Analytics Row: Radar + Skill Bars */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <ChartCard title="Competency Profile" subtitle="Multi-dimensional interview radar" className="md:col-span-5">
          <RadarSkillChart metrics={radarMetrics} />
        </ChartCard>

        <ChartCard title="Score Breakdown" subtitle="Evaluated skills across categories" className="md:col-span-7">
          <div className="space-y-3.5 pt-1">
            {radarMetrics.map((m) => (
              <AnimatedProgressBar key={m.label} label={m.label} score={m.value} />
            ))}
          </div>
        </ChartCard>
      </div>

      {/* RAG Knowledge Coverage */}
      {data.rag_evaluation && (
        <AnimatedCard className="p-6 space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-heading)]">Knowledge &amp; Topic Coverage</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="rounded-[10px] border border-[rgba(21,128,61,0.28)] bg-[var(--green-soft)] p-4 text-xs space-y-1.5">
              <strong className="inline-flex items-center gap-1.5 text-[var(--green-text)]">
                <CheckCircle2 size={14} /> Concepts Covered
              </strong>
              <p className="text-[var(--text)] leading-relaxed">
                {data.rag_evaluation.covered?.length ? data.rag_evaluation.covered.join(", ") : "No concepts listed."}
              </p>
            </div>

            <div className="rounded-[10px] border border-[rgba(180,83,9,0.28)] bg-[var(--yellow-soft)] p-4 text-xs space-y-1.5">
              <strong className="inline-flex items-center gap-1.5 text-[var(--yellow-text)]">
                <Target size={14} /> Partial Understanding
              </strong>
              <p className="text-[var(--text)] leading-relaxed">
                {data.rag_evaluation.partial?.length ? data.rag_evaluation.partial.join(", ") : "None flagged."}
              </p>
            </div>

            <div className="rounded-[10px] border border-[rgba(220,38,38,0.28)] bg-[var(--red-soft)] p-4 text-xs space-y-1.5">
              <strong className="inline-flex items-center gap-1.5 text-[var(--red-text)]">
                <AlertTriangle size={14} /> Missing Concepts
              </strong>
              <p className="text-[var(--text)] leading-relaxed">
                {data.rag_evaluation.missing?.length ? data.rag_evaluation.missing.join(", ") : "None flagged."}
              </p>
            </div>
          </div>
        </AnimatedCard>
      )}

      {/* Technical Coding Challenges */}
      {effectiveType === "technical" && effectiveResults && effectiveResults.length > 0 && (
        <AnimatedCard className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Code2 size={16} className="text-[var(--accent-text)]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[var(--text-heading)]">Technical Coding Round Details</h3>
          </div>
          <div className="space-y-3">
            {effectiveResults.map((res, idx) => {
              if (!res) return null;
              return (
                <article key={idx} className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[var(--text-heading)]">
                      Challenge {idx + 1} {res.difficulty ? `(${res.difficulty.toUpperCase()})` : ""}
                    </h4>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[var(--text-heading)]">{res.score}/100</span>
                      <StatusBadge status={res.verdict} label={res.verdict} />
                    </div>
                  </div>
                  {res.feedback && (
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{res.feedback}</p>
                  )}
                </article>
              );
            })}
          </div>
        </AnimatedCard>
      )}

      {/* Personalized Improvement Plan */}
      {data.improvement_plan && (
        <AnimatedCard className="p-6 space-y-4">
          <h3 className="text-base font-semibold text-[var(--text-heading)]">Personalized Improvement Plan</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Technical Focus</h4>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-[var(--text-secondary)]">
                {(!data.improvement_plan.technical || data.improvement_plan.technical.length === 0) && (
                  <li>No technical recommendations provided.</li>
                )}
                {(data.improvement_plan.technical || []).map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Actionable Next Steps</h4>
              <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm text-[var(--text-secondary)]">
                {(!data.improvement_plan.steps || data.improvement_plan.steps.length === 0) && (
                  <li>No next steps provided.</li>
                )}
                {(data.improvement_plan.steps || []).map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ol>
            </div>
          </div>
        </AnimatedCard>
      )}
    </div>
  );
}
