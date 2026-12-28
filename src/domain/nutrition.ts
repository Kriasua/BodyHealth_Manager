import type {
  DailySummary,
  DailyTarget,
  FoodItem,
  Meal,
  MealType,
  Nutrition,
} from './types';

export const DEFAULT_DAILY_TARGET: DailyTarget = {
  calories: 2000,
  protein: 120,
  carbs: 220,
  fat: 65,
};

export const ZERO_NUTRITION: Nutrition = {
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
};

function clampNonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

function roundOneDecimal(value: number): number {
  return Math.round(clampNonNegative(value) * 10) / 10;
}

export function normalizeNutrition(input: Nutrition): Nutrition {
  return {
    calories: Math.round(clampNonNegative(input.calories)),
    protein: roundOneDecimal(input.protein),
    carbs: roundOneDecimal(input.carbs),
    fat: roundOneDecimal(input.fat),
  };
}

export function sumNutrition(list: readonly Nutrition[]): Nutrition {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;

  for (const n of list) {
    calories += clampNonNegative(n.calories);
    protein += clampNonNegative(n.protein);
    carbs += clampNonNegative(n.carbs);
    fat += clampNonNegative(n.fat);
  }

  return normalizeNutrition({ calories, protein, carbs, fat });
}

export function sumFoodItemsNutrition(items: readonly FoodItem[]): Nutrition {
  return sumNutrition(items.map((item) => item.nutrition));
}

export function scaleNutrition(nutrition: Nutrition, factor: number): Nutrition {
  const safeFactor = clampNonNegative(factor);
  return normalizeNutrition({
    calories: nutrition.calories * safeFactor,
    protein: nutrition.protein * safeFactor,
    carbs: nutrition.carbs * safeFactor,
    fat: nutrition.fat * safeFactor,
  });
}

function computeRatio(consumed: number, target: number): number {
  if (target <= 0) return 0;
  return Math.round((consumed / target) * 1000) / 1000;
}

export function computeDailySummary(
  dateKey: string,
  meals: readonly Meal[],
  target: DailyTarget
): DailySummary {
  const consumed = sumNutrition(meals.map((meal) => meal.totalNutrition));
  const normalizedTarget = normalizeNutrition(target);

  return {
    dateKey,
    consumed,
    target: normalizedTarget,
    remainingCalories: normalizedTarget.calories - consumed.calories,
    progress: {
      calories: computeRatio(consumed.calories, normalizedTarget.calories),
      protein: computeRatio(consumed.protein, normalizedTarget.protein),
      carbs: computeRatio(consumed.carbs, normalizedTarget.carbs),
      fat: computeRatio(consumed.fat, normalizedTarget.fat),
    },
  };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year!, (month ?? 1) - 1, (day ?? 1) + deltaDays);
  return getLocalDateKey(date);
}

export function recommendMealType(date: Date = new Date()): MealType {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return '早餐';
  if (hour >= 11 && hour < 15) return '午餐';
  if (hour >= 17 && hour < 21) return '晚餐';
  return '加餐';
}

export function formatMacro(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
