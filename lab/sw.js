/* APPVERSE — 오프라인 캐시 (v3)
   문서·목록은 네트워크 우선(항상 최신), 정적 자산은 캐시 우선 + 백그라운드 갱신.
   설치 즉시 새 버전으로 교체(skipWaiting + clients.claim). */
const CACHE = 'appverse-v3';
const CORE = [
  './', './index.html', './manifest.json', './apps.json',
  './apple-touch-icon.png', './icon-192.png', './icon-512.png',
  './icon-maskable-512.png', './favicon-32.png',
  './screenshots/home-390.png', './screenshots/explore-390.png', './screenshots/home-1440.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'PING') e.source?.postMessage('PONG');
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

const offlineDoc = () => new Response(
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>APPVERSE · 오프라인</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:#08080a;color:#f1f3fc;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
  '<div><div style="font-size:44px">🛰️</div><h1 style="font-size:20px;margin:12px 0 6px">오프라인입니다</h1>' +
  '<p style="color:#a4aaca;font-size:14px;line-height:1.6">한 번 연 화면은 캐시에서 열립니다.<br>연결이 돌아오면 새로고침해 주세요.</p></div></body>',
  { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  const isDoc = req.mode === 'navigate' || req.destination === 'document';
  const isAppsJson = url.origin === self.location.origin && url.pathname.endsWith('/apps.json');

  // 문서·앱 목록: 네트워크 우선, 실패 시 캐시 → 오프라인 안내
  if (isDoc || isAppsJson) {
    e.respondWith(
      fetch(req)
        .then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => { });
          return r;
        })
        .catch(() => caches.match(req).then((m) => m || (isDoc ? caches.match('./index.html') : undefined)).then((m) => m || (isDoc ? offlineDoc() : new Response('', { status: 504 }))))
    );
    return;
  }

  // 그 외(자체 정적 자산 + CDN 폰트/부트스트랩): 캐시 우선, 백그라운드 갱신
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((r) => {
        if (r && (r.ok || r.type === 'opaque')) {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => { });
        }
        return r;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
