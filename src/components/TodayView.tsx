import { useMemo, useState } from "react";
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Cookie,
  Flower2,
  Leaf,
  Loader2,
  Maximize2,
  Minus,
  Moon,
  Plus,
  Sun,
  Sunset,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { useI18n } from "../i18n";
import {
  MEAL_ORDER,
  STATUS_DOT_CLASS,
  type DayDetail,
  type DaySummary,
  type FoodLog,
  type MealColors,
  type MealType,
  type ResolvedTheme,
} from "../types";
import { getMealHeaderStyle } from "../utils/color";
import {
  addDays,
  formatDateShort,
  getWeekDates,
  getWeekdaysShort,
  parseIsoDate,
  todayIso,
} from "../utils/date";
import { groupFoodLogs, type FoodLogGroup } from "../utils/foodGroups";
import { CalorieRing } from "./CalorieRing";
import { DailySummaryShareModal } from "./DailySummaryShareModal";
import { FoodThumbnail } from "./FoodThumbnail";
import { MacroBars } from "./MacroBars";

interface TodayViewProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  dayDetail: DayDetail | null;
  weekSummaries: DaySummary[];
  loading: boolean;
  error: string | null;
  resolvedTheme: ResolvedTheme;
  mealColors: MealColors;
  onCycleTheme: () => void;
  onAddFood: () => void;
  onEditFood: (log: FoodLog) => void;
  onDeleteFood: (id: number) => Promise<void>;
  onDuplicateFood: (log: FoodLog) => Promise<void>;
}

const MEAL_ICON: Record<MealType, typeof Coffee> = {
  breakfast: Coffee,
  lunch: UtensilsCrossed,
  dinner: Sunset,
  snack: Cookie,
};

const NEXT_THEME_KEY: Record<ResolvedTheme, ResolvedTheme> = {
  light: "latte",
  latte: "matcha",
  matcha: "lavender",
  lavender: "dark",
  dark: "light",
};

