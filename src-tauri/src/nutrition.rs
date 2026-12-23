use crate::models::{
    default_primary_metrics, ActivityLevel, AppError, DailyGoal, FitnessGoal, Gender, GoalStatus,
    PrimaryGoalMetric, TdeeInput, TdeeResult, DEFAULT_TARGET_MAX_PCT, DEFAULT_TARGET_MIN_PCT,
};

pub fn evaluate_goal_status_with_range(
    log_count: i64,
    total_calories: f64,
    goal_calories: f64,
    min_pct: u32,
    max_pct: u32,
) -> GoalStatus {
    if log_count <= 0 {
        return GoalStatus::Empty;
    }
    if !goal_calories.is_finite() || goal_calories <= 0.0 {
        return if total_calories <= 0.0 {
            GoalStatus::Under
        } else {
            GoalStatus::Over
        };
    }

    const RATIO_EPSILON: f64 = 1e-9;
    let has_min = min_pct > 0;
    let has_max = max_pct > 0;
    let min_ratio = f64::from(min_pct) / 100.0;
    let max_ratio = f64::from(max_pct) / 100.0;
    let ratio = total_calories / goal_calories;
    if has_min && ratio + RATIO_EPSILON < min_ratio {
        GoalStatus::Under
    } else if has_max && ratio > max_ratio + RATIO_EPSILON {
        GoalStatus::Over
    } else {
        GoalStatus::OnTarget
    }
}

#[allow(dead_code)]
pub fn evaluate_goal_status(log_count: i64, total_calories: f64, goal_calories: f64) -> GoalStatus {
    evaluate_goal_status_with_range(
        log_count,
        total_calories,
        goal_calories,
        DEFAULT_TARGET_MIN_PCT,
        DEFAULT_TARGET_MAX_PCT,
    )
}

pub fn evaluate_day_goal_status(
    log_count: i64,
    total_calories: f64,
    total_carbs_g: f64,
    total_protein_g: f64,
    total_fat_g: f64,
    goal: &DailyGoal,
) -> GoalStatus {
    if log_count <= 0 {
        return GoalStatus::Empty;
    }

    let fallback = [PrimaryGoalMetric::Calories];
    let metrics: &[PrimaryGoalMetric] = if goal.primary_metrics.is_empty() {
        &fallback
    } else {
        &goal.primary_metrics
    };

    let mut all_on_target = true;
    for metric in metrics {
        let (consumed, target) = match metric {
            PrimaryGoalMetric::Calories => (total_calories, goal.calories),
            PrimaryGoalMetric::Carbs => (total_carbs_g, goal.carbs_g),
            PrimaryGoalMetric::Protein => (total_protein_g, goal.protein_g),
            PrimaryGoalMetric::Fat => (total_fat_g, goal.fat_g),
        };
        match evaluate_goal_status_with_range(
            log_count,
            consumed,
            target,
            goal.target_min_pct,
            goal.target_max_pct,
        ) {
            GoalStatus::Over => return GoalStatus::Over,
            GoalStatus::OnTarget => {}
            GoalStatus::Under | GoalStatus::Empty => {
                all_on_target = false;
            }
        }
    }

    if all_on_target {
        GoalStatus::OnTarget
    } else {
        GoalStatus::Under
    }
}

