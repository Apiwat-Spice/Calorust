import { useEffect, useState } from "react";
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Monitor,
  Moon,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import {
  calculateTdee,
  formatError,
  getGoal,
  saveSettings,
  testGeminiConnection,
  updateGoal,
} from "../api";
import type {
  ActivityLevel,
  AppSettings,
  DailyGoal,
  FitnessGoal,
  Gender,
  TdeeResult,
  ThemeMode,
} from "../types";

interface SettingsViewProps {
  settings: AppSettings | null;
  onSettingsUpdated: (next: AppSettings) => void;
  onGoalUpdated: () => void;
}

const GEMINI_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite (แนะนำ · เร็วและฟรี)" },
  { id: "gemini-flash-lite-latest", label: "Gemini Flash Lite Latest (อัปเดตอัตโนมัติ)" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite (สำรอง)" },
  { id: "gemini-3.7-flash", label: "Gemini 3.7 Flash (วิเคราะห์ละเอียดขึ้น)" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (รุ่นล่าสุด)" },
] as const;

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string }[] = [
  { value: "sedentary", label: "นั่งทำงานเป็นหลัก (ไม่ออกกำลังกาย)" },
  { value: "light", label: "ออกกำลังกายเบาๆ (1–3 วัน/สัปดาห์)" },
  { value: "moderate", label: "ออกกำลังกายปานกลาง (3–5 วัน/สัปดาห์)" },
  { value: "active", label: "ออกกำลังกายหนัก (6–7 วัน/สัปดาห์)" },
  { value: "veryActive", label: "ออกกำลังกายหนักมาก / งานใช้แรง" },
];

const FITNESS_GOAL_OPTIONS: { value: FitnessGoal; label: string }[] = [
  { value: "lose", label: "ลดไขมัน" },
  { value: "maintain", label: "คงน้ำหนัก" },
  { value: "gain", label: "เพิ่มกล้ามเนื้อ" },
];

const RATIO_PRESETS = [
  { label: "สมดุล 45/30/25", c: 45, p: 30, f: 25 },
  { label: "โปรตีนสูง 35/40/25", c: 35, p: 40, f: 25 },
  { label: "คาร์บต่ำ 20/35/45", c: 20, p: 35, f: 45 },
] as const;

type BannerState =
  | { kind: "idle" }
  | { kind: "success"; text: string }
  | { kind: "error"; text: string };

