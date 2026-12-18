// Only cache the public notebook shell. Never cache user pages, Next data,
// API traffic, authentication responses or manuscript content.
const CACHE = 'zagafy-notebook-v1';
const assets = ['/offline.html', '/offline.css', '/offline.js'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(assets.map(path => new Request(path, { credentials: 'omit', redirect: 'error', cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (assets.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) || fetch(request)));
  } else if (request.mode === 'navigate' && ['/', '/write', '/versions', '/flow'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      const page = await cache.match('/offline.html');
      return page || Response.error();
    }));
  }
});
