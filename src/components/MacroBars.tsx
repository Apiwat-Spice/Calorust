import { useI18n } from "../i18n";
import type { DailyGoal } from "../types";

interface MacroBarsProps {
  carbsG: number;
  proteinG: number;
  fatG: number;
  goal: DailyGoal;
  compact?: boolean;
}

interface MacroRowSpec {
  key: "carbs" | "protein" | "fat";
  label: string;
  consumed: number;
  target: number;
  barClass: string;
  dotClass: string;
  textClass: string;
}

export function MacroBars({
  carbsG,
  proteinG,
  fatG,
  goal,
  compact = false,
}: MacroBarsProps) {
  const { t } = useI18n();
  const rows: MacroRowSpec[] = [
    {
      key: "carbs",
      label: t.common.carbs,
      consumed: carbsG,
      target: goal.carbsG,
      barClass: "bg-amber-500",
      dotClass: "bg-amber-500",
      textClass: "text-amber-600 dark:text-amber-400",
    },
    {
      key: "protein",
      label: t.common.protein,
      consumed: proteinG,
      target: goal.proteinG,
      barClass: "bg-sky-500",
      dotClass: "bg-sky-500",
      textClass: "text-sky-600 dark:text-sky-400",
    },
    {
      key: "fat",
      label: t.common.fat,
      consumed: fatG,
      target: goal.fatG,
      barClass: "bg-violet-500",
      dotClass: "bg-violet-500",
      textClass: "text-violet-600 dark:text-violet-400",
    },
  ];

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {rows.map((row) => {
        const safeTarget = Math.max(1, row.target);
        const rawPct = Math.round((row.consumed / safeTarget) * 100);
        const widthPct = Math.min(100, Math.max(0, rawPct));
        const isOver = row.consumed > row.target && row.target > 0;

        return (
          <div key={row.key}>
            <div className="flex items-center justify-between text-xs mb-1">
              <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                <span className={`w-2 h-2 rounded-full ${row.dotClass}`} />
                <span>{row.label}</span>
              </div>
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {Math.round(row.consumed)}
                </span>
                <span className="text-slate-400 dark:text-slate-500">
                  / {Math.round(row.target)} {t.common.gramUnit}
                </span>
                <span
                  className={`text-[11px] font-semibold min-w-[2.4rem] text-right ${
                    isOver ? "text-rose-500 dark:text-rose-400" : row.textClass
                  }`}
                >
                  {rawPct}%
                </span>
              </div>
            </div>
            <div
              className={`w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden ${
                compact ? "h-1.5" : "h-2"
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ease-out ${
                  isOver ? "bg-rose-500" : row.barClass
                }`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
