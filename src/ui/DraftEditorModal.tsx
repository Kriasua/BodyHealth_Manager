import { useEffect, useMemo, useRef, useState } from 'react';
import { isByokConfigured } from '../api/byokClient';
import { recalculateDraft } from '../api/recognitionClient';
import {
  buildLocalTimestamp,
  formatLocalTime,
  formatMacro,
  normalizeNutrition,
  parsePositiveMultiplier,
  scaleFoodItem,
  scaleFoodItems,
  sumFoodItemsNutrition,
  ZERO_NUTRITION,
} from '../domain/nutrition';
import {
  MEAL_TYPES,
  type ByokConfig,
  type FoodItem,
  type MealType,
  type Nutrition,
  type RecognitionDraft,
} from '../domain/types';

interface DraftEditorModalProps {
  initialDraft: RecognitionDraft;
  byokConfig?: ByokConfig | null;
  isOnline?: boolean;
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

const QUICK_MULTIPLIERS = [0.5, 0.75, 1.5] as const;

function parseNonNegativeNumber(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

function hasUnsavedDraftContent(
  items: readonly FoodItem[],
  recalcInstruction: string,
  hasThumbnail: boolean
): boolean {
  if (hasThumbnail || recalcInstruction.trim().length > 0 || items.length > 1) {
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

export function DraftEditorModal({
  initialDraft,
  byokConfig = null,
  isOnline = true,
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
  const [wholeCustomFactor, setWholeCustomFactor] = useState<string>('');
  const [itemCustomFactors, setItemCustomFactors] = useState<
    Record<string, string>
  >({});
  const [scaleError, setScaleError] = useState<string | null>(null);
  const [recalcInstruction, setRecalcInstruction] = useState<string>('');
  const [isRecalculating, setIsRecalculating] = useState<boolean>(false);
  const [recalcStatus, setRecalcStatus] = useState<string | null>(null);
  const [recalcError, setRecalcError] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState<boolean>(false);
  const recalcAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      recalcAbortRef.current?.abort();
    };
  }, []);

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

  function handleScaleWholeDraft(factor: number) {
    setItems((prev) => scaleFoodItems(prev, factor));
    setScaleError(null);
  }

  function handleApplyWholeCustomFactor() {
    const factor = parsePositiveMultiplier(wholeCustomFactor);
    if (factor === null) {
      setScaleError('请输入大于 0 的有效份量倍率');
      return;
    }
    handleScaleWholeDraft(factor);
  }

  function handleScaleItem(id: string, factor: number) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? scaleFoodItem(item, factor) : item))
    );
    setScaleError(null);
  }

  function handleApplyItemCustomFactor(id: string) {
    const raw = itemCustomFactors[id] ?? '';
    const factor = parsePositiveMultiplier(raw);
    if (factor === null) {
      setScaleError('请输入大于 0 的有效份量倍率');
      return;
    }
    handleScaleItem(id, factor);
  }

  function handleCancelRecalc() {
    recalcAbortRef.current?.abort();
  }

  function handleRequestClose() {
    if (
      hasUnsavedDraftContent(
        items,
        recalcInstruction,
        Boolean(initialDraft.thumbnailDataUrl)
      )
    ) {
      setShowDiscardConfirm(true);
      return;
    }
    recalcAbortRef.current?.abort();
    onCancel();
  }

  function handleConfirmDiscard() {
    recalcAbortRef.current?.abort();
    setShowDiscardConfirm(false);
    onCancel();
  }

  async function handleAiRecalculate() {
    setRecalcError(null);
    setRecalcStatus(null);

    if (!isOnline) {
      setRecalcError('当前处于离线状态，无法使用 AI 重算，请联网后重试或继续手动编辑');
      return;
    }

    if (!isByokConfigured(byokConfig) || !byokConfig) {
      setRecalcError('尚未配置 API Key，请先前往设置页填写模型服务配置后再使用 AI 重算');
      return;
    }

    if (!recalcInstruction.trim()) {
      setRecalcError('请输入纠偏说明，例如“把鸡腿换成去皮鸡胸肉”或“汤没喝”');
      return;
    }

    const controller = new AbortController();
    recalcAbortRef.current = controller;
    setIsRecalculating(true);

    try {
      const outcome = await recalculateDraft(
        byokConfig,
        items,
        recalcInstruction,
        controller.signal
      );

      if (outcome.ok) {
        setItems(outcome.items);
        setValidationError(null);
        setRecalcStatus('AI 重算完成，已更新食物明细');
        return;
      }

      if (outcome.aborted) {
        setRecalcStatus(outcome.message);
      } else {
        setRecalcError(outcome.message);
      }
    } finally {
      if (recalcAbortRef.current === controller) {
        recalcAbortRef.current = null;
      }
      setIsRecalculating(false);
    }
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
            onClick={handleRequestClose}
            disabled={isSubmitting}
          >
            关闭
          </button>
        </div>

        {showDiscardConfirm && (
          <div
            className="discard-confirm-box"
            role="alertdialog"
            aria-label="放弃识别草稿确认"
          >
            <p className="discard-confirm-text">
              当前识别草稿包含未入账内容，确认放弃并返回吗？
            </p>
            <div className="discard-confirm-actions">
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => setShowDiscardConfirm(false)}
              >
                继续编辑
              </button>
              <button
                type="button"
                className="btn btn-danger btn-compact"
                onClick={handleConfirmDiscard}
              >
                确认放弃
              </button>
            </div>
          </div>
        )}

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

          <section
            className="portion-scale-panel"
            aria-label="整份草稿份量缩放"
          >
            <div className="portion-scale-header">
              <span className="field-label">整份草稿份量缩放</span>
            </div>
            <div className="portion-scale-controls">
              <div className="portion-quick-buttons">
                {QUICK_MULTIPLIERS.map((factor) => (
                  <button
                    key={factor}
                    type="button"
                    className="btn btn-secondary btn-scale"
                    onClick={() => handleScaleWholeDraft(factor)}
                    disabled={items.length === 0 || isSubmitting}
                  >
                    {factor}x
                  </button>
                ))}
              </div>
              <div className="portion-custom-group">
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  inputMode="decimal"
                  aria-label="自定义倍率"
                  placeholder="自定义倍率"
                  className="portion-custom-input"
                  value={wholeCustomFactor}
                  onChange={(e) => {
                    setWholeCustomFactor(e.target.value);
                    setScaleError(null);
                  }}
                  disabled={items.length === 0 || isSubmitting}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-scale"
                  onClick={handleApplyWholeCustomFactor}
                  disabled={items.length === 0 || isSubmitting}
                >
                  应用
                </button>
              </div>
            </div>
            {scaleError && (
              <div className="alert-error" role="alert">
                {scaleError}
              </div>
            )}
          </section>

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

                <div className="item-scale-row">
                  <span className="item-scale-label">单项份量倍率</span>
                  <div className="portion-scale-controls">
                    <div className="portion-quick-buttons">
                      {QUICK_MULTIPLIERS.map((factor) => (
                        <button
                          key={factor}
                          type="button"
                          className="btn btn-secondary btn-scale"
                          onClick={() => handleScaleItem(item.id, factor)}
                          disabled={isSubmitting}
                        >
                          {factor}x
                        </button>
                      ))}
                    </div>
                    <div className="portion-custom-group">
                      <input
                        type="number"
                        min="0.1"
                        step="0.1"
                        inputMode="decimal"
                        aria-label="自定义倍率"
                        placeholder="倍率"
                        className="portion-custom-input"
                        value={itemCustomFactors[item.id] ?? ''}
                        onChange={(e) => {
                          setItemCustomFactors((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }));
                          setScaleError(null);
                        }}
                        disabled={isSubmitting}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-scale"
                        onClick={() => handleApplyItemCustomFactor(item.id)}
                        disabled={isSubmitting}
                      >
                        应用
                      </button>
                    </div>
                  </div>
                </div>
              </fieldset>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleAddItem}
            disabled={isRecalculating || isSubmitting}
          >
            添加食物明细
          </button>

          <section className="draft-recalc-section" aria-label="AI 纠偏重算">
            <label className="input-field">
              <span>AI 纠偏说明</span>
              <textarea
                className="ai-note-textarea draft-recalc-textarea"
                rows={2}
                value={recalcInstruction}
                onChange={(e) => {
                  setRecalcInstruction(e.target.value);
                  setRecalcError(null);
                }}
                placeholder="例如：把鸡腿换成去皮鸡胸肉、汤没喝"
                disabled={isRecalculating || isSubmitting}
              />
            </label>

            {isRecalculating && (
              <div className="ai-loading-box" role="status">
                <span>正在让 AI 重新估算...</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={handleCancelRecalc}
                >
                  取消
                </button>
              </div>
            )}

            {!isRecalculating && recalcStatus && (
              <div className="ai-status-box" role="status">
                {recalcStatus}
              </div>
            )}

            {recalcError && (
              <div className="alert-error" role="alert">
                {recalcError}
              </div>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleAiRecalculate()}
              disabled={isRecalculating || isSubmitting}
            >
              {isRecalculating ? '重算中...' : 'AI 重算'}
            </button>
          </section>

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
              disabled={isSubmitting || isRecalculating}
            >
              {isSubmitting ? '正在入账...' : '确认入账'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
