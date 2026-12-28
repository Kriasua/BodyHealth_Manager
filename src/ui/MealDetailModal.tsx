import { useMemo, useState } from 'react';
import {
  buildLocalTimestamp,
  formatLocalTime,
  formatMacro,
  normalizeNutrition,
  sumFoodItemsNutrition,
} from '../domain/nutrition';
import {
  MEAL_TYPES,
  type FoodItem,
  type Meal,
  type MealType,
  type Nutrition,
} from '../domain/types';
import { createBlankFoodItem } from './DraftEditorModal';

interface MealDetailModalProps {
  meal: Meal;
  onClose: () => void;
  onSave: (updatedMeal: Meal) => Promise<void> | void;
  onDelete: (mealId: string) => Promise<void> | void;
}

function parseNonNegativeNumber(raw: string): number {
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function MealDetailModal({
  meal,
  onClose,
  onSave,
  onDelete,
}: MealDetailModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [mealType, setMealType] = useState<MealType>(meal.mealType);
  const [editDateKey, setEditDateKey] = useState<string>(meal.dateKey);
  const [editTime, setEditTime] = useState<string>(() =>
    formatLocalTime(meal.timestamp)
  );
  const [items, setItems] = useState<FoodItem[]>(() =>
    meal.items.map((item) => ({ ...item, nutrition: { ...item.nutrition } }))
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const editTotalNutrition = useMemo(
    () => sumFoodItemsNutrition(items),
    [items]
  );

  function handleStartEdit() {
    setMealType(meal.mealType);
    setEditDateKey(meal.dateKey);
    setEditTime(formatLocalTime(meal.timestamp));
    setItems(
      meal.items.map((item) => ({ ...item, nutrition: { ...item.nutrition } }))
    );
    setValidationError(null);
    setIsConfirmingDelete(false);
    setIsEditing(true);
  }

  async function handleConfirmDelete() {
    try {
      setIsSubmitting(true);
      await onDelete(meal.id);
    } finally {
      setIsSubmitting(false);
    }
  }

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

  async function handleSubmitEdit(event: React.FormEvent) {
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

    const nextDateKey = editDateKey || meal.dateKey;
    const nextTimestamp = buildLocalTimestamp(
      nextDateKey,
      editTime || formatLocalTime(meal.timestamp)
    );

    const updatedMeal: Meal = {
      ...meal,
      dateKey: nextDateKey,
      timestamp: nextTimestamp,
      mealType,
      items: cleanedItems,
      totalNutrition: sumFoodItemsNutrition(cleanedItems),
    };

    try {
      setIsSubmitting(true);
      await onSave(updatedMeal);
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
        aria-label="餐食详情"
      >
        <div className="modal-header">
          <h2 className="section-title">
            {isEditing ? '编辑餐食记录' : '餐食详情'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={isEditing ? () => setIsEditing(false) : onClose}
            disabled={isSubmitting}
          >
            {isEditing ? '取消编辑' : '关闭'}
          </button>
        </div>

        {isEditing ? (
          <form className="draft-form" onSubmit={handleSubmitEdit}>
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
                      name="editMealType"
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
                  value={editDateKey}
                  onChange={(e) => setEditDateKey(e.target.value)}
                />
              </label>
              <label className="input-field">
                <span>记录时间</span>
                <input
                  type="time"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                />
              </label>
            </div>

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
                          updateItemNutrition(
                            item.id,
                            'protein',
                            e.target.value
                          )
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
                {editTotalNutrition.calories} kcal
              </div>
              <div className="draft-total-macros">
                <span>蛋白质 {formatMacro(editTotalNutrition.protein)} g</span>
                <span>
                  碳水化合物 {formatMacro(editTotalNutrition.carbs)} g
                </span>
                <span>脂肪 {formatMacro(editTotalNutrition.fat)} g</span>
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
                {isSubmitting ? '正在保存...' : '保存修改'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="meal-detail-meta">
              <span className="meal-detail-badge">{meal.mealType}</span>
              <span className="meal-detail-time">
                {meal.dateKey} {formatLocalTime(meal.timestamp)}
              </span>
            </div>

            {meal.thumbnailDataUrl && (
              <img
                src={meal.thumbnailDataUrl}
                alt="餐食缩略图"
                className="meal-detail-thumbnail"
              />
            )}

            <section className="meal-detail-items" aria-label="食物明细列表">
              <h3 className="field-label">食物明细</h3>
              <ul className="detail-item-list">
                {meal.items.map((item) => (
                  <li key={item.id} className="detail-item-row">
                    <div className="detail-item-top">
                      <span className="detail-item-name">
                        {item.name}
                        <span className="detail-item-portion">
                          {' '}
                          ({item.portion})
                        </span>
                      </span>
                      <span className="detail-item-kcal">
                        {item.nutrition.calories} kcal
                      </span>
                    </div>
                    <div className="detail-item-macros">
                      蛋白质 {formatMacro(item.nutrition.protein)}g ·
                      碳水化合物 {formatMacro(item.nutrition.carbs)}g · 脂肪{' '}
                      {formatMacro(item.nutrition.fat)}g
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="draft-total" aria-label="总营养成分">
              <div className="draft-total-title">总营养成分</div>
              <div className="draft-total-calories">
                {meal.totalNutrition.calories} kcal
              </div>
              <div className="draft-total-macros">
                <span>蛋白质 {formatMacro(meal.totalNutrition.protein)} g</span>
                <span>
                  碳水化合物 {formatMacro(meal.totalNutrition.carbs)} g
                </span>
                <span>脂肪 {formatMacro(meal.totalNutrition.fat)} g</span>
              </div>
            </section>

            {isConfirmingDelete ? (
              <div className="delete-confirm-box" role="alert">
                <p className="delete-confirm-text">
                  确定要删除这条餐食记录吗？删除后将立即从当日每日汇总中扣除。
                </p>
                <div className="detail-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setIsConfirmingDelete(false)}
                    disabled={isSubmitting}
                  >
                    取消删除
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={handleConfirmDelete}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? '正在删除...' : '确认删除'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="detail-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleStartEdit}
                >
                  编辑
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setIsConfirmingDelete(true)}
                >
                  删除
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
