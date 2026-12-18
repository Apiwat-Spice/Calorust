import { useI18n } from "../i18n";

interface CalorieRingProps {
  consumed: number;
  goal: number;
}

export function CalorieRing({ consumed, goal }: CalorieRingProps) {
  const { t } = useI18n();
  const safeGoal = Math.max(1, goal);
  const ratio = consumed / safeGoal;
  const clamped = Math.min(1, Math.max(0, ratio));
  const isOver = consumed > goal;
  const diff = Math.abs(Math.round(goal - consumed));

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
          <span
            className={`text-xs font-medium ${
              isOver
                ? "text-rose-500 dark:text-rose-400"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {isOver ? t.ring.over : t.ring.remaining}
          </span>
          <span
            className={`text-3xl font-bold tracking-tight tabular-nums leading-tight mt-0.5 ${
              isOver
                ? "text-rose-600 dark:text-rose-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {diff.toLocaleString()}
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
    </div>
  );
}
