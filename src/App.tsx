import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Camera, Flame, Plus, Settings } from "lucide-react";
import {
  deleteFoodLog,
  formatError,
  getDayDetail,
  getRangeSummaries,
  getSettings,
  saveSettings,
} from "./api";
import { CalendarView } from "./components/CalendarView";
import { LogFoodModal } from "./components/LogFoodModal";
import { SettingsView } from "./components/SettingsView";
import { TodayView } from "./components/TodayView";
import type {
  ActiveTab,
  AppSettings,
  DayDetail,
  DaySummary,
  FoodLog,
  ThemeMode,
} from "./types";
import { getWeekDates, todayIso } from "./utils/date";

type ModalState =
  | { kind: "closed" }
  | { kind: "create"; date: string }
  | { kind: "edit"; log: FoodLog };

function resolveIsDark(theme: ThemeMode): boolean {
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("today");
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIso());
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => resolveIsDark("system"));

  const [dayDetail, setDayDetail] = useState<DayDetail | null>(null);
  const [weekSummaries, setWeekSummaries] = useState<DaySummary[]>([]);
  const [loadingDay, setLoadingDay] = useState(true);
  const [dayError, setDayError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [modal, setModal] = useState<ModalState>({ kind: "closed" });

  // Load settings on mount
  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((s) => {
        if (!cancelled) setSettings(s);
      })
      .catch(() => {
        // Fallback to default system theme if backend unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync HTML dark class with theme setting & system preference
  const themeMode: ThemeMode = settings?.theme ?? "system";
  useEffect(() => {
    const apply = () => {
      const dark = resolveIsDark(themeMode);
      setIsDark(dark);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();

    if (themeMode !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [themeMode]);

  // Load selected day detail + weekly strip summaries
  const loadDayData = useCallback(async (date: string) => {
    setLoadingDay(true);
    setDayError(null);
    const weekDates = getWeekDates(date);
    try {
      const [detail, summaries] = await Promise.all([
        getDayDetail(date),
        getRangeSummaries(weekDates[0], weekDates[weekDates.length - 1]),
      ]);
      setDayDetail(detail);
      setWeekSummaries(summaries);
    } catch (err: unknown) {
      setDayError(formatError(err));
    } finally {
      setLoadingDay(false);
    }
  }, []);

  useEffect(() => {
    void loadDayData(selectedDate);
  }, [selectedDate, refreshKey, loadDayData]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  async function handleToggleTheme() {
    const nextTheme: ThemeMode = isDark ? "light" : "dark";
    setIsDark(!isDark);
    document.documentElement.classList.toggle("dark", !isDark);
    try {
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: nextTheme,
      });
      setSettings(updated);
    } catch {
      // Keep local toggle even if save fails
    }
  }

  async function handleDeleteFood(id: number) {
    await deleteFoodLog(id);
    triggerRefresh();
  }

  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-slate-950 flex justify-center">
      <div className="relative w-full max-w-md min-h-dvh bg-slate-50 dark:bg-slate-950 sm:border-x sm:border-slate-200/80 sm:dark:border-slate-800/80 shadow-sm">
        {activeTab === "today" && (
          <TodayView
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            dayDetail={dayDetail}
            weekSummaries={weekSummaries}
            loading={loadingDay}
            error={dayError}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
            onAddFood={() => setModal({ kind: "create", date: selectedDate })}
            onEditFood={(log) => setModal({ kind: "edit", log })}
            onDeleteFood={handleDeleteFood}
          />
        )}

        {activeTab === "calendar" && (
          <CalendarView
            selectedDate={selectedDate}
            refreshKey={refreshKey}
            onJumpToDate={(date) => {
              setSelectedDate(date);
              setActiveTab("today");
            }}
            onAddFoodForDate={(date) => {
              setSelectedDate(date);
              setModal({ kind: "create", date });
            }}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            onSettingsUpdated={setSettings}
            onGoalUpdated={triggerRefresh}
          />
        )}

        {/* Floating Add Button */}
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 w-full max-w-md pointer-events-none z-30 px-4 flex justify-end">
          <button
            type="button"
            onClick={() => setModal({ kind: "create", date: selectedDate })}
            aria-label="เพิ่มรายการอาหาร"
            className="pointer-events-auto flex items-center gap-1.5 h-14 px-5 rounded-full bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white shadow-lg shadow-emerald-500/35 transition-all"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
            <Camera className="w-5 h-5" />
          </button>
        </div>

        {/* Bottom Navigation */}
        <nav
          aria-label="เมนูหลัก"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 safe-bottom"
        >
          <div className="grid grid-cols-3 pt-2 pb-1 px-2">
            {(
              [
                { id: "today", label: "วันนี้", icon: Flame },
                { id: "calendar", label: "ปฏิทิน", icon: CalendarDays },
                { id: "settings", label: "ตั้งค่า", icon: Settings },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-colors ${
                    active
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${active ? "stroke-[2.4]" : "stroke-[1.8]"}`}
                  />
                  <span className="text-[11px] font-semibold">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {modal.kind !== "closed" && (
          <LogFoodModal
            date={modal.kind === "create" ? modal.date : modal.log.date}
            editingLog={modal.kind === "edit" ? modal.log : null}
            onClose={() => setModal({ kind: "closed" })}
            onSaved={() => {
              setModal({ kind: "closed" });
              triggerRefresh();
            }}
          />
        )}
      </div>
    </div>
  );
}

export default App;
