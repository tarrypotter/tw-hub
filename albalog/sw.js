/* 알바로그 — 서비스 워커 (scope: /tw-hub/albalog/)
   원칙
   - 이 SW는 /tw-hub/albalog/ 안의 요청만 다룹니다. 루트(/tw-hub/sw.js)와 다른 앱 SW는 건드리지 않습니다.
   - 캐시 이름은 알바로그 전용 접두사(albalog-v4-)를 써서 루트 허브 캐시(twp-hub-*)와 섞이지 않습니다.
   - 화면(HTML)은 네트워크 우선 → 새 배포가 바로 뜨고, 끊기면 캐시로 엽니다.
   - 아이콘·manifest 같은 고정 자산은 캐시 우선 + 뒤에서 갱신합니다. */
const VERSION = '4.5.0';
const CACHE = 'albalog-v4-shell-' + VERSION;
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

function inScope(url) {
  try { return url.href.indexOf(self.registration.scope) === 0; } catch (e) { return false; }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 하나가 실패해도 설치가 깨지지 않게 개별로 담습니다
    await Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.indexOf('albalog-v4-') === 0 && k !== CACHE).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

async function put(req, res) {
  if (!res || !res.ok || res.type === 'opaque') return;
  try { const cache = await caches.open(CACHE); await cache.put(req, res); } catch (e) { }
}

/* 브라우저 알림(보조) — 누르면 알바로그로 돌아옵니다 */
self.addEventListener('notificationclick', (event) => {
  try { event.notification.close(); } catch (e) { }
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.indexOf(self.registration.scope) === 0) { try { await c.focus(); } catch (e) { } return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow('./');
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  // 다른 출처(폰트·부트스트랩 CDN)는 그대로 네트워크로
  if (url.origin !== self.location.origin) return;
  // 알바로그 스코프 밖은 절대 가로채지 않음
  if (!inScope(url)) return;

  // 화면 이동: 네트워크 우선 → 실패하면 캐시 → 그것도 없으면 index.html
  if (req.mode === 'navigate' || req.destination === 'document') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const idx = await caches.match('./index.html');
        if (idx) return idx;
        return new Response('오프라인 상태예요. 인터넷에 연결한 뒤 다시 열어 주세요.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // 고정 자산: 캐시 우선 + 백그라운드 갱신
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) {
      fetch(req).then((res) => put(req, res)).catch(() => { });
      return hit;
    }
    try {
      const res = await fetch(req);
      put(req, res.clone());
      return res;
    } catch (e) {
      return new Response('', { status: 504 });
    }
  })());
});
