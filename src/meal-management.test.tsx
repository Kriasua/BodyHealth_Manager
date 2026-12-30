import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createIndexedDbRepository } from './storage/db';
import { App } from './ui/App';

async function logManualMeal(
  user: ReturnType<typeof userEvent.setup>,
  options: {
    mealType: '早餐' | '午餐' | '晚餐' | '加餐';
    items: Array<{
      name: string;
      portion: string;
      calories: string;
      protein: string;
      carbs: string;
      fat: string;
    }>;
  }
) {
  await user.click(screen.getByRole('button', { name: '手动记录' }));
  const dialog = screen.getByRole('dialog', { name: '识别草稿' });
  await user.click(within(dialog).getByRole('radio', { name: options.mealType }));

  for (let i = 0; i < options.items.length; i += 1) {
    if (i > 0) {
      await user.click(
        within(dialog).getByRole('button', { name: '添加食物明细' })
      );
    }
    const cards = within(dialog).getAllByRole('group', { name: /食物明细/ });
    const card = cards[i]!;
    const item = options.items[i]!;

    await user.type(within(card).getByLabelText('食物名称'), item.name);
    await user.type(within(card).getByLabelText('估算份量'), item.portion);
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), item.calories);
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), item.protein);
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), item.carbs);
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), item.fat);
  }

  await user.click(within(dialog).getByRole('button', { name: '确认入账' }));
  await screen.findByRole('region', { name: options.mealType });
}

