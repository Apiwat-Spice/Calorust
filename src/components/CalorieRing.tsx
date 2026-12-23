import { useI18n } from "../i18n";
import {
  isDefaultPrimaryMetrics,
  normalizePrimaryMetrics,
  STATUS_DOT_CLASS,
  type GoalStatus,
  type PrimaryGoalMetric,
} from "../types";

interface CalorieRingProps {
  consumed: number;
  goal: number;
  status: GoalStatus;
  targetMinPct?: number;
  targetMaxPct?: number;
  primaryMetrics?: PrimaryGoalMetric[];
}

const PRIMARY_PILL_CLASS: Record<GoalStatus, string> = {
  onTarget:
    "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  under:
    "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  over:
    "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  empty:
    "bg-slate-100 text-slate-500 border-slate-200/80 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
};

function computeCalorieStatus(
  consumed: number,
  goal: number,
  minPct: number,
  maxPct: number,
): GoalStatus {
  if (consumed <= 0) return "empty";
  if (goal <= 0) return "under";
  const pct = (consumed / goal) * 100;
  const hasMin = minPct > 0;
  const hasMax = maxPct > 0;
  if (hasMax && pct > maxPct + 1e-6) return "over";
  if (hasMin && pct + 1e-6 < minPct) return "under";
  return "onTarget";
}

export function CalorieRing({
  consumed,
  goal,
  status,
  targetMinPct = 90,
  targetMaxPct = 110,
  primaryMetrics,
}: CalorieRingProps) {
  const { t } = useI18n();
  const safeGoal = Math.max(1, goal);
  const ratio = consumed / safeGoal;
  const clamped = Math.min(1, Math.max(0, ratio));

  const activeMetrics = normalizePrimaryMetrics(primaryMetrics);
  const isCaloriesOnly = isDefaultPrimaryMetrics(activeMetrics);

  const ringStatus: GoalStatus = isCaloriesOnly
    ? status
    : computeCalorieStatus(consumed, goal, targetMinPct, targetMaxPct);

  const isOver = ringStatus === "over";
  const isOnTarget = ringStatus === "onTarget";

  const signedDelta = Math.round(consumed - goal);
  const absDiff = Math.abs(signedDelta);

  const label = isOver
    ? t.ring.over
    : isOnTarget
      ? t.status.onTarget
      : t.ring.remaining;

  const displayValue = isOver
    ? absDiff.toLocaleString()
    : isOnTarget
      ? signedDelta > 0
        ? `+${absDiff.toLocaleString()}`
        : signedDelta < 0
          ? absDiff.toLocaleString()
          : "0"
      : Math.max(0, Math.round(goal - consumed)).toLocaleString();

  const labelClass = isOver
    ? "text-rose-500 dark:text-rose-400"
    : isOnTarget
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-slate-500 dark:text-slate-400";

  const size = 188;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          aria-label={t.ring.ariaLabel(consumed, goal)}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-slate-100 dark:stroke-slate-800"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className={`transition-all duration-500 ease-out ${
              isOver ? "stroke-rose-500" : "stroke-emerald-500"
            }`}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className={`text-xs font-medium ${labelClass}`}>{label}</span>
          <span
            className={`text-3xl font-bold tracking-tight tabular-nums leading-tight mt-0.5 ${
              isOver
                ? "text-rose-600 dark:text-rose-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {displayValue}
          </span>
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-wider">
            {t.common.kcal}
          </span>
          <div className="mt-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            {Math.round(consumed).toLocaleString()} /{" "}
            {Math.round(goal).toLocaleString()}
          </div>
        </div>
      </div>

      {!isCaloriesOnly && (
        <div
          className={`mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold ${PRIMARY_PILL_CLASS[status]}`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT_CLASS[status]}`}
            aria-hidden="true"
          />
          <span>
            {t.ring.primaryGoalBadge(
              activeMetrics.map((m) => t.primaryMetrics[m]).join(" + "),
              t.status[status],
            )}
          </span>
        </div>
      )}
    </div>
  );
}
