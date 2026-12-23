use crate::db::{
    Database, DEFAULT_AI_PROVIDER, DEFAULT_GEMINI_MODEL, DEFAULT_LANGUAGE, DEFAULT_THEME,
    KV_AI_PROVIDER, KV_GEMINI_API_KEY, KV_GEMINI_MODEL, KV_GITHUB_TOKEN, KV_GOAL_JSON, KV_LANGUAGE,
    KV_MEAL_COLORS_JSON, KV_OTHER_AI_API_KEY, KV_OTHER_AI_BASE_URL, KV_OTHER_AI_MODEL, KV_THEME,
};
use crate::gemini;
use crate::images;
use crate::models::{
    AppError, AppSettings, AppUpdateInfo, CsvExportPayload, DailyGoal, DayDetail, DaySummary,
    ExportCsvResult, FoodLog, FoodPreset, GeminiAnalysisResult, GeminiQuotaInfo, MealColors,
    MealType, PresetCategory, SaveFoodLogInput, SaveFoodPresetInput, SavePresetCategoryInput,
    TdeeInput, TdeeResult,
};
use crate::nutrition;
use reqwest::{Client, StatusCode};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{Manager, State};

const GEMINI_USAGE_DASHBOARD_URL: &str = "https://aistudio.google.com/usage";
const GITHUB_RELEASES_API_URL: &str =
    "https://api.github.com/repos/Apiwat-Spice/Calorust/releases/latest";
const GITHUB_RELEASES_PAGE_URL: &str = "https://github.com/Apiwat-Spice/Calorust/releases";
const UPDATE_REQUEST_TIMEOUT_SECS: u64 = 15;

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
    "gemini-3.7-flash",
    "gemini-3.8-flash",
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

fn resolve_ai_provider(db: &Database) -> Result<String, AppError> {
    Ok(db
        .get_setting_raw(KV_AI_PROVIDER)?
        .map(|p| p.trim().to_ascii_lowercase())
        .filter(|p| {
            matches!(
                p.as_str(),
                "gemini" | "openai" | "openrouter" | "anthropic" | "groq" | "custom"
            )
        })
        .unwrap_or_else(|| DEFAULT_AI_PROVIDER.to_string()))
}

fn resolve_other_api_key(db: &Database) -> Result<Option<String>, AppError> {
    Ok(db
        .get_setting_raw(KV_OTHER_AI_API_KEY)?
        .map(|k| k.trim().to_string())
        .filter(|k| !k.is_empty()))
}

fn resolve_other_model(db: &Database) -> Result<String, AppError> {
    Ok(db
        .get_setting_raw(KV_OTHER_AI_MODEL)?
        .map(|m| m.trim().to_string())
        .unwrap_or_default())
}

fn resolve_other_base_url(db: &Database) -> Result<String, AppError> {
    Ok(db
        .get_setting_raw(KV_OTHER_AI_BASE_URL)?
        .map(|u| u.trim().to_string())
        .unwrap_or_default())
}

fn resolve_active_ai_config(
    db: &Database,
) -> Result<(String, String, String, Option<String>), AppError> {
    let provider = resolve_ai_provider(db)?;
    if provider == "gemini" {
        let (api_key, _) = resolve_api_key(db)?;
        let api_key = api_key.ok_or(AppError::MissingApiKey)?;
        let model = resolve_model(db)?;
        return Ok((provider, api_key, model, None));
    }

    let other_key = resolve_other_api_key(db)?.unwrap_or_default();
    if provider != "custom" && other_key.is_empty() {
        return Err(AppError::MissingApiKey);
    }
    let model = resolve_other_model(db)?;
    let base_url = resolve_other_base_url(db)?;
    let base_url_opt = if base_url.is_empty() {
        None
    } else {
        Some(base_url)
    };
    Ok((provider, other_key, model, base_url_opt))
}

fn resolve_language(db: &Database) -> Result<String, AppError> {
    Ok(db
        .get_setting_raw(KV_LANGUAGE)?
        .map(|l| l.trim().to_ascii_lowercase())
        .filter(|l| matches!(l.as_str(), "th" | "en"))
        .unwrap_or_else(|| DEFAULT_LANGUAGE.to_string()))
}

fn normalize_hex_color(raw: &str, label: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    let bytes = trimmed.as_bytes();
    if bytes.len() != 7 || bytes[0] != b'#' || !bytes[1..].iter().all(u8::is_ascii_hexdigit) {
        return Err(AppError::Validation(format!(
            "สีของ{label}ไม่ถูกต้อง: {raw} (ต้องเป็นรหัสสี #RRGGBB)"
        )));
    }
    Ok(trimmed.to_ascii_uppercase())
}

fn normalize_meal_colors(colors: &MealColors) -> Result<MealColors, AppError> {
    Ok(MealColors {
        breakfast: normalize_hex_color(&colors.breakfast, "breakfast")?,
        lunch: normalize_hex_color(&colors.lunch, "lunch")?,
        dinner: normalize_hex_color(&colors.dinner, "dinner")?,
        snack: normalize_hex_color(&colors.snack, "snack")?,
    })
}

fn resolve_meal_colors(db: &Database) -> Result<MealColors, AppError> {
    match db.get_setting_raw(KV_MEAL_COLORS_JSON)? {
        Some(raw) => Ok(serde_json::from_str::<MealColors>(&raw)
            .ok()
            .and_then(|colors| normalize_meal_colors(&colors).ok())
            .unwrap_or_default()),
        None => Ok(MealColors::default()),
    }
}

fn resolve_key_and_model(
    db: &Database,
    api_key_override: Option<&str>,
    model_override: Option<&str>,
) -> Result<(String, String), AppError> {
    let api_key = match api_key_override.map(str::trim).filter(|s| !s.is_empty()) {
        Some(override_key) => override_key.to_string(),
        None => resolve_api_key(db)?.0.ok_or(AppError::MissingApiKey)?,
    };
    let model = match model_override.map(str::trim).filter(|s| !s.is_empty()) {
        Some(override_model) => override_model.to_string(),
        None => resolve_model(db)?,
    };
    Ok((api_key, model))
}

fn local_today_iso() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

fn record_gemini_usage(db: &Database, model: &str, usage: Option<gemini::GeminiTokenUsage>) {
    if let Some(u) = usage {
        if u.total_token_count > 0 || u.prompt_token_count > 0 || u.candidates_token_count > 0 {
            let total = if u.total_token_count > 0 {
                u.total_token_count
            } else {
                u.prompt_token_count.saturating_add(u.candidates_token_count)
            };
            let _ = db.record_ai_usage(
                &local_today_iso(),
                model,
                u.prompt_token_count,
                u.candidates_token_count,
                total,
            );
        }
    }
}

