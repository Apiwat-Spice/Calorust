import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  AppUpdateInfo,
  DailyGoal,
  DayDetail,
  DaySummary,
  FoodLog,
  FoodPreset,
  GeminiAnalysisResult,
  GeminiQuotaInfo,
  MealColors,
  MealType,
  PresetCategory,
  SaveFoodLogInput,
  SaveFoodPresetInput,
  SavePresetCategoryInput,
  TdeeInput,
  TdeeResult,
} from "./types";

interface CaloriRustNativeBridge {
  openExternalUrl?: (url: string) => void;
}

declare global {
  interface Window {
    CaloriRustNative?: CaloriRustNativeBridge;
  }
}

const imageCache = new Map<string, Promise<string>>();

export function getDayDetail(date: string): Promise<DayDetail> {
  return invoke<DayDetail>("get_day_detail", { date });
}

export function getMonthSummaries(
  year: number,
  month: number,
): Promise<DaySummary[]> {
  return invoke<DaySummary[]>("get_month_summaries", { year, month });
}

export function getRangeSummaries(
  startDate: string,
  endDate: string,
): Promise<DaySummary[]> {
  return invoke<DaySummary[]>("get_range_summaries", { startDate, endDate });
}

export function saveFoodLog(input: SaveFoodLogInput): Promise<FoodLog> {
  return invoke<FoodLog>("save_food_log", { input });
}

export function deleteFoodLog(id: number): Promise<void> {
  return invoke<void>("delete_food_log", { id });
}

export function getFoodImage(imagePath: string): Promise<string> {
  const cached = imageCache.get(imagePath);
  if (cached) return cached;

  const promise = invoke<string>("get_food_image", { imagePath }).catch(
    (err: unknown) => {
      imageCache.delete(imagePath);
      throw err;
    },
  );
  imageCache.set(imagePath, promise);
  return promise;
}

export function downloadFoodImage(
  imageBase64: string,
  suggestedName: string | null = null,
): Promise<string> {
  return invoke<string>("download_food_image", { imageBase64, suggestedName });
}

export function analyzeFoodPhoto(
  imageBase64: string,
  note: string | null,
): Promise<GeminiAnalysisResult> {
  return invoke<GeminiAnalysisResult>("analyze_food_photo", {
    imageBase64,
    note,
  });
}

export function estimateFoodText(
  foodName: string,
  note: string | null,
): Promise<GeminiAnalysisResult> {
  return invoke<GeminiAnalysisResult>("estimate_food_text", {
    foodName,
    note,
  });
}

export function getGoal(): Promise<DailyGoal> {
  return invoke<DailyGoal>("get_goal", {});
}

export function updateGoal(goal: DailyGoal): Promise<DailyGoal> {
  return invoke<DailyGoal>("update_goal", { goal });
}

export function calculateTdee(input: TdeeInput): Promise<TdeeResult> {
  return invoke<TdeeResult>("calculate_tdee", { input });
}

export function getSettings(): Promise<AppSettings> {
  return invoke<AppSettings>("get_settings", {});
}

export function saveSettings(params: {
  geminiApiKey: string | null;
  geminiModel: string | null;
  theme: string | null;
  language?: string | null;
  mealColors?: MealColors | null;
}): Promise<AppSettings> {
  return invoke<AppSettings>("save_settings", {
    geminiApiKey: params.geminiApiKey,
    geminiModel: params.geminiModel,
    theme: params.theme,
    language: params.language ?? null,
    mealColors: params.mealColors ?? null,
  });
}

export async function openExternalUrl(url: string): Promise<void> {
  if (
    typeof window !== "undefined" &&
    typeof window.CaloriRustNative?.openExternalUrl === "function"
  ) {
    window.CaloriRustNative.openExternalUrl(url);
    return;
  }
  await invoke<void>("open_external_url", { url });
}

export function checkAppUpdate(
  githubTokenOverride: string | null = null,
): Promise<AppUpdateInfo> {
  return invoke<AppUpdateInfo>("check_app_update", {
    githubTokenOverride,
  });
}

export function testGeminiConnection(
  apiKeyOverride: string | null,
  modelOverride: string | null = null,
): Promise<string> {
  return invoke<string>("test_gemini_connection", {
    apiKeyOverride,
    modelOverride,
  });
}

export function checkGeminiQuota(
  apiKeyOverride: string | null,
  modelOverride: string | null = null,
): Promise<GeminiQuotaInfo> {
  return invoke<GeminiQuotaInfo>("check_gemini_quota", {
    apiKeyOverride,
    modelOverride,
  });
}

export function listPresetCategories(): Promise<PresetCategory[]> {
  return invoke<PresetCategory[]>("list_preset_categories", {});
}

export function savePresetCategory(
  input: SavePresetCategoryInput,
): Promise<PresetCategory> {
  return invoke<PresetCategory>("save_preset_category", { input });
}

export function deletePresetCategory(id: number): Promise<void> {
  return invoke<void>("delete_preset_category", { id });
}

export function listFoodPresets(
  categoryId: number | null,
  query: string | null,
): Promise<FoodPreset[]> {
  return invoke<FoodPreset[]>("list_food_presets", { categoryId, query });
}

export function saveFoodPreset(
  input: SaveFoodPresetInput,
): Promise<FoodPreset> {
  return invoke<FoodPreset>("save_food_preset", { input });
}

export function deleteFoodPreset(id: number): Promise<void> {
  return invoke<void>("delete_food_preset", { id });
}

export function quickLogPreset(
  presetId: number,
  date: string,
  mealType: MealType,
): Promise<FoodLog> {
  return invoke<FoodLog>("quick_log_preset", { presetId, date, mealType });
}

export function formatError(
  err: unknown,
  fallback = "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ",
): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return fallback;
}
