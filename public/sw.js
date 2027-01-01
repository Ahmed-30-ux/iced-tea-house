// Unified PWA service worker for the Iced Tea House staff app (online + offline).
const CACHE = 'ith-offline-v11';
const SHELL = [
  '/offline.html',
  '/manifest.webmanifest',
  '/orders/new',
  '/orders',
  '/products',
  '/orders/event-expenses',
];
const PULL_KEY = '/api/sync/pull';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((url) => c.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ith-offline-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function cacheFirst(req, cache) {
  const hit = await cache.match(req);
  if (hit) {
    fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); }).catch(() => {});
    return hit;
  }
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, cache, key, fallbacks = []) {
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      const copy = res.clone();
      cache.put(key, copy).catch(() => {});
    }
    return res;
  } catch (err) {
    for (const candidate of [key, ...fallbacks]) {
      const hit = await cache.match(candidate).catch(() => null);
      if (hit) return hit;
    }
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Staff catalog / snapshot JSON: network first, cached snapshot when offline.
  if (url.pathname === PULL_KEY) {
    event.respondWith(
      caches.open(CACHE).then((c) => networkFirst(req, c, PULL_KEY, null))
    );
    return;
  }

  const isRsc = req.headers.get('RSC') === '1' || url.searchParams.has('_rsc');
  if (req.mode === 'navigate' || isRsc) {
    const key = (isRsc ? 'rsc:' : 'page:') + url.pathname;
    event.respondWith(
      caches.open(CACHE).then((c) =>
        isRsc
          ? networkFirst(req, c, key, [])
          : networkFirst(req, c, key, [url.pathname, 'page:/orders/new', '/orders/new', '/offline.html'])
      ).catch(() => caches.match('/offline.html'))
    );
    return;
  }

  // Next.js chunks, images, manifest and other static assets: cache first.
  event.respondWith(
    caches.open(CACHE).then((c) => cacheFirst(req, c))
  );
});
