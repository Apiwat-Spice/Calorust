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

fn build_food_prompt(note: Option<&str>) -> String {
    let base = concat!(
        "You are an expert nutritionist specializing in Thai and international cuisine. ",
        "Analyze the food in this photo and estimate total nutrition for the visible serving.\n",
        "Rules:\n",
        "1. Identify the dish accurately (Thai street food, home-cooked dishes, drinks, or international food).\n",
        "2. Estimate typical Thai serving sizes (e.g., 1 จาน, 1 ชาม, 1 แก้ว) unless the photo or user note indicates otherwise.\n",
        "3. Return `name`, `servingDescription`, and brief `notes` in natural Thai.\n",
        "4. Return realistic non-negative numbers for `calories`, `carbsG`, `proteinG`, and `fatG`.\n",
        "5. Set `confidence` to one of: \"high\", \"medium\", or \"low\"."
    );

    match note.map(str::trim).filter(|s| !s.is_empty()) {
        Some(extra) => format!("{base}\nUser note (adjust portion/ingredients accordingly): {extra}"),
        None => base.to_string(),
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

fn map_http_error(status: StatusCode, body: &str) -> AppError {
    let lower = body.to_ascii_lowercase();
    match status.as_u16() {
        401 | 403 => AppError::InvalidApiKey,
        400 if lower.contains("api_key_invalid") || lower.contains("api key not valid") => {
            AppError::InvalidApiKey
        }
        400 => AppError::GeminiApi(
            "คำขอไปยัง Gemini ไม่ถูกต้อง กรุณาลองใช้รูปภาพอื่นหรือตรวจสอบชื่อโมเดล".to_string(),
        ),
        429 => AppError::RateLimited,
        _ => AppError::GeminiApi(format!("เซิร์ฟเวอร์ Gemini ตอบกลับสถานะ {}", status.as_u16())),
    }
}

#[derive(Debug, Deserialize)]
struct GeminiApiResponse {
    candidates: Option<Vec<GeminiCandidate>>,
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

pub fn parse_gemini_response(body: &str) -> Result<GeminiAnalysisResult, AppError> {
    let envelope: GeminiApiResponse = serde_json::from_str(body)
        .map_err(|e| AppError::GeminiParse(format!("โครงสร้างตอบกลับไม่ถูกต้อง: {e}")))?;

    let text = envelope
        .candidates
        .into_iter()
        .flatten()
        .filter_map(|c| c.content)
        .flat_map(|c| c.parts.into_iter().flatten())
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

    Ok(parsed)
}

pub async fn analyze_food_photo(
    api_key: &str,
    model: &str,
    image_base64: &str,
    note: Option<&str>,
) -> Result<GeminiAnalysisResult, AppError> {
    if api_key.trim().is_empty() {
        return Err(AppError::MissingApiKey);
    }

    let jpeg_bytes = compress_to_jpeg(image_base64, DEFAULT_MAX_IMAGE_DIM, DEFAULT_JPEG_QUALITY)?;
    let encoded_jpeg = BASE64_STANDARD.encode(jpeg_bytes);

    let url = format!("{GEMINI_API_BASE}/{model}:generateContent");
    let payload = json!({
        "contents": [{
            "role": "user",
            "parts": [
                { "text": build_food_prompt(note) },
                {
                    "inlineData": {
                        "mimeType": "image/jpeg",
                        "data": encoded_jpeg
                    }
                }
            ]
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

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    if !status.is_success() {
        return Err(map_http_error(status, &body));
    }

    parse_gemini_response(&body)
}

pub async fn test_connection(api_key: &str, model: &str) -> Result<String, AppError> {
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
            "maxOutputTokens": 16,
            "temperature": 0.0
        }
    });

    let client = Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    let resp = client
        .post(&url)
        .query(&[("key", api_key.trim())])
        .json(&payload)
        .send()
        .await
        .map_err(|e| AppError::GeminiApi(format!("ไม่สามารถเชื่อมต่อ Gemini API ได้: {e}")))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::GeminiApi(e.to_string()))?;

    if !status.is_success() {
        return Err(map_http_error(status, &body));
    }

    Ok(format!("เชื่อมต่อสำเร็จ ({model})"))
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
            map_http_error(StatusCode::UNAUTHORIZED, ""),
            AppError::InvalidApiKey
        ));
        assert!(matches!(
            map_http_error(StatusCode::BAD_REQUEST, "API_KEY_INVALID"),
            AppError::InvalidApiKey
        ));
        assert!(matches!(
            map_http_error(StatusCode::TOO_MANY_REQUESTS, "quota exceeded"),
            AppError::RateLimited
        ));
    }

    #[test]
    fn empty_candidates_returns_parse_error() {
        let envelope = json!({ "candidates": [] }).to_string();
        assert!(matches!(
            parse_gemini_response(&envelope),
            Err(AppError::GeminiParse(_))
        ));
    }
}