struct ResolvedImageChange {
    next_image_path: Option<String>,
    image_to_delete_after_save: Option<String>,
    newly_created_image: Option<String>,
}

fn resolve_image_change(
    images_dir: &Path,
    existing_image: Option<String>,
    image_base64: Option<&str>,
    keep_existing_image: Option<bool>,
    reusable_image_path: Option<&str>,
) -> Result<ResolvedImageChange, AppError> {
    let new_image_raw = image_base64.map(str::trim).filter(|s| !s.is_empty());

    if let Some(raw) = new_image_raw {
        let saved_name = images::save_food_image(images_dir, raw)?;
        return Ok(ResolvedImageChange {
            next_image_path: Some(saved_name.clone()),
            image_to_delete_after_save: existing_image,
            newly_created_image: Some(saved_name),
        });
    }

    if keep_existing_image.unwrap_or(true) {
        if let Some(current) = existing_image {
            return Ok(ResolvedImageChange {
                next_image_path: Some(current),
                image_to_delete_after_save: None,
                newly_created_image: None,
            });
        }

        let reused = match reusable_image_path.map(str::trim).filter(|s| !s.is_empty()) {
            Some(path) => {
                images::validate_safe_filename(path)?;
                if images_dir.join(path).exists() {
                    Some(path.to_string())
                } else {
                    None
                }
            }
            None => None,
        };

        return Ok(ResolvedImageChange {
            next_image_path: reused,
            image_to_delete_after_save: None,
            newly_created_image: None,
        });
    }

    Ok(ResolvedImageChange {
        next_image_path: None,
        image_to_delete_after_save: existing_image,
        newly_created_image: None,
    })
}

fn delete_image_if_unreferenced(db: &Database, images_dir: &Path, image_path: &str) {
    if !db.is_image_referenced(image_path).unwrap_or(true) {
        images::delete_food_image(images_dir, image_path);
    }
}

