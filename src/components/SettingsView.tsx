import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Coffee,
  Cookie,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Flower2,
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
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  calculateTdee,
  checkAppUpdate,
  checkGeminiQuota,
  clearAppData,
  exportCsvData,
  formatError,
  getDayDetail,
  getGoal,
  getSettings,
  openExternalUrl,
  saveSettings,
  testGeminiConnection,
  updateGoal,
  type ClearDataScope,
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
  type ExportCaloriesRange,
  type FitnessGoal,
  type GeminiQuotaInfo,
  type Gender,
  type Language,
  type MealColors,
  type MealType,
  type OtherAiProvider,
  type PrimaryGoalMetric,
  type TdeeResult,
  type ThemeMode,
} from "../types";
import { getMealHeaderStyle, normalizeHexColor } from "../utils/color";
import {
  formatMonthYear,
  getWeekDates,
  parseIsoDate,
  todayIso,
} from "../utils/date";
import {
  buildDeficitSummary,
  clearNotificationSettingsStorage,
  DEFAULT_NOTIFICATION_SETTINGS,
  requestOsNotificationPermission,
  sendOsNotification,
  type NotificationSettings,
} from "../utils/notifications";
import {
  gramsFromRatio,
  ratiosFromGoal,
  RatioSliderRow,
} from "./RatioSliderRow";
import { clearOnboardingCompleted } from "./WelcomeOnboarding";

interface SettingsViewProps {
  settings: AppSettings | null;
  mealColors: MealColors;
  notificationSettings: NotificationSettings;
  showApiKeyAlert: boolean;
  onDismissApiKeyAlert: () => void;
  onSettingsUpdated: (next: AppSettings) => void;
  onLanguageChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onMealColorsChange: (next: MealColors) => void;
  onNotificationSettingsChange: (next: NotificationSettings) => void;
  onGoalUpdated: () => void;
  onResetToWelcome: () => void;
}

function formatExportRangeDetail(
  range: ExportCaloriesRange,
  lang: Language,
): string {
  const now = new Date();
  const displayYear = (y: number) => (lang === "en" ? y : y + 543);
  if (range === "year") {
    return String(displayYear(now.getFullYear()));
  }
  if (range === "month") {
    return formatMonthYear(now.getFullYear(), now.getMonth() + 1, lang);
  }
  if (range === "week") {
    const week = getWeekDates(todayIso());
    const fmt = (iso: string) => {
      const d = parseIsoDate(iso);
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      return `${dd}/${mm}/${displayYear(d.getFullYear())}`;
    };
    return `${fmt(week[0])}-${fmt(week[6])}`;
  }
  return "";
}

