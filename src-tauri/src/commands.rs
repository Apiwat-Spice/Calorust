use crate::db::{
    Database, DEFAULT_GEMINI_MODEL, DEFAULT_THEME, KV_GEMINI_API_KEY, KV_GEMINI_MODEL, KV_THEME,
};
use crate::gemini;
use crate::images;
use crate::models::{
    AppError, AppSettings, DailyGoal, DayDetail, DaySummary, FoodLog, GeminiAnalysisResult,
    SaveFoodLogInput, TdeeInput, TdeeResult,
};
use crate::nutrition;
use std::path::PathBuf;
use tauri::State;

pub struct AppState {
    pub db: Database,
    pub images_dir: PathBuf,
}

pub fn resolve_api_key(db: &Database) -> Result<(Option<String>, String), AppError> {
    if let Some(saved) = db.get_setting_raw(KV_GEMINI_API_KEY)? {
        let trimmed = saved.trim();
        if !trimmed.is_empty() {
            return Ok((Some(trimmed.to_string()), "settings".to_string()));
        }
    }

    if let Ok(env_key) = std::env::var("GEMINI_API_KEY") {
        let trimmed = env_key.trim();
        if !trimmed.is_empty() {
            return Ok((Some(trimmed.to_string()), "env".to_string()));
        }
    }

    Ok((None, "none".to_string()))
}

fn mask_api_key(key: &str) -> String {
    let chars: Vec<char> = key.chars().collect();
    if chars.len() <= 8 {
        return "••••".to_string();
    }
    let prefix: String = chars[..4].iter().collect();
    let suffix: String = chars[chars.len() - 4..].iter().collect();
    format!("{prefix}••••{suffix}")
}

const RETIRED_GEMINI_MODELS: &[&str] = &[
    "gemini-1.5-flash",
    "gemini-1.5-flash-8b",
    "gemini-1.5-pro",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
];

fn is_retired_model(model: &str) -> bool {
    RETIRED_GEMINI_MODELS
        .iter()
        .any(|retired| retired.eq_ignore_ascii_case(model))
}

fn resolve_model(db: &Database) -> Result<String, AppError> {
    let saved = db
        .get_setting_raw(KV_GEMINI_MODEL)?
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty());

    match saved {
        Some(model) if !is_retired_model(&model) => Ok(model),
        Some(_) => {
            let _ = db.set_setting_raw(KV_GEMINI_MODEL, DEFAULT_GEMINI_MODEL);
            Ok(DEFAULT_GEMINI_MODEL.to_string())
        }
        None => Ok(DEFAULT_GEMINI_MODEL.to_string()),
    }
}

fn build_app_settings(db: &Database) -> Result<AppSettings, AppError> {
    let (key, source) = resolve_api_key(db)?;
    let (has_api_key, masked) = match key {
        Some(k) => (true, mask_api_key(&k)),
        None => (false, String::new()),
    };
    let gemini_model = resolve_model(db)?;
    let theme = db
        .get_setting_raw(KV_THEME)?
        .filter(|t| matches!(t.as_str(), "light" | "dark" | "system"))
        .unwrap_or_else(|| DEFAULT_THEME.to_string());

    Ok(AppSettings {
        gemini_api_key_masked: masked,
        has_api_key,
        api_key_source: source,
        gemini_model,
        theme,
    })
}

#[tauri::command]
pub fn get_day_detail(state: State<'_, AppState>, date: String) -> Result<DayDetail, AppError> {
    state.db.get_day_detail(&date)
}

#[tauri::command]
pub fn get_month_summaries(
    state: State<'_, AppState>,
    year: i32,
    month: u32,
) -> Result<Vec<DaySummary>, AppError> {
    state.db.get_month_summaries(year, month)
}

#[tauri::command]
pub fn get_range_summaries(
    state: State<'_, AppState>,
    start_date: String,
    end_date: String,
) -> Result<Vec<DaySummary>, AppError> {
    state.db.get_range_summaries(&start_date, &end_date)
}

