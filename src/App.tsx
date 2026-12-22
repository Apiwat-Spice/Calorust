import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  Camera,
  Flame,
  Settings,
} from "lucide-react";
import {
  deleteFoodLog,
  formatError,
  getDayDetail,
  getRangeSummaries,
  getSettings,
  saveFoodLog,
  saveSettings,
} from "./api";
import { CalendarView } from "./components/CalendarView";
import { CameraTabView } from "./components/CameraTabView";
import {
  LogFoodModal,
  type InitialPhotoPayload,
} from "./components/LogFoodModal";
import { PresetsView } from "./components/PresetsView";
import { SettingsView } from "./components/SettingsView";
import { TodayView } from "./components/TodayView";
import {
  isOnboardingCompleted,
  WelcomeOnboarding,
} from "./components/WelcomeOnboarding";
import { I18nProvider, useI18n } from "./i18n";
import {
  DEFAULT_MEAL_COLORS,
  type ActiveTab,
  type AppSettings,
  type DayDetail,
  type DaySummary,
  type FoodLog,
  type Language,
  type MealColors,
  type ResolvedTheme,
  type ThemeMode,
} from "./types";
import { getWeekDates, todayIso } from "./utils/date";
import {
  checkAndFireScheduledNotifications,
  loadNotificationSettings,
  saveNotificationSettings,
  syncAndroidNotificationSchedule,
  touchLastActiveTimestamp,
  type NotificationSettings,
} from "./utils/notifications";

type ModalState =
  | { kind: "closed" }
  | {
      kind: "create";
      date: string;
      initialPhoto?: InitialPhotoPayload;
      initialManualNote?: string;
    }
  | { kind: "edit"; log: FoodLog };

