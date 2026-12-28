import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../index.html?raw';
import manifestRaw from '../public/manifest.webmanifest?raw';
import swSource from '../public/sw.js?raw';
import { registerServiceWorker } from './pwa/registerSw';
import { isCacheableResponse, resolveRequestStrategy } from './pwa/swPolicy';
import { createIndexedDbRepository } from './storage/db';
import { App } from './ui/App';

const publicIcons = import.meta.glob('../public/icons/*', {
  eager: true,
  query: '?url',
  import: 'default',
});

function setNavigatorOnLine(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    get: () => online,
  });
}

describe('iOS PWA shell and offline support', () => {
  afterEach(() => {
    setNavigatorOnLine(true);
    vi.restoreAllMocks();
  });

  it('allows browsing historical daily summary and meals seamlessly while offline', async () => {
    const user = userEvent.setup();
    const dbName = `offline-history-${Date.now()}`;
    const repo = createIndexedDbRepository(dbName);

    await repo.saveDailyTarget({
      calories: 2000,
      protein: 120,
      carbs: 220,
      fat: 65,
    });
    await repo.saveMeal({
      id: 'hist-meal-1',
      dateKey: '2026-05-14',
      timestamp: new Date(2026, 4, 14, 12, 30, 0).toISOString(),
      mealType: '午餐',
      items: [
        {
          id: 'item-1',
          name: '牛肉拌饭',
          portion: '1 碗',
          nutrition: { calories: 680, protein: 34, carbs: 85, fat: 22 },
        },
      ],
      totalNutrition: { calories: 680, protein: 34, carbs: 85, fat: 22 },
    });
    repo.close();

    // Simulate offline environment
    setNavigatorOnLine(false);
    const fixedNow = new Date(2026, 4, 15, 9, 0, 0);
    render(<App now={() => fixedNow} dbName={dbName} />);

    // Today's summary loads and shows offline status indicator
    await screen.findByRole('region', { name: '每日汇总' });
    expect(screen.getByText('2026-05-15')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/离线/);

    // Switch to previous day (2026-05-14) while offline
    await user.click(screen.getByRole('button', { name: '前一天' }));

    expect(await screen.findByText('2026-05-14')).toBeInTheDocument();
    const summarySection = screen.getByRole('region', { name: '每日汇总' });
    expect(summarySection).toHaveTextContent(/680\s*\/\s*2000\s*kcal/);
    expect(summarySection).toHaveTextContent(/剩余\s*1320\s*kcal/);

    const lunchGroup = await screen.findByRole('region', { name: '午餐' });
    expect(lunchGroup).toHaveTextContent('牛肉拌饭');
    expect(lunchGroup).toHaveTextContent(/680\s*kcal/);

    // Returning online clears the offline banner
    act(() => {
      setNavigatorOnLine(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('supports manually logging a blank recognition draft while offline and persists it to IndexedDB', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const dbName = `offline-manual-${Date.now()}`;
    const fixedNow = new Date(2026, 4, 15, 19, 0, 0); // 晚餐

    setNavigatorOnLine(false);
    const { unmount } = render(<App now={() => fixedNow} dbName={dbName} />);

    await screen.findByRole('region', { name: '每日汇总' });
    const actionBar = screen.getByRole('navigation', { name: '快捷操作' });
    await user.click(within(actionBar).getByRole('button', { name: '手动记录' }));

    const dialog = screen.getByRole('dialog', { name: '识别草稿' });
    const card = within(dialog).getByRole('group', { name: /食物明细/ });
    await user.type(within(card).getByLabelText('食物名称'), '鸡胸肉沙拉');
    await user.type(within(card).getByLabelText('估算份量'), '1 份');
    await user.clear(within(card).getByLabelText('热量 (kcal)'));
    await user.type(within(card).getByLabelText('热量 (kcal)'), '420');
    await user.clear(within(card).getByLabelText('蛋白质 (g)'));
    await user.type(within(card).getByLabelText('蛋白质 (g)'), '38');
    await user.clear(within(card).getByLabelText('碳水化合物 (g)'));
    await user.type(within(card).getByLabelText('碳水化合物 (g)'), '24');
    await user.clear(within(card).getByLabelText('脂肪 (g)'));
    await user.type(within(card).getByLabelText('脂肪 (g)'), '18');

    await user.click(within(dialog).getByRole('button', { name: '确认入账' }));

    const dinnerGroup = await screen.findByRole('region', { name: '晚餐' });
    expect(dinnerGroup).toHaveTextContent('鸡胸肉沙拉');
    expect(dinnerGroup).toHaveTextContent(/420\s*kcal/);

    const summarySection = screen.getByRole('region', { name: '每日汇总' });
    expect(summarySection).toHaveTextContent(/420\s*\/\s*2000\s*kcal/);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Reload while still offline -> persisted meal and summary remain available
    unmount();
    render(<App now={() => fixedNow} dbName={dbName} />);
    const reloadedSummary = await screen.findByRole('region', {
      name: '每日汇总',
    });
    expect(reloadedSummary).toHaveTextContent(/420\s*\/\s*2000\s*kcal/);
    expect(await screen.findByRole('region', { name: '晚餐' })).toHaveTextContent(
      '鸡胸肉沙拉'
    );
  });

  it('shows a friendly offline notice and does not call /api when attempting AI recognition while offline', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const fixedNow = new Date(2026, 4, 15, 12, 0, 0);

    render(<App now={() => fixedNow} />);
    await screen.findByRole('region', { name: '每日汇总' });

    // Transition to offline dynamically
    act(() => {
      setNavigatorOnLine(false);
      window.dispatchEvent(new Event('offline'));
    });

    const actionBar = screen.getByRole('navigation', { name: '快捷操作' });
    await user.click(within(actionBar).getByRole('button', { name: 'AI 识别' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/离线/);
    expect(alert).toHaveTextContent(/AI 识别/);
    expect(alert).toHaveTextContent(/手动记录/);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Returning online clears the offline AI notice
    act(() => {
      setNavigatorOnLine(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('provides valid PWA manifest, iOS standalone meta tags, and existing icon assets', () => {
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };

    expect(manifest.name).toBe('Calorie Calculator');
    expect(manifest.short_name.length).toBeGreaterThan(0);
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(manifest.background_color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    const iconPaths = Object.keys(publicIcons);
    for (const icon of manifest.icons) {
      expect(iconPaths).toContain(`../public${icon.src}`);
    }

    expect(indexHtml).toContain('viewport-fit=cover');
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(indexHtml).toContain('name="apple-mobile-web-app-status-bar-style"');
    expect(indexHtml).toContain('name="theme-color"');
    expect(indexHtml).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(indexHtml).toMatch(
      /rel="apple-touch-icon"[^>]*href="\/icons\/apple-touch-icon\.png"/
    );
    expect(iconPaths).toContain('../public/icons/apple-touch-icon.png');
  });

  it('enforces Service Worker static asset caching while strictly excluding /api requests from cache', async () => {
    const origin = 'https://calorie.example.com';

    // /api requests are ALWAYS network-only (never cached)
    expect(
      resolveRequestStrategy(
        { url: `${origin}/api`, method: 'POST' },
        origin
      )
    ).toBe('network-only');
    expect(
      resolveRequestStrategy(
        { url: `${origin}/api`, method: 'GET' },
        origin
      )
    ).toBe('network-only');
    expect(
      resolveRequestStrategy(
        { url: `${origin}/api/v1/chat/completions`, method: 'GET' },
        origin
      )
    ).toBe('network-only');

    // Cross-origin and non-GET requests are network-only
    expect(
      resolveRequestStrategy(
        { url: 'https://api.deepseek.com/chat/completions', method: 'GET' },
        origin
      )
    ).toBe('network-only');
    expect(
      resolveRequestStrategy(
        { url: `${origin}/assets/app.js`, method: 'PUT' },
        origin
      )
    ).toBe('network-only');

    // App shell navigation uses network-first (offline fallback to cached shell)
    expect(
      resolveRequestStrategy(
        { url: `${origin}/`, method: 'GET', mode: 'navigate' },
        origin
      )
    ).toBe('network-first');

    // Same-origin static assets use cache-first
    expect(
      resolveRequestStrategy(
        { url: `${origin}/assets/index-abc123.js`, method: 'GET' },
        origin
      )
    ).toBe('cache-first');
    expect(
      resolveRequestStrategy(
        { url: `${origin}/manifest.webmanifest`, method: 'GET' },
        origin
      )
    ).toBe('cache-first');
    expect(
      resolveRequestStrategy(
        { url: `${origin}/icons/icon-192.png`, method: 'GET' },
        origin
      )
    ).toBe('cache-first');

    // Response cacheability guard
    expect(isCacheableResponse({ ok: true, status: 200, type: 'basic' })).toBe(
      true
    );
    expect(isCacheableResponse({ ok: false, status: 500, type: 'basic' })).toBe(
      false
    );
    expect(
      isCacheableResponse({ ok: true, status: 200, type: 'opaque' })
    ).toBe(false);

    // public/sw.js exists and excludes /api
    expect(swSource).toContain("'/api'");
    expect(swSource).toContain("'/api/'");

    // Service Worker registration helper registers /sw.js cleanly
    const fakeRegistration = { scope: '/' } as ServiceWorkerRegistration;
    const registerMock = vi.fn().mockResolvedValue(fakeRegistration);
    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: { register: registerMock },
    });

    const result = await registerServiceWorker();
    expect(registerMock).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(result).toBe(fakeRegistration);
  });
});
