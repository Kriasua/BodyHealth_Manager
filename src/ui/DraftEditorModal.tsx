import { useEffect, useMemo, useRef, useState } from 'react';
import { isByokConfigured } from '../api/byokClient';
import { recalculateDraft } from '../api/recognitionClient';
import {
  buildLocalTimestamp,
  formatLocalTime,
  formatMacro,
  parsePositiveMultiplier,
  scaleFoodItem,
  scaleFoodItems,
  sumFoodItemsNutrition,
} from '../domain/nutrition';
import {
  MEAL_TYPES,
  type ByokConfig,
  type FoodItem,
  type MealType,
  type Nutrition,
  type RecognitionDraft,
} from '../domain/types';
import { DraftRecalcPanel } from './DraftRecalcPanel';
import { FoodItemEditorCard } from './FoodItemEditorCard';
import {
  cleanSubmittedFoodItems,
  createBlankFoodItem,
  hasUnsavedDraftContent,
  updateFoodItemField,
  updateFoodItemNutrition,
} from './foodItemForm';
import { PortionScaleControls } from './PortionScaleControls';

interface DraftEditorModalProps {
  initialDraft: RecognitionDraft;
  byokConfig?: ByokConfig | null;
  isOnline?: boolean;
  onCancel: () => void;
  onConfirm: (draft: RecognitionDraft) => Promise<void> | void;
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

  function handleChangeItemField(
    id: string,
    field: 'name' | 'portion',
    value: string
  ) {
    setItems((prev) => updateFoodItemField(prev, id, field, value));
    setValidationError(null);
  }

  function handleChangeItemNutrition(
    id: string,
    field: keyof Nutrition,
    rawValue: string
  ) {
    setItems((prev) => updateFoodItemNutrition(prev, id, field, rawValue));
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
    const factor = parsePositiveMultiplier(itemCustomFactors[id] ?? '');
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
      setRecalcError(
        '当前处于离线状态，无法使用 AI 重算，请联网后重试或继续手动编辑'
      );
      return;
    }

    if (!isByokConfigured(byokConfig) || !byokConfig) {
      setRecalcError(
        '尚未配置 API Key，请先前往设置页填写模型服务配置后再使用 AI 重算'
      );
      return;
    }

    if (!recalcInstruction.trim()) {
      setRecalcError(
        '请输入纠偏说明，例如“把鸡腿换成去皮鸡胸肉”或“汤没喝”'
      );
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

    const cleanedItems = cleanSubmittedFoodItems(items);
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
            <PortionScaleControls
              customValue={wholeCustomFactor}
              customPlaceholder="自定义倍率"
              disabled={items.length === 0 || isSubmitting}
              onQuickScale={handleScaleWholeDraft}
              onCustomValueChange={(value) => {
                setWholeCustomFactor(value);
                setScaleError(null);
              }}
              onApplyCustom={handleApplyWholeCustomFactor}
            />
            {scaleError && (
              <div className="alert-error" role="alert">
                {scaleError}
              </div>
            )}
          </section>

          <div className="draft-items-list">
            {items.map((item, index) => (
              <FoodItemEditorCard
                key={item.id}
                item={item}
                index={index}
                onChangeField={handleChangeItemField}
                onChangeNutrition={handleChangeItemNutrition}
                onDelete={handleDeleteItem}
                footer={
                  <div className="item-scale-row">
                    <span className="item-scale-label">单项份量倍率</span>
                    <PortionScaleControls
                      customValue={itemCustomFactors[item.id] ?? ''}
                      customPlaceholder="倍率"
                      disabled={isSubmitting}
                      onQuickScale={(factor) =>
                        handleScaleItem(item.id, factor)
                      }
                      onCustomValueChange={(value) => {
                        setItemCustomFactors((prev) => ({
                          ...prev,
                          [item.id]: value,
                        }));
                        setScaleError(null);
                      }}
                      onApplyCustom={() =>
                        handleApplyItemCustomFactor(item.id)
                      }
                    />
                  </div>
                }
              />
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

          <DraftRecalcPanel
            instruction={recalcInstruction}
            isRecalculating={isRecalculating}
            isSubmitting={isSubmitting}
            status={recalcStatus}
            error={recalcError}
            onInstructionChange={(value) => {
              setRecalcInstruction(value);
              setRecalcError(null);
            }}
            onRecalculate={() => void handleAiRecalculate()}
            onCancel={handleCancelRecalc}
          />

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
