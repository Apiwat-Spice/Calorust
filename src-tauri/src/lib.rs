mod commands;
mod db;
mod gemini;
mod images;
mod models;
mod nutrition;

use commands::AppState;
use db::Database;
use std::fs;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    dotenvy::dotenv().ok();

    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("ไม่สามารถเปิดโฟลเดอร์ข้อมูลแอปได้: {e}"))?;
            fs::create_dir_all(&app_data_dir)?;

            let db_path = app_data_dir.join("calorirust.db");
            let images_dir = app_data_dir.join("images");
            fs::create_dir_all(&images_dir)?;

            let database = Database::open(&db_path)
                .map_err(|e| format!("ไม่สามารถเปิดฐานข้อมูล SQLite ได้: {e}"))?;

            app.manage(AppState {
                db: database,
                images_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_day_detail,
            commands::get_month_summaries,
            commands::get_range_summaries,
            commands::save_food_log,
            commands::delete_food_log,
            commands::get_food_image,
            commands::download_food_image,
            commands::analyze_food_photo,
            commands::estimate_food_text,
            commands::list_preset_categories,
            commands::save_preset_category,
            commands::delete_preset_category,
            commands::list_food_presets,
            commands::save_food_preset,
            commands::delete_food_preset,
            commands::quick_log_preset,
            commands::get_goal,
            commands::update_goal,
            commands::calculate_tdee,
            commands::get_settings,
            commands::save_settings,
            commands::test_gemini_connection,
            commands::check_gemini_quota,
            commands::open_external_url,
            commands::send_os_notification,
            commands::prepare_csv_export,
            commands::export_csv_data,
            commands::clear_app_data,
            commands::check_app_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Calorust");
}