function resolveTheme(theme: ThemeMode): ResolvedTheme {
  if (theme === "latte") return "latte";
  if (theme === "matcha") return "matcha";
  if (theme === "lavender") return "lavender";
  if (theme === "dark") return "dark";
  if (theme === "light") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyThemeClasses(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("latte", resolved === "latte");
  root.classList.toggle("matcha", resolved === "matcha");
  root.classList.toggle("lavender", resolved === "lavender");
}

function nextCycleTheme(current: ResolvedTheme): ThemeMode {
  if (current === "light") return "latte";
  if (current === "latte") return "matcha";
  if (current === "matcha") return "lavender";
  if (current === "lavender") return "dark";
  return "light";
}

interface AppShellProps {
  settings: AppSettings | null;
  resolvedTheme: ResolvedTheme;
  mealColors: MealColors;
  onSettingsUpdated: (next: AppSettings) => void;
  onLanguageChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onMealColorsChange: (next: MealColors) => void;
  onCycleTheme: () => void;
}

function AppShell({
  settings,
  resolvedTheme,
  mealColors,
  onSettingsUpdated,
  onLanguageChange,
  onThemeChange,
  onMealColorsChange,
  onCycleTheme,
}: AppShellProps) {
  const { lang, t } = useI18n();
  const [activeTab, setActiveTab] = useState<ActiveTab>("today");
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIso());

  const [dayDetail, setDayDetail] = useState<DayDetail | null>(null);
  const [weekSummaries, setWeekSummaries] = useState<DaySummary[]>([]);
  const [loadingDay, setLoadingDay] = useState(true);
  const [dayError, setDayError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [modal, setModal] = useState<ModalState>({ kind: "closed" });
  const [apiKeyAlertDismissed, setApiKeyAlertDismissed] = useState(false);
  const [welcomeMode, setWelcomeMode] = useState<"closed" | "firstRun" | "debug">(
    () => (isOnboardingCompleted() ? "closed" : "firstRun"),
  );
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettings>(() => loadNotificationSettings());

  function handleNotificationSettingsChange(next: NotificationSettings) {
    setNotificationSettings(next);
    saveNotificationSettings(next);
  }

  useEffect(() => {
    touchLastActiveTimestamp();
  }, [refreshKey]);

  useEffect(() => {
    const today = todayIso();
    const todayDetail =
      dayDetail && dayDetail.summary.date === today ? dayDetail : null;

    if (todayDetail) {
      syncAndroidNotificationSchedule(notificationSettings, todayDetail, lang);
      void checkAndFireScheduledNotifications(
        notificationSettings,
        todayDetail,
        lang,
      );
    } else if (notificationSettings.enabled) {
      void getDayDetail(today)
        .then((fresh) => {
          syncAndroidNotificationSchedule(notificationSettings, fresh, lang);
          void checkAndFireScheduledNotifications(
            notificationSettings,
            fresh,
            lang,
          );
        })
        .catch(() => {
          syncAndroidNotificationSchedule(notificationSettings, null, lang);
        });
    } else {
      syncAndroidNotificationSchedule(notificationSettings, null, lang);
    }

    if (!notificationSettings.enabled) return;
    const timer = window.setInterval(() => {
      void getDayDetail(todayIso())
        .then((fresh) =>
          checkAndFireScheduledNotifications(notificationSettings, fresh, lang),
        )
        .catch(() => {
          // Ignore polling error
        });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [notificationSettings, dayDetail, lang]);

  const showApiKeyAlert =
    settings !== null && !settings.hasApiKey && !apiKeyAlertDismissed;

  const loadDayData = useCallback(
    async (date: string) => {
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
        setDayError(formatError(err, t.common.unknownError));
      } finally {
        setLoadingDay(false);
      }
    },
    [t.common.unknownError],
  );

  useEffect(() => {
    void loadDayData(selectedDate);
  }, [selectedDate, refreshKey, loadDayData]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  function handleGoalUpdated() {
    triggerRefresh();
    void getSettings()
      .then((next) => onSettingsUpdated(next))
      .catch(() => {
        // Keep current settings if refresh fails
      });
  }

  async function handleDeleteFood(id: number) {
    await deleteFoodLog(id);
    triggerRefresh();
  }

  async function handleDuplicateFood(log: FoodLog) {
    await saveFoodLog({
      id: null,
      date: log.date,
      mealType: log.mealType,
      name: log.name,
      calories: log.calories,
      carbsG: log.carbsG,
      proteinG: log.proteinG,
      fatG: log.fatG,
      note: log.note,
      imageBase64: null,
      keepExistingImage: true,
      existingImagePath: log.imagePath,
      presetCategoryId: null,
      presetIcon: null,
    });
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
            resolvedTheme={resolvedTheme}
            mealColors={mealColors}
            onCycleTheme={onCycleTheme}
            onAddFood={() => setModal({ kind: "create", date: selectedDate })}
            onEditFood={(log) => setModal({ kind: "edit", log })}
            onDeleteFood={handleDeleteFood}
            onDuplicateFood={handleDuplicateFood}
          />
        )}

        {activeTab === "calendar" && (
          <CalendarView
            selectedDate={selectedDate}
            refreshKey={refreshKey}
            mealColors={mealColors}
            onJumpToDate={(date) => {
              setSelectedDate(date);
              setActiveTab("today");
            }}
            onAddFoodForDate={(date) => {
              setSelectedDate(date);
              setModal({ kind: "create", date });
            }}
            onEditFood={(log) => setModal({ kind: "edit", log })}
            onDeleteFood={handleDeleteFood}
            onDuplicateFood={handleDuplicateFood}
          />
        )}

        {activeTab === "camera" && (
          <CameraTabView
            selectedDate={selectedDate}
            onCapturedPhoto={(imageDataUrl, note) => {
              setActiveTab("today");
              setModal({
                kind: "create",
                date: selectedDate,
                initialPhoto: { imageDataUrl, hint: note },
              });
            }}
            onManualEntry={(note) => {
              setActiveTab("today");
              setModal({
                kind: "create",
                date: selectedDate,
                initialManualNote: note,
              });
            }}
          />
        )}

        {activeTab === "presets" && (
          <PresetsView
            selectedDate={selectedDate}
            refreshKey={refreshKey}
            onPresetLogged={() => {
              triggerRefresh();
            }}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            mealColors={mealColors}
            notificationSettings={notificationSettings}
            showApiKeyAlert={showApiKeyAlert}
            onDismissApiKeyAlert={() => setApiKeyAlertDismissed(true)}
            onSettingsUpdated={onSettingsUpdated}
            onLanguageChange={onLanguageChange}
            onThemeChange={onThemeChange}
            onMealColorsChange={onMealColorsChange}
            onNotificationSettingsChange={handleNotificationSettingsChange}
            onGoalUpdated={handleGoalUpdated}
            onResetToWelcome={() => {
              setActiveTab("today");
              setWelcomeMode("firstRun");
            }}
          />
        )}

        {/* 5-Tab Bottom Navigation with Elevated Center Camera Button */}
        <nav
          aria-label={t.nav.ariaLabel}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 safe-bottom"
        >
          <div className="grid grid-cols-5 items-end pt-1.5 pb-1 px-1">
            {(
              [
                { id: "today", label: t.nav.today, icon: Flame },
                { id: "calendar", label: t.nav.calendar, icon: CalendarDays },
                { id: "camera", label: t.nav.camera, icon: Camera },
                { id: "presets", label: t.nav.presets, icon: BookOpen },
                { id: "settings", label: t.nav.settings, icon: Settings },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;

              if (id === "camera") {
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab("camera")}
                    aria-label={label}
                    className="flex flex-col items-center justify-center -mt-5 pb-0.5 group"
                  >
                    <span
                      className={`w-13 h-13 rounded-full flex items-center justify-center text-white shadow-lg transition-all active:scale-95 ${
                        active
                          ? "bg-emerald-600 ring-4 ring-emerald-500/25 shadow-emerald-600/40"
                          : "bg-emerald-500 group-hover:bg-emerald-600 shadow-emerald-500/35"
                      }`}
                    >
                      <Icon className="w-6 h-6 stroke-[2.2]" />
                    </span>
                    <span
                      className={`text-[10px] font-semibold mt-1 ${
                        active
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {label}
                    </span>
                  </button>
                );
              }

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
                  <span className="relative inline-flex">
                    <Icon
                      className={`w-5 h-5 ${active ? "stroke-[2.4]" : "stroke-[1.8]"}`}
                    />
                    {id === "settings" && showApiKeyAlert && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -right-2 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs"
                      >
                        !
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] font-semibold truncate max-w-full px-0.5">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {modal.kind !== "closed" && (
          <LogFoodModal
            date={modal.kind === "create" ? modal.date : modal.log.date}
            editingLog={modal.kind === "edit" ? modal.log : null}
            initialPhoto={
              modal.kind === "create" ? (modal.initialPhoto ?? null) : null
            }
            initialManualNote={
              modal.kind === "create" ? (modal.initialManualNote ?? null) : null
            }
            onClose={() => setModal({ kind: "closed" })}
            onSaved={() => {
              setModal({ kind: "closed" });
              triggerRefresh();
            }}
          />
        )}

        {welcomeMode !== "closed" && (
          <WelcomeOnboarding
            settings={settings}
            isDebug={welcomeMode === "debug"}
            onSettingsUpdated={onSettingsUpdated}
            onLanguageChange={onLanguageChange}
            onThemeChange={onThemeChange}
            onGoalUpdated={handleGoalUpdated}
            onComplete={() => {
              setWelcomeMode("closed");
              triggerRefresh();
            }}
          />
        )}
      </div>
    </div>
  );
}

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [themeOverride, setThemeOverride] = useState<ThemeMode | null>(null);
  const [langOverride, setLangOverride] = useState<Language | null>(null);
  const [mealColorsOverride, setMealColorsOverride] =
    useState<MealColors | null>(null);
  const mealColorSaveTimerRef = useRef<number | null>(null);
  const mealColorSeqRef = useRef(0);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveTheme("system"),
  );

  // Load settings on mount
  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((s) => {
        if (!cancelled) {
          setSettings(s);
          setThemeOverride(null);
          setLangOverride(null);
          setMealColorsOverride(null);
        }
      })
      .catch(() => {
        // Fallback to defaults if backend unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (mealColorSaveTimerRef.current !== null) {
        window.clearTimeout(mealColorSaveTimerRef.current);
      }
    };
  }, []);

  const themeMode: ThemeMode = themeOverride ?? settings?.theme ?? "system";
  const language: Language = langOverride ?? settings?.language ?? "th";
  const mealColors: MealColors = mealColorsOverride ?? {
    ...DEFAULT_MEAL_COLORS,
    ...settings?.mealColors,
  };

  // Sync HTML classes (`dark` / `latte`) & `lang` attribute
  useEffect(() => {
    const apply = () => {
      const nextResolved = resolveTheme(themeMode);
      setResolvedTheme(nextResolved);
      applyThemeClasses(nextResolved);
    };
    apply();

    if (themeMode !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [themeMode]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  async function handleThemeChange(nextTheme: ThemeMode) {
    setThemeOverride(nextTheme);
    const nextResolved = resolveTheme(nextTheme);
    setResolvedTheme(nextResolved);
    applyThemeClasses(nextResolved);
    try {
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: nextTheme,
        language: null,
      });
      setSettings(updated);
      setThemeOverride(null);
    } catch {
      // Keep optimistic theme override
    }
  }

  function handleCycleTheme() {
    void handleThemeChange(nextCycleTheme(resolvedTheme));
  }

  async function handleLanguageChange(nextLanguage: Language) {
    setLangOverride(nextLanguage);
    try {
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: null,
        language: nextLanguage,
      });
      setSettings(updated);
      setLangOverride(null);
    } catch {
      // Keep optimistic language override
    }
  }

  function handleMealColorsChange(nextColors: MealColors) {
    setMealColorsOverride(nextColors);
    if (mealColorSaveTimerRef.current !== null) {
      window.clearTimeout(mealColorSaveTimerRef.current);
    }
    const seq = ++mealColorSeqRef.current;
    mealColorSaveTimerRef.current = window.setTimeout(() => {
      mealColorSaveTimerRef.current = null;
      void saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: null,
        language: null,
        mealColors: nextColors,
      })
        .then((updated) => {
          if (mealColorSeqRef.current !== seq) return;
          setSettings(updated);
          setMealColorsOverride(null);
        })
        .catch(() => {
          // Keep optimistic mealColors override
        });
    }, 200);
  }

  return (
    <I18nProvider language={language}>
      <AppShell
        settings={
          settings
            ? {
                ...settings,
                theme: themeMode,
                language,
                mealColors,
              }
            : null
        }
        resolvedTheme={resolvedTheme}
        mealColors={mealColors}
        onSettingsUpdated={(next) => {
          setSettings(next);
          setThemeOverride(null);
          setLangOverride(null);
          setMealColorsOverride(null);
        }}
        onLanguageChange={handleLanguageChange}
        onThemeChange={handleThemeChange}
        onMealColorsChange={handleMealColorsChange}
        onCycleTheme={handleCycleTheme}
      />
    </I18nProvider>
  );
}

export default App;
