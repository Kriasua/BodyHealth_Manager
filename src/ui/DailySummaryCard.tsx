import { formatMacro } from '../domain/nutrition';
import type { DailySummary } from '../domain/types';

interface DailySummaryCardProps {
  summary: DailySummary;
  dailyExpenditure?: number;
  onOpenProfile?: () => void;
}

function clampPercent(ratio: number): number {
  return Math.min(100, Math.max(0, Math.round(ratio * 100)));
}

export function DailySummaryCard({
  summary,
  dailyExpenditure,
  onOpenProfile,
}: DailySummaryCardProps) {
  const { consumed, target, remainingCalories, progress } = summary;
  const isOverCalories = remainingCalories < 0;

  const macros = [
    {
      key: 'protein',
      label: '蛋白质',
      consumed: consumed.protein,
      target: target.protein,
      ratio: progress.protein,
      colorClass: 'progress-fill--protein',
    },
    {
      key: 'carbs',
      label: '碳水化合物',
      consumed: consumed.carbs,
      target: target.carbs,
      ratio: progress.carbs,
      colorClass: 'progress-fill--carbs',
    },
    {
      key: 'fat',
      label: '脂肪',
      consumed: consumed.fat,
      target: target.fat,
      ratio: progress.fat,
      colorClass: 'progress-fill--fat',
    },
  ] as const;

  return (
    <section className="card summary-card" aria-label="每日汇总">
      <div className="summary-header">
        <h2 className="section-title">每日汇总</h2>
        <span
          className={`calorie-badge ${isOverCalories ? 'calorie-badge--over' : ''}`}
        >
          {isOverCalories
            ? `超出 ${Math.abs(remainingCalories)} kcal`
            : `剩余 ${remainingCalories} kcal`}
        </span>
      </div>

      <div className="calorie-main">
        <div className="calorie-numbers">
          <span className="calorie-consumed">{consumed.calories}</span>
          <span className="calorie-target"> / {target.calories} kcal</span>
        </div>
        <div
          className="progress-track progress-track--calories"
          role="progressbar"
          aria-label="热量进度"
          aria-valuenow={consumed.calories}
          aria-valuemin={0}
          aria-valuemax={target.calories}
        >
          <div
            className={`progress-fill ${isOverCalories ? 'progress-fill--over' : 'progress-fill--calories'}`}
            style={{ width: `${clampPercent(progress.calories)}%` }}
          />
        </div>
      </div>

      <div className="macro-grid">
        {macros.map((macro) => (
          <div key={macro.key} className="macro-item">
            <div className="macro-meta">
              <span className="macro-label">{macro.label}</span>
              <span className="macro-value">
                {formatMacro(macro.consumed)} / {formatMacro(macro.target)} g
              </span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label={`${macro.label}进度`}
              aria-valuenow={macro.consumed}
              aria-valuemin={0}
              aria-valuemax={macro.target}
            >
              <div
                className={`progress-fill ${macro.colorClass}`}
                style={{ width: `${clampPercent(macro.ratio)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      {onOpenProfile && (
        <button type="button" className="energy-link" onClick={onOpenProfile}>
          <span>每日消耗</span>
          <strong>
            {dailyExpenditure ? `约 ${dailyExpenditure} kcal/天` : '填写身体数据'}
            <span aria-hidden="true"> ›</span>
          </strong>
        </button>
      )}
    </section>
  );
}
