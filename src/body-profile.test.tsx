import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIndexedDbRepository } from './storage/db';
import { App } from './ui/App';

const today = () => new Date(2026, 11, 31, 12);

async function openProfile(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('region', { name: '每日汇总' });
  await user.click(screen.getByRole('button', { name: /每日消耗/ }));
  return within(screen.getByRole('region', { name: '每日消耗' }));
}

async function configureVision() {
  const repo = createIndexedDbRepository();
  await repo.saveByokConfig({
    apiKey: 'test-only',
    baseUrl: 'https://example.com/v1',
    model: 'test-vision',
  });
  repo.close();
}

function completion(content: string) {
  return Response.json({ choices: [{ message: { content } }] });
}

describe('Body profile and daily energy expenditure', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('estimates live, remembers the profile and applies only the calorie target on request', async () => {
    const repo = createIndexedDbRepository();
    const oldTarget = { calories: 1900, protein: 115, carbs: 200, fat: 60 };
    await repo.ensureTargetSnapshot('2026-12-30', oldTarget);
    const user = userEvent.setup();
    const { unmount } = render(<App now={today} />);
    const profile = await openProfile(user);
    await user.type(profile.getByLabelText('身高 (cm)'), '175');
    await user.type(profile.getByLabelText('体重 (kg)'), '70');
    await user.type(profile.getByLabelText('年龄 (岁)'), '30');
    expect(profile.queryByText(/静息代谢/)).not.toBeInTheDocument();
    await user.click(profile.getByRole('radio', { name: '男' }));
    expect(profile.getByText(/静息代谢/)).toHaveTextContent('1649 kcal/天');
    expect(profile.getByText('1979')).toBeInTheDocument();
    await user.click(profile.getByRole('radio', { name: '女' }));
    expect(profile.getByText('1779')).toBeInTheDocument();
    await user.selectOptions(profile.getByLabelText('日常活动量'), 'moderate');
    expect(profile.getByText('2298')).toBeInTheDocument();
    await user.click(profile.getByRole('button', { name: '保存身体数据' }));
    await profile.findByText(/已保存在本机/);
    expect(screen.getByLabelText('热量目标 (kcal)')).toHaveValue('2000');
    expect(await repo.exportBackupData()).not.toHaveProperty('bodyProfile');
    unmount();

    render(<App now={today} />);
    const summary = await screen.findByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent('约 2298 kcal/天');
    expect(summary).toHaveTextContent(/0\s*\/\s*2000\s*kcal/);
    const restored = await openProfile(user);
    expect(restored.getByRole('radio', { name: '女' })).toBeChecked();
    expect(restored.getByLabelText('日常活动量')).toHaveValue('moderate');
    await user.click(screen.getByRole('button', { name: /按每日消耗填入/ }));
    expect(screen.getByLabelText('热量目标 (kcal)')).toHaveValue('2298');
    expect((await repo.getDailyTarget()).calories).toBe(2000);
    await user.click(screen.getByRole('button', { name: '保存每日目标' }));
    await screen.findByText('每日目标已保存');
    expect(await repo.getDailyTarget()).toEqual({
      calories: 2298,
      protein: 120,
      carbs: 220,
      fat: 65,
    });
    await user.click(screen.getByRole('button', { name: '每日记录' }));
    await user.click(screen.getByRole('button', { name: '前一天' }));
    const past = await screen.findByRole('region', { name: '每日汇总' });
    expect(past).toHaveTextContent(/0\s*\/\s*1900\s*kcal/);
    expect(past).not.toHaveTextContent('每日消耗');
    repo.close();
  });

  it('rejects invalid data, offers manual entry offline and lets the user clear saved data', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<App now={today} />);
    const profile = await openProfile(user);
    const scan = profile.getByRole('button', { name: '识图填入' });
    await user.click(scan);
    expect(profile.getByRole('alert')).toHaveTextContent('模型服务配置');
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    await user.click(scan);
    expect(profile.getByRole('alert')).toHaveTextContent('离线');
    const save = profile.getByRole('button', { name: '保存身体数据' });
    await user.type(profile.getByLabelText('身高 (cm)'), '160');
    const weight = profile.getByLabelText('体重 (kg)');
    await user.type(weight, '-50');
    await user.click(save);
    expect(profile.getByRole('alert')).toHaveTextContent('体重');
    await user.clear(weight);
    await user.type(weight, '55.5');
    const age = profile.getByLabelText('年龄 (岁)');
    await user.type(age, '17');
    await user.click(profile.getByRole('radio', { name: '女' }));
    await user.click(save);
    expect(profile.getByRole('alert')).toHaveTextContent('成年人');
    expect(profile.queryByText(/静息代谢/)).not.toBeInTheDocument();
    await user.clear(age);
    await user.type(age, '25');
    await user.click(save);
    await profile.findByText(/已保存在本机/);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(profile.getByRole('button', { name: '清除身体数据' }));
    await profile.findByText(/已清除/);
    expect(weight).toHaveValue('');
    const repo = createIndexedDbRepository();
    expect(await repo.getBodyProfile()).toBeNull();
    repo.close();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('previews locally, retries unreadable images and fills only valid fields for review', async () => {
    await configureVision();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(completion('{"weightKg":-1,"age":250}'))
      .mockResolvedValueOnce(
        completion(
          [
            '```json',
            '{"heightCm":165.5,"weightKg":"56.4","age":null,"sex":"女","activity":"active"}',
            '```',
          ].join('\n')
        )
      );
    const user = userEvent.setup();
    render(<App now={today} />);
    const profile = await openProfile(user);
    await user.type(profile.getByLabelText('年龄 (岁)'), '30');
    await user.click(profile.getByRole('button', { name: '识图填入' }));
    const dialog = within(
      screen.getByRole('dialog', { name: '识图填入身体数据' })
    );
    const start = dialog.getByRole('button', { name: '开始识别' });
    expect(start).toBeDisabled();
    expect(dialog.getByLabelText('拍照识别')).toHaveAttribute(
      'capture',
      'environment'
    );
    await user.upload(
      dialog.getByLabelText('从相册选图'),
      new File(['test'], 'report.png', { type: 'image/png' })
    );
    await dialog.findByAltText('待识别身体数据图片');
    expect(fetchSpy).not.toHaveBeenCalled();
    await user.click(start);
    expect(await dialog.findByRole('alert')).toHaveTextContent(/未识别/);
    await user.click(start);
    await profile.findByText(/已填入身高、体重、性别/);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('/api');
    const { payload } = JSON.parse(String(init?.body));
    expect(payload.model).toBe('test-vision');
    expect(payload.messages[1].content[1].image_url.url).toMatch(
      /^data:image\/png/
    );
    expect(profile.getByLabelText('身高 (cm)')).toHaveValue('165.5');
    expect(profile.getByLabelText('年龄 (岁)')).toHaveValue('30');
    expect(profile.getByRole('radio', { name: '女' })).toBeChecked();
    expect(profile.getByLabelText('日常活动量')).toHaveValue('sedentary');
    expect(profile.getByText('1545')).toBeInTheDocument();
    const repo = createIndexedDbRepository();
    expect(await repo.getBodyProfile()).toBeNull();
    const weight = profile.getByLabelText('体重 (kg)');
    await user.clear(weight);
    await user.type(weight, '57.4');
    await user.click(profile.getByRole('button', { name: '保存身体数据' }));
    await profile.findByText(/已保存在本机/);
    expect(await repo.getBodyProfile()).toEqual({
      heightCm: 165.5,
      weightKg: 57.4,
      age: 30,
      sex: 'female',
      activity: 'sedentary',
    });
    expect(await repo.getMealsByDate('2026-12-31')).toEqual([]);
    repo.close();
  });
});
