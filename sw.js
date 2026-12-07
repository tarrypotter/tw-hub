/* TW HUB service worker — shell + wasm + catalog, nothing else */
const VERSION = 'twhub-v2.3.0';
const BUILD = '2026-12-07T13:40Z';
const SHELL = [
  './',
  './index.html',
  './assets/app.css',
  './assets/app.js',
  './assets/app.css?v=' + BUILD,
  './assets/app.js?v=' + BUILD,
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
/* 새 셸과 섞이면 안 되는 파일: 짧은 타임아웃 안에 네트워크가 답하면 새 것을, 아니면 캐시를 쓴다 */
const NETWORK_FIRST = [/\/assets\/app\.js$/, /\/assets\/app\.css$/, /\/catalog\.json$/];

function cachePut(req, res) {
  if (!res || !res.ok) return;
  const copy = res.clone();
  caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
}
function networkFirst(req, ms) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => { if (!settled) { settled = true; resolve(res); } };
    const timer = setTimeout(() => {
      caches.match(req).then((cached) => finish(cached || Response.error()));
    }, ms);
    fetch(req).then(async (res) => {
      clearTimeout(timer);
      if (res && res.ok) { cachePut(req, res); finish(res); return; }
      const cached = await caches.match(req);
      finish(cached || res || Response.error());
    }).catch(async () => {
      clearTimeout(timer);
      const cached = await caches.match(req);
      finish(cached || Response.error());
    });
  });
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION).then(async (c) => {
      await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
      self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter((k) => k !== VERSION && k.startsWith('twhub-'));
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    if (old.length) {
      const list = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
      list.forEach((c) => { try { c.postMessage({ type: 'sw-updated', version: VERSION }); } catch (err) {} });
    }
  })());
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'skip-waiting') self.skipWaiting();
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
        cachePut(new Request('./index.html'), res);
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // 셸과 섞이면 안 되는 파일: network-first (짧은 타임아웃 뒤 캐시 폴백)
  if (NETWORK_FIRST.some((re) => re.test(url.pathname))) {
    e.respondWith(networkFirst(req, 4000));
    return;
  }

  // static assets: serve cache, refresh in the background
  if (CACHEABLE.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req).then((res) => {
          cachePut(req, res);
          return res;
        }).catch(() => cached);
        return cached || net;
      })
    );
  }
});
