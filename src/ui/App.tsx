import { useEffect, useMemo, useState } from 'react';
import {
  computeDailySummary,
  DEFAULT_DAILY_TARGET,
  getLocalDateKey,
  recommendMealType,
  sumFoodItemsNutrition,
} from '../domain/nutrition';
import type { DailyTarget, Meal, RecognitionDraft } from '../domain/types';
import { createIndexedDbRepository } from '../storage/db';
import { DailySummaryCard } from './DailySummaryCard';
import { createBlankFoodItem, DraftEditorModal } from './DraftEditorModal';
import { MealList } from './MealList';
import './styles.css';

export interface AppProps {
  now?: () => Date;
  dbName?: string;
}

export function App({ now = () => new Date(), dbName }: AppProps) {
  const repository = useMemo(() => createIndexedDbRepository(dbName), [dbName]);
  const [dateKey] = useState<string>(() => getLocalDateKey(now()));
  const [target, setTarget] = useState<DailyTarget>(DEFAULT_DAILY_TARGET);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [activeDraft, setActiveDraft] = useState<RecognitionDraft | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadDay() {
      try {
        setIsLoading(true);
        setError(null);
        const dailyTarget = await repository.getDailyTarget();
        const snapshot = await repository.getTargetSnapshot(dateKey);
        const activeTarget = snapshot ? snapshot.target : dailyTarget;
        const dayMeals = await repository.getMealsByDate(dateKey);

        if (!cancelled) {
          setTarget(activeTarget);
          setMeals(dayMeals);
          setIsLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '加载本地数据失败');
          setIsLoading(false);
        }
      }
    }

    void loadDay();

    return () => {
      cancelled = true;
    };
  }, [repository, dateKey]);

  useEffect(() => {
    return () => {
      repository.close();
    };
  }, [repository]);

  const summary = useMemo(
    () => computeDailySummary(dateKey, meals, target),
    [dateKey, meals, target]
  );

  function handleOpenManualDraft() {
    const currentNow = now();
    setActiveDraft({
      mealType: recommendMealType(currentNow),
      dateKey,
      timestamp: currentNow.toISOString(),
      items: [createBlankFoodItem()],
    });
  }

  async function handleConfirmDraft(draft: RecognitionDraft) {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `meal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const meal: Meal = {
      id,
      dateKey: draft.dateKey,
      timestamp: draft.timestamp,
      mealType: draft.mealType,
      items: draft.items,
      totalNutrition: sumFoodItemsNutrition(draft.items),
      thumbnailDataUrl: draft.thumbnailDataUrl,
    };

    await repository.saveMeal(meal);
    const snapshot = await repository.getTargetSnapshot(dateKey);
    const updatedMeals = await repository.getMealsByDate(dateKey);
    if (snapshot) {
      setTarget(snapshot.target);
    }
    setMeals(updatedMeals);
    setActiveDraft(null);
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="app-title">Calorie Calculator</h1>
          <p className="app-date">{dateKey}</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleOpenManualDraft}
        >
          手动记录
        </button>
      </header>

      <main className="app-main">
        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">正在加载本地记录...</div>
        ) : (
          <>
            <DailySummaryCard summary={summary} />
            <MealList meals={meals} />
          </>
        )}
      </main>

      {activeDraft && (
        <DraftEditorModal
          initialDraft={activeDraft}
          onCancel={() => setActiveDraft(null)}
          onConfirm={handleConfirmDraft}
        />
      )}
    </div>
  );
}
