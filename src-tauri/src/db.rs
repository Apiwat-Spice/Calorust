use crate::models::{
    AppError, DailyGoal, DayDetail, DaySummary, FoodLog, FoodPreset, MealType, PresetCategory,
    SaveFoodLogInput, SaveFoodPresetInput, SavePresetCategoryInput,
};
use crate::nutrition::evaluate_goal_status;
use chrono::{Duration, NaiveDate, Utc};
use rusqlite::{params, params_from_iter, types::Value as SqlValue, Connection, OptionalExtension};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::str::FromStr;
use std::sync::{Mutex, MutexGuard};

pub const KV_GOAL_JSON: &str = "goal_json";
pub const KV_GEMINI_API_KEY: &str = "gemini_api_key";
pub const KV_GEMINI_MODEL: &str = "gemini_model";
pub const KV_THEME: &str = "theme";
pub const KV_LANGUAGE: &str = "language";
const KV_PRESET_CATEGORIES_SEEDED: &str = "preset_categories_seeded";

pub const DEFAULT_GEMINI_MODEL: &str = "gemini-3.5-flash-lite";
pub const DEFAULT_THEME: &str = "system";
pub const DEFAULT_LANGUAGE: &str = "th";
const DEFAULT_PRESET_ICON: &str = "utensils";

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        Ok(db)
    }

    #[allow(dead_code)]
    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        Ok(db)
    }

    fn lock_conn(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
        self.conn
            .lock()
            .map_err(|_| AppError::Database("ไม่สามารถเข้าถึงการเชื่อมต่อฐานข้อมูลได้".to_string()))
    }

    fn init_schema(&self) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS food_logs (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 date TEXT NOT NULL,
                 meal_type TEXT NOT NULL,
                 name TEXT NOT NULL,
                 calories REAL NOT NULL,
                 carbs_g REAL NOT NULL,
                 protein_g REAL NOT NULL,
                 fat_g REAL NOT NULL,
                 note TEXT NOT NULL DEFAULT '',
                 image_path TEXT,
                 created_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_food_logs_date ON food_logs(date);
             CREATE TABLE IF NOT EXISTS app_kv (
                 key TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS preset_categories (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 slug TEXT UNIQUE,
                 name TEXT NOT NULL,
                 icon TEXT NOT NULL DEFAULT 'utensils',
                 sort_order INTEGER NOT NULL DEFAULT 0,
                 is_system INTEGER NOT NULL DEFAULT 0
             );
             CREATE TABLE IF NOT EXISTS food_presets (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 category_id INTEGER REFERENCES preset_categories(id) ON DELETE SET NULL,
                 name TEXT NOT NULL,
                 icon TEXT NOT NULL DEFAULT 'utensils',
                 calories REAL NOT NULL,
                 carbs_g REAL NOT NULL,
                 protein_g REAL NOT NULL,
                 fat_g REAL NOT NULL,
                 note TEXT NOT NULL DEFAULT '',
                 image_path TEXT,
                 usage_count INTEGER NOT NULL DEFAULT 0,
                 created_at TEXT NOT NULL,
                 updated_at TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_food_presets_category ON food_presets(category_id);",
        )?;

        let seeded: Option<String> = conn
            .query_row(
                "SELECT value FROM app_kv WHERE key = ?1",
                params![KV_PRESET_CATEGORIES_SEEDED],
                |row| row.get(0),
            )
            .optional()?;

        if seeded.is_none() {
            let defaults = [
                ("main", "อาหาร", "utensils", 1_i64, 1_i64),
                ("soup", "ซุป", "soup", 2, 1),
                ("snack", "ขนม", "cookie", 3, 1),
                ("dessert", "ของหวาน", "cake", 4, 1),
                ("drink", "เครื่องดื่ม", "cup-soda", 5, 1),
            ];
            for (slug, name, icon, sort_order, is_system) in defaults {
                conn.execute(
                    "INSERT OR IGNORE INTO preset_categories (slug, name, icon, sort_order, is_system)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![slug, name, icon, sort_order, is_system],
                )?;
            }
            conn.execute(
                "INSERT INTO app_kv (key, value) VALUES (?1, '1')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![KV_PRESET_CATEGORIES_SEEDED],
            )?;
        }

        Ok(())
    }

    pub fn get_setting_raw(&self, key: &str) -> Result<Option<String>, AppError> {
        let conn = self.lock_conn()?;
        let value = conn
            .query_row(
                "SELECT value FROM app_kv WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()?;
        Ok(value)
    }

    pub fn set_setting_raw(&self, key: &str, val: &str) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        conn.execute(
            "INSERT INTO app_kv (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, val],
        )?;
        Ok(())
    }

    pub fn delete_setting_raw(&self, key: &str) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        conn.execute("DELETE FROM app_kv WHERE key = ?1", params![key])?;
        Ok(())
    }

    pub fn get_goal(&self) -> Result<DailyGoal, AppError> {
        match self.get_setting_raw(KV_GOAL_JSON)? {
            Some(raw) => Ok(serde_json::from_str(&raw).unwrap_or_default()),
            None => Ok(DailyGoal::default()),
        }
    }

    pub fn update_goal(&self, goal: &DailyGoal) -> Result<DailyGoal, AppError> {
        validate_non_negative("แคลอรี่เป้าหมาย", goal.calories)?;
        validate_non_negative("คาร์โบไฮเดรตเป้าหมาย", goal.carbs_g)?;
        validate_non_negative("โปรตีนเป้าหมาย", goal.protein_g)?;
        validate_non_negative("ไขมันเป้าหมาย", goal.fat_g)?;
        if goal.calories <= 0.0 {
            return Err(AppError::Validation(
                "แคลอรี่เป้าหมายต้องมากกว่า 0".to_string(),
            ));
        }

        let normalized = DailyGoal {
            calories: goal.calories.round(),
            carbs_g: goal.carbs_g.round(),
            protein_g: goal.protein_g.round(),
            fat_g: goal.fat_g.round(),
        };
        let json = serde_json::to_string(&normalized)?;
        self.set_setting_raw(KV_GOAL_JSON, &json)?;
        Ok(normalized)
    }

    pub fn save_food_log(
        &self,
        input: &SaveFoodLogInput,
        image_path: Option<String>,
    ) -> Result<FoodLog, AppError> {
        parse_iso_date(&input.date)?;
        let trimmed_name = input.name.trim();
        if trimmed_name.is_empty() {
            return Err(AppError::Validation("กรุณาระบุชื่ออาหาร".to_string()));
        }
        validate_non_negative("แคลอรี่", input.calories)?;
        validate_non_negative("คาร์โบไฮเดรต", input.carbs_g)?;
        validate_non_negative("โปรตีน", input.protein_g)?;
        validate_non_negative("ไขมัน", input.fat_g)?;

        let conn = self.lock_conn()?;
        if let Some(id) = input.id {
            let updated = conn.execute(
                "UPDATE food_logs
                 SET date = ?1, meal_type = ?2, name = ?3, calories = ?4,
                     carbs_g = ?5, protein_g = ?6, fat_g = ?7, note = ?8, image_path = ?9
                 WHERE id = ?10",
                params![
                    input.date,
                    input.meal_type.as_str(),
                    trimmed_name,
                    input.calories,
                    input.carbs_g,
                    input.protein_g,
                    input.fat_g,
                    input.note.trim(),
                    image_path,
                    id,
                ],
            )?;
            if updated == 0 {
                return Err(AppError::NotFound(format!("ไม่พบรายการอาหารรหัส {id}")));
            }
            query_food_log_by_id(&conn, id)?
                .ok_or_else(|| AppError::NotFound(format!("ไม่พบรายการอาหารรหัส {id}")))
        } else {
            let created_at = Utc::now().to_rfc3339();
            conn.execute(
                "INSERT INTO food_logs
                 (date, meal_type, name, calories, carbs_g, protein_g, fat_g, note, image_path, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    input.date,
                    input.meal_type.as_str(),
                    trimmed_name,
                    input.calories,
                    input.carbs_g,
                    input.protein_g,
                    input.fat_g,
                    input.note.trim(),
                    image_path,
                    created_at,
                ],
            )?;
            let id = conn.last_insert_rowid();
            query_food_log_by_id(&conn, id)?
                .ok_or_else(|| AppError::Database("ไม่สามารถอ่านรายการที่เพิ่งบันทึกได้".to_string()))
        }
    }

    pub fn get_food_log(&self, id: i64) -> Result<Option<FoodLog>, AppError> {
        let conn = self.lock_conn()?;
        query_food_log_by_id(&conn, id)
    }

    pub fn delete_food_log(&self, id: i64) -> Result<Option<String>, AppError> {
        let conn = self.lock_conn()?;
        let old_image: Option<String> = conn
            .query_row(
                "SELECT image_path FROM food_logs WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();

        let deleted = conn.execute("DELETE FROM food_logs WHERE id = ?1", params![id])?;
        if deleted == 0 {
            return Err(AppError::NotFound(format!("ไม่พบรายการอาหารรหัส {id}")));
        }
        Ok(old_image)
    }

    pub fn get_day_detail(&self, date: &str) -> Result<DayDetail, AppError> {
        parse_iso_date(date)?;
        let goal = self.get_goal()?;
        let conn = self.lock_conn()?;

        let mut stmt = conn.prepare(
            "SELECT id, date, meal_type, name, calories, carbs_g, protein_g, fat_g, note, image_path, created_at
             FROM food_logs
             WHERE date = ?1
             ORDER BY created_at ASC, id ASC",
        )?;

        let rows = stmt.query_map(params![date], row_to_food_log)?;
        let mut logs = Vec::new();
        let mut total_calories = 0.0;
        let mut total_carbs_g = 0.0;
        let mut total_protein_g = 0.0;
        let mut total_fat_g = 0.0;

        for row in rows {
            let log = row?;
            total_calories += log.calories;
            total_carbs_g += log.carbs_g;
            total_protein_g += log.protein_g;
            total_fat_g += log.fat_g;
            logs.push(log);
        }

        let log_count = logs.len() as i64;
        let status = evaluate_goal_status(log_count, total_calories, goal.calories);

        Ok(DayDetail {
            summary: DaySummary {
                date: date.to_string(),
                total_calories,
                total_carbs_g,
                total_protein_g,
                total_fat_g,
                log_count,
                goal,
                status,
            },
            logs,
        })
    }

    pub fn get_range_summaries(
        &self,
        start_date: &str,
        end_date: &str,
    ) -> Result<Vec<DaySummary>, AppError> {
        let start = parse_iso_date(start_date)?;
        let end = parse_iso_date(end_date)?;
        if start > end {
            return Err(AppError::Validation(
                "วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด".to_string(),
            ));
        }

        let goal = self.get_goal()?;
        let conn = self.lock_conn()?;

        let mut stmt = conn.prepare(
            "SELECT date,
                    COALESCE(SUM(calories), 0.0),
                    COALESCE(SUM(carbs_g), 0.0),
                    COALESCE(SUM(protein_g), 0.0),
                    COALESCE(SUM(fat_g), 0.0),
                    COUNT(*)
             FROM food_logs
             WHERE date BETWEEN ?1 AND ?2
             GROUP BY date",
        )?;

        let mut totals_by_date: HashMap<String, (f64, f64, f64, f64, i64)> = HashMap::new();
        let rows = stmt.query_map(params![start_date, end_date], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, f64>(1)?,
                row.get::<_, f64>(2)?,
                row.get::<_, f64>(3)?,
                row.get::<_, f64>(4)?,
                row.get::<_, i64>(5)?,
            ))
        })?;

        for row in rows {
            let (d, cal, c, p, f, cnt) = row?;
            totals_by_date.insert(d, (cal, c, p, f, cnt));
        }

        let mut summaries = Vec::new();
        let mut cursor = start;
        while cursor <= end {
            let date_str = cursor.format("%Y-%m-%d").to_string();
            let (cal, c, p, f, cnt) = totals_by_date
                .get(&date_str)
                .copied()
                .unwrap_or((0.0, 0.0, 0.0, 0.0, 0));
            let status = evaluate_goal_status(cnt, cal, goal.calories);
            summaries.push(DaySummary {
                date: date_str,
                total_calories: cal,
                total_carbs_g: c,
                total_protein_g: p,
                total_fat_g: f,
                log_count: cnt,
                goal: goal.clone(),
                status,
            });
            cursor += Duration::days(1);
        }

        Ok(summaries)
    }

    pub fn get_month_summaries(&self, year: i32, month: u32) -> Result<Vec<DaySummary>, AppError> {
        if !(1..=12).contains(&month) {
            return Err(AppError::Validation(format!(
                "เดือนไม่ถูกต้อง: {month} (ต้องเป็น 1-12)"
            )));
        }
        let start = NaiveDate::from_ymd_opt(year, month, 1)
            .ok_or_else(|| AppError::Validation(format!("ปีหรือเดือนไม่ถูกต้อง: {year}-{month}")))?;
        let next_month = if month == 12 {
            NaiveDate::from_ymd_opt(year + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(year, month + 1, 1)
        }
        .ok_or_else(|| AppError::Validation(format!("คำนวณสิ้นเดือนไม่สำเร็จ: {year}-{month}")))?;
        let end = next_month - Duration::days(1);

        self.get_range_summaries(
            &start.format("%Y-%m-%d").to_string(),
            &end.format("%Y-%m-%d").to_string(),
        )
    }

    pub fn list_preset_categories(&self) -> Result<Vec<PresetCategory>, AppError> {
        let conn = self.lock_conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, slug, name, icon, sort_order, is_system
             FROM preset_categories
             ORDER BY sort_order ASC, id ASC",
        )?;
        let rows = stmt.query_map([], row_to_preset_category)?;
        let mut categories = Vec::new();
        for row in rows {
            categories.push(row?);
        }
        Ok(categories)
    }

    pub fn save_preset_category(
        &self,
        input: &SavePresetCategoryInput,
    ) -> Result<PresetCategory, AppError> {
        let trimmed_name = input.name.trim();
        if trimmed_name.is_empty() {
            return Err(AppError::Validation("กรุณาระบุชื่อหมวดหมู่".to_string()));
        }
        let icon = normalize_icon(&input.icon);

        let conn = self.lock_conn()?;
        if let Some(id) = input.id {
            let updated = conn.execute(
                "UPDATE preset_categories SET name = ?1, icon = ?2 WHERE id = ?3",
                params![trimmed_name, icon, id],
            )?;
            if updated == 0 {
                return Err(AppError::NotFound(format!("ไม่พบหมวดหมู่รหัส {id}")));
            }
            query_preset_category_by_id(&conn, id)?
                .ok_or_else(|| AppError::NotFound(format!("ไม่พบหมวดหมู่รหัส {id}")))
        } else {
            let next_sort_order: i64 = conn.query_row(
                "SELECT COALESCE(MAX(sort_order), 0) + 1 FROM preset_categories",
                [],
                |row| row.get(0),
            )?;
            conn.execute(
                "INSERT INTO preset_categories (slug, name, icon, sort_order, is_system)
                 VALUES (NULL, ?1, ?2, ?3, 0)",
                params![trimmed_name, icon, next_sort_order],
            )?;
            let id = conn.last_insert_rowid();
            query_preset_category_by_id(&conn, id)?.ok_or_else(|| {
                AppError::Database("ไม่สามารถอ่านหมวดหมู่ที่เพิ่งบันทึกได้".to_string())
            })
        }
    }

    pub fn delete_preset_category(&self, id: i64) -> Result<(), AppError> {
        let conn = self.lock_conn()?;
        let deleted = conn.execute("DELETE FROM preset_categories WHERE id = ?1", params![id])?;
        if deleted == 0 {
            return Err(AppError::NotFound(format!("ไม่พบหมวดหมู่รหัส {id}")));
        }
        Ok(())
    }

    pub fn list_food_presets(
        &self,
        category_id: Option<i64>,
        query: Option<&str>,
    ) -> Result<Vec<FoodPreset>, AppError> {
        let conn = self.lock_conn()?;
        let mut conditions: Vec<&str> = Vec::new();
        let mut values: Vec<SqlValue> = Vec::new();

        match category_id {
            Some(0) => conditions.push("category_id IS NULL"),
            Some(cid) => {
                conditions.push("category_id = ?");
                values.push(SqlValue::Integer(cid));
            }
            None => {}
        }

        if let Some(q) = query.map(str::trim).filter(|s| !s.is_empty()) {
            let pattern = format!("%{}%", escape_like(&q.to_lowercase()));
            conditions.push("(LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(note) LIKE ? ESCAPE '\\')");
            values.push(SqlValue::Text(pattern.clone()));
            values.push(SqlValue::Text(pattern));
        }

        let where_clause = if conditions.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", conditions.join(" AND "))
        };

        let sql = format!(
            "SELECT id, category_id, name, icon, calories, carbs_g, protein_g, fat_g,
                    note, image_path, usage_count, created_at, updated_at
             FROM food_presets
             {where_clause}
             ORDER BY usage_count DESC, updated_at DESC, id DESC"
        );

        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(values), row_to_food_preset)?;
        let mut presets = Vec::new();
        for row in rows {
            presets.push(row?);
        }
        Ok(presets)
    }

    pub fn get_food_preset(&self, id: i64) -> Result<Option<FoodPreset>, AppError> {
        let conn = self.lock_conn()?;
        query_food_preset_by_id(&conn, id)
    }

    pub fn save_food_preset(&self, input: &SaveFoodPresetInput) -> Result<FoodPreset, AppError> {
        let trimmed_name = input.name.trim();
        if trimmed_name.is_empty() {
            return Err(AppError::Validation("กรุณาระบุชื่ออาหาร".to_string()));
        }
        validate_non_negative("แคลอรี่", input.calories)?;
        validate_non_negative("คาร์โบไฮเดรต", input.carbs_g)?;
        validate_non_negative("โปรตีน", input.protein_g)?;
        validate_non_negative("ไขมัน", input.fat_g)?;
        let icon = normalize_icon(&input.icon);
        let now = Utc::now().to_rfc3339();

        let conn = self.lock_conn()?;
        if let Some(id) = input.id {
            let updated = conn.execute(
                "UPDATE food_presets
                 SET category_id = ?1, name = ?2, icon = ?3, calories = ?4,
                     carbs_g = ?5, protein_g = ?6, fat_g = ?7, note = ?8, updated_at = ?9
                 WHERE id = ?10",
                params![
                    input.category_id,
                    trimmed_name,
                    icon,
                    input.calories,
                    input.carbs_g,
                    input.protein_g,
                    input.fat_g,
                    input.note.trim(),
                    now,
                    id,
                ],
            )?;
            if updated == 0 {
                return Err(AppError::NotFound(format!("ไม่พบเมนูที่บันทึกไว้รหัส {id}")));
            }
            query_food_preset_by_id(&conn, id)?
                .ok_or_else(|| AppError::NotFound(format!("ไม่พบเมนูที่บันทึกไว้รหัส {id}")))
        } else {
            conn.execute(
                "INSERT INTO food_presets
                 (category_id, name, icon, calories, carbs_g, protein_g, fat_g,
                  note, image_path, usage_count, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, 0, ?9, ?9)",
                params![
                    input.category_id,
                    trimmed_name,
                    icon,
                    input.calories,
                    input.carbs_g,
                    input.protein_g,
                    input.fat_g,
                    input.note.trim(),
                    now,
                ],
            )?;
            let id = conn.last_insert_rowid();
            query_food_preset_by_id(&conn, id)?.ok_or_else(|| {
                AppError::Database("ไม่สามารถอ่านเมนูที่เพิ่งบันทึกได้".to_string())
            })
        }
    }

    pub fn delete_food_preset(&self, id: i64) -> Result<Option<String>, AppError> {
        let conn = self.lock_conn()?;
        let old_image: Option<String> = conn
            .query_row(
                "SELECT image_path FROM food_presets WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()?
            .flatten();

        let deleted = conn.execute("DELETE FROM food_presets WHERE id = ?1", params![id])?;
        if deleted == 0 {
            return Err(AppError::NotFound(format!("ไม่พบเมนูที่บันทึกไว้รหัส {id}")));
        }
        Ok(old_image)
    }

    pub fn upsert_preset_from_food_log(
        &self,
        log: &FoodLog,
        category_id_override: Option<i64>,
        icon_override: Option<&str>,
    ) -> Result<FoodPreset, AppError> {
        let trimmed_name = log.name.trim();
        let trimmed_icon = icon_override.map(str::trim).filter(|s| !s.is_empty());
        let now = Utc::now().to_rfc3339();

        let conn = self.lock_conn()?;
        let existing = conn
            .query_row(
                "SELECT id, category_id, name, icon, calories, carbs_g, protein_g, fat_g,
                        note, image_path, usage_count, created_at, updated_at
                 FROM food_presets
                 WHERE LOWER(TRIM(name)) = LOWER(TRIM(?1))
                 ORDER BY id ASC
                 LIMIT 1",
                params![trimmed_name],
                row_to_food_preset,
            )
            .optional()?;

        if let Some(found) = existing {
            let next_category_id = category_id_override.or(found.category_id);
            let next_icon = trimmed_icon.unwrap_or(&found.icon);
            let next_image_path = log.image_path.clone().or(found.image_path);

            conn.execute(
                "UPDATE food_presets
                 SET category_id = ?1, icon = ?2, calories = ?3, carbs_g = ?4,
                     protein_g = ?5, fat_g = ?6, note = ?7, image_path = ?8,
                     usage_count = usage_count + 1, updated_at = ?9
                 WHERE id = ?10",
                params![
                    next_category_id,
                    next_icon,
                    log.calories,
                    log.carbs_g,
                    log.protein_g,
                    log.fat_g,
                    log.note.trim(),
                    next_image_path,
                    now,
                    found.id,
                ],
            )?;

            query_food_preset_by_id(&conn, found.id)?.ok_or_else(|| {
                AppError::Database("ไม่สามารถอ่านเมนูที่อัปเดตได้".to_string())
            })
        } else {
            let category_id = match category_id_override {
                Some(cid) => Some(cid),
                None => default_category_id(&conn)?,
            };
            let icon = trimmed_icon.unwrap_or(DEFAULT_PRESET_ICON);

            conn.execute(
                "INSERT INTO food_presets
                 (category_id, name, icon, calories, carbs_g, protein_g, fat_g,
                  note, image_path, usage_count, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10)",
                params![
                    category_id,
                    trimmed_name,
                    icon,
                    log.calories,
                    log.carbs_g,
                    log.protein_g,
                    log.fat_g,
                    log.note.trim(),
                    log.image_path,
                    now,
                ],
            )?;

            let id = conn.last_insert_rowid();
            query_food_preset_by_id(&conn, id)?.ok_or_else(|| {
                AppError::Database("ไม่สามารถอ่านเมนูที่เพิ่งบันทึกได้".to_string())
            })
        }
    }

    pub fn increment_preset_usage(&self, id: i64) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        let conn = self.lock_conn()?;
        let updated = conn.execute(
            "UPDATE food_presets
             SET usage_count = usage_count + 1, updated_at = ?1
             WHERE id = ?2",
            params![now, id],
        )?;
        if updated == 0 {
            return Err(AppError::NotFound(format!("ไม่พบเมนูที่บันทึกไว้รหัส {id}")));
        }
        Ok(())
    }

    pub fn is_image_referenced(&self, image_path: &str) -> Result<bool, AppError> {
        let conn = self.lock_conn()?;
        let referenced: i64 = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM food_logs WHERE image_path = ?1)
                 OR EXISTS(SELECT 1 FROM food_presets WHERE image_path = ?1)",
            params![image_path],
            |row| row.get(0),
        )?;
        Ok(referenced != 0)
    }
}