export function TodayView({
  selectedDate,
  onSelectDate,
  dayDetail,
  weekSummaries,
  loading,
  error,
  resolvedTheme,
  mealColors,
  onCycleTheme,
  onAddFood,
  onEditFood,
  onDeleteFood,
  onDuplicateFood,
}: TodayViewProps) {
  const { lang, t } = useI18n();
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );
  const [mutatingGroupKey, setMutatingGroupKey] = useState<string | null>(null);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [collapsedMeals, setCollapsedMeals] = useState<
    Record<MealType, boolean>
  >({
    breakfast: false,
    lunch: false,
    dinner: false,
    snack: false,
  });

  function toggleMeal(mealType: MealType) {
    setCollapsedMeals((prev) => ({
      ...prev,
      [mealType]: !prev[mealType],
    }));
  }

  function groupStateKey(key: string) {
    return `${selectedDate}:${key}`;
  }

  function toggleGroupExpanded(key: string) {
    const stateKey = groupStateKey(key);
    setExpandedGroups((prev) => ({
      ...prev,
      [stateKey]: !prev[stateKey],
    }));
  }

  const today = todayIso();
  const isToday = selectedDate === today;
  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);
  const weekdaysShort = useMemo(() => getWeekdaysShort(lang), [lang]);

  const summaryByDate = useMemo(() => {
    const map = new Map<string, DaySummary>();
    for (const s of weekSummaries) {
      map.set(s.date, s);
    }
    return map;
  }, [weekSummaries]);

  const groupedLogs = useMemo(() => {
    const byMeal: Record<MealType, FoodLog[]> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    };
    if (dayDetail) {
      for (const log of dayDetail.logs) {
        byMeal[log.mealType].push(log);
      }
    }
    return {
      breakfast: { items: byMeal.breakfast, groups: groupFoodLogs(byMeal.breakfast) },
      lunch: { items: byMeal.lunch, groups: groupFoodLogs(byMeal.lunch) },
      dinner: { items: byMeal.dinner, groups: groupFoodLogs(byMeal.dinner) },
      snack: { items: byMeal.snack, groups: groupFoodLogs(byMeal.snack) },
    };
  }, [dayDetail]);

  async function handleConfirmDelete(id: number, group: FoodLogGroup) {
    setDeletingId(id);
    try {
      await onDeleteFood(id);
      if (group.count <= 2) {
        const stateKey = groupStateKey(group.key);
        setExpandedGroups((prev) => ({ ...prev, [stateKey]: false }));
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
        const stateKey = groupStateKey(group.key);
        setExpandedGroups((prev) => ({ ...prev, [stateKey]: false }));
      }
    } finally {
      setMutatingGroupKey(null);
    }
  }

  const summary = dayDetail?.summary;
  const hasLogs = (dayDetail?.logs.length ?? 0) > 0;
  const nextThemeLabel = t.settingsView.themes[NEXT_THEME_KEY[resolvedTheme]];

  return (
    <div className="pb-28">
      {/* Sticky Header */}
      <header className="sticky top-0 z-20 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70 px-4 safe-top pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              {t.common.appName}
            </p>
            <div className="flex items-center gap-2 mt-0.5">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                {isToday
                  ? `${t.common.today} · ${formatDateShort(selectedDate, lang)}`
                  : formatDateShort(selectedDate, lang)}
              </h1>
              {!isToday && (
                <button
                  type="button"
                  onClick={() => onSelectDate(today)}
                  className="shrink-0 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 hover:bg-emerald-200 dark:hover:bg-emerald-500/30 transition-colors"
                >
                  {t.common.today}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onAddFood}
              aria-label={t.todayView.addFoodAria}
              className="inline-flex items-center gap-1 h-9 px-3 rounded-full bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white text-xs font-bold shadow-xs shadow-emerald-500/25 transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{t.todayView.addFoodButton}</span>
            </button>

            <button
              type="button"
              onClick={onCycleTheme}
              aria-label={t.todayView.switchThemeTo(nextThemeLabel)}
              title={t.todayView.switchThemeTo(nextThemeLabel)}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {resolvedTheme === "light" && <Sun className="w-4 h-4" />}
              {resolvedTheme === "latte" && (
                <Coffee className="w-4 h-4 text-emerald-600" />
              )}
              {resolvedTheme === "matcha" && (
                <Leaf className="w-4 h-4 text-emerald-600" />
              )}
              {resolvedTheme === "lavender" && (
                <Flower2 className="w-4 h-4 text-emerald-600" />
              )}
              {resolvedTheme === "dark" && <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Weekly Calendar Strip */}
        <div className="mt-3 flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSelectDate(addDays(selectedDate, -1))}
            aria-label={t.todayView.prevWeek}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="grid grid-cols-7 gap-1 flex-1">
            {weekDates.map((dateStr, idx) => {
              const isSelected = dateStr === selectedDate;
              const isCurrentDay = dateStr === today;
              const dayNum = parseIsoDate(dateStr).getDate();
              const status = summaryByDate.get(dateStr)?.status ?? "empty";

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => onSelectDate(dateStr)}
                  className={`flex flex-col items-center py-1.5 rounded-2xl transition-all ${
                    isSelected
                      ? "bg-emerald-500 text-white shadow-sm shadow-emerald-500/30"
                      : isCurrentDay
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60"
                  }`}
                >
                  <span
                    className={`text-[10px] font-medium ${
                      isSelected
                        ? "text-emerald-50"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {weekdaysShort[idx]}
                  </span>
                  <span className="text-sm font-bold tabular-nums mt-0.5 leading-none">
                    {dayNum}
                  </span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 ${
                      isSelected
                        ? status === "empty"
                          ? "bg-white/40"
                          : "bg-white"
                        : STATUS_DOT_CLASS[status]
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onSelectDate(addDays(selectedDate, 1))}
            aria-label={t.todayView.nextWeek}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/80 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="px-4 pt-4 space-y-4">
        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Summary Card: Ring + Macros */}
        <section className="relative rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
          {summary && dayDetail && (
            <button
              type="button"
              onClick={() => setSummaryModalOpen(true)}
              aria-label={t.todayView.openFullSummary}
              title={t.todayView.openFullSummary}
              className="absolute top-3.5 right-3.5 z-10 w-8 h-8 rounded-xl flex items-center justify-center bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 text-slate-600 dark:text-slate-300 transition-all"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}
          {loading && !summary ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              {t.common.loading}
            </div>
          ) : summary ? (
            <div className="space-y-5">
              <CalorieRing
                consumed={summary.totalCalories}
                goal={summary.goal.calories}
                status={summary.status}
                targetMinPct={summary.goal.targetMinPct}
                targetMaxPct={summary.goal.targetMaxPct}
                primaryMetrics={summary.goal.primaryMetrics}
              />
              <MacroBars
                carbsG={summary.totalCarbsG}
                proteinG={summary.totalProteinG}
                fatG={summary.totalFatG}
                goal={summary.goal}
              />
            </div>
          ) : null}
        </section>

        {/* Meal-grouped Food List */}
        {!hasLogs && !loading ? (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <Camera className="w-6 h-6" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
              {t.todayView.emptyTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.todayView.emptySubtitle}
            </p>
            <button
              type="button"
              onClick={onAddFood}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] text-white text-sm font-semibold shadow-sm shadow-emerald-500/25 transition-all"
            >
              <Plus className="w-4 h-4" />
              {t.todayView.addFirstMeal}
            </button>
          </section>
        ) : (
          <section className="space-y-3">
            {MEAL_ORDER.map((mealType) => {
              const { items, groups } = groupedLogs[mealType];
              if (items.length === 0) return null;

              const MealIcon = MEAL_ICON[mealType];
              const mealCalories = items.reduce(
                (acc, item) => acc + item.calories,
                0,
              );
              const isCollapsed = collapsedMeals[mealType];
              const headerStyle = getMealHeaderStyle(mealColors[mealType]);

              return (
                <div
                  key={mealType}
                  className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleMeal(mealType)}
                    aria-expanded={!isCollapsed}
                    style={{
                      backgroundColor: headerStyle.backgroundColor,
                      color: headerStyle.color,
                    }}
                    className={`w-full flex items-center justify-between px-4 py-3 text-left transition-opacity hover:opacity-95 ${
                      isCollapsed
                        ? ""
                        : "border-b border-black/5 dark:border-white/10"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        style={{
                          backgroundColor: headerStyle.iconBg,
                          color: headerStyle.color,
                        }}
                        className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                      >
                        <MealIcon className="w-4 h-4" />
                      </span>
                      <h2 className="text-sm font-bold truncate">
                        {t.meals[mealType]}
                      </h2>
                      <span
                        style={{ color: headerStyle.mutedColor }}
                        className="text-xs font-medium shrink-0"
                      >
                        ({items.length})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-bold tabular-nums">
                        {Math.round(mealCalories).toLocaleString()}{" "}
                        {t.common.kcal}
                      </span>
                      <ChevronDown
                        style={{ color: headerStyle.mutedColor }}
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isCollapsed ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {groups.map((group) => {
                        const isStacked = group.count > 1;
                        const isExpanded =
                          isStacked &&
                          Boolean(expandedGroups[groupStateKey(group.key)]);
                        const isMutating = mutatingGroupKey === group.key;

                        return (
                          <div key={group.key}>
                            <div className="relative flex items-start gap-2.5 pl-7 pr-4 py-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                              <button
                                type="button"
                                onClick={() =>
                                  isStacked
                                    ? toggleGroupExpanded(group.key)
                                    : onEditFood(group.items[0])
                                }
                                aria-expanded={
                                  isStacked ? isExpanded : undefined
                                }
                                aria-label={
                                  isStacked
                                    ? `${group.name} · ${isExpanded ? t.todayView.hideDetails : t.todayView.showDetails}`
                                    : undefined
                                }
                                className="flex items-start gap-2.5 flex-1 min-w-0 text-left"
                              >
                                {isStacked && (
                                  <ChevronRight
                                    aria-hidden="true"
                                    className={`w-4 h-4 absolute left-2 top-1/2 -translate-y-1/2 transition-transform duration-200 ${
                                      isExpanded
                                        ? "rotate-90 text-emerald-600 dark:text-emerald-400"
                                        : "rotate-0 text-slate-400 dark:text-slate-500"
                                    }`}
                                  />
                                )}
                                <FoodThumbnail
                                  imagePath={group.representativeImagePath}
                                  alt={group.name}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                      {group.name}
                                    </p>
                                    {isStacked && (
                                      <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                        ×{group.count}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] font-medium tabular-nums">
                                    <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                      {t.common.carbsShort}{" "}
                                      {Math.round(group.totalCarbsG)}g
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300">
                                      {t.common.proteinShort}{" "}
                                      {Math.round(group.totalProteinG)}g
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300">
                                      {t.common.fatShort}{" "}
                                      {Math.round(group.totalFatG)}g
                                    </span>
                                  </div>
                                </div>
                              </button>

                              <div className="shrink-0 flex flex-col items-end gap-1.5 pt-0.5">
                                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums leading-tight">
                                  {Math.round(
                                    group.totalCalories,
                                  ).toLocaleString()}
                                  <span className="text-[10px] font-medium text-slate-400 ml-0.5">
                                    {t.common.kcal}
                                  </span>
                                </span>

                                <div className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 p-0.5">
                                  <button
                                    type="button"
                                    disabled={mutatingGroupKey !== null}
                                    onClick={() =>
                                      void handleDecreaseQty(group)
                                    }
                                    aria-label={t.todayView.decreaseQtyAria(
                                      group.name,
                                    )}
                                    className="w-6 h-6 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-rose-600 dark:hover:text-rose-400 active:scale-95 disabled:opacity-40 transition-all"
                                  >
                                    <Minus className="w-3 h-3 stroke-[2.5]" />
                                  </button>
                                  <span className="min-w-[1.5rem] px-1 text-center text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums flex items-center justify-center">
                                    {isMutating ? (
                                      <Loader2 className="w-3 h-3 animate-spin text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      group.count
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={mutatingGroupKey !== null}
                                    onClick={() =>
                                      void handleIncreaseQty(group)
                                    }
                                    aria-label={t.todayView.increaseQtyAria(
                                      group.name,
                                    )}
                                    className="w-6 h-6 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-95 disabled:opacity-40 transition-all"
                                  >
                                    <Plus className="w-3 h-3 stroke-[2.5]" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-200/60 dark:divide-slate-700/50 pl-7 pr-4">
                                {group.items.map((item, idx) => {
                                  const isConfirming =
                                    confirmDeleteId === item.id;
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
                                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 tabular-nums">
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
                                          <span className="shrink-0 text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                            {Math.round(
                                              item.calories,
                                            ).toLocaleString()}
                                            <span className="text-[10px] font-medium text-slate-400 ml-0.5">
                                              {t.common.kcal}
                                            </span>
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
                </div>
              );
            })}
          </section>
        )}
      </main>

      {summaryModalOpen && dayDetail && (
        <DailySummaryShareModal
          selectedDate={selectedDate}
          dayDetail={dayDetail}
          resolvedTheme={resolvedTheme}
          mealColors={mealColors}
          onClose={() => setSummaryModalOpen(false)}
        />
      )}
    </div>
  );
}