fn build_app_settings(db: &Database) -> Result<AppSettings, AppError> {
    let (key, source) = resolve_api_key(db)?;
    let (has_gemini_key, masked) = match key {
        Some(k) => (true, mask_api_key(&k)),
        None => (false, String::new()),
    };
    let gemini_model = resolve_model(db)?;
    let ai_provider = resolve_ai_provider(db)?;
    let other_key = resolve_other_api_key(db)?;
    let (has_other_api_key, other_api_key_masked) = match other_key {
        Some(k) => (true, mask_api_key(&k)),
        None => (false, String::new()),
    };
    let other_model = resolve_other_model(db)?;
    let other_base_url = resolve_other_base_url(db)?;
    let has_api_key = if ai_provider == "gemini" {
        has_gemini_key
    } else {
        has_other_api_key || (ai_provider == "custom" && !other_base_url.is_empty())
    };
    let theme = db
        .get_setting_raw(KV_THEME)?
        .filter(|t| {
            matches!(
                t.as_str(),
                "light" | "dark" | "latte" | "matcha" | "lavender" | "system"
            )
        })
        .unwrap_or_else(|| DEFAULT_THEME.to_string());
    let language = resolve_language(db)?;
    let meal_colors = resolve_meal_colors(db)?;
    let has_daily_goal = db
        .get_setting_raw(KV_GOAL_JSON)?
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let has_github_token = db
        .get_setting_raw(KV_GITHUB_TOKEN)?
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);

    Ok(AppSettings {
        gemini_api_key_masked: masked,
        has_api_key,
        api_key_source: source,
        gemini_model,
        ai_provider,
        other_api_key_masked,
        has_other_api_key,
        other_model,
        other_base_url,
        theme,
        language,
        meal_colors,
        has_daily_goal,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        has_github_token,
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

    let reusable_image = if input.id.is_none() {
        input.existing_image_path.as_deref()
    } else {
        None
    };

    let change = resolve_image_change(
        &state.images_dir,
        existing_image,
        input.image_base64.as_deref(),
        input.keep_existing_image,
        reusable_image,
    )?;

    match state.db.save_food_log(&input, change.next_image_path) {
        Ok(log) => {
            if input.save_as_preset {
                state.db.upsert_preset_from_food_log(
                    &log,
                    input.preset_category_id,
                    input.preset_icon.as_deref(),
                )?;
            }
            if let Some(old_file) = change.image_to_delete_after_save {
                delete_image_if_unreferenced(&state.db, &state.images_dir, &old_file);
            }
            Ok(log)
        }
        Err(err) => {
            if let Some(orphan) = change.newly_created_image {
                images::delete_food_image(&state.images_dir, &orphan);
            }
            Err(err)
        }
    }
}

#[tauri::command]
pub fn delete_food_log(state: State<'_, AppState>, id: i64) -> Result<(), AppError> {
    if let Some(old_image) = state.db.delete_food_log(id)? {
        delete_image_if_unreferenced(&state.db, &state.images_dir, &old_image);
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
pub fn download_food_image(
    app: tauri::AppHandle,
    image_base64: String,
    suggested_name: Option<String>,
) -> Result<String, AppError> {
    let target_dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().picture_dir())
        .or_else(|_| app.path().document_dir())
        .map_err(|e| AppError::Io(format!("ไม่สามารถเข้าถึงโฟลเดอร์ดาวน์โหลดได้: {e}")))?;

    let saved_path =
        images::save_image_to_dir(&target_dir, &image_base64, suggested_name.as_deref())?;
    Ok(saved_path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn analyze_food_photo(
    state: State<'_, AppState>,
    image_base64: String,
    note: Option<String>,
) -> Result<GeminiAnalysisResult, AppError> {
    let (provider, api_key, model, base_url) = resolve_active_ai_config(&state.db)?;
    let language = resolve_language(&state.db)?;
    let (result, usage) = gemini::analyze_food_photo_with_provider(
        &provider,
        &api_key,
        &model,
        base_url.as_deref(),
        &image_base64,
        note.as_deref(),
        &language,
    )
    .await?;
    record_gemini_usage(&state.db, &model, usage);
    Ok(result)
}

#[tauri::command]
pub async fn estimate_food_text(
    state: State<'_, AppState>,
    food_name: String,
    note: Option<String>,
) -> Result<GeminiAnalysisResult, AppError> {
    let (provider, api_key, model, base_url) = resolve_active_ai_config(&state.db)?;
    let language = resolve_language(&state.db)?;
    let (result, usage) = gemini::estimate_food_text_with_provider(
        &provider,
        &api_key,
        &model,
        base_url.as_deref(),
        &food_name,
        note.as_deref(),
        &language,
    )
    .await?;
    record_gemini_usage(&state.db, &model, usage);
    Ok(result)
}

#[tauri::command]
pub fn list_preset_categories(state: State<'_, AppState>) -> Result<Vec<PresetCategory>, AppError> {
    state.db.list_preset_categories()
}

#[tauri::command]
pub fn save_preset_category(
    state: State<'_, AppState>,
    input: SavePresetCategoryInput,
) -> Result<PresetCategory, AppError> {
    state.db.save_preset_category(&input)
}

#[tauri::command]
pub fn delete_preset_category(state: State<'_, AppState>, id: i64) -> Result<(), AppError> {
    state.db.delete_preset_category(id)
}

#[tauri::command]
pub fn list_food_presets(
    state: State<'_, AppState>,
    category_id: Option<i64>,
    query: Option<String>,
) -> Result<Vec<FoodPreset>, AppError> {
    state.db.list_food_presets(category_id, query.as_deref())
}

#[tauri::command]
pub fn save_food_preset(
    state: State<'_, AppState>,
    input: SaveFoodPresetInput,
) -> Result<FoodPreset, AppError> {
    let existing_image = if let Some(id) = input.id {
        state
            .db
            .get_food_preset(id)?
            .and_then(|existing| existing.image_path)
    } else {
        None
    };

    let change = resolve_image_change(
        &state.images_dir,
        existing_image,
        input.image_base64.as_deref(),
        input.keep_existing_image,
        None,
    )?;

    match state.db.save_food_preset(&input, change.next_image_path) {
        Ok(preset) => {
            if let Some(old_file) = change.image_to_delete_after_save {
                delete_image_if_unreferenced(&state.db, &state.images_dir, &old_file);
            }
            Ok(preset)
        }
        Err(err) => {
            if let Some(orphan) = change.newly_created_image {
                images::delete_food_image(&state.images_dir, &orphan);
            }
            Err(err)
        }
    }
}

#[tauri::command]
pub fn delete_food_preset(state: State<'_, AppState>, id: i64) -> Result<(), AppError> {
    if let Some(old_image) = state.db.delete_food_preset(id)? {
        delete_image_if_unreferenced(&state.db, &state.images_dir, &old_image);
    }
    Ok(())
}

#[tauri::command]
pub fn quick_log_preset(
    state: State<'_, AppState>,
    preset_id: i64,
    date: String,
    meal_type: MealType,
) -> Result<FoodLog, AppError> {
    let preset = state
        .db
        .get_food_preset(preset_id)?
        .ok_or_else(|| AppError::NotFound(format!("ไม่พบเมนูที่บันทึกไว้รหัส {preset_id}")))?;

    let input = SaveFoodLogInput {
        id: None,
        date,
        meal_type,
        name: preset.name,
        calories: preset.calories,
        carbs_g: preset.carbs_g,
        protein_g: preset.protein_g,
        fat_g: preset.fat_g,
        note: preset.note,
        image_base64: None,
        keep_existing_image: None,
        existing_image_path: None,
        preset_category_id: preset.category_id,
        preset_icon: Some(preset.icon),
        save_as_preset: false,
    };

    let log = state.db.save_food_log(&input, preset.image_path)?;
    state.db.increment_preset_usage(preset.id)?;
    Ok(log)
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

fn apply_settings(
    db: &Database,
    gemini_api_key: Option<String>,
    gemini_model: Option<String>,
    theme: Option<String>,
    language: Option<String>,
    meal_colors: Option<MealColors>,
    ai_provider: Option<String>,
    other_api_key: Option<String>,
    other_model: Option<String>,
    other_base_url: Option<String>,
) -> Result<AppSettings, AppError> {
    if let Some(key) = gemini_api_key {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            db.delete_setting_raw(KV_GEMINI_API_KEY)?;
        } else {
            db.set_setting_raw(KV_GEMINI_API_KEY, trimmed)?;
        }
    }

    if let Some(model) = gemini_model {
        let trimmed = model.trim();
        if !trimmed.is_empty() {
            db.set_setting_raw(KV_GEMINI_MODEL, trimmed)?;
        }
    }

    if let Some(provider_val) = ai_provider {
        let normalized = provider_val.trim().to_ascii_lowercase();
        if !matches!(
            normalized.as_str(),
            "gemini" | "openai" | "openrouter" | "anthropic" | "groq" | "custom"
        ) {
            return Err(AppError::Validation(format!(
                "AI provider ไม่ถูกต้อง: {provider_val}"
            )));
        }
        db.set_setting_raw(KV_AI_PROVIDER, &normalized)?;
    }

    if let Some(key) = other_api_key {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            db.delete_setting_raw(KV_OTHER_AI_API_KEY)?;
        } else {
            db.set_setting_raw(KV_OTHER_AI_API_KEY, trimmed)?;
        }
    }

    if let Some(model) = other_model {
        let trimmed = model.trim();
        if trimmed.is_empty() {
            db.delete_setting_raw(KV_OTHER_AI_MODEL)?;
        } else {
            db.set_setting_raw(KV_OTHER_AI_MODEL, trimmed)?;
        }
    }

    if let Some(base_url) = other_base_url {
        let trimmed = base_url.trim();
        if trimmed.is_empty() {
            db.delete_setting_raw(KV_OTHER_AI_BASE_URL)?;
        } else {
            db.set_setting_raw(KV_OTHER_AI_BASE_URL, trimmed)?;
        }
    }

    if let Some(theme_val) = theme {
        let normalized = theme_val.trim().to_ascii_lowercase();
        if !matches!(
            normalized.as_str(),
            "light" | "dark" | "latte" | "matcha" | "lavender" | "system"
        ) {
            return Err(AppError::Validation(format!(
                "ธีมไม่ถูกต้อง: {theme_val} (รองรับ light, dark, latte, matcha, lavender, system)"
            )));
        }
        db.set_setting_raw(KV_THEME, &normalized)?;
    }

    if let Some(lang_val) = language {
        let normalized = lang_val.trim().to_ascii_lowercase();
        if !matches!(normalized.as_str(), "th" | "en") {
            return Err(AppError::Validation(format!(
                "ภาษาไม่ถูกต้อง: {lang_val} (รองรับ th, en)"
            )));
        }
        db.set_setting_raw(KV_LANGUAGE, &normalized)?;
    }

    if let Some(colors) = meal_colors {
        let normalized = normalize_meal_colors(&colors)?;
        let json = serde_json::to_string(&normalized)?;
        db.set_setting_raw(KV_MEAL_COLORS_JSON, &json)?;
    }

    build_app_settings(db)
}

#[tauri::command]
pub fn save_settings(
    state: State<'_, AppState>,
    gemini_api_key: Option<String>,
    gemini_model: Option<String>,
    theme: Option<String>,
    language: Option<String>,
    meal_colors: Option<MealColors>,
    ai_provider: Option<String>,
    other_api_key: Option<String>,
    other_model: Option<String>,
    other_base_url: Option<String>,
) -> Result<AppSettings, AppError> {
    apply_settings(
        &state.db,
        gemini_api_key,
        gemini_model,
        theme,
        language,
        meal_colors,
        ai_provider,
        other_api_key,
        other_model,
        other_base_url,
    )
}

#[tauri::command]
pub async fn test_gemini_connection(
    state: State<'_, AppState>,
    api_key_override: Option<String>,
    model_override: Option<String>,
    provider_override: Option<String>,
    base_url_override: Option<String>,
) -> Result<String, AppError> {
    let provider = match provider_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(p) => p.to_ascii_lowercase(),
        None => resolve_ai_provider(&state.db)?,
    };

    if provider == "gemini" {
        let (api_key, model) = resolve_key_and_model(
            &state.db,
            api_key_override.as_deref(),
            model_override.as_deref(),
        )?;
        let (message, usage) = gemini::test_connection(&api_key, &model).await?;
        record_gemini_usage(&state.db, &model, usage);
        return Ok(message);
    }

    let api_key = match api_key_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(k) => k.to_string(),
        None => resolve_other_api_key(&state.db)?.unwrap_or_default(),
    };
    let model = match model_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(m) => m.to_string(),
        None => resolve_other_model(&state.db)?,
    };
    let base_url = match base_url_override
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(u) => Some(u.to_string()),
        None => {
            let saved = resolve_other_base_url(&state.db)?;
            if saved.is_empty() {
                None
            } else {
                Some(saved)
            }
        }
    };

    let (message, usage) =
        gemini::test_connection_with_provider(&provider, &api_key, &model, base_url.as_deref())
            .await?;
    record_gemini_usage(&state.db, &model, usage);
    Ok(message)
}

