import { normalizeNutrition } from '../domain/nutrition';
import {
  MEAL_TYPES,
  type DailyTarget,
  type FoodItem,
  type Meal,
  type MealType,
  type Nutrition,
  type TargetSnapshot,
} from '../domain/types';
import type { BackupDataSnapshot, BackupRestoreStrategy } from './db';

export const BACKUP_SCHEMA_VERSION = 1;

export type { BackupRestoreStrategy };

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  dailyTarget: DailyTarget;
  targetSnapshots: TargetSnapshot[];
  meals: Meal[];
}

export interface BackupDateRange {
  earliest: string;
  latest: string;
}

export interface BackupSummary {
  mealCount: number;
  snapshotCount: number;
  dateRange: BackupDateRange | null;
}

export type BackupValidationResult =
  | { ok: true; backup: BackupPayload; summary: BackupSummary }
  | { ok: false; error: string };

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MEAL_TYPE_SET = new Set<string>(MEAL_TYPES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_PATTERN.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function isValidTimestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    !Number.isNaN(Date.parse(value))
  );
}

function validateNutrition(
  value: unknown,
  label: string
): { ok: true; value: Nutrition } | { ok: false; error: string } {
  if (!isRecord(value)) {
    return { ok: false, error: `${label}必须为合法对象` };
  }

  const fields: Array<keyof Nutrition> = ['calories', 'protein', 'carbs', 'fat'];
  for (const field of fields) {
    const num = value[field];
    if (typeof num !== 'number' || !Number.isFinite(num) || num < 0) {
      return { ok: false, error: `${label}的 ${field} 必须为非负有效数字` };
    }
  }

  return {
    ok: true,
    value: normalizeNutrition({
      calories: value.calories as number,
      protein: value.protein as number,
      carbs: value.carbs as number,
      fat: value.fat as number,
    }),
  };
}

function validateFoodItem(
  value: unknown,
  label: string
): { ok: true; value: FoodItem } | { ok: false; error: string } {
  if (!isRecord(value)) {
    return { ok: false, error: `${label}必须为合法对象` };
  }
  if (typeof value.id !== 'string' || value.id.trim().length === 0) {
    return { ok: false, error: `${label}缺少有效的 id` };
  }
  if (typeof value.name !== 'string' || value.name.trim().length === 0) {
    return { ok: false, error: `${label}缺少有效的食物名称` };
  }
  if (typeof value.portion !== 'string') {
    return { ok: false, error: `${label}的份量描述必须为字符串` };
  }
  const nutritionResult = validateNutrition(value.nutrition, `${label}营养成分`);
  if (!nutritionResult.ok) {
    return nutritionResult;
  }

  return {
    ok: true,
    value: {
      id: value.id,
      name: value.name,
      portion: value.portion,
      nutrition: nutritionResult.value,
    },
  };
}

function validateMeal(
  value: unknown,
  index: number
): { ok: true; value: Meal } | { ok: false; error: string } {
  const label = `第 ${index + 1} 条餐食记录`;
  if (!isRecord(value)) {
    return { ok: false, error: `${label}必须为合法对象` };
  }
  if (typeof value.id !== 'string' || value.id.trim().length === 0) {
    return { ok: false, error: `${label}缺少有效的 id` };
  }
  if (!isValidDateKey(value.dateKey)) {
    return { ok: false, error: `${label}的日期格式无效` };
  }
  if (!isValidTimestamp(value.timestamp)) {
    return { ok: false, error: `${label}的时间戳无效` };
  }
  if (typeof value.mealType !== 'string' || !MEAL_TYPE_SET.has(value.mealType)) {
    return { ok: false, error: `${label}的餐次无效` };
  }
  if (!Array.isArray(value.items) || value.items.length === 0) {
    return { ok: false, error: `${label}必须包含至少一条食物明细` };
  }

  const items: FoodItem[] = [];
  for (let i = 0; i < value.items.length; i++) {
    const itemResult = validateFoodItem(
      value.items[i],
      `${label}的第 ${i + 1} 条食物明细`
    );
    if (!itemResult.ok) {
      return itemResult;
    }
    items.push(itemResult.value);
  }

  const totalResult = validateNutrition(value.totalNutrition, `${label}总营养成分`);
  if (!totalResult.ok) {
    return totalResult;
  }

  if (
    value.thumbnailDataUrl !== undefined &&
    typeof value.thumbnailDataUrl !== 'string'
  ) {
    return { ok: false, error: `${label}的缩略图格式无效` };
  }

  return {
    ok: true,
    value: {
      id: value.id,
      dateKey: value.dateKey,
      timestamp: value.timestamp,
      mealType: value.mealType as MealType,
      items,
      totalNutrition: totalResult.value,
      ...(value.thumbnailDataUrl !== undefined
        ? { thumbnailDataUrl: value.thumbnailDataUrl }
        : {}),
    },
  };
}

