const cacheName = '__RABBITTREE_CACHE__';
const shell = '/index.html';
const precache = /* precache */ [];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([shell, ...precache].map((url) => new Request(url, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('rabbittree-shell-') && name !== cacheName).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'ACTIVATE_RABBITTREE_UPDATE') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      /^\/(?:api|uploads)(?:\/|$)/.test(url.pathname) ||
      request.headers.has('Authorization')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await (await caches.open(cacheName)).match(shell)) || Response.error()));
    return;
  }

  if (url.search || (!precache.includes(url.pathname) && !/^\/assets\/[\w.-]+-[\w-]{8,}\.(?:js|mjs|css|png|webp|svg|woff2?)$/.test(url.pathname))) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
      try { await cache.put(request, response.clone()); } catch { /* quota must not break online use */ }
    }
    return response;
  })());
});
