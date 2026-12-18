use crate::images::{compress_to_jpeg, DEFAULT_JPEG_QUALITY, DEFAULT_MAX_IMAGE_DIM};
use crate::models::{AppError, GeminiAnalysisResult};
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use reqwest::{Client, StatusCode};
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

const GEMINI_API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta/models";
const REQUEST_TIMEOUT_SECS: u64 = 45;

fn is_english(language: &str) -> bool {
    language.trim().eq_ignore_ascii_case("en")
}

fn build_food_prompt(note: Option<&str>, language: &str) -> String {
    let base = if is_english(language) {
        concat!(
            "You are an expert nutritionist specializing in Thai and international cuisine. ",
            "Analyze the food in this photo and estimate total nutrition for the visible serving.\n",
            "Rules:\n",
            "1. Identify the dish accurately (Thai street food, home-cooked dishes, drinks, or international food).\n",
            "2. Estimate typical serving sizes (e.g., 1 plate, 1 bowl, 1 cup) unless the photo or user note indicates otherwise.\n",
            "3. Return `name`, `servingDescription`, and brief `notes` in natural English.\n",
            "4. Return realistic non-negative numbers for `calories`, `carbsG`, `proteinG`, and `fatG`.\n",
            "5. Set `confidence` to one of: \"high\", \"medium\", or \"low\"."
        )
    } else {
        concat!(
            "You are an expert nutritionist specializing in Thai and international cuisine. ",
            "Analyze the food in this photo and estimate total nutrition for the visible serving.\n",
            "Rules:\n",
            "1. Identify the dish accurately (Thai street food, home-cooked dishes, drinks, or international food).\n",
            "2. Estimate typical Thai serving sizes (e.g., 1 จาน, 1 ชาม, 1 แก้ว) unless the photo or user note indicates otherwise.\n",
            "3. Return `name`, `servingDescription`, and brief `notes` in natural Thai.\n",
            "4. Return realistic non-negative numbers for `calories`, `carbsG`, `proteinG`, and `fatG`.\n",
            "5. Set `confidence` to one of: \"high\", \"medium\", or \"low\"."
        )
    };

    match note.map(str::trim).filter(|s| !s.is_empty()) {
        Some(extra) => format!("{base}\nUser note (adjust portion/ingredients accordingly): {extra}"),
        None => base.to_string(),
    }
}

fn build_text_estimation_prompt(food_name: &str, note: Option<&str>, language: &str) -> String {
    let base = if is_english(language) {
        concat!(
            "You are an expert nutritionist specializing in Thai and international cuisine. ",
            "Estimate total nutrition for the requested food item and portion.\n",
            "Rules:\n",
            "1. Identify the dish accurately (Thai street food, home-cooked dishes, drinks, snacks, or international food).\n",
            "2. Estimate a typical single serving (e.g., 1 plate, 1 bowl, 1 cup) unless the food name or user note specifies a different portion.\n",
            "3. Return `name`, `servingDescription`, and brief `notes` in natural English.\n",
            "4. Return realistic non-negative numbers for `calories`, `carbsG`, `proteinG`, and `fatG`.\n",
            "5. Set `confidence` to one of: \"high\", \"medium\", or \"low\"."
        )
    } else {
        concat!(
            "You are an expert nutritionist specializing in Thai and international cuisine. ",
            "Estimate total nutrition for the requested food item and portion.\n",
            "Rules:\n",
            "1. Identify the dish accurately (Thai street food, home-cooked dishes, drinks, snacks, or international food).\n",
            "2. Estimate a typical Thai serving size (e.g., 1 จาน, 1 ชาม, 1 แก้ว) unless the food name or user note specifies a different portion.\n",
            "3. Return `name`, `servingDescription`, and brief `notes` in natural Thai.\n",
            "4. Return realistic non-negative numbers for `calories`, `carbsG`, `proteinG`, and `fatG`.\n",
            "5. Set `confidence` to one of: \"high\", \"medium\", or \"low\"."
        )
    };

    let dish = food_name.trim();
    match note.map(str::trim).filter(|s| !s.is_empty()) {
        Some(extra) => format!(
            "{base}\nFood name: {dish}\nUser note (adjust portion/ingredients accordingly): {extra}"
        ),
        None => format!("{base}\nFood name: {dish}"),
    }
}

