const STATIC_CACHE_PREFIX = 'calorie-calculator-shell-';
const STATIC_CACHE_NAME = `${STATIC_CACHE_PREFIX}v1`;

const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

function isApiPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function isCacheableResponse(response) {
  return Boolean(
    response &&
      response.ok &&
      response.status === 200 &&
      response.type === 'basic'
  );
}

function extractSameOriginAssetsFromHtml(html) {
  const discovered = new Set();
  const shellSet = new Set(APP_SHELL_ASSETS);
  const tagPattern =
    /<(?:script\b[^>]*\bsrc|link\b[^>]*\bhref)\s*=\s*["']([^"']+)["']/gi;

  let match;
  while ((match = tagPattern.exec(html)) !== null) {
    const rawUrl = match[1];
    if (!rawUrl) continue;

    let resolved;
    try {
      resolved = new URL(rawUrl, self.location.origin);
    } catch {
      continue;
    }

    if (resolved.origin !== self.location.origin) {
      continue;
    }
    if (isApiPath(resolved.pathname)) {
      continue;
    }

    const assetPath = `${resolved.pathname}${resolved.search}`;
    if (!shellSet.has(assetPath)) {
      discovered.add(assetPath);
    }
  }

  return Array.from(discovered);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(APP_SHELL_ASSETS);

        const indexResponse = await fetch('/index.html');
        if (indexResponse && indexResponse.ok) {
          const html = await indexResponse.text();
          const discoveredAssets = extractSameOriginAssetsFromHtml(html);
          if (discoveredAssets.length > 0) {
            await cache.addAll(discoveredAssets);
          }
        }
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(STATIC_CACHE_PREFIX) &&
                key !== STATIC_CACHE_NAME
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (including POST /api)
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // Never intercept cross-origin requests or /api proxy routes
  if (url.origin !== self.location.origin || isApiPath(url.pathname)) {
    return;
  }

  // App shell navigation: network-first with cached shell fallback for offline instant load
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            void caches
              .open(STATIC_CACHE_NAME)
              .then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(STATIC_CACHE_NAME);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            Response.error()
          );
        })
    );
    return;
  }

  // Same-origin static assets: cache-first with network fallback
  event.respondWith(
    caches.open(STATIC_CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) {
        return cached;
      }

      const response = await fetch(request);
      if (isCacheableResponse(response)) {
        void cache.put(request, response.clone());
      }
      return response;
    })
  );
});
