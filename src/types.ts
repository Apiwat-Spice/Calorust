export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export type GoalStatus = "empty" | "under" | "onTarget" | "over";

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
}

export interface DailyGoal {
  calories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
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

export type ThemeMode = "light" | "dark" | "system";

export interface AppSettings {
  geminiApiKeyMasked: string;
  hasApiKey: boolean;
  apiKeySource: "settings" | "env" | "none";
  geminiModel: string;
  theme: ThemeMode;
}

export type ActiveTab = "today" | "calendar" | "settings";

export const MEAL_ORDER: readonly MealType[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
];

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "เช้า",
  lunch: "กลางวัน",
  dinner: "เย็น",
  snack: "ของว่าง",
};

export const STATUS_DOT_CLASS: Record<GoalStatus, string> = {
  onTarget: "bg-emerald-500",
  under: "bg-amber-400",
  over: "bg-rose-500",
  empty: "bg-slate-300 dark:bg-slate-700",
};

export const STATUS_LABELS: Record<GoalStatus, string> = {
  onTarget: "ถึงเป้า",
  under: "ยังไม่ถึงเป้า",
  over: "เกินเป้า",
  empty: "ยังไม่มีข้อมูล",
};
