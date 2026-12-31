import { readBodyProfile, type BodyProfile } from '../domain/energy';
import { DEFAULT_DAILY_TARGET, normalizeNutrition } from '../domain/nutrition';
import type {
  ByokConfig,
  DailyTarget,
  Meal,
  TargetSnapshot,
  ThemePreference,
} from '../domain/types';

export const DEFAULT_DB_NAME = 'CalorieCalculatorDB';
const DB_VERSION = 1;

const STORE_MEALS = 'meals';
const STORE_TARGET_SNAPSHOTS = 'targetSnapshots';
const STORE_SETTINGS = 'settings';
const INDEX_MEALS_BY_DATE = 'by-dateKey';

const KEY_DAILY_TARGET = 'dailyTarget';
const KEY_BYOK_CONFIG = 'byokConfig';
const KEY_THEME = 'theme';
const KEY_BODY_PROFILE = 'bodyProfile';

interface SettingsRecord<T> {
  key: string;
  value: T;
}

export interface BackupDataSnapshot {
  dailyTarget: DailyTarget;
  targetSnapshots: TargetSnapshot[];
  meals: Meal[];
}

export type BackupRestoreStrategy = 'overwrite' | 'merge';

export interface StorageRepository {
  getBodyProfile(): Promise<BodyProfile | null>;
  saveBodyProfile(profile: BodyProfile | null): Promise<void>;
  getTheme(): Promise<ThemePreference>;
  saveTheme(theme: ThemePreference): Promise<void>;
  getDailyTarget(): Promise<DailyTarget>;
  saveDailyTarget(target: DailyTarget, todayDateKey?: string): Promise<void>;
  getTargetSnapshot(dateKey: string): Promise<TargetSnapshot | null>;
  ensureTargetSnapshot(
    dateKey: string,
    fallbackTarget?: DailyTarget
  ): Promise<TargetSnapshot>;
  getMealsByDate(dateKey: string): Promise<Meal[]>;
  saveMeal(meal: Meal): Promise<void>;
  deleteMeal(id: string): Promise<void>;
  getByokConfig(): Promise<ByokConfig | null>;
  saveByokConfig(config: ByokConfig): Promise<void>;
  exportBackupData(): Promise<BackupDataSnapshot>;
  restoreBackupData(
    data: BackupDataSnapshot,
    strategy: BackupRestoreStrategy
  ): Promise<void>;
  clearByokConfig(): Promise<void>;
  close(): void;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () =>
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function openDatabase(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MEALS)) {
        const mealStore = db.createObjectStore(STORE_MEALS, { keyPath: 'id' });
        mealStore.createIndex(INDEX_MEALS_BY_DATE, 'dateKey', {
          unique: false,
        });
      }
      if (!db.objectStoreNames.contains(STORE_TARGET_SNAPSHOTS)) {
        db.createObjectStore(STORE_TARGET_SNAPSHOTS, { keyPath: 'dateKey' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function createIndexedDbRepository(
  dbName: string = DEFAULT_DB_NAME
): StorageRepository {
  let dbPromise: Promise<IDBDatabase> | null = null;

  function getDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
      dbPromise = openDatabase(dbName);
    }
    return dbPromise;
  }

  async function getBodyProfile(): Promise<BodyProfile | null> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const record = (await requestToPromise(
      tx.objectStore(STORE_SETTINGS).get(KEY_BODY_PROFILE)
    )) as SettingsRecord<BodyProfile> | undefined;
    return readBodyProfile(record?.value);
  }

  async function saveBodyProfile(profile: BodyProfile | null): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    const settings = tx.objectStore(STORE_SETTINGS);
    if (profile) {
      settings.put({
        key: KEY_BODY_PROFILE,
        value: profile,
      } satisfies SettingsRecord<BodyProfile>);
    } else {
      settings.delete(KEY_BODY_PROFILE);
    }
    await transactionDone(tx);
  }

  async function getTheme(): Promise<ThemePreference> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const record = (await requestToPromise(
      tx.objectStore(STORE_SETTINGS).get(KEY_THEME)
    )) as SettingsRecord<ThemePreference> | undefined;
    const theme = record?.value;
    return theme === 'dark' || theme === 'light' ? theme : 'system';
  }

  async function saveTheme(theme: ThemePreference): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({
      key: KEY_THEME,
      value: theme,
    } satisfies SettingsRecord<ThemePreference>);
    await transactionDone(tx);
  }

  async function getDailyTarget(): Promise<DailyTarget> {
    const db = await getDb();
    const readTx = db.transaction(STORE_SETTINGS, 'readonly');
    const existing = (await requestToPromise(
      readTx.objectStore(STORE_SETTINGS).get(KEY_DAILY_TARGET)
    )) as SettingsRecord<DailyTarget> | undefined;

    if (existing?.value) {
      return normalizeNutrition(existing.value);
    }

    return normalizeNutrition(DEFAULT_DAILY_TARGET);
  }

  async function saveDailyTarget(
    target: DailyTarget,
    todayDateKey?: string
  ): Promise<void> {
    const normalized = normalizeNutrition(target);
    const db = await getDb();
    const stores = todayDateKey
      ? [STORE_SETTINGS, STORE_TARGET_SNAPSHOTS]
      : [STORE_SETTINGS];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({
      key: KEY_DAILY_TARGET,
      value: normalized,
    } satisfies SettingsRecord<DailyTarget>);
    if (todayDateKey) {
      tx.objectStore(STORE_TARGET_SNAPSHOTS).put({
        dateKey: todayDateKey,
        target: normalized,
      } satisfies TargetSnapshot);
    }
    await transactionDone(tx);
  }

  async function getTargetSnapshot(
    dateKey: string
  ): Promise<TargetSnapshot | null> {
    const db = await getDb();
    const tx = db.transaction(STORE_TARGET_SNAPSHOTS, 'readonly');
    const snapshot = (await requestToPromise(
      tx.objectStore(STORE_TARGET_SNAPSHOTS).get(dateKey)
    )) as TargetSnapshot | undefined;
    return snapshot ?? null;
  }

  async function ensureTargetSnapshot(
    dateKey: string,
    fallbackTarget?: DailyTarget
  ): Promise<TargetSnapshot> {
    const existing = await getTargetSnapshot(dateKey);
    if (existing) return existing;

    const target = fallbackTarget
      ? normalizeNutrition(fallbackTarget)
      : await getDailyTarget();

    const snapshot: TargetSnapshot = { dateKey, target };
    const db = await getDb();
    const tx = db.transaction(STORE_TARGET_SNAPSHOTS, 'readwrite');
    tx.objectStore(STORE_TARGET_SNAPSHOTS).put(snapshot);
    await transactionDone(tx);
    return snapshot;
  }

  async function getMealsByDate(dateKey: string): Promise<Meal[]> {
    const db = await getDb();
    const tx = db.transaction(STORE_MEALS, 'readonly');
    const index = tx.objectStore(STORE_MEALS).index(INDEX_MEALS_BY_DATE);
    const meals = (await requestToPromise(index.getAll(dateKey))) as Meal[];
    return meals.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  async function saveMeal(meal: Meal): Promise<void> {
    const existingSnapshot = await getTargetSnapshot(meal.dateKey);
    const fallbackTarget = existingSnapshot ? null : await getDailyTarget();

    const db = await getDb();
    const tx = db.transaction(
      [STORE_MEALS, STORE_TARGET_SNAPSHOTS],
      'readwrite'
    );
    tx.objectStore(STORE_MEALS).put(meal);
    if (!existingSnapshot && fallbackTarget) {
      tx.objectStore(STORE_TARGET_SNAPSHOTS).put({
        dateKey: meal.dateKey,
        target: fallbackTarget,
      } satisfies TargetSnapshot);
    }
    await transactionDone(tx);
  }

  async function deleteMeal(id: string): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(STORE_MEALS, 'readwrite');
    tx.objectStore(STORE_MEALS).delete(id);
    await transactionDone(tx);
  }

  async function getByokConfig(): Promise<ByokConfig | null> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const record = (await requestToPromise(
      tx.objectStore(STORE_SETTINGS).get(KEY_BYOK_CONFIG)
    )) as SettingsRecord<ByokConfig> | undefined;
    return record?.value ?? null;
  }

  async function saveByokConfig(config: ByokConfig): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({
      key: KEY_BYOK_CONFIG,
      value: config,
    } satisfies SettingsRecord<ByokConfig>);
    await transactionDone(tx);
  }

  async function exportBackupData(): Promise<BackupDataSnapshot> {
    const db = await getDb();
    const tx = db.transaction(
      [STORE_SETTINGS, STORE_TARGET_SNAPSHOTS, STORE_MEALS],
      'readonly'
    );
    const [targetRecord, rawSnapshots, rawMeals] = await Promise.all([
      requestToPromise(
        tx.objectStore(STORE_SETTINGS).get(KEY_DAILY_TARGET)
      ) as Promise<SettingsRecord<DailyTarget> | undefined>,
      requestToPromise(
        tx.objectStore(STORE_TARGET_SNAPSHOTS).getAll()
      ) as Promise<TargetSnapshot[]>,
      requestToPromise(tx.objectStore(STORE_MEALS).getAll()) as Promise<Meal[]>,
    ]);

    const dailyTarget = normalizeNutrition(
      targetRecord?.value ?? DEFAULT_DAILY_TARGET
    );
    const targetSnapshots = rawSnapshots
      .map((snapshot) => ({
        dateKey: snapshot.dateKey,
        target: normalizeNutrition(snapshot.target),
      }))
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    const meals = [...rawMeals].sort((a, b) =>
      a.dateKey !== b.dateKey
        ? a.dateKey.localeCompare(b.dateKey)
        : a.timestamp.localeCompare(b.timestamp)
    );

    return {
      dailyTarget,
      targetSnapshots,
      meals,
    };
  }

  async function restoreBackupData(
    data: BackupDataSnapshot,
    strategy: BackupRestoreStrategy
  ): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(
      [STORE_MEALS, STORE_TARGET_SNAPSHOTS, STORE_SETTINGS],
      'readwrite'
    );
    const mealStore = tx.objectStore(STORE_MEALS);
    const snapshotStore = tx.objectStore(STORE_TARGET_SNAPSHOTS);
    const settingsStore = tx.objectStore(STORE_SETTINGS);

    const normalizedDailyTarget = normalizeNutrition(data.dailyTarget);

    if (strategy === 'overwrite') {
      mealStore.clear();
      snapshotStore.clear();
      settingsStore.put({
        key: KEY_DAILY_TARGET,
        value: normalizedDailyTarget,
      } satisfies SettingsRecord<DailyTarget>);
      for (const snapshot of data.targetSnapshots) {
        snapshotStore.put({
          dateKey: snapshot.dateKey,
          target: normalizeNutrition(snapshot.target),
        } satisfies TargetSnapshot);
      }
      for (const meal of data.meals) {
        mealStore.put(meal);
      }
    } else {
      const mealKeysReq = mealStore.getAllKeys();
      mealKeysReq.onsuccess = () => {
        const existingMealIds = new Set(mealKeysReq.result.map(String));
        for (const meal of data.meals) {
          if (!existingMealIds.has(meal.id)) {
            mealStore.put(meal);
            existingMealIds.add(meal.id);
          }
        }
      };

      const snapshotKeysReq = snapshotStore.getAllKeys();
      snapshotKeysReq.onsuccess = () => {
        const existingDateKeys = new Set(snapshotKeysReq.result.map(String));
        for (const snapshot of data.targetSnapshots) {
          if (!existingDateKeys.has(snapshot.dateKey)) {
            snapshotStore.put({
              dateKey: snapshot.dateKey,
              target: normalizeNutrition(snapshot.target),
            } satisfies TargetSnapshot);
            existingDateKeys.add(snapshot.dateKey);
          }
        }
      };

      const dailyTargetReq = settingsStore.get(KEY_DAILY_TARGET);
      dailyTargetReq.onsuccess = () => {
        if (!dailyTargetReq.result) {
          settingsStore.put({
            key: KEY_DAILY_TARGET,
            value: normalizedDailyTarget,
          } satisfies SettingsRecord<DailyTarget>);
        }
      };
    }

    await transactionDone(tx);
  }

  async function clearByokConfig(): Promise<void> {
    const db = await getDb();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).delete(KEY_BYOK_CONFIG);
    await transactionDone(tx);
  }

  function close(): void {
    if (!dbPromise) return;
    const current = dbPromise;
    dbPromise = null;
    void current.then((db) => db.close()).catch(() => {});
  }

  return {
    getBodyProfile,
    saveBodyProfile,
    getTheme,
    saveTheme,
    getDailyTarget,
    saveDailyTarget,
    getTargetSnapshot,
    ensureTargetSnapshot,
    getMealsByDate,
    saveMeal,
    deleteMeal,
    getByokConfig,
    saveByokConfig,
    exportBackupData,
    restoreBackupData,
    clearByokConfig,
    close,
  };
}