#[tauri::command]
pub async fn check_gemini_quota(
    state: State<'_, AppState>,
    api_key_override: Option<String>,
    model_override: Option<String>,
) -> Result<GeminiQuotaInfo, AppError> {
    let (api_key, model) = resolve_key_and_model(
        &state.db,
        api_key_override.as_deref(),
        model_override.as_deref(),
    )?;
    let model_info = gemini::get_model_info(&api_key, &model).await?;
    let usage = state.db.get_ai_usage_summary(&local_today_iso())?;

    Ok(GeminiQuotaInfo {
        model,
        model_display_name: model_info.display_name,
        input_token_limit: model_info.input_token_limit,
        output_token_limit: model_info.output_token_limit,
        today_requests: usage.today_requests,
        today_prompt_tokens: usage.today_prompt_tokens,
        today_output_tokens: usage.today_output_tokens,
        today_total_tokens: usage.today_total_tokens,
        total_requests: usage.total_requests,
        total_tokens: usage.total_tokens,
        server_remaining_supported: false,
        usage_dashboard_url: GEMINI_USAGE_DASHBOARD_URL.to_string(),
    })
}

fn validate_external_url(raw: &str) -> Result<&str, AppError> {
    let trimmed = raw.trim();
    let rest = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"));
    let has_valid_scheme_and_host = matches!(rest, Some(r) if !r.is_empty());
    if !has_valid_scheme_and_host || trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(AppError::Validation(
            "URL ต้องขึ้นต้นด้วย https:// หรือ http:// และไม่มีช่องว่างหรืออักขระควบคุม".to_string(),
        ));
    }
    Ok(trimmed)
}

