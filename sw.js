// ============================================
// CAMPDALISAN PWA — Service Worker (sw.js)
// ============================================

const CACHE_NAME = 'campdalisan-v21';
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/shop.html',
  '/cart.html',
  '/css/main.css',
  '/js/app.js',
  '/js/booking.js',
  '/js/cart.js',
  '/img/campdalisanlogo.png',
];

// Install
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

// Activate — clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // API — network only, no cache
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // HTML — network first, fallback to cache
  if (request.mode === 'navigate') {
    const cacheablePages = new Set(['/', '/index.html', '/shop.html', '/cart.html', '/checkout.html']);
    const mayCache = cacheablePages.has(url.pathname) && !url.search;
    // Authentication, admin, account, and confirmation pages always use the browser network directly.
    if (!mayCache) return;
    event.respondWith(
      fetch(request)
        .then(resp => {
          if (resp.ok && mayCache) {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then(c => c.put(request, clone));
          }
          return resp;
        })
        .catch(() =>
          caches.match(request).then(cached => cached || caches.match(OFFLINE_URL))
        )
    );
    return;
  }

  // Assets — cache first
  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(resp => {
        if (!resp || resp.status !== 200 || resp.type === 'opaque') return resp;
        const clone = resp.clone();
        caches.open(CACHE_NAME).then(c => c.put(request, clone));
        return resp;
      });
    })
  );
});
