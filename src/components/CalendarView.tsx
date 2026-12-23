import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import { formatError, getDayDetail, getMonthSummaries } from "../api";
import { useI18n } from "../i18n";
import {
  isDefaultPrimaryMetrics,
  normalizePrimaryMetrics,
  STATUS_DOT_CLASS,
  type DayDetail,
  type DaySummary,
  type FoodLog,
  type GoalStatus,
  type MealColors,
} from "../types";
import { getMealHeaderStyle } from "../utils/color";
import {
  formatDateFull,
  formatMonthYear,
  getMonthGrid,
  getWeekdaysShort,
  parseIsoDate,
  todayIso,
} from "../utils/date";
import { groupFoodLogs, type FoodLogGroup } from "../utils/foodGroups";
import { FoodThumbnail } from "./FoodThumbnail";
import { MacroBars } from "./MacroBars";

interface CalendarViewProps {
  selectedDate: string;
  refreshKey: number;
  mealColors: MealColors;
  onJumpToDate: (date: string) => void;
  onAddFoodForDate: (date: string) => void;
  onEditFood: (log: FoodLog) => void;
  onDeleteFood: (id: number) => Promise<void>;
  onDuplicateFood: (log: FoodLog) => Promise<void>;
}

const STATUS_RING_CLASS: Record<GoalStatus, string> = {
  onTarget:
    "ring-1.5 ring-emerald-500/70 bg-emerald-50/70 dark:bg-emerald-500/10",
  under: "ring-1.5 ring-amber-400/70 bg-amber-50/60 dark:bg-amber-500/10",
  over: "ring-1.5 ring-rose-500/70 bg-rose-50/60 dark:bg-rose-500/10",
  empty: "",
};

