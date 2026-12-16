const APP_BASE = self.registration.scope;
const CACHE_PREFIX = 'silent-core-';
const CACHE = 'silent-core-shell-v4';
const INDEX_URL = new URL('index.html', APP_BASE).href;
const SHELL = [
  new URL('./', APP_BASE).href,
  INDEX_URL,
  new URL('manifest.webmanifest', APP_BASE).href,
  new URL('icons/icon-192.svg', APP_BASE).href,
  new URL('icons/icon-512.svg', APP_BASE).href,
];
const STATIC_DESTINATIONS = new Set(['script', 'style', 'worker', 'image', 'font']);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache market data, Supabase requests, authentication, or API responses.
  if (/\/(rest\/v1|auth\/v1|functions\/v1|api)\//i.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(INDEX_URL, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(INDEX_URL)) ?? Response.error();
      }
    })());
    return;
  }

  const isManifest = url.pathname.endsWith('/manifest.webmanifest');
  if (!STATIC_DESTINATIONS.has(request.destination) && !isManifest) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    } catch {
      return cached ?? Response.error();
    }
  })());
});