fn response_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "name": { "type": "STRING" },
            "calories": { "type": "NUMBER" },
            "carbsG": { "type": "NUMBER" },
            "proteinG": { "type": "NUMBER" },
            "fatG": { "type": "NUMBER" },
            "servingDescription": { "type": "STRING" },
            "confidence": {
                "type": "STRING",
                "enum": ["high", "medium", "low"]
            },
            "notes": { "type": "STRING" }
        },
        "required": [
            "name",
            "calories",
            "carbsG",
            "proteinG",
            "fatG",
            "servingDescription",
            "confidence",
            "notes"
        ]
    })
}

fn extract_api_error_message(body: &str) -> Option<String> {
    let parsed: Value = serde_json::from_str(body).ok()?;
    let msg = parsed.get("error")?.get("message")?.as_str()?.trim();
    if msg.is_empty() {
        return None;
    }
    let clipped: String = msg.chars().take(180).collect();
    Some(clipped)
}

fn map_http_error(status: StatusCode, model: &str, body: &str) -> AppError {
    let lower = body.to_ascii_lowercase();
    let detail = extract_api_error_message(body);
    match status.as_u16() {
        401 | 403 => AppError::InvalidApiKey,
        400 if lower.contains("api_key_invalid") || lower.contains("api key not valid") => {
            AppError::InvalidApiKey
        }
        400 => match detail {
            Some(msg) => AppError::GeminiApi(format!("คำขอไปยัง Gemini ไม่ถูกต้อง ({msg})")),
            None => AppError::GeminiApi(
                "คำขอไปยัง Gemini ไม่ถูกต้อง กรุณาลองใช้รูปภาพอื่นหรือตรวจสอบชื่อโมเดล".to_string(),
            ),
        },
        404 => match detail {
            Some(msg) => AppError::GeminiApi(format!(
                "ไม่พบโมเดล {model} หรือโมเดลถูกยกเลิกแล้ว กรุณาเปลี่ยนโมเดลในหน้าตั้งค่า ({msg})"
            )),
            None => AppError::GeminiApi(format!(
                "ไม่พบโมเดล {model} กรุณาเปลี่ยนโมเดลในหน้าตั้งค่า"
            )),
        },
        429 => AppError::RateLimited,
        503 => AppError::GeminiApi(
            "เซิร์ฟเวอร์ Gemini มีผู้ใช้งานหนาแน่นชั่วคราว (503) กรุณาลองอีกครั้งในอีกสักครู่"
                .to_string(),
        ),
        code => match detail {
            Some(msg) => AppError::GeminiApi(format!("เซิร์ฟเวอร์ Gemini ตอบกลับสถานะ {code} ({msg})")),
            None => AppError::GeminiApi(format!("เซิร์ฟเวอร์ Gemini ตอบกลับสถานะ {code}")),
        },
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeminiTokenUsage {
    #[serde(default)]
    pub prompt_token_count: u64,
    #[serde(default)]
    pub candidates_token_count: u64,
    #[serde(default)]
    pub total_token_count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GeminiModelInfo {
    pub display_name: String,
    pub input_token_limit: u64,
    pub output_token_limit: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiModelApiResponse {
    display_name: Option<String>,
    input_token_limit: Option<u64>,
    output_token_limit: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct GeminiApiResponse {
    candidates: Option<Vec<GeminiCandidate>>,
    #[serde(rename = "usageMetadata")]
    usage_metadata: Option<GeminiTokenUsage>,
}

#[derive(Debug, Deserialize)]
struct GeminiCandidate {
    content: Option<GeminiContent>,
}

#[derive(Debug, Deserialize)]
struct GeminiContent {
    parts: Option<Vec<GeminiPart>>,
}

#[derive(Debug, Deserialize)]
struct GeminiPart {
    text: Option<String>,
    #[serde(default)]
    thought: bool,
}

fn strip_markdown_fences(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(after_open) = trimmed.strip_prefix("```") {
        let after_lang = match after_open.find('\n') {
            Some(idx) => &after_open[idx + 1..],
            None => after_open,
        };
        if let Some(body) = after_lang.strip_suffix("```") {
            return body.trim();
        }
    }
    trimmed
}

fn clamp_non_negative(v: f64) -> f64 {
    if !v.is_finite() || v < 0.0 {
        0.0
    } else {
        (v * 10.0).round() / 10.0
    }
}

fn normalize_confidence(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "high" => "high".to_string(),
        "low" => "low".to_string(),
        _ => "medium".to_string(),
    }
}

pub fn parse_usage_metadata(body: &str) -> Option<GeminiTokenUsage> {
    let envelope: GeminiApiResponse = serde_json::from_str(body).ok()?;
    envelope.usage_metadata
}

pub fn parse_model_info(body: &str, fallback_model: &str) -> Result<GeminiModelInfo, AppError> {
    let parsed: GeminiModelApiResponse = serde_json::from_str(body)
        .map_err(|e| AppError::GeminiParse(format!("โครงสร้างข้อมูลโมเดลไม่ถูกต้อง: {e}")))?;

    let display_name = parsed
        .display_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_model)
        .to_string();

    Ok(GeminiModelInfo {
        display_name,
        input_token_limit: parsed.input_token_limit.unwrap_or(0),
        output_token_limit: parsed.output_token_limit.unwrap_or(0),
    })
}

pub fn parse_gemini_response_with_usage(
    body: &str,
) -> Result<(GeminiAnalysisResult, Option<GeminiTokenUsage>), AppError> {
    let envelope: GeminiApiResponse = serde_json::from_str(body)
        .map_err(|e| AppError::GeminiParse(format!("โครงสร้างตอบกลับไม่ถูกต้อง: {e}")))?;

    let usage = envelope.usage_metadata;

    let text = envelope
        .candidates
        .into_iter()
        .flatten()
        .filter_map(|c| c.content)
        .flat_map(|c| c.parts.into_iter().flatten())
        .filter(|p| !p.thought)
        .filter_map(|p| p.text)
        .find(|t| !t.trim().is_empty())
        .ok_or_else(|| {
            AppError::GeminiParse("Gemini ไม่ได้ส่งข้อความผลลัพธ์กลับมา".to_string())
        })?;

    let cleaned = strip_markdown_fences(&text);
    let mut parsed: GeminiAnalysisResult = serde_json::from_str(cleaned)
        .map_err(|e| AppError::GeminiParse(format!("แปลง JSON โภชนาการไม่สำเร็จ: {e}")))?;

    parsed.name = if parsed.name.trim().is_empty() {
        "อาหารไม่ทราบชื่อ".to_string()
    } else {
        parsed.name.trim().to_string()
    };
    parsed.calories = clamp_non_negative(parsed.calories).round();
    parsed.carbs_g = clamp_non_negative(parsed.carbs_g);
    parsed.protein_g = clamp_non_negative(parsed.protein_g);
    parsed.fat_g = clamp_non_negative(parsed.fat_g);
    parsed.serving_description = parsed.serving_description.trim().to_string();
    parsed.confidence = normalize_confidence(&parsed.confidence);
    parsed.notes = parsed.notes.trim().to_string();

    Ok((parsed, usage))
}

#[allow(dead_code)]
pub fn parse_gemini_response(body: &str) -> Result<GeminiAnalysisResult, AppError> {
    parse_gemini_response_with_usage(body).map(|(result, _)| result)
}

async fn send_nutrition_request(
    api_key: &str,
    model: &str,
    parts: Value,
) -> Result<(GeminiAnalysisResult, Option<GeminiTokenUsage>), AppError> {
    let url = format!("{GEMINI_API_BASE}/{model}:generateContent");
    let payload = json!({
        "contents": [{
            "role": "user",
            "parts": parts
        }],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
            "responseSchema": response_schema()
        }
    });

    let client = Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    let mut last_status = StatusCode::INTERNAL_SERVER_ERROR;
    let mut last_body = String::new();

    for attempt in 0..2 {
        let resp = client
            .post(&url)
            .query(&[("key", api_key.trim())])
            .json(&payload)
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    AppError::GeminiApi("หมดเวลาเชื่อมต่อ Gemini API กรุณาลองใหม่อีกครั้ง".to_string())
                } else {
                    AppError::GeminiApi(format!("ไม่สามารถเชื่อมต่อเครือข่ายได้: {e}"))
                }
            })?;

        last_status = resp.status();
        last_body = resp
            .text()
            .await
            .map_err(|e| AppError::GeminiApi(e.to_string()))?;

        if last_status.is_success() {
            return parse_gemini_response_with_usage(&last_body);
        }

        if last_status == StatusCode::SERVICE_UNAVAILABLE && attempt == 0 {
            let _ = tauri::async_runtime::spawn_blocking(|| {
                std::thread::sleep(Duration::from_millis(1200));
            })
            .await;
            continue;
        }

        return Err(map_http_error(last_status, model, &last_body));
    }

    Err(map_http_error(last_status, model, &last_body))
}

