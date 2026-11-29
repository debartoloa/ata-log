/**
 * ATALog Service Worker
 * Strategia: Network-First con fallback Cache per asset locali (percorsi relativi ./)
 */

const CACHE_NAME = 'atalog-v1.1.0';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css?v=1.1.0',
  './js/config.js?v=1.1.0',
  './js/time-engine.js?v=1.1.0',
  './js/qr-gen.js?v=1.1.0',
  './js/qr-scanner.js?v=1.1.0',
  './js/offline-queue.js?v=1.1.0',
  './js/super-auth.js?v=1.1.0',
  './js/storage.js?v=1.1.0',
  './js/api.js?v=1.1.0',
  './js/export.js?v=1.1.0',
  './js/ui-kiosk.js?v=1.1.0',
  './js/ui-admin.js?v=1.1.0',
  './js/app.js?v=1.1.0',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Bypass chiamate esterne (es. Supabase API)
  if (url.origin !== self.location.origin || url.hostname.endsWith('supabase.co')) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: false });
        if (cached) return cached;
        const cachedNoQuery = await caches.match(url.pathname);
        if (cachedNoQuery) return cachedNoQuery;
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Risorsa non disponibile offline', {
          status: 503,
          statusText: 'Offline'
        });
      })
  );
});