export function CalendarView({
  selectedDate,
  refreshKey,
  mealColors,
  onJumpToDate,
  onAddFoodForDate,
  onEditFood,
  onDeleteFood,
  onDuplicateFood,
}: CalendarViewProps) {
  const { lang, t } = useI18n();
  const initialDate = parseIsoDate(selectedDate);
  const [year, setYear] = useState(initialDate.getFullYear());
  const [month, setMonth] = useState(initialDate.getMonth() + 1);
  const [activeDate, setActiveDate] = useState(selectedDate);

  const [summaries, setSummaries] = useState<DaySummary[]>([]);
  const [monthLoading, setMonthLoading] = useState(true);
  const [monthError, setMonthError] = useState<string | null>(null);

  const [dayDetail, setDayDetail] = useState<DayDetail | null>(null);
  const [dayLoading, setDayLoading] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );
  const [mutatingGroupKey, setMutatingGroupKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [useShortMetrics, setUseShortMetrics] = useState(false);
  const subtitleRef = useRef<HTMLParagraphElement | null>(null);
  const lastSubtitleWidthRef = useRef(0);

  const today = todayIso();
  const weekdaysShort = useMemo(() => getWeekdaysShort(lang), [lang]);

  const primaryMetrics = useMemo(
    () =>
      dayDetail
        ? normalizePrimaryMetrics(dayDetail.summary.goal.primaryMetrics)
        : null,
    [dayDetail],
  );
  const subtitleKey = dayDetail
    ? `${dayDetail.summary.date}|${Math.round(dayDetail.summary.totalCalories)}|${Math.round(dayDetail.summary.goal.calories)}|${dayDetail.summary.status}|${primaryMetrics?.join(",") ?? ""}|${lang}`
    : "";

  useEffect(() => {
    setUseShortMetrics(false);
    lastSubtitleWidthRef.current = 0;
  }, [subtitleKey]);

  useLayoutEffect(() => {
    const el = subtitleRef.current;
    if (!el || useShortMetrics || !primaryMetrics || isDefaultPrimaryMetrics(primaryMetrics)) {
      return;
    }
    const checkWrap = () => {
      const style = window.getComputedStyle(el);
      const lineHeight = Number.parseFloat(style.lineHeight) || 16;
      lastSubtitleWidthRef.current = el.clientWidth;
      if (el.getBoundingClientRect().height > lineHeight * 1.35) {
        setUseShortMetrics(true);
      }
    };
    checkWrap();
  }, [subtitleKey, useShortMetrics, primaryMetrics]);

  useEffect(() => {
    const el = subtitleRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > lastSubtitleWidthRef.current + 1 && useShortMetrics) {
        setUseShortMetrics(false);
      } else if (!useShortMetrics && width > 0) {
        const style = window.getComputedStyle(el);
        const lineHeight = Number.parseFloat(style.lineHeight) || 16;
        lastSubtitleWidthRef.current = width;
        if (el.getBoundingClientRect().height > lineHeight * 1.35) {
          setUseShortMetrics(true);
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [useShortMetrics, subtitleKey]);

  useEffect(() => {
    let cancelled = false;
    setMonthLoading(true);
    setMonthError(null);
    getMonthSummaries(year, month)
      .then((list) => {
        if (!cancelled) setSummaries(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setMonthError(formatError(err, t.common.unknownError));
      })
      .finally(() => {
        if (!cancelled) setMonthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [year, month, refreshKey, t.common.unknownError]);

  useEffect(() => {
    let cancelled = false;
    setDayLoading(true);
    getDayDetail(activeDate)
      .then((detail) => {
        if (!cancelled) setDayDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setDayDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDayLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDate, refreshKey]);

  const cells = useMemo(() => getMonthGrid(year, month), [year, month]);

  const summaryMap = useMemo(() => {
    const map = new Map<string, DaySummary>();
    for (const s of summaries) {
      map.set(s.date, s);
    }
    return map;
  }, [summaries]);

  const monthStats = useMemo(() => {
    const logged = summaries.filter((s) => s.logCount > 0);
    const loggedDays = logged.length;
    const avgCalories =
      loggedDays > 0
        ? Math.round(
            logged.reduce((sum, s) => sum + s.totalCalories, 0) / loggedDays,
          )
        : 0;
    const onTargetDays = logged.filter((s) => s.status === "onTarget").length;
    return { loggedDays, avgCalories, onTargetDays };
  }, [summaries]);

  const groupedLogs = useMemo(
    () => (dayDetail ? groupFoodLogs(dayDetail.logs) : []),
    [dayDetail],
  );

  function toggleGroupExpanded(key: string) {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  }

  async function handleConfirmDelete(id: number, group: FoodLogGroup) {
    setDeletingId(id);
    try {
      await onDeleteFood(id);
      if (group.count <= 2) {
        setExpandedGroups((prev) => ({ ...prev, [group.key]: false }));
      }
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleIncreaseQty(group: FoodLogGroup) {
    if (mutatingGroupKey !== null) return;
    const latest = group.items[group.items.length - 1];
    if (!latest) return;
    setMutatingGroupKey(group.key);
    try {
      await onDuplicateFood(latest);
    } finally {
      setMutatingGroupKey(null);
    }
  }

  async function handleDecreaseQty(group: FoodLogGroup) {
    if (mutatingGroupKey !== null) return;
    const latest = group.items[group.items.length - 1];
    if (!latest) return;
    setMutatingGroupKey(group.key);
    try {
      await onDeleteFood(latest.id);
      if (group.count <= 2) {
        setExpandedGroups((prev) => ({ ...prev, [group.key]: false }));
      }
    } finally {
      setMutatingGroupKey(null);
    }
  }

  function goPrevMonth() {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  }

  function goTodayMonth() {
    const now = new Date();
    setYear(now.getFullYear());
    setMonth(now.getMonth() + 1);
    setActiveDate(today);
    setExpandedGroups({});
    setConfirmDeleteId(null);
  }

  return (
    <div className="pb-28">
      <header className="sticky top-0 z-20 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70 px-4 safe-top pb-3.5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              {t.calendarView.eyebrow}
            </p>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              {formatMonthYear(year, month, lang)}
            </h1>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goTodayMonth}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 hover:bg-emerald-200 dark:hover:bg-emerald-500/30 transition-colors mr-1"
            >
              {t.common.today}
            </button>
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label={t.calendarView.prevMonth}
              className="w-8 h-8 rounded-xl flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label={t.calendarView.nextMonth}
              className="w-8 h-8 rounded-xl flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="px-4 pt-4 space-y-4">
        {monthError && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {monthError}
          </div>
        )}

        {/* Monthly Summary Banner */}
        <section className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 text-center shadow-xs">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t.calendarView.loggedDays}
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {monthStats.loggedDays}
              <span className="text-xs font-normal text-slate-400 ml-0.5">
                {t.common.dayUnit}
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 text-center shadow-xs">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t.calendarView.avgPerDay}
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
              {monthStats.avgCalories.toLocaleString()}
              <span className="text-[10px] font-normal text-slate-400 ml-0.5">
                {t.common.kcal}
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3 text-center shadow-xs">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t.calendarView.onTarget}
            </p>
            <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {monthStats.onTargetDays}
              <span className="text-xs font-normal text-slate-400 ml-0.5">
                {t.common.dayUnit}
              </span>
            </p>
          </div>
        </section>

        {/* Calendar Grid */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs">
          <div className="grid grid-cols-7 gap-1 mb-2">
            {weekdaysShort.map((dow) => (
              <div
                key={dow}
                className="text-center text-[11px] font-semibold text-slate-400 dark:text-slate-500 py-1"
              >
                {dow}
              </div>
            ))}
          </div>

          <div
            className={`grid grid-cols-7 gap-1.5 ${monthLoading ? "opacity-60" : ""}`}
          >
            {cells.map((cell) => {
              const summary = summaryMap.get(cell.date);
              const status: GoalStatus = summary?.status ?? "empty";
              const isSelected = cell.date === activeDate;
              const isTodayCell = cell.date === today;

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => {
                    setActiveDate(cell.date);
                    setExpandedGroups({});
                    setConfirmDeleteId(null);
                    if (!cell.inMonth) {
                      const d = parseIsoDate(cell.date);
                      setYear(d.getFullYear());
                      setMonth(d.getMonth() + 1);
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center h-11 rounded-2xl transition-all ${
                    isSelected
                      ? "bg-emerald-500 text-white shadow-sm shadow-emerald-500/30 font-bold"
                      : cell.inMonth
                        ? `${STATUS_RING_CLASS[status]} text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800`
                        : "text-slate-300 dark:text-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  }`}
                >
                  <span
                    className={`text-xs tabular-nums leading-none ${
                      isTodayCell && !isSelected
                        ? "font-extrabold text-emerald-600 dark:text-emerald-400 underline decoration-emerald-500 decoration-2 underline-offset-2"
                        : "font-semibold"
                    }`}
                  >
                    {cell.dayNumber}
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 ${
                      isSelected
                        ? status === "empty"
                          ? "bg-white/40"
                          : "bg-white"
                        : cell.inMonth
                          ? STATUS_DOT_CLASS[status]
                          : "bg-transparent"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            {(["onTarget", "under", "over", "empty"] as const).map((st) => (
              <div key={st} className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${STATUS_DOT_CLASS[st]}`}
                />
                <span>{t.status[st]}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Selected Day Summary Card */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {formatDateFull(activeDate, lang)}
              </h2>
              {dayDetail && (
                <p
                  ref={subtitleRef}
                  className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5"
                >
                  {Math.round(dayDetail.summary.totalCalories).toLocaleString()}{" "}
                  /{" "}
                  {Math.round(dayDetail.summary.goal.calories).toLocaleString()}{" "}
                  {t.common.kcal} · {t.status[dayDetail.summary.status]}
                  {primaryMetrics && !isDefaultPrimaryMetrics(primaryMetrics)
                    ? ` (${primaryMetrics
                        .map((m) =>
                          useShortMetrics
                            ? t.settingsView.primaryMetricShort[m]
                            : t.primaryMetrics[m],
                        )
                        .join(" + ")})`
                    : null}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onAddFoodForDate(activeDate)}
                aria-label={t.calendarView.addFoodAria}
                className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center bg-emerald-500 hover:bg-emerald-600 text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onJumpToDate(activeDate)}
                aria-label={t.calendarView.openDay}
                title={t.calendarView.openDay}
                className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
              >
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {dayLoading && !dayDetail ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              {t.calendarView.loadingDetail}
            </p>
          ) : dayDetail ? (
            <>
              <MacroBars
                carbsG={dayDetail.summary.totalCarbsG}
                proteinG={dayDetail.summary.totalProteinG}
                fatG={dayDetail.summary.totalFatG}
                goal={dayDetail.summary.goal}
                compact
              />

              {groupedLogs.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-3">
                  {t.calendarView.noLogs}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 pt-1">
                  {groupedLogs.map((group) => {
                    const mealStyle = getMealHeaderStyle(
                      mealColors[group.mealType],
                    );
                    const isStacked = group.count > 1;
                    const isExpanded =
                      isStacked && Boolean(expandedGroups[group.key]);
                    const isMutating = mutatingGroupKey === group.key;

                    return (
                      <div
                        key={group.key}
                        className="py-2.5 first:pt-1 last:pb-0"
                      >
                        <div className="relative flex items-start gap-2.5 pl-5">
                          <button
                            type="button"
                            onClick={() =>
                              isStacked
                                ? toggleGroupExpanded(group.key)
                                : onEditFood(group.items[0])
                            }
                            aria-expanded={isStacked ? isExpanded : undefined}
                            aria-label={
                              isStacked
                                ? `${group.name} · ${isExpanded ? t.todayView.hideDetails : t.todayView.showDetails}`
                                : undefined
                            }
                            className="flex items-start gap-2 flex-1 min-w-0 text-left"
                          >
                            {isStacked && (
                              <ChevronRight
                                aria-hidden="true"
                                className={`w-3.5 h-3.5 absolute left-0 top-1/2 -translate-y-1/2 transition-transform duration-200 ${
                                  isExpanded
                                    ? "rotate-90 text-emerald-600 dark:text-emerald-400"
                                    : "rotate-0 text-slate-400 dark:text-slate-500"
                                }`}
                              />
                            )}
                            <FoodThumbnail
                              imagePath={group.representativeImagePath}
                              alt={group.name}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {group.name}
                                </p>
                                {isStacked && (
                                  <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                    ×{group.count}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1 mt-1 text-[10px] font-semibold tabular-nums">
                                <span
                                  style={{
                                    backgroundColor: mealStyle.backgroundColor,
                                    color: mealStyle.color,
                                  }}
                                  className="px-1.5 py-0.5 rounded-md"
                                >
                                  {t.meals[group.mealType]}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                  {t.common.carbsShort}{" "}
                                  {Math.round(group.totalCarbsG)}g
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300">
                                  {t.common.proteinShort}{" "}
                                  {Math.round(group.totalProteinG)}g
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300">
                                  {t.common.fatShort}{" "}
                                  {Math.round(group.totalFatG)}g
                                </span>
                              </div>
                            </div>
                          </button>

                          <div className="shrink-0 flex flex-col items-end gap-1">
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums leading-tight">
                              {Math.round(group.totalCalories).toLocaleString()}{" "}
                              {t.common.kcal}
                            </span>

                            <div className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 p-0.5">
                              <button
                                type="button"
                                disabled={mutatingGroupKey !== null}
                                onClick={() => void handleDecreaseQty(group)}
                                aria-label={t.todayView.decreaseQtyAria(
                                  group.name,
                                )}
                                className="w-5 h-5 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-rose-600 dark:hover:text-rose-400 active:scale-95 disabled:opacity-40 transition-all"
                              >
                                <Minus className="w-2.5 h-2.5 stroke-[2.5]" />
                              </button>
                              <span className="min-w-[1.25rem] px-0.5 text-center text-[11px] font-bold text-slate-800 dark:text-slate-100 tabular-nums flex items-center justify-center">
                                {isMutating ? (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  group.count
                                )}
                              </span>
                              <button
                                type="button"
                                disabled={mutatingGroupKey !== null}
                                onClick={() => void handleIncreaseQty(group)}
                                aria-label={t.todayView.increaseQtyAria(
                                  group.name,
                                )}
                                className="w-5 h-5 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-95 disabled:opacity-40 transition-all"
                              >
                                <Plus className="w-2.5 h-2.5 stroke-[2.5]" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-2 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800/80 divide-y divide-slate-200/60 dark:divide-slate-700/50 px-3">
                            {group.items.map((item, idx) => {
                              const isConfirming = confirmDeleteId === item.id;
                              const isDeleting = deletingId === item.id;

                              return (
                                <div
                                  key={item.id}
                                  className="flex items-center gap-2 py-2"
                                >
                                  <button
                                    type="button"
                                    onClick={() => onEditFood(item)}
                                    className="flex-1 min-w-0 text-left hover:opacity-80 transition-opacity"
                                  >
                                    <div className="flex items-center justify-between gap-2 min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0 tabular-nums">
                                          {t.todayView.itemNumber(idx + 1)}
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-medium tabular-nums">
                                          {t.common.carbsShort}{" "}
                                          {Math.round(item.carbsG)}g
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-medium tabular-nums">
                                          {t.common.proteinShort}{" "}
                                          {Math.round(item.proteinG)}g
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[10px] font-medium tabular-nums">
                                          {t.common.fatShort}{" "}
                                          {Math.round(item.fatG)}g
                                        </span>
                                      </div>
                                      <span className="shrink-0 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                        {Math.round(
                                          item.calories,
                                        ).toLocaleString()}{" "}
                                        {t.common.kcal}
                                      </span>
                                    </div>
                                    {item.note ? (
                                      <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                        {item.note}
                                      </p>
                                    ) : null}
                                  </button>

                                  <div className="shrink-0 flex items-center">
                                    {isConfirming ? (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={isDeleting}
                                          onClick={() =>
                                            void handleConfirmDelete(
                                              item.id,
                                              group,
                                            )
                                          }
                                          className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-semibold hover:bg-rose-600 disabled:opacity-50"
                                        >
                                          {isDeleting
                                            ? t.common.deleting
                                            : t.common.delete}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isDeleting}
                                          onClick={() =>
                                            setConfirmDeleteId(null)
                                          }
                                          className="px-2 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-medium"
                                        >
                                          {t.common.cancel}
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={mutatingGroupKey !== null}
                                        onClick={() =>
                                          setConfirmDeleteId(item.id)
                                        }
                                        aria-label={t.todayView.deleteItemAria(
                                          item.name,
                                        )}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-40 transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
        </section>
      </main>
    </div>
  );
}