pub async fn analyze_food_photo(
    api_key: &str,
    model: &str,
    image_base64: &str,
    note: Option<&str>,
    language: &str,
) -> Result<(GeminiAnalysisResult, Option<GeminiTokenUsage>), AppError> {
    if api_key.trim().is_empty() {
        return Err(AppError::MissingApiKey);
    }

    let jpeg_bytes = compress_to_jpeg(image_base64, DEFAULT_MAX_IMAGE_DIM, DEFAULT_JPEG_QUALITY)?;
    let encoded_jpeg = BASE64_STANDARD.encode(jpeg_bytes);

    let parts = json!([
        { "text": build_food_prompt(note, language) },
        {
            "inlineData": {
                "mimeType": "image/jpeg",
                "data": encoded_jpeg
            }
        }
    ]);

    send_nutrition_request(api_key, model, parts).await
}

pub async fn estimate_food_text(
    api_key: &str,
    model: &str,
    food_name: &str,
    note: Option<&str>,
    language: &str,
) -> Result<(GeminiAnalysisResult, Option<GeminiTokenUsage>), AppError> {
    if api_key.trim().is_empty() {
        return Err(AppError::MissingApiKey);
    }
    if food_name.trim().is_empty() {
        return Err(AppError::Validation("กรุณาระบุชื่ออาหาร".to_string()));
    }

    let parts = json!([
        { "text": build_text_estimation_prompt(food_name, note, language) }
    ]);

    send_nutrition_request(api_key, model, parts).await
}

