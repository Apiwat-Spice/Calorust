import type { FoodLog, MealType } from "../types";

export interface FoodLogGroup {
  key: string;
  mealType: MealType;
  name: string;
  items: FoodLog[];
  count: number;
  totalCalories: number;
  totalCarbsG: number;
  totalProteinG: number;
  totalFatG: number;
  representativeImagePath: string | null;
}

export function groupFoodLogs(logs: readonly FoodLog[]): FoodLogGroup[] {
  const byKey = new Map<string, FoodLogGroup>();

  for (const log of logs) {
    const normalizedName = log.name.trim().toLocaleLowerCase();
    const key = `${log.mealType}:${normalizedName}`;
    const existing = byKey.get(key);

    if (existing) {
      existing.items.push(log);
      existing.count += 1;
      existing.totalCalories += log.calories;
      existing.totalCarbsG += log.carbsG;
      existing.totalProteinG += log.proteinG;
      existing.totalFatG += log.fatG;
      if (existing.representativeImagePath === null && log.imagePath !== null) {
        existing.representativeImagePath = log.imagePath;
      }
    } else {
      byKey.set(key, {
        key,
        mealType: log.mealType,
        name: log.name,
        items: [log],
        count: 1,
        totalCalories: log.calories,
        totalCarbsG: log.carbsG,
        totalProteinG: log.proteinG,
        totalFatG: log.fatG,
        representativeImagePath: log.imagePath,
      });
    }
  }

  return Array.from(byKey.values());
}