#[cfg(target_os = "windows")]
fn launch_external_url(trimmed: &str) -> Result<(), AppError> {
    std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", trimmed])
        .spawn()
        .map_err(|e| AppError::Io(format!("ไม่สามารถเปิดเบราว์เซอร์ได้: {e}")))?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn launch_external_url(trimmed: &str) -> Result<(), AppError> {
    std::process::Command::new("open")
        .arg(trimmed)
        .spawn()
        .map_err(|e| AppError::Io(format!("ไม่สามารถเปิดเบราว์เซอร์ได้: {e}")))?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos"), not(target_os = "android")))]
fn launch_external_url(trimmed: &str) -> Result<(), AppError> {
    std::process::Command::new("xdg-open")
        .arg(trimmed)
        .spawn()
        .map_err(|e| AppError::Io(format!("ไม่สามารถเปิดเบราว์เซอร์ได้: {e}")))?;
    Ok(())
}

#[cfg(target_os = "android")]
fn launch_external_url(_trimmed: &str) -> Result<(), AppError> {
    Err(AppError::Io("กรุณาเปิดลิงก์ผ่าน Android bridge".to_string()))
}

#[cfg(not(any(target_os = "windows", unix)))]
fn launch_external_url(_trimmed: &str) -> Result<(), AppError> {
    Err(AppError::Io(
        "ไม่รองรับการเปิดเบราว์เซอร์บนระบบปฏิบัติการนี้".to_string(),
    ))
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), AppError> {
    let trimmed = validate_external_url(&url)?;
    launch_external_url(trimmed)
}

#[cfg(target_os = "windows")]
fn escape_powershell_single_quoted(input: &str) -> String {
    input.replace('\'', "''")
}

#[cfg(target_os = "windows")]
fn show_windows_toast(title: &str, body: &str) -> Result<(), AppError> {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let safe_title = escape_powershell_single_quoted(title);
    let safe_body = escape_powershell_single_quoted(body);
    let script = format!(
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; \
         [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null; \
         $xml = New-Object Windows.Data.Xml.Dom.XmlDocument; \
         $template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); \
         $nodes = $template.GetElementsByTagName('text'); \
         $nodes.Item(0).AppendChild($template.CreateTextNode('{safe_title}')) | Out-Null; \
         $nodes.Item(1).AppendChild($template.CreateTextNode('{safe_body}')) | Out-Null; \
         $toast = [Windows.UI.Notifications.ToastNotification]::new($template); \
         [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Calorust').Show($toast)"
    );

    std::process::Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| AppError::Io(format!("ไม่สามารถส่งการแจ้งเตือน Windows ได้: {e}")))?;
    Ok(())
}

#[tauri::command]
pub fn send_os_notification(title: String, body: String) -> Result<(), AppError> {
    let clean_title = title.trim();
    let clean_body = body.trim();
    if clean_title.is_empty() && clean_body.is_empty() {
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        return show_windows_toast(clean_title, clean_body);
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (clean_title, clean_body);
        Ok(())
    }
}

#[tauri::command]
pub fn clear_app_data(state: State<'_, AppState>, scope: String) -> Result<AppSettings, AppError> {
    match scope.trim() {
        "presets" => {
            let paths = state.db.clear_food_presets()?;
            for path in paths {
                delete_image_if_unreferenced(&state.db, &state.images_dir, &path);
            }
        }
        "foodLogs" => {
            let paths = state.db.clear_food_logs()?;
            for path in paths {
                delete_image_if_unreferenced(&state.db, &state.images_dir, &path);
            }
        }
        "apiKeys" => {
            state.db.clear_api_keys()?;
        }
        "dailyGoal" => {
            state.db.clear_daily_goal()?;
        }
        "all" => {
            let paths = state.db.clear_all_data()?;
            for path in paths {
                images::delete_food_image(&state.images_dir, &path);
            }
        }
        other => {
            return Err(AppError::Validation(format!(
                "ประเภทการลบข้อมูลไม่ถูกต้อง: {other}"
            )));
        }
    }

    build_app_settings(&state.db)
}

fn csv_escape(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') || value.contains('\r') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn format_csv_num(value: f64) -> String {
    if (value - value.round()).abs() < 0.05 {
        format!("{}", value.round() as i64)
    } else {
        format!("{value:.1}")
    }
}

fn compute_export_date_range(
    range: &str,
    anchor: chrono::NaiveDate,
) -> Result<(Option<String>, Option<String>, String), AppError> {
    use chrono::{Datelike, Duration, NaiveDate};

    match range.trim() {
        "all" => Ok((None, None, "all".to_string())),
        "year" => {
            let y = anchor.year();
            Ok((
                Some(format!("{y:04}-01-01")),
                Some(format!("{y:04}-12-31")),
                format!("year-{y:04}"),
            ))
        }
        "month" => {
            let y = anchor.year();
            let m = anchor.month();
            let next_month = if m == 12 {
                NaiveDate::from_ymd_opt(y + 1, 1, 1)
            } else {
                NaiveDate::from_ymd_opt(y, m + 1, 1)
            }
            .ok_or_else(|| AppError::Validation("คำนวณช่วงเดือนไม่สำเร็จ".to_string()))?;
            let end = next_month - Duration::days(1);
            Ok((
                Some(format!("{y:04}-{m:02}-01")),
                Some(end.format("%Y-%m-%d").to_string()),
                format!("month-{y:04}-{m:02}"),
            ))
        }
        "week" => {
            let offset = i64::from(anchor.weekday().num_days_from_monday());
            let start = anchor - Duration::days(offset);
            let end = start + Duration::days(6);
            Ok((
                Some(start.format("%Y-%m-%d").to_string()),
                Some(end.format("%Y-%m-%d").to_string()),
                format!("week-{}", start.format("%Y-%m-%d")),
            ))
        }
        other => Err(AppError::Validation(format!(
            "ช่วงเวลาสำหรับ Export ไม่ถูกต้อง: {other}"
        ))),
    }
}

fn build_csv_export(
    db: &Database,
    kind: &str,
    range: Option<&str>,
) -> Result<(String, String, usize), AppError> {
    let today = chrono::Local::now().date_naive();
    let today_stamp = today.format("%Y-%m-%d").to_string();

    match kind.trim() {
        "calories" => {
            let range_str = range.unwrap_or("all");
            let (start, end, suffix) = compute_export_date_range(range_str, today)?;
            let logs = db.list_food_logs_for_export(start.as_deref(), end.as_deref())?;
            let mut out = String::from(
                "\u{FEFF}Date,Meal,Name,Calories (kcal),Carbs (g),Protein (g),Fat (g),Note\r\n",
            );
            for log in &logs {
                out.push_str(&format!(
                    "{},{},{},{},{},{},{},{}\r\n",
                    csv_escape(&log.date),
                    csv_escape(log.meal_type.as_str()),
                    csv_escape(&log.name),
                    format_csv_num(log.calories),
                    format_csv_num(log.carbs_g),
                    format_csv_num(log.protein_g),
                    format_csv_num(log.fat_g),
                    csv_escape(&log.note),
                ));
            }
            Ok((
                format!("calorust-calories-{suffix}-{today_stamp}.csv"),
                out,
                logs.len(),
            ))
        }
        "presets" => {
            let presets = db.list_food_presets(None, None)?;
            let categories = db.list_preset_categories()?;
            let cat_map: std::collections::HashMap<i64, String> = categories
                .into_iter()
                .map(|c| (c.id, c.name))
                .collect();

            let mut out = String::from(
                "\u{FEFF}Category,Name,Calories (kcal),Carbs (g),Protein (g),Fat (g),Usage Count,Note\r\n",
            );
            for preset in &presets {
                let category_name = preset
                    .category_id
                    .and_then(|cid| cat_map.get(&cid))
                    .map(String::as_str)
                    .unwrap_or("");
                out.push_str(&format!(
                    "{},{},{},{},{},{},{},{}\r\n",
                    csv_escape(category_name),
                    csv_escape(&preset.name),
                    format_csv_num(preset.calories),
                    format_csv_num(preset.carbs_g),
                    format_csv_num(preset.protein_g),
                    format_csv_num(preset.fat_g),
                    preset.usage_count,
                    csv_escape(&preset.note),
                ));
            }
            Ok((
                format!("calorust-presets-{today_stamp}.csv"),
                out,
                presets.len(),
            ))
        }
        other => Err(AppError::Validation(format!(
            "ประเภทการ Export ไม่ถูกต้อง: {other}"
        ))),
    }
}

#[cfg(target_os = "windows")]
fn pick_save_csv_path_windows(
    initial_dir: &std::path::Path,
    default_filename: &str,
) -> Result<Option<std::path::PathBuf>, AppError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
$dlg = New-Object System.Windows.Forms.SaveFileDialog
$dlg.Title = 'Export CSV'
$dlg.Filter = 'CSV files (*.csv)|*.csv|All files (*.*)|*.*'
$dlg.DefaultExt = 'csv'
$dlg.AddExtension = $true
$dlg.OverwritePrompt = $true
$dlg.FileName = $env:CALORUST_SAVE_NAME
if ($env:CALORUST_SAVE_DIR -and (Test-Path $env:CALORUST_SAVE_DIR)) {
    $dlg.InitialDirectory = $env:CALORUST_SAVE_DIR
}
$result = $dlg.ShowDialog($owner)
$owner.Dispose()
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dlg.FileName
}
"#;

    let output = std::process::Command::new("powershell")
        .args([
            "-Sta",
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ])
        .env("CALORUST_SAVE_DIR", initial_dir.as_os_str())
        .env("CALORUST_SAVE_NAME", default_filename)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| AppError::Io(format!("ไม่สามารถเปิดหน้าต่างเลือกตำแหน่งบันทึกไฟล์ได้: {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Io(format!(
            "หน้าต่างเลือกตำแหน่งบันทึกไฟล์ขัดข้อง: {}",
            stderr.trim()
        )));
    }

    let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if chosen.is_empty() {
        Ok(None)
    } else {
        Ok(Some(std::path::PathBuf::from(chosen)))
    }
}

