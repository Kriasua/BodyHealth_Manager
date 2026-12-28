import { normalizeNutrition, ZERO_NUTRITION } from '../domain/nutrition';
import type { FoodItem, Nutrition } from '../domain/types';

export function createBlankFoodItem(): FoodItem {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    name: '',
    portion: '',
    nutrition: { ...ZERO_NUTRITION },
  };
}

export function parseNonNegativeNumber(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function updateFoodItemField(
  items: readonly FoodItem[],
  id: string,
  field: 'name' | 'portion',
  value: string
): FoodItem[] {
  return items.map((item) =>
    item.id === id ? { ...item, [field]: value } : item
  );
}

export function updateFoodItemNutrition(
  items: readonly FoodItem[],
  id: string,
  field: keyof Nutrition,
  rawValue: string
): FoodItem[] {
  const numeric = parseNonNegativeNumber(rawValue);
  return items.map((item) =>
    item.id === id
      ? {
          ...item,
          nutrition: {
            ...item.nutrition,
            [field]: numeric,
          },
        }
      : item
  );
}

export function cleanSubmittedFoodItems(items: readonly FoodItem[]): FoodItem[] {
  return items
    .map((item) => ({
      ...item,
      name: item.name.trim(),
      portion: item.portion.trim() || '1 份',
      nutrition: normalizeNutrition(item.nutrition),
    }))
    .filter((item) => item.name.length > 0);
}

export function hasUnsavedDraftContent(
  items: readonly FoodItem[],
  recalcInstruction: string,
  hasThumbnail: boolean
): boolean {
  if (
    hasThumbnail ||
    recalcInstruction.trim().length > 0 ||
    items.length > 1
  ) {
    return true;
  }
  return items.some(
    (item) =>
      item.name.trim().length > 0 ||
      item.portion.trim().length > 0 ||
      item.nutrition.calories > 0 ||
      item.nutrition.protein > 0 ||
      item.nutrition.carbs > 0 ||
      item.nutrition.fat > 0
  );
}