function validateTargetSnapshot(
  value: unknown,
  index: number
): { ok: true; value: TargetSnapshot } | { ok: false; error: string } {
  const label = `第 ${index + 1} 条目标快照`;
  if (!isRecord(value)) {
    return { ok: false, error: `${label}必须为合法对象` };
  }
  if (!isValidDateKey(value.dateKey)) {
    return { ok: false, error: `${label}的日期格式无效` };
  }
  const targetResult = validateNutrition(value.target, `${label}每日目标`);
  if (!targetResult.ok) {
    return targetResult;
  }

  return {
    ok: true,
    value: {
      dateKey: value.dateKey,
      target: targetResult.value,
    },
  };
}

export function summarizeBackup(payload: BackupPayload): BackupSummary {
  let dateRange: BackupDateRange | null = null;
  if (payload.meals.length > 0) {
    const sortedDateKeys = payload.meals
      .map((meal) => meal.dateKey)
      .sort((a, b) => a.localeCompare(b));
    const earliest = sortedDateKeys[0];
    const latest = sortedDateKeys[sortedDateKeys.length - 1];
    if (earliest && latest) {
      dateRange = { earliest, latest };
    }
  }

  return {
    mealCount: payload.meals.length,
    snapshotCount: payload.targetSnapshots.length,
    dateRange,
  };
}

export function parseAndValidateBackup(rawJson: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: '备份文件不是有效的 JSON 格式' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: '备份文件顶层结构必须为 JSON 对象' };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `不支持的备份 schemaVersion 版本：${String(parsed.schemaVersion ?? '缺失')}`,
    };
  }

  if (!isValidTimestamp(parsed.exportedAt)) {
    return { ok: false, error: '备份文件缺少有效的导出时间 (exportedAt)' };
  }

  const dailyTargetResult = validateNutrition(parsed.dailyTarget, '每日目标');
  if (!dailyTargetResult.ok) {
    return dailyTargetResult;
  }

  if (!Array.isArray(parsed.targetSnapshots)) {
    return { ok: false, error: '目标快照 (targetSnapshots) 必须为数组' };
  }
  const targetSnapshots: TargetSnapshot[] = [];
  for (let i = 0; i < parsed.targetSnapshots.length; i++) {
    const snapshotResult = validateTargetSnapshot(parsed.targetSnapshots[i], i);
    if (!snapshotResult.ok) {
      return snapshotResult;
    }
    targetSnapshots.push(snapshotResult.value);
  }

  if (!Array.isArray(parsed.meals)) {
    return { ok: false, error: '餐食记录 (meals) 必须为数组' };
  }
  const meals: Meal[] = [];
  for (let i = 0; i < parsed.meals.length; i++) {
    const mealResult = validateMeal(parsed.meals[i], i);
    if (!mealResult.ok) {
      return mealResult;
    }
    meals.push(mealResult.value);
  }

  const backup: BackupPayload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: parsed.exportedAt,
    dailyTarget: dailyTargetResult.value,
    targetSnapshots,
    meals,
  };

  return {
    ok: true,
    backup,
    summary: summarizeBackup(backup),
  };
}

export function createBackupPayload(
  snapshot: BackupDataSnapshot,
  exportedAt: Date = new Date()
): BackupPayload {
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: exportedAt.toISOString(),
    dailyTarget: normalizeNutrition(snapshot.dailyTarget),
    targetSnapshots: snapshot.targetSnapshots.map((item) => ({
      dateKey: item.dateKey,
      target: normalizeNutrition(item.target),
    })),
    meals: snapshot.meals.map((meal) => ({
      id: meal.id,
      dateKey: meal.dateKey,
      timestamp: meal.timestamp,
      mealType: meal.mealType,
      items: meal.items.map((item) => ({
        id: item.id,
        name: item.name,
        portion: item.portion,
        nutrition: normalizeNutrition(item.nutrition),
      })),
      totalNutrition: normalizeNutrition(meal.totalNutrition),
      ...(meal.thumbnailDataUrl !== undefined
        ? { thumbnailDataUrl: meal.thumbnailDataUrl }
        : {}),
    })),
  };
}

export function serializeBackupPayload(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}
