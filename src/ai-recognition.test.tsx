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
    'sk-ai-test-key'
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
      id: 'chatcmpl-rec-1',
      choices: [{ message: { role: 'assistant', content } }],
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

describe('AI recognition to recognition draft and meal logging (PWA + IndexedDB)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('recognizes text-only meal description via /api, populates recognition draft, and confirms into a persisted meal', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeChatCompletionResponse(
        JSON.stringify({
          items: [
            {
              name: '牛肉面',
              portion: '1 碗',
              nutrition: {
                calories: 520,
                protein: 26.5,
                carbs: 68,
                fat: 14.2,
              },
            },
            {
              name: '煎蛋',
              portion: '1 个',
              nutrition: {
                calories: 110,
                protein: 7.2,
                carbs: 1.1,
                fat: 8.5,
              },
            },
          ],
        })
      )
    );

    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 12, 30, 0);

    const { unmount } = render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });

    await configureByok(user);

    // Open AI recognition modal
    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    const aiDialog = await screen.findByRole('dialog', { name: 'AI 识别' });

    // Enter text-only description and submit
    const noteInput = within(aiDialog).getByLabelText(/文字描述/);
    await user.type(noteInput, '一碗牛肉面加一个煎蛋');
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));

    // Draft editor opens with recognized food items
    const draftDialog = await screen.findByRole('dialog', { name: '识别草稿' });
    expect(within(draftDialog).getByDisplayValue('牛肉面')).toBeInTheDocument();
    expect(within(draftDialog).getByDisplayValue('1 碗')).toBeInTheDocument();
    expect(within(draftDialog).getByDisplayValue('煎蛋')).toBeInTheDocument();

    // Total nutrition preview reflects sum of items (520 + 110 = 630 kcal)
    const totalSection = within(draftDialog).getByRole('region', {
      name: '总营养成分',
    });
    expect(totalSection).toHaveTextContent('630 kcal');
    expect(totalSection).toHaveTextContent('蛋白质 33.7 g');

    // Confirm into a Meal
    await user.click(
      within(draftDialog).getByRole('button', { name: '确认入账' })
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: '识别草稿' })
      ).not.toBeInTheDocument();
    });

    // Verify /api request shape
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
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
    expect(body.apiKey).toBe('sk-ai-test-key');
    expect(body.payload.model).toBe('deepseek-chat');
    expect(JSON.stringify(body.payload.messages)).toContain('一碗牛肉面加一个煎蛋');

    // Home Daily Summary and Meal List updated
    const summary = screen.getByRole('region', { name: '每日汇总' });
    expect(summary).toHaveTextContent('630');
    const lunchGroup = screen.getByRole('region', { name: '午餐' });
    expect(lunchGroup).toHaveTextContent('牛肉面、煎蛋');
    expect(lunchGroup).toHaveTextContent('630 kcal');

    // Persists across reload
    unmount();
    render(<App now={() => fixedNow} />);
    const reloadedSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(reloadedSummary).toHaveTextContent('630');
    expect(screen.getByRole('region', { name: '午餐' })).toHaveTextContent(
      '牛肉面、煎蛋'
    );
  });

  it('recognizes photo + text note with Markdown-fenced JSON, lets user edit date/time/mealType and keep thumbnail on confirmation', async () => {
    const fencedJson = [
      '以下是识别结果：',
      '```json',
      JSON.stringify({
        items: [
          {
            name: '烤鸡胸肉',
            portion: '150g',
            nutrition: { calories: 248, protein: 46.2, carbs: 0, fat: 5.4 },
          },
          {
            name: '糙米饭',
            portion: '半碗',
            nutrition: { calories: 130, protein: 2.8, carbs: 27.5, fat: 1.0 },
          },
        ],
      }),
      '```',
    ].join('\n');

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeChatCompletionResponse(fencedJson));

    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 19, 10, 0);

    const { unmount } = render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await configureByok(user);

    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    const aiDialog = await screen.findByRole('dialog', { name: 'AI 识别' });

    // Verify camera capture input has capture="environment" and album picker accepts images
    const cameraInput = within(aiDialog).getByLabelText('拍照识别');
    expect(cameraInput).toHaveAttribute('accept', 'image/*');
    expect(cameraInput).toHaveAttribute('capture', 'environment');

    const albumInput = within(aiDialog).getByLabelText('从相册选图');
    expect(albumInput).toHaveAttribute('accept', 'image/*');
    expect(albumInput).not.toHaveAttribute('capture');

    // Upload an image via camera input and attach a text note
    const fakePhoto = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'dinner.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(cameraInput, fakePhoto);

    expect(
      await within(aiDialog).findByAltText('待识别餐食照片')
    ).toBeInTheDocument();

    await user.type(
      within(aiDialog).getByLabelText(/文字描述/),
      '少油、米饭只吃了一半'
    );
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));

    // Draft opens with recognized items, thumbnail preview + toggle, and editable date/time
    const draftDialog = await screen.findByRole('dialog', { name: '识别草稿' });
    expect(within(draftDialog).getByDisplayValue('烤鸡胸肉')).toBeInTheDocument();
    expect(within(draftDialog).getByDisplayValue('糙米饭')).toBeInTheDocument();

    const draftThumb = within(draftDialog).getByAltText('餐食缩略图');
    expect(draftThumb).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\//)
    );

    const keepThumbCheckbox =
      within(draftDialog).getByLabelText('保存压缩缩略图');
    expect(keepThumbCheckbox).toBeChecked();

    // Edit time and meal type in draft before confirming
    const dateInput = within(draftDialog).getByLabelText('记录日期');
    expect(dateInput).toHaveValue('2026-05-15');
    const timeInput = within(draftDialog).getByLabelText('记录时间');
    await user.clear(timeInput);
    await user.type(timeInput, '18:45');

    await user.click(within(draftDialog).getByRole('radio', { name: '晚餐' }));

    await user.click(
      within(draftDialog).getByRole('button', { name: '确认入账' })
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: '识别草稿' })
      ).not.toBeInTheDocument();
    });

    // Verify multimodal /api payload contains both text note and data URL image_url
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse(String(init?.body)) as {
      payload: {
        messages: Array<{
          role: string;
          content: Array<{
            type: string;
            text?: string;
            image_url?: { url: string };
          }>;
        }>;
      };
    };
    const userMsg = body.payload.messages.find((m) => m.role === 'user')!;
    expect(Array.isArray(userMsg.content)).toBe(true);
    const textPart = userMsg.content.find((p) => p.type === 'text');
    const imagePart = userMsg.content.find((p) => p.type === 'image_url');
    expect(textPart?.text).toContain('少油、米饭只吃了一半');
    expect(imagePart?.image_url?.url).toMatch(/^data:image\//);

    // Meal is listed under 晚餐 with thumbnail, edited time, and updated Daily Summary (248 + 130 = 378 kcal)
    const dinnerGroup = screen.getByRole('region', { name: '晚餐' });
    expect(dinnerGroup).toHaveTextContent('烤鸡胸肉、糙米饭');
    expect(dinnerGroup).toHaveTextContent('378 kcal');
    expect(dinnerGroup).toHaveTextContent('18:45');
    expect(within(dinnerGroup).getByAltText('餐食缩略图')).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\//)
    );

    expect(screen.getByRole('region', { name: '每日汇总' })).toHaveTextContent(
      '378'
    );

    // Thumbnail and meal persist across reload
    unmount();
    render(<App now={() => fixedNow} />);
    const reloadedDinner = await screen.findByRole('region', { name: '晚餐' });
    expect(within(reloadedDinner).getByAltText('餐食缩略图')).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\//)
    );
  });

  it('shows cancellable loading state and aborts in-flight /api request while preserving photo and text', async () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          capturedSignal = init?.signal ?? undefined;
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        })
    );

    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 13, 0, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await configureByok(user);

    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    const aiDialog = await screen.findByRole('dialog', { name: 'AI 识别' });

    const albumInput = within(aiDialog).getByLabelText('从相册选图');
    const fakePhoto = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'salad.png', {
      type: 'image/png',
    });
    await user.upload(albumInput, fakePhoto);
    await within(aiDialog).findByAltText('待识别餐食照片');

    await user.type(
      within(aiDialog).getByLabelText(/文字描述/),
      '鸡肉凯撒沙拉不加酱'
    );

    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));

    // Loading state with cancel button is displayed
    const loadingStatus = await within(aiDialog).findByRole('status');
    expect(loadingStatus).toHaveTextContent(/正在识别/);

    await user.click(within(aiDialog).getByRole('button', { name: '取消' }));

    // Request signal was aborted
    expect(capturedSignal?.aborted).toBe(true);

    // Status reflects cancellation and inputs remain preserved for immediate retry
    await waitFor(() => {
      expect(within(aiDialog).getByRole('status')).toHaveTextContent(/已取消/);
    });
    expect(within(aiDialog).getByAltText('待识别餐食照片')).toBeInTheDocument();
    expect(within(aiDialog).getByLabelText(/文字描述/)).toHaveValue(
      '鸡肉凯撒沙拉不加酱'
    );
    expect(
      within(aiDialog).getByRole('button', { name: '开始识别' })
    ).toBeEnabled();
  });

  it('preserves photo and text on upstream or invalid-JSON errors so user can immediately retry and succeed without saving thumbnail when unchecked', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      // 1st attempt: upstream 502 error
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_NETWORK_ERROR',
              message: 'Failed to reach upstream model endpoint.',
            },
          }),
          { status: 502, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 2nd attempt: unparseable non-JSON assistant output
      .mockResolvedValueOnce(
        makeChatCompletionResponse('抱歉，我无法识别这张图片中的食物。')
      )
      // 3rd attempt: valid JSON succeeds
      .mockResolvedValueOnce(
        makeChatCompletionResponse(
          JSON.stringify({
            items: [
              {
                name: '燕麦拿铁',
                portion: '1 杯',
                nutrition: { calories: 160, protein: 5.5, carbs: 22.0, fat: 5.2 },
              },
            ],
          })
        )
      );

    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 9, 15, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await configureByok(user);

    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    const aiDialog = await screen.findByRole('dialog', { name: 'AI 识别' });

    const albumInput = within(aiDialog).getByLabelText('从相册选图');
    const fakePhoto = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'coffee.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(albumInput, fakePhoto);
    await within(aiDialog).findByAltText('待识别餐食照片');

    await user.type(within(aiDialog).getByLabelText(/文字描述/), '中杯热燕麦拿铁');

    // Attempt 1 -> 502 error
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));
    const firstAlert = await within(aiDialog).findByRole('alert');
    expect(firstAlert).toHaveTextContent(/网络异常/);
    expect(within(aiDialog).getByAltText('待识别餐食照片')).toBeInTheDocument();
    expect(within(aiDialog).getByLabelText(/文字描述/)).toHaveValue('中杯热燕麦拿铁');

    // Attempt 2 -> invalid JSON error
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));
    const secondAlert = await within(aiDialog).findByRole('alert');
    expect(secondAlert).toHaveTextContent(/无法解析/);
    expect(within(aiDialog).getByAltText('待识别餐食照片')).toBeInTheDocument();
    expect(within(aiDialog).getByLabelText(/文字描述/)).toHaveValue('中杯热燕麦拿铁');

    // Attempt 3 -> succeeds immediately with preserved inputs
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));
    const draftDialog = await screen.findByRole('dialog', { name: '识别草稿' });
    expect(within(draftDialog).getByDisplayValue('燕麦拿铁')).toBeInTheDocument();

    // Uncheck thumbnail save toggle before confirming
    const keepThumbCheckbox =
      within(draftDialog).getByLabelText('保存压缩缩略图');
    await user.click(keepThumbCheckbox);
    expect(keepThumbCheckbox).not.toBeChecked();

    await user.click(
      within(draftDialog).getByRole('button', { name: '确认入账' })
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: '识别草稿' })
      ).not.toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Meal is listed under 早餐 without thumbnail
    const breakfastGroup = screen.getByRole('region', { name: '早餐' });
    expect(breakfastGroup).toHaveTextContent('燕麦拿铁');
    expect(breakfastGroup).toHaveTextContent('160 kcal');
    expect(
      within(breakfastGroup).queryByAltText('餐食缩略图')
    ).not.toBeInTheDocument();
  });

  it('aborts hanging /api recognition requests on timeout, surfaces a clear timeout error, and preserves user inputs for retry', async () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          capturedSignal = init?.signal ?? undefined;
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        })
    );

    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 13, 0, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await configureByok(user);

    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    const aiDialog = await screen.findByRole('dialog', { name: 'AI 识别' });

    const albumInput = within(aiDialog).getByLabelText('从相册选图');
    const fakePhoto = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47])],
      'slow-meal.png',
      { type: 'image/png' }
    );
    await user.upload(albumInput, fakePhoto);
    await within(aiDialog).findByAltText('待识别餐食照片');

    await user.type(
      within(aiDialog).getByLabelText(/文字描述/),
      '超时测试餐食'
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.click(within(aiDialog).getByRole('button', { name: '开始识别' }));
    await within(aiDialog).findByRole('status');

    // Advance past the 60s default timeout
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();

    expect(capturedSignal?.aborted).toBe(true);
    const timeoutAlert = await within(aiDialog).findByRole('alert');
    expect(timeoutAlert).toHaveTextContent(/超时/);

    // Photo and text note remain preserved so the user can retry immediately
    expect(within(aiDialog).getByAltText('待识别餐食照片')).toBeInTheDocument();
    expect(within(aiDialog).getByLabelText(/文字描述/)).toHaveValue(
      '超时测试餐食'
    );
    expect(
      within(aiDialog).getByRole('button', { name: '开始识别' })
    ).toBeEnabled();
  });
});
