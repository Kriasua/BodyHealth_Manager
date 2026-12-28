import type { ReactNode } from 'react';
import type { FoodItem, Nutrition } from '../domain/types';

interface FoodItemEditorCardProps {
  item: FoodItem;
  index: number;
  onChangeField: (id: string, field: 'name' | 'portion', value: string) => void;
  onChangeNutrition: (
    id: string,
    field: keyof Nutrition,
    rawValue: string
  ) => void;
  onDelete: (id: string) => void;
  footer?: ReactNode;
}

export function FoodItemEditorCard({
  item,
  index,
  onChangeField,
  onChangeNutrition,
  onDelete,
  footer,
}: FoodItemEditorCardProps) {
  return (
    <fieldset className="food-item-card">
      <legend className="food-item-legend">食物明细 {index + 1}</legend>
      <div className="food-item-header">
        <span className="food-item-index">食物明细 {index + 1}</span>
        <button
          type="button"
          className="btn btn-danger-text"
          onClick={() => onDelete(item.id)}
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
            onChange={(e) => onChangeField(item.id, 'name', e.target.value)}
            placeholder="例如：鸡胸肉"
          />
        </label>
        <label className="input-field input-field--compact">
          <span>估算份量</span>
          <input
            type="text"
            value={item.portion}
            onChange={(e) => onChangeField(item.id, 'portion', e.target.value)}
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
              onChangeNutrition(item.id, 'calories', e.target.value)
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
              onChangeNutrition(item.id, 'protein', e.target.value)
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
              onChangeNutrition(item.id, 'carbs', e.target.value)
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
            onChange={(e) => onChangeNutrition(item.id, 'fat', e.target.value)}
          />
        </label>
      </div>

      {footer}
    </fieldset>
  );
}
