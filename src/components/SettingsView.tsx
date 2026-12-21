import { useEffect, useState } from "react";
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Coffee,
  Cookie,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  Info,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Sunset,
  Target,
  UtensilsCrossed,
} from "lucide-react";
import {
  calculateTdee,
  checkAppUpdate,
  checkGeminiQuota,
  formatError,
  getGoal,
  getSettings,
  openExternalUrl,
  saveSettings,
  testGeminiConnection,
  updateGoal,
} from "../api";
import { useI18n } from "../i18n";
import {
  DEFAULT_MEAL_COLORS,
  isDefaultPrimaryMetrics,
  MEAL_ORDER,
  normalizePrimaryMetrics,
  type ActivityLevel,
  type AppSettings,
  type AppUpdateInfo,
  type DailyGoal,
  type FitnessGoal,
  type GeminiQuotaInfo,
  type Gender,
  type Language,
  type MealColors,
  type MealType,
  type PrimaryGoalMetric,
  type TdeeResult,
  type ThemeMode,
} from "../types";
import { getMealHeaderStyle, normalizeHexColor } from "../utils/color";

interface SettingsViewProps {
  settings: AppSettings | null;
  mealColors: MealColors;
  onSettingsUpdated: (next: AppSettings) => void;
  onLanguageChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onMealColorsChange: (next: MealColors) => void;
  onGoalUpdated: () => void;
}

const MEAL_ICON: Record<MealType, typeof Coffee> = {
  breakfast: Coffee,
  lunch: UtensilsCrossed,
  dinner: Sunset,
  snack: Cookie,
};

const GEMINI_MODEL_IDS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
] as const;

type AllowedGeminiModel = (typeof GEMINI_MODEL_IDS)[number];

const ACTIVITY_LEVELS: readonly ActivityLevel[] = [
  "sedentary",
  "light",
  "moderate",
  "active",
  "veryActive",
];

const FITNESS_GOALS: readonly FitnessGoal[] = ["lose", "maintain", "gain"];

const AI_STUDIO_API_KEY_URL = "https://aistudio.google.com/apikey";
const GITHUB_RELEASES_URL = "https://github.com/Apiwat-Spice/Calorust/releases";

const PRIMARY_METRICS: readonly {
  value: PrimaryGoalMetric;
  activeCls: string;
  dotCls: string;
}[] = [
  {
    value: "calories",
    activeCls: "bg-emerald-500 text-white border-emerald-500 shadow-xs",
    dotCls: "bg-emerald-500",
  },
  {
    value: "carbs",
    activeCls: "bg-amber-500 text-white border-amber-500 shadow-xs",
    dotCls: "bg-amber-500",
  },
  {
    value: "protein",
    activeCls: "bg-sky-500 text-white border-sky-500 shadow-xs",
    dotCls: "bg-sky-500",
  },
  {
    value: "fat",
    activeCls: "bg-violet-500 text-white border-violet-500 shadow-xs",
    dotCls: "bg-violet-500",
  },
];

type BannerState =
  | { kind: "idle" }
  | { kind: "success"; text: string }
  | { kind: "error"; text: string };

type QuotaState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "loaded"; info: GeminiQuotaInfo }
  | { kind: "error"; text: string };

type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "loaded"; info: AppUpdateInfo }
  | { kind: "error"; text: string };

function normalizeModel(model: string | undefined): AllowedGeminiModel {
  const found = GEMINI_MODEL_IDS.find((id) => id === model);
  return found ?? "gemini-3.5-flash-lite";
}

