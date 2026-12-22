import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bug,
  Calculator,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Coffee,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Flower2,
  ImagePlus,
  Info,
  KeyRound,
  Leaf,
  Lightbulb,
  Loader2,
  Monitor,
  Moon,
  Sparkles,
  Sun,
  Target,
  Trash2,
  X,
} from "lucide-react";
import appLogo from "../assets/app-logo.png";
import {
  analyzeFoodPhoto,
  calculateTdee,
  formatError,
  getGoal,
  openExternalUrl,
  saveFoodPreset,
  saveSettings,
  testGeminiConnection,
  updateGoal,
} from "../api";
import { useI18n } from "../i18n";
import {
  normalizePrimaryMetrics,
  type ActivityLevel,
  type AppSettings,
  type DailyGoal,
  type FitnessGoal,
  type Gender,
  type Language,
  type OtherAiProvider,
  type TdeeResult,
  type ThemeMode,
} from "../types";
import { readAndCompressImage } from "../utils/image";
import {
  gramsFromRatio,
  ratiosFromGoal,
  RatioSliderRow,
} from "./RatioSliderRow";

export const ONBOARDING_STORAGE_KEY = "calorust_onboarding_completed";

export function isOnboardingCompleted(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(): void {
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

export function clearOnboardingCompleted(): void {
  try {
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted webviews
  }
}

type OnboardingStep =
  | "welcome"
  | "api"
  | "tdee"
  | "goal"
  | "tryPhoto"
  | "done";

const STEP_ORDER: readonly OnboardingStep[] = [
  "welcome",
  "api",
  "tdee",
  "goal",
  "tryPhoto",
  "done",
];

const TOTAL_BREWING_STEPS = 5; // welcome -> api -> tdee -> goal -> tryPhoto -> done

const AI_STUDIO_URL = "https://aistudio.google.com/api-keys";

const OTHER_PROVIDERS: readonly {
  id: OtherAiProvider;
  label: string;
  placeholder: string;
  defaultModel: string;
  keyUrl?: string;
  needsBaseUrl?: boolean;
}[] = [
  {
    id: "openai",
    label: "OpenAI",
    placeholder: "sk-...",
    defaultModel: "gpt-4o-mini",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    placeholder: "sk-or-v1-...",
    defaultModel: "google/gemini-2.0-flash-exp:free",
    keyUrl: "https://openrouter.ai/keys",
  },
  {
    id: "anthropic",
    label: "Claude",
    placeholder: "sk-ant-...",
    defaultModel: "claude-3-5-haiku-latest",
    keyUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "groq",
    label: "Groq",
    placeholder: "gsk_...",
    defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    keyUrl: "https://console.groq.com/keys",
  },
  {
    id: "custom",
    label: "Custom",
    placeholder: "sk-... (optional)",
    defaultModel: "llava",
    needsBaseUrl: true,
  },
];

const ACTIVITY_LEVELS: readonly ActivityLevel[] = [
  "sedentary",
  "light",
  "moderate",
  "active",
  "veryActive",
];

const FITNESS_GOALS: readonly FitnessGoal[] = ["lose", "maintain", "gain"];

interface CoffeeTransitionState {
  fromStepIndex: number;
  toStepIndex: number;
  targetStep: OnboardingStep;
}

interface CoffeeBrewOverlayProps {
  fromStepIndex: number;
  toStepIndex: number;
  mapSteps: readonly string[];
  brewingTitle: string;
  brewingReady: string;
  nextStepLabel: string | null;
  tapToContinue: string;
  onComplete: () => void;
}

function CoffeeBrewOverlay({
  fromStepIndex,
  toStepIndex,
  mapSteps,
  brewingTitle,
  brewingReady,
  nextStepLabel,
  tapToContinue,
  onComplete,
}: CoffeeBrewOverlayProps) {
  const fromPct = Math.round((fromStepIndex / TOTAL_BREWING_STEPS) * 100);
  const toPct = Math.round((toStepIndex / TOTAL_BREWING_STEPS) * 100);
  const [fillPct, setFillPct] = useState(fromPct);

  useEffect(() => {
    const startTimer = window.setTimeout(() => setFillPct(toPct), 70);
    const doneTimer = window.setTimeout(() => onComplete(), 1450);
    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(doneTimer);
    };
  }, [toPct, onComplete]);

  // Mug interior vertical coordinates in SVG: top y=48, bottom y=138 (height=90)
  const liquidHeight = (fillPct / 100) * 90;
  const liquidY = 138 - liquidHeight;
  const isFull = toPct >= 100;

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onComplete}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/75 backdrop-blur-md px-5 cursor-pointer select-none"
    >
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-500/25 p-6 shadow-2xl flex flex-col items-center text-center space-y-5">
        {/* Animated SVG Coffee Cup */}
        <div className="relative flex items-center justify-center">
          <svg
            viewBox="0 0 180 175"
            className="w-40 h-40 drop-shadow-md"
            aria-hidden="true"
          >
            <defs>
              <clipPath id="onboarding-coffee-clip">
                <path d="M 36 48 L 124 48 L 118 124 Q 116 138 100 138 L 60 138 Q 44 138 42 124 Z" />
              </clipPath>
              <linearGradient
                id="onboarding-coffee-grad"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#b45309" />
                <stop offset="45%" stopColor="#78350f" />
                <stop offset="100%" stopColor="#451a03" />
              </linearGradient>
              <linearGradient
                id="onboarding-crema-grad"
                x1="0"
                y1="0"
                x2="1"
                y2="0"
              >
                <stop offset="0%" stopColor="#fde68a" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#fde68a" />
              </linearGradient>
            </defs>

            {/* Rising steam when >= 40% */}
            {fillPct >= 40 && (
              <g
                className="animate-pulse"
                stroke="#d97706"
                strokeOpacity="0.6"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              >
                <path d="M 62 36 Q 56 24 64 14" />
                <path d="M 80 34 Q 86 20 78 10" />
                <path d="M 98 36 Q 92 24 100 14" />
              </g>
            )}

            {/* Saucer */}
            <ellipse
              cx="80"
              cy="148"
              rx="58"
              ry="10"
              className="fill-amber-100 dark:fill-slate-800 stroke-amber-300/80 dark:stroke-slate-700"
              strokeWidth="2"
            />

            {/* Mug Handle */}
            <path
              d="M 122 64 C 148 64 148 112 119 112"
              fill="none"
              className="stroke-amber-300 dark:stroke-slate-600"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <path
              d="M 122 64 C 148 64 148 112 119 112"
              fill="none"
              className="stroke-white dark:stroke-slate-900"
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Mug Interior Background */}
            <path
              d="M 36 48 L 124 48 L 118 124 Q 116 138 100 138 L 60 138 Q 44 138 42 124 Z"
              className="fill-amber-50/90 dark:fill-slate-800/80"
            />

            {/* Animated Rising Coffee Liquid */}
            <g clipPath="url(#onboarding-coffee-clip)">
              <rect
                x="32"
                y={liquidY}
                width="96"
                height={Math.max(0, liquidHeight + 6)}
                fill="url(#onboarding-coffee-grad)"
                style={{
                  transition: "y 750ms cubic-bezier(0.22, 1, 0.36, 1), height 750ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
              {fillPct > 0 && (
                <rect
                  x="32"
                  y={liquidY}
                  width="96"
                  height="7"
                  fill="url(#onboarding-crema-grad)"
                  style={{
                    transition: "y 750ms cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              )}
            </g>

            {/* Glass Highlight */}
            <path
              d="M 46 58 L 50 120"
              stroke="white"
              strokeOpacity="0.35"
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Mug Outline */}
            <path
              d="M 36 48 L 124 48 L 118 124 Q 116 138 100 138 L 60 138 Q 44 138 42 124 Z"
              fill="none"
              className="stroke-amber-400 dark:stroke-amber-500/70"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </svg>

          <span className="absolute bottom-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-xs font-extrabold tabular-nums shadow-sm">
            {fillPct}%
          </span>
        </div>

        <div className="space-y-1">
          <p className="text-base font-extrabold text-slate-900 dark:text-white">
            {isFull ? brewingReady : brewingTitle}
          </p>
          {nextStepLabel && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              {nextStepLabel}
            </p>
          )}
        </div>

        {/* 5-Stop Coffee Map */}
        <div className="w-full pt-1">
          <div className="relative flex items-start justify-between gap-1">
            <div
              className="absolute top-3.5 left-4 right-4 h-1 rounded-full bg-amber-100 dark:bg-slate-800 overflow-hidden"
              aria-hidden="true"
            >
              <div
                className="h-full bg-amber-500 transition-all duration-700 ease-out"
                style={{ width: `${fillPct}%` }}
              />
            </div>

            {mapSteps.map((label, idx) => {
              const completed = idx < toStepIndex;
              const justCompleted = idx === toStepIndex - 1;
              return (
                <div
                  key={label}
                  className="relative z-10 flex flex-col items-center gap-1.5 flex-1 min-w-0"
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold border-2 transition-all duration-500 ${
                      justCompleted
                        ? "bg-amber-500 border-amber-500 text-white scale-110 shadow-md shadow-amber-500/40"
                        : completed
                          ? "bg-emerald-500 border-emerald-500 text-white"
                          : "bg-white dark:bg-slate-900 border-amber-200 dark:border-slate-700 text-slate-400"
                    }`}
                  >
                    {completed ? (
                      <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <span
                    className={`text-[10px] leading-tight font-semibold truncate max-w-full ${
                      completed
                        ? "text-slate-800 dark:text-slate-100"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          {tapToContinue}
        </p>
      </div>
    </div>
  );
}

function CoachTip({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 px-3.5 py-2.5 flex items-start gap-2.5">
      <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
        <Lightbulb className="w-3.5 h-3.5" />
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
          {label}
        </p>
        <p className="text-xs leading-relaxed text-amber-900/80 dark:text-amber-100/85">
          {text}
        </p>
      </div>
    </div>
  );
}

export interface WelcomeOnboardingProps {
  settings: AppSettings | null;
  isDebug?: boolean;
  onSettingsUpdated: (next: AppSettings) => void;
  onLanguageChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onGoalUpdated: () => void;
  onComplete: () => void;
}

export function WelcomeOnboarding({
  settings,
  isDebug = false,
  onSettingsUpdated,
  onLanguageChange,
  onThemeChange,
  onGoalUpdated,
  onComplete,
}: WelcomeOnboardingProps) {
  const { lang, t } = useI18n();
  const [step, setStep] = useState<OnboardingStep>("welcome");
  const [transition, setTransition] = useState<CoffeeTransitionState | null>(
    null,
  );

  // Step 2: API setup
  const [apiTab, setApiTab] = useState<"gemini" | "other">("gemini");
  const [aiTipOpen, setAiTipOpen] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [otherProvider, setOtherProvider] = useState<OtherAiProvider>("openai");
  const [otherKeyInput, setOtherKeyInput] = useState("");
  const [showOtherKey, setShowOtherKey] = useState(false);
  const [otherModelInput, setOtherModelInput] = useState("gpt-4o-mini");
  const [otherBaseUrlInput, setOtherBaseUrlInput] = useState("");
  const [apiBusy, setApiBusy] = useState(false);
  const [apiMsg, setApiMsg] = useState<{
    kind: "idle" | "success" | "error";
    text: string;
  }>({ kind: "idle", text: "" });

  // Step 3: TDEE
  const [gender, setGender] = useState<Gender>("male");
  const [age, setAge] = useState("28");
  const [weightKg, setWeightKg] = useState("68");
  const [heightCm, setHeightCm] = useState("172");
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>("maintain");
  const [tdeeLoading, setTdeeLoading] = useState(false);
  const [tdeeResult, setTdeeResult] = useState<TdeeResult | null>(null);
  const [tdeeError, setTdeeError] = useState<string | null>(null);

  // Step 4: Goal Summary (editable string inputs to avoid stuck-0 bug)
  const [goal, setGoal] = useState<DailyGoal>({
    calories: 2000,
    carbsG: 225,
    proteinG: 150,
    fatG: 56,
    targetMinPct: 90,
    targetMaxPct: 110,
    primaryMetrics: ["calories"],
  });
  const [goalInputs, setGoalInputs] = useState({
    calories: "2000",
    carbsG: "225",
    proteinG: "150",
    fatG: "56",
  });
  const [ratioMode, setRatioMode] = useState(false);
  const [carbsPct, setCarbsPct] = useState(45);
  const [proteinPct, setProteinPct] = useState(30);
  const [fatPct, setFatPct] = useState(25);
  const [goalFromTdee, setGoalFromTdee] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);

  // Step 5: Try Photo & Preset
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [presetName, setPresetName] = useState("");
  const [presetCal, setPresetCal] = useState("0");
  const [presetCarbs, setPresetCarbs] = useState("0");
  const [presetProtein, setPresetProtein] = useState("0");
  const [presetFat, setPresetFat] = useState("0");
  const [analyzingPhoto, setAnalyzingPhoto] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetSaved, setPresetSaved] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{
    kind: "idle" | "success" | "error";
    text: string;
  }>({ kind: "idle", text: "" });

  useEffect(() => {
    let cancelled = false;
    getGoal()
      .then((existing) => {
        if (cancelled) return;
        const norm: DailyGoal = {
          ...existing,
          primaryMetrics: normalizePrimaryMetrics(existing.primaryMetrics),
        };
        setGoal(norm);
        setGoalInputs({
          calories: String(norm.calories),
          carbsG: String(norm.carbsG),
          proteinG: String(norm.proteinG),
          fatG: String(norm.fatG),
        });
        const ratios = ratiosFromGoal(norm);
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

  const stepIndex = STEP_ORDER.indexOf(step);
  const coffeeFillPct = Math.round(
    (Math.min(stepIndex, TOTAL_BREWING_STEPS) / TOTAL_BREWING_STEPS) * 100,
  );
  const currentTheme: ThemeMode = settings?.theme ?? "system";
  const hasConfiguredApi =
    Boolean(settings?.hasApiKey) ||
    geminiKeyInput.trim().length > 0 ||
    otherKeyInput.trim().length > 0;

  function goToStepWithCoffee(targetStep: OnboardingStep) {
    const fromIdx = STEP_ORDER.indexOf(step);
    const toIdx = STEP_ORDER.indexOf(targetStep);
    if (toIdx > fromIdx) {
      setTransition({
        fromStepIndex: fromIdx,
        toStepIndex: toIdx,
        targetStep,
      });
    } else {
      setStep(targetStep);
    }
  }

  function handleBack() {
    if (stepIndex > 0) {
      setStep(STEP_ORDER[stepIndex - 1]);
    }
  }

  function finishOnboarding() {
    markOnboardingCompleted();
    onComplete();
  }

  async function handleSaveApiAndContinue() {
    setApiMsg({ kind: "idle", text: "" });
    if (apiTab === "gemini") {
      const trimmed = geminiKeyInput.trim();
      if (trimmed.length > 0) {
        setApiBusy(true);
        try {
          const updated = await saveSettings({
            geminiApiKey: trimmed,
            geminiModel: null,
            theme: null,
            language: null,
            aiProvider: "gemini",
          });
          onSettingsUpdated(updated);
          setGeminiKeyInput("");
          goToStepWithCoffee("tdee");
        } catch (err: unknown) {
          setApiMsg({
            kind: "error",
            text: formatError(err, t.common.unknownError),
          });
        } finally {
          setApiBusy(false);
        }
        return;
      }
      goToStepWithCoffee("tdee");
      return;
    }

    const cfg =
      OTHER_PROVIDERS.find((p) => p.id === otherProvider) ?? OTHER_PROVIDERS[0];
    const trimmedKey = otherKeyInput.trim();
    const trimmedModel = otherModelInput.trim() || cfg.defaultModel;
    const trimmedBase = otherBaseUrlInput.trim();
    if (trimmedKey.length > 0 || (cfg.needsBaseUrl && trimmedBase.length > 0)) {
      setApiBusy(true);
      try {
        const updated = await saveSettings({
          geminiApiKey: null,
          geminiModel: null,
          theme: null,
          language: null,
          aiProvider: otherProvider,
          otherApiKey: trimmedKey.length > 0 ? trimmedKey : null,
          otherModel: trimmedModel,
          otherBaseUrl: cfg.needsBaseUrl ? trimmedBase : null,
        });
        onSettingsUpdated(updated);
        setOtherKeyInput("");
        goToStepWithCoffee("tdee");
      } catch (err: unknown) {
        setApiMsg({
          kind: "error",
          text: formatError(err, t.common.unknownError),
        });
      } finally {
        setApiBusy(false);
      }
      return;
    }
    goToStepWithCoffee("tdee");
  }

  async function handleTestApi() {
    setApiBusy(true);
    setApiMsg({ kind: "idle", text: "" });
    try {
      if (apiTab === "gemini") {
        const msg = await testGeminiConnection(
          geminiKeyInput.trim() || null,
          settings?.geminiModel ?? null,
          "gemini",
          null,
        );
        setApiMsg({ kind: "success", text: msg });
      } else {
        const cfg =
          OTHER_PROVIDERS.find((p) => p.id === otherProvider) ??
          OTHER_PROVIDERS[0];
        const msg = await testGeminiConnection(
          otherKeyInput.trim() || null,
          otherModelInput.trim() || cfg.defaultModel,
          otherProvider,
          cfg.needsBaseUrl ? otherBaseUrlInput.trim() || null : null,
        );
        setApiMsg({ kind: "success", text: msg });
      }
    } catch (err: unknown) {
      setApiMsg({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setApiBusy(false);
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
      const merged: DailyGoal = {
        ...res.recommendedGoal,
        targetMinPct: goal.targetMinPct,
        targetMaxPct: goal.targetMaxPct,
        primaryMetrics: normalizePrimaryMetrics(goal.primaryMetrics),
      };
      setGoal(merged);
      setGoalInputs({
        calories: String(merged.calories),
        carbsG: String(merged.carbsG),
        proteinG: String(merged.proteinG),
        fatG: String(merged.fatG),
      });
      const ratios = ratiosFromGoal(merged);
      setCarbsPct(ratios.c);
      setProteinPct(ratios.p);
      setFatPct(ratios.f);
      setGoalFromTdee(true);
    } catch (err: unknown) {
      setTdeeError(formatError(err, t.common.unknownError));
    } finally {
      setTdeeLoading(false);
    }
  }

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

  async function handleSaveGoalAndContinue() {
    if (ratioMode && pctSum !== 100) {
      setGoalError(t.settingsView.ratioSumMustBe100(pctSum));
      return;
    }
    setSavingGoal(true);
    setGoalError(null);
    try {
      const saved = await updateGoal(goal);
      setGoal(saved);
      onGoalUpdated();
      goToStepWithCoffee("tryPhoto");
    } catch (err: unknown) {
      setGoalError(formatError(err, t.common.unknownError));
    } finally {
      setSavingGoal(false);
    }
  }

  async function handlePhotoSelected(file: File | undefined) {
    if (!file) return;
    setPhotoMsg({ kind: "idle", text: "" });
    setPresetSaved(false);
    try {
      const compressed = await readAndCompressImage(file);
      setPhotoDataUrl(compressed);
    } catch (err: unknown) {
      setPhotoMsg({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    }
  }

  async function handleAnalyzePhoto() {
    if (!photoDataUrl) return;
    setAnalyzingPhoto(true);
    setPhotoMsg({ kind: "idle", text: "" });
    try {
      const res = await analyzeFoodPhoto(photoDataUrl, null);
      setPresetName(res.name);
      setPresetCal(String(Math.round(res.calories)));
      setPresetCarbs(String(Math.round(res.carbsG)));
      setPresetProtein(String(Math.round(res.proteinG)));
      setPresetFat(String(Math.round(res.fatG)));
      setPhotoMsg({ kind: "success", text: t.presetForm.aiFilledBanner });
    } catch (err: unknown) {
      setPhotoMsg({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setAnalyzingPhoto(false);
    }
  }

  async function handleSaveOnboardingPreset() {
    const trimmedName = presetName.trim();
    if (!trimmedName) {
      setPhotoMsg({ kind: "error", text: t.presetForm.nameRequired });
      return;
    }
    setSavingPreset(true);
    setPhotoMsg({ kind: "idle", text: "" });
    try {
      await saveFoodPreset({
        id: null,
        categoryId: null,
        name: trimmedName,
        icon: "utensils",
        calories: Math.max(0, Number.parseFloat(presetCal) || 0),
        carbsG: Math.max(0, Number.parseFloat(presetCarbs) || 0),
        proteinG: Math.max(0, Number.parseFloat(presetProtein) || 0),
        fatG: Math.max(0, Number.parseFloat(presetFat) || 0),
        note: "",
        imageBase64: photoDataUrl,
        keepExistingImage: false,
      });
      setPresetSaved(true);
      setPhotoMsg({ kind: "success", text: t.onboarding.photoSavedPreset });
    } catch (err: unknown) {
      setPhotoMsg({
        kind: "error",
        text: formatError(err, t.common.unknownError),
      });
    } finally {
      setSavingPreset(false);
    }
  }

  const selectedOtherCfg =
    OTHER_PROVIDERS.find((p) => p.id === otherProvider) ?? OTHER_PROVIDERS[0];

  return (
    <div className="fixed inset-0 z-40 bg-slate-50 dark:bg-slate-950 flex justify-center overflow-y-auto">
      <div className="w-full max-w-md min-h-dvh flex flex-col px-4 safe-top safe-bottom pb-8">
        {/* Top Bar with Mini Coffee Progress Pill & Debug Close */}
        <header className="pt-3 pb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={appLogo}
              alt="Calorust"
              className="w-8 h-8 rounded-xl shadow-xs shrink-0"
            />
            <span className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
              Calorust
            </span>
            {isDebug && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                <Bug className="w-3 h-3" />
                {t.onboarding.debugBadge}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {step !== "done" && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 text-[11px] font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                <Coffee className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>{coffeeFillPct}%</span>
              </div>
            )}

            {isDebug ? (
              <button
                type="button"
                onClick={onComplete}
                aria-label={t.common.close}
                className="w-8 h-8 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              step !== "done" && (
                <button
                  type="button"
                  onClick={finishOnboarding}
                  className="text-xs font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 px-2 py-1"
                >
                  {t.onboarding.skip}
                </button>
              )
            )}
          </div>
        </header>

        {/* Main Step Card */}
        <main className="flex-1 flex flex-col justify-between gap-4">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
            {/* STEP 1: WELCOME + LANGUAGE + THEME */}
            {step === "welcome" && (
              <>
                <div className="text-center space-y-2 pt-1">
                  <img
                    src={appLogo}
                    alt="Calorust"
                    className="w-16 h-16 rounded-2xl mx-auto shadow-md"
                  />
                  <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    {t.onboarding.welcomeTitle}
                  </h1>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {t.onboarding.welcomeSubtitle}
                  </p>
                </div>

                {/* Language Selector */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.settingsView.languageTitle}
                  </p>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                    {(
                      [
                        { value: "th" as const, label: "ไทย", badge: "TH" },
                        { value: "en" as const, label: "English", badge: "EN" },
                      ] as const
                    ).map(({ value, label, badge }) => {
                      const active = lang === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => onLanguageChange(value)}
                          className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all ${
                            active
                              ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs"
                              : "text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                            {badge}
                          </span>
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme Selector */}
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {t.settingsView.themeTitle}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        {
                          value: "light" as const,
                          icon: Sun,
                          swatch: "bg-white border-slate-300",
                        },
                        {
                          value: "latte" as const,
                          icon: Coffee,
                          swatch: "bg-[#f4ece0] border-[#8b5e3c]",
                        },
                        {
                          value: "matcha" as const,
                          icon: Leaf,
                          swatch: "bg-[#eef3ea] border-[#4b7043]",
                        },
                        {
                          value: "lavender" as const,
                          icon: Flower2,
                          swatch: "bg-[#9f7ed4] border-[#4e22a8]",
                        },
                        {
                          value: "dark" as const,
                          icon: Moon,
                          swatch: "bg-slate-900 border-slate-600",
                        },
                        {
                          value: "system" as const,
                          icon: Monitor,
                          swatch:
                            "bg-gradient-to-br from-white to-slate-800 border-slate-400",
                        },
                      ] as const
                    ).map(({ value, icon: Icon, swatch }) => {
                      const active = currentTheme === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => onThemeChange(value)}
                          className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-1 rounded-2xl border text-xs font-semibold transition-all ${
                            active
                              ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-xs"
                              : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400"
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

                <CoachTip
                  label={t.onboarding.tipLabel}
                  text={t.onboarding.welcomeTip}
                />
              </>
            )}

            {/* STEP 2: API KEY */}
            {step === "api" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <KeyRound className="w-5 h-5" />
                    </span>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                        {t.onboarding.apiTitle}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.onboarding.apiSubtitle}
                      </p>
                    </div>
                  </div>
                </div>

                {settings?.hasApiKey && (
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      {t.onboarding.apiSavedBadge} (
                      {settings.aiProvider === "gemini"
                        ? settings.geminiApiKeyMasked || "Gemini"
                        : settings.aiProvider}
                      )
                    </span>
                  </div>
                )}

                {/* Gemini vs Other Model Switcher */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setApiTab("gemini");
                      setApiMsg({ kind: "idle", text: "" });
                    }}
                    className={`py-2 rounded-xl text-xs font-bold transition-all ${
                      apiTab === "gemini"
                        ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {t.onboarding.apiGeminiTab}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setApiTab("other");
                      setApiMsg({ kind: "idle", text: "" });
                    }}
                    className={`py-2 rounded-xl text-xs font-bold transition-all ${
                      apiTab === "other"
                        ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {t.onboarding.apiOtherTab}
                  </button>
                </div>

                {apiTab === "gemini" ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type={showGeminiKey ? "text" : "password"}
                          value={geminiKeyInput}
                          onChange={(e) => setGeminiKeyInput(e.target.value)}
                          placeholder="AIzaSy..."
                          className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGeminiKey((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400"
                        >
                          {showGeminiKey ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openExternalUrl(AI_STUDIO_URL)}
                        title={t.settingsView.openAiStudioKey}
                        className="w-10 h-10 shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400 text-emerald-600 dark:text-emerald-400 flex items-center justify-center"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Collapsible How-To Gemini API Key Tip (same as Settings) */}
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => setAiTipOpen((o) => !o)}
                        aria-expanded={aiTipOpen}
                        className="w-full flex items-center justify-between gap-2 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Info className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="truncate">
                            {t.settingsView.aiHowToTitle}
                          </span>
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
                                  void openExternalUrl(AI_STUDIO_URL)
                                }
                                className="font-semibold text-emerald-600 dark:text-emerald-400 underline underline-offset-2 break-all text-left"
                              >
                                {AI_STUDIO_URL}
                              </button>
                            </li>
                            {t.settingsView.aiHowToSteps.map((stepText) => (
                              <li key={stepText}>{stepText}</li>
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
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {OTHER_PROVIDERS.map((p) => {
                        const active = otherProvider === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setOtherProvider(p.id);
                              setOtherModelInput(p.defaultModel);
                              setApiMsg({ kind: "idle", text: "" });
                            }}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                              active
                                ? "bg-emerald-500 border-emerald-500 text-white"
                                : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type={showOtherKey ? "text" : "password"}
                          value={otherKeyInput}
                          onChange={(e) => setOtherKeyInput(e.target.value)}
                          placeholder={selectedOtherCfg.placeholder}
                          className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-3.5 pr-10 py-2.5 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowOtherKey((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400"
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
                            void openExternalUrl(selectedOtherCfg.keyUrl!)
                          }
                          className="w-10 h-10 shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400 text-emerald-600 dark:text-emerald-400 flex items-center justify-center"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {selectedOtherCfg.needsBaseUrl && (
                      <input
                        type="url"
                        value={otherBaseUrlInput}
                        onChange={(e) => setOtherBaseUrlInput(e.target.value)}
                        placeholder="http://localhost:11434/v1"
                        className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    )}

                    <input
                      type="text"
                      value={otherModelInput}
                      onChange={(e) => setOtherModelInput(e.target.value)}
                      placeholder={t.settingsView.otherModelPlaceholder}
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={apiBusy}
                  onClick={() => void handleTestApi()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50"
                >
                  {apiBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  {t.settingsView.testConnection}
                </button>

                {apiMsg.kind !== "idle" && (
                  <div
                    className={`rounded-2xl px-3 py-2 text-xs ${
                      apiMsg.kind === "success"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                        : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                    }`}
                  >
                    {apiMsg.text}
                  </div>
                )}

                <CoachTip
                  label={t.onboarding.tipLabel}
                  text={t.onboarding.apiTip}
                />
              </>
            )}

            {/* STEP 3: TDEE CALCULATOR */}
            {step === "tdee" && (
              <>
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-2xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Calculator className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {t.onboarding.tdeeTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.onboarding.tdeeSubtitle}
                    </p>
                  </div>
                </div>

                {/* Gender */}
                <div className="grid grid-cols-2 gap-2">
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGender(g)}
                      className={`py-2 rounded-2xl border text-xs font-bold transition-all ${
                        gender === g
                          ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {g === "male" ? t.settingsView.male : t.settingsView.female}
                    </button>
                  ))}
                </div>

                {/* Age / Weight / Height */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {t.settingsView.ageLabel}
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {t.settingsView.weightLabel}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      {t.settingsView.heightLabel}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Activity */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {t.settingsView.activityLabel}
                  </label>
                  <select
                    value={activity}
                    onChange={(e) =>
                      setActivity(e.target.value as ActivityLevel)
                    }
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {ACTIVITY_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {t.settingsView.activities[lvl]}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Fitness Goal */}
                <div className="grid grid-cols-3 gap-1.5">
                  {FITNESS_GOALS.map((fg) => (
                    <button
                      key={fg}
                      type="button"
                      onClick={() => setFitnessGoal(fg)}
                      className={`py-2 px-1 rounded-2xl border text-xs font-bold transition-all ${
                        fitnessGoal === fg
                          ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                          : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {t.settingsView.fitnessGoals[fg]}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={tdeeLoading}
                  onClick={() => void handleCalculateTdee()}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl bg-sky-500 hover:bg-sky-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50"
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
                  <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3 space-y-1 text-xs">
                    <p className="font-bold text-emerald-700 dark:text-emerald-300">
                      {t.onboarding.tdeeResultNote(
                        tdeeResult.bmr,
                        tdeeResult.tdee,
                      )}
                    </p>
                    <p className="text-slate-700 dark:text-slate-200 tabular-nums">
                      {t.settingsView.recommendedPrefix}{" "}
                      <strong>
                        {Math.round(tdeeResult.recommendedGoal.calories).toLocaleString()}{" "}
                        kcal
                      </strong>{" "}
                      · C {Math.round(tdeeResult.recommendedGoal.carbsG)}g · P{" "}
                      {Math.round(tdeeResult.recommendedGoal.proteinG)}g · F{" "}
                      {Math.round(tdeeResult.recommendedGoal.fatG)}g
                    </p>
                  </div>
                )}

                <CoachTip
                  label={t.onboarding.tipLabel}
                  text={t.onboarding.tdeeTip}
                />
              </>
            )}

            {/* STEP 4: EDITABLE GOAL SUMMARY */}
            {step === "goal" && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Target className="w-5 h-5" />
                    </span>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                        {t.onboarding.goalTitle}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.onboarding.goalSubtitle}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {goalFromTdee ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                      <Check className="w-3.5 h-3.5" />
                      {t.onboarding.goalFromTdee}
                    </span>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const nextMode = !ratioMode;
                      setRatioMode(nextMode);
                      setGoalError(null);
                      if (nextMode) {
                        const r = ratiosFromGoal(goal);
                        setCarbsPct(r.c);
                        setProteinPct(r.p);
                        setFatPct(r.f);
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                      ratioMode
                        ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                        : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                    }`}
                  >
                    {ratioMode
                      ? t.settingsView.ratioModeActive
                      : t.settingsView.switchToRatioMode}
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {t.settingsView.caloriesGoalLabel}
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={goalInputs.calories}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setGoalInputs((prev) => ({ ...prev, calories: raw }));
                        const nextCal = Math.max(
                          0,
                          Number.parseInt(raw, 10) || 0,
                        );
                        if (ratioMode) {
                          applyRatioToGoal(
                            nextCal,
                            carbsPct,
                            proteinPct,
                            fatPct,
                            true,
                          );
                        } else {
                          setGoal((prev) => ({ ...prev, calories: nextCal }));
                        }
                      }}
                      onBlur={() =>
                        setGoalInputs((prev) => ({
                          ...prev,
                          calories: String(goal.calories),
                        }))
                      }
                      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 py-3 text-lg font-extrabold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                          applyRatioToGoal(
                            goal.calories,
                            next,
                            proteinPct,
                            fatPct,
                          );
                        }}
                      />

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
                          applyRatioToGoal(
                            goal.calories,
                            carbsPct,
                            next,
                            fatPct,
                          );
                        }}
                      />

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
                          applyRatioToGoal(
                            goal.calories,
                            carbsPct,
                            proteinPct,
                            next,
                          );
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
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1">
                            {t.logModal.carbsLabel}
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={goalInputs.carbsG}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setGoalInputs((prev) => ({
                                ...prev,
                                carbsG: raw,
                              }));
                              setGoal((prev) => ({
                                ...prev,
                                carbsG: Math.max(
                                  0,
                                  Number.parseInt(raw, 10) || 0,
                                ),
                              }));
                            }}
                            onBlur={() =>
                              setGoalInputs((prev) => ({
                                ...prev,
                                carbsG: String(goal.carbsG),
                              }))
                            }
                            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-sky-600 dark:text-sky-400 mb-1">
                            {t.logModal.proteinLabel}
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={goalInputs.proteinG}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setGoalInputs((prev) => ({
                                ...prev,
                                proteinG: raw,
                              }));
                              setGoal((prev) => ({
                                ...prev,
                                proteinG: Math.max(
                                  0,
                                  Number.parseInt(raw, 10) || 0,
                                ),
                              }));
                            }}
                            onBlur={() =>
                              setGoalInputs((prev) => ({
                                ...prev,
                                proteinG: String(goal.proteinG),
                              }))
                            }
                            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-violet-600 dark:text-violet-400 mb-1">
                            {t.logModal.fatLabel}
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={goalInputs.fatG}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setGoalInputs((prev) => ({ ...prev, fatG: raw }));
                              setGoal((prev) => ({
                                ...prev,
                                fatG: Math.max(
                                  0,
                                  Number.parseInt(raw, 10) || 0,
                                ),
                              }));
                            }}
                            onBlur={() =>
                              setGoalInputs((prev) => ({
                                ...prev,
                                fatG: String(goal.fatG),
                              }))
                            }
                            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {t.onboarding.goalEditableHint}
                      </p>
                    </>
                  )}
                </div>

                {goalError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {goalError}
                  </p>
                )}

                <CoachTip
                  label={t.onboarding.tipLabel}
                  text={t.onboarding.goalTip}
                />
              </>
            )}

            {/* STEP 5: TRY PHOTO & ADD TO PRESET */}
            {step === "tryPhoto" && (
              <>
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Camera className="w-5 h-5" />
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {t.onboarding.photoTitle}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.onboarding.photoSubtitle}
                    </p>
                  </div>
                </div>

                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    void handlePhotoSelected(e.target.files?.[0]);
                    e.currentTarget.value = "";
                  }}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handlePhotoSelected(e.target.files?.[0]);
                    e.currentTarget.value = "";
                  }}
                />

                {photoDataUrl ? (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-[16/10] bg-slate-100 dark:bg-slate-800">
                    <img
                      src={photoDataUrl}
                      alt="Food preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl(null)}
                      aria-label={t.logModal.removePhoto}
                      className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 transition-colors"
                    >
                      <Camera className="w-5 h-5" />
                      <span>{t.onboarding.photoTake}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="flex flex-col items-center justify-center gap-1.5 py-5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-emerald-400 transition-colors"
                    >
                      <ImagePlus className="w-5 h-5" />
                      <span>{t.onboarding.photoPick}</span>
                    </button>
                  </div>
                )}

                {photoDataUrl && hasConfiguredApi && (
                  <button
                    type="button"
                    disabled={analyzingPhoto}
                    onClick={() => void handleAnalyzePhoto()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl bg-violet-500 hover:bg-violet-600 text-white py-2.5 text-xs font-bold shadow-xs disabled:opacity-50"
                  >
                    {analyzingPhoto ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {analyzingPhoto
                      ? t.onboarding.photoAnalyzing
                      : t.onboarding.photoAnalyzeAi}
                  </button>
                )}

                {!hasConfiguredApi && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.onboarding.photoNoKeyHint}
                  </p>
                )}

                {/* Preset quick fields */}
                <div className="space-y-2">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => {
                      setPresetName(e.target.value);
                      setPresetSaved(false);
                    }}
                    placeholder={t.onboarding.photoNamePlaceholder}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        kcal
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={presetCal}
                        onChange={(e) => setPresetCal(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-amber-600 mb-0.5">
                        C (g)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={presetCarbs}
                        onChange={(e) => setPresetCarbs(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-sky-600 mb-0.5">
                        P (g)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={presetProtein}
                        onChange={(e) => setPresetProtein(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-violet-600 mb-0.5">
                        F (g)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={presetFat}
                        onChange={(e) => setPresetFat(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5 text-xs font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingPreset || presetSaved}
                    onClick={() => void handleSaveOnboardingPreset()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 py-2.5 text-xs font-bold disabled:opacity-60 transition-colors"
                  >
                    {savingPreset ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : presetSaved ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" />
                    )}
                    {presetSaved
                      ? t.onboarding.photoSavedPreset
                      : t.onboarding.photoSavePreset}
                  </button>
                </div>

                {photoMsg.kind !== "idle" && (
                  <div
                    className={`rounded-2xl px-3 py-2 text-xs ${
                      photoMsg.kind === "success"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
                        : "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
                    }`}
                  >
                    {photoMsg.text}
                  </div>
                )}

                <CoachTip
                  label={t.onboarding.tipLabel}
                  text={t.onboarding.photoTip}
                />
              </>
            )}

            {/* STEP 6: DONE + MINI APP TOUR */}
            {step === "done" && (
              <>
                <div className="text-center space-y-2 pt-1">
                  <div className="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 mx-auto flex items-center justify-center shadow-sm">
                    <Coffee className="w-8 h-8" />
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                    {t.onboarding.doneTitle}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.onboarding.doneSubtitle}
                  </p>
                </div>

                <div className="space-y-2">
                  {t.onboarding.tourItems.map((item, idx) => {
                    const icons = [Flame, Camera, BookOpen, CalendarDays];
                    const Icon = icons[idx] ?? Sparkles;
                    return (
                      <div
                        key={item.title}
                        className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 p-3 flex items-start gap-3"
                      >
                        <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {item.title}
                          </p>
                          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Bottom Action Footer */}
          <div className="flex items-center gap-2 pt-1">
            {stepIndex > 0 && step !== "done" && (
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center justify-center gap-1 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                {t.onboarding.back}
              </button>
            )}

            {(step === "api" ||
              step === "tdee" ||
              step === "goal" ||
              step === "tryPhoto") && (
              <button
                type="button"
                onClick={() => {
                  const nextStep = STEP_ORDER[stepIndex + 1];
                  if (nextStep) goToStepWithCoffee(nextStep);
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 transition-colors"
              >
                {t.onboarding.skip}
              </button>
            )}

            {step === "welcome" && (
              <button
                type="button"
                onClick={() => goToStepWithCoffee("api")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-3 text-sm font-bold shadow-sm transition-colors"
              >
                <span>{t.onboarding.next}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === "api" && (
              <button
                type="button"
                disabled={apiBusy}
                onClick={() => void handleSaveApiAndContinue()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-3 text-sm font-bold shadow-sm disabled:opacity-50 transition-colors"
              >
                {apiBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.onboarding.next}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === "tdee" && (
              <button
                type="button"
                onClick={() => goToStepWithCoffee("goal")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-3 text-sm font-bold shadow-sm transition-colors"
              >
                <span>{t.onboarding.next}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === "goal" && (
              <button
                type="button"
                disabled={savingGoal}
                onClick={() => void handleSaveGoalAndContinue()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-3 text-sm font-bold shadow-sm disabled:opacity-50 transition-colors"
              >
                {savingGoal && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.onboarding.next}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === "tryPhoto" && (
              <button
                type="button"
                onClick={() => goToStepWithCoffee("done")}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-3 text-sm font-bold shadow-sm transition-colors"
              >
                <span>{t.onboarding.next}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {step === "done" && (
              <button
                type="button"
                onClick={finishOnboarding}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-3.5 text-sm font-extrabold shadow-md transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>{t.onboarding.doneStartBtn}</span>
              </button>
            )}
          </div>
        </main>
      </div>

      {/* Coffee Map Pouring Transition Overlay (shown between steps) */}
      {transition && (
        <CoffeeBrewOverlay
          fromStepIndex={transition.fromStepIndex}
          toStepIndex={transition.toStepIndex}
          mapSteps={t.onboarding.mapSteps}
          brewingTitle={t.onboarding.brewingTitle}
          brewingReady={t.onboarding.brewingReady}
          nextStepLabel={
            transition.toStepIndex < t.onboarding.mapSteps.length
              ? t.onboarding.brewingNextLabel(
                  t.onboarding.mapSteps[transition.toStepIndex],
                )
              : null
          }
          tapToContinue={t.onboarding.tapToContinue}
          onComplete={() => {
            const target = transition.targetStep;
            setTransition(null);
            setStep(target);
          }}
        />
      )}
    </div>
  );
}
