import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './ui/App';

describe('Daily target settings and target snapshot preservation (PWA + IndexedDB)', () => {
  it('allows viewing and updating daily target in settings, updates today summary immediately, and persists across reload', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 9, 0, 0); // 2026-05-15
    const { unmount } = render(<App now={() => today} />);

    await screen.findByRole('region', { name: '每日汇总' });

    // Switch to Settings view
    await user.click(screen.getByRole('button', { name: '设置' }));

    const targetSection = await screen.findByRole('region', {
      name: '每日目标设置',
    });

    const caloriesInput = within(targetSection).getByLabelText('热量目标 (kcal)');
    const proteinInput = within(targetSection).getByLabelText('蛋白质目标 (g)');
    const carbsInput = within(targetSection).getByLabelText('碳水化合物目标 (g)');
    const fatInput = within(targetSection).getByLabelText('脂肪目标 (g)');

    // Default values are populated
    expect(caloriesInput).toHaveValue('2000');
    expect(proteinInput).toHaveValue('120');
    expect(carbsInput).toHaveValue('220');
    expect(fatInput).toHaveValue('65');

    // Update daily target
    await user.clear(caloriesInput);
    await user.type(caloriesInput, '1800');
    await user.clear(proteinInput);
    await user.type(proteinInput, '140.5');
    await user.clear(carbsInput);
    await user.type(carbsInput, '180');
    await user.clear(fatInput);
    await user.type(fatInput, '55.5');

    await user.click(
      within(targetSection).getByRole('button', { name: '保存每日目标' })
    );

    expect(
      await within(targetSection).findByRole('status')
    ).toHaveTextContent(/已保存/);

    // Switch back to daily view and verify today's summary updated immediately
    await user.click(screen.getByRole('button', { name: '每日记录' }));

    const summarySection = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(summarySection).toHaveTextContent(/0\s*\/\s*1800\s*kcal/);
    expect(summarySection).toHaveTextContent(/剩余\s*1800\s*kcal/);
    expect(summarySection).toHaveTextContent(/0\s*\/\s*140\.5\s*g/);
    expect(summarySection).toHaveTextContent(/0\s*\/\s*180\s*g/);
    expect(summarySection).toHaveTextContent(/0\s*\/\s*55\.5\s*g/);

    // Reload app and verify persistence from IndexedDB
    unmount();
    render(<App now={() => today} />);

    const restoredSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(restoredSummary).toHaveTextContent(/0\s*\/\s*1800\s*kcal/);
    expect(restoredSummary).toHaveTextContent(/0\s*\/\s*140\.5\s*g/);
    expect(restoredSummary).toHaveTextContent(/0\s*\/\s*180\s*g/);
    expect(restoredSummary).toHaveTextContent(/0\s*\/\s*55\.5\s*g/);
  });

  it('rejects empty, negative, and non-numeric daily target inputs with clear validation errors without overwriting saved target', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 9, 0, 0);
    render(<App now={() => today} />);

    await screen.findByRole('region', { name: '每日汇总' });
    await user.click(screen.getByRole('button', { name: '设置' }));

    const targetSection = await screen.findByRole('region', {
      name: '每日目标设置',
    });

    const caloriesInput = within(targetSection).getByLabelText('热量目标 (kcal)');
    const proteinInput = within(targetSection).getByLabelText('蛋白质目标 (g)');
    const carbsInput = within(targetSection).getByLabelText('碳水化合物目标 (g)');
    const saveButton = within(targetSection).getByRole('button', {
      name: '保存每日目标',
    });

    // 1. Empty value
    await user.clear(caloriesInput);
    await user.click(saveButton);
    expect(within(targetSection).getByRole('alert')).toHaveTextContent(/热量/);
    expect(within(targetSection).queryByRole('status')).not.toBeInTheDocument();

    // 2. Negative number
    await user.type(caloriesInput, '2000');
    await user.clear(proteinInput);
    await user.type(proteinInput, '-10');
    await user.click(saveButton);
    expect(within(targetSection).getByRole('alert')).toHaveTextContent(/蛋白质/);
    expect(within(targetSection).queryByRole('status')).not.toBeInTheDocument();

    // 3. Non-numeric input
    await user.clear(proteinInput);
    await user.type(proteinInput, '120');
    await user.clear(carbsInput);
    await user.type(carbsInput, 'abc');
    await user.click(saveButton);
    expect(within(targetSection).getByRole('alert')).toHaveTextContent(
      /碳水化合物/
    );
    expect(within(targetSection).queryByRole('status')).not.toBeInTheDocument();

    // Verify daily summary still has the original 2000 kcal / 120g / 220g target
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const summarySection = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(summarySection).toHaveTextContent(/0\s*\/\s*2000\s*kcal/);
    expect(summarySection).toHaveTextContent(/0\s*\/\s*120\s*g/);
    expect(summarySection).toHaveTextContent(/0\s*\/\s*220\s*g/);
  });

  it('updates today target snapshot when daily target changes after logging a meal on the same day', async () => {
    const user = userEvent.setup();
    const today = new Date(2026, 4, 15, 12, 30, 0); // 2026-05-15
    const { unmount } = render(<App now={() => today} />);

    await screen.findByRole('region', { name: '每日汇总' });

    // Log a 1700 kcal meal under default 2000 kcal target (solidifies today's snapshot)
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '烤肉套餐');
    await user.type(within(card).getByLabelText('估算份量'), '1 份');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '1700');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '90');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '150');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '60');
    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    const summaryBefore = await screen.findByRole('region', { name: '每日汇总' });
    expect(summaryBefore).toHaveTextContent(/1700\s*\/\s*2000\s*kcal/);
    expect(summaryBefore).toHaveTextContent(/剩余\s*300\s*kcal/);

    // Lower today's daily target to 1500 kcal in Settings
    await user.click(screen.getByRole('button', { name: '设置' }));
    const targetSection = await screen.findByRole('region', {
      name: '每日目标设置',
    });
    const caloriesInput = within(targetSection).getByLabelText('热量目标 (kcal)');
    await user.clear(caloriesInput);
    await user.type(caloriesInput, '1500');
    await user.click(
      within(targetSection).getByRole('button', { name: '保存每日目标' })
    );
    await within(targetSection).findByRole('status');

    // Return to daily view: today's summary must now show exceeded by 200 kcal
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const summaryAfter = await screen.findByRole('region', { name: '每日汇总' });
    expect(summaryAfter).toHaveTextContent(/1700\s*\/\s*1500\s*kcal/);
    expect(summaryAfter).toHaveTextContent(/超出\s*200\s*kcal/);

    // Reload today: updated snapshot for today persists
    unmount();
    render(<App now={() => today} />);
    const restoredSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(restoredSummary).toHaveTextContent(/1700\s*\/\s*1500\s*kcal/);
    expect(restoredSummary).toHaveTextContent(/超出\s*200\s*kcal/);
  });

  it('preserves past dates solidified target snapshots when daily target changes on a later day', async () => {
    const user = userEvent.setup();
    const day1 = new Date(2026, 4, 15, 13, 0, 0); // 2026-05-15
    const day2 = new Date(2026, 4, 16, 10, 0, 0); // 2026-05-16
    const day3 = new Date(2026, 4, 17, 10, 0, 0); // 2026-05-17

    // Day 1: log an 1800 kcal meal under default 2000 kcal target (solidifies 2026-05-15 snapshot)
    const { unmount: unmountDay1 } = render(<App now={() => day1} />);
    await screen.findByRole('region', { name: '每日汇总' });

    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '鸡胸肉能量碗');
    await user.type(within(card).getByLabelText('估算份量'), '1 份');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '1800');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '100');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '160');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '50');
    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    const day1Summary = await screen.findByRole('region', { name: '每日汇总' });
    expect(day1Summary).toHaveTextContent(/1800\s*\/\s*2000\s*kcal/);
    expect(day1Summary).toHaveTextContent(/剩余\s*200\s*kcal/);
    unmountDay1();

    // Day 2: update daily target to 1500 kcal / 100g P / 150g C / 50g F
    const { unmount: unmountDay2 } = render(<App now={() => day2} />);
    await screen.findByRole('region', { name: '每日汇总' });

    await user.click(screen.getByRole('button', { name: '设置' }));
    const targetSection = await screen.findByRole('region', {
      name: '每日目标设置',
    });
    const caloriesInput = within(targetSection).getByLabelText('热量目标 (kcal)');
    const proteinInput = within(targetSection).getByLabelText('蛋白质目标 (g)');
    const carbsInput = within(targetSection).getByLabelText('碳水化合物目标 (g)');
    const fatInput = within(targetSection).getByLabelText('脂肪目标 (g)');

    await user.clear(caloriesInput);
    await user.type(caloriesInput, '1500');
    await user.clear(proteinInput);
    await user.type(proteinInput, '100');
    await user.clear(carbsInput);
    await user.type(carbsInput, '150');
    await user.clear(fatInput);
    await user.type(fatInput, '50');
    await user.click(
      within(targetSection).getByRole('button', { name: '保存每日目标' })
    );
    await within(targetSection).findByRole('status');

    // Day 2 summary uses the new 1500 kcal target
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const day2Summary = await screen.findByRole('region', { name: '每日汇总' });
    expect(day2Summary).toHaveTextContent(/0\s*\/\s*1500\s*kcal/);
    expect(day2Summary).toHaveTextContent(/剩余\s*1500\s*kcal/);
    expect(day2Summary).toHaveTextContent(/0\s*\/\s*100\s*g/);
    expect(day2Summary).toHaveTextContent(/0\s*\/\s*150\s*g/);
    expect(day2Summary).toHaveTextContent(/0\s*\/\s*50\s*g/);
    unmountDay2();

    // View historical Day 1 while today is Day 2: must still use Day 1's solidified 2000 kcal snapshot
    const { unmount: unmountHistorical } = render(
      <App now={() => day2} initialDateKey="2026-05-15" />
    );
    const historicalDay1Summary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(screen.getByText('2026-05-15')).toBeInTheDocument();
    expect(historicalDay1Summary).toHaveTextContent(/1800\s*\/\s*2000\s*kcal/);
    expect(historicalDay1Summary).toHaveTextContent(/剩余\s*200\s*kcal/);
    expect(historicalDay1Summary).toHaveTextContent(/100\s*\/\s*120\s*g/);
    expect(historicalDay1Summary).toHaveTextContent(/160\s*\/\s*220\s*g/);
    expect(historicalDay1Summary).toHaveTextContent(/50\s*\/\s*65\s*g/);

    // Even if user changes daily target to 1400 kcal while viewing Day 1, Day 1 stays 2000 kcal
    await user.click(screen.getByRole('button', { name: '设置' }));
    const historicalSettings = await screen.findByRole('region', {
      name: '每日目标设置',
    });
    const histCalInput =
      within(historicalSettings).getByLabelText('热量目标 (kcal)');
    expect(histCalInput).toHaveValue('1500');
    await user.clear(histCalInput);
    await user.type(histCalInput, '1400');
    await user.click(
      within(historicalSettings).getByRole('button', { name: '保存每日目标' })
    );
    await within(historicalSettings).findByRole('status');

    await user.click(screen.getByRole('button', { name: '每日记录' }));
    const day1AfterSecondEdit = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(day1AfterSecondEdit).toHaveTextContent(/1800\s*\/\s*2000\s*kcal/);
    expect(day1AfterSecondEdit).toHaveTextContent(/剩余\s*200\s*kcal/);
    unmountHistorical();

    // Day 2 reflects the latest 1400 kcal target (today's snapshot was updated)
    const { unmount: unmountDay2Check } = render(<App now={() => day2} />);
    const day2UpdatedSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(day2UpdatedSummary).toHaveTextContent(/0\s*\/\s*1400\s*kcal/);
    unmountDay2Check();

    // Future Day 3 also inherits the latest 1400 kcal daily target
    render(<App now={() => day3} />);
    const day3Summary = await screen.findByRole('region', { name: '每日汇总' });
    expect(day3Summary).toHaveTextContent(/0\s*\/\s*1400\s*kcal/);
  });
});