#[tauri::command]
pub fn prepare_csv_export(
    state: State<'_, AppState>,
    kind: String,
    range: Option<String>,
) -> Result<CsvExportPayload, AppError> {
    let (filename, content, row_count) = build_csv_export(&state.db, &kind, range.as_deref())?;
    Ok(CsvExportPayload {
        filename,
        content,
        row_count,
    })
}

#[tauri::command]
pub async fn export_csv_data(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    kind: String,
    range: Option<String>,
) -> Result<ExportCsvResult, AppError> {
    let (filename, csv_content, row_count) =
        build_csv_export(&state.db, &kind, range.as_deref())?;

    let default_dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .map_err(|e| AppError::Io(format!("ไม่สามารถเข้าถึงโฟลเดอร์ดาวน์โหลดได้: {e}")))?;

    #[cfg(target_os = "windows")]
    let full_path = {
        let dir_clone = default_dir.clone();
        let name_clone = filename.clone();
        let picked = tauri::async_runtime::spawn_blocking(move || {
            pick_save_csv_path_windows(&dir_clone, &name_clone)
        })
        .await
        .map_err(|e| AppError::Io(format!("ไม่สามารถเปิดหน้าต่างบันทึกไฟล์ได้: {e}")))??;
        match picked {
            Some(path) => path,
            None => {
                return Ok(ExportCsvResult {
                    filename,
                    saved_path: String::new(),
                    row_count: 0,
                    cancelled: true,
                });
            }
        }
    };

    #[cfg(not(target_os = "windows"))]
    let full_path = {
        std::fs::create_dir_all(&default_dir)?;
        default_dir.join(&filename)
    };

    if let Some(parent) = full_path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    std::fs::write(&full_path, csv_content.as_bytes())?;

    let final_filename = full_path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or(filename);

    Ok(ExportCsvResult {
        filename: final_filename,
        saved_path: full_path.to_string_lossy().into_owned(),
        row_count,
        cancelled: false,
    })
}

#[derive(Debug, Deserialize)]
struct GithubReleaseAsset {
    #[serde(default)]
    name: String,
    #[serde(default)]
    browser_download_url: String,
}

#[derive(Debug, Deserialize)]
struct GithubReleaseResponse {
    #[serde(default)]
    tag_name: String,
    body: Option<String>,
    html_url: Option<String>,
    #[serde(default)]
    assets: Vec<GithubReleaseAsset>,
}

fn parse_version_tuple(raw: &str) -> Option<(u64, u64, u64)> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let core = stripped.split(['-', '+']).next().unwrap_or("");
    if core.is_empty() {
        return None;
    }

    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = match parts.next() {
        Some(seg) => seg.parse::<u64>().ok()?,
        None => 0,
    };
    let patch = match parts.next() {
        Some(seg) => seg.parse::<u64>().ok()?,
        None => 0,
    };
    if parts.next().is_some() {
        return None;
    }

    Some((major, minor, patch))
}

fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_version_tuple(latest), parse_version_tuple(current)) {
        (Some(latest_v), Some(current_v)) => latest_v > current_v,
        _ => false,
    }
}

fn pick_release_download_url(
    assets: &[GithubReleaseAsset],
    html_url: Option<&str>,
    is_android: bool,
    is_windows: bool,
) -> String {
    let matched_asset = if is_android {
        assets.iter().find(|a| {
            !a.browser_download_url.trim().is_empty()
                && a.name.to_ascii_lowercase().ends_with(".apk")
        })
    } else if is_windows {
        assets.iter().find(|a| {
            let lower = a.name.to_ascii_lowercase();
            !a.browser_download_url.trim().is_empty()
                && (lower.ends_with(".zip") || lower.ends_with(".exe"))
        })
    } else {
        None
    };

    if let Some(asset) = matched_asset {
        return asset.browser_download_url.trim().to_string();
    }

    html_url
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(GITHUB_RELEASES_PAGE_URL)
        .to_string()
}

fn resolve_and_persist_github_token(
    db: &Database,
    github_token_override: Option<String>,
) -> Result<Option<String>, AppError> {
    match github_token_override {
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                db.delete_setting_raw(KV_GITHUB_TOKEN)?;
                Ok(None)
            } else {
                db.set_setting_raw(KV_GITHUB_TOKEN, trimmed)?;
                Ok(Some(trimmed.to_string()))
            }
        }
        None => Ok(db
            .get_setting_raw(KV_GITHUB_TOKEN)?
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())),
    }
}

