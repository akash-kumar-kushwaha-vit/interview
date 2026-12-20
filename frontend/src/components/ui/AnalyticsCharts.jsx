import { motion as Motion } from "motion/react";
import { MOTION_EASE } from "../../utils/motion";
import { AnimatedCounter } from "./AnimatedPrimitives";

export function AnimatedScoreRing({ score, size = 128, strokeWidth = 10, label = "Overall score" }) {
  const validScore = typeof score === "number" && Number.isFinite(score)
    ? Math.max(0, Math.min(100, Math.round(score)))
    : null;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = validScore === null
    ? circumference
    : circumference - (validScore / 100) * circumference;

  const ringColor = validScore === null
    ? "var(--border-strong)"
    : validScore >= 75
      ? "var(--green)"
      : validScore >= 50
        ? "var(--yellow)"
        : "var(--red)";

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border)"
            strokeWidth={strokeWidth}
          />
          <Motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: dashOffset }}
            transition={{ duration: 0.85, ease: MOTION_EASE }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-[var(--text-heading)]">
            {validScore === null ? "—" : <AnimatedCounter value={validScore} suffix="%" />}
          </span>
          <span className="text-[11px] font-medium text-[var(--text-muted)]">{label}</span>
        </div>
      </div>
    </div>
  );
}

export function AnimatedProgressBar({ label, score }) {
  const valid = typeof score === "number" && Number.isFinite(score);
  const clamped = valid ? Math.max(0, Math.min(100, Math.round(score))) : 0;
  const color = !valid
    ? "var(--border)"
    : clamped >= 75
      ? "var(--green)"
      : clamped >= 50
        ? "var(--primary)"
        : "var(--yellow)";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--text-heading)]">{label}</span>
        <span className="font-mono font-semibold text-[var(--text-secondary)]">
          {valid ? `${clamped}%` : "Unscored"}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
        <Motion.div
          initial={{ width: 0 }}
          animate={{ width: valid ? `${clamped}%` : "0%" }}
          transition={{ duration: 0.7, ease: MOTION_EASE }}
          className="h-full rounded-full"
          style={{ background: color }}
        />
      </div>
    </div>
  );
}

export function RadarSkillChart({ metrics = [] }) {
  const validMetrics = metrics.filter((m) => typeof m.value === "number" && Number.isFinite(m.value));
  if (validMetrics.length < 3) {
    return (
      <div className="space-y-3">
        {metrics.map((m) => (
          <AnimatedProgressBar key={m.label} label={m.label} score={m.value} />
        ))}
      </div>
    );
  }

  const size = 250;
  const center = size / 2;
  const maxR = 82;
  const count = validMetrics.length;

  const pointAt = (index, ratio) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return [
      center + Math.cos(angle) * maxR * ratio,
      center + Math.sin(angle) * maxR * ratio,
    ];
  };

  const dataPoints = validMetrics
    .map((m, i) => pointAt(i, Math.max(0.08, Math.min(1, m.value / 100))))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

  return (
    <div className="flex items-center justify-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[260px]"
        role="img"
        aria-label="Skill distribution radar chart"
      >
        {[0.25, 0.5, 0.75, 1].map((ring) => {
          const pts = validMetrics
            .map((_, i) => pointAt(i, ring).map((n) => n.toFixed(1)).join(","))
            .join(" ");
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray={ring < 1 ? "2 3" : undefined}
            />
          );
        })}

        {validMetrics.map((m, i) => {
          const [x, y] = pointAt(i, 1);
          const [lx, ly] = pointAt(i, 1.22);
          return (
            <g key={m.label}>
              <line
                x1={center}
                y1={center}
                x2={x}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-[var(--text-secondary)] text-[9.5px] font-medium"
              >
                {m.label}
              </text>
            </g>
          );
        })}

        <Motion.polygon
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: MOTION_EASE }}
          style={{ transformOrigin: `${center}px ${center}px` }}
          points={dataPoints}
          fill="var(--accent-soft)"
          stroke="var(--primary)"
          strokeWidth="2"
        />

        {validMetrics.map((m, i) => {
          const [x, y] = pointAt(i, Math.max(0.08, Math.min(1, m.value / 100)));
          return (
            <circle
              key={m.label}
              cx={x}
              cy={y}
              r="3.5"
              fill="var(--primary)"
            >
              <title>{`${m.label}: ${Math.round(m.value)}%`}</title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
}

export function TrendBarChart({ items = [], emptyText = "Complete sessions to see score trends." }) {
  if (!items.length) {
    return <p className="text-xs text-[var(--text-muted)] py-6 text-center">{emptyText}</p>;
  }

  return (
    <div className="flex items-end gap-2.5 h-36 pt-4">
      {items.map((item, idx) => {
        const val = typeof item.score === "number" && Number.isFinite(item.score)
          ? Math.max(4, Math.min(100, Math.round(item.score)))
          : 0;
        return (
          <div key={item.id || idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end min-w-0">
            <span className="text-[11px] font-mono font-semibold text-[var(--text-heading)]">
              {item.score != null ? `${Math.round(item.score)}%` : "—"}
            </span>
            <div className="w-full max-w-[36px] flex-1 flex items-end rounded-t-md bg-[var(--surface-subtle)] overflow-hidden">
              <Motion.div
                initial={{ height: 0 }}
                animate={{ height: `${val}%` }}
                transition={{ duration: 0.55, delay: idx * 0.05, ease: MOTION_EASE }}
                className="w-full rounded-t-md bg-[var(--primary)]"
                title={`${item.label}: ${item.score ?? "N/A"}%`}
              />
            </div>
            <span className="text-[10.5px] text-[var(--text-muted)] truncate w-full text-center">
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