fn parse_iso_date(date: &str) -> Result<NaiveDate, AppError> {
    NaiveDate::parse_from_str(date, "%Y-%m-%d")
        .map_err(|_| AppError::Validation(format!("รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD): {date}")))
}

fn validate_non_negative(label: &str, value: f64) -> Result<(), AppError> {
    if !value.is_finite() || value < 0.0 {
        return Err(AppError::Validation(format!("{label}ต้องไม่ติดลบ")));
    }
    Ok(())
}

fn normalize_icon(raw: &str) -> &str {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        DEFAULT_PRESET_ICON
    } else {
        trimmed
    }
}

fn escape_like(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '\\' | '%' | '_' => {
                out.push('\\');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    out
}

fn default_category_id(conn: &Connection) -> Result<Option<i64>, AppError> {
    let main_id: Option<i64> = conn
        .query_row(
            "SELECT id FROM preset_categories WHERE slug = 'main' LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()?;
    if main_id.is_some() {
        return Ok(main_id);
    }

    let first_id: Option<i64> = conn
        .query_row(
            "SELECT id FROM preset_categories ORDER BY sort_order ASC, id ASC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()?;
    Ok(first_id)
}

fn query_preset_category_by_id(
    conn: &Connection,
    id: i64,
) -> Result<Option<PresetCategory>, AppError> {
    let item = conn
        .query_row(
            "SELECT id, slug, name, icon, sort_order, is_system
             FROM preset_categories WHERE id = ?1",
            params![id],
            row_to_preset_category,
        )
        .optional()?;
    Ok(item)
}

fn row_to_preset_category(row: &rusqlite::Row<'_>) -> rusqlite::Result<PresetCategory> {
    let is_system_int: i64 = row.get(5)?;
    Ok(PresetCategory {
        id: row.get(0)?,
        slug: row.get(1)?,
        name: row.get(2)?,
        icon: row.get(3)?,
        sort_order: row.get(4)?,
        is_system: is_system_int != 0,
    })
}

fn query_food_preset_by_id(conn: &Connection, id: i64) -> Result<Option<FoodPreset>, AppError> {
    let item = conn
        .query_row(
            "SELECT id, category_id, name, icon, calories, carbs_g, protein_g, fat_g,
                    note, image_path, usage_count, created_at, updated_at
             FROM food_presets WHERE id = ?1",
            params![id],
            row_to_food_preset,
        )
        .optional()?;
    Ok(item)
}

fn row_to_food_preset(row: &rusqlite::Row<'_>) -> rusqlite::Result<FoodPreset> {
    Ok(FoodPreset {
        id: row.get(0)?,
        category_id: row.get(1)?,
        name: row.get(2)?,
        icon: row.get(3)?,
        calories: row.get(4)?,
        carbs_g: row.get(5)?,
        protein_g: row.get(6)?,
        fat_g: row.get(7)?,
        note: row.get(8)?,
        image_path: row.get(9)?,
        usage_count: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

fn query_food_log_by_id(conn: &Connection, id: i64) -> Result<Option<FoodLog>, AppError> {
    let item = conn
        .query_row(
            "SELECT id, date, meal_type, name, calories, carbs_g, protein_g, fat_g, note, image_path, created_at
             FROM food_logs WHERE id = ?1",
            params![id],
            row_to_food_log,
        )
        .optional()?;
    Ok(item)
}

fn row_to_food_log(row: &rusqlite::Row<'_>) -> rusqlite::Result<FoodLog> {
    let meal_raw: String = row.get(2)?;
    let meal_type = MealType::from_str(&meal_raw).unwrap_or(MealType::Snack);
    Ok(FoodLog {
        id: row.get(0)?,
        date: row.get(1)?,
        meal_type,
        name: row.get(3)?,
        calories: row.get(4)?,
        carbs_g: row.get(5)?,
        protein_g: row.get(6)?,
        fat_g: row.get(7)?,
        note: row.get(8)?,
        image_path: row.get(9)?,
        created_at: row.get(10)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::GoalStatus;

    fn sample_input(date: &str, name: &str, calories: f64) -> SaveFoodLogInput {
        SaveFoodLogInput {
            id: None,
            date: date.to_string(),
            meal_type: MealType::Lunch,
            name: name.to_string(),
            calories,
            carbs_g: 60.0,
            protein_g: 25.0,
            fat_g: 15.0,
            note: "ไม่ใส่ผงชูรส".to_string(),
            image_base64: None,
            keep_existing_image: None,
            preset_category_id: None,
            preset_icon: None,
        }
    }

    #[test]
    fn crud_food_log_and_day_detail() {
        let db = Database::open_in_memory().expect("in-memory db");

        let created = db
            .save_food_log(
                &sample_input("2025-05-10", "ข้าวกะเพราไก่ไข่ดาว", 650.0),
                Some("img1.jpg".to_string()),
            )
            .expect("insert");
        assert_eq!(created.name, "ข้าวกะเพราไก่ไข่ดาว");
        assert_eq!(created.image_path.as_deref(), Some("img1.jpg"));

        let mut update_input = sample_input("2025-05-10", "ข้าวกะเพราไก่", 550.0);
        update_input.id = Some(created.id);
        let updated = db
            .save_food_log(&update_input, Some("img2.jpg".to_string()))
            .expect("update");
        assert_eq!(updated.id, created.id);
        assert_eq!(updated.calories, 550.0);
        assert_eq!(updated.image_path.as_deref(), Some("img2.jpg"));

        let detail = db.get_day_detail("2025-05-10").expect("day detail");
        assert_eq!(detail.logs.len(), 1);
        assert_eq!(detail.summary.total_calories, 550.0);
        assert_eq!(detail.summary.status, GoalStatus::Under);

        let old_img = db.delete_food_log(created.id).expect("delete");
        assert_eq!(old_img.as_deref(), Some("img2.jpg"));

        let after_delete = db.get_day_detail("2025-05-10").expect("empty day");
        assert_eq!(after_delete.logs.len(), 0);
        assert_eq!(after_delete.summary.status, GoalStatus::Empty);
    }

    #[test]
    fn month_summaries_covers_every_day_including_leap_year() {
        let db = Database::open_in_memory().expect("in-memory db");
        db.save_food_log(&sample_input("2024-02-14", "ส้มตำไก่ย่าง", 1950.0), None)
            .expect("insert");
        db.save_food_log(&sample_input("2024-02-29", "หมูกระทะ", 2500.0), None)
            .expect("insert");

        let feb_2024 = db.get_month_summaries(2024, 2).expect("feb 2024");
        assert_eq!(feb_2024.len(), 29);
        assert_eq!(feb_2024[0].date, "2024-02-01");
        assert_eq!(feb_2024[0].status, GoalStatus::Empty);
        assert_eq!(feb_2024[13].date, "2024-02-14");
        assert_eq!(feb_2024[13].status, GoalStatus::OnTarget);
        assert_eq!(feb_2024[28].date, "2024-02-29");
        assert_eq!(feb_2024[28].status, GoalStatus::Over);

        let feb_2025 = db.get_month_summaries(2025, 2).expect("feb 2025");
        assert_eq!(feb_2025.len(), 28);
    }

    #[test]
    fn goal_and_settings_kv_roundtrip() {
        let db = Database::open_in_memory().expect("in-memory db");
        assert_eq!(db.get_goal().expect("default goal"), DailyGoal::default());

        let new_goal = DailyGoal {
            calories: 1800.0,
            carbs_g: 180.0,
            protein_g: 140.0,
            fat_g: 58.0,
        };
        db.update_goal(&new_goal).expect("update goal");
        assert_eq!(db.get_goal().expect("saved goal"), new_goal);

        db.set_setting_raw(KV_THEME, "dark").expect("set theme");
        assert_eq!(
            db.get_setting_raw(KV_THEME).expect("get theme").as_deref(),
            Some("dark")
        );
        db.delete_setting_raw(KV_THEME).expect("delete theme");
        assert!(db.get_setting_raw(KV_THEME).expect("cleared").is_none());
    }

    #[test]
    fn preset_categories_seed_once_and_persist_user_deletions() {
        let dir = tempfile::tempdir().expect("tempdir");
        let db_path = dir.path().join("presets.db");

        let db = Database::open(&db_path).expect("open db");
        let categories = db.list_preset_categories().expect("list seeded");
        assert_eq!(categories.len(), 5);
        assert_eq!(
            categories
                .iter()
                .map(|c| (c.slug.as_deref(), c.name.as_str(), c.icon.as_str(), c.sort_order, c.is_system))
                .collect::<Vec<_>>(),
            vec![
                (Some("main"), "อาหาร", "utensils", 1, true),
                (Some("soup"), "ซุป", "soup", 2, true),
                (Some("snack"), "ขนม", "cookie", 3, true),
                (Some("dessert"), "ของหวาน", "cake", 4, true),
                (Some("drink"), "เครื่องดื่ม", "cup-soda", 5, true),
            ]
        );

        let soup_id = categories[1].id;
        db.delete_preset_category(soup_id).expect("delete soup");
        drop(db);

        let reopened = Database::open(&db_path).expect("reopen db");
        let after_reopen = reopened.list_preset_categories().expect("list after reopen");
        assert_eq!(after_reopen.len(), 4);
        assert!(after_reopen.iter().all(|c| c.slug.as_deref() != Some("soup")));
    }

    #[test]
    fn preset_category_crud_and_on_delete_set_null() {
        let db = Database::open_in_memory().expect("in-memory db");

        let created = db
            .save_preset_category(&SavePresetCategoryInput {
                id: None,
                name: "  เครื่องดื่มโปรตีน  ".to_string(),
                icon: "   ".to_string(),
            })
            .expect("create category");
        assert_eq!(created.name, "เครื่องดื่มโปรตีน");
        assert_eq!(created.icon, "utensils");
        assert_eq!(created.sort_order, 6);
        assert!(!created.is_system);

        let updated = db
            .save_preset_category(&SavePresetCategoryInput {
                id: Some(created.id),
                name: "โปรตีน".to_string(),
                icon: "dumbbell".to_string(),
            })
            .expect("update category");
        assert_eq!(updated.id, created.id);
        assert_eq!(updated.name, "โปรตีน");
        assert_eq!(updated.icon, "dumbbell");

        let preset = db
            .save_food_preset(&SaveFoodPresetInput {
                id: None,
                category_id: Some(created.id),
                name: "เวย์โปรตีน".to_string(),
                icon: "cup-soda".to_string(),
                calories: 120.0,
                carbs_g: 3.0,
                protein_g: 24.0,
                fat_g: 1.5,
                note: "1 สกู๊ป".to_string(),
            })
            .expect("create preset");
        assert_eq!(preset.category_id, Some(created.id));

        db.delete_preset_category(created.id).expect("delete category");

        let reloaded = db
            .get_food_preset(preset.id)
            .expect("get preset")
            .expect("preset still exists");
        assert_eq!(reloaded.category_id, None);

        let uncategorized = db.list_food_presets(Some(0), None).expect("uncategorized");
        assert_eq!(uncategorized.len(), 1);
        assert_eq!(uncategorized[0].id, preset.id);
    }

    #[test]
    fn preset_crud_search_filter_and_ordering() {
        let db = Database::open_in_memory().expect("in-memory db");
        let categories = db.list_preset_categories().expect("categories");
        let main_id = categories[0].id;
        let drink_id = categories[4].id;

        let p1 = db
            .save_food_preset(&SaveFoodPresetInput {
                id: None,
                category_id: Some(main_id),
                name: "ข้าวมันไก่".to_string(),
                icon: "".to_string(),
                calories: 590.0,
                carbs_g: 70.0,
                protein_g: 24.0,
                fat_g: 22.0,
                note: "ไม่เอาหนัง".to_string(),
            })
            .expect("insert p1");
        assert_eq!(p1.icon, "utensils");

        let p2 = db
            .save_food_preset(&SaveFoodPresetInput {
                id: None,
                category_id: Some(drink_id),
                name: "Americano".to_string(),
                icon: "coffee".to_string(),
                calories: 15.0,
                carbs_g: 2.0,
                protein_g: 0.0,
                fat_g: 0.0,
                note: "ไม่หวาน 100%".to_string(),
            })
            .expect("insert p2");

        let p3 = db
            .save_food_preset(&SaveFoodPresetInput {
                id: None,
                category_id: None,
                name: "ผลไม้รวม".to_string(),
                icon: "apple".to_string(),
                calories: 110.0,
                carbs_g: 26.0,
                protein_g: 1.5,
                fat_g: 0.5,
                note: "จานเล็ก".to_string(),
            })
            .expect("insert p3");

        db.increment_preset_usage(p2.id).expect("inc p2 #1");
        db.increment_preset_usage(p2.id).expect("inc p2 #2");
        db.increment_preset_usage(p1.id).expect("inc p1 #1");

        let all = db.list_food_presets(None, None).expect("list all");
        assert_eq!(all.iter().map(|p| p.id).collect::<Vec<_>>(), vec![p2.id, p1.id, p3.id]);

        let only_drinks = db.list_food_presets(Some(drink_id), None).expect("drinks");
        assert_eq!(only_drinks.len(), 1);
        assert_eq!(only_drinks[0].id, p2.id);

        let only_uncat = db.list_food_presets(Some(0), None).expect("uncat");
        assert_eq!(only_uncat.len(), 1);
        assert_eq!(only_uncat[0].id, p3.id);

        let by_name = db.list_food_presets(None, Some("ameri")).expect("search name");
        assert_eq!(by_name.len(), 1);
        assert_eq!(by_name[0].id, p2.id);

        let by_note = db.list_food_presets(None, Some("100%")).expect("search note");
        assert_eq!(by_note.len(), 1);
        assert_eq!(by_note[0].id, p2.id);

        let edited = db
            .save_food_preset(&SaveFoodPresetInput {
                id: Some(p1.id),
                category_id: Some(main_id),
                name: "ข้าวมันไก่ต้ม".to_string(),
                icon: "utensils".to_string(),
                calories: 560.0,
                carbs_g: 68.0,
                protein_g: 25.0,
                fat_g: 20.0,
                note: "อกไก่".to_string(),
            })
            .expect("edit p1");
        assert_eq!(edited.name, "ข้าวมันไก่ต้ม");
        assert_eq!(edited.usage_count, 1);

        db.delete_food_preset(p3.id).expect("delete p3");
        assert!(db.get_food_preset(p3.id).expect("after delete").is_none());
    }

    #[test]
    fn upsert_preset_from_food_log_deduplicates_and_tracks_image_references() {
        let db = Database::open_in_memory().expect("in-memory db");
        let categories = db.list_preset_categories().expect("categories");
        let main_id = categories[0].id;
        let drink_id = categories[4].id;

        let log1 = db
            .save_food_log(
                &sample_input("2025-05-10", "Pad Thai", 540.0),
                Some("shared.jpg".to_string()),
            )
            .expect("log1");
        let created = db
            .upsert_preset_from_food_log(&log1, None, None)
            .expect("upsert create");
        assert_eq!(created.category_id, Some(main_id));
        assert_eq!(created.icon, "utensils");
        assert_eq!(created.usage_count, 1);
        assert_eq!(created.image_path.as_deref(), Some("shared.jpg"));

        let log2 = db
            .save_food_log(&sample_input("2025-05-11", "  pad thai  ", 610.0), None)
            .expect("log2");
        let updated = db
            .upsert_preset_from_food_log(&log2, Some(drink_id), Some("flame"))
            .expect("upsert update");
        assert_eq!(updated.id, created.id);
        assert_eq!(updated.usage_count, 2);
        assert_eq!(updated.calories, 610.0);
        assert_eq!(updated.category_id, Some(drink_id));
        assert_eq!(updated.icon, "flame");
        assert_eq!(updated.image_path.as_deref(), Some("shared.jpg"));

        assert!(db.is_image_referenced("shared.jpg").expect("ref before"));
        db.delete_food_log(log1.id).expect("delete log1");
        assert!(db.is_image_referenced("shared.jpg").expect("ref via preset"));

        let deleted_img = db.delete_food_preset(created.id).expect("delete preset");
        assert_eq!(deleted_img.as_deref(), Some("shared.jpg"));
        assert!(!db.is_image_referenced("shared.jpg").expect("ref after both deleted"));
    }

    #[test]
    fn upsert_preset_handles_all_categories_deleted() {
        let db = Database::open_in_memory().expect("in-memory db");
        for cat in db.list_preset_categories().expect("list") {
            db.delete_preset_category(cat.id).expect("delete");
        }
        let log = db
            .save_food_log(&sample_input("2025-05-12", "สลัดอกไก่", 320.0), None)
            .expect("log");
        let preset = db
            .upsert_preset_from_food_log(&log, None, Some("salad"))
            .expect("upsert");
        assert_eq!(preset.category_id, None);
        assert_eq!(preset.icon, "salad");
        assert_eq!(preset.usage_count, 1);
    }
}
