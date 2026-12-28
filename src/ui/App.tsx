import { useEffect, useMemo, useState } from 'react';
import {
  computeDailySummary,
  DEFAULT_DAILY_TARGET,
  getLocalDateKey,
  recommendMealType,
  sumFoodItemsNutrition,
} from '../domain/nutrition';
import type { DailyTarget, Meal, RecognitionDraft } from '../domain/types';
import {
  type BackupPayload,
  type BackupRestoreStrategy,
  createBackupPayload,
} from '../storage/backup';
import { createIndexedDbRepository } from '../storage/db';
import { BackupSettingsSection } from './BackupSettingsSection';
import { DailySummaryCard } from './DailySummaryCard';
import { DailyTargetSettingsSection } from './DailyTargetSettingsSection';
import { createBlankFoodItem, DraftEditorModal } from './DraftEditorModal';
import { MealList } from './MealList';
import './styles.css';

export interface AppProps {
  now?: () => Date;
  dbName?: string;
  initialDateKey?: string;
}

type AppTab = 'daily' | 'settings';

export function App({
  now = () => new Date(),
  dbName,
  initialDateKey,
}: AppProps) {
  const repository = useMemo(() => createIndexedDbRepository(dbName), [dbName]);
  const todayDateKey = getLocalDateKey(now());
  const [dateKey] = useState<string>(() => initialDateKey ?? todayDateKey);
  const [activeTab, setActiveTab] = useState<AppTab>('daily');
  const [dailyTarget, setDailyTarget] = useState<DailyTarget>(
    DEFAULT_DAILY_TARGET
  );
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
        const currentDailyTarget = await repository.getDailyTarget();
        const snapshot = await repository.getTargetSnapshot(dateKey);
        const activeTarget = snapshot ? snapshot.target : currentDailyTarget;
        const dayMeals = await repository.getMealsByDate(dateKey);

        if (!cancelled) {
          setDailyTarget(currentDailyTarget);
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

  async function handleSaveDailyTarget(nextTarget: DailyTarget) {
    const currentTodayKey = getLocalDateKey(now());
    await repository.saveDailyTarget(nextTarget, currentTodayKey);
    const savedTarget = await repository.getDailyTarget();
    const viewedSnapshot = await repository.getTargetSnapshot(dateKey);
    setDailyTarget(savedTarget);
    setTarget(viewedSnapshot ? viewedSnapshot.target : savedTarget);
  }

  async function handleExportBackup() {
    const snapshot = await repository.exportBackupData();
    return createBackupPayload(snapshot, now());
  }

  async function handleRestoreBackup(
    backup: BackupPayload,
    strategy: BackupRestoreStrategy
  ) {
    await repository.restoreBackupData(
      {
        dailyTarget: backup.dailyTarget,
        targetSnapshots: backup.targetSnapshots,
        meals: backup.meals,
      },
      strategy
    );
    const updatedDailyTarget = await repository.getDailyTarget();
    const updatedSnapshot = await repository.getTargetSnapshot(dateKey);
    const updatedMeals = await repository.getMealsByDate(dateKey);
    setDailyTarget(updatedDailyTarget);
    setTarget(updatedSnapshot ? updatedSnapshot.target : updatedDailyTarget);
    setMeals(updatedMeals);
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="app-title">Calorie Calculator</h1>
          <p className="app-date">{dateKey}</p>
        </div>
        {activeTab === 'daily' && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenManualDraft}
          >
            手动记录
          </button>
        )}
      </header>

      <nav className="app-nav" aria-label="主导航">
        <button
          type="button"
          className={`nav-tab ${activeTab === 'daily' ? 'nav-tab--active' : ''}`}
          aria-current={activeTab === 'daily' ? 'page' : undefined}
          onClick={() => setActiveTab('daily')}
        >
          每日记录
        </button>
        <button
          type="button"
          className={`nav-tab ${activeTab === 'settings' ? 'nav-tab--active' : ''}`}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          onClick={() => setActiveTab('settings')}
        >
          设置
        </button>
      </nav>

      <main className="app-main">
        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">正在加载本地记录...</div>
        ) : activeTab === 'daily' ? (
          <>
            <DailySummaryCard summary={summary} />
            <MealList meals={meals} />
          </>
        ) : (
          <div className="settings-view">
            <DailyTargetSettingsSection
              dailyTarget={dailyTarget}
              onSave={handleSaveDailyTarget}
            />
            <BackupSettingsSection
              onExportBackup={handleExportBackup}
              onRestoreBackup={handleRestoreBackup}
              now={now}
            />
          </div>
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
