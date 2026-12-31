export const ACTIVITY_LEVELS = [
  { id: 'sedentary', label: '久坐，几乎不运动', factor: 1.2 },
  { id: 'light', label: '轻度，每周运动 1–3 天', factor: 1.375 },
  { id: 'moderate', label: '中度，每周运动 3–5 天', factor: 1.55 },
  { id: 'active', label: '高度，每周高强度运动 6–7 天', factor: 1.725 },
  { id: 'veryActive', label: '极高，重体力劳动或高强度训练', factor: 1.9 },
] as const;

export interface BodyMeasurements {
  heightCm: number;
  weightKg: number;
  age: number;
  sex: 'male' | 'female';
}

export interface BodyProfile extends BodyMeasurements {
  activity: (typeof ACTIVITY_LEVELS)[number]['id'];
}

export const MEASUREMENT_FIELDS = [
  { key: 'heightCm', label: '身高', unit: 'cm', min: 100, max: 250 },
  { key: 'weightKg', label: '体重', unit: 'kg', min: 20, max: 500 },
  { key: 'age', label: '年龄', unit: '岁', min: 18, max: 120 },
] as const;

// Both manual entry and image import use the same units and limits.
export function readMeasurements(input: unknown): Partial<BodyMeasurements> {
  if (!input || typeof input !== 'object') return {};
  const source = input as Record<string, unknown>;
  const result: Partial<BodyMeasurements> = {};
  for (const { key, min, max } of MEASUREMENT_FIELDS) {
    const raw = source[key];
    const value =
      typeof raw === 'string' && /^\d+(\.\d+)?$/.test(raw.trim())
        ? Number(raw)
        : raw;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    if (
      value < min ||
      value > max ||
      (key === 'age' && !Number.isInteger(value))
    ) {
      continue;
    }
    result[key] = value;
  }
  if (source.sex === 'male' || source.sex === 'female') result.sex = source.sex;
  return result;
}

export function readBodyProfile(input: unknown): BodyProfile | null {
  if (!input || typeof input !== 'object' || !('activity' in input))
    return null;
  const activity = ACTIVITY_LEVELS.find((level) => level.id === input.activity);
  const { heightCm, weightKg, age, sex } = readMeasurements(input);
  if (!heightCm || !weightKg || !age || !sex || !activity) return null;
  return { heightCm, weightKg, age, sex, activity: activity.id };
}

export function estimateEnergy(profile: BodyProfile) {
  const { heightCm, weightKg, age, sex, activity } = profile;
  const { factor } = ACTIVITY_LEVELS.find((level) => level.id === activity)!;
  // Mifflin–St Jeor for adults. Round only after applying the activity factor.
  const resting =
    10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
  return {
    restingCalories: Math.round(resting),
    dailyCalories: Math.round(resting * factor),
    factor,
  };
}
