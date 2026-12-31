import { useState } from 'react';
import { validateByokConfigForRequest } from '../api/byokClient';
import {
  ACTIVITY_LEVELS,
  MEASUREMENT_FIELDS,
  estimateEnergy,
  readBodyProfile,
  readMeasurements,
  type BodyMeasurements,
  type BodyProfile,
} from '../domain/energy';
import type { ByokConfig } from '../domain/types';
import { AiRecognitionModal } from './AiRecognitionModal';

interface BodyProfileSettingsProps {
  profile: BodyProfile | null;
  byokConfig: ByokConfig | null;
  isOnline: boolean;
  onSave: (profile: BodyProfile | null) => Promise<void>;
}

function toDraft(profile: BodyProfile | null) {
  return {
    heightCm: String(profile?.heightCm ?? ''),
    weightKg: String(profile?.weightKg ?? ''),
    age: String(profile?.age ?? ''),
    sex: profile?.sex ?? '',
    activity: profile?.activity ?? 'sedentary',
  };
}

function validationMessage(draft: ReturnType<typeof toDraft>) {
  const values = readMeasurements(draft);
  for (const { key, label, unit, min, max } of MEASUREMENT_FIELDS) {
    if (!draft[key].trim()) return `请填写${label}。`;
    if (values[key] === undefined) {
      return key === 'age'
        ? `此公式适用于成年人，请填写 ${min}–${max} 岁之间的整数年龄。`
        : `请核对${label}，输入范围为 ${min}–${max} ${unit}。`;
    }
  }
  return '请选择性别。';
}

export function BodyProfileSettingsSection({
  profile,
  byokConfig,
  isOnline,
  onSave,
}: BodyProfileSettingsProps) {
  const [draft, setDraft] = useState(() => toDraft(profile));
  const [showImage, setShowImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const next = readBodyProfile(draft);
  const energy = next && estimateEnergy(next);

  function change(field: keyof typeof draft, value: string) {
    setDraft({ ...draft, [field]: value });
    setStatus('');
    setError('');
  }

  function openImage() {
    setStatus('');
    if (!isOnline) {
      setError('离线时无法识图，仍可手动填写并计算每日消耗。');
    } else if (!byokConfig || validateByokConfigForRequest(byokConfig)) {
      setError('请先在下方「模型服务配置」中保存支持识图的模型和 API Key。');
    } else {
      setError('');
      setShowImage(true);
    }
  }

  function fillFromImage(data: Partial<BodyMeasurements>) {
    const updated = { ...draft };
    const fields: string[] = [];
    for (const { key, label } of MEASUREMENT_FIELDS) {
      if (data[key] !== undefined) {
        updated[key] = String(data[key]);
        fields.push(label);
      }
    }
    if (data.sex) {
      updated.sex = data.sex;
      fields.push('性别');
    }
    setDraft(updated);
    setShowImage(false);
    setStatus(`已填入${fields.join('、')}。请核对身体数据和活动量后再保存。`);
  }

  async function save(value: BodyProfile | null) {
    setError('');
    setStatus('');
    setSaving(true);
    try {
      await onSave(value);
      setDraft(toDraft(value));
      setStatus(
        value
          ? '身体数据已保存在本机。可在下方「每日目标」中选用估算值。'
          : '本机身体数据已清除。'
      );
    } catch {
      setError('无法更新本机身体数据，请重试。');
    } finally {
      setSaving(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!next) {
      setStatus('');
      setError(validationMessage(draft));
      return;
    }
    void save(next);
  }

  return (
    <section className="card settings-section" aria-label="每日消耗">
      <div className="profile-heading">
        <h2 className="section-title">每日消耗</h2>
        <button
          type="button"
          className="btn btn-secondary btn-compact"
          disabled={saving}
          onClick={openImage}
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3M3 12h18" />
          </svg>
          识图填入
        </button>
      </div>

      <form className="settings-form" onSubmit={submit} noValidate>
        <fieldset disabled={saving} className="profile-fields">
          <div className="nutrition-inputs">
            {MEASUREMENT_FIELDS.map(({ key, label, unit }) => (
              <label className="input-field" key={key}>
                <span>
                  {label} ({unit})
                </span>
                <input
                  inputMode={key === 'age' ? 'numeric' : 'decimal'}
                  autoComplete="off"
                  value={draft[key]}
                  onChange={(event) => change(key, event.target.value)}
                />
              </label>
            ))}
            <div
              className="profile-sex-field"
              role="radiogroup"
              aria-label="性别"
            >
              <span>性别</span>
              <div className="profile-sex">
                {(['male', 'female'] as const).map((sex) => (
                  <label key={sex}>
                    <input
                      type="radio"
                      name="sex"
                      value={sex}
                      checked={draft.sex === sex}
                      onChange={() => change('sex', sex)}
                      className="sr-only"
                    />
                    <span className="choice-option">
                      {sex === 'male' ? '男' : '女'}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <label className="input-field">
            <span>日常活动量</span>
            <select
              value={draft.activity}
              onChange={(event) => change('activity', event.target.value)}
            >
              {ACTIVITY_LEVELS.map(({ id, label }) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        {energy && (
          <div className="energy-estimate" aria-live="polite">
            <span>每日总消耗（估算）</span>
            <strong>
              {energy.dailyCalories} <small>kcal/天</small>
            </strong>
            <span>
              静息代谢 {energy.restingCalories} kcal/天 · 活动系数{' '}
              {energy.factor}
            </span>
          </div>
        )}
        <p className="settings-hint">
          采用 Mifflin–St Jeor
          公式估算成年人的每日消耗。身体数据仅保存在本机，不随餐食备份导出。
        </p>
        {status && (
          <div className="ai-status-box" role="status">
            {status}
          </div>
        )}
        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="profile-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? '保存中...' : '保存身体数据'}
          </button>
          {profile && (
            <button
              type="button"
              className="btn btn-danger-text"
              disabled={saving}
              onClick={() => {
                if (
                  window.confirm(
                    '清除本机的身体数据？已保存的每日目标不会改变。'
                  )
                ) {
                  void save(null);
                }
              }}
            >
              清除身体数据
            </button>
          )}
        </div>
      </form>

      {showImage && byokConfig && (
        <AiRecognitionModal
          mode="profile"
          byokConfig={byokConfig}
          onClose={() => setShowImage(false)}
          onRecognized={fillFromImage}
        />
      )}
    </section>
  );
}
