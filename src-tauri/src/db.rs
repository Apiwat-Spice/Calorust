use crate::models::{
    AppError, DailyGoal, DayDetail, DaySummary, FoodLog, MealType, SaveFoodLogInput,
};
use crate::nutrition::evaluate_goal_status;
use chrono::{Duration, NaiveDate, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::str::FromStr;
use std::sync::{Mutex, MutexGuard};

pub const KV_GOAL_JSON: &str = "goal_json";
pub const KV_GEMINI_API_KEY: &str = "gemini_api_key";
pub const KV_GEMINI_MODEL: &str = "gemini_model";
pub const KV_THEME: &str = "theme";

pub const DEFAULT_GEMINI_MODEL: &str = "gemini-3.5-flash-lite";
pub const DEFAULT_THEME: &str = "system";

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
             );",
        )?;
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
}
