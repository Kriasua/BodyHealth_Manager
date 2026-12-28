export const STATIC_CACHE_PREFIX = 'calorie-calculator-shell-';
export const STATIC_CACHE_NAME = `${STATIC_CACHE_PREFIX}v1`;

export const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
] as const;

export type CacheStrategy = 'network-only' | 'network-first' | 'cache-first';

export interface RequestDescriptor {
  url: string;
  method: string;
  mode?: string;
}

export interface ResponseDescriptor {
  ok: boolean;
  status: number;
  type?: string;
}

export function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

export function resolveRequestStrategy(
  request: RequestDescriptor,
  origin: string
): CacheStrategy {
  if (request.method.toUpperCase() !== 'GET') {
    return 'network-only';
  }

  let parsed: URL;
  try {
    parsed = new URL(request.url, origin);
  } catch {
    return 'network-only';
  }

  if (parsed.origin !== origin) {
    return 'network-only';
  }

  if (isApiPath(parsed.pathname)) {
    return 'network-only';
  }

  if (request.mode === 'navigate') {
    return 'network-first';
  }

  return 'cache-first';
}

export function isCacheableResponse(response: ResponseDescriptor): boolean {
  if (!response.ok || response.status !== 200) {
    return false;
  }
  if (response.type && response.type !== 'basic') {
    return false;
  }
  return true;
}
