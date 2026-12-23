import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  AppUpdateInfo,
  CsvExportPayload,
  DailyGoal,
  DayDetail,
  DaySummary,
  ExportCaloriesRange,
  ExportCsvKind,
  ExportCsvResult,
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
  requestNotificationPermission?: () => void;
  sendNotificationNow?: (title: string, body: string) => void;
  scheduleNotifications?: (payloadJson: string) => void;
  saveImageToGallery?: (base64DataUrl: string, suggestedName: string) => string;
  shareImage?: (
    base64DataUrl: string,
    suggestedName: string,
    title: string,
    text: string,
  ) => string;
  saveCsvFileAs?: (fileName: string, content: string) => void;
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
  aiProvider?: string | null;
  otherApiKey?: string | null;
  otherModel?: string | null;
  otherBaseUrl?: string | null;
}): Promise<AppSettings> {
  return invoke<AppSettings>("save_settings", {
    geminiApiKey: params.geminiApiKey,
    geminiModel: params.geminiModel,
    theme: params.theme,
    language: params.language ?? null,
    mealColors: params.mealColors ?? null,
    aiProvider: params.aiProvider ?? null,
    otherApiKey: params.otherApiKey ?? null,
    otherModel: params.otherModel ?? null,
    otherBaseUrl: params.otherBaseUrl ?? null,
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

export function sendOsNotificationCommand(
  title: string,
  body: string,
): Promise<void> {
  return invoke<void>("send_os_notification", { title, body });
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
  providerOverride: string | null = null,
  baseUrlOverride: string | null = null,
): Promise<string> {
  return invoke<string>("test_gemini_connection", {
    apiKeyOverride,
    modelOverride,
    providerOverride,
    baseUrlOverride,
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

export type ClearDataScope =
  | "presets"
  | "foodLogs"
  | "apiKeys"
  | "dailyGoal"
  | "all";

export function clearAppData(scope: ClearDataScope): Promise<AppSettings> {
  return invoke<AppSettings>("clear_app_data", { scope });
}

export async function exportCsvData(
  kind: ExportCsvKind,
  range: ExportCaloriesRange | null = null,
): Promise<ExportCsvResult> {
  if (
    typeof window !== "undefined" &&
    typeof window.CaloriRustNative?.saveCsvFileAs === "function"
  ) {
    const payload = await invoke<CsvExportPayload>("prepare_csv_export", {
      kind,
      range,
    });
    return new Promise<ExportCsvResult>((resolve, reject) => {
      const handler = (event: Event) => {
        window.removeEventListener("calorust-save-file-result", handler);
        const detail = (
          event as CustomEvent<{
            ok?: boolean;
            cancelled?: boolean;
            path?: string;
            error?: string;
          }>
        ).detail;
        if (detail?.cancelled) {
          resolve({
            filename: payload.filename,
            savedPath: "",
            rowCount: 0,
            cancelled: true,
          });
          return;
        }
        if (!detail?.ok) {
          reject(new Error(detail?.error || "Failed to save CSV file"));
          return;
        }
        resolve({
          filename: detail.path || payload.filename,
          savedPath: detail.path || payload.filename,
          rowCount: payload.rowCount,
          cancelled: false,
        });
      };
      window.addEventListener("calorust-save-file-result", handler);
      window.CaloriRustNative!.saveCsvFileAs!(
        payload.filename,
        payload.content,
      );
    });
  }
  return invoke<ExportCsvResult>("export_csv_data", { kind, range });
}

export function formatError(
  err: unknown,
  fallback = "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ",
): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return fallback;
}
