use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MealType {
    Breakfast,
    Lunch,
    Dinner,
    Snack,
}

impl MealType {
    pub fn as_str(&self) -> &'static str {
        match self {
            MealType::Breakfast => "breakfast",
            MealType::Lunch => "lunch",
            MealType::Dinner => "dinner",
            MealType::Snack => "snack",
        }
    }
}

impl fmt::Display for MealType {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

impl FromStr for MealType {
    type Err = AppError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s.trim().to_ascii_lowercase().as_str() {
            "breakfast" => Ok(MealType::Breakfast),
            "lunch" => Ok(MealType::Lunch),
            "dinner" => Ok(MealType::Dinner),
            "snack" => Ok(MealType::Snack),
            other => Err(AppError::Validation(format!(
                "ประเภทมื้ออาหารไม่ถูกต้อง: {other}"
            ))),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GoalStatus {
    Empty,
    Under,
    OnTarget,
    Over,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PrimaryGoalMetric {
    #[default]
    Calories,
    Carbs,
    Protein,
    Fat,
}

pub const PRIMARY_METRIC_ORDER: [PrimaryGoalMetric; 4] = [
    PrimaryGoalMetric::Calories,
    PrimaryGoalMetric::Carbs,
    PrimaryGoalMetric::Protein,
    PrimaryGoalMetric::Fat,
];

pub fn default_primary_metrics() -> Vec<PrimaryGoalMetric> {
    vec![PrimaryGoalMetric::Calories]
}

pub fn normalize_primary_metrics(metrics: &[PrimaryGoalMetric]) -> Vec<PrimaryGoalMetric> {
    let normalized: Vec<PrimaryGoalMetric> = PRIMARY_METRIC_ORDER
        .iter()
        .copied()
        .filter(|m| metrics.contains(m))
        .collect();
    if normalized.is_empty() {
        default_primary_metrics()
    } else {
        normalized
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodLog {
    pub id: i64,
    pub date: String,
    pub meal_type: MealType,
    pub name: String,
    pub calories: f64,
    pub carbs_g: f64,
    pub protein_g: f64,
    pub fat_g: f64,
    pub note: String,
    pub image_path: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveFoodLogInput {
    pub id: Option<i64>,
    pub date: String,
    pub meal_type: MealType,
    pub name: String,
    pub calories: f64,
    pub carbs_g: f64,
    pub protein_g: f64,
    pub fat_g: f64,
    #[serde(default)]
    pub note: String,
    pub image_base64: Option<String>,
    pub keep_existing_image: Option<bool>,
    #[serde(default)]
    pub existing_image_path: Option<String>,
    #[serde(default)]
    pub preset_category_id: Option<i64>,
    #[serde(default)]
    pub preset_icon: Option<String>,
    #[serde(default)]
    pub save_as_preset: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetCategory {
    pub id: i64,
    pub slug: Option<String>,
    pub name: String,
    pub icon: String,
    pub sort_order: i64,
    pub is_system: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePresetCategoryInput {
    pub id: Option<i64>,
    pub name: String,
    pub icon: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FoodPreset {
    pub id: i64,
    pub category_id: Option<i64>,
    pub name: String,
    pub icon: String,
    pub calories: f64,
    pub carbs_g: f64,
    pub protein_g: f64,
    pub fat_g: f64,
    pub note: String,
    pub image_path: Option<String>,
    pub usage_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveFoodPresetInput {
    pub id: Option<i64>,
    pub category_id: Option<i64>,
    pub name: String,
    pub icon: String,
    pub calories: f64,
    pub carbs_g: f64,
    pub protein_g: f64,
    pub fat_g: f64,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub image_base64: Option<String>,
    #[serde(default)]
    pub keep_existing_image: Option<bool>,
}

pub const DEFAULT_TARGET_MIN_PCT: u32 = 90;
pub const DEFAULT_TARGET_MAX_PCT: u32 = 110;

fn default_target_min_pct() -> u32 {
    DEFAULT_TARGET_MIN_PCT
}

fn default_target_max_pct() -> u32 {
    DEFAULT_TARGET_MAX_PCT
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyGoal {
    pub calories: f64,
    pub carbs_g: f64,
    pub protein_g: f64,
    pub fat_g: f64,
    #[serde(default = "default_target_min_pct")]
    pub target_min_pct: u32,
    #[serde(default = "default_target_max_pct")]
    pub target_max_pct: u32,
    #[serde(default = "default_primary_metrics")]
    pub primary_metrics: Vec<PrimaryGoalMetric>,
}

impl Default for DailyGoal {
    fn default() -> Self {
        Self {
            calories: 2000.0,
            carbs_g: 225.0,
            protein_g: 125.0,
            fat_g: 67.0,
            target_min_pct: DEFAULT_TARGET_MIN_PCT,
            target_max_pct: DEFAULT_TARGET_MAX_PCT,
            primary_metrics: default_primary_metrics(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DaySummary {
    pub date: String,
    pub total_calories: f64,
    pub total_carbs_g: f64,
    pub total_protein_g: f64,
    pub total_fat_g: f64,
    pub log_count: i64,
    pub goal: DailyGoal,
    pub status: GoalStatus,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DayDetail {
    pub summary: DaySummary,
    pub logs: Vec<FoodLog>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeminiAnalysisResult {
    pub name: String,
    pub calories: f64,
    pub carbs_g: f64,
    pub protein_g: f64,
    pub fat_g: f64,
    pub serving_description: String,
    pub confidence: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeminiQuotaInfo {
    pub model: String,
    pub model_display_name: String,
    pub input_token_limit: u64,
    pub output_token_limit: u64,
    pub today_requests: u64,
    pub today_prompt_tokens: u64,
    pub today_output_tokens: u64,
    pub today_total_tokens: u64,
    pub total_requests: u64,
    pub total_tokens: u64,
    pub server_remaining_supported: bool,
    pub usage_dashboard_url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Gender {
    Male,
    Female,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ActivityLevel {
    Sedentary,
    Light,
    Moderate,
    Active,
    VeryActive,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FitnessGoal {
    Lose,
    Maintain,
    Gain,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TdeeInput {
    pub gender: Gender,
    pub age: u32,
    pub weight_kg: f64,
    pub height_cm: f64,
    pub activity: ActivityLevel,
    pub fitness_goal: FitnessGoal,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TdeeResult {
    pub bmr: f64,
    pub tdee: f64,
    pub recommended_goal: DailyGoal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MealColors {
    pub breakfast: String,
    pub lunch: String,
    pub dinner: String,
    pub snack: String,
}

impl Default for MealColors {
    fn default() -> Self {
        Self {
            breakfast: "#9EDBED".to_string(),
            lunch: "#FCBA58".to_string(),
            dinner: "#DA4B52".to_string(),
            snack: "#7B1760".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub gemini_api_key_masked: String,
    pub has_api_key: bool,
    pub api_key_source: String,
    pub gemini_model: String,
    pub ai_provider: String,
    pub other_api_key_masked: String,
    pub has_other_api_key: bool,
    pub other_model: String,
    pub other_base_url: String,
    pub theme: String,
    pub language: String,
    pub meal_colors: MealColors,
    pub has_daily_goal: bool,
    pub app_version: String,
    pub has_github_token: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub status: String,
    pub latest_version: Option<String>,
    pub release_notes: Option<String>,
    pub download_url: Option<String>,
    pub releases_page_url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportCsvResult {
    pub filename: String,
    pub saved_path: String,
    pub row_count: usize,
    pub cancelled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsvExportPayload {
    pub filename: String,
    pub content: String,
    pub row_count: usize,
}

#[derive(Debug, Error)]
pub enum AppError {
    #[error("ข้อมูลไม่ถูกต้อง: {0}")]
    Validation(String),

    #[error("ไม่พบข้อมูลที่ต้องการ: {0}")]
    NotFound(String),

    #[error("เกิดข้อผิดพลาดกับฐานข้อมูล: {0}")]
    Database(String),

    #[error("ไม่สามารถประมวลผลรูปภาพได้: {0}")]
    Image(String),

    #[error("เกิดข้อผิดพลาดกับระบบไฟล์: {0}")]
    Io(String),

    #[error("ยังไม่ได้ตั้งค่า Gemini API Key กรุณาใส่คีย์ในหน้าตั้งค่า (Settings)")]
    MissingApiKey,

    #[error("Gemini API Key ไม่ถูกต้องหรือไม่มีสิทธิ์ใช้งาน กรุณาตรวจสอบคีย์ในหน้าตั้งค่า")]
    InvalidApiKey,

    #[error("เกินโควต้าการใช้งาน Gemini API ชั่วคราว (Rate Limit) กรุณารอสักครู่แล้วลองใหม่ หรือกรอกข้อมูลเอง")]
    RateLimited,

    #[error("เชื่อมต่อ Gemini API ไม่สำเร็จ: {0}")]
    GeminiApi(String),

    #[error("ไม่สามารถอ่านผลลัพธ์จาก Gemini ได้: {0}")]
    GeminiParse(String),
}

impl From<rusqlite::Error> for AppError {
    fn from(err: rusqlite::Error) -> Self {
        AppError::Database(err.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        AppError::Io(err.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(err: serde_json::Error) -> Self {
        AppError::Validation(err.to_string())
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
