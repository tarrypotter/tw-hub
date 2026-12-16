/* SEC LAB 서비스 워커 — 앱 셸을 캐시하되 새 배포는 바로 받아온다 */
const VERSION = 'seclab-v1.0.0';
const SHELL = [
  './',
  './index.html',
  './style.css?v=1.0.0',
  './app.js?v=1.0.0',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

const isHTML = (req, url) =>
  req.mode === 'navigate' ||
  (req.headers.get('accept') || '').includes('text/html') ||
  url.pathname.endsWith('/');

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
  if (url.origin !== location.origin) return;

  // 문서: 네트워크 우선, 캐시는 오프라인 대비
  if (isHTML(req, url)) {
    e.respondWith(
      fetch(new Request(req, { cache: 'no-store' }))
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // 정적 자원: 캐시 먼저 주고, 뒤에서 no-store로 다시 받아 갱신
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(new Request(req, { cache: 'no-store' }))
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