describe('Meal management and date navigation (PWA + IndexedDB)', () => {
  it('navigates between dates using previous/next buttons and date picker, showing each day summary and meals', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 8, 30, 0); // 2026-05-15 08:30
    render(<App now={() => fixedNow} />);

    await screen.findByRole('region', { name: '每日汇总' });
    expect(screen.getByText('2026-05-15')).toBeInTheDocument();

    // Log a breakfast meal on 2026-05-15
    await logManualMeal(user, {
      mealType: '早餐',
      items: [
        {
          name: '燕麦粥',
          portion: '1 碗',
          calories: '350',
          protein: '12',
          carbs: '58',
          fat: '7',
        },
      ],
    });

    const summary = screen.getByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent(/350\s*\/\s*2000\s*kcal/);

    // Switch to previous day (2026-05-14)
    await user.click(screen.getByRole('button', { name: '前一天' }));
    expect(await screen.findByText('2026-05-14')).toBeInTheDocument();

    const prevSummary = await screen.findByRole('region', { name: '每日汇总' });
    expect(prevSummary).toHaveTextContent(/0\s*\/\s*2000\s*kcal/);
    expect(
      screen.queryByRole('region', { name: '早餐' })
    ).not.toBeInTheDocument();

    // Log a dinner meal on 2026-05-14
    await logManualMeal(user, {
      mealType: '晚餐',
      items: [
        {
          name: '烤三文鱼',
          portion: '200g',
          calories: '520',
          protein: '42',
          carbs: '10',
          fat: '34',
        },
      ],
    });

    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /520\s*\/\s*2000\s*kcal/
    );
    expect(screen.getByRole('region', { name: '晚餐' })).toHaveTextContent(
      '烤三文鱼'
    );

    // Switch to next day (2026-05-15)
    await user.click(screen.getByRole('button', { name: '后一天' }));
    expect(await screen.findByText('2026-05-15')).toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: '早餐' })
    ).toHaveTextContent('燕麦粥');
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /350\s*\/\s*2000\s*kcal/
    );

    // Jump directly to 2026-05-14 via date picker
    const dateInput = screen.getByLabelText('选择日期');
    fireEvent.change(dateInput, { target: { value: '2026-05-14' } });

    expect(await screen.findByText('2026-05-14')).toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: '晚餐' })
    ).toHaveTextContent('烤三文鱼');
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /520\s*\/\s*2000\s*kcal/
    );
  });

  it('opens meal detail view showing meal type, date/time, full food items, total nutrition, and thumbnail when present', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 12, 30, 0); // 2026-05-15 12:30

    // Seed a meal with a thumbnail in IndexedDB to verify thumbnail rendering in list and detail view
    const repo = createIndexedDbRepository();
    await repo.saveMeal({
      id: 'meal-with-thumb',
      dateKey: '2026-05-15',
      timestamp: fixedNow.toISOString(),
      mealType: '午餐',
      items: [
        {
          id: 'item-1',
          name: '鸡胸肉',
          portion: '150g',
          nutrition: { calories: 248, protein: 46.5, carbs: 0, fat: 5.4 },
        },
        {
          id: 'item-2',
          name: '西兰花',
          portion: '100g',
          nutrition: { calories: 34, protein: 2.8, carbs: 6.6, fat: 0.4 },
        },
      ],
      totalNutrition: { calories: 282, protein: 49.3, carbs: 6.6, fat: 5.8 },
      thumbnailDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    });
    repo.close();

    render(<App now={() => fixedNow} />);

    const lunchGroup = await screen.findByRole('region', { name: '午餐' });
    const mealButton = within(lunchGroup).getByRole('button', {
      name: /鸡胸肉、西兰花/,
    });
    expect(within(mealButton).getByRole('img', { name: '餐食缩略图' })).toHaveAttribute(
      'src',
      'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    );

    await user.click(mealButton);

    const detailDialog = screen.getByRole('dialog', { name: '餐食详情' });
    expect(detailDialog).toHaveTextContent('午餐');
    expect(detailDialog).toHaveTextContent('2026-05-15');
    expect(detailDialog).toHaveTextContent('12:30');

    expect(
      within(detailDialog).getByRole('img', { name: '餐食缩略图' })
    ).toHaveAttribute('src', 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');

    // Full food items list
    expect(detailDialog).toHaveTextContent('鸡胸肉');
    expect(detailDialog).toHaveTextContent('150g');
    expect(detailDialog).toHaveTextContent(/248\s*kcal/);
    expect(detailDialog).toHaveTextContent('西兰花');
    expect(detailDialog).toHaveTextContent('100g');
    expect(detailDialog).toHaveTextContent(/34\s*kcal/);

    // Total nutrition
    const totalSection = within(detailDialog).getByRole('region', {
      name: '总营养成分',
    });
    expect(totalSection).toHaveTextContent(/282\s*kcal/);
    expect(totalSection).toHaveTextContent(/蛋白质\s*49\.3\s*g/);
    expect(totalSection).toHaveTextContent(/碳水化合物\s*6\.6\s*g/);
    expect(totalSection).toHaveTextContent(/脂肪\s*5\.8\s*g/);

    // Close detail dialog
    await user.click(within(detailDialog).getByRole('button', { name: '关闭' }));
    expect(
      screen.queryByRole('dialog', { name: '餐食详情' })
    ).not.toBeInTheDocument();
  });

  it('edits an existing meal (mealType, time, add/edit/delete food items), recalculates nutrition and daily summary, and persists across reload', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 12, 0, 0); // 2026-05-15 12:00
    const { unmount } = render(<App now={() => fixedNow} />);

    await screen.findByRole('region', { name: '每日汇总' });

    await logManualMeal(user, {
      mealType: '午餐',
      items: [
        {
          name: '鸡胸肉',
          portion: '150g',
          calories: '248',
          protein: '46.5',
          carbs: '0',
          fat: '5.4',
        },
        {
          name: '米饭',
          portion: '1 碗',
          calories: '232',
          protein: '4.3',
          carbs: '51.2',
          fat: '0.6',
        },
      ],
    });

    const lunchGroup = await screen.findByRole('region', { name: '午餐' });
    await user.click(
      within(lunchGroup).getByRole('button', { name: /鸡胸肉、米饭/ })
    );

    const detailDialog = screen.getByRole('dialog', { name: '餐食详情' });
    await user.click(within(detailDialog).getByRole('button', { name: '编辑' }));

    // Change mealType to 晚餐 and time to 19:15
    await user.click(within(detailDialog).getByRole('radio', { name: '晚餐' }));
    const timeInput = within(detailDialog).getByLabelText('记录时间');
    fireEvent.change(timeInput, { target: { value: '19:15' } });

    // Edit first item (鸡胸肉: 248 -> 300 kcal, protein 46.5 -> 55)
    let itemCards = within(detailDialog).getAllByRole('group', {
      name: /食物明细/,
    });
    expect(itemCards).toHaveLength(2);

    await user.clear(within(itemCards[0]!).getByLabelText('热量 (kcal)'));
    await user.type(within(itemCards[0]!).getByLabelText('热量 (kcal)'), '300');
    await user.clear(within(itemCards[0]!).getByLabelText('蛋白质 (g)'));
    await user.type(within(itemCards[0]!).getByLabelText('蛋白质 (g)'), '55');

    // Delete second item (米饭)
    await user.click(
      within(itemCards[1]!).getByRole('button', { name: '删除' })
    );

    // Add new item (红薯: 130 kcal, P 2, C 30, F 0.2)
    await user.click(
      within(detailDialog).getByRole('button', { name: '添加食物明细' })
    );
    itemCards = within(detailDialog).getAllByRole('group', {
      name: /食物明细/,
    });
    expect(itemCards).toHaveLength(2);

    await user.type(within(itemCards[1]!).getByLabelText('食物名称'), '红薯');
    await user.type(within(itemCards[1]!).getByLabelText('估算份量'), '150g');
    await user.clear(within(itemCards[1]!).getByLabelText('热量 (kcal)'));
    await user.type(within(itemCards[1]!).getByLabelText('热量 (kcal)'), '130');
    await user.clear(within(itemCards[1]!).getByLabelText('蛋白质 (g)'));
    await user.type(within(itemCards[1]!).getByLabelText('蛋白质 (g)'), '2');
    await user.clear(within(itemCards[1]!).getByLabelText('碳水化合物 (g)'));
    await user.type(within(itemCards[1]!).getByLabelText('碳水化合物 (g)'), '30');
    await user.clear(within(itemCards[1]!).getByLabelText('脂肪 (g)'));
    await user.type(within(itemCards[1]!).getByLabelText('脂肪 (g)'), '0.2');

    // Live total preview: 300 + 130 = 430 kcal
    const totalPreview = within(detailDialog).getByRole('region', {
      name: '总营养成分',
    });
    expect(totalPreview).toHaveTextContent(/430\s*kcal/);

    // Save changes
    await user.click(
      within(detailDialog).getByRole('button', { name: '保存修改' })
    );

    const dinnerGroup = await screen.findByRole('region', { name: '晚餐' });
    expect(
      screen.queryByRole('dialog', { name: '餐食详情' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: '午餐' })
    ).not.toBeInTheDocument();

    expect(dinnerGroup).toHaveTextContent('鸡胸肉、红薯');
    expect(dinnerGroup).toHaveTextContent('19:15');
    expect(dinnerGroup).toHaveTextContent(/430\s*kcal/);

    const summary = screen.getByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent(/430\s*\/\s*2000\s*kcal/);
    expect(summary).toHaveTextContent(/57\s*\/\s*120\s*g/);
    expect(summary).toHaveTextContent(/30\s*\/\s*220\s*g/);
    expect(summary).toHaveTextContent(/5\.6\s*\/\s*65\s*g/);

    // Reload and verify persistence
    unmount();
    render(<App now={() => fixedNow} />);

    const restoredDinner = await screen.findByRole('region', { name: '晚餐' });
    expect(restoredDinner).toHaveTextContent('鸡胸肉、红薯');
    expect(restoredDinner).toHaveTextContent('19:15');
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /430\s*\/\s*2000\s*kcal/
    );
  });

  it('moves a meal to another natural day on edit and updates both original and target daily summaries', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 8, 15, 0); // 2026-05-15 08:15
    const { unmount } = render(<App now={() => fixedNow} />);

    await screen.findByRole('region', { name: '每日汇总' });

    await logManualMeal(user, {
      mealType: '早餐',
      items: [
        {
          name: '包子',
          portion: '2 个',
          calories: '400',
          protein: '15',
          carbs: '60',
          fat: '10',
        },
      ],
    });

    const breakfastGroup = await screen.findByRole('region', { name: '早餐' });
    await user.click(
      within(breakfastGroup).getByRole('button', { name: /包子/ })
    );

    const detailDialog = screen.getByRole('dialog', { name: '餐食详情' });
    await user.click(within(detailDialog).getByRole('button', { name: '编辑' }));

    const dateInput = within(detailDialog).getByLabelText('记录日期');
    fireEvent.change(dateInput, { target: { value: '2026-05-14' } });

    await user.click(
      within(detailDialog).getByRole('button', { name: '保存修改' })
    );

    // Original date (2026-05-15) no longer has the meal and summary is 0
    await waitFor(() => {
      expect(
        screen.queryByRole('region', { name: '早餐' })
      ).not.toBeInTheDocument();
    });
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /0\s*\/\s*2000\s*kcal/
    );

    // Navigate to target date (2026-05-14)
    await user.click(screen.getByRole('button', { name: '前一天' }));
    const movedGroup = await screen.findByRole('region', { name: '早餐' });
    expect(movedGroup).toHaveTextContent('包子');
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /400\s*\/\s*2000\s*kcal/
    );

    // Reload on 2026-05-14 to verify persistence
    unmount();
    render(<App now={() => new Date(2026, 4, 14, 10, 0, 0)} />);
    expect(
      await screen.findByRole('region', { name: '早餐' })
    ).toHaveTextContent('包子');
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /400\s*\/\s*2000\s*kcal/
    );
  });

  it('requires secondary confirmation before deleting a meal, deducts its nutrition from daily summary, and persists deletion across reload', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 9, 0, 0); // 2026-05-15 09:00
    const { unmount } = render(<App now={() => fixedNow} />);

    await screen.findByRole('region', { name: '每日汇总' });

    await logManualMeal(user, {
      mealType: '早餐',
      items: [
        {
          name: '全麦面包',
          portion: '2 片',
          calories: '300',
          protein: '10',
          carbs: '50',
          fat: '5',
        },
      ],
    });

    await logManualMeal(user, {
      mealType: '加餐',
      items: [
        {
          name: '拿铁咖啡',
          portion: '1 杯',
          calories: '180',
          protein: '8',
          carbs: '18',
          fat: '7',
        },
      ],
    });

    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /480\s*\/\s*2000\s*kcal/
    );

    // Open snack detail, click delete, then cancel confirmation
    const snackGroup = await screen.findByRole('region', { name: '加餐' });
    await user.click(
      within(snackGroup).getByRole('button', { name: /拿铁咖啡/ })
    );

    let detailDialog = screen.getByRole('dialog', { name: '餐食详情' });
    await user.click(within(detailDialog).getByRole('button', { name: '删除' }));
    expect(detailDialog).toHaveTextContent(/确定要删除/);

    await user.click(
      within(detailDialog).getByRole('button', { name: '取消删除' })
    );
    expect(detailDialog).not.toHaveTextContent(/确定要删除/);

    // Close and verify snack is still present
    await user.click(within(detailDialog).getByRole('button', { name: '关闭' }));
    expect(screen.getByRole('region', { name: '加餐' })).toHaveTextContent(
      '拿铁咖啡'
    );
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /480\s*\/\s*2000\s*kcal/
    );

    // Re-open snack detail and confirm deletion
    await user.click(
      within(screen.getByRole('region', { name: '加餐' })).getByRole('button', {
        name: /拿铁咖啡/,
      })
    );
    detailDialog = screen.getByRole('dialog', { name: '餐食详情' });
    await user.click(within(detailDialog).getByRole('button', { name: '删除' }));
    await user.click(
      within(detailDialog).getByRole('button', { name: '确认删除' })
    );

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: '餐食详情' })
      ).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('region', { name: '加餐' })
    ).not.toBeInTheDocument();

    const summary = screen.getByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent(/300\s*\/\s*2000\s*kcal/);
    expect(summary).toHaveTextContent(/10\s*\/\s*120\s*g/);
    expect(summary).toHaveTextContent(/50\s*\/\s*220\s*g/);
    expect(summary).toHaveTextContent(/5\s*\/\s*65\s*g/);

    // Reload and verify deletion persisted in IndexedDB
    unmount();
    render(<App now={() => fixedNow} />);

    expect(
      await screen.findByRole('region', { name: '早餐' })
    ).toHaveTextContent('全麦面包');
    expect(
      screen.queryByRole('region', { name: '加餐' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /300\s*\/\s*2000\s*kcal/
    );
  });
});
