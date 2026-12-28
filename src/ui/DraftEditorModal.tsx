import { useMemo, useState } from 'react';
import {
  buildLocalTimestamp,
  formatLocalTime,
  formatMacro,
  normalizeNutrition,
  sumFoodItemsNutrition,
  ZERO_NUTRITION,
} from '../domain/nutrition';
import {
  MEAL_TYPES,
  type FoodItem,
  type MealType,
  type Nutrition,
  type RecognitionDraft,
} from '../domain/types';

interface DraftEditorModalProps {
  initialDraft: RecognitionDraft;
  onCancel: () => void;
  onConfirm: (draft: RecognitionDraft) => Promise<void> | void;
}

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

function parseNonNegativeNumber(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function DraftEditorModal({
  initialDraft,
  onCancel,
  onConfirm,
}: DraftEditorModalProps) {
  const [mealType, setMealType] = useState<MealType>(initialDraft.mealType);
  const [draftDateKey, setDraftDateKey] = useState<string>(
    initialDraft.dateKey
  );
  const [draftTime, setDraftTime] = useState<string>(() =>
    formatLocalTime(initialDraft.timestamp)
  );
  const [saveThumbnail, setSaveThumbnail] = useState<boolean>(() =>
    Boolean(initialDraft.thumbnailDataUrl)
  );
  const [items, setItems] = useState<FoodItem[]>(() =>
    initialDraft.items.length > 0 ? initialDraft.items : [createBlankFoodItem()]
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const totalNutrition = useMemo(() => sumFoodItemsNutrition(items), [items]);

  function updateItemField(
    id: string,
    field: 'name' | 'portion',
    value: string
  ) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
    setValidationError(null);
  }

  function updateItemNutrition(
    id: string,
    field: keyof Nutrition,
    rawValue: string
  ) {
    const numeric = parseNonNegativeNumber(rawValue);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              nutrition: {
                ...item.nutrition,
                [field]: numeric,
              },
            }
          : item
      )
    );
  }

  function handleAddItem() {
    setItems((prev) => [...prev, createBlankFoodItem()]);
  }

  function handleDeleteItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const cleanedItems = items
      .map((item) => ({
        ...item,
        name: item.name.trim(),
        portion: item.portion.trim() || '1 份',
        nutrition: normalizeNutrition(item.nutrition),
      }))
      .filter((item) => item.name.length > 0);

    if (cleanedItems.length === 0) {
      setValidationError('请至少填写一条包含食物名称的食物明细');
      return;
    }

    const nextDateKey = draftDateKey || initialDraft.dateKey;
    const nextTimestamp = buildLocalTimestamp(
      nextDateKey,
      draftTime || formatLocalTime(initialDraft.timestamp)
    );

    try {
      setIsSubmitting(true);
      await onConfirm({
        ...initialDraft,
        dateKey: nextDateKey,
        timestamp: nextTimestamp,
        mealType,
        items: cleanedItems,
        thumbnailDataUrl: saveThumbnail
          ? initialDraft.thumbnailDataUrl
          : undefined,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div
        className="modal-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="识别草稿"
      >
        <div className="modal-header">
          <h2 className="section-title">识别草稿</h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            取消
          </button>
        </div>

        <form className="draft-form" onSubmit={handleSubmit}>
          <fieldset className="meal-type-fieldset">
            <legend className="field-label">餐次</legend>
            <div className="meal-type-options">
              {MEAL_TYPES.map((type) => (
                <label
                  key={type}
                  className={`meal-type-chip ${mealType === type ? 'meal-type-chip--active' : ''}`}
                >
                  <input
                    type="radio"
                    name="mealType"
                    value={type}
                    checked={mealType === type}
                    onChange={() => setMealType(type)}
                    className="sr-only"
                  />
                  <span>{type}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="datetime-inputs">
            <label className="input-field">
              <span>记录日期</span>
              <input
                type="date"
                value={draftDateKey}
                onChange={(e) => setDraftDateKey(e.target.value)}
              />
            </label>
            <label className="input-field">
              <span>记录时间</span>
              <input
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
              />
            </label>
          </div>

          {initialDraft.thumbnailDataUrl && (
            <div className="draft-thumbnail-section">
              <img
                src={initialDraft.thumbnailDataUrl}
                alt="餐食缩略图"
                className="draft-thumbnail-preview"
              />
              <label className="draft-thumbnail-toggle">
                <input
                  type="checkbox"
                  checked={saveThumbnail}
                  onChange={(e) => setSaveThumbnail(e.target.checked)}
                />
                <span>保存压缩缩略图</span>
              </label>
            </div>
          )}

          <div className="draft-items-list">
            {items.map((item, index) => (
              <fieldset key={item.id} className="food-item-card">
                <legend className="food-item-legend">
                  食物明细 {index + 1}
                </legend>
                <div className="food-item-header">
                  <span className="food-item-index">
                    食物明细 {index + 1}
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger-text"
                    onClick={() => handleDeleteItem(item.id)}
                  >
                    删除
                  </button>
                </div>

                <div className="input-row">
                  <label className="input-field">
                    <span>食物名称</span>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        updateItemField(item.id, 'name', e.target.value)
                      }
                      placeholder="例如：鸡胸肉"
                    />
                  </label>
                  <label className="input-field input-field--compact">
                    <span>估算份量</span>
                    <input
                      type="text"
                      value={item.portion}
                      onChange={(e) =>
                        updateItemField(item.id, 'portion', e.target.value)
                      }
                      placeholder="例如：150g"
                    />
                  </label>
                </div>

                <div className="nutrition-inputs">
                  <label className="input-field">
                    <span>热量 (kcal)</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      value={item.nutrition.calories}
                      onChange={(e) =>
                        updateItemNutrition(
                          item.id,
                          'calories',
                          e.target.value
                        )
                      }
                    />
                  </label>
                  <label className="input-field">
                    <span>蛋白质 (g)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      inputMode="decimal"
                      value={item.nutrition.protein}
                      onChange={(e) =>
                        updateItemNutrition(item.id, 'protein', e.target.value)
                      }
                    />
                  </label>
                  <label className="input-field">
                    <span>碳水化合物 (g)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      inputMode="decimal"
                      value={item.nutrition.carbs}
                      onChange={(e) =>
                        updateItemNutrition(item.id, 'carbs', e.target.value)
                      }
                    />
                  </label>
                  <label className="input-field">
                    <span>脂肪 (g)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      inputMode="decimal"
                      value={item.nutrition.fat}
                      onChange={(e) =>
                        updateItemNutrition(item.id, 'fat', e.target.value)
                      }
                    />
                  </label>
                </div>
              </fieldset>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleAddItem}
          >
            添加食物明细
          </button>

          <section className="draft-total" aria-label="总营养成分">
            <div className="draft-total-title">总营养成分</div>
            <div className="draft-total-calories">
              {totalNutrition.calories} kcal
            </div>
            <div className="draft-total-macros">
              <span>蛋白质 {formatMacro(totalNutrition.protein)} g</span>
              <span>碳水化合物 {formatMacro(totalNutrition.carbs)} g</span>
              <span>脂肪 {formatMacro(totalNutrition.fat)} g</span>
            </div>
          </section>

          {validationError && (
            <div className="alert-error" role="alert">
              {validationError}
            </div>
          )}

          <div className="modal-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? '正在入账...' : '确认入账'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