pub async fn test_connection(
    api_key: &str,
    model: &str,
) -> Result<(String, Option<GeminiTokenUsage>), AppError> {
    if api_key.trim().is_empty() {
        return Err(AppError::MissingApiKey);
    }

    let url = format!("{GEMINI_API_BASE}/{model}:generateContent");
    let payload = json!({
        "contents": [{
            "role": "user",
            "parts": [{ "text": "ตอบว่า OK" }]
        }],
        "generationConfig": {
            "temperature": 0.0
        }
    });

    let client = Client::builder()
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    let mut last_status = StatusCode::INTERNAL_SERVER_ERROR;
    let mut last_body = String::new();

    for attempt in 0..2 {
        let resp = client
            .post(&url)
            .query(&[("key", api_key.trim())])
            .json(&payload)
            .send()
            .await
            .map_err(|e| AppError::GeminiApi(format!("ไม่สามารถเชื่อมต่อ Gemini API ได้: {e}")))?;

        last_status = resp.status();
        last_body = resp
            .text()
            .await
            .map_err(|e| AppError::GeminiApi(e.to_string()))?;

        if last_status.is_success() {
            let usage = parse_usage_metadata(&last_body);
            return Ok((format!("เชื่อมต่อสำเร็จ ({model})"), usage));
        }

        if last_status == StatusCode::SERVICE_UNAVAILABLE && attempt == 0 {
            let _ = tauri::async_runtime::spawn_blocking(|| {
                std::thread::sleep(Duration::from_millis(1000));
            })
            .await;
            continue;
        }

        return Err(map_http_error(last_status, model, &last_body));
    }

    Err(map_http_error(last_status, model, &last_body))
}

