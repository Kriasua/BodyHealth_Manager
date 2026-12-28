export async function registerServiceWorker(
  swUrl = '/sw.js'
): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !navigator.serviceWorker ||
    typeof navigator.serviceWorker.register !== 'function'
  ) {
    return null;
  }

  try {
    return await navigator.serviceWorker.register(swUrl, { scope: '/' });
  } catch {
    return null;
  }
}
