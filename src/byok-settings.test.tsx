import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './ui/App';

describe('BYOK settings, connection test, and unconfigured AI guard (PWA + IndexedDB)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('configures, toggles visibility, persists across reload, updates, and clears BYOK settings in IndexedDB without calling /api', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    const fixedNow = new Date(2026, 4, 15, 10, 0, 0);

    const { unmount } = render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Navigate to Settings
    await user.click(screen.getByRole('button', { name: '设置' }));
    const byokSection = await screen.findByRole('region', {
      name: /模型服务配置/,
    });

    const apiKeyInput = within(byokSection).getByLabelText('API Key');
    const baseUrlInput = within(byokSection).getByLabelText('Base URL');
    const modelInput = within(byokSection).getByLabelText('Model 名称');

    // API Key is masked by default
    expect(apiKeyInput).toHaveAttribute('type', 'password');

    await user.type(apiKeyInput, 'sk-test-secret-123');
    await user.type(baseUrlInput, 'https://api.deepseek.com/v1');
    await user.type(modelInput, 'deepseek-chat');

    // Toggle API Key visibility on and off
    await user.click(
      within(byokSection).getByRole('button', { name: '显示 API Key' })
    );
    expect(apiKeyInput).toHaveAttribute('type', 'text');
    expect(apiKeyInput).toHaveValue('sk-test-secret-123');

    await user.click(
      within(byokSection).getByRole('button', { name: '隐藏 API Key' })
    );
    expect(apiKeyInput).toHaveAttribute('type', 'password');

    // Save locally to IndexedDB
    await user.click(
      within(byokSection).getByRole('button', { name: '保存配置' })
    );
    expect(await within(byokSection).findByRole('status')).toHaveTextContent(
      /已保存/
    );

    // Saving must never send credentials to any server
    expect(fetchSpy).not.toHaveBeenCalled();

    // Simulate full page reload
    unmount();
    const { unmount: unmountReloaded } = render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });

    await user.click(screen.getByRole('button', { name: '设置' }));
    const reloadedSection = await screen.findByRole('region', {
      name: /模型服务配置/,
    });

    expect(within(reloadedSection).getByLabelText('API Key')).toHaveValue(
      'sk-test-secret-123'
    );
    expect(within(reloadedSection).getByLabelText('API Key')).toHaveAttribute(
      'type',
      'password'
    );
    expect(within(reloadedSection).getByLabelText('Base URL')).toHaveValue(
      'https://api.deepseek.com/v1'
    );
    expect(within(reloadedSection).getByLabelText('Model 名称')).toHaveValue(
      'deepseek-chat'
    );

    // Update configuration
    const reloadedModelInput =
      within(reloadedSection).getByLabelText('Model 名称');
    await user.clear(reloadedModelInput);
    await user.type(reloadedModelInput, 'gpt-4o-mini');
    await user.click(
      within(reloadedSection).getByRole('button', { name: '保存配置' })
    );
    expect(
      await within(reloadedSection).findByRole('status')
    ).toHaveTextContent(/已保存/);

    // Clear configuration and verify persistence after reload
    await user.click(
      within(reloadedSection).getByRole('button', { name: '清空配置' })
    );
    expect(within(reloadedSection).getByLabelText('API Key')).toHaveValue('');
    expect(within(reloadedSection).getByLabelText('Base URL')).toHaveValue('');
    expect(within(reloadedSection).getByLabelText('Model 名称')).toHaveValue(
      ''
    );

    unmountReloaded();
    render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });
    await user.click(screen.getByRole('button', { name: '设置' }));
    const clearedSection = await screen.findByRole('region', {
      name: /模型服务配置/,
    });

    expect(within(clearedSection).getByLabelText('API Key')).toHaveValue('');
    expect(within(clearedSection).getByLabelText('Base URL')).toHaveValue('');
    expect(within(clearedSection).getByLabelText('Model 名称')).toHaveValue('');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('tests connection via /api stateless proxy using expected request shape and reports success', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'chatcmpl-test',
            choices: [{ message: { role: 'assistant', content: 'ok' } }],
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );

    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 10, 0, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });

    await user.click(screen.getByRole('button', { name: '设置' }));
    const byokSection = await screen.findByRole('region', {
      name: /模型服务配置/,
    });

    await user.type(
      within(byokSection).getByLabelText('API Key'),
      'sk-live-key-999'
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
      within(byokSection).getByRole('button', { name: '测试连接' })
    );

    expect(
      await within(byokSection).findByRole('status')
    ).toHaveTextContent(/连接成功/);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchSpy.mock.calls[0]!;
    expect(requestUrl).toBe('/api');
    expect(requestInit?.method).toBe('POST');
    expect(requestInit?.headers).toEqual(
      expect.objectContaining({ 'Content-Type': 'application/json' })
    );

    const parsedBody = JSON.parse(String(requestInit?.body)) as {
      baseUrl: string;
      apiKey: string;
      payload: {
        model: string;
        messages: Array<{ role: string; content: string }>;
        max_tokens?: number;
      };
    };
    expect(parsedBody.baseUrl).toBe('https://api.deepseek.com/v1');
    expect(parsedBody.apiKey).toBe('sk-live-key-999');
    expect(parsedBody.payload.model).toBe('deepseek-chat');
    expect(Array.isArray(parsedBody.payload.messages)).toBe(true);
    expect(parsedBody.payload.messages.length).toBeGreaterThan(0);
    expect(parsedBody.payload.max_tokens).toBeLessThanOrEqual(16);
  });

  it('shows specific error feedback for auth failure, invalid base URL, and network errors during connection test', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_ERROR',
              status: 401,
              message: 'Incorrect API key provided',
            },
          }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'INVALID_BASE_URL',
              message: 'baseUrl hostname is not allowed.',
            },
          }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 10, 0, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });

    await user.click(screen.getByRole('button', { name: '设置' }));
    const byokSection = await screen.findByRole('region', {
      name: /模型服务配置/,
    });

    await user.type(
      within(byokSection).getByLabelText('API Key'),
      'sk-invalid'
    );
    await user.type(
      within(byokSection).getByLabelText('Base URL'),
      'https://api.openai.com/v1'
    );
    await user.type(
      within(byokSection).getByLabelText('Model 名称'),
      'gpt-4o-mini'
    );

    const testButton = within(byokSection).getByRole('button', {
      name: '测试连接',
    });

    // 1. Auth failure (401)
    await user.click(testButton);
    const authAlert = await within(byokSection).findByRole('alert');
    expect(authAlert).toHaveTextContent(/认证失败/);
    expect(authAlert).toHaveTextContent(/Incorrect API key provided/);

    // 2. Invalid Base URL rejected by proxy (400 INVALID_BASE_URL)
    await user.click(testButton);
    const urlAlert = await within(byokSection).findByRole('alert');
    expect(urlAlert).toHaveTextContent(/地址无效/);

    // 3. Network failure (fetch throws)
    await user.click(testButton);
    const networkAlert = await within(byokSection).findByRole('alert');
    expect(networkAlert).toHaveTextContent(/网络异常/);

    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // 4. Client-side non-HTTPS URL rejected before calling /api
    const baseUrlInput = within(byokSection).getByLabelText('Base URL');
    await user.clear(baseUrlInput);
    await user.type(baseUrlInput, 'http://example.com/v1');
    await user.click(testButton);
    const protocolAlert = await within(byokSection).findByRole('alert');
    expect(protocolAlert).toHaveTextContent(/地址无效/);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('guides unconfigured users from home AI recognition trigger directly to Settings without calling /api', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<App now={() => new Date(2026, 4, 15, 12, 0, 0)} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Attempt AI recognition before configuring API Key
    await user.click(screen.getByRole('button', { name: 'AI 识别' }));

    expect(fetchSpy).not.toHaveBeenCalled();

    const guidanceAlert = screen.getByRole('alert');
    expect(guidanceAlert).toHaveTextContent(/API Key/);

    // Direct button takes user to Settings
    await user.click(
      within(guidanceAlert).getByRole('button', { name: '前往设置' })
    );
    const byokSection = await screen.findByRole('region', {
      name: /模型服务配置/,
    });

    // Save API Key and return home
    await user.type(
      within(byokSection).getByLabelText('API Key'),
      'sk-configured-key'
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

    await user.click(screen.getByRole('button', { name: '每日记录' }));
    await screen.findByRole('region', { name: '每日汇总' });

    // Unconfigured guidance prompt should no longer appear when clicking AI 识别
    await user.click(screen.getByRole('button', { name: 'AI 识别' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
