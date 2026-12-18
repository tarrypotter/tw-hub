/* 세종월드교회 앱 모음 PWA
   - 화면(index)은 네트워크 우선: 고친 내용이 캐시에 묵지 않게
   - 아이콘·매니페스트는 캐시 우선 + 뒤에서 갱신
   - 새 버전은 기다리지 않고 바로 활성화 */
const VERSION = 'sejong-v2.0.2';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon-32.png'
];
const NETWORK_TIMEOUT = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function put(req, res) {
  if (!res || !res.ok) return;
  try {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
  } catch (err) {}
}

function timeout(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms, null));
}

function isPage(url, req) {
  return req.mode === 'navigate' || /\/index\.html$/.test(url.pathname) || /\/sejong\/?$/.test(url.pathname);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isPage(url, req)) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const res = await Promise.race([fetch(req, { cache: 'no-cache' }), timeout(NETWORK_TIMEOUT)]);
        if (res) {
          put(new Request('./index.html'), res.clone());
          return res;
        }
      } catch (err) {}
      return (await cache.match(req)) || (await cache.match('./index.html')) || (await cache.match('./')) || fetch(req);
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req);
    if (hit) {
      fetch(req).then((res) => put(req, res)).catch(() => {});
      return hit;
    }
    try {
      const res = await fetch(req);
      put(req, res.clone());
      return res;
    } catch (err) {
      return hit || Response.error();
    }
  })());
});

self.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.type === 'SKIP_WAITING' || e.data.type === 'skip-waiting') self.skipWaiting();
});