pub async fn get_model_info(api_key: &str, model: &str) -> Result<GeminiModelInfo, AppError> {
    if api_key.trim().is_empty() {
        return Err(AppError::MissingApiKey);
    }

    let trimmed = model.trim();
    let normalized_model = trimmed.strip_prefix("models/").unwrap_or(trimmed);
    if normalized_model.is_empty() {
        return Err(AppError::Validation("กรุณาระบุชื่อโมเดล Gemini".to_string()));
    }

    let url = format!("{GEMINI_API_BASE}/{normalized_model}");
    let client = Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    let resp = client
        .get(&url)
        .query(&[("key", api_key.trim())])
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                AppError::GeminiApi("หมดเวลาเชื่อมต่อ Gemini API กรุณาลองใหม่อีกครั้ง".to_string())
            } else {
                AppError::GeminiApi(format!("ไม่สามารถเชื่อมต่อ Gemini API ได้: {e}"))
            }
        })?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    if status.is_success() {
        return parse_model_info(&body, normalized_model);
    }

    Err(map_http_error(status, normalized_model, &body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_clean_json_response() {
        let envelope = json!({
            "candidates": [{
                "content": {
                    "parts": [{
                        "text": "{\"name\":\"ผัดไทยกุ้งสด\",\"calories\":540.4,\"carbsG\":68.25,\"proteinG\":22.1,\"fatG\":18.6,\"servingDescription\":\"1 จานปกติ\",\"confidence\":\"high\",\"notes\":\"มีถั่วลิสงและน้ำมันผัด\"}"
                    }]
                }
            }]
        })
        .to_string();

        let result = parse_gemini_response(&envelope).expect("parse");
        assert_eq!(result.name, "ผัดไทยกุ้งสด");
        assert_eq!(result.calories, 540.0);
        assert_eq!(result.carbs_g, 68.3);
        assert_eq!(result.protein_g, 22.1);
        assert_eq!(result.fat_g, 18.6);
        assert_eq!(result.serving_description, "1 จานปกติ");
        assert_eq!(result.confidence, "high");
    }

    #[test]
    fn strips_fences_and_clamps_negative_values() {
        let fenced = "```json\n{\"name\":\"ชาไทยเย็น\",\"calories\":-50,\"carbsG\":42,\"proteinG\":-3,\"fatG\":8,\"servingDescription\":\"1 แก้ว 16 ออนซ์\",\"confidence\":\"UNKNOWN\",\"notes\":\"หวานปกติ\"}\n```";
        let envelope = json!({
            "candidates": [{
                "content": { "parts": [{ "text": fenced }] }
            }]
        })
        .to_string();

        let result = parse_gemini_response(&envelope).expect("parse fenced");
        assert_eq!(result.name, "ชาไทยเย็น");
        assert_eq!(result.calories, 0.0);
        assert_eq!(result.protein_g, 0.0);
        assert_eq!(result.confidence, "medium");
    }

    #[test]
    fn maps_http_errors_to_friendly_thai_variants() {
        assert!(matches!(
            map_http_error(StatusCode::UNAUTHORIZED, "gemini-3.5-flash-lite", ""),
            AppError::InvalidApiKey
        ));
        assert!(matches!(
            map_http_error(StatusCode::BAD_REQUEST, "gemini-3.5-flash-lite", "API_KEY_INVALID"),
            AppError::InvalidApiKey
        ));
        assert!(matches!(
            map_http_error(StatusCode::TOO_MANY_REQUESTS, "gemini-3.5-flash-lite", "quota exceeded"),
            AppError::RateLimited
        ));

        let not_found_body = r#"{"error":{"code":404,"message":"This model models/gemini-2.0-flash is no longer available."}}"#;
        let err_404 = map_http_error(StatusCode::NOT_FOUND, "gemini-2.0-flash", not_found_body);
        assert!(err_404.to_string().contains("gemini-2.0-flash"));
        assert!(err_404.to_string().contains("no longer available"));

        let err_503 = map_http_error(StatusCode::SERVICE_UNAVAILABLE, "gemini-3.5-flash-lite", "");
        assert!(err_503.to_string().contains("503"));
    }

    #[test]
    fn skips_thought_parts_when_parsing_json() {
        let envelope = json!({
            "candidates": [{
                "content": {
                    "parts": [
                        { "text": "กำลังคิดแคลอรี่...", "thought": true },
                        { "text": "{\"name\":\"ข้าวมันไก่ต้ม\",\"calories\":596,\"carbsG\":72,\"proteinG\":24,\"fatG\":23,\"servingDescription\":\"1 จาน\",\"confidence\":\"high\",\"notes\":\"รวมน้ำจิ้ม\"}" }
                    ]
                }
            }]
        })
        .to_string();

        let result = parse_gemini_response(&envelope).expect("skip thought part");
        assert_eq!(result.name, "ข้าวมันไก่ต้ม");
        assert_eq!(result.calories, 596.0);
    }

    #[test]
    fn empty_candidates_returns_parse_error() {
        let envelope = json!({ "candidates": [] }).to_string();
        assert!(matches!(
            parse_gemini_response(&envelope),
            Err(AppError::GeminiParse(_))
        ));
    }

    #[test]
    fn food_prompt_respects_thai_and_english_language() {
        let th_prompt = build_food_prompt(Some("ไม่ใส่น้ำมัน"), "th");
        assert!(th_prompt.contains("natural Thai"));
        assert!(th_prompt.contains("1 จาน"));
        assert!(th_prompt.contains("ไม่ใส่น้ำมัน"));

        let en_prompt = build_food_prompt(Some("half rice"), "en");
        assert!(en_prompt.contains("natural English"));
        assert!(en_prompt.contains("1 plate"));
        assert!(en_prompt.contains("half rice"));

        let fallback_prompt = build_food_prompt(None, "unknown");
        assert!(fallback_prompt.contains("natural Thai"));
    }

    #[test]
    fn text_estimation_prompt_includes_food_name_note_and_language() {
        let th_prompt = build_text_estimation_prompt(" ข้าวมันไก่ต้ม ", Some("ไม่เอาหนัง"), "th");
        assert!(th_prompt.contains("natural Thai"));
        assert!(th_prompt.contains("Food name: ข้าวมันไก่ต้ม"));
        assert!(th_prompt.contains("ไม่เอาหนัง"));

        let en_prompt = build_text_estimation_prompt("Grilled Salmon", None, "EN");
        assert!(en_prompt.contains("natural English"));
        assert!(en_prompt.contains("Food name: Grilled Salmon"));
        assert!(!en_prompt.contains("User note"));
    }

    #[test]
    fn estimate_food_text_validates_api_key_and_food_name() {
        let missing_key = tauri::async_runtime::block_on(estimate_food_text(
            "   ",
            "gemini-3.5-flash-lite",
            "Pad Thai",
            None,
            "en",
        ));
        assert!(matches!(missing_key, Err(AppError::MissingApiKey)));

        let empty_name = tauri::async_runtime::block_on(estimate_food_text(
            "test-key",
            "gemini-3.5-flash-lite",
            "   ",
            None,
            "th",
        ));
        assert!(matches!(empty_name, Err(AppError::Validation(_))));
    }

    #[test]
    fn parses_usage_metadata_when_present_or_missing() {
        let with_usage = json!({
            "candidates": [{
                "content": {
                    "parts": [{
                        "text": "{\"name\":\"ส้มตำ\",\"calories\":180,\"carbsG\":25,\"proteinG\":6,\"fatG\":5,\"servingDescription\":\"1 จาน\",\"confidence\":\"high\",\"notes\":\"\"}"
                    }]
                }
            }],
            "usageMetadata": {
                "promptTokenCount": 412,
                "candidatesTokenCount": 95,
                "totalTokenCount": 507
            }
        })
        .to_string();

        let (result, usage) = parse_gemini_response_with_usage(&with_usage).expect("parse with usage");
        assert_eq!(result.name, "ส้มตำ");
        assert_eq!(
            usage,
            Some(GeminiTokenUsage {
                prompt_token_count: 412,
                candidates_token_count: 95,
                total_token_count: 507,
            })
        );
        assert_eq!(parse_usage_metadata(&with_usage), usage);

        let without_usage = json!({ "candidates": [] }).to_string();
        assert_eq!(parse_usage_metadata(&without_usage), None);
    }

    #[test]
    fn parses_model_info_with_fallbacks() {
        let full_body = json!({
            "name": "models/gemini-3.5-flash-lite",
            "displayName": "Gemini 3.5 Flash-Lite",
            "inputTokenLimit": 1048576,
            "outputTokenLimit": 65536
        })
        .to_string();
        let info = parse_model_info(&full_body, "gemini-3.5-flash-lite").expect("parse full");
        assert_eq!(info.display_name, "Gemini 3.5 Flash-Lite");
        assert_eq!(info.input_token_limit, 1_048_576);
        assert_eq!(info.output_token_limit, 65_536);

        let minimal = parse_model_info("{}", "gemini-3.5-flash-lite").expect("parse minimal");
        assert_eq!(minimal.display_name, "gemini-3.5-flash-lite");
        assert_eq!(minimal.input_token_limit, 0);
        assert_eq!(minimal.output_token_limit, 0);

        let missing_key = tauri::async_runtime::block_on(get_model_info(
            "   ",
            "gemini-3.5-flash-lite",
        ));
        assert!(matches!(missing_key, Err(AppError::MissingApiKey)));
    }
}
