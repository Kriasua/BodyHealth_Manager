import { formatLocalTime, formatMacro, sumNutrition } from '../domain/nutrition';
import { MEAL_TYPES, type Meal } from '../domain/types';

interface MealListProps {
  meals: readonly Meal[];
  onSelectMeal?: (meal: Meal) => void;
}

export function MealList({ meals, onSelectMeal }: MealListProps) {
  if (meals.length === 0) {
    return (
      <section className="card empty-meals" aria-label="餐食记录">
        <h2 className="section-title">餐食记录</h2>
        <p className="empty-hint">
          今天还没有餐食记录，点击右上角「手动记录」开始添加吧。
        </p>
      </section>
    );
  }

  return (
    <div className="meal-groups" aria-label="餐食记录">
      {MEAL_TYPES.map((mealType) => {
        const groupMeals = meals.filter((meal) => meal.mealType === mealType);
        if (groupMeals.length === 0) return null;

        const groupTotal = sumNutrition(
          groupMeals.map((meal) => meal.totalNutrition)
        );

        return (
          <section
            key={mealType}
            className="card meal-group-card"
            aria-label={mealType}
          >
            <div className="meal-group-header">
              <h3 className="meal-group-title">{mealType}</h3>
              <span className="meal-group-kcal">
                {groupTotal.calories} kcal
              </span>
            </div>

            <ul className="meal-list">
              {groupMeals.map((meal) => {
                const content = (
                  <div className="meal-row-layout">
                    {meal.thumbnailDataUrl && (
                      <img
                        src={meal.thumbnailDataUrl}
                        alt="餐食缩略图"
                        className="meal-thumbnail"
                      />
                    )}
                    <div className="meal-row-body">
                      <div className="meal-row-top">
                        <span className="meal-items-summary">
                          {meal.items.map((item) => item.name).join('、')}
                        </span>
                        <span className="meal-kcal">
                          {meal.totalNutrition.calories} kcal
                        </span>
                      </div>
                      <div className="meal-row-meta">
                        <span>{formatLocalTime(meal.timestamp)}</span>
                        <span>
                          蛋白质 {formatMacro(meal.totalNutrition.protein)}g ·
                          碳水化合物 {formatMacro(meal.totalNutrition.carbs)}g ·
                          脂肪 {formatMacro(meal.totalNutrition.fat)}g
                        </span>
                      </div>
                    </div>
                  </div>
                );

                return (
                  <li key={meal.id} className="meal-row">
                    {onSelectMeal ? (
                      <button
                        type="button"
                        className="meal-row-button"
                        onClick={() => onSelectMeal(meal)}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="meal-row-static">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