#[tauri::command]
pub fn save_food_log(
    state: State<'_, AppState>,
    input: SaveFoodLogInput,
) -> Result<FoodLog, AppError> {
    let existing_image = if let Some(id) = input.id {
        state
            .db
            .get_food_log(id)?
            .and_then(|existing| existing.image_path)
    } else {
        None
    };

    let has_new_image = input
        .image_base64
        .as_deref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);

    let (next_image_path, image_to_delete_after_save, newly_created_image) = if has_new_image {
        let raw = input.image_base64.as_deref().unwrap_or_default();
        let saved_name = images::save_food_image(&state.images_dir, raw)?;
        (
            Some(saved_name.clone()),
            existing_image,
            Some(saved_name),
        )
    } else if input.keep_existing_image.unwrap_or(true) {
        (existing_image, None, None)
    } else {
        (None, existing_image, None)
    };

    match state.db.save_food_log(&input, next_image_path) {
        Ok(log) => {
            if let Some(old_file) = image_to_delete_after_save {
                images::delete_food_image(&state.images_dir, &old_file);
            }
            Ok(log)
        }
        Err(err) => {
            if let Some(orphan) = newly_created_image {
                images::delete_food_image(&state.images_dir, &orphan);
            }
            Err(err)
        }
    }
}

#[tauri::command]
pub fn delete_food_log(state: State<'_, AppState>, id: i64) -> Result<(), AppError> {
    if let Some(old_image) = state.db.delete_food_log(id)? {
        images::delete_food_image(&state.images_dir, &old_image);
    }
    Ok(())
}

#[tauri::command]
pub fn get_food_image(
    state: State<'_, AppState>,
    image_path: String,
) -> Result<String, AppError> {
    images::load_food_image_data_url(&state.images_dir, &image_path)
}

#[tauri::command]
pub async fn analyze_food_photo(
    state: State<'_, AppState>,
    image_base64: String,
    note: Option<String>,
) -> Result<GeminiAnalysisResult, AppError> {
    let (api_key, _) = resolve_api_key(&state.db)?;
    let api_key = api_key.ok_or(AppError::MissingApiKey)?;
    let model = resolve_model(&state.db)?;
    gemini::analyze_food_photo(&api_key, &model, &image_base64, note.as_deref()).await
}

#[tauri::command]
pub fn get_goal(state: State<'_, AppState>) -> Result<DailyGoal, AppError> {
    state.db.get_goal()
}

#[tauri::command]
pub fn update_goal(state: State<'_, AppState>, goal: DailyGoal) -> Result<DailyGoal, AppError> {
    state.db.update_goal(&goal)
}

#[tauri::command]
pub fn calculate_tdee(input: TdeeInput) -> Result<TdeeResult, AppError> {
    nutrition::calculate_tdee(&input)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, AppError> {
    build_app_settings(&state.db)
}

#[tauri::command]
pub fn save_settings(
    state: State<'_, AppState>,
    gemini_api_key: Option<String>,
    gemini_model: Option<String>,
    theme: Option<String>,
) -> Result<AppSettings, AppError> {
    if let Some(key) = gemini_api_key {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            state.db.delete_setting_raw(KV_GEMINI_API_KEY)?;
        } else {
            state.db.set_setting_raw(KV_GEMINI_API_KEY, trimmed)?;
        }
    }

    if let Some(model) = gemini_model {
        let trimmed = model.trim();
        if !trimmed.is_empty() {
            state.db.set_setting_raw(KV_GEMINI_MODEL, trimmed)?;
        }
    }

    if let Some(theme_val) = theme {
        let normalized = theme_val.trim().to_ascii_lowercase();
        if !matches!(normalized.as_str(), "light" | "dark" | "system") {
            return Err(AppError::Validation(format!(
                "ธีมไม่ถูกต้อง: {theme_val} (รองรับ light, dark, system)"
            )));
        }
        state.db.set_setting_raw(KV_THEME, &normalized)?;
    }

    build_app_settings(&state.db)
}

#[tauri::command]
pub async fn test_gemini_connection(
    state: State<'_, AppState>,
    api_key_override: Option<String>,
    model_override: Option<String>,
) -> Result<String, AppError> {
    let api_key = match api_key_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(override_key) => override_key.to_string(),
        None => resolve_api_key(&state.db)?.0.ok_or(AppError::MissingApiKey)?,
    };
    let model = match model_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(override_model) => override_model.to_string(),
        None => resolve_model(&state.db)?,
    };
    gemini::test_connection(&api_key, &model).await
}
