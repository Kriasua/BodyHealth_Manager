import { useEffect, useMemo, useState } from 'react';
import {
  computeDailySummary,
  DEFAULT_DAILY_TARGET,
  getLocalDateKey,
  recommendMealType,
  shiftDateKey,
  sumFoodItemsNutrition,
} from '../domain/nutrition';
import type { DailyTarget, Meal, RecognitionDraft } from '../domain/types';
import { useOnlineStatus } from '../pwa/useOnlineStatus';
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
  const isOnline = useOnlineStatus();
  const [dateKey, setDateKey] = useState<string>(() => getLocalDateKey(now()));
  const [target, setTarget] = useState<DailyTarget>(DEFAULT_DAILY_TARGET);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [activeDraft, setActiveDraft] = useState<RecognitionDraft | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineAiNotice, setOfflineAiNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOnline) {
      setOfflineAiNotice(null);
    }
  }, [isOnline]);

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
    setOfflineAiNotice(null);
    const currentNow = now();
    setActiveDraft({
      mealType: recommendMealType(currentNow),
      dateKey,
      timestamp: currentNow.toISOString(),
      items: [createBlankFoodItem()],
    });
  }

  function handleTriggerAiRecognition() {
    if (!isOnline) {
      setOfflineAiNotice(
        '当前处于离线状态，无法使用 AI 识别，请联网后重试或使用「手动记录」。'
      );
      return;
    }
    setOfflineAiNotice(null);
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
        <div className="app-header-main">
          <h1 className="app-title">Calorie Calculator</h1>
          <div className="date-switcher" aria-label="日期切换">
            <button
              type="button"
              className="btn btn-ghost date-nav-btn"
              aria-label="前一天"
              onClick={() => setDateKey((prev) => shiftDateKey(prev, -1))}
            >
              ‹
            </button>
            <p className="app-date">{dateKey}</p>
            <button
              type="button"
              className="btn btn-ghost date-nav-btn"
              aria-label="后一天"
              onClick={() => setDateKey((prev) => shiftDateKey(prev, 1))}
            >
              ›
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        {!isOnline && (
          <div className="offline-banner" role="status">
            当前处于离线状态，可继续浏览历史每日汇总与餐食记录，并支持离线手动记录。
          </div>
        )}

        {offlineAiNotice && (
          <div className="alert-warning" role="alert">
            {offlineAiNotice}
          </div>
        )}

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

      <nav className="app-bottom-bar" aria-label="快捷操作">
        <div className="app-bottom-bar-inner">
          <button
            type="button"
            className="btn btn-secondary action-bar-btn"
            onClick={handleTriggerAiRecognition}
          >
            AI 识别
          </button>
          <button
            type="button"
            className="btn btn-primary action-bar-btn"
            onClick={handleOpenManualDraft}
          >
            手动记录
          </button>
        </div>
      </nav>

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
