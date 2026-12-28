import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './ui/App';

async function configureByok(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '设置' }));
  const byokSection = await screen.findByRole('region', {
    name: /模型服务配置/,
  });

  await user.type(
    within(byokSection).getByLabelText('API Key'),
    'sk-recalc-test-key'
  );
  await user.type(
    within(byokSection).getByLabelText('Base URL'),
    'https://api.deepseek.com/v1'
  );
  await user.type(
    within(byokSection).getByLabelText('Model 名称'),
    'deepseek-chat'
  );
  await user.click(
    within(byokSection).getByRole('button', { name: '保存配置' })
  );
  await within(byokSection).findByRole('status');

  await user.click(screen.getByRole('button', { name: '每日记录' }));
  await screen.findByRole('region', { name: '每日汇总' });
}

function makeChatCompletionResponse(content: string): Response {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-recalc-1',
      choices: [{ message: { role: 'assistant', content } }],
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

describe('Recognition draft portion scaling, AI recalculation, and discard confirmation (PWA + IndexedDB)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('scales individual food items and entire recognition draft via quick and custom multipliers with exact rounding precision', async () => {
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 12, 30, 0);

    render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Open manual recognition draft and populate two food items
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const draftDialog = screen.getByRole('dialog', { name: '识别草稿' });

    const firstCard = within(draftDialog).getByRole('group', {
      name: '食物明细 1',
    });
    await user.type(within(firstCard).getByLabelText('食物名称'), '鸡胸肉');
    await user.type(within(firstCard).getByLabelText('估算份量'), '150g');
    await user.clear(within(firstCard).getByLabelText('热量 (kcal)'));
    await user.type(within(firstCard).getByLabelText('热量 (kcal)'), '249');
    await user.clear(within(firstCard).getByLabelText('蛋白质 (g)'));
    await user.type(within(firstCard).getByLabelText('蛋白质 (g)'), '46.5');
    await user.clear(within(firstCard).getByLabelText('碳水化合物 (g)'));
    await user.type(within(firstCard).getByLabelText('碳水化合物 (g)'), '1.3');
    await user.clear(within(firstCard).getByLabelText('脂肪 (g)'));
    await user.type(within(firstCard).getByLabelText('脂肪 (g)'), '5.5');

    await user.click(
      within(draftDialog).getByRole('button', { name: '添加食物明细' })
    );
    const secondCard = within(draftDialog).getByRole('group', {
      name: '食物明细 2',
    });
    await user.type(within(secondCard).getByLabelText('食物名称'), '米饭');
    await user.type(within(secondCard).getByLabelText('估算份量'), '1 碗');
    await user.clear(within(secondCard).getByLabelText('热量 (kcal)'));
    await user.type(within(secondCard).getByLabelText('热量 (kcal)'), '231');
    await user.clear(within(secondCard).getByLabelText('蛋白质 (g)'));
    await user.type(within(secondCard).getByLabelText('蛋白质 (g)'), '4.3');
    await user.clear(within(secondCard).getByLabelText('碳水化合物 (g)'));
    await user.type(within(secondCard).getByLabelText('碳水化合物 (g)'), '51.1');
    await user.clear(within(secondCard).getByLabelText('脂肪 (g)'));
    await user.type(within(secondCard).getByLabelText('脂肪 (g)'), '0.7');

    // 1. Per-item quick multiplier 0.5x on item 1:
    // 249*0.5=124.5 -> 125 kcal, 46.5*0.5=23.25 -> 23.3g, 1.3*0.5=0.65 -> 0.7g, 5.5*0.5=2.75 -> 2.8g
    await user.click(within(firstCard).getByRole('button', { name: '0.5x' }));
    expect(within(firstCard).getByLabelText('热量 (kcal)')).toHaveValue(125);
    expect(within(firstCard).getByLabelText('蛋白质 (g)')).toHaveValue(23.3);
    expect(within(firstCard).getByLabelText('碳水化合物 (g)')).toHaveValue(0.7);
    expect(within(firstCard).getByLabelText('脂肪 (g)')).toHaveValue(2.8);
    // Item 2 unchanged
    expect(within(secondCard).getByLabelText('热量 (kcal)')).toHaveValue(231);

    const totalSection = within(draftDialog).getByRole('region', {
      name: '总营养成分',
    });
    expect(totalSection).toHaveTextContent('356 kcal');
    expect(totalSection).toHaveTextContent('蛋白质 27.6 g');
    expect(totalSection).toHaveTextContent('碳水化合物 51.8 g');
    expect(totalSection).toHaveTextContent('脂肪 3.5 g');

    // 2. Per-item custom multiplier 1.2 on item 2:
    // 231*1.2=277.2 -> 277 kcal, 4.3*1.2=5.16 -> 5.2g, 51.1*1.2=61.32 -> 61.3g, 0.7*1.2=0.84 -> 0.8g
    const item2CustomInput = within(secondCard).getByLabelText('自定义倍率');
    await user.clear(item2CustomInput);
    await user.type(item2CustomInput, '1.2');
    await user.click(within(secondCard).getByRole('button', { name: '应用' }));

    expect(within(secondCard).getByLabelText('热量 (kcal)')).toHaveValue(277);
    expect(within(secondCard).getByLabelText('蛋白质 (g)')).toHaveValue(5.2);
    expect(within(secondCard).getByLabelText('碳水化合物 (g)')).toHaveValue(61.3);
    expect(within(secondCard).getByLabelText('脂肪 (g)')).toHaveValue(0.8);

    // 3. Whole-draft quick multiplier 0.75x:
    // Item 1: 125*0.75=93.75->94, 23.3*0.75=17.475->17.5, 0.7*0.75=0.525->0.5, 2.8*0.75=2.1
    // Item 2: 277*0.75=207.75->208, 5.2*0.75=3.9, 61.3*0.75=45.975->46, 0.8*0.75=0.6
    // Total: 302 kcal, P 21.4g, C 46.5g, F 2.7g
    const wholeDraftScaling = within(draftDialog).getByRole('region', {
      name: '整份草稿份量缩放',
    });
    await user.click(
      within(wholeDraftScaling).getByRole('button', { name: '0.75x' })
    );

    expect(within(firstCard).getByLabelText('热量 (kcal)')).toHaveValue(94);
    expect(within(firstCard).getByLabelText('蛋白质 (g)')).toHaveValue(17.5);
    expect(within(firstCard).getByLabelText('碳水化合物 (g)')).toHaveValue(0.5);
    expect(within(firstCard).getByLabelText('脂肪 (g)')).toHaveValue(2.1);

    expect(within(secondCard).getByLabelText('热量 (kcal)')).toHaveValue(208);
    expect(within(secondCard).getByLabelText('蛋白质 (g)')).toHaveValue(3.9);
    expect(within(secondCard).getByLabelText('碳水化合物 (g)')).toHaveValue(46);
    expect(within(secondCard).getByLabelText('脂肪 (g)')).toHaveValue(0.6);

    expect(totalSection).toHaveTextContent('302 kcal');
    expect(totalSection).toHaveTextContent('蛋白质 21.4 g');
    expect(totalSection).toHaveTextContent('碳水化合物 46.5 g');
    expect(totalSection).toHaveTextContent('脂肪 2.7 g');

    // 4. Whole-draft custom multiplier 1.5:
    // Item 1: 94*1.5=141, 17.5*1.5=26.25->26.3, 0.5*1.5=0.75->0.8, 2.1*1.5=3.15->3.2
    // Item 2: 208*1.5=312, 3.9*1.5=5.85->5.9, 46*1.5=69, 0.6*1.5=0.9
    // Total: 453 kcal, P 32.2g, C 69.8g, F 4.1g
    const wholeCustomInput =
      within(wholeDraftScaling).getByLabelText('自定义倍率');
    await user.clear(wholeCustomInput);
    await user.type(wholeCustomInput, '1.5');
    await user.click(
      within(wholeDraftScaling).getByRole('button', { name: '应用' })
    );

    expect(totalSection).toHaveTextContent('453 kcal');
    expect(totalSection).toHaveTextContent('蛋白质 32.2 g');
    expect(totalSection).toHaveTextContent('碳水化合物 69.8 g');
    expect(totalSection).toHaveTextContent('脂肪 4.1 g');

    // Confirm into persisted Meal and verify Daily Summary reflects scaled total
    await user.click(
      within(draftDialog).getByRole('button', { name: '确认入账' })
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: '识别草稿' })
      ).not.toBeInTheDocument();
    });

    const summary = screen.getByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent(/453\s*\/\s*2000\s*kcal/);
    expect(summary).toHaveTextContent(/32\.2\s*\/\s*120\s*g/);
    expect(summary).toHaveTextContent(/69\.8\s*\/\s*220\s*g/);
    expect(summary).toHaveTextContent(/4\.1\s*\/\s*65\s*g/);
  });

  it('recalculates recognition draft with natural-language instruction via /api stateless proxy carrying current food items context', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // 1st call: initial AI recognition
      .mockResolvedValueOnce(
        makeChatCompletionResponse(
          JSON.stringify({
            items: [
              {
                name: '卤鸡腿',
                portion: '1 只',
                nutrition: { calories: 320, protein: 28, carbs: 4.5, fat: 21 },
              },
              {
                name: '老母鸡汤',
                portion: '1 碗',
                nutrition: { calories: 180, protein: 12, carbs: 2, fat: 13.5 },
              },
            ],
          })
        )
      )
      // 2nd call: AI recalculation with Markdown-fenced JSON
      .mockResolvedValueOnce(
        makeChatCompletionResponse(
          [
            '```json',
            JSON.stringify({
              items: [
                {
                  name: '去皮鸡胸肉',
                  portion: '150g',
                  nutrition: {
                    calories: 220,
                    protein: 42.5,
                    carbs: 0,
                    fat: 4.8,
                  },
                },
              ],
            }),
            '```',
          ].join('\n')
        )
      );

    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 12, 30, 0);

    render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await configureByok(user);

    // Trigger initial AI recognition
    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    const aiDialog = await screen.findByRole('dialog', { name: 'AI 识别' });
    await user.type(
      within(aiDialog).getByLabelText(/文字描述/),
      '卤鸡腿配一碗老母鸡汤'
    );
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));

    // Draft opens with 卤鸡腿 + 老母鸡汤 (total 500 kcal)
    const draftDialog = await screen.findByRole('dialog', { name: '识别草稿' });
    expect(within(draftDialog).getByDisplayValue('卤鸡腿')).toBeInTheDocument();
    expect(within(draftDialog).getByDisplayValue('老母鸡汤')).toBeInTheDocument();
    const totalSection = within(draftDialog).getByRole('region', {
      name: '总营养成分',
    });
    expect(totalSection).toHaveTextContent('500 kcal');

    // Submit natural-language recalculation instruction
    const recalcSection = within(draftDialog).getByRole('region', {
      name: 'AI 纠偏重算',
    });
    const instructionInput = within(recalcSection).getByLabelText(/纠偏说明/);
    await user.type(instructionInput, '把鸡腿换成去皮鸡胸肉，汤没喝');
    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );

    // Wait for draft items to update
    await waitFor(() => {
      expect(
        within(draftDialog).getByDisplayValue('去皮鸡胸肉')
      ).toBeInTheDocument();
    });
    expect(
      within(draftDialog).queryByDisplayValue('卤鸡腿')
    ).not.toBeInTheDocument();
    expect(
      within(draftDialog).queryByDisplayValue('老母鸡汤')
    ).not.toBeInTheDocument();

    expect(totalSection).toHaveTextContent('220 kcal');
    expect(totalSection).toHaveTextContent('蛋白质 42.5 g');
    expect(totalSection).toHaveTextContent('脂肪 4.8 g');

    // Verify 2nd /api call carried current FoodItem[] context + instruction + BYOK credentials
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const [url, init] = fetchSpy.mock.calls[1]!;
    expect(url).toBe('/api');
    const body = JSON.parse(String(init?.body)) as {
      baseUrl: string;
      apiKey: string;
      payload: {
        model: string;
        messages: Array<{ role: string; content: unknown }>;
      };
    };
    expect(body.baseUrl).toBe('https://api.deepseek.com/v1');
    expect(body.apiKey).toBe('sk-recalc-test-key');
    expect(body.payload.model).toBe('deepseek-chat');
    const messagesJson = JSON.stringify(body.payload.messages);
    expect(messagesJson).toContain('卤鸡腿');
    expect(messagesJson).toContain('老母鸡汤');
    expect(messagesJson).toContain('把鸡腿换成去皮鸡胸肉，汤没喝');

    // Confirm recalculated draft into persisted Meal
    await user.click(
      within(draftDialog).getByRole('button', { name: '确认入账' })
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: '识别草稿' })
      ).not.toBeInTheDocument();
    });

    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /220\s*\/\s*2000\s*kcal/
    );
    expect(screen.getByRole('region', { name: '午餐' })).toHaveTextContent(
      '去皮鸡胸肉'
    );
  });

  it('preserves previous recognition draft and instruction text when AI recalculation is cancelled or fails, allowing immediate retry', async () => {
    let capturedSignal: AbortSignal | undefined;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // 1st attempt: in-flight request that will be cancelled
      .mockImplementationOnce(
        (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            capturedSignal = init?.signal ?? undefined;
            init?.signal?.addEventListener('abort', () => {
              const abortErr = new Error('The operation was aborted');
              abortErr.name = 'AbortError';
              reject(abortErr);
            });
          })
      )
      // 2nd attempt: upstream 502 error
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_NETWORK_ERROR',
              message: 'Upstream unreachable',
            },
          }),
          { status: 502, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 3rd attempt: invalid non-JSON response
      .mockResolvedValueOnce(
        makeChatCompletionResponse('抱歉，我无法重新计算。')
      )
      // 4th attempt: succeeds
      .mockResolvedValueOnce(
        makeChatCompletionResponse(
          JSON.stringify({
            items: [
              {
                name: '干拌牛肉面（去汤）',
                portion: '1 碗',
                nutrition: { calories: 410, protein: 24, carbs: 60, fat: 8.5 },
              },
            ],
          })
        )
      );

    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 12, 30, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await configureByok(user);

    // Open manual draft with an item
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const draftDialog = screen.getByRole('dialog', { name: '识别草稿' });
    const firstCard = within(draftDialog).getByRole('group', {
      name: '食物明细 1',
    });
    await user.type(within(firstCard).getByLabelText('食物名称'), '牛肉面');
    await user.type(within(firstCard).getByLabelText('估算份量'), '1 碗');
    await user.clear(within(firstCard).getByLabelText('热量 (kcal)'));
    await user.type(within(firstCard).getByLabelText('热量 (kcal)'), '520');

    const recalcSection = within(draftDialog).getByRole('region', {
      name: 'AI 纠偏重算',
    });
    const instructionInput = within(recalcSection).getByLabelText(/纠偏说明/);
    await user.type(instructionInput, '汤没喝');

    // Attempt 1: cancel while loading
    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );
    const loadingBox = await within(recalcSection).findByRole('status');
    expect(loadingBox).toHaveTextContent(/重新估算/);
    await user.click(within(recalcSection).getByRole('button', { name: '取消' }));

    expect(capturedSignal?.aborted).toBe(true);
    await waitFor(() => {
      expect(within(recalcSection).getByRole('status')).toHaveTextContent(
        /已取消/
      );
    });
    // Previous draft item and instruction text preserved
    expect(within(draftDialog).getByDisplayValue('牛肉面')).toBeInTheDocument();
    expect(within(firstCard).getByLabelText('热量 (kcal)')).toHaveValue(520);
    expect(instructionInput).toHaveValue('汤没喝');

    // Attempt 2: upstream 502 error
    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );
    const firstAlert = await within(recalcSection).findByRole('alert');
    expect(firstAlert).toHaveTextContent(/网络异常/);
    expect(within(draftDialog).getByDisplayValue('牛肉面')).toBeInTheDocument();
    expect(within(firstCard).getByLabelText('热量 (kcal)')).toHaveValue(520);
    expect(instructionInput).toHaveValue('汤没喝');

    // Attempt 3: invalid JSON error
    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );
    const secondAlert = await within(recalcSection).findByRole('alert');
    expect(secondAlert).toHaveTextContent(/无法解析/);
    expect(within(draftDialog).getByDisplayValue('牛肉面')).toBeInTheDocument();
    expect(within(firstCard).getByLabelText('热量 (kcal)')).toHaveValue(520);
    expect(instructionInput).toHaveValue('汤没喝');

    // Attempt 4: retry succeeds immediately with preserved instruction
    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );
    await waitFor(() => {
      expect(
        within(draftDialog).getByDisplayValue('干拌牛肉面（去汤）')
      ).toBeInTheDocument();
    });
    expect(
      within(draftDialog).getByRole('region', { name: '总营养成分' })
    ).toHaveTextContent('410 kcal');
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });

  it('shows friendly inline error when AI recalculation is triggered without BYOK API key or while offline without calling /api', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();

    render(<App now={() => new Date(2026, 4, 15, 12, 30, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Open manual draft without configuring BYOK
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    const draftDialog = screen.getByRole('dialog', { name: '识别草稿' });
    const firstCard = within(draftDialog).getByRole('group', {
      name: '食物明细 1',
    });
    await user.type(within(firstCard).getByLabelText('食物名称'), '鸡肉沙拉');
    await user.clear(within(firstCard).getByLabelText('热量 (kcal)'));
    await user.type(within(firstCard).getByLabelText('热量 (kcal)'), '300');

    const recalcSection = within(draftDialog).getByRole('region', {
      name: 'AI 纠偏重算',
    });
    const instructionInput = within(recalcSection).getByLabelText(/纠偏说明/);
    await user.type(instructionInput, '不加沙拉酱');
    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );

    expect(within(recalcSection).getByRole('alert')).toHaveTextContent(
      /API Key/
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(within(draftDialog).getByDisplayValue('鸡肉沙拉')).toBeInTheDocument();
    expect(instructionInput).toHaveValue('不加沙拉酱');

    // Simulate going offline and clicking AI 重算
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: false,
    });
    window.dispatchEvent(new Event('offline'));

    await user.click(
      within(recalcSection).getByRole('button', { name: 'AI 重算' })
    );
    expect(within(recalcSection).getByRole('alert')).toHaveTextContent(/离线/);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Restore online status
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    window.dispatchEvent(new Event('online'));
  });

  it('closes empty recognition draft immediately, but requires lightweight confirmation before discarding non-empty unsaved draft content', async () => {
    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 8, 30, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // 1. Empty blank draft closes immediately without confirmation
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    let draftDialog = screen.getByRole('dialog', { name: '识别草稿' });
    await user.click(within(draftDialog).getByRole('button', { name: '关闭' }));
    expect(
      screen.queryByRole('dialog', { name: '识别草稿' })
    ).not.toBeInTheDocument();

    // 2. Non-empty draft prompts confirmation before discarding
    await user.click(screen.getByRole('button', { name: '手动记录' }));
    draftDialog = screen.getByRole('dialog', { name: '识别草稿' });
    const firstCard = within(draftDialog).getByRole('group', {
      name: '食物明细 1',
    });
    await user.type(within(firstCard).getByLabelText('食物名称'), '牛油果吐司');
    await user.clear(within(firstCard).getByLabelText('热量 (kcal)'));
    await user.type(within(firstCard).getByLabelText('热量 (kcal)'), '340');

    // Attempt to close -> lightweight confirmation prompt appears, draft remains open
    await user.click(within(draftDialog).getByRole('button', { name: '关闭' }));
    const confirmBox = within(draftDialog).getByRole('alertdialog');
    expect(confirmBox).toHaveTextContent(/放弃/);
    expect(
      screen.getByRole('dialog', { name: '识别草稿' })
    ).toBeInTheDocument();

    // Choose "继续编辑" -> prompt dismissed, draft content preserved
    await user.click(
      within(confirmBox).getByRole('button', { name: '继续编辑' })
    );
    expect(
      within(draftDialog).queryByRole('alertdialog')
    ).not.toBeInTheDocument();
    expect(
      within(draftDialog).getByDisplayValue('牛油果吐司')
    ).toBeInTheDocument();
    expect(within(firstCard).getByLabelText('热量 (kcal)')).toHaveValue(340);

    // Attempt to close again and confirm discard -> closes cleanly without saving meal
    await user.click(within(draftDialog).getByRole('button', { name: '关闭' }));
    const confirmBoxAgain = within(draftDialog).getByRole('alertdialog');
    await user.click(
      within(confirmBoxAgain).getByRole('button', { name: '确认放弃' })
    );

    expect(
      screen.queryByRole('dialog', { name: '识别草稿' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      /0\s*\/\s*2000\s*kcal/
    );
  });
});