function gramsFromRatio(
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

function ratiosFromGoal(goal: DailyGoal): { c: number; p: number; f: number } {
  const totalKcal = goal.carbsG * 4 + goal.proteinG * 4 + goal.fatG * 9;
  if (totalKcal <= 0) return { c: 45, p: 30, f: 25 };
  const c = Math.round(((goal.carbsG * 4) / totalKcal) * 100);
  const p = Math.round(((goal.proteinG * 4) / totalKcal) * 100);
  const f = Math.max(0, 100 - c - p);
  return { c, p, f };
}

export function SettingsView({
  settings,
  mealColors,
  onSettingsUpdated,
  onLanguageChange,
  onThemeChange,
  onMealColorsChange,
  onGoalUpdated,
}: SettingsViewProps) {
  const { lang, t } = useI18n();

  // Gemini section
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState<AllowedGeminiModel>(() =>
    normalizeModel(settings?.geminiModel),
  );
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiBanner, setAiBanner] = useState<BannerState>({ kind: "idle" });
  const [quotaState, setQuotaState] = useState<QuotaState>({ kind: "idle" });
  const [copiedUsageUrl, setCopiedUsageUrl] = useState(false);

  // Collapsible card state (default open)
  const [appearanceOpen, setAppearanceOpen] = useState(true);
  const [geminiOpen, setGeminiOpen] = useState(true);
  const [goalOpen, setGoalOpen] = useState(true);
  const [updateOpen, setUpdateOpen] = useState(true);

  // App update section
  const [updateState, setUpdateState] = useState<UpdateState>({ kind: "idle" });
  const [githubTokenOpen, setGithubTokenOpen] = useState(false);
  const [githubTokenInput, setGithubTokenInput] = useState("");
  const [showGithubToken, setShowGithubToken] = useState(false);

  // Goal section
  const [goal, setGoal] = useState<DailyGoal>({
    calories: 2000,
    carbsG: 225,
    proteinG: 150,
    fatG: 56,
    targetMinPct: 90,
    targetMaxPct: 110,
    primaryMetrics: ["calories"],
  });
  const [ratioMode, setRatioMode] = useState(false);
  const [carbsPct, setCarbsPct] = useState(45);
  const [proteinPct, setProteinPct] = useState(30);
  const [fatPct, setFatPct] = useState(25);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalBanner, setGoalBanner] = useState<BannerState>({ kind: "idle" });

  // TDEE calculator
  const [tdeeOpen, setTdeeOpen] = useState(false);
  const [gender, setGender] = useState<Gender>("male");
  const [age, setAge] = useState("28");
  const [weightKg, setWeightKg] = useState("68");
  const [heightCm, setHeightCm] = useState("172");
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>("maintain");
  const [tdeeLoading, setTdeeLoading] = useState(false);
  const [tdeeResult, setTdeeResult] = useState<TdeeResult | null>(null);
  const [tdeeError, setTdeeError] = useState<string | null>(null);

  useEffect(() => {
    if (settings?.geminiModel) {
      setGeminiModel(normalizeModel(settings.geminiModel));
    }
  }, [settings?.geminiModel]);

  useEffect(() => {
    if (!copiedUsageUrl) return;
    const timer = window.setTimeout(() => setCopiedUsageUrl(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedUsageUrl]);

  useEffect(() => {
    let cancelled = false;
    getGoal()
      .then((g) => {
        if (cancelled) return;
        const normalized: DailyGoal = {
          ...g,
          primaryMetrics: normalizePrimaryMetrics(g.primaryMetrics),
        };
        setGoal(normalized);
        const ratios = ratiosFromGoal(normalized);
        setCarbsPct(ratios.c);
        setProteinPct(ratios.p);
        setFatPct(ratios.f);
      })
      .catch(() => {
        // Keep defaults
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pctSum = carbsPct + proteinPct + fatPct;

  function applyRatioToGoal(nextCal: number, c: number, p: number, f: number) {
    setGoal((prev) =>
      gramsFromRatio(
        nextCal,
        c,
        p,
        f,
        prev.targetMinPct,
        prev.targetMaxPct,
        prev.primaryMetrics,
      ),
    );
  }

  function togglePrimaryMetric(metric: PrimaryGoalMetric) {
    setGoal((prev) => {
      const current = normalizePrimaryMetrics(prev.primaryMetrics);
      const exists = current.includes(metric);
      if (exists && current.length === 1) {
        return prev;
      }
      const next = exists
        ? current.filter((m) => m !== metric)
        : [...current, metric];
      return {
        ...prev,
        primaryMetrics: normalizePrimaryMetrics(next),
      };
    });
  }

  async function handleOpenExternal(url: string) {
    try {
      await openExternalUrl(url);
    } catch {
      // Ignore if external URL opener is unavailable
    }
  }

  async function handleCheckUpdate(saveTokenFirst = false) {
    setUpdateState({ kind: "checking" });
    const trimmedToken = githubTokenInput.trim();
    const tokenOverride =
      saveTokenFirst && trimmedToken.length > 0
        ? trimmedToken
        : trimmedToken.length > 0
          ? trimmedToken
          : null;
    try {
      const info = await checkAppUpdate(tokenOverride);
      if (tokenOverride) {
        setGithubTokenInput("");
        try {
          const updated = await getSettings();
          onSettingsUpdated(updated);
        } catch {
          // Ignore refresh error; update check already succeeded
        }
      }
      setUpdateState({ kind: "loaded", info });
    } catch (err: unknown) {
      setUpdateState({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    }
  }

  async function handleSaveAi() {
    setSavingAi(true);
    setAiBanner({ kind: "idle" });
    try {
      const trimmedKey = apiKeyInput.trim();
      const updated = await saveSettings({
        geminiApiKey: trimmedKey.length > 0 ? trimmedKey : null,
        geminiModel,
        theme: null,
        language: null,
      });
      onSettingsUpdated(updated);
      setApiKeyInput("");
      setAiBanner({ kind: "success", text: t.settingsView.aiSaved });
    } catch (err: unknown) {
      setAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setSavingAi(false);
    }
  }

  async function handleTestAi() {
    setTestingAi(true);
    setAiBanner({ kind: "idle" });
    try {
      const trimmedKey = apiKeyInput.trim();
      const msg = await testGeminiConnection(
        trimmedKey.length > 0 ? trimmedKey : null,
        geminiModel,
      );
      setAiBanner({ kind: "success", text: msg });
    } catch (err: unknown) {
      setAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setTestingAi(false);
    }
  }

  async function handleCheckQuota() {
    setQuotaState({ kind: "loading" });
    setCopiedUsageUrl(false);
    try {
      const trimmedKey = apiKeyInput.trim();
      const info = await checkGeminiQuota(
        trimmedKey.length > 0 ? trimmedKey : null,
        geminiModel,
      );
      setQuotaState({ kind: "loaded", info });
    } catch (err: unknown) {
      setQuotaState({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    }
  }

  async function handleCopyUsageUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUsageUrl(true);
    } catch {
      // Clipboard API may be restricted in some webviews
    }
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    if (ratioMode && pctSum !== 100) {
      setGoalBanner({
        kind: "error",
        text: t.settingsView.ratioSumMustBe100(pctSum),
      });
      return;
    }
    if (
      goal.targetMinPct < 50 ||
      goal.targetMinPct > 100 ||
      goal.targetMaxPct < 100 ||
      goal.targetMaxPct > 200 ||
      goal.targetMinPct > goal.targetMaxPct
    ) {
      setGoalBanner({
        kind: "error",
        text: t.settingsView.targetRangeInvalid,
      });
      return;
    }

    setSavingGoal(true);
    setGoalBanner({ kind: "idle" });
    try {
      const saved = await updateGoal(goal);
      setGoal(saved);
      onGoalUpdated();
      setGoalBanner({ kind: "success", text: t.settingsView.goalSaved });
    } catch (err: unknown) {
      setGoalBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleCalculateTdee() {
    setTdeeLoading(true);
    setTdeeError(null);
    try {
      const res = await calculateTdee({
        gender,
        age: Math.max(10, Number.parseInt(age, 10) || 25),
        weightKg: Math.max(20, Number.parseFloat(weightKg) || 65),
        heightCm: Math.max(100, Number.parseFloat(heightCm) || 170),
        activity,
        fitnessGoal,
      });
      setTdeeResult(res);
    } catch (err: unknown) {
      setTdeeError(formatError(err, t.common.unknownError));
    } finally {
      setTdeeLoading(false);
    }
  }

  async function handleApplyTdee(recommended: DailyGoal) {
    const merged: DailyGoal = {
      ...recommended,
      targetMinPct: goal.targetMinPct,
      targetMaxPct: goal.targetMaxPct,
      primaryMetrics: normalizePrimaryMetrics(goal.primaryMetrics),
    };
    setGoal(merged);
    const ratios = ratiosFromGoal(merged);
    setCarbsPct(ratios.c);
    setProteinPct(ratios.p);
    setFatPct(ratios.f);
    setSavingGoal(true);
    setGoalBanner({ kind: "idle" });
    try {
      await updateGoal(merged);
      onGoalUpdated();
      setGoalBanner({
        kind: "success",
        text: t.settingsView.tdeeApplied,
      });
    } catch (err: unknown) {
      setGoalBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setSavingGoal(false);
    }
  }

  const keySourceBadge =
    settings?.apiKeySource === "settings"
      ? {
          text: t.settingsView.keyConfiguredInApp,
          cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
        }
      : settings?.apiKeySource === "env"
        ? {
            text: t.settingsView.keyFromEnv,
            cls: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
          }
        : {
            text: t.settingsView.keyNotSet,
            cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
          };

  const hasEffectiveApiKey =
    Boolean(settings?.hasApiKey) || apiKeyInput.trim().length > 0;

  const currentTheme: ThemeMode = settings?.theme ?? "system";
  const isDefaultMealColors = MEAL_ORDER.every(
    (meal) =>
      normalizeHexColor(mealColors[meal], DEFAULT_MEAL_COLORS[meal]) ===
      DEFAULT_MEAL_COLORS[meal],
  );

  return (
    <div className="pb-28">
      <header className="sticky top-0 z-20 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70 px-4 safe-top pb-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
          {t.settingsView.eyebrow}
        </p>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          {t.settingsView.title}
        </h1>
      </header>

      <main className="px-4 pt-4 space-y-4">
        {/* Language & Theme Quick Appearance Card */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-4">
          <button
            type="button"
            onClick={() => setAppearanceOpen((o) => !o)}
            aria-expanded={appearanceOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.appearanceTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.settingsView.languageSubtitle}
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                appearanceOpen ? "rotate-0" : "-rotate-90"
              }`}
            />
          </button>

          {appearanceOpen && (
            <div className="space-y-4 pt-1 border-t border-slate-100 dark:border-slate-800">
              {/* Language Switcher */}
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {t.settingsView.languageTitle}
                </h3>

                <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                  {(
                    [
                      { value: "th", label: "ไทย (TH)" },
                      { value: "en", label: "English (EN)" },
                    ] as const
                  ).map((opt) => {
                    const active = lang === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onLanguageChange(opt.value)}
                        className={`py-2 rounded-xl text-xs font-bold transition-all ${
                          active
                            ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-2.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t.settingsView.themeTitle}
            </h2>
            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  { value: "light", icon: Sun, swatch: "bg-[#f8fafc] border-[#cbd5e1]" },
                  { value: "latte", icon: Coffee, swatch: "bg-[#f7f0e6] border-[#b06437]" },
                  { value: "matcha", icon: Leaf, swatch: "bg-[#f1ebe1] border-[#44624a]" },
                  { value: "dark", icon: Moon, swatch: "bg-[#0f172a] border-[#334155]" },
                  { value: "system", icon: Monitor, swatch: "bg-gradient-to-br from-[#f8fafc] to-[#0f172a] border-[#94a3b8]" },
                ] as const
              ).map(({ value, icon: Icon, swatch }) => {
                const active = currentTheme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => onThemeChange(value)}
                    className={`flex flex-col items-center justify-center gap-1.5 py-3 px-1 rounded-2xl border text-xs font-semibold transition-all ${
                      active
                        ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div className="relative">
                      <Icon className="w-4 h-4" />
                      <span
                        className={`absolute -top-1 -right-2 w-2.5 h-2.5 rounded-full border ${swatch}`}
                        aria-hidden="true"
                      />
                    </div>
                    <span className="truncate max-w-full">
                      {t.settingsView.themes[value]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Meal Colors Section */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {t.settingsView.mealColorsTitle}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.settingsView.mealColorsSubtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isDefaultMealColors}
                onClick={() => onMealColorsChange({ ...DEFAULT_MEAL_COLORS })}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.settingsView.resetMealColors}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {MEAL_ORDER.map((meal) => {
                const MealIcon = MEAL_ICON[meal];
                const normalizedHex = normalizeHexColor(
                  mealColors[meal],
                  DEFAULT_MEAL_COLORS[meal],
                );
                const previewStyle = getMealHeaderStyle(normalizedHex);

                return (
                  <label
                    key={meal}
                    className="flex flex-col gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-emerald-400 p-2.5 cursor-pointer transition-colors"
                  >
                    <div
                      style={{
                        backgroundColor: previewStyle.backgroundColor,
                        color: previewStyle.color,
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl"
                    >
                      <span
                        style={{
                          backgroundColor: previewStyle.iconBg,
                          color: previewStyle.color,
                        }}
                        className="w-5 h-5 rounded-lg flex items-center justify-center shrink-0"
                      >
                        <MealIcon className="w-3 h-3" />
                      </span>
                      <span className="text-xs font-bold truncate">
                        {t.meals[meal]}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                        {normalizedHex}
                      </span>
                      <span
                        style={{ backgroundColor: normalizedHex }}
                        className="relative w-6 h-6 rounded-lg border border-black/15 dark:border-white/20 shadow-xs shrink-0 overflow-hidden"
                      >
                        <input
                          type="color"
                          value={normalizedHex.toLowerCase()}
                          aria-label={t.settingsView.pickMealColorAria(
                            t.meals[meal],
                          )}
                          onChange={(e) => {
                            const nextHex = normalizeHexColor(
                              e.target.value,
                              DEFAULT_MEAL_COLORS[meal],
                            );
                            onMealColorsChange({
                              ...mealColors,
                              [meal]: nextHex,
                            });
                          }}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
            </div>
          )}
        </section>

        {/* Gemini API Key Section */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
          <button
            type="button"
            onClick={() => setGeminiOpen((o) => !o)}
            aria-expanded={geminiOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.geminiKeyTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.settingsView.geminiKeySubtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${keySourceBadge.cls}`}
              >
                {keySourceBadge.text}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                  geminiOpen ? "rotate-0" : "-rotate-90"
                }`}
              />
            </div>
          </button>

          {geminiOpen && (
            <div className="space-y-3.5 pt-2 border-t border-slate-100 dark:border-slate-800">

          {settings?.hasApiKey && settings.geminiApiKeyMasked && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 font-mono">
              {t.settingsView.currentKeyPrefix} {settings.geminiApiKeyMasked}
            </div>
          )}

          <div>
            <label
              htmlFor="gemini-key-input"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              {t.settingsView.newKeyLabel}
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  id="gemini-key-input"
                  type={showKey ? "text" : "password"}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  aria-label={
                    showKey ? t.settingsView.hideKey : t.settingsView.showKey
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenExternal(AI_STUDIO_API_KEY_URL)}
                aria-label={t.settingsView.openAiStudioKey}
                title={t.settingsView.openAiStudioKey}
                className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 text-emerald-700 dark:text-emerald-300 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="gemini-model-select"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              {t.settingsView.modelLabel}
            </label>
            <select
              id="gemini-model-select"
              value={geminiModel}
              onChange={(e) => setGeminiModel(normalizeModel(e.target.value))}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {GEMINI_MODEL_IDS.map((modelId) => (
                <option key={modelId} value={modelId}>
                  {t.settingsView.models[modelId] ?? modelId}
                </option>
              ))}
            </select>
          </div>

          {aiBanner.kind !== "idle" && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                aiBanner.kind === "success"
                  ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                  : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
              }`}
            >
              {aiBanner.text}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={testingAi}
              onClick={handleTestAi}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
            >
              {testingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
              )}
              {t.settingsView.testConnection}
            </button>
            <button
              type="button"
              disabled={savingAi}
              onClick={handleSaveAi}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
            >
              {savingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {t.common.save}
            </button>
          </div>

          {hasEffectiveApiKey && (
            <button
              type="button"
              disabled={quotaState.kind === "loading"}
              onClick={handleCheckQuota}
              className="w-full flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-50 transition-colors"
            >
              {quotaState.kind === "loading" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Gauge className="w-3.5 h-3.5" />
              )}
              {quotaState.kind === "loading"
                ? t.settingsView.checkingTokens
                : t.settingsView.checkTokens}
            </button>
          )}

          {quotaState.kind === "error" && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {quotaState.text}
            </div>
          )}

          {quotaState.kind === "loaded" && (
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 p-3.5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {t.settingsView.quotaTitle}
                  </p>
                  <p className="font-bold text-slate-900 dark:text-white truncate">
                    {quotaState.info.modelDisplayName}
                  </p>
                </div>
                <span className="shrink-0 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                  {quotaState.info.model}
                </span>
              </div>

              {/* Verified Model Context Limits */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2">
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {t.settingsView.quotaInputLimit}
                  </p>
                  <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {quotaState.info.inputTokenLimit.toLocaleString()}{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      {t.settingsView.quotaTokensUnit}
                    </span>
                  </p>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2">
                  <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {t.settingsView.quotaOutputLimit}
                  </p>
                  <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {quotaState.info.outputTokenLimit.toLocaleString()}{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      {t.settingsView.quotaTokensUnit}
                    </span>
                  </p>
                </div>
              </div>

              {/* In-App Tracked Usage */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {t.settingsView.quotaTodayUsage}
                    </span>
                    <span className="text-[10px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                      {t.settingsView.quotaRequests(
                        quotaState.info.todayRequests,
                      )}
                    </span>
                  </div>
                  <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                    {quotaState.info.todayTotalTokens.toLocaleString()}{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      {t.settingsView.quotaTokensUnit}
                    </span>
                  </p>
                  <p className="text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                    {t.settingsView.quotaPromptShort}{" "}
                    {quotaState.info.todayPromptTokens.toLocaleString()} ·{" "}
                    {t.settingsView.quotaOutputShort}{" "}
                    {quotaState.info.todayOutputTokens.toLocaleString()}
                  </p>
                </div>

                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {t.settingsView.quotaAllTimeUsage}
                    </span>
                    <span className="text-[10px] font-semibold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      {t.settingsView.quotaRequests(
                        quotaState.info.totalRequests,
                      )}
                    </span>
                  </div>
                  <p className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                    {quotaState.info.totalTokens.toLocaleString()}{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      {t.settingsView.quotaTokensUnit}
                    </span>
                  </p>
                </div>
              </div>

              {/* Honest Server Remaining Quota Notice + Dashboard Link */}
              {!quotaState.info.serverRemainingSupported && (
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {t.settingsView.quotaServerNotice}
                </p>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    void handleOpenExternal(quotaState.info.usageDashboardUrl)
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 px-3 py-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {t.settingsView.openAiStudioUsage}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyUsageUrl(quotaState.info.usageDashboardUrl)
                  }
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 px-3 py-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors shrink-0"
                >
                  {copiedUsageUrl ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedUsageUrl
                      ? t.settingsView.copiedUsageUrl
                      : t.settingsView.copyUsageUrl}
                  </span>
                </button>
              </div>
            </div>
          )}
            </div>
          )}
        </section>

        {/* Daily Goal Section */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-4">
          <button
            type="button"
            onClick={() => setGoalOpen((o) => !o)}
            aria-expanded={goalOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Target className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.dailyGoalTitle}
                </h2>
                {!goalOpen && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {goal.calories.toLocaleString()} {t.common.kcal} · {goal.targetMinPct}–{goal.targetMaxPct}%
                    {!isDefaultPrimaryMetrics(goal.primaryMetrics)
                      ? ` · ${goal.primaryMetrics.map((m) => t.settingsView.primaryMetricShort[m]).join("+")}`
                      : ""}
                  </p>
                )}
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                goalOpen ? "rotate-0" : "-rotate-90"
              }`}
            />
          </button>

          {goalOpen && (
            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (!ratioMode) {
                      const ratios = ratiosFromGoal(goal);
                      setCarbsPct(ratios.c);
                      setProteinPct(ratios.p);
                      setFatPct(ratios.f);
                    }
                    setRatioMode((v) => !v);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                    ratioMode
                      ? "bg-emerald-500 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {ratioMode
                    ? t.settingsView.ratioModeActive
                    : t.settingsView.switchToRatioMode}
                </button>
              </div>

          <form onSubmit={handleSaveGoal} className="space-y-3.5">
            <div>
              <label
                htmlFor="goal-calories"
                className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1"
              >
                {t.settingsView.caloriesGoalLabel}
              </label>
              <input
                id="goal-calories"
                type="number"
                min={500}
                max={10000}
                value={goal.calories}
                onChange={(e) => {
                  const nextCal = Math.max(
                    0,
                    Number.parseInt(e.target.value, 10) || 0,
                  );
                  if (ratioMode) {
                    applyRatioToGoal(nextCal, carbsPct, proteinPct, fatPct);
                  } else {
                    setGoal((prev) => ({ ...prev, calories: nextCal }));
                  }
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-base font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {ratioMode ? (
              <div className="space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3.5">
                <div className="flex flex-wrap gap-1.5">
                  {t.settingsView.ratioPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCarbsPct(preset.c);
                        setProteinPct(preset.p);
                        setFatPct(preset.f);
                        applyRatioToGoal(
                          goal.calories,
                          preset.c,
                          preset.p,
                          preset.f,
                        );
                      }}
                      className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-emerald-400"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Carbs % */}
                <div>
                  <div className="flex justify-between text-xs mb-1 tabular-nums">
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      {t.common.carbs} {carbsPct}%
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {goal.carbsG} {t.common.gramUnit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={carbsPct}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setCarbsPct(next);
                      applyRatioToGoal(goal.calories, next, proteinPct, fatPct);
                    }}
                    className="w-full accent-amber-500"
                  />
                </div>

                {/* Protein % */}
                <div>
                  <div className="flex justify-between text-xs mb-1 tabular-nums">
                    <span className="font-semibold text-sky-600 dark:text-sky-400">
                      {t.common.protein} {proteinPct}%
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {goal.proteinG} {t.common.gramUnit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={proteinPct}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setProteinPct(next);
                      applyRatioToGoal(goal.calories, carbsPct, next, fatPct);
                    }}
                    className="w-full accent-sky-500"
                  />
                </div>

                {/* Fat % */}
                <div>
                  <div className="flex justify-between text-xs mb-1 tabular-nums">
                    <span className="font-semibold text-violet-600 dark:text-violet-400">
                      {t.common.fat} {fatPct}%
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {goal.fatG} {t.common.gramUnit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={fatPct}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setFatPct(next);
                      applyRatioToGoal(goal.calories, carbsPct, proteinPct, next);
                    }}
                    className="w-full accent-violet-500"
                  />
                </div>

                <div
                  className={`text-xs font-semibold text-right tabular-nums ${
                    pctSum === 100
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-500 dark:text-rose-400"
                  }`}
                >
                  {t.settingsView.ratioSumLabel(pctSum)}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="goal-carbs"
                    className="block text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1"
                  >
                    {t.logModal.carbsLabel}
                  </label>
                  <input
                    id="goal-carbs"
                    type="number"
                    min={0}
                    value={goal.carbsG}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        carbsG: Math.max(
                          0,
                          Number.parseInt(e.target.value, 10) || 0,
                        ),
                      }))
                    }
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="goal-protein"
                    className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1"
                  >
                    {t.logModal.proteinLabel}
                  </label>
                  <input
                    id="goal-protein"
                    type="number"
                    min={0}
                    value={goal.proteinG}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        proteinG: Math.max(
                          0,
                          Number.parseInt(e.target.value, 10) || 0,
                        ),
                      }))
                    }
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="goal-fat"
                    className="block text-xs font-semibold text-violet-600 dark:text-violet-400 mb-1"
                  >
                    {t.logModal.fatLabel}
                  </label>
                  <input
                    id="goal-fat"
                    type="number"
                    min={0}
                    value={goal.fatG}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        fatG: Math.max(
                          0,
                          Number.parseInt(e.target.value, 10) || 0,
                        ),
                      }))
                    }
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>
            )}

            {/* Primary Goal Metric Selector */}
            <div className="space-y-2">
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t.settingsView.primaryMetricTitle}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settingsView.primaryMetricHint}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {PRIMARY_METRICS.map(({ value, activeCls, dotCls }) => {
                  const active = goal.primaryMetrics.includes(value);
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => togglePrimaryMetric(value)}
                      aria-pressed={active}
                      className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-xl border text-xs font-bold transition-all ${
                        active
                          ? activeCls
                          : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {active ? (
                          <Check
                            className="w-3 h-3 stroke-[2.75]"
                            aria-hidden="true"
                          />
                        ) : (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${dotCls}`}
                            aria-hidden="true"
                          />
                        )}
                        <span>{t.settingsView.primaryMetricShort[value]}</span>
                      </span>
                      <span
                        className={`text-[10px] font-medium truncate max-w-full ${
                          active
                            ? "text-white/90"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {t.primaryMetrics[value]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* On-Target Green Range (Min / Max %) */}
            <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 p-3 space-y-2">
              <div>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {t.settingsView.targetRangeTitle}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settingsView.targetRangeHint}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="goal-target-min"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {t.settingsView.targetMinLabel}
                  </label>
                  <input
                    id="goal-target-min"
                    type="number"
                    min={50}
                    max={100}
                    value={goal.targetMinPct}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        targetMinPct: Math.max(
                          0,
                          Number.parseInt(e.target.value, 10) || 0,
                        ),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="goal-target-max"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {t.settingsView.targetMaxLabel}
                  </label>
                  <input
                    id="goal-target-max"
                    type="number"
                    min={100}
                    max={200}
                    value={goal.targetMaxPct}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        targetMaxPct: Math.max(
                          0,
                          Number.parseInt(e.target.value, 10) || 0,
                        ),
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {goalBanner.kind !== "idle" && (
              <div
                className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                  goalBanner.kind === "success"
                    ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                    : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                }`}
              >
                {goalBanner.text}
              </div>
            )}

            <button
              type="submit"
              disabled={savingGoal}
              className="w-full flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
            >
              {savingGoal ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {t.settingsView.saveGoal}
            </button>
          </form>

          {/* Collapsible TDEE Calculator */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTdeeOpen((o) => !o)}
              className="w-full flex items-center justify-between py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-emerald-500" />
                {t.settingsView.tdeeTitle}
              </span>
              {tdeeOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {tdeeOpen && (
              <div className="mt-3 space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3.5">
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "male", label: t.settingsView.male },
                      { value: "female", label: t.settingsView.female },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setGender(opt.value)}
                      className={`py-2 rounded-xl text-xs font-semibold transition-colors ${
                        gender === opt.value
                          ? "bg-emerald-500 text-white"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      {t.settingsView.ageLabel}
                    </label>
                    <input
                      type="number"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      {t.settingsView.weightLabel}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      {t.settingsView.heightLabel}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm tabular-nums text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {t.settingsView.activityLabel}
                  </label>
                  <select
                    value={activity}
                    onChange={(e) => {
                      const found = ACTIVITY_LEVELS.find(
                        (lvl) => lvl === e.target.value,
                      );
                      if (found) setActivity(found);
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {ACTIVITY_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {t.settingsView.activities[lvl]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {FITNESS_GOALS.map((goalKey) => (
                    <button
                      key={goalKey}
                      type="button"
                      onClick={() => setFitnessGoal(goalKey)}
                      className={`py-2 rounded-xl text-xs font-semibold transition-colors ${
                        fitnessGoal === goalKey
                          ? "bg-slate-900 dark:bg-emerald-500 text-white"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {t.settingsView.fitnessGoals[goalKey]}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={tdeeLoading}
                  onClick={handleCalculateTdee}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {tdeeLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Calculator className="w-3.5 h-3.5" />
                  )}
                  {t.settingsView.calculateTdee}
                </button>

                {tdeeError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {tdeeError}
                  </p>
                )}

                {tdeeResult && (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400">
                        BMR:{" "}
                        <strong className="text-slate-800 dark:text-white">
                          {Math.round(tdeeResult.bmr)}
                        </strong>{" "}
                        {t.common.kcal}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        TDEE:{" "}
                        <strong className="text-slate-800 dark:text-white">
                          {Math.round(tdeeResult.tdee)}
                        </strong>{" "}
                        {t.common.kcal}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                      {t.settingsView.recommendedPrefix}{" "}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {Math.round(tdeeResult.recommendedGoal.calories)}{" "}
                        {t.common.kcal}
                      </strong>{" "}
                      ({t.common.carbsShort}{" "}
                      {Math.round(tdeeResult.recommendedGoal.carbsG)}g ·{" "}
                      {t.common.proteinShort}{" "}
                      {Math.round(tdeeResult.recommendedGoal.proteinG)}g ·{" "}
                      {t.common.fatShort}{" "}
                      {Math.round(tdeeResult.recommendedGoal.fatG)}g)
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyTdee(tdeeResult.recommendedGoal)
                      }
                      className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white py-2 text-xs font-bold transition-colors"
                    >
                      {t.settingsView.applyGoal}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
            </div>
          )}
        </section>

        {/* App Update Section */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
          <button
            type="button"
            onClick={() => setUpdateOpen((o) => !o)}
            aria-expanded={updateOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Download className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.updateTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.settingsView.updateSubtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                v{settings?.appVersion ?? "0.1.0"}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                  updateOpen ? "rotate-0" : "-rotate-90"
                }`}
              />
            </div>
          </button>

          {updateOpen && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={updateState.kind === "checking"}
                  onClick={() => void handleCheckUpdate(false)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 px-3 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
                >
                  {updateState.kind === "checking" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {updateState.kind === "checking"
                      ? t.settingsView.checkingUpdate
                      : t.settingsView.checkUpdate}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenExternal(GITHUB_RELEASES_URL)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 py-2.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {t.settingsView.openReleases}
                  </span>
                </button>
              </div>

              {updateState.kind === "error" && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {updateState.text}
                </div>
              )}

              {updateState.kind === "loaded" &&
                updateState.info.status === "upToDate" && (
                  <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {t.settingsView.updateUpToDate(
                        updateState.info.currentVersion,
                      )}
                    </span>
                  </div>
                )}

              {updateState.kind === "loaded" &&
                updateState.info.status === "updateAvailable" && (
                  <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        {t.settingsView.updateAvailableTitle(
                          updateState.info.latestVersion ?? "",
                        )}
                      </p>
                      {updateState.info.latestVersion && (
                        <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500 text-white">
                          v{updateState.info.latestVersion}
                        </span>
                      )}
                    </div>
                    {updateState.info.releaseNotes && (
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line line-clamp-4">
                        {updateState.info.releaseNotes}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenExternal(
                          updateState.info.downloadUrl ??
                            updateState.info.releasesPageUrl,
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 px-3 text-xs font-bold shadow-xs transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.settingsView.downloadUpdate}</span>
                    </button>
                  </div>
                )}

              {updateState.kind === "loaded" &&
                updateState.info.status === "privateRepo" && (
                  <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                          {t.settingsView.updatePrivateRepoTitle}
                        </p>
                        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {t.settingsView.updatePrivateRepoHint}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenExternal(
                          updateState.info.releasesPageUrl,
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-500/40 hover:border-amber-400 py-2 px-3 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.settingsView.openGithubDownload}</span>
                    </button>
                  </div>
                )}

              {/* Optional GitHub Token Toggle for Private Repo */}
              <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setGithubTokenOpen((o) => !o)}
                  aria-expanded={githubTokenOpen}
                  className="w-full flex items-center justify-between gap-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {t.settingsView.githubTokenToggle}
                    </span>
                    {settings?.hasGithubToken && (
                      <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        {t.settingsView.githubTokenSaved}
                      </span>
                    )}
                  </span>
                  {githubTokenOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </button>

                {githubTokenOpen && (
                  <div className="mt-2 space-y-2 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3">
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {t.settingsView.githubTokenHint}
                    </p>
                    <div className="relative">
                      <input
                        id="github-token-input"
                        type={showGithubToken ? "text" : "password"}
                        value={githubTokenInput}
                        onChange={(e) => setGithubTokenInput(e.target.value)}
                        placeholder={t.settingsView.githubTokenPlaceholder}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-9 py-2 text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowGithubToken((s) => !s)}
                        aria-label={
                          showGithubToken
                            ? t.settingsView.hideKey
                            : t.settingsView.showKey
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showGithubToken ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={
                        updateState.kind === "checking" ||
                        githubTokenInput.trim().length === 0
                      }
                      onClick={() => void handleCheckUpdate(true)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white py-2 text-xs font-semibold disabled:opacity-40 transition-colors"
                    >
                      {updateState.kind === "checking" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{t.settingsView.saveAndCheckUpdate}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
