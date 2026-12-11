/* 말씀 암송 PWA — 셸은 캐시 우선, verses.json은 네트워크 우선(새 구절 커밋이 바로 반영) */
const VERSION = 'recite-v1.4.0d';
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
    caches.open(VERSION).then((c) => Promise.all(
      SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))
    )).then(() => self.skipWaiting())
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

/* 구절 목록은 항상 새것을 먼저: 저장소에 커밋만 해도 앱에 바로 뜨게 */
function networkFirst(req, ms) {
  const url = new URL(req.url);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => { if (!settled) { settled = true; resolve(res || Response.error()); } };
    const timer = setTimeout(() => {
      caches.match(req, { ignoreSearch: true }).then((c) => finish(c || Response.error()));
    }, ms);
    fetch(req).then((res) => {
      clearTimeout(timer);
      if (res && res.ok) { cachePut(new Request(url.origin + url.pathname), res); finish(res); return; }
      caches.match(req, { ignoreSearch: true }).then((c) => finish(c || res || Response.error()));
    }).catch(() => {
      clearTimeout(timer);
      caches.match(req, { ignoreSearch: true }).then((c) => finish(c || Response.error()));
    });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (/\/verses\.json$/.test(url.pathname)) {
    e.respondWith(networkFirst(req, 2500));
    return;
  }
  if (req.mode === 'navigate' || /\/index\.html$/.test(url.pathname)) {
    e.respondWith(
      fetch(req).then((res) => { cachePut(new Request('./index.html'), res.clone()); return res; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => { cachePut(req, res.clone()); return res; })
      .catch(() => caches.match('./index.html')))
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'skip-waiting') self.skipWaiting();
});