#[tauri::command]
pub async fn check_app_update(
    state: State<'_, AppState>,
    github_token_override: Option<String>,
) -> Result<AppUpdateInfo, AppError> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let token = resolve_and_persist_github_token(&state.db, github_token_override)?;

    let client = Client::builder()
        .timeout(Duration::from_secs(UPDATE_REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| AppError::Io(format!("ไม่สามารถสร้างการเชื่อมต่อเครือข่ายได้: {e}")))?;

    let mut req = client
        .get(GITHUB_RELEASES_API_URL)
        .header("User-Agent", format!("Calorust/{current_version}"))
        .header("Accept", "application/vnd.github+json");

    if let Some(tok) = token {
        req = req.header("Authorization", format!("Bearer {tok}"));
    }

    let resp = req.send().await.map_err(|e| {
        if e.is_timeout() {
            AppError::Io("หมดเวลาเชื่อมต่อ GitHub เพื่อตรวจสอบอัปเดต กรุณาลองใหม่อีกครั้ง".to_string())
        } else {
            AppError::Io(format!("ไม่สามารถเชื่อมต่อ GitHub ได้: {e}"))
        }
    })?;

    let status_code = resp.status();
    if matches!(
        status_code,
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN | StatusCode::NOT_FOUND
    ) {
        return Ok(AppUpdateInfo {
            current_version,
            status: "privateRepo".to_string(),
            latest_version: None,
            release_notes: None,
            download_url: Some(GITHUB_RELEASES_PAGE_URL.to_string()),
            releases_page_url: GITHUB_RELEASES_PAGE_URL.to_string(),
        });
    }

    if !status_code.is_success() {
        return Err(AppError::Io(format!(
            "GitHub ตอบกลับสถานะ {} ไม่สามารถตรวจสอบอัปเดตได้",
            status_code.as_u16()
        )));
    }

    let release: GithubReleaseResponse = resp
        .json()
        .await
        .map_err(|e| AppError::Io(format!("ไม่สามารถอ่านข้อมูลเวอร์ชันจาก GitHub ได้: {e}")))?;

    let trimmed_tag = release.tag_name.trim();
    let latest_version = if trimmed_tag.is_empty() {
        None
    } else {
        Some(
            trimmed_tag
                .strip_prefix('v')
                .or_else(|| trimmed_tag.strip_prefix('V'))
                .unwrap_or(trimmed_tag)
                .to_string(),
        )
    };
    let release_notes = release
        .body
        .map(|b| b.trim().to_string())
        .filter(|b| !b.is_empty());
    let download_url = pick_release_download_url(
        &release.assets,
        release.html_url.as_deref(),
        cfg!(target_os = "android"),
        cfg!(target_os = "windows"),
    );
    let status = if is_newer_version(trimmed_tag, &current_version) {
        "updateAvailable"
    } else {
        "upToDate"
    }
    .to_string();

    Ok(AppUpdateInfo {
        current_version,
        status,
        latest_version,
        release_notes,
        download_url: Some(download_url),
        releases_page_url: GITHUB_RELEASES_PAGE_URL.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retired_3_7_and_3_8_models_auto_migrate_to_default() {
        let db = Database::open_in_memory().expect("in-memory db");

        for retired in ["gemini-3.7-flash", "gemini-3.8-flash"] {
            db.set_setting_raw(KV_GEMINI_MODEL, retired)
                .expect("seed retired model");
            let resolved = resolve_model(&db).expect("resolve");
            assert_eq!(resolved, DEFAULT_GEMINI_MODEL);
            assert_eq!(
                db.get_setting_raw(KV_GEMINI_MODEL)
                    .expect("persisted")
                    .as_deref(),
                Some(DEFAULT_GEMINI_MODEL)
            );
        }
    }

    #[test]
    fn app_settings_supports_latte_theme_and_language_default() {
        let db = Database::open_in_memory().expect("in-memory db");

        let defaults = build_app_settings(&db).expect("defaults");
        assert_eq!(defaults.theme, DEFAULT_THEME);
        assert_eq!(defaults.language, "th");
        assert_eq!(defaults.app_version, env!("CARGO_PKG_VERSION"));
        assert!(!defaults.has_github_token);

        db.set_setting_raw(KV_THEME, "latte").expect("set latte");
        db.set_setting_raw(KV_LANGUAGE, "en").expect("set en");
        db.set_setting_raw(KV_GITHUB_TOKEN, "ghp_test123")
            .expect("set github token");
        let updated = build_app_settings(&db).expect("updated");
        assert_eq!(updated.theme, "latte");
        assert_eq!(updated.language, "en");
        assert!(updated.has_github_token);

        let matcha = apply_settings(
            &db,
            None,
            None,
            Some("matcha".to_string()),
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .expect("set matcha");
        assert_eq!(matcha.theme, "matcha");

        let lavender = apply_settings(
            &db,
            None,
            None,
            Some("lavender".to_string()),
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .expect("set lavender");
        assert_eq!(lavender.theme, "lavender");

        let other = apply_settings(
            &db,
            None,
            None,
            None,
            None,
            None,
            Some("openai".to_string()),
            Some("sk-test12345678".to_string()),
            Some("gpt-4o-mini".to_string()),
            None,
        )
        .expect("set other provider");
        assert_eq!(other.ai_provider, "openai");
        assert!(other.has_other_api_key);
        assert!(other.has_api_key);
        assert_eq!(other.other_model, "gpt-4o-mini");
    }

    #[test]
    fn resolve_image_change_handles_reuse_removal_and_traversal_guard() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(dir.path().join("preset.jpg"), b"fake-jpeg").expect("seed file");

        let reused = resolve_image_change(dir.path(), None, None, Some(true), Some(" preset.jpg "))
            .expect("reuse existing");
        assert_eq!(reused.next_image_path.as_deref(), Some("preset.jpg"));
        assert_eq!(reused.image_to_delete_after_save, None);
        assert_eq!(reused.newly_created_image, None);

        let missing = resolve_image_change(dir.path(), None, None, None, Some("missing.jpg"))
            .expect("missing reuse returns none");
        assert_eq!(missing.next_image_path, None);

        let dropped = resolve_image_change(dir.path(), None, None, Some(false), Some("preset.jpg"))
            .expect("drop reuse");
        assert_eq!(dropped.next_image_path, None);

        let kept = resolve_image_change(
            dir.path(),
            Some("existing.jpg".to_string()),
            None,
            Some(true),
            Some("preset.jpg"),
        )
        .expect("keep existing");
        assert_eq!(kept.next_image_path.as_deref(), Some("existing.jpg"));

        let removed = resolve_image_change(
            dir.path(),
            Some("existing.jpg".to_string()),
            None,
            Some(false),
            None,
        )
        .expect("remove existing");
        assert_eq!(removed.next_image_path, None);
        assert_eq!(
            removed.image_to_delete_after_save.as_deref(),
            Some("existing.jpg")
        );

        let invalid = resolve_image_change(dir.path(), None, None, Some(true), Some("../evil.jpg"));
        assert!(matches!(invalid, Err(AppError::Validation(_))));
    }

    #[test]
    fn meal_colors_defaults_persistence_and_validation() {
        let db = Database::open_in_memory().expect("in-memory db");

        let defaults = build_app_settings(&db).expect("defaults");
        assert_eq!(defaults.meal_colors, MealColors::default());
        assert_eq!(defaults.meal_colors.breakfast, "#9EDBED");
        assert_eq!(defaults.meal_colors.lunch, "#FCBA58");
        assert_eq!(defaults.meal_colors.dinner, "#DA4B52");
        assert_eq!(defaults.meal_colors.snack, "#7B1760");

        let custom = MealColors {
            breakfast: " #11aa22 ".to_string(),
            lunch: "#33bb44".to_string(),
            dinner: "#55cc66".to_string(),
            snack: "#77dd88".to_string(),
        };
        let expected = MealColors {
            breakfast: "#11AA22".to_string(),
            lunch: "#33BB44".to_string(),
            dinner: "#55CC66".to_string(),
            snack: "#77DD88".to_string(),
        };

        let saved = apply_settings(
            &db,
            None,
            None,
            None,
            None,
            Some(custom),
            None,
            None,
            None,
            None,
        )
        .expect("save custom");
        assert_eq!(saved.meal_colors, expected);

        let reloaded = build_app_settings(&db).expect("reloaded");
        assert_eq!(reloaded.meal_colors, expected);

        for bad_hex in ["#12345", "#1234567", "123456", "#GGGGGG", "#12345ก"] {
            let invalid = MealColors {
                breakfast: bad_hex.to_string(),
                ..expected.clone()
            };
            let err = apply_settings(
                &db,
                None,
                None,
                None,
                None,
                Some(invalid),
                None,
                None,
                None,
                None,
            );
            assert!(
                matches!(err, Err(AppError::Validation(_))),
                "expected validation error for {bad_hex}"
            );
        }

        let after_invalid = build_app_settings(&db).expect("unchanged after invalid");
        assert_eq!(after_invalid.meal_colors, expected);

        db.set_setting_raw(KV_MEAL_COLORS_JSON, "{invalid-json")
            .expect("seed corrupt json");
        assert_eq!(
            resolve_meal_colors(&db).expect("fallback on corrupt json"),
            MealColors::default()
        );

        db.set_setting_raw(
            KV_MEAL_COLORS_JSON,
            r##"{"breakfast":"not-hex","lunch":"#FCBA58","dinner":"#DA4B52","snack":"#7B1760"}"##,
        )
        .expect("seed invalid stored color");
        assert_eq!(
            resolve_meal_colors(&db).expect("fallback on invalid stored color"),
            MealColors::default()
        );
    }

    #[test]
    fn version_tuple_parsing_and_comparison() {
        assert_eq!(parse_version_tuple("0.1.0"), Some((0, 1, 0)));
        assert_eq!(parse_version_tuple("v0.2"), Some((0, 2, 0)));
        assert_eq!(parse_version_tuple("V1.2.3"), Some((1, 2, 3)));
        assert_eq!(parse_version_tuple("v2"), Some((2, 0, 0)));
        assert_eq!(parse_version_tuple(" v0.3.1-rc.1 "), Some((0, 3, 1)));
        assert_eq!(parse_version_tuple(""), None);
        assert_eq!(parse_version_tuple("v"), None);
        assert_eq!(parse_version_tuple("1.2.3.4"), None);
        assert_eq!(parse_version_tuple("v1.a.0"), None);

        assert!(is_newer_version("v0.2.0", "0.1.0"));
        assert!(is_newer_version("v0.10.0", "0.2.0"));
        assert!(is_newer_version("v0.2", "0.1.9"));
        assert!(!is_newer_version("v0.1.0", "0.1.0"));
        assert!(!is_newer_version("v0.0.9", "0.1.0"));
        assert!(!is_newer_version("invalid", "0.1.0"));
    }

    #[test]
    fn external_url_validation_accepts_http_https_and_rejects_unsafe_urls() {
        assert_eq!(
            validate_external_url(" https://github.com/Apiwat-Spice/Calorust/releases ")
                .expect("valid https"),
            "https://github.com/Apiwat-Spice/Calorust/releases"
        );
        assert_eq!(
            validate_external_url("http://example.com/path?a=1").expect("valid http"),
            "http://example.com/path?a=1"
        );

        for bad in [
            "",
            "   ",
            "https://",
            "http://",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/calc.exe",
            "https://example.com/has space",
            "https://example.com/line\nbreak",
            "https://example.com/tab\there",
        ] {
            assert!(
                matches!(validate_external_url(bad), Err(AppError::Validation(_))),
                "expected validation error for {bad:?}"
            );
        }
    }

    #[test]
    fn github_token_persistence_and_release_asset_selection() {
        let db = Database::open_in_memory().expect("in-memory db");
        assert_eq!(
            resolve_and_persist_github_token(&db, None).expect("empty"),
            None
        );
        assert_eq!(
            resolve_and_persist_github_token(&db, Some("  ghp_secret  ".to_string()))
                .expect("save token"),
            Some("ghp_secret".to_string())
        );
        assert_eq!(
            resolve_and_persist_github_token(&db, None).expect("read saved"),
            Some("ghp_secret".to_string())
        );
        assert_eq!(
            resolve_and_persist_github_token(&db, Some("   ".to_string())).expect("clear token"),
            None
        );
        assert_eq!(
            resolve_and_persist_github_token(&db, None).expect("cleared"),
            None
        );

        let assets = vec![
            GithubReleaseAsset {
                name: "CaloriRust-windows-x64.zip".to_string(),
                browser_download_url: "https://example.com/app.zip".to_string(),
            },
            GithubReleaseAsset {
                name: "CaloriRust-android.apk".to_string(),
                browser_download_url: "https://example.com/app.apk".to_string(),
            },
        ];
        assert_eq!(
            pick_release_download_url(&assets, Some("https://example.com/release"), true, false),
            "https://example.com/app.apk"
        );
        assert_eq!(
            pick_release_download_url(&assets, Some("https://example.com/release"), false, true),
            "https://example.com/app.zip"
        );
        assert_eq!(
            pick_release_download_url(&[], Some("https://example.com/release"), false, true),
            "https://example.com/release"
        );
        assert_eq!(
            pick_release_download_url(&[], None, false, false),
            GITHUB_RELEASES_PAGE_URL
        );
    }
}
