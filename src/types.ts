export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export type GoalStatus = "empty" | "under" | "onTarget" | "over";

export type PrimaryGoalMetric = "calories" | "carbs" | "protein" | "fat";

export const PRIMARY_METRIC_ORDER: readonly PrimaryGoalMetric[] = [
  "calories",
  "carbs",
  "protein",
  "fat",
];

export function normalizePrimaryMetrics(
  metrics?: readonly PrimaryGoalMetric[] | null,
): PrimaryGoalMetric[] {
  if (!metrics || metrics.length === 0) return ["calories"];
  const normalized = PRIMARY_METRIC_ORDER.filter((m) => metrics.includes(m));
  return normalized.length > 0 ? normalized : ["calories"];
}

export function isDefaultPrimaryMetrics(
  metrics: readonly PrimaryGoalMetric[],
): boolean {
  return metrics.length === 1 && metrics[0] === "calories";
}

export interface FoodLog {
  id: number;
  date: string;
  mealType: MealType;
  name: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  note: string;
  imagePath: string | null;
  createdAt: string;
}

export interface SaveFoodLogInput {
  id?: number | null;
  date: string;
  mealType: MealType;
  name: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  note: string;
  imageBase64?: string | null;
  keepExistingImage?: boolean;
  existingImagePath?: string | null;
  presetCategoryId?: number | null;
  presetIcon?: string | null;
  saveAsPreset?: boolean;
}

export interface CropTransform {
  zoom: number;
  x: number;
  y: number;
}

export type PhotoAttachment =
  | { kind: "none" }
  | { kind: "existing"; path: string; previewUrl: string | null }
  | {
      kind: "new";
      dataUrl: string;
      originalDataUrl: string;
      cropTransform?: CropTransform;
      originalExistingPath?: string;
    };

export interface DailyGoal {
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  targetMinPct: number;
  targetMaxPct: number;
  primaryMetrics: PrimaryGoalMetric[];
}

export interface DaySummary {
  date: string;
  totalCalories: number;
  totalCarbsG: number;
  totalProteinG: number;
  totalFatG: number;
  logCount: number;
  goal: DailyGoal;
  status: GoalStatus;
}

export interface DayDetail {
  summary: DaySummary;
  logs: FoodLog[];
}

export interface GeminiAnalysisResult {
  name: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  servingDescription: string;
  confidence: "high" | "medium" | "low";
  notes: string;
}

export interface GeminiQuotaInfo {
  model: string;
  modelDisplayName: string;
  inputTokenLimit: number;
  outputTokenLimit: number;
  todayRequests: number;
  todayPromptTokens: number;
  todayOutputTokens: number;
  todayTotalTokens: number;
  totalRequests: number;
  totalTokens: number;
  serverRemainingSupported: boolean;
  usageDashboardUrl: string;
}

export type Gender = "male" | "female";

export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "veryActive";

export type FitnessGoal = "lose" | "maintain" | "gain";

export interface TdeeInput {
  gender: Gender;
  age: number;
  weightKg: number;
  heightCm: number;
  activity: ActivityLevel;
  fitnessGoal: FitnessGoal;
}

export interface TdeeResult {
  bmr: number;
  tdee: number;
  recommendedGoal: DailyGoal;
}

export type ThemeMode =
  | "light"
  | "dark"
  | "latte"
  | "matcha"
  | "lavender"
  | "system";

export type ResolvedTheme =
  | "light"
  | "latte"
  | "matcha"
  | "lavender"
  | "dark";

export type Language = "th" | "en";

export interface MealColors {
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
}

export const DEFAULT_MEAL_COLORS: MealColors = {
  breakfast: "#9EDBED",
  lunch: "#FCBA58",
  dinner: "#DA4B52",
  snack: "#7B1760",
};

export type AiProvider =
  | "gemini"
  | "openai"
  | "openrouter"
  | "anthropic"
  | "groq"
  | "custom";

export type OtherAiProvider = Exclude<AiProvider, "gemini">;

export interface AppSettings {
  geminiApiKeyMasked: string;
  hasApiKey: boolean;
  apiKeySource: "settings" | "env" | "none";
  geminiModel: string;
  aiProvider: AiProvider;
  otherApiKeyMasked: string;
  hasOtherApiKey: boolean;
  otherModel: string;
  otherBaseUrl: string;
  theme: ThemeMode;
  language: Language;
  mealColors: MealColors;
  hasDailyGoal: boolean;
  appVersion: string;
  hasGithubToken: boolean;
}

export type AppUpdateStatus = "upToDate" | "updateAvailable" | "privateRepo";

export interface AppUpdateInfo {
  currentVersion: string;
  status: AppUpdateStatus;
  latestVersion: string | null;
  releaseNotes: string | null;
  downloadUrl: string | null;
  releasesPageUrl: string;
}

export type ExportCsvKind = "calories" | "presets";

export type ExportCaloriesRange = "all" | "year" | "month" | "week";

export interface ExportCsvResult {
  filename: string;
  savedPath: string;
  rowCount: number;
  cancelled?: boolean;
}

export interface CsvExportPayload {
  filename: string;
  content: string;
  rowCount: number;
}

export interface PresetCategory {
  id: number;
  slug: string | null;
  name: string;
  icon: string;
  sortOrder: number;
  isSystem: boolean;
}

export interface SavePresetCategoryInput {
  id?: number | null;
  name: string;
  icon: string;
}

export interface FoodPreset {
  id: number;
  categoryId: number | null;
  name: string;
  icon: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  note: string;
  imagePath: string | null;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaveFoodPresetInput {
  id?: number | null;
  categoryId: number | null;
  name: string;
  icon: string;
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  note: string;
  imageBase64?: string | null;
  keepExistingImage?: boolean;
}

export type ActiveTab = "today" | "calendar" | "camera" | "presets" | "settings";

export const MEAL_ORDER: readonly MealType[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
];

export const STATUS_DOT_CLASS: Record<GoalStatus, string> = {
  onTarget: "bg-emerald-500",
  under: "bg-amber-400",
  over: "bg-rose-500",
  empty: "bg-slate-300 dark:bg-slate-700",
};
