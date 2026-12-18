use crate::models::AppError;
use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use std::fs;
use std::path::{Component, Path};
use uuid::Uuid;

pub const DEFAULT_MAX_IMAGE_DIM: u32 = 768;
pub const DEFAULT_JPEG_QUALITY: u8 = 80;

pub fn strip_data_url_prefix(input: &str) -> &str {
    let trimmed = input.trim();
    if let Some(rest) = trimmed.strip_prefix("data:") {
        if let Some((_, payload)) = rest.split_once(',') {
            return payload.trim();
        }
    }
    trimmed
}

pub fn compress_to_jpeg(raw_base64: &str, max_dim: u32, quality: u8) -> Result<Vec<u8>, AppError> {
    let payload = strip_data_url_prefix(raw_base64);
    if payload.is_empty() {
        return Err(AppError::Image("ข้อมูลรูปภาพว่างเปล่า".to_string()));
    }

    let cleaned: String = payload.chars().filter(|c| !c.is_ascii_whitespace()).collect();
    let decoded_bytes = BASE64_STANDARD
        .decode(cleaned)
        .map_err(|e| AppError::Image(format!("ถอดรหัส Base64 ไม่สำเร็จ: {e}")))?;

    let img = image::load_from_memory(&decoded_bytes)
        .map_err(|e| AppError::Image(format!("ไฟล์รูปภาพไม่ถูกต้องหรือไม่รองรับ: {e}")))?;

    let resized = if max_dim > 0 && (img.width() > max_dim || img.height() > max_dim) {
        img.resize(max_dim, max_dim, FilterType::Triangle)
    } else {
        img
    };

    let rgb = resized.to_rgb8();
    let mut output = Vec::new();
    let mut encoder = JpegEncoder::new_with_quality(&mut output, quality.clamp(10, 100));
    encoder
        .encode(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            image::ExtendedColorType::Rgb8,
        )
        .map_err(|e| AppError::Image(format!("บีบอัดรูปภาพ JPEG ไม่สำเร็จ: {e}")))?;

    Ok(output)
}

pub fn validate_safe_filename(filename: &str) -> Result<(), AppError> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
    {
        return Err(AppError::Validation(
            "ชื่อไฟล์รูปภาพไม่ถูกต้อง".to_string(),
        ));
    }

    let mut components = Path::new(filename).components();
    match (components.next(), components.next()) {
        (Some(Component::Normal(_)), None) => Ok(()),
        _ => Err(AppError::Validation(
            "ชื่อไฟล์รูปภาพไม่ถูกต้อง".to_string(),
        )),
    }
}

pub fn save_food_image(images_dir: &Path, raw_base64: &str) -> Result<String, AppError> {
    fs::create_dir_all(images_dir)?;
    let jpeg_bytes = compress_to_jpeg(raw_base64, DEFAULT_MAX_IMAGE_DIM, DEFAULT_JPEG_QUALITY)?;
    let filename = format!("{}.jpg", Uuid::new_v4());
    let dest = images_dir.join(&filename);
    fs::write(dest, jpeg_bytes)?;
    Ok(filename)
}

pub fn load_food_image_data_url(images_dir: &Path, filename: &str) -> Result<String, AppError> {
    validate_safe_filename(filename)?;
    let path = images_dir.join(filename);
    if !path.exists() {
        return Err(AppError::NotFound(format!("ไม่พบรูปภาพ {filename}")));
    }
    let bytes = fs::read(path)?;
    let encoded = BASE64_STANDARD.encode(bytes);
    Ok(format!("data:image/jpeg;base64,{encoded}"))
}

pub fn delete_food_image(images_dir: &Path, filename: &str) {
    if validate_safe_filename(filename).is_ok() {
        let _ = fs::remove_file(images_dir.join(filename));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageBuffer, Rgb};
    use std::io::Cursor;
    use tempfile::tempdir;

    fn make_png_base64(width: u32, height: u32) -> String {
        let img: ImageBuffer<Rgb<u8>, Vec<u8>> =
            ImageBuffer::from_fn(width, height, |x, y| Rgb([(x % 256) as u8, (y % 256) as u8, 128]));
        let mut buf = Cursor::new(Vec::new());
        img.write_to(&mut buf, image::ImageFormat::Png)
            .expect("encode png");
        BASE64_STANDARD.encode(buf.into_inner())
    }

    #[test]
    fn strip_prefix_handles_data_urls_and_raw() {
        assert_eq!(
            strip_data_url_prefix("data:image/png;base64,AAAA"),
            "AAAA"
        );
        assert_eq!(strip_data_url_prefix("  BBBB  "), "BBBB");
    }

    #[test]
    fn compress_resizes_large_image_preserving_aspect_ratio() {
        let raw_b64 = format!("data:image/png;base64,{}", make_png_base64(1600, 800));
        let jpeg = compress_to_jpeg(&raw_b64, 768, 80).expect("compress");
        let decoded = image::load_from_memory(&jpeg).expect("decode jpeg");
        assert_eq!(decoded.width(), 768);
        assert_eq!(decoded.height(), 384);
    }

    #[test]
    fn save_load_delete_roundtrip_and_traversal_guard() {
        let dir = tempdir().expect("tempdir");
        let raw_b64 = make_png_base64(200, 150);

        let filename = save_food_image(dir.path(), &raw_b64).expect("save");
        assert!(filename.ends_with(".jpg"));

        let data_url = load_food_image_data_url(dir.path(), &filename).expect("load");
        assert!(data_url.starts_with("data:image/jpeg;base64,"));

        assert!(load_food_image_data_url(dir.path(), "../secret.jpg").is_err());
        assert!(load_food_image_data_url(dir.path(), "sub/file.jpg").is_err());
        assert!(load_food_image_data_url(dir.path(), r"sub\file.jpg").is_err());

        delete_food_image(dir.path(), &filename);
        assert!(load_food_image_data_url(dir.path(), &filename).is_err());
    }
}
