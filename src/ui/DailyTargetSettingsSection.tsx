import { useEffect, useState } from 'react';
import { formatMacro, normalizeNutrition } from '../domain/nutrition';
import type { DailyTarget } from '../domain/types';

export interface DailyTargetSettingsSectionProps {
  dailyTarget: DailyTarget;
  dailyExpenditure?: number;
  onSave: (nextTarget: DailyTarget) => Promise<void>;
}

interface TargetDraftInputs {
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
}

const TARGET_FIELDS: ReadonlyArray<{
  key: keyof TargetDraftInputs;
  label: string;
}> = [
  { key: 'calories', label: '热量' },
  { key: 'protein', label: '蛋白质' },
  { key: 'carbs', label: '碳水化合物' },
  { key: 'fat', label: '脂肪' },
];

const NUMERIC_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)$/;

function validateTargetInputs(
  inputs: TargetDraftInputs
): { ok: true; target: DailyTarget } | { ok: false; message: string } {
  const parsed: Partial<DailyTarget> = {};

  for (const field of TARGET_FIELDS) {
    const raw = inputs[field.key].trim();
    if (raw === '') {
      return { ok: false, message: `${field.label}目标不能为空` };
    }
    if (!NUMERIC_PATTERN.test(raw)) {
      return { ok: false, message: `${field.label}目标必须为有效数字` };
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return { ok: false, message: `${field.label}目标必须为有效数字` };
    }
    if (value < 0) {
      return { ok: false, message: `${field.label}目标不能为负数` };
    }
    parsed[field.key] = value;
  }

  return {
    ok: true,
    target: normalizeNutrition({
      calories: parsed.calories!,
      protein: parsed.protein!,
      carbs: parsed.carbs!,
      fat: parsed.fat!,
    }),
  };
}

function toInputs(target: DailyTarget): TargetDraftInputs {
  return {
    calories: String(target.calories),
    protein: formatMacro(target.protein),
    carbs: formatMacro(target.carbs),
    fat: formatMacro(target.fat),
  };
}

export function DailyTargetSettingsSection({
  dailyTarget,
  dailyExpenditure,
  onSave,
}: DailyTargetSettingsSectionProps) {
  const [inputs, setInputs] = useState<TargetDraftInputs>(() =>
    toInputs(dailyTarget)
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setInputs(toInputs(dailyTarget));
  }, [dailyTarget]);

  function handleChange(field: keyof TargetDraftInputs, value: string) {
    setInputs((prev) => ({ ...prev, [field]: value }));
    setErrorMessage(null);
    setStatusMessage(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const validation = validateTargetInputs(inputs);
    if (!validation.ok) {
      setErrorMessage(validation.message);
      return;
    }

    const nextTarget = validation.target;
    setIsSaving(true);
    try {
      await onSave(nextTarget);
      setInputs(toInputs(nextTarget));
      setStatusMessage('每日目标已保存');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '保存每日目标失败'
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="card settings-section" aria-label="每日目标设置">
      <div className="settings-section-header">
        <h2 className="section-title">每日目标</h2>
        <p className="settings-hint">
          修改每日目标会同步更新今日的目标快照与未来日期，不会影响过去日期已固化的目标快照。
        </p>
      </div>

      <form className="settings-form" onSubmit={handleSubmit} noValidate>
        {dailyExpenditure !== undefined && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isSaving || inputs.calories === String(dailyExpenditure)}
            onClick={() => handleChange('calories', String(dailyExpenditure))}
          >
            按每日消耗填入 {dailyExpenditure} kcal
          </button>
        )}
        <div className="nutrition-inputs">
          <label className="input-field">
            <span>热量目标 (kcal)</span>
            <input
              type="text"
              inputMode="numeric"
              value={inputs.calories}
              onChange={(e) => handleChange('calories', e.target.value)}
            />
          </label>

          <label className="input-field">
            <span>蛋白质目标 (g)</span>
            <input
              type="text"
              inputMode="decimal"
              value={inputs.protein}
              onChange={(e) => handleChange('protein', e.target.value)}
            />
          </label>

          <label className="input-field">
            <span>碳水化合物目标 (g)</span>
            <input
              type="text"
              inputMode="decimal"
              value={inputs.carbs}
              onChange={(e) => handleChange('carbs', e.target.value)}
            />
          </label>

          <label className="input-field">
            <span>脂肪目标 (g)</span>
            <input
              type="text"
              inputMode="decimal"
              value={inputs.fat}
              onChange={(e) => handleChange('fat', e.target.value)}
            />
          </label>
        </div>

        {errorMessage && (
          <div className="alert-error" role="alert">
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div className="alert-success" role="status">
            {statusMessage}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={isSaving}>
          {isSaving ? '保存中...' : '保存每日目标'}
        </button>
      </form>
    </section>
  );
}
