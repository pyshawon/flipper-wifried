// Offline support for the browser build. Network first, so a deploy shows up on
// the next load; the cache is only for when there is no network.
const CACHE = 'wifried-web-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const network = fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok && res.type === 'basic') {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
      return res;
    }
    if (res.status >= 500) return cached().then((c) => c || res);
    return res;
  });
  e.respondWith(network.catch(() => cached().then((c) => c || Response.error())));
});
