import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  DailyGoal,
  DayDetail,
  DaySummary,
  FoodLog,
  GeminiAnalysisResult,
  SaveFoodLogInput,
  TdeeInput,
  TdeeResult,
} from "./types";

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

export function analyzeFoodPhoto(
  imageBase64: string,
  note: string | null,
): Promise<GeminiAnalysisResult> {
  return invoke<GeminiAnalysisResult>("analyze_food_photo", {
    imageBase64,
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
}): Promise<AppSettings> {
  return invoke<AppSettings>("save_settings", params);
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

export function formatError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ";
}
