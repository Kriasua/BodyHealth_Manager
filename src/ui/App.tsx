import { useEffect, useMemo, useState } from 'react';
import { isByokConfigured } from '../api/byokClient';
import { estimateEnergy, type BodyProfile } from '../domain/energy';
import {
  buildLocalTimestamp,
  computeDailySummary,
  DEFAULT_DAILY_TARGET,
  formatLocalTime,
  getLocalDateKey,
  recommendMealType,
  sumFoodItemsNutrition,
} from '../domain/nutrition';
import type {
  ByokConfig,
  DailyTarget,
  Meal,
  RecognitionDraft,
} from '../domain/types';
import { useOnlineStatus } from '../pwa/useOnlineStatus';
import {
  type BackupPayload,
  type BackupRestoreStrategy,
  createBackupPayload,
} from '../storage/backup';
import { createIndexedDbRepository } from '../storage/db';
import {
  AiRecognitionModal,
  type AiRecognitionResult,
} from './AiRecognitionModal';
import { BackupSettingsSection } from './BackupSettingsSection';
import { BodyProfileSettingsSection } from './BodyProfileSettingsSection';
import { ByokSettingsSection } from './ByokSettingsSection';
import { DailySummaryCard } from './DailySummaryCard';
import { DailyTargetSettingsSection } from './DailyTargetSettingsSection';
import { DateNavigator } from './DateNavigator';
import { DraftEditorModal } from './DraftEditorModal';
import { createBlankFoodItem } from './foodItemForm';
import { MealDetailModal } from './MealDetailModal';
import { MealList } from './MealList';
import { ThemeSettingsSection, ThemeToggle } from './ThemeControls';
import { useTheme } from './useTheme';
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
  const { theme, preference, changeTheme, error: themeError } =
    useTheme(repository);
  const isOnline = useOnlineStatus();
  const todayDateKey = getLocalDateKey(now());
  const [dateKey, setDateKey] = useState<string>(
    () => initialDateKey ?? todayDateKey
  );
  const [activeTab, setActiveTab] = useState<AppTab>('daily');
  const [dailyTarget, setDailyTarget] = useState<DailyTarget>(
    DEFAULT_DAILY_TARGET
  );
  const [target, setTarget] = useState<DailyTarget>(DEFAULT_DAILY_TARGET);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [byokConfig, setByokConfig] = useState<ByokConfig | null>(null);
  const [profile, setProfile] = useState<BodyProfile | null>(null);
  const dailyExpenditure = profile
    ? estimateEnergy(profile).dailyCalories
    : undefined;
  const [showAiConfigPrompt, setShowAiConfigPrompt] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [activeDraft, setActiveDraft] = useState<RecognitionDraft | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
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
        const [currentDailyTarget, snapshot, dayMeals, savedByok, savedProfile] =
          await Promise.all([
            repository.getDailyTarget(),
            repository.getTargetSnapshot(dateKey),
            repository.getMealsByDate(dateKey),
            repository.getByokConfig(),
            repository.getBodyProfile(),
          ]);
        const activeTarget = snapshot ? snapshot.target : currentDailyTarget;

        if (!cancelled) {
          setDailyTarget(currentDailyTarget);
          setTarget(activeTarget);
          setMeals(dayMeals);
          setByokConfig(savedByok);
          setProfile(savedProfile);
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
    setShowAiConfigPrompt(false);
    const currentNow = now();
    setActiveDraft({
      mealType: recommendMealType(currentNow),
      dateKey,
      timestamp: buildLocalTimestamp(
        dateKey,
        formatLocalTime(currentNow.toISOString())
      ),
      items: [createBlankFoodItem()],
    });
  }

  function handleTriggerAiRecognition() {
    if (!isOnline) {
      setShowAiConfigPrompt(false);
      setOfflineAiNotice(
        '当前处于离线状态，无法使用 AI 识别，请联网后重试或使用「手动记录」。'
      );
      return;
    }
    setOfflineAiNotice(null);
    if (!isByokConfigured(byokConfig)) {
      setShowAiConfigPrompt(true);
      return;
    }
    setShowAiConfigPrompt(false);
    setShowAiModal(true);
  }

  function handleAiRecognized(result: AiRecognitionResult) {
    setShowAiModal(false);
    const currentNow = now();
    setActiveDraft({
      mealType: recommendMealType(currentNow),
      dateKey,
      timestamp: buildLocalTimestamp(
        dateKey,
        formatLocalTime(currentNow.toISOString())
      ),
      items: result.items,
      thumbnailDataUrl: result.thumbnailDataUrl,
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

  async function handleUpdateMeal(updatedMeal: Meal) {
    await repository.saveMeal(updatedMeal);
    const snapshot = await repository.getTargetSnapshot(dateKey);
    const updatedMeals = await repository.getMealsByDate(dateKey);
    if (snapshot) {
      setTarget(snapshot.target);
    }
    setMeals(updatedMeals);
    setSelectedMeal(null);
  }

  async function handleDeleteMeal(mealId: string) {
    await repository.deleteMeal(mealId);
    const updatedMeals = await repository.getMealsByDate(dateKey);
    setMeals(updatedMeals);
    setSelectedMeal(null);
  }

  function openSettings() {
    setShowAiConfigPrompt(false);
    setOfflineAiNotice(null);
    setActiveTab('settings');
  }

  async function handleSaveProfile(next: BodyProfile | null) {
    await repository.saveBodyProfile(next);
    setProfile(next);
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

  async function handleSaveByokConfig(config: ByokConfig) {
    await repository.saveByokConfig(config);
    setByokConfig(config);
    if (isByokConfigured(config)) {
      setShowAiConfigPrompt(false);
    }
  }

  async function handleClearByokConfig() {
    await repository.clearByokConfig();
    setByokConfig(null);
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-main">
          <h1 className="app-title">Calorie Calculator</h1>
        </div>
        <ThemeToggle value={theme} onChange={changeTheme} />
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
          onClick={openSettings}
        >
          设置
        </button>
      </nav>

      {activeTab === 'daily' && (
        <DateNavigator
          dateKey={dateKey}
          todayKey={todayDateKey}
          onChangeDate={setDateKey}
        />
      )}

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

        {themeError && (
          <div className="alert-warning" role="alert">
            {themeError}
          </div>
        )}

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">正在加载本地记录...</div>
        ) : activeTab === 'daily' ? (
          <>
            {showAiConfigPrompt && (
              <div className="alert-warning" role="alert">
                <span>
                  尚未配置 API Key，请先前往设置页填写模型服务配置后再使用 AI
                  识别。
                </span>
                <div className="guidance-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-compact"
                    onClick={openSettings}
                  >
                    前往设置
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setShowAiConfigPrompt(false)}
                  >
                    稍后再说
                  </button>
                </div>
              </div>
            )}

            <DailySummaryCard
              summary={summary}
              dailyExpenditure={dailyExpenditure}
              onOpenProfile={dateKey === todayDateKey ? openSettings : undefined}
            />
            <MealList meals={meals} onSelectMeal={setSelectedMeal} />
          </>
        ) : (
          <div className="settings-view">
            <ThemeSettingsSection value={preference} onChange={changeTheme} />
            <BodyProfileSettingsSection
              profile={profile}
              byokConfig={byokConfig}
              isOnline={isOnline}
              onSave={handleSaveProfile}
            />
            <DailyTargetSettingsSection
              dailyTarget={dailyTarget}
              dailyExpenditure={dailyExpenditure}
              onSave={handleSaveDailyTarget}
            />
            <ByokSettingsSection
              config={byokConfig}
              onSave={handleSaveByokConfig}
              onClear={handleClearByokConfig}
            />
            <BackupSettingsSection
              onExportBackup={handleExportBackup}
              onRestoreBackup={handleRestoreBackup}
              now={now}
            />
          </div>
        )}
      </main>

      {activeTab === 'daily' && (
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
      )}

      {showAiModal && byokConfig && (
        <AiRecognitionModal
          byokConfig={byokConfig}
          onClose={() => setShowAiModal(false)}
          onRecognized={handleAiRecognized}
        />
      )}

      {activeDraft && (
        <DraftEditorModal
          initialDraft={activeDraft}
          byokConfig={byokConfig}
          isOnline={isOnline}
          onCancel={() => setActiveDraft(null)}
          onConfirm={handleConfirmDraft}
        />
      )}

      {selectedMeal && (
        <MealDetailModal
          meal={selectedMeal}
          onClose={() => setSelectedMeal(null)}
          onSave={handleUpdateMeal}
          onDelete={handleDeleteMeal}
        />
      )}
    </div>
  );
}
