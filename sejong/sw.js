/* 세종월드교회 앱 모음 PWA — 화면은 새것을 먼저(고친 게 바로 보이게), 아이콘만 캐시 우선 */
const VERSION = 'sejong-v1.0.0';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './favicon-32.png'
];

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

function cachePut(req, res) {
  if (!res || !res.ok) return;
  try {
    const copy = res.clone();
    caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
  } catch (err) {}
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 페이지는 네트워크 우선 — 새 링크나 고친 글이 캐시에 묵지 않게 */
  if (req.mode === 'navigate' || /\/index\.html$/.test(url.pathname) || /\/sejong\/?$/.test(url.pathname)) {
    e.respondWith(
      fetch(req)
        .then((res) => { cachePut(new Request('./index.html'), res.clone()); return res; })
        .catch(() => caches.match('./index.html').then((c) => c || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => { cachePut(req, res.clone()); return res; }))
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'skip-waiting') self.skipWaiting();
});