pub fn calculate_tdee(input: &TdeeInput) -> Result<TdeeResult, AppError> {
    if !(10..=120).contains(&input.age) {
        return Err(AppError::Validation(
            "อายุต้องอยู่ระหว่าง 10 ถึง 120 ปี".to_string(),
        ));
    }
    if !input.weight_kg.is_finite() || !(20.0..=400.0).contains(&input.weight_kg) {
        return Err(AppError::Validation(
            "น้ำหนักต้องอยู่ระหว่าง 20 ถึง 400 กิโลกรัม".to_string(),
        ));
    }
    if !input.height_cm.is_finite() || !(80.0..=250.0).contains(&input.height_cm) {
        return Err(AppError::Validation(
            "ส่วนสูงต้องอยู่ระหว่าง 80 ถึง 250 เซนติเมตร".to_string(),
        ));
    }

    let gender_offset = match input.gender {
        Gender::Male => 5.0,
        Gender::Female => -161.0,
    };

    let bmr = 10.0 * input.weight_kg + 6.25 * input.height_cm - 5.0 * (input.age as f64)
        + gender_offset;

    let activity_multiplier = match input.activity {
        ActivityLevel::Sedentary => 1.2,
        ActivityLevel::Light => 1.375,
        ActivityLevel::Moderate => 1.55,
        ActivityLevel::Active => 1.725,
        ActivityLevel::VeryActive => 1.9,
    };

    let tdee = bmr * activity_multiplier;

    let target_calories = match input.fitness_goal {
        FitnessGoal::Lose => (tdee - 450.0).max(1200.0),
        FitnessGoal::Maintain => tdee,
        FitnessGoal::Gain => tdee + 300.0,
    }
    .round();

    let (carb_pct, protein_pct, fat_pct) = match input.fitness_goal {
        FitnessGoal::Lose => (0.35, 0.35, 0.30),
        FitnessGoal::Maintain => (0.45, 0.25, 0.30),
        FitnessGoal::Gain => (0.50, 0.25, 0.25),
    };

    let carbs_g = ((target_calories * carb_pct) / 4.0).round();
    let protein_g = ((target_calories * protein_pct) / 4.0).round();
    let fat_g = ((target_calories * fat_pct) / 9.0).round();

    Ok(TdeeResult {
        bmr: bmr.round(),
        tdee: tdee.round(),
        recommended_goal: DailyGoal {
            calories: target_calories,
            carbs_g,
            protein_g,
            fat_g,
            target_min_pct: DEFAULT_TARGET_MIN_PCT,
            target_max_pct: DEFAULT_TARGET_MAX_PCT,
            primary_metrics: default_primary_metrics(),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn goal_status_boundaries() {
        assert_eq!(evaluate_goal_status(0, 0.0, 2000.0), GoalStatus::Empty);
        assert_eq!(evaluate_goal_status(0, 500.0, 2000.0), GoalStatus::Empty);
        assert_eq!(evaluate_goal_status(2, 1799.0, 2000.0), GoalStatus::Under);
        assert_eq!(
            evaluate_goal_status(3, 1800.0, 2000.0),
            GoalStatus::OnTarget
        );
        assert_eq!(
            evaluate_goal_status(3, 2000.0, 2000.0),
            GoalStatus::OnTarget
        );
        assert_eq!(
            evaluate_goal_status(4, 2200.0, 2000.0),
            GoalStatus::OnTarget
        );
        assert_eq!(evaluate_goal_status(4, 2201.0, 2000.0), GoalStatus::Over);
        assert_eq!(
            evaluate_goal_status(3, 3112.0 * 0.90, 3112.0),
            GoalStatus::OnTarget
        );
        assert_eq!(
            evaluate_goal_status(3, 3112.0 * 1.10, 3112.0),
            GoalStatus::OnTarget
        );
        assert_eq!(
            evaluate_goal_status(3, 3112.0 * 0.90 - 0.1, 3112.0),
            GoalStatus::Under
        );
        assert_eq!(
            evaluate_goal_status(3, 3112.0 * 1.10 + 0.1, 3112.0),
            GoalStatus::Over
        );
        assert_eq!(
            evaluate_goal_status_with_range(3, 1700.0, 2000.0, 85, 115),
            GoalStatus::OnTarget
        );
        assert_eq!(
            evaluate_goal_status_with_range(3, 2300.0, 2000.0, 85, 115),
            GoalStatus::OnTarget
        );
        assert_eq!(
            evaluate_goal_status_with_range(3, 2301.0, 2000.0, 85, 115),
            GoalStatus::Over
        );
    }

    #[test]
    fn day_goal_status_respects_primary_metrics() {
        let base_goal = DailyGoal {
            calories: 2000.0,
            carbs_g: 200.0,
            protein_g: 100.0,
            fat_g: 50.0,
            target_min_pct: 90,
            target_max_pct: 110,
            primary_metrics: vec![PrimaryGoalMetric::Calories],
        };

        assert_eq!(
            evaluate_day_goal_status(2, 1000.0, 200.0, 130.0, 52.0, &base_goal),
            GoalStatus::Under
        );

        let carbs_goal = DailyGoal {
            primary_metrics: vec![PrimaryGoalMetric::Carbs],
            ..base_goal.clone()
        };
        assert_eq!(
            evaluate_day_goal_status(2, 1000.0, 200.0, 130.0, 52.0, &carbs_goal),
            GoalStatus::OnTarget
        );

        let protein_goal = DailyGoal {
            primary_metrics: vec![PrimaryGoalMetric::Protein],
            ..base_goal.clone()
        };
        assert_eq!(
            evaluate_day_goal_status(2, 1000.0, 200.0, 130.0, 52.0, &protein_goal),
            GoalStatus::Over
        );
        assert_eq!(
            evaluate_day_goal_status(0, 1000.0, 200.0, 100.0, 50.0, &protein_goal),
            GoalStatus::Empty
        );

        let multi_goal = DailyGoal {
            primary_metrics: vec![PrimaryGoalMetric::Calories, PrimaryGoalMetric::Protein],
            ..base_goal
        };
        // Both on target -> OnTarget
        assert_eq!(
            evaluate_day_goal_status(3, 2000.0, 100.0, 100.0, 30.0, &multi_goal),
            GoalStatus::OnTarget
        );
        // Calories on target, protein under -> Under
        assert_eq!(
            evaluate_day_goal_status(3, 2000.0, 200.0, 70.0, 50.0, &multi_goal),
            GoalStatus::Under
        );
        // Calories under, protein over -> Over
        assert_eq!(
            evaluate_day_goal_status(3, 1500.0, 200.0, 120.0, 50.0, &multi_goal),
            GoalStatus::Over
        );
    }

    #[test]
    fn tdee_male_maintain_mifflin_st_jeor() {
        let input = TdeeInput {
            gender: Gender::Male,
            age: 30,
            weight_kg: 70.0,
            height_cm: 175.0,
            activity: ActivityLevel::Moderate,
            fitness_goal: FitnessGoal::Maintain,
        };
        let res = calculate_tdee(&input).expect("valid input");
        // BMR = 700 + 1093.75 - 150 + 5 = 1648.75 -> 1649
        assert_eq!(res.bmr, 1649.0);
        // TDEE = 1648.75 * 1.55 = 2555.5625 -> 2556
        assert_eq!(res.tdee, 2556.0);
        assert_eq!(res.recommended_goal.calories, 2556.0);
        assert_eq!(res.recommended_goal.carbs_g, 288.0);
        assert_eq!(res.recommended_goal.protein_g, 160.0);
        assert_eq!(res.recommended_goal.fat_g, 85.0);
    }

    #[test]
    fn tdee_female_lose_respects_floor() {
        let input = TdeeInput {
            gender: Gender::Female,
            age: 35,
            weight_kg: 45.0,
            height_cm: 150.0,
            activity: ActivityLevel::Sedentary,
            fitness_goal: FitnessGoal::Lose,
        };
        let res = calculate_tdee(&input).expect("valid input");
        // BMR = 450 + 937.5 - 175 - 161 = 1051.5 -> 1052
        // TDEE = 1051.5 * 1.2 = 1261.8 -> 1262; 1261.8 - 450 = 811.8 -> floored at 1200
        assert_eq!(res.bmr, 1052.0);
        assert_eq!(res.tdee, 1262.0);
        assert_eq!(res.recommended_goal.calories, 1200.0);
        assert_eq!(res.recommended_goal.carbs_g, 105.0);
        assert_eq!(res.recommended_goal.protein_g, 105.0);
        assert_eq!(res.recommended_goal.fat_g, 40.0);
    }

    #[test]
    fn tdee_gain_adds_surplus() {
        let input = TdeeInput {
            gender: Gender::Male,
            age: 25,
            weight_kg: 65.0,
            height_cm: 170.0,
            activity: ActivityLevel::Active,
            fitness_goal: FitnessGoal::Gain,
        };
        let res = calculate_tdee(&input).expect("valid input");
        assert_eq!(res.recommended_goal.calories, res.tdee + 300.0);
    }

    #[test]
    fn tdee_validation_rejects_out_of_range() {
        let base = TdeeInput {
            gender: Gender::Male,
            age: 25,
            weight_kg: 70.0,
            height_cm: 175.0,
            activity: ActivityLevel::Light,
            fitness_goal: FitnessGoal::Maintain,
        };

        assert!(calculate_tdee(&TdeeInput { age: 9, ..base.clone() }).is_err());
        assert!(calculate_tdee(&TdeeInput { age: 121, ..base.clone() }).is_err());
        assert!(calculate_tdee(&TdeeInput {
            weight_kg: 19.5,
            ..base.clone()
        })
        .is_err());
        assert!(calculate_tdee(&TdeeInput {
            height_cm: 251.0,
            ..base
        })
        .is_err());
    }
}
