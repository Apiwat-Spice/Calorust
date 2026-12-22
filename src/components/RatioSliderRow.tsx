import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  normalizePrimaryMetrics,
  type DailyGoal,
  type PrimaryGoalMetric,
} from "../types";

export function gramsFromRatio(
  calories: number,
  carbsPct: number,
  proteinPct: number,
  fatPct: number,
  targetMinPct: number,
  targetMaxPct: number,
  primaryMetrics: PrimaryGoalMetric[],
): DailyGoal {
  return {
    calories: Math.max(0, Math.round(calories)),
    carbsG: Math.max(0, Math.round((calories * (carbsPct / 100)) / 4)),
    proteinG: Math.max(0, Math.round((calories * (proteinPct / 100)) / 4)),
    fatG: Math.max(0, Math.round((calories * (fatPct / 100)) / 9)),
    targetMinPct,
    targetMaxPct,
    primaryMetrics: normalizePrimaryMetrics(primaryMetrics),
  };
}

export function ratiosFromGoal(goal: DailyGoal): {
  c: number;
  p: number;
  f: number;
} {
  const totalKcal = goal.carbsG * 4 + goal.proteinG * 4 + goal.fatG * 9;
  if (totalKcal <= 0) return { c: 45, p: 30, f: 25 };
  const c = Math.round(((goal.carbsG * 4) / totalKcal) * 100);
  const p = Math.round(((goal.proteinG * 4) / totalKcal) * 100);
  const f = Math.max(0, 100 - c - p);
  return { c, p, f };
}

export interface RatioSliderRowProps {
  label: string;
  value: number;
  grams: number;
  gramUnit: string;
  labelCls: string;
  trackGradientCls: string;
  thumbBorderCls: string;
  pillBorderCls: string;
  pillTextCls: string;
  onChange: (next: number) => void;
}

export function RatioSliderRow({
  label,
  value,
  grams,
  gramUnit,
  labelCls,
  trackGradientCls,
  thumbBorderCls,
  pillBorderCls,
  pillTextCls,
  onChange,
}: RatioSliderRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const [valueBeforeEdit, setValueBeforeEdit] = useState(value);

  const clamped = Math.max(0, Math.min(100, Math.round(value)));

  function openEditor() {
    setValueBeforeEdit(clamped);
    setDraft(String(clamped));
    setEditing(true);
  }

  function commitEditor() {
    const trimmed = draft.trim();
    if (trimmed === "") {
      onChange(0);
    } else {
      const parsed = Number.parseInt(trimmed, 10);
      if (Number.isFinite(parsed)) {
        onChange(Math.max(0, Math.min(100, parsed)));
      }
    }
    setEditing(false);
  }

  function cancelEditor() {
    onChange(valueBeforeEdit);
    setEditing(false);
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs tabular-nums">
        <span className={`font-semibold ${labelCls}`}>{label}</span>
        <span className="text-slate-500 dark:text-slate-400">
          {grams} {gramUnit}
        </span>
      </div>

      {/* Floating value bubble above slider thumb (tap to open input box) */}
      <div className="flex items-center gap-2">
        <div className="w-7 shrink-0" aria-hidden="true" />
        <div className="relative flex-1 h-8">
          <div
            style={{
              left: `${clamped}%`,
              transform: `translateX(-${clamped}%)`,
            }}
            className="absolute bottom-0 flex flex-col items-center transition-[left,transform] duration-75"
          >
            {editing ? (
              <div
                className={`inline-flex items-center rounded-lg border-2 ${pillBorderCls} bg-white dark:bg-slate-900 px-1.5 py-0.5 shadow-xs`}
              >
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={draft}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^\d]/g, "");
                    setDraft(digits);
                    if (digits !== "") {
                      const parsed = Number.parseInt(digits, 10);
                      if (Number.isFinite(parsed)) {
                        onChange(Math.max(0, Math.min(100, parsed)));
                      }
                    }
                  }}
                  onBlur={commitEditor}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitEditor();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      cancelEditor();
                    }
                  }}
                  aria-label={`${label} %`}
                  className={`w-9 text-center text-xs font-bold tabular-nums bg-transparent focus:outline-none ${pillTextCls}`}
                />
                <span className={`text-[11px] font-bold ${pillTextCls}`}>%</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={openEditor}
                aria-label={`${label} ${clamped}%`}
                className={`inline-flex items-center justify-center rounded-lg border-2 ${pillBorderCls} bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-bold tabular-nums shadow-xs hover:brightness-95 active:scale-95 transition-all cursor-pointer ${pillTextCls}`}
              >
                {clamped}%
              </button>
            )}
            <span
              className={`-mt-1 w-2 h-2 rotate-45 border-r-2 border-b-2 ${pillBorderCls} bg-white dark:bg-slate-900 pointer-events-none`}
              aria-hidden="true"
            />
          </div>
        </div>
        <div className="w-7 shrink-0" aria-hidden="true" />
      </div>

      {/* -1% button | Custom Slider | +1% button */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={clamped <= 0}
          onClick={() => onChange(Math.max(0, clamped - 1))}
          aria-label={`-1% ${label}`}
          className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 transition-all"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <div className="relative flex-1 h-6 flex items-center">
          {/* Background track */}
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              style={{ width: `${clamped}%` }}
              className={`h-full rounded-full bg-gradient-to-r ${trackGradientCls}`}
            />
          </div>
          {/* Visual thumb */}
          <div
            style={{
              left: `${clamped}%`,
              transform: "translate(-50%, -50%)",
            }}
            className={`pointer-events-none absolute top-1/2 w-5 h-5 rounded-full bg-white dark:bg-slate-900 border-2 ${thumbBorderCls} shadow-xs`}
          />
          {/* Native interactive range input overlaid */}
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={clamped}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label={label}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>

        <button
          type="button"
          disabled={clamped >= 100}
          onClick={() => onChange(Math.min(100, clamped + 1))}
          aria-label={`+1% ${label}`}
          className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 disabled:opacity-35 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 transition-all"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
