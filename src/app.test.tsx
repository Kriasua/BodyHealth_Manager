import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './ui/App';

describe('Manual meal logging and daily summary (PWA + IndexedDB)', () => {
  it('initializes default daily target and shows daily summary on first open', async () => {
    const fixedNow = new Date(2026, 4, 15, 8, 30, 0); // 2026-05-15 08:30 local
    render(<App now={() => fixedNow} />);

    // Daily summary heading and date
    const summarySection = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(screen.getByText('2026-05-15')).toBeInTheDocument();

    // Default daily target: 2000 kcal, protein 120g, carbs 220g, fat 65g
    expect(summarySection).toHaveTextContent(/0\s*\/\s*2000\s*kcal/);
    expect(summarySection).toHaveTextContent(/剩余\s*2000\s*kcal/);

    expect(screen.getByText('蛋白质')).toBeInTheDocument();
    expect(summarySection).toHaveTextContent(/0\s*\/\s*120\s*g/);

    expect(screen.getByText('碳水化合物')).toBeInTheDocument();
    expect(summarySection).toHaveTextContent(/0\s*\/\s*220\s*g/);

    expect(screen.getByText('脂肪')).toBeInTheDocument();
    expect(summarySection).toHaveTextContent(/0\s*\/\s*65\s*g/);
  });

  it('creates a blank recognition draft, supports adding/editing/deleting food items with live total nutrition preview, and recommends meal type by local time', async () => {
    const user = userEvent.setup();
    const lunchTime = new Date(2026, 4, 15, 12, 15, 0); // 12:15 -> 午餐
    render(<App now={() => lunchTime} />);

    await screen.findByRole('region', { name: '每日汇总' });

    // Open blank recognition draft
    await user.click(screen.getByRole('button', { name: '手动记录' }));

    const draftDialog = screen.getByRole('dialog', { name: '识别草稿' });

    // Recommended meal type based on 12:15 local time is 午餐
    const lunchRadio = within(draftDialog).getByRole('radio', { name: '午餐' });
    expect(lunchRadio).toBeChecked();

    // User can switch meal type to any of 早餐/午餐/晚餐/加餐
    await user.click(within(draftDialog).getByRole('radio', { name: '加餐' }));
    expect(within(draftDialog).getByRole('radio', { name: '加餐' })).toBeChecked();
    await user.click(within(draftDialog).getByRole('radio', { name: '午餐' }));
    expect(lunchRadio).toBeChecked();

    // Fill first food item
    const itemCards = within(draftDialog).getAllByRole('group', {
      name: /食物明细/,
    });
    expect(itemCards).toHaveLength(1);

    await user.type(within(itemCards[0]!).getByLabelText('食物名称'), '鸡胸肉');
    await user.type(within(itemCards[0]!).getByLabelText('估算份量'), '150g');
    await user.clear(within(itemCards[0]!).getByLabelText('热量 (kcal)'));
    await user.type(within(itemCards[0]!).getByLabelText('热量 (kcal)'), '248');
    await user.clear(within(itemCards[0]!).getByLabelText('蛋白质 (g)'));
    await user.type(within(itemCards[0]!).getByLabelText('蛋白质 (g)'), '46.5');
    await user.clear(within(itemCards[0]!).getByLabelText('碳水化合物 (g)'));
    await user.type(within(itemCards[0]!).getByLabelText('碳水化合物 (g)'), '0');
    await user.clear(within(itemCards[0]!).getByLabelText('脂肪 (g)'));
    await user.type(within(itemCards[0]!).getByLabelText('脂肪 (g)'), '5.4');

    // Add second food item
    await user.click(
      within(draftDialog).getByRole('button', { name: '添加食物明细' })
    );
    let updatedCards = within(draftDialog).getAllByRole('group', {
      name: /食物明细/,
    });
    expect(updatedCards).toHaveLength(2);

    await user.type(within(updatedCards[1]!).getByLabelText('食物名称'), '米饭');
    await user.type(within(updatedCards[1]!).getByLabelText('估算份量'), '1 碗');
    await user.clear(within(updatedCards[1]!).getByLabelText('热量 (kcal)'));
    await user.type(within(updatedCards[1]!).getByLabelText('热量 (kcal)'), '232');
    await user.clear(within(updatedCards[1]!).getByLabelText('蛋白质 (g)'));
    await user.type(within(updatedCards[1]!).getByLabelText('蛋白质 (g)'), '4.3');
    await user.clear(within(updatedCards[1]!).getByLabelText('碳水化合物 (g)'));
    await user.type(within(updatedCards[1]!).getByLabelText('碳水化合物 (g)'), '51.2');
    await user.clear(within(updatedCards[1]!).getByLabelText('脂肪 (g)'));
    await user.type(within(updatedCards[1]!).getByLabelText('脂肪 (g)'), '0.6');

    // Live total preview: 248+232=480 kcal, P 50.8g, C 51.2g, F 6g
    const totalPreview = within(draftDialog).getByRole('region', {
      name: '总营养成分',
    });
    expect(totalPreview).toHaveTextContent(/480\s*kcal/);
    expect(totalPreview).toHaveTextContent(/蛋白质\s*50\.8\s*g/);
    expect(totalPreview).toHaveTextContent(/碳水化合物\s*51\.2\s*g/);
    expect(totalPreview).toHaveTextContent(/脂肪\s*6\s*g/);

    // Delete second item and verify live total updates back to first item only
    await user.click(
      within(updatedCards[1]!).getByRole('button', { name: '删除' })
    );
    updatedCards = within(draftDialog).getAllByRole('group', {
      name: /食物明细/,
    });
    expect(updatedCards).toHaveLength(1);
    expect(totalPreview).toHaveTextContent(/248\s*kcal/);
    expect(totalPreview).toHaveTextContent(/蛋白质\s*46\.5\s*g/);
  });

  it('persists confirmed meals grouped by meal type and accumulates daily summary including exceeded calories', async () => {
    const user = userEvent.setup();
    const breakfastTime = new Date(2026, 4, 15, 8, 10, 0); // 08:10 -> 早餐
    render(<App now={() => breakfastTime} />);

    await screen.findByRole('region', { name: '每日汇总' });

    // Record breakfast meal (600 kcal)
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    let dialog = screen.getByRole('dialog', { name: '识别草稿' });
    expect(within(dialog).getByRole('radio', { name: '早餐' })).toBeChecked();

    let card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '燕麦牛奶');
    await user.type(within(card).getByLabelText('估算份量'), '1 碗');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '600');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '24.5');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '82');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '16.5');

    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));

    // Dialog closes, meal appears under 早餐 section, daily summary updates
    expect(
      screen.queryByRole('dialog', { name: '识别草稿' })
    ).not.toBeInTheDocument();

    const breakfastGroup = await screen.findByRole('region', { name: '早餐' });
    expect(breakfastGroup).toHaveTextContent('燕麦牛奶');
    expect(breakfastGroup).toHaveTextContent(/600\s*kcal/);

    const summarySection = screen.getByRole('region', { name: '每日汇总' });
    expect(summarySection).toHaveTextContent(/600\s*\/\s*2000\s*kcal/);
    expect(summarySection).toHaveTextContent(/剩余\s*1400\s*kcal/);
    expect(summarySection).toHaveTextContent(/24\.5\s*\/\s*120\s*g/);
    expect(summarySection).toHaveTextContent(/82\s*\/\s*220\s*g/);
    expect(summarySection).toHaveTextContent(/16\.5\s*\/\s*65\s*g/);

    // Record dinner meal (1650 kcal) to exceed 2000 kcal target by 250 kcal
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    dialog = screen.getByRole('dialog', { name: '识别草稿' });
    await user.click(within(dialog).getByRole('radio', { name: '晚餐' }));

    card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '牛肉火锅');
    await user.type(within(card).getByLabelText('估算份量'), '1 锅');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '1650');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '95.5');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '60');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '52');

    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));

    const dinnerGroup = await screen.findByRole('region', { name: '晚餐' });
    expect(dinnerGroup).toHaveTextContent('牛肉火锅');
    expect(dinnerGroup).toHaveTextContent(/1650\s*kcal/);

    expect(summarySection).toHaveTextContent(/2250\s*\/\s*2000\s*kcal/);
    expect(summarySection).toHaveTextContent(/超出\s*250\s*kcal/);
    expect(summarySection).toHaveTextContent(/120\s*\/\s*120\s*g/);
  });

  it('restores meals and daily summary from IndexedDB after reload and partitions dates strictly by local timezone', async () => {
    const user = userEvent.setup();
    // Late-night local time (23:45 on 2026-05-15 local)
    const lateNight = new Date(2026, 4, 15, 23, 45, 0);
    const { unmount } = render(<App now={() => lateNight} />);

    await screen.findByRole('region', { name: '每日汇总' });
    expect(screen.getByText('2026-05-15')).toBeInTheDocument();

    // Log a late-night snack (加餐 recommended at 23:45)
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    expect(within(dialog).getByRole('radio', { name: '加餐' })).toBeChecked();

    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '无糖酸奶');
    await user.type(within(card).getByLabelText('估算份量'), '1 杯');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '150');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '10');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '12');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '6.5');

    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));
    await screen.findByRole('region', { name: '加餐' });

    // Simulate full page reload on the same local date
    unmount();
    const { unmount: unmountReloaded } = render(<App now={() => lateNight} />);

    const restoredSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(restoredSummary).toHaveTextContent(/150\s*\/\s*2000\s*kcal/);
    expect(restoredSummary).toHaveTextContent(/剩余\s*1850\s*kcal/);
    expect(restoredSummary).toHaveTextContent(/10\s*\/\s*120\s*g/);

    const restoredSnackGroup = await screen.findByRole('region', {
      name: '加餐',
    });
    expect(restoredSnackGroup).toHaveTextContent('无糖酸奶');
    expect(restoredSnackGroup).toHaveTextContent(/150\s*kcal/);

    // Reopen on the next local calendar day (00:10 on 2026-05-16 local) -> clean slate
    unmountReloaded();
    const nextDayEarlyMorning = new Date(2026, 4, 16, 0, 10, 0);
    render(<App now={() => nextDayEarlyMorning} />);

    const nextDaySummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(screen.getByText('2026-05-16')).toBeInTheDocument();
    expect(nextDaySummary).toHaveTextContent(/0\s*\/\s*2000\s*kcal/);
    expect(
      screen.queryByRole('region', { name: '加餐' })
    ).not.toBeInTheDocument();
  });

  it('prevents confirming a recognition draft with no named food items', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 18, 30, 0); // 18:30 -> 晚餐
    render(<App now={() => fixedNow} />);

    await screen.findByRole('region', { name: '每日汇总' });
    await user.click(screen.getByRole('button', { name: '手动记录' }));

    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    expect(within(dialog).getByRole('radio', { name: '晚餐' })).toBeChecked();

    // Submit without filling food name
    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));

    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      /食物名称/
    );
    expect(
      screen.getByRole('dialog', { name: '识别草稿' })
    ).toBeInTheDocument();
  });
});
