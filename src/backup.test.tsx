import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIndexedDbRepository } from './storage/db';
import { App } from './ui/App';

function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsText(blob);
  });
}

describe('JSON backup export and validated restore (PWA + IndexedDB)', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('displays iOS PWA uninstall warning and exports versioned JSON backup excluding BYOK API key', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 12, 30, 0); // 2026-05-15

    // Seed BYOK credentials into IndexedDB to verify they are never exported
    const repo = createIndexedDbRepository();
    await repo.saveByokConfig({
      apiKey: 'sk-secret-do-not-export',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
    });
    repo.close();

    render(<App now={() => today} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Log a meal on 2026-05-15
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '三文鱼沙拉');
    await user.type(within(card).getByLabelText('估算份量'), '1 份');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '520');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '38.5');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '24');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '28.5');
    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));

    await screen.findByText('三文鱼沙拉');

    // Switch to Settings view and update daily target to 1900 kcal
    await user.click(screen.getByRole('button', { name: '设置' }));
    const targetSection = await screen.findByRole('region', {
      name: '每日目标设置',
    });
    const caloriesInput = within(targetSection).getByLabelText('热量目标 (kcal)');
    await user.clear(caloriesInput);
    await user.type(caloriesInput, '1900');
    await user.click(
      within(targetSection).getByRole('button', { name: '保存每日目标' })
    );
    await within(targetSection).findByRole('status');

    // Verify backup section and iOS PWA uninstall warning
    const backupSection = screen.getByRole('region', { name: '数据备份与恢复' });
    expect(backupSection).toHaveTextContent(/iOS/);
    expect(backupSection).toHaveTextContent(/主屏幕/);
    expect(backupSection).toHaveTextContent(/清空/);
    expect(backupSection).toHaveTextContent(/定期/);

    // Stub browser download boundary to capture exported JSON blob
    let capturedBlob: Blob | null = null;
    const createObjectUrlSpy = vi.fn((obj: Blob | MediaSource) => {
      capturedBlob = obj as Blob;
      return 'blob:mock-backup-url';
    });
    const revokeObjectUrlSpy = vi.fn();
    URL.createObjectURL = createObjectUrlSpy;
    URL.revokeObjectURL = revokeObjectUrlSpy;
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    await user.click(
      within(backupSection).getByRole('button', { name: '导出 JSON 备份' })
    );

    expect(
      await within(backupSection).findByRole('status')
    ).toHaveTextContent(/已导出/);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-backup-url');
    expect(capturedBlob).not.toBeNull();

    const jsonText = await readBlobText(capturedBlob!);
    expect(jsonText).not.toContain('sk-secret-do-not-export');
    expect(jsonText).not.toContain('apiKey');
    expect(jsonText).not.toContain('byokConfig');

    const parsed = JSON.parse(jsonText) as {
      schemaVersion: number;
      exportedAt: string;
      dailyTarget: { calories: number; protein: number; carbs: number; fat: number };
      targetSnapshots: Array<{ dateKey: string; target: { calories: number } }>;
      meals: Array<{
        id: string;
        dateKey: string;
        mealType: string;
        items: Array<{ name: string }>;
        totalNutrition: { calories: number };
      }>;
    };

    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.exportedAt).toBe(today.toISOString());
    expect(parsed.dailyTarget).toEqual({
      calories: 1900,
      protein: 120,
      carbs: 220,
      fat: 65,
    });
    expect(parsed.targetSnapshots).toEqual([
      {
        dateKey: '2026-05-15',
        target: { calories: 1900, protein: 120, carbs: 220, fat: 65 },
      },
    ]);
    expect(parsed.meals).toHaveLength(1);
    const exportedMeal = parsed.meals[0];
    expect(exportedMeal).toBeDefined();
    expect(exportedMeal!.dateKey).toBe('2026-05-15');
    expect(exportedMeal!.mealType).toBe('午餐');
    expect(exportedMeal!.items[0]?.name).toBe('三文鱼沙拉');
    expect(exportedMeal!.totalNutrition.calories).toBe(520);
  });

  it('rejects corrupt or schema-invalid JSON backup files without modifying existing IndexedDB data', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 12, 0, 0); // 2026-05-15
    const { unmount } = render(<App now={() => today} />);

    await screen.findByRole('region', { name: '每日汇总' });

    // Log an existing meal so we can verify it remains untouched
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '番茄炒蛋');
    await user.type(within(card).getByLabelText('估算份量'), '1 盘');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '400');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '20');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '18');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '24');
    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));
    await screen.findByText('番茄炒蛋');

    // Switch to Settings -> Backup section
    await user.click(screen.getByRole('button', { name: '设置' }));
    const backupSection = await screen.findByRole('region', {
      name: '数据备份与恢复',
    });
    const fileInput = within(backupSection).getByLabelText('导入 JSON 备份');

    // 1. Corrupt JSON syntax
    const corruptFile = new File(['{ broken json'], 'corrupt.json', {
      type: 'application/json',
    });
    await user.upload(fileInput, corruptFile);
    expect(await within(backupSection).findByRole('alert')).toHaveTextContent(
      /JSON/
    );
    expect(
      within(backupSection).queryByRole('button', { name: '确认导入' })
    ).not.toBeInTheDocument();

    // 2. Unsupported schemaVersion
    const wrongVersionFile = new File(
      [
        JSON.stringify({
          schemaVersion: 99,
          exportedAt: '2026-05-15T00:00:00.000Z',
          dailyTarget: { calories: 1500, protein: 100, carbs: 150, fat: 50 },
          targetSnapshots: [],
          meals: [],
        }),
      ],
      'wrong-version.json',
      { type: 'application/json' }
    );
    await user.upload(fileInput, wrongVersionFile);
    expect(await within(backupSection).findByRole('alert')).toHaveTextContent(
      /版本|schemaVersion/
    );
    expect(
      within(backupSection).queryByRole('button', { name: '确认导入' })
    ).not.toBeInTheDocument();

    // 3. Invalid meal structure (invalid mealType and empty items)
    const invalidMealFile = new File(
      [
        JSON.stringify({
          schemaVersion: 1,
          exportedAt: '2026-05-15T00:00:00.000Z',
          dailyTarget: { calories: 1500, protein: 100, carbs: 150, fat: 50 },
          targetSnapshots: [],
          meals: [
            {
              id: 'bad-meal-1',
              dateKey: '2026-05-15',
              timestamp: '2026-05-15T04:00:00.000Z',
              mealType: '夜宵',
              items: [],
              totalNutrition: { calories: -10, protein: 0, carbs: 0, fat: 0 },
            },
          ],
        }),
      ],
      'invalid-meal.json',
      { type: 'application/json' }
    );
    await user.upload(fileInput, invalidMealFile);
    expect(await within(backupSection).findByRole('alert')).toBeInTheDocument();
    expect(
      within(backupSection).queryByRole('button', { name: '确认导入' })
    ).not.toBeInTheDocument();

    // Verify existing data is untouched in UI and after reload
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const summary = await screen.findByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent(/400\s*\/\s*2000\s*kcal/);
    expect(screen.getByText('番茄炒蛋')).toBeInTheDocument();

    unmount();
    render(<App now={() => today} />);
    const restoredSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(restoredSummary).toHaveTextContent(/400\s*\/\s*2000\s*kcal/);
    expect(screen.getByText('番茄炒蛋')).toBeInTheDocument();
  });

  it('shows backup summary and restores meals, dailyTarget, and targetSnapshots atomically in overwrite mode while preserving BYOK config', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 12, 0, 0); // 2026-05-15

    // Seed BYOK credentials to ensure overwrite restore does not wipe them
    const seedRepo = createIndexedDbRepository();
    await seedRepo.saveByokConfig({
      apiKey: 'sk-keep-after-overwrite',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    });
    seedRepo.close();

    const { unmount } = render(<App now={() => today} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Log an existing meal that should be replaced on overwrite
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '旧午餐便当');
    await user.type(within(card).getByLabelText('估算份量'), '1 份');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '900');
    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));
    await screen.findByText('旧午餐便当');

    // Switch to Settings -> upload valid backup
    await user.click(screen.getByRole('button', { name: '设置' }));
    const backupSection = await screen.findByRole('region', {
      name: '数据备份与恢复',
    });
    const fileInput = within(backupSection).getByLabelText('导入 JSON 备份');

    const backupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-05-15T10:00:00.000Z',
      dailyTarget: { calories: 1750, protein: 130, carbs: 190, fat: 55 },
      targetSnapshots: [
        {
          dateKey: '2026-05-14',
          target: { calories: 2100, protein: 120, carbs: 230, fat: 70 },
        },
        {
          dateKey: '2026-05-15',
          target: { calories: 1750, protein: 130, carbs: 190, fat: 55 },
        },
      ],
      meals: [
        {
          id: 'meal-backup-1',
          dateKey: '2026-05-14',
          timestamp: '2026-05-14T00:30:00.000Z',
          mealType: '早餐',
          items: [
            {
              id: 'item-1',
              name: '燕麦牛奶',
              portion: '1 碗',
              nutrition: { calories: 350, protein: 15, carbs: 50, fat: 9 },
            },
          ],
          totalNutrition: { calories: 350, protein: 15, carbs: 50, fat: 9 },
        },
        {
          id: 'meal-backup-2',
          dateKey: '2026-05-15',
          timestamp: '2026-05-15T10:30:00.000Z',
          mealType: '晚餐',
          items: [
            {
              id: 'item-2',
              name: '鸡胸肉意面',
              portion: '1 盘',
              nutrition: { calories: 650, protein: 45, carbs: 70, fat: 18 },
            },
          ],
          totalNutrition: { calories: 650, protein: 45, carbs: 70, fat: 18 },
        },
      ],
    };

    const backupFile = new File(
      [JSON.stringify(backupPayload)],
      'backup.json',
      { type: 'application/json' }
    );
    await user.upload(fileInput, backupFile);

    // Backup summary shows meal count and date range
    await within(backupSection).findByText('备份摘要');
    expect(backupSection).toHaveTextContent(/2\s*条/);
    expect(backupSection).toHaveTextContent(/2026-05-14/);
    expect(backupSection).toHaveTextContent(/2026-05-15/);

    // Select overwrite strategy and confirm restore
    await user.click(within(backupSection).getByLabelText(/覆盖现有数据/));
    await user.click(
      within(backupSection).getByRole('button', { name: '确认导入' })
    );

    expect(
      await within(backupSection).findByRole('status')
    ).toHaveTextContent(/恢复|导入/);

    // Settings daily target immediately reflects restored dailyTarget
    const targetSection = screen.getByRole('region', { name: '每日目标设置' });
    await waitFor(() => {
      expect(
        within(targetSection).getByLabelText('热量目标 (kcal)')
      ).toHaveValue('1750');
    });

    // Daily view for 2026-05-15 reflects overwritten meals and snapshot
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const todaySummary = await screen.findByRole('region', { name: '每日汇总' });
    expect(todaySummary).toHaveTextContent(/650\s*\/\s*1750\s*kcal/);
    expect(screen.getByText('鸡胸肉意面')).toBeInTheDocument();
    expect(screen.queryByText('旧午餐便当')).not.toBeInTheDocument();

    // Reload on historical date 2026-05-14: meal and historical target snapshot restored
    unmount();
    render(<App now={() => today} initialDateKey="2026-05-14" />);
    const historySummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(historySummary).toHaveTextContent(/350\s*\/\s*2100\s*kcal/);
    expect(screen.getByText('燕麦牛奶')).toBeInTheDocument();

    // Verify local BYOK config was preserved
    const verifyRepo = createIndexedDbRepository();
    const byok = await verifyRepo.getByokConfig();
    verifyRepo.close();
    expect(byok?.apiKey).toBe('sk-keep-after-overwrite');
  });

  it('merges non-conflicting meals and targetSnapshots by ID without overwriting existing local records or daily target', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 12, 0, 0); // 2026-05-15

    // Seed an existing local meal with a known ID and a customized daily target
    const seedRepo = createIndexedDbRepository();
    await seedRepo.saveDailyTarget(
      { calories: 1850, protein: 125, carbs: 200, fat: 60 },
      '2026-05-15'
    );
    await seedRepo.saveMeal({
      id: 'meal-shared-id',
      dateKey: '2026-05-15',
      timestamp: '2026-05-15T04:00:00.000Z',
      mealType: '午餐',
      items: [
        {
          id: 'local-item-1',
          name: '本地原版牛肉面',
          portion: '1 碗',
          nutrition: { calories: 600, protein: 30, carbs: 80, fat: 16 },
        },
      ],
      totalNutrition: { calories: 600, protein: 30, carbs: 80, fat: 16 },
    });
    seedRepo.close();

    const { unmount } = render(<App now={() => today} />);
    const initialSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(initialSummary).toHaveTextContent(/600\s*\/\s*1850\s*kcal/);
    expect(screen.getByText('本地原版牛肉面')).toBeInTheDocument();

    // Switch to Settings -> upload backup with one duplicate ID and two new meals
    await user.click(screen.getByRole('button', { name: '设置' }));
    const backupSection = await screen.findByRole('region', {
      name: '数据备份与恢复',
    });
    const fileInput = within(backupSection).getByLabelText('导入 JSON 备份');

    const backupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-05-15T11:00:00.000Z',
      dailyTarget: { calories: 2500, protein: 160, carbs: 280, fat: 80 },
      targetSnapshots: [
        {
          dateKey: '2026-05-14',
          target: { calories: 2200, protein: 140, carbs: 240, fat: 70 },
        },
        {
          dateKey: '2026-05-15',
          target: { calories: 2500, protein: 160, carbs: 280, fat: 80 },
        },
      ],
      meals: [
        {
          id: 'meal-shared-id',
          dateKey: '2026-05-15',
          timestamp: '2026-05-15T04:00:00.000Z',
          mealType: '午餐',
          items: [
            {
              id: 'backup-dup-item',
              name: '备份冲突牛肉面',
              portion: '1 大碗',
              nutrition: { calories: 999, protein: 40, carbs: 120, fat: 30 },
            },
          ],
          totalNutrition: { calories: 999, protein: 40, carbs: 120, fat: 30 },
        },
        {
          id: 'meal-new-today',
          dateKey: '2026-05-15',
          timestamp: '2026-05-15T08:00:00.000Z',
          mealType: '加餐',
          items: [
            {
              id: 'item-snack',
              name: '香蕉酸奶',
              portion: '1 杯',
              nutrition: { calories: 250, protein: 10, carbs: 35, fat: 7 },
            },
          ],
          totalNutrition: { calories: 250, protein: 10, carbs: 35, fat: 7 },
        },
        {
          id: 'meal-new-past',
          dateKey: '2026-05-14',
          timestamp: '2026-05-14T00:30:00.000Z',
          mealType: '早餐',
          items: [
            {
              id: 'item-past',
              name: '全麦吐司',
              portion: '2 片',
              nutrition: { calories: 300, protein: 12, carbs: 48, fat: 6 },
            },
          ],
          totalNutrition: { calories: 300, protein: 12, carbs: 48, fat: 6 },
        },
      ],
    };

    const backupFile = new File(
      [JSON.stringify(backupPayload)],
      'merge-backup.json',
      { type: 'application/json' }
    );
    await user.upload(fileInput, backupFile);

    await within(backupSection).findByText('备份摘要');
    expect(backupSection).toHaveTextContent(/3\s*条/);
    expect(backupSection).toHaveTextContent(/2026-05-14\s*至\s*2026-05-15/);

    // Select merge strategy and confirm restore
    await user.click(within(backupSection).getByLabelText(/按 ID 合并/));
    await user.click(
      within(backupSection).getByRole('button', { name: '确认导入' })
    );

    expect(
      await within(backupSection).findByRole('status')
    ).toHaveTextContent(/合并/);

    // Local daily target (1850) is preserved
    const targetSection = screen.getByRole('region', { name: '每日目标设置' });
    expect(
      within(targetSection).getByLabelText('热量目标 (kcal)')
    ).toHaveValue('1850');

    // Today's daily view shows merged meals (600 + 250 = 850 kcal) and skips duplicate ID
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const mergedSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(mergedSummary).toHaveTextContent(/850\s*\/\s*1850\s*kcal/);
    expect(screen.getByText('本地原版牛肉面')).toBeInTheDocument();
    expect(screen.getByText('香蕉酸奶')).toBeInTheDocument();
    expect(screen.queryByText('备份冲突牛肉面')).not.toBeInTheDocument();

    // Reload on 2026-05-14: new historical meal and snapshot were merged in
    unmount();
    render(<App now={() => today} initialDateKey="2026-05-14" />);
    const pastSummary = await screen.findByRole('region', { name: '每日汇总' });
    expect(pastSummary).toHaveTextContent(/300\s*\/\s*2200\s*kcal/);
    expect(screen.getByText('全麦吐司')).toBeInTheDocument();
  });

  it('restores dailyTarget from backup in merge mode on a fresh device where dailyTarget was never explicitly saved', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 12, 0, 0); // 2026-05-15
    const dbName = `fresh-device-merge-${Date.now()}`;

    // Mount App normally on a fresh device (do NOT explicitly save a daily target)
    const { unmount } = render(<App now={() => today} dbName={dbName} />);
    const initialSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    // Default daily target (2000 kcal) is displayed before import
    expect(initialSummary).toHaveTextContent(/0\s*\/\s*2000\s*kcal/);

    // Go to Settings and import a backup in merge mode with custom dailyTarget (1750 kcal)
    await user.click(screen.getByRole('button', { name: '设置' }));
    const backupSection = await screen.findByRole('region', {
      name: '数据备份与恢复',
    });
    const fileInput = within(backupSection).getByLabelText('导入 JSON 备份');

    const backupPayload = {
      schemaVersion: 1,
      exportedAt: '2026-05-15T10:00:00.000Z',
      dailyTarget: { calories: 1750, protein: 135, carbs: 180, fat: 55 },
      targetSnapshots: [
        {
          dateKey: '2026-05-14',
          target: { calories: 1900, protein: 120, carbs: 210, fat: 60 },
        },
      ],
      meals: [
        {
          id: 'meal-fresh-merge-1',
          dateKey: '2026-05-14',
          timestamp: '2026-05-14T04:00:00.000Z',
          mealType: '午餐',
          items: [
            {
              id: 'item-fresh-1',
              name: '照烧鸡腿饭',
              portion: '1 份',
              nutrition: { calories: 640, protein: 35, carbs: 78, fat: 20 },
            },
          ],
          totalNutrition: { calories: 640, protein: 35, carbs: 78, fat: 20 },
        },
      ],
    };

    const backupFile = new File(
      [JSON.stringify(backupPayload)],
      'fresh-merge-backup.json',
      { type: 'application/json' }
    );
    await user.upload(fileInput, backupFile);

    await within(backupSection).findByText('备份摘要');
    await user.click(within(backupSection).getByLabelText(/按 ID 合并/));
    await user.click(
      within(backupSection).getByRole('button', { name: '确认导入' })
    );
    expect(
      await within(backupSection).findByRole('status')
    ).toHaveTextContent(/合并/);

    // Daily target in Settings reflects the restored 1750 kcal target
    const targetSection = screen.getByRole('region', { name: '每日目标设置' });
    await waitFor(() => {
      expect(
        within(targetSection).getByLabelText('热量目标 (kcal)')
      ).toHaveValue('1750');
    });

    // Today's Daily Summary uses the restored dailyTarget (1750 kcal) and persists across reload
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const updatedSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(updatedSummary).toHaveTextContent(/0\s*\/\s*1750\s*kcal/);

    unmount();
    render(<App now={() => today} dbName={dbName} />);
    const reloadedSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(reloadedSummary).toHaveTextContent(/0\s*\/\s*1750\s*kcal/);
  });
});
