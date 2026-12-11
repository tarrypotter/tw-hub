/* 친교실 3D 서비스 워커 — 앱 셸과 three.js 모듈을 캐시한다 */
const VERSION = 'space3d-v1.1.0';
const SHELL = [
  './',
  './index.html',
  './css/style.css',
  './js/main.js',
  './js/world.js',
  './js/controls.js',
  './js/textures.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

function put(req, res) {
  if (!res || !res.ok) return;
  try {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
  } catch (e) {}
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;

  // three.js CDN: 캐시 먼저, 뒤에서 갱신
  if (!sameOrigin) {
    if (!/cdn\.jsdelivr\.net$/.test(url.hostname)) return;
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req)
          .then((res) => {
            put(req, res);
            return res;
          })
          .catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // 앱 셸: 캐시 먼저 (오프라인에서도 열린다)
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        fetch(req)
          .then((res) => put(req, res))
          .catch(() => {});
        return hit;
      }
      return fetch(req)
        .then((res) => {
          put(req, res);
          return res;
        })
        .catch(() => {
          if (req.mode === 'navigate') return caches.match('./index.html');
          return new Response('', { status: 504 });
        });
    })
  );
});
