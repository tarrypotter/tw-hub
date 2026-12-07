/* TW HUB service worker — shell + wasm + catalog, nothing else */
const VERSION = 'twhub-v2.2.0';
const SHELL = [
  './',
  './index.html',
  './assets/app.css',
  './assets/app.js',
  './assets/firebase.js',
  './catalog.json',
  './wasm/twhub_engine.wasm',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon-32.png',
];
const CACHEABLE = /\.(?:css|js|json|wasm|png|svg|webp|woff2)$/;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then(async (c) => {
      await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
      self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const inScope = url.pathname.startsWith(self.registration.scope.replace(self.location.origin, ''));
  if (!inScope) return;

  // the hub page itself: network first, cached copy when offline
  if (req.mode === 'navigate') {
    const isHub = /\/tw-hub\/(?:index\.html)?$/.test(url.pathname) || url.pathname === new URL(self.registration.scope).pathname;
    if (!isHub) return; // sub apps keep their own service workers and network
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // static assets: serve cache, refresh in the background
  if (CACHEABLE.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached);
        return cached || net;
      })
    );
  }
});
