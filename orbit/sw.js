/* ORBIT ONE service worker — app shell + the five embedded apps */
const VERSION = 'orbitone-v1.0.0';
const SHELL = [
  './', './index.html', './manifest.json',
  './_apps/orbit.html', './_apps/pocket.html', './_apps/budget.html',
  './_apps/splitpay.html', './_apps/sleepwave.html',
  './_apps/vendor/bootstrap.min.css', './_apps/vendor/bootstrap.bundle.min.js',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png',
  './apple-touch-icon.png', './favicon-32.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => {
    await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  }));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  const home = new URL('./index.html', self.registration.scope).href;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(home, copy)).catch(() => {});
      return res;
    }).catch(async () => (await caches.match(home)) || (await caches.match(new URL('./', self.registration.scope).href)) || (await caches.match(req))));
    return;
  }
  e.respondWith(caches.match(req).then((cached) => {
    const net = fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => cached);
    return cached || net;
  }));
});