function ToggleSwitch({
  checked,
  disabled = false,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-40 ${
        checked
          ? "bg-emerald-500"
          : "bg-slate-300 dark:bg-slate-700"
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-5.5" : "translate-x-1"
        }`}
      />
    </button>
  );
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

interface OtherProviderConfig {
  id: OtherAiProvider;
  label: string;
  keyPlaceholder: string;
  keyUrl?: string;
  defaultModel: string;
  suggestedModels: readonly string[];
  needsBaseUrl?: boolean;
}

const OTHER_AI_PROVIDERS: readonly OtherProviderConfig[] = [
  {
    id: "openai",
    label: "OpenAI",
    keyPlaceholder: "sk-...",
    keyUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyPlaceholder: "sk-or-v1-...",
    keyUrl: "https://openrouter.ai/keys",
    defaultModel: "google/gemini-2.0-flash-exp:free",
    suggestedModels: [
      "google/gemini-2.0-flash-exp:free",
      "openai/gpt-4o-mini",
      "anthropic/claude-3.5-haiku",
    ],
  },
  {
    id: "anthropic",
    label: "Claude",
    keyPlaceholder: "sk-ant-...",
    keyUrl: "https://console.anthropic.com/settings/keys",
    defaultModel: "claude-3-5-haiku-latest",
    suggestedModels: ["claude-3-5-haiku-latest", "claude-sonnet-4-5"],
  },
  {
    id: "groq",
    label: "Groq",
    keyPlaceholder: "gsk_...",
    keyUrl: "https://console.groq.com/keys",
    defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    suggestedModels: [
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "llama-3.2-11b-vision-preview",
    ],
  },
  {
    id: "custom",
    label: "Custom",
    keyPlaceholder: "sk-... (optional)",
    defaultModel: "llava",
    suggestedModels: ["llava", "qwen2.5vl:7b", "gpt-4o-mini"],
    needsBaseUrl: true,
  },
];

function getOtherProviderConfig(id: OtherAiProvider): OtherProviderConfig {
  return (
    OTHER_AI_PROVIDERS.find((p) => p.id === id) ?? OTHER_AI_PROVIDERS[0]
  );
}

function isOtherProvider(val: string | undefined): val is OtherAiProvider {
  return OTHER_AI_PROVIDERS.some((p) => p.id === val);
}

const ACTIVITY_LEVELS: readonly ActivityLevel[] = [
  "sedentary",
  "light",
  "moderate",
  "active",
  "veryActive",
];

const FITNESS_GOALS: readonly FitnessGoal[] = ["lose", "maintain", "gain"];

const AI_STUDIO_API_KEY_URL = "https://aistudio.google.com/api-keys";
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

interface GoalInputStrings {
  calories: string;
  carbsG: string;
  proteinG: string;
  fatG: string;
  targetMinPct: string;
  targetMaxPct: string;
}

function goalToInputStrings(g: DailyGoal): GoalInputStrings {
  return {
    calories: String(g.calories),
    carbsG: String(g.carbsG),
    proteinG: String(g.proteinG),
    fatG: String(g.fatG),
    targetMinPct: g.targetMinPct > 0 ? String(g.targetMinPct) : "",
    targetMaxPct: g.targetMaxPct > 0 ? String(g.targetMaxPct) : "",
  };
}

export function SettingsView({
  settings,
  mealColors,
  notificationSettings,
  showApiKeyAlert,
  onDismissApiKeyAlert,
  onSettingsUpdated,
  onLanguageChange,
  onThemeChange,
  onMealColorsChange,
  onNotificationSettingsChange,
  onGoalUpdated,
  onResetToWelcome,
}: SettingsViewProps) {
  const { lang, t } = useI18n();

  // Gemini section
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState<AllowedGeminiModel>(() =>
    normalizeModel(settings?.geminiModel),
  );
  const [savingAi, setSavingAi] = useState(false);
  const [deletingApiKey, setDeletingApiKey] = useState(false);
  const [confirmDeleteApiKey, setConfirmDeleteApiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiBanner, setAiBanner] = useState<BannerState>({ kind: "idle" });
  const [quotaState, setQuotaState] = useState<QuotaState>({ kind: "idle" });
  const [copiedUsageUrl, setCopiedUsageUrl] = useState(false);

  // Other AI Model section
  const [otherModelOpen, setOtherModelOpen] = useState(
    () => Boolean(settings?.aiProvider && settings.aiProvider !== "gemini"),
  );
  const [otherProvider, setOtherProvider] = useState<OtherAiProvider>(() =>
    isOtherProvider(settings?.aiProvider) ? settings.aiProvider : "openai",
  );
  const [otherApiKeyInput, setOtherApiKeyInput] = useState("");
  const [showOtherKey, setShowOtherKey] = useState(false);
  const [otherModelInput, setOtherModelInput] = useState(() =>
    settings?.otherModel?.trim()
      ? settings.otherModel
      : getOtherProviderConfig(
          isOtherProvider(settings?.aiProvider) ? settings.aiProvider : "openai",
        ).defaultModel,
  );
  const [otherBaseUrlInput, setOtherBaseUrlInput] = useState(
    () => settings?.otherBaseUrl ?? "",
  );
  const [savingOtherAi, setSavingOtherAi] = useState(false);
  const [testingOtherAi, setTestingOtherAi] = useState(false);
  const [deletingOtherKey, setDeletingOtherKey] = useState(false);
  const [confirmDeleteOtherKey, setConfirmDeleteOtherKey] = useState(false);
  const [otherAiBanner, setOtherAiBanner] = useState<BannerState>({
    kind: "idle",
  });

  // Collapsible card state: default closed, except unconfigured AI / Daily Goal
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [geminiOpen, setGeminiOpen] = useState(() =>
    Boolean(settings && !settings.hasApiKey),
  );
  const [aiTipOpen, setAiTipOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(() =>
    Boolean(settings && !settings.hasDailyGoal),
  );
  const [notifOpen, setNotifOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [clearDataOpen, setClearDataOpen] = useState(false);
  const [syncedInitialOpen, setSyncedInitialOpen] = useState(() =>
    Boolean(settings),
  );
  const [testingNotif, setTestingNotif] = useState(false);
  const [notifBanner, setNotifBanner] = useState<BannerState>({ kind: "idle" });
  const [exportRange, setExportRange] = useState<ExportCaloriesRange>("all");
  const [exportingKind, setExportingKind] = useState<
    "calories" | "presets" | null
  >(null);
  const [exportBanner, setExportBanner] = useState<BannerState>({
    kind: "idle",
  });

  // Clear data section & confirmation popup
  const [pendingClearScope, setPendingClearScope] =
    useState<ClearDataScope | null>(null);
  const [clearingData, setClearingData] = useState(false);
  const [clearDataBanner, setClearDataBanner] = useState<BannerState>({
    kind: "idle",
  });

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
  const [goalInputs, setGoalInputs] = useState<GoalInputStrings>(() =>
    goalToInputStrings({
      calories: 2000,
      carbsG: 225,
      proteinG: 150,
      fatG: 56,
      targetMinPct: 90,
      targetMaxPct: 110,
      primaryMetrics: ["calories"],
    }),
  );
  const [ratioMode, setRatioMode] = useState(false);
  const [noMinTarget, setNoMinTarget] = useState(false);
  const [noMaxTarget, setNoMaxTarget] = useState(false);
  const [lastMinPct, setLastMinPct] = useState(90);
  const [lastMaxPct, setLastMaxPct] = useState(110);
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
    if (!settings || syncedInitialOpen) return;
    setGeminiOpen(!settings.hasApiKey);
    setGoalOpen(!settings.hasDailyGoal);
    setSyncedInitialOpen(true);
  }, [settings, syncedInitialOpen]);

  useEffect(() => {
    if (settings?.geminiModel) {
      setGeminiModel(normalizeModel(settings.geminiModel));
    }
  }, [settings?.geminiModel]);

  useEffect(() => {
    if (!settings) return;
    if (isOtherProvider(settings.aiProvider)) {
      setOtherProvider(settings.aiProvider);
      setOtherModelOpen(true);
    }
    if (settings.otherModel) {
      setOtherModelInput(settings.otherModel);
    }
    if (settings.otherBaseUrl !== undefined) {
      setOtherBaseUrlInput(settings.otherBaseUrl);
    }
  }, [settings?.aiProvider, settings?.otherModel, settings?.otherBaseUrl]);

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
        setGoalInputs(goalToInputStrings(normalized));
        setNoMinTarget(normalized.targetMinPct === 0);
        setNoMaxTarget(normalized.targetMaxPct === 0);
        if (normalized.targetMinPct > 0) setLastMinPct(normalized.targetMinPct);
        if (normalized.targetMaxPct > 0) setLastMaxPct(normalized.targetMaxPct);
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

  function applyRatioToGoal(
    nextCal: number,
    c: number,
    p: number,
    f: number,
    preserveCaloriesText = false,
  ) {
    setGoal((prev) => {
      const next = gramsFromRatio(
        nextCal,
        c,
        p,
        f,
        prev.targetMinPct,
        prev.targetMaxPct,
        prev.primaryMetrics,
      );
      setGoalInputs((prevInputs) => ({
        ...prevInputs,
        calories: preserveCaloriesText
          ? prevInputs.calories
          : String(next.calories),
        carbsG: String(next.carbsG),
        proteinG: String(next.proteinG),
        fatG: String(next.fatG),
      }));
      return next;
    });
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
        aiProvider: "gemini",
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

  async function handleDeleteApiKey() {
    setDeletingApiKey(true);
    setAiBanner({ kind: "idle" });
    try {
      const updated = await saveSettings({
        geminiApiKey: "",
        geminiModel: null,
        theme: null,
        language: null,
      });
      onSettingsUpdated(updated);
      setApiKeyInput("");
      setConfirmDeleteApiKey(false);
      setQuotaState({ kind: "idle" });
      setAiBanner({ kind: "success", text: t.settingsView.aiKeyDeleted });
    } catch (err: unknown) {
      setAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setDeletingApiKey(false);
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
        "gemini",
        null,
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

  function handleSelectOtherProvider(next: OtherAiProvider) {
    const prevCfg = getOtherProviderConfig(otherProvider);
    const nextCfg = getOtherProviderConfig(next);
    setOtherProvider(next);
    setOtherAiBanner({ kind: "idle" });
    const currentModel = otherModelInput.trim();
    if (
      currentModel.length === 0 ||
      prevCfg.suggestedModels.includes(currentModel)
    ) {
      setOtherModelInput(nextCfg.defaultModel);
    }
  }

  async function handleSaveOtherAi() {
    setSavingOtherAi(true);
    setOtherAiBanner({ kind: "idle" });
    try {
      const cfg = getOtherProviderConfig(otherProvider);
      const trimmedKey = otherApiKeyInput.trim();
      const trimmedModel = otherModelInput.trim() || cfg.defaultModel;
      const trimmedBaseUrl = otherBaseUrlInput.trim();
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: null,
        language: null,
        aiProvider: otherProvider,
        otherApiKey: trimmedKey.length > 0 ? trimmedKey : null,
        otherModel: trimmedModel,
        otherBaseUrl: cfg.needsBaseUrl ? trimmedBaseUrl : null,
      });
      onSettingsUpdated(updated);
      setOtherApiKeyInput("");
      setOtherModelInput(trimmedModel);
      onDismissApiKeyAlert();
      setOtherAiBanner({
        kind: "success",
        text: t.settingsView.otherSaved(cfg.label),
      });
    } catch (err: unknown) {
      setOtherAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setSavingOtherAi(false);
    }
  }

  async function handleTestOtherAi() {
    setTestingOtherAi(true);
    setOtherAiBanner({ kind: "idle" });
    try {
      const cfg = getOtherProviderConfig(otherProvider);
      const trimmedKey = otherApiKeyInput.trim();
      const trimmedModel = otherModelInput.trim() || cfg.defaultModel;
      const trimmedBaseUrl = otherBaseUrlInput.trim();
      const msg = await testGeminiConnection(
        trimmedKey.length > 0 ? trimmedKey : null,
        trimmedModel,
        otherProvider,
        cfg.needsBaseUrl && trimmedBaseUrl.length > 0 ? trimmedBaseUrl : null,
      );
      setOtherAiBanner({ kind: "success", text: msg });
    } catch (err: unknown) {
      setOtherAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setTestingOtherAi(false);
    }
  }

  async function handleDeleteOtherApiKey() {
    setDeletingOtherKey(true);
    setOtherAiBanner({ kind: "idle" });
    try {
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: null,
        language: null,
        otherApiKey: "",
      });
      onSettingsUpdated(updated);
      setOtherApiKeyInput("");
      setConfirmDeleteOtherKey(false);
      setOtherAiBanner({
        kind: "success",
        text: t.settingsView.otherKeyDeleted,
      });
    } catch (err: unknown) {
      setOtherAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setDeletingOtherKey(false);
    }
  }

  async function handleSwitchBackToGemini() {
    setSavingOtherAi(true);
    setOtherAiBanner({ kind: "idle" });
    try {
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: null,
        language: null,
        aiProvider: "gemini",
      });
      onSettingsUpdated(updated);
      setOtherAiBanner({
        kind: "success",
        text: t.settingsView.switchedToGemini,
      });
    } catch (err: unknown) {
      setOtherAiBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setSavingOtherAi(false);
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
    const effectiveMin = noMinTarget ? 0 : goal.targetMinPct;
    const effectiveMax = noMaxTarget ? 0 : goal.targetMaxPct;
    if (
      (!noMinTarget && (effectiveMin < 50 || effectiveMin > 100)) ||
      (!noMaxTarget && (effectiveMax < 100 || effectiveMax > 200)) ||
      (!noMinTarget && !noMaxTarget && effectiveMin > effectiveMax)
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
      const saved = await updateGoal({
        ...goal,
        targetMinPct: effectiveMin,
        targetMaxPct: effectiveMax,
      });
      setGoal(saved);
      setGoalInputs(goalToInputStrings(saved));
      setNoMinTarget(saved.targetMinPct === 0);
      setNoMaxTarget(saved.targetMaxPct === 0);
      if (saved.targetMinPct > 0) setLastMinPct(saved.targetMinPct);
      if (saved.targetMaxPct > 0) setLastMaxPct(saved.targetMaxPct);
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

  async function handleExportCsv(kind: "calories" | "presets") {
    setExportingKind(kind);
    setExportBanner({ kind: "idle" });
    try {
      const res = await exportCsvData(
        kind,
        kind === "calories" ? exportRange : null,
      );
      if (res.cancelled) {
        return;
      }
      setExportBanner({
        kind: "success",
        text: t.settingsView.exportSuccess(res.rowCount, res.savedPath),
      });
    } catch (err: unknown) {
      setExportBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setExportingKind(null);
    }
  }

  async function handleConfirmClearData() {
    if (!pendingClearScope) return;
    const scope = pendingClearScope;
    setClearingData(true);
    setClearDataBanner({ kind: "idle" });
    try {
      const updated = await clearAppData(scope);
      onSettingsUpdated(updated);
      onGoalUpdated();

      if (scope === "apiKeys" || scope === "all") {
        setApiKeyInput("");
        setOtherApiKeyInput("");
        setOtherBaseUrlInput("");
        setQuotaState({ kind: "idle" });
        setAiBanner({ kind: "idle" });
        setOtherAiBanner({ kind: "idle" });
      }

      if (scope === "dailyGoal" || scope === "all") {
        try {
          const freshGoal = await getGoal();
          const normalized: DailyGoal = {
            ...freshGoal,
            primaryMetrics: normalizePrimaryMetrics(freshGoal.primaryMetrics),
          };
          setGoal(normalized);
          setGoalInputs(goalToInputStrings(normalized));
          const ratios = ratiosFromGoal(normalized);
          setCarbsPct(ratios.c);
          setProteinPct(ratios.p);
          setFatPct(ratios.f);
        } catch {
          // Ignore refresh error
        }
      }

      setPendingClearScope(null);

      if (scope === "all") {
        clearOnboardingCompleted();
        clearNotificationSettingsStorage();
        onNotificationSettingsChange(DEFAULT_NOTIFICATION_SETTINGS);
        onResetToWelcome();
        return;
      }

      setClearDataBanner({
        kind: "success",
        text: t.settingsView.clearDataSuccess(
          t.settingsView.clearDataActions[scope].title,
        ),
      });
    } catch (err: unknown) {
      setPendingClearScope(null);
      setClearDataBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setClearingData(false);
    }
  }

  function handleToggleNotifMetric(metric: PrimaryGoalMetric) {
    const current = notificationSettings.metrics;
    const exists = current.includes(metric);
    if (exists && current.length === 1) return;
    const nextMetrics = exists
      ? current.filter((m) => m !== metric)
      : [...current, metric];
    onNotificationSettingsChange({
      ...notificationSettings,
      metrics: normalizePrimaryMetrics(nextMetrics),
    });
  }

  async function handleToggleMasterNotif(nextEnabled: boolean) {
    if (nextEnabled) {
      await requestOsNotificationPermission();
    }
    onNotificationSettingsChange({
      ...notificationSettings,
      enabled: nextEnabled,
    });
  }

  async function handleSendTestNotification() {
    setTestingNotif(true);
    setNotifBanner({ kind: "idle" });
    try {
      await requestOsNotificationPermission();
      const today = await getDayDetail(todayIso());
      const { body } = buildDeficitSummary(
        today,
        notificationSettings.metrics,
        lang,
      );
      await sendOsNotification(
        lang === "en" ? "Calorust · Nutrition Reminder" : "Calorust · แจ้งเตือนสารอาหาร",
        body,
      );
      setNotifBanner({ kind: "success", text: t.settingsView.notifTestSent });
    } catch (err: unknown) {
      setNotifBanner({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setTestingNotif(false);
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
    setGoalInputs(goalToInputStrings(merged));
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

  const activeOtherProviderCfg =
    settings?.aiProvider && isOtherProvider(settings.aiProvider)
      ? getOtherProviderConfig(settings.aiProvider)
      : null;

  const selectedOtherCfg = getOtherProviderConfig(otherProvider);

  const keySourceBadge = activeOtherProviderCfg
    ? {
        text: activeOtherProviderCfg.label,
        cls: "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
      }
    : settings?.apiKeySource === "settings"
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
    Boolean(settings?.geminiApiKeyMasked) || apiKeyInput.trim().length > 0;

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
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: "light", icon: Sun, swatch: "bg-[#f8fafc] border-[#cbd5e1]" },
                  { value: "latte", icon: Coffee, swatch: "bg-[#f7f0e6] border-[#b06437]" },
                  { value: "matcha", icon: Leaf, swatch: "bg-[#f1ebe1] border-[#44624a]" },
                  { value: "lavender", icon: Flower2, swatch: "bg-[#ccb4e0] border-[#4e22a8]" },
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
            onClick={() => {
              setGeminiOpen((o) => !o);
              onDismissApiKeyAlert();
            }}
            aria-expanded={geminiOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="relative w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
                {showApiKeyAlert && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs"
                  >
                    !
                  </span>
                )}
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
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono">
              <span className="truncate">
                {t.settingsView.currentKeyPrefix} {settings.geminiApiKeyMasked}
              </span>
              {settings.apiKeySource === "settings" && (
                <div className="flex items-center gap-1 shrink-0 font-sans">
                  {confirmDeleteApiKey ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingApiKey}
                        onClick={() => void handleDeleteApiKey()}
                        aria-label={t.settingsView.deleteKey}
                        title={t.settingsView.deleteKey}
                        className="w-6 h-6 rounded-lg bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center disabled:opacity-50 transition-colors"
                      >
                        {deletingApiKey ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={deletingApiKey}
                        onClick={() => setConfirmDeleteApiKey(false)}
                        aria-label={t.common.cancel}
                        title={t.common.cancel}
                        className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 flex items-center justify-center disabled:opacity-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteApiKey(true)}
                      aria-label={t.settingsView.deleteKey}
                      title={t.settingsView.deleteKey}
                      className="w-6 h-6 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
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
                  onFocus={onDismissApiKeyAlert}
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

            {/* Collapsible Simple How-to-Use AI Tip (default closed) */}
            <div className="mt-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => {
                  setAiTipOpen((o) => !o);
                  onDismissApiKeyAlert();
                }}
                aria-expanded={aiTipOpen}
                className="w-full flex items-center justify-between gap-2 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Info className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="truncate">{t.settingsView.aiHowToTitle}</span>
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                    aiTipOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
              </button>

              {aiTipOpen && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  <ol className="space-y-1.5 list-decimal list-inside">
                    <li>
                      {t.settingsView.aiHowToLinkPrefix}{" "}
                      <button
                        type="button"
                        onClick={() =>
                          void handleOpenExternal(AI_STUDIO_API_KEY_URL)
                        }
                        className="font-semibold text-emerald-600 dark:text-emerald-400 underline underline-offset-2 break-all text-left"
                      >
                        {AI_STUDIO_API_KEY_URL}
                      </button>
                    </li>
                    {t.settingsView.aiHowToSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong className="font-bold text-slate-800 dark:text-white">
                      {t.settingsView.aiHowToNoteLabel}
                    </strong>{" "}
                    {t.settingsView.aiHowToNoteText}
                  </p>
                </div>
              )}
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

          {/* Use Other Model Toggle & Panel */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <button
              type="button"
              onClick={() => {
                setOtherModelOpen((o) => !o);
                onDismissApiKeyAlert();
              }}
              aria-expanded={otherModelOpen}
              className={`w-full flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition-colors ${
                activeOtherProviderCfg
                  ? "border-violet-300 dark:border-violet-500/40 bg-violet-50/80 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Cpu className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.settingsView.useOtherModel}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {activeOtherProviderCfg && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500 text-white">
                    {activeOtherProviderCfg.label}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    otherModelOpen ? "rotate-0" : "-rotate-90"
                  }`}
                />
              </span>
            </button>

            {otherModelOpen && (
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3">
                {activeOtherProviderCfg && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-200/80 dark:border-violet-500/30 px-3 py-2 text-xs">
                    <span className="font-semibold text-violet-700 dark:text-violet-300 truncate">
                      {t.settingsView.otherModelActiveBadge(
                        activeOtherProviderCfg.label,
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={savingOtherAi}
                      onClick={() => void handleSwitchBackToGemini()}
                      className="shrink-0 rounded-lg bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-500/40 hover:border-emerald-400 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                    >
                      {t.settingsView.switchBackToGemini}
                    </button>
                  </div>
                )}

                {/* Provider Tabs */}
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {t.settingsView.otherProviderLabel}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {OTHER_AI_PROVIDERS.map((provider) => {
                      const active = otherProvider === provider.id;
                      return (
                        <button
                          key={provider.id}
                          type="button"
                          onClick={() => handleSelectOtherProvider(provider.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                            active
                              ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                          }`}
                        >
                          {provider.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Current Other Key Masked + Delete */}
                {settings?.hasOtherApiKey && settings.otherApiKeyMasked && (
                  <div className="rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/70 px-3 py-2 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono">
                    <span className="truncate">
                      {t.settingsView.currentKeyPrefix}{" "}
                      {settings.otherApiKeyMasked}
                    </span>
                    <div className="flex items-center gap-1 shrink-0 font-sans">
                      {confirmDeleteOtherKey ? (
                        <>
                          <button
                            type="button"
                            disabled={deletingOtherKey}
                            onClick={() => void handleDeleteOtherApiKey()}
                            aria-label={t.settingsView.deleteKey}
                            title={t.settingsView.deleteKey}
                            className="w-6 h-6 rounded-lg bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center disabled:opacity-50 transition-colors"
                          >
                            {deletingOtherKey ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={deletingOtherKey}
                            onClick={() => setConfirmDeleteOtherKey(false)}
                            aria-label={t.common.cancel}
                            title={t.common.cancel}
                            className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 flex items-center justify-center disabled:opacity-50 transition-colors"
                          >
                            <X className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOtherKey(true)}
                          aria-label={t.settingsView.deleteKey}
                          title={t.settingsView.deleteKey}
                          className="w-6 h-6 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Other Provider API Key Input */}
                <div>
                  <label
                    htmlFor="other-ai-key-input"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                  >
                    {selectedOtherCfg.label} {t.settingsView.otherKeyLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        id="other-ai-key-input"
                        type={showOtherKey ? "text" : "password"}
                        value={otherApiKeyInput}
                        onFocus={onDismissApiKeyAlert}
                        onChange={(e) => setOtherApiKeyInput(e.target.value)}
                        placeholder={selectedOtherCfg.keyPlaceholder}
                        className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOtherKey((s) => !s)}
                        aria-label={
                          showOtherKey
                            ? t.settingsView.hideKey
                            : t.settingsView.showKey
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showOtherKey ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {selectedOtherCfg.keyUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleOpenExternal(selectedOtherCfg.keyUrl!)
                        }
                        aria-label={t.settingsView.openProviderKeyPage(
                          selectedOtherCfg.label,
                        )}
                        title={t.settingsView.openProviderKeyPage(
                          selectedOtherCfg.label,
                        )}
                        className="w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-400 text-emerald-700 dark:text-emerald-300 transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {selectedOtherCfg.needsBaseUrl && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {t.settingsView.otherKeyOptionalHint}
                    </p>
                  )}
                </div>

                {/* Custom Base URL Input */}
                {selectedOtherCfg.needsBaseUrl && (
                  <div>
                    <label
                      htmlFor="other-ai-base-url"
                      className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      {t.settingsView.otherBaseUrlLabel}
                    </label>
                    <input
                      id="other-ai-base-url"
                      type="url"
                      value={otherBaseUrlInput}
                      onChange={(e) => setOtherBaseUrlInput(e.target.value)}
                      placeholder="http://localhost:11434/v1"
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                {/* Model ID Input + Quick Preset Chips */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="other-ai-model-input"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {t.settingsView.otherModelLabel}
                  </label>
                  <input
                    id="other-ai-model-input"
                    type="text"
                    value={otherModelInput}
                    onChange={(e) => setOtherModelInput(e.target.value)}
                    placeholder={t.settingsView.otherModelPlaceholder}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {selectedOtherCfg.suggestedModels.map((modelId) => {
                      const picked = otherModelInput.trim() === modelId;
                      return (
                        <button
                          key={modelId}
                          type="button"
                          onClick={() => setOtherModelInput(modelId)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors ${
                            picked
                              ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 text-emerald-700 dark:text-emerald-300 font-semibold"
                              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                          }`}
                        >
                          {modelId}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {otherAiBanner.kind !== "idle" && (
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                      otherAiBanner.kind === "success"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                        : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                    }`}
                  >
                    {otherAiBanner.text}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={testingOtherAi}
                    onClick={() => void handleTestOtherAi()}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                  >
                    {testingOtherAi ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                    )}
                    {t.settingsView.testConnection}
                  </button>
                  <button
                    type="button"
                    disabled={savingOtherAi}
                    onClick={() => void handleSaveOtherAi()}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
                  >
                    {savingOtherAi ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    {t.settingsView.otherSaveAndUse}
                  </button>
                </div>
              </div>
            )}
          </div>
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
                    {goal.calories.toLocaleString()} {t.common.kcal} ·{" "}
                    {noMinTarget && noMaxTarget
                      ? lang === "en"
                        ? "No limit"
                        : "ไม่จำกัด"
                      : noMinTarget
                        ? `≤${goal.targetMaxPct}%`
                        : noMaxTarget
                          ? `≥${goal.targetMinPct}%`
                          : `${goal.targetMinPct}–${goal.targetMaxPct}%`}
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
                inputMode="numeric"
                min={500}
                max={10000}
                value={goalInputs.calories}
                onChange={(e) => {
                  const raw = e.target.value;
                  setGoalInputs((prev) => ({ ...prev, calories: raw }));
                  const nextCal = Math.max(0, Number.parseInt(raw, 10) || 0);
                  if (ratioMode) {
                    applyRatioToGoal(nextCal, carbsPct, proteinPct, fatPct, true);
                  } else {
                    setGoal((prev) => ({ ...prev, calories: nextCal }));
                  }
                }}
                onBlur={() => {
                  setGoalInputs((prev) => ({
                    ...prev,
                    calories: String(goal.calories),
                  }));
                }}
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-base font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {ratioMode ? (
              <div className="space-y-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3.5">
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
                <RatioSliderRow
                  label={t.common.carbs}
                  value={carbsPct}
                  grams={goal.carbsG}
                  gramUnit={t.common.gramUnit}
                  labelCls="text-amber-600 dark:text-amber-400"
                  trackGradientCls="from-amber-400 to-orange-500"
                  thumbBorderCls="border-amber-500"
                  pillBorderCls="border-amber-400 dark:border-amber-500"
                  pillTextCls="text-amber-700 dark:text-amber-300"
                  onChange={(next) => {
                    setCarbsPct(next);
                    applyRatioToGoal(goal.calories, next, proteinPct, fatPct);
                  }}
                />

                {/* Protein % */}
                <RatioSliderRow
                  label={t.common.protein}
                  value={proteinPct}
                  grams={goal.proteinG}
                  gramUnit={t.common.gramUnit}
                  labelCls="text-sky-600 dark:text-sky-400"
                  trackGradientCls="from-sky-400 to-blue-500"
                  thumbBorderCls="border-sky-500"
                  pillBorderCls="border-sky-400 dark:border-sky-500"
                  pillTextCls="text-sky-700 dark:text-sky-300"
                  onChange={(next) => {
                    setProteinPct(next);
                    applyRatioToGoal(goal.calories, carbsPct, next, fatPct);
                  }}
                />

                {/* Fat % */}
                <RatioSliderRow
                  label={t.common.fat}
                  value={fatPct}
                  grams={goal.fatG}
                  gramUnit={t.common.gramUnit}
                  labelCls="text-violet-600 dark:text-violet-400"
                  trackGradientCls="from-violet-400 to-fuchsia-500"
                  thumbBorderCls="border-violet-500"
                  pillBorderCls="border-violet-400 dark:border-violet-500"
                  pillTextCls="text-violet-700 dark:text-violet-300"
                  onChange={(next) => {
                    setFatPct(next);
                    applyRatioToGoal(goal.calories, carbsPct, proteinPct, next);
                  }}
                />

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
                    inputMode="numeric"
                    min={0}
                    value={goalInputs.carbsG}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setGoalInputs((prev) => ({ ...prev, carbsG: raw }));
                      setGoal((prev) => ({
                        ...prev,
                        carbsG: Math.max(0, Number.parseInt(raw, 10) || 0),
                      }));
                    }}
                    onBlur={() =>
                      setGoalInputs((prev) => ({
                        ...prev,
                        carbsG: String(goal.carbsG),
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
                    inputMode="numeric"
                    min={0}
                    value={goalInputs.proteinG}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setGoalInputs((prev) => ({ ...prev, proteinG: raw }));
                      setGoal((prev) => ({
                        ...prev,
                        proteinG: Math.max(0, Number.parseInt(raw, 10) || 0),
                      }));
                    }}
                    onBlur={() =>
                      setGoalInputs((prev) => ({
                        ...prev,
                        proteinG: String(goal.proteinG),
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
                    inputMode="numeric"
                    min={0}
                    value={goalInputs.fatG}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setGoalInputs((prev) => ({ ...prev, fatG: raw }));
                      setGoal((prev) => ({
                        ...prev,
                        fatG: Math.max(0, Number.parseInt(raw, 10) || 0),
                      }));
                    }}
                    onBlur={() =>
                      setGoalInputs((prev) => ({
                        ...prev,
                        fatG: String(goal.fatG),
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
                    inputMode="numeric"
                    min={50}
                    max={100}
                    disabled={noMinTarget}
                    placeholder={noMinTarget ? "—" : "90"}
                    value={noMinTarget ? "" : goalInputs.targetMinPct}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed = Math.max(
                        0,
                        Number.parseInt(raw, 10) || 0,
                      );
                      setGoalInputs((prev) => ({ ...prev, targetMinPct: raw }));
                      setGoal((prev) => ({
                        ...prev,
                        targetMinPct: parsed,
                      }));
                      if (parsed > 0) setLastMinPct(parsed);
                    }}
                    onBlur={() => {
                      if (!noMinTarget) {
                        setGoalInputs((prev) => ({
                          ...prev,
                          targetMinPct: String(goal.targetMinPct),
                        }));
                      }
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                      noMinTarget
                        ? "border-slate-200/70 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    }`}
                  />
                  <label className="mt-1.5 inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={noMinTarget}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setNoMinTarget(checked);
                        if (checked) {
                          if (goal.targetMinPct > 0) {
                            setLastMinPct(goal.targetMinPct);
                          }
                          setGoal((prev) => ({ ...prev, targetMinPct: 0 }));
                          setGoalInputs((prev) => ({
                            ...prev,
                            targetMinPct: "",
                          }));
                        } else {
                          const restored =
                            lastMinPct >= 50 && lastMinPct <= 100
                              ? lastMinPct
                              : 90;
                          setGoal((prev) => ({
                            ...prev,
                            targetMinPct: restored,
                          }));
                          setGoalInputs((prev) => ({
                            ...prev,
                            targetMinPct: String(restored),
                          }));
                        }
                      }}
                      className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-emerald-500 cursor-pointer"
                    />
                    <span>{lang === "en" ? "No Minimum" : "ไม่จำกัดต่ำสุด"}</span>
                  </label>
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
                    inputMode="numeric"
                    min={100}
                    max={200}
                    disabled={noMaxTarget}
                    placeholder={noMaxTarget ? "—" : "110"}
                    value={noMaxTarget ? "" : goalInputs.targetMaxPct}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed = Math.max(
                        0,
                        Number.parseInt(raw, 10) || 0,
                      );
                      setGoalInputs((prev) => ({ ...prev, targetMaxPct: raw }));
                      setGoal((prev) => ({
                        ...prev,
                        targetMaxPct: parsed,
                      }));
                      if (parsed > 0) setLastMaxPct(parsed);
                    }}
                    onBlur={() => {
                      if (!noMaxTarget) {
                        setGoalInputs((prev) => ({
                          ...prev,
                          targetMaxPct: String(goal.targetMaxPct),
                        }));
                      }
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                      noMaxTarget
                        ? "border-slate-200/70 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    }`}
                  />
                  <label className="mt-1.5 inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={noMaxTarget}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setNoMaxTarget(checked);
                        if (checked) {
                          if (goal.targetMaxPct > 0) {
                            setLastMaxPct(goal.targetMaxPct);
                          }
                          setGoal((prev) => ({ ...prev, targetMaxPct: 0 }));
                          setGoalInputs((prev) => ({
                            ...prev,
                            targetMaxPct: "",
                          }));
                        } else {
                          const restored =
                            lastMaxPct >= 100 && lastMaxPct <= 200
                              ? lastMaxPct
                              : 110;
                          setGoal((prev) => ({
                            ...prev,
                            targetMaxPct: restored,
                          }));
                          setGoalInputs((prev) => ({
                            ...prev,
                            targetMaxPct: String(restored),
                          }));
                        }
                      }}
                      className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-emerald-500 cursor-pointer"
                    />
                    <span>{lang === "en" ? "No Maximum" : "ไม่จำกัดสูงสุด"}</span>
                  </label>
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

        {/* Notifications Section (above App Update, default closed) */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-expanded={notifOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.notifTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.settingsView.notifSubtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  notificationSettings.enabled
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                {notificationSettings.enabled
                  ? t.settingsView.notifStatusOn
                  : t.settingsView.notifStatusOff}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                  notifOpen ? "rotate-0" : "-rotate-90"
                }`}
              />
            </div>
          </button>

          {notifOpen && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {/* Master Switch: Enable/Disable All Notifications */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {t.settingsView.notifMasterLabel}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.settingsView.notifMasterDesc}
                  </p>
                </div>
                <ToggleSwitch
                  checked={notificationSettings.enabled}
                  onChange={(next) => void handleToggleMasterNotif(next)}
                  ariaLabel={t.settingsView.notifMasterLabel}
                />
              </div>

              <div
                className={`space-y-3 transition-opacity ${
                  notificationSettings.enabled
                    ? "opacity-100"
                    : "opacity-50 pointer-events-none"
                }`}
              >
                {/* Metrics to Remind */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {t.settingsView.notifMetricsLabel}
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {PRIMARY_METRICS.map(({ value, activeCls, dotCls }) => {
                      const active = notificationSettings.metrics.includes(value);
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => handleToggleNotifMetric(value)}
                          aria-pressed={active}
                          className={`flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-xl border text-xs font-bold transition-all ${
                            active
                              ? activeCls
                              : "bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          <span className="inline-flex items-center gap-1">
                            {active ? (
                              <Check className="w-3 h-3 stroke-[2.75]" />
                            ) : (
                              <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
                            )}
                            <span>{t.settingsView.primaryMetricShort[value]}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode 1: Daily Meal Reminders (Morning / Noon / Evening) */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {t.settingsView.notifMode1Title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.settingsView.notifMode1Desc}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={notificationSettings.daily.enabled}
                      onChange={(enabled) =>
                        onNotificationSettingsChange({
                          ...notificationSettings,
                          daily: { ...notificationSettings.daily, enabled },
                        })
                      }
                      ariaLabel={t.settingsView.notifMode1Title}
                    />
                  </div>

                  {notificationSettings.daily.enabled && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      {(
                        [
                          {
                            label: t.settingsView.notifMorning,
                            enabledKey: "morningEnabled" as const,
                            timeKey: "morningTime" as const,
                          },
                          {
                            label: t.settingsView.notifNoon,
                            enabledKey: "noonEnabled" as const,
                            timeKey: "noonTime" as const,
                          },
                          {
                            label: t.settingsView.notifEvening,
                            enabledKey: "eveningEnabled" as const,
                            timeKey: "eveningTime" as const,
                          },
                        ] as const
                      ).map(({ label, enabledKey, timeKey }) => {
                        const slotEnabled = notificationSettings.daily[enabledKey];
                        const slotTime = notificationSettings.daily[timeKey];
                        return (
                          <div
                            key={enabledKey}
                            className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/70 px-3 py-1.5"
                          >
                            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={slotEnabled}
                                onChange={(e) =>
                                  onNotificationSettingsChange({
                                    ...notificationSettings,
                                    daily: {
                                      ...notificationSettings.daily,
                                      [enabledKey]: e.target.checked,
                                    },
                                  })
                                }
                                className="rounded accent-emerald-500 w-3.5 h-3.5"
                              />
                              <span>{label}</span>
                            </label>
                            <input
                              type="time"
                              disabled={!slotEnabled}
                              value={slotTime}
                              onChange={(e) =>
                                onNotificationSettingsChange({
                                  ...notificationSettings,
                                  daily: {
                                    ...notificationSettings.daily,
                                    [timeKey]: e.target.value,
                                  },
                                })
                              }
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-40"
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Mode 2: End-of-Day Deficit Alert */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {t.settingsView.notifMode2Title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.settingsView.notifMode2Desc}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={notificationSettings.endOfDay.enabled}
                      onChange={(enabled) =>
                        onNotificationSettingsChange({
                          ...notificationSettings,
                          endOfDay: { ...notificationSettings.endOfDay, enabled },
                        })
                      }
                      ariaLabel={t.settingsView.notifMode2Title}
                    />
                  </div>

                  {notificationSettings.endOfDay.enabled && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {t.settingsView.notifMode2Time}
                      </span>
                      <input
                        type="time"
                        value={notificationSettings.endOfDay.time}
                        onChange={(e) =>
                          onNotificationSettingsChange({
                            ...notificationSettings,
                            endOfDay: {
                              ...notificationSettings.endOfDay,
                              time: e.target.value,
                            },
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>

                {/* Mode 3: Inactivity Reminder */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {t.settingsView.notifMode3Title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.settingsView.notifMode3Desc}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={notificationSettings.inactivity.enabled}
                      onChange={(enabled) =>
                        onNotificationSettingsChange({
                          ...notificationSettings,
                          inactivity: {
                            ...notificationSettings.inactivity,
                            enabled,
                          },
                        })
                      }
                      ariaLabel={t.settingsView.notifMode3Title}
                    />
                  </div>

                  {notificationSettings.inactivity.enabled && (
                    <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
                      {([12, 24, 48, 72] as const).map((hrs) => {
                        const active = notificationSettings.inactivity.hours === hrs;
                        return (
                          <button
                            key={hrs}
                            type="button"
                            onClick={() =>
                              onNotificationSettingsChange({
                                ...notificationSettings,
                                inactivity: {
                                  ...notificationSettings.inactivity,
                                  hours: hrs,
                                },
                              })
                            }
                            className={`py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                              active
                                ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                            }`}
                          >
                            {t.settingsView.notifInactivityHours(hrs)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Test OS Notification Button */}
                <button
                  type="button"
                  disabled={testingNotif}
                  onClick={() => void handleSendTestNotification()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 disabled:opacity-50 transition-colors"
                >
                  {testingNotif ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Bell className="w-3.5 h-3.5" />
                  )}
                  <span>{t.settingsView.notifTestBtn}</span>
                </button>

                {notifBanner.kind !== "idle" && (
                  <div
                    className={`rounded-2xl px-3.5 py-2 text-xs ${
                      notifBanner.kind === "success"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                        : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                    }`}
                  >
                    {notifBanner.text}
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

        {/* Export Data (CSV) Section (default closed) */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
          <button
            type="button"
            onClick={() => setExportOpen((o) => !o)}
            aria-expanded={exportOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.exportTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.settingsView.exportSubtitle}
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                exportOpen ? "rotate-0" : "-rotate-90"
              }`}
            />
          </button>

          {exportOpen && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              {exportBanner.kind !== "idle" && (
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-xs break-all ${
                    exportBanner.kind === "success"
                      ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                      : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                  }`}
                >
                  {exportBanner.text}
                </div>
              )}

              {/* Export Calories CSV */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {t.settingsView.exportCaloriesTitle}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.settingsView.exportCaloriesDesc}
                  </p>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(["all", "year", "month", "week"] as const).map((r) => {
                    const active = exportRange === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setExportRange(r)}
                        className={`py-1.5 px-1 rounded-xl border text-xs font-bold transition-colors ${
                          active
                            ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                            : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                        }`}
                      >
                        {t.settingsView.exportRanges[r]}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => void handleExportCsv("calories")}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
                >
                  {exportingKind === "calories" ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t.settingsView.exporting}</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t.settingsView.exportCaloriesBtn}
                        {(() => {
                          const detail = formatExportRangeDetail(
                            exportRange,
                            lang,
                          );
                          return detail ? ` (${detail})` : "";
                        })()}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Export All Presets CSV */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {t.settingsView.exportPresetsTitle}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.settingsView.exportPresetsDesc}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => void handleExportCsv("presets")}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 py-2.5 text-xs font-bold disabled:opacity-50 transition-colors"
                >
                  {exportingKind === "presets" ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t.settingsView.exporting}</span>
                    </>
                  ) : (
                    <>
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{t.settingsView.exportPresetsBtn}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Clear Data Section (default closed) */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
          <button
            type="button"
            onClick={() => setClearDataOpen((o) => !o)}
            aria-expanded={clearDataOpen}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {t.settingsView.clearDataTitle}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {t.settingsView.clearDataSubtitle}
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                clearDataOpen ? "rotate-0" : "-rotate-90"
              }`}
            />
          </button>

          {clearDataOpen && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {clearDataBanner.kind !== "idle" && (
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-xs ${
                    clearDataBanner.kind === "success"
                      ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                      : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                  }`}
                >
                  {clearDataBanner.text}
                </div>
              )}

              {(
                [
                  { scope: "presets" as const, icon: BookOpen, danger: false },
                  {
                    scope: "foodLogs" as const,
                    icon: CalendarDays,
                    danger: false,
                  },
                  { scope: "apiKeys" as const, icon: KeyRound, danger: false },
                  { scope: "dailyGoal" as const, icon: Target, danger: false },
                  {
                    scope: "all" as const,
                    icon: AlertTriangle,
                    danger: true,
                  },
                ] as const
              ).map(({ scope, icon: Icon, danger }) => {
                const copy = t.settingsView.clearDataActions[scope];
                return (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setPendingClearScope(scope)}
                    className={`w-full flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                      danger
                        ? "border-rose-300 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-500/10 hover:bg-rose-100/80 dark:hover:bg-rose-500/20"
                        : "border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-rose-300 dark:hover:border-rose-500/40 hover:bg-rose-50/40 dark:hover:bg-rose-500/10"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          danger
                            ? "bg-rose-500 text-white"
                            : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-rose-500 dark:text-rose-400"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            danger
                              ? "text-rose-700 dark:text-rose-300"
                              : "text-slate-900 dark:text-white"
                          }`}
                        >
                          {copy.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                          {copy.desc}
                        </p>
                      </div>
                    </div>
                    <Trash2 className="w-4 h-4 text-rose-500 shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Confirmation Popup Modal before deleting data */}
      {pendingClearScope && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-data-dialog-title"
          onClick={() => {
            if (!clearingData) setPendingClearScope(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3
                  id="clear-data-dialog-title"
                  className="text-sm font-extrabold text-slate-900 dark:text-white"
                >
                  {t.settingsView.clearDataConfirmTitle}
                </h3>
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  {t.settingsView.clearDataActions[pendingClearScope].title}
                </p>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {
                    t.settingsView.clearDataActions[pendingClearScope]
                      .confirmBody
                  }
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={clearingData}
                onClick={() => setPendingClearScope(null)}
                className="flex-1 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={clearingData}
                onClick={() => void handleConfirmClearData()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50 transition-colors"
              >
                {clearingData ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.settingsView.clearDataDeleting}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.settingsView.clearDataConfirmBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
