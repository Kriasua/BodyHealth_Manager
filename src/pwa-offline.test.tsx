import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../index.html?raw';
import manifestRaw from '../public/manifest.webmanifest?raw';
import swSource from '../public/sw.js?raw';
import { registerServiceWorker } from './pwa/registerSw';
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

  it('executes public/sw.js to precache Vite /assets/* bundles from /index.html while strictly excluding /api requests from cache', async () => {
    const origin = 'https://calorie.example.com';

    function makeSwResponse(
      body: string,
      options: {
        status?: number;
        type?: ResponseType;
        contentType?: string;
      } = {}
    ): Response {
      const res = new Response(body, {
        status: options.status ?? 200,
        headers: options.contentType
          ? { 'Content-Type': options.contentType }
          : undefined,
      });
      Object.defineProperty(res, 'type', {
        configurable: true,
        value: options.type ?? 'basic',
      });
      return res;
    }

    const builtIndexHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="stylesheet" crossorigin href="/assets/index-def456.css" />
    <link rel="modulepreload" href="/assets/vendor-999.js" />
    <link rel="stylesheet" href="https://cdn.example.net/external.css" />
    <script type="module" crossorigin src="/assets/index-abc123.js"></script>
    <script src="/api/not-a-static-asset.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`;

    const cacheStorage = new Map<string, Map<string, Response>>();
    const normalizeKey = (req: RequestInfo | URL): string => {
      const raw =
        typeof req === 'string'
          ? req
          : req instanceof URL
            ? req.href
            : req.url;
      return new URL(raw, origin).href;
    };

    const swFetch = vi.fn(async (input: RequestInfo | URL) => {
      const href = normalizeKey(input);
      const pathname = new URL(href).pathname;
      if (pathname === '/' || pathname === '/index.html') {
        return makeSwResponse(builtIndexHtml, { contentType: 'text/html' });
      }
      if (pathname === '/assets/index-abc123.js') {
        return makeSwResponse('console.log("app bundle");', {
          contentType: 'application/javascript',
        });
      }
      if (pathname === '/assets/index-def456.css') {
        return makeSwResponse('body { color: #111; }', {
          contentType: 'text/css',
        });
      }
      if (pathname === '/assets/vendor-999.js') {
        return makeSwResponse('export const vendor = 1;', {
          contentType: 'application/javascript',
        });
      }
      if (pathname === '/assets/server-error.js') {
        return makeSwResponse('error', { status: 500 });
      }
      if (pathname === '/assets/opaque.js') {
        return makeSwResponse('opaque', { status: 200, type: 'opaque' });
      }
      return makeSwResponse(`asset:${pathname}`);
    });

    const swCaches = {
      async open(name: string) {
        let store = cacheStorage.get(name);
        if (!store) {
          store = new Map<string, Response>();
          cacheStorage.set(name, store);
        }
        return {
          async addAll(urls: string[]) {
            for (const u of urls) {
              const res = await swFetch(u);
              if (!res.ok) {
                throw new Error(`Failed to cache ${u}: ${res.status}`);
              }
              store!.set(normalizeKey(u), res.clone());
            }
          },
          async put(req: RequestInfo | URL, res: Response) {
            store!.set(normalizeKey(req), res.clone());
          },
          async match(req: RequestInfo | URL) {
            const found = store!.get(normalizeKey(req));
            return found ? found.clone() : undefined;
          },
        };
      },
      async keys() {
        return Array.from(cacheStorage.keys());
      },
      async delete(name: string) {
        return cacheStorage.delete(name);
      },
    };

    const listeners = new Map<string, Array<(event: unknown) => void>>();
    const swSelf = {
      location: new URL(`${origin}/sw.js`),
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      clients: { claim: vi.fn().mockResolvedValue(undefined) },
      addEventListener(type: string, handler: (event: unknown) => void) {
        const list = listeners.get(type) ?? [];
        list.push(handler);
        listeners.set(type, list);
      },
    };

    // Execute the real public/sw.js inside the minimal SW harness
    const evaluateSw = new Function(
      'self',
      'caches',
      'fetch',
      'Response',
      'URL',
      swSource
    );
    evaluateSw(swSelf, swCaches, swFetch, Response, URL);

    // 1. Trigger install -> precaches app shell AND /assets/* bundles from /index.html
    const installPromises: Array<Promise<unknown>> = [];
    for (const handler of listeners.get('install') ?? []) {
      handler({
        waitUntil: (p: Promise<unknown>) => installPromises.push(p),
      });
    }
    await Promise.all(installPromises);
    expect(swSelf.skipWaiting).toHaveBeenCalledTimes(1);

    const cacheName = Array.from(cacheStorage.keys())[0]!;
    const cachedKeys = Array.from(cacheStorage.get(cacheName)!.keys());
    expect(cachedKeys).toContain(`${origin}/index.html`);
    expect(cachedKeys).toContain(`${origin}/assets/index-abc123.js`);
    expect(cachedKeys).toContain(`${origin}/assets/index-def456.css`);
    expect(cachedKeys).toContain(`${origin}/assets/vendor-999.js`);
    // Cross-origin and /api URLs must never be precached
    expect(cachedKeys).not.toContain('https://cdn.example.net/external.css');
    expect(cachedKeys).not.toContain(`${origin}/api/not-a-static-asset.js`);

    // 2. Trigger activate -> deletes stale shell caches and claims clients
    cacheStorage.set('calorie-calculator-shell-v0', new Map());
    const activatePromises: Array<Promise<unknown>> = [];
    for (const handler of listeners.get('activate') ?? []) {
      handler({
        waitUntil: (p: Promise<unknown>) => activatePromises.push(p),
      });
    }
    await Promise.all(activatePromises);
    expect(cacheStorage.has('calorie-calculator-shell-v0')).toBe(false);
    expect(swSelf.clients.claim).toHaveBeenCalledTimes(1);

    // Helper to dispatch a fetch event to public/sw.js
    function dispatchFetch(request: {
      url: string;
      method?: string;
      mode?: string;
    }): Promise<Response> | null {
      let responded: Promise<Response> | null = null;
      const event = {
        request: {
          url: request.url,
          method: request.method ?? 'GET',
          mode: request.mode ?? 'cors',
        },
        respondWith: (p: Promise<Response>) => {
          responded = p;
        },
      };
      for (const handler of listeners.get('fetch') ?? []) {
        handler(event);
      }
      return responded;
    }

    // 3. /api, cross-origin, and non-GET requests are strictly network-only (not intercepted)
    expect(dispatchFetch({ url: `${origin}/api`, method: 'POST' })).toBeNull();
    expect(dispatchFetch({ url: `${origin}/api`, method: 'GET' })).toBeNull();
    expect(
      dispatchFetch({
        url: `${origin}/api/v1/chat/completions`,
        method: 'GET',
      })
    ).toBeNull();
    expect(
      dispatchFetch({
        url: 'https://api.deepseek.com/chat/completions',
        method: 'GET',
      })
    ).toBeNull();
    expect(
      dispatchFetch({ url: `${origin}/assets/index-abc123.js`, method: 'PUT' })
    ).toBeNull();

    // 4. Offline launch right after first visit serves /index.html AND /assets/* from cache
    swFetch.mockRejectedValue(new TypeError('Offline'));
    const navResponse = await dispatchFetch({
      url: `${origin}/`,
      method: 'GET',
      mode: 'navigate',
    })!;
    expect(navResponse.status).toBe(200);
    expect(await navResponse.text()).toContain('/assets/index-abc123.js');

    const bundleResponse = await dispatchFetch({
      url: `${origin}/assets/index-abc123.js`,
      method: 'GET',
    })!;
    expect(bundleResponse.status).toBe(200);
    expect(await bundleResponse.text()).toContain('app bundle');

    // 5. Non-200 or opaque responses are never stored in cache
    swFetch.mockImplementation(async (input: RequestInfo | URL) => {
      const pathname = new URL(normalizeKey(input)).pathname;
      if (pathname === '/assets/server-error.js') {
        return makeSwResponse('error', { status: 500 });
      }
      return makeSwResponse('opaque', { status: 200, type: 'opaque' });
    });

    await dispatchFetch({
      url: `${origin}/assets/server-error.js`,
      method: 'GET',
    });
    await dispatchFetch({
      url: `${origin}/assets/opaque.js`,
      method: 'GET',
    });
    expect(
      cacheStorage.get(cacheName)!.has(`${origin}/assets/server-error.js`)
    ).toBe(false);
    expect(
      cacheStorage.get(cacheName)!.has(`${origin}/assets/opaque.js`)
    ).toBe(false);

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