function gramsFromRatio(
  calories: number,
  carbsPct: number,
  proteinPct: number,
  fatPct: number,
): DailyGoal {
  return {
    calories: Math.max(0, Math.round(calories)),
    carbsG: Math.max(0, Math.round((calories * (carbsPct / 100)) / 4)),
    proteinG: Math.max(0, Math.round((calories * (proteinPct / 100)) / 4)),
    fatG: Math.max(0, Math.round((calories * (fatPct / 100)) / 9)),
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
  onSettingsUpdated,
  onGoalUpdated,
}: SettingsViewProps) {
  // Gemini section
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState(
    settings?.geminiModel || "gemini-3.5-flash-lite",
  );
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiBanner, setAiBanner] = useState<BannerState>({ kind: "idle" });

  // Goal section
  const [goal, setGoal] = useState<DailyGoal>({
    calories: 2000,
    carbsG: 225,
    proteinG: 150,
    fatG: 56,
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
      setGeminiModel(settings.geminiModel);
    }
  }, [settings?.geminiModel]);

  useEffect(() => {
    let cancelled = false;
    getGoal()
      .then((g) => {
        if (cancelled) return;
        setGoal(g);
        const ratios = ratiosFromGoal(g);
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
    setGoal(gramsFromRatio(nextCal, c, p, f));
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
      });
      onSettingsUpdated(updated);
      setApiKeyInput("");
      setAiBanner({ kind: "success", text: "บันทึกการตั้งค่า Gemini เรียบร้อยแล้ว" });
    } catch (err: unknown) {
      setAiBanner({ kind: "error", text: formatError(err) });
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
      setAiBanner({ kind: "error", text: formatError(err) });
    } finally {
      setTestingAi(false);
    }
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    if (ratioMode && pctSum !== 100) {
      setGoalBanner({
        kind: "error",
        text: `ผลรวมสัดส่วนต้องเท่ากับ 100% (ตอนนี้ ${pctSum}%)`,
      });
      return;
    }

    setSavingGoal(true);
    setGoalBanner({ kind: "idle" });
    try {
      const saved = await updateGoal(goal);
      setGoal(saved);
      onGoalUpdated();
      setGoalBanner({ kind: "success", text: "บันทึกเป้าหมายรายวันแล้ว" });
    } catch (err: unknown) {
      setGoalBanner({ kind: "error", text: formatError(err) });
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
      setTdeeError(formatError(err));
    } finally {
      setTdeeLoading(false);
    }
  }

  async function handleApplyTdee(recommended: DailyGoal) {
    setGoal(recommended);
    const ratios = ratiosFromGoal(recommended);
    setCarbsPct(ratios.c);
    setProteinPct(ratios.p);
    setFatPct(ratios.f);
    setSavingGoal(true);
    setGoalBanner({ kind: "idle" });
    try {
      await updateGoal(recommended);
      onGoalUpdated();
      setGoalBanner({
        kind: "success",
        text: "นำเป้าหมายจาก TDEE มาใช้งานแล้ว",
      });
    } catch (err: unknown) {
      setGoalBanner({ kind: "error", text: formatError(err) });
    } finally {
      setSavingGoal(false);
    }
  }

  async function handleThemeChange(nextTheme: ThemeMode) {
    try {
      const updated = await saveSettings({
        geminiApiKey: null,
        geminiModel: null,
        theme: nextTheme,
      });
      onSettingsUpdated(updated);
    } catch {
      // Ignore theme persistence failure
    }
  }

  const keySourceBadge =
    settings?.apiKeySource === "settings"
      ? {
          text: "ตั้งค่าแล้วในแอป",
          cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
        }
      : settings?.apiKeySource === "env"
        ? {
            text: "ใช้จาก .env",
            cls: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
          }
        : {
            text: "ยังไม่ได้ตั้งค่า",
            cls: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
          };

  const currentTheme: ThemeMode = settings?.theme ?? "system";

  return (
    <div className="pb-28">
      <header className="sticky top-0 z-20 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/70 dark:border-slate-800/70 px-4 py-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
          การตั้งค่า
        </p>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">
          เป้าหมาย & Gemini AI
        </h1>
      </header>

      <main className="px-4 pt-4 space-y-4">
        {/* Gemini API Key Section */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <KeyRound className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Gemini API Key
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  รับคีย์ฟรีได้ที่ aistudio.google.com/apikey
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold ${keySourceBadge.cls}`}
            >
              {keySourceBadge.text}
            </span>
          </div>

          {settings?.hasApiKey && settings.geminiApiKeyMasked && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 font-mono">
              คีย์ปัจจุบัน: {settings.geminiApiKeyMasked}
            </div>
          )}

          <div>
            <label
              htmlFor="gemini-key-input"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              ใส่ Gemini API Key ใหม่
            </label>
            <div className="relative">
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
                aria-label={showKey ? "ซ่อนคีย์" : "แสดงคีย์"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showKey ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="gemini-model-select"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              โมเดล AI
            </label>
            <select
              id="gemini-model-select"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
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
              ทดสอบการเชื่อมต่อ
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
              บันทึก
            </button>
          </div>
        </section>

        {/* Daily Goal Section */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Target className="w-4 h-4" />
              </span>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                เป้าหมายรายวัน
              </h2>
            </div>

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
              {ratioMode ? "โหมดสัดส่วน %" : "สลับเป็นโหมด %"}
            </button>
          </div>

          <form onSubmit={handleSaveGoal} className="space-y-3.5">
            <div>
              <label
                htmlFor="goal-calories"
                className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1"
              >
                เป้าหมายแคลอรี่ (kcal/วัน)
              </label>
              <input
                id="goal-calories"
                type="number"
                min={500}
                max={10000}
                value={goal.calories}
                onChange={(e) => {
                  const nextCal = Math.max(0, Number.parseInt(e.target.value, 10) || 0);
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
                  {RATIO_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCarbsPct(preset.c);
                        setProteinPct(preset.p);
                        setFatPct(preset.f);
                        applyRatioToGoal(goal.calories, preset.c, preset.p, preset.f);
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
                      คาร์บ {carbsPct}%
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {goal.carbsG} ก.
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
                      โปรตีน {proteinPct}%
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {goal.proteinG} ก.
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
                      ไขมัน {fatPct}%
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {goal.fatG} ก.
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
                  รวม {pctSum}% {pctSum === 100 ? "✓" : "(ต้องเท่ากับ 100%)"}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="goal-carbs"
                    className="block text-xs font-semibold text-amber-600 dark:text-amber-400 mb-1"
                  >
                    คาร์บ (ก.)
                  </label>
                  <input
                    id="goal-carbs"
                    type="number"
                    min={0}
                    value={goal.carbsG}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        carbsG: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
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
                    โปรตีน (ก.)
                  </label>
                  <input
                    id="goal-protein"
                    type="number"
                    min={0}
                    value={goal.proteinG}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        proteinG: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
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
                    ไขมัน (ก.)
                  </label>
                  <input
                    id="goal-fat"
                    type="number"
                    min={0}
                    value={goal.fatG}
                    onChange={(e) =>
                      setGoal((prev) => ({
                        ...prev,
                        fatG: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                      }))
                    }
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>
            )}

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
              บันทึกเป้าหมาย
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
                ตัวช่วยคำนวณ TDEE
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
                      { value: "male", label: "ชาย" },
                      { value: "female", label: "หญิง" },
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
                      อายุ (ปี)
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
                      น้ำหนัก (กก.)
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
                      ส่วนสูง (ซม.)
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
                    ระดับกิจกรรม
                  </label>
                  <select
                    value={activity}
                    onChange={(e) => {
                      const found = ACTIVITY_OPTIONS.find(
                        (opt) => opt.value === e.target.value,
                      );
                      if (found) setActivity(found.value);
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    {ACTIVITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {FITNESS_GOAL_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFitnessGoal(opt.value)}
                      className={`py-2 rounded-xl text-xs font-semibold transition-colors ${
                        fitnessGoal === opt.value
                          ? "bg-slate-900 dark:bg-emerald-500 text-white"
                          : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {opt.label}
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
                  คำนวณ TDEE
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
                        BMR: <strong className="text-slate-800 dark:text-white">{Math.round(tdeeResult.bmr)}</strong> kcal
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        TDEE: <strong className="text-slate-800 dark:text-white">{Math.round(tdeeResult.tdee)}</strong> kcal
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                      แนะนำ:{" "}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {Math.round(tdeeResult.recommendedGoal.calories)} kcal
                      </strong>{" "}
                      (C {Math.round(tdeeResult.recommendedGoal.carbsG)}g · P{" "}
                      {Math.round(tdeeResult.recommendedGoal.proteinG)}g · F{" "}
                      {Math.round(tdeeResult.recommendedGoal.fatG)}g)
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyTdee(tdeeResult.recommendedGoal)}
                      className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white py-2 text-xs font-bold transition-colors"
                    >
                      ใช้เป้าหมายนี้
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Theme Section */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            ธีมสี
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: "light", label: "สว่าง", icon: Sun },
                { value: "dark", label: "มืด", icon: Moon },
                { value: "system", label: "ตามระบบ", icon: Monitor },
              ] as const
            ).map(({ value, label, icon: Icon }) => {
              const active = currentTheme === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => handleThemeChange(value)}
                  className={`flex flex-col items-center justify-center gap-1.5 py-3 rounded-2xl border text-xs font-semibold transition-all ${
                    active
                      ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
