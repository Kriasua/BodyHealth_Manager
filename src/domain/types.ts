export interface Nutrition {
  /** 热量 (kcal), integer >= 0 */
  calories: number;
  /** 蛋白质 (g), 1 decimal place >= 0 */
  protein: number;
  /** 碳水化合物 (g), 1 decimal place >= 0 */
  carbs: number;
  /** 脂肪 (g), 1 decimal place >= 0 */
  fat: number;
}

export interface FoodItem {
  id: string;
  name: string;
  portion: string;
  nutrition: Nutrition;
}

export const MEAL_TYPES = ['早餐', '午餐', '晚餐', '加餐'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export interface RecognitionDraft {
  mealType: MealType;
  dateKey: string;
  timestamp: string;
  items: FoodItem[];
  thumbnailDataUrl?: string;
}

export interface Meal {
  id: string;
  dateKey: string;
  timestamp: string;
  mealType: MealType;
  items: FoodItem[];
  totalNutrition: Nutrition;
  thumbnailDataUrl?: string;
}

export type DailyTarget = Nutrition;

export type ThemePreference = 'system' | 'light' | 'dark';

export interface TargetSnapshot {
  dateKey: string;
  target: DailyTarget;
}

export interface DailySummary {
  dateKey: string;
  consumed: Nutrition;
  target: DailyTarget;
  /** Positive means remaining, negative means exceeded */
  remainingCalories: number;
  progress: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
}

export interface ByokConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}
