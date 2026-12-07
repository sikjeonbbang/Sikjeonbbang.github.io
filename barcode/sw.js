/* sw.js — 오프라인 캐시. 앱 셸은 설치 시, 무거운 엔진은 사용 시 캐시. */
const VERSION = 'bct-v1.0.0';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/css/style.css',
  './assets/js/util.js',
  './assets/js/store.js',
  './assets/js/barcode.js',
  './assets/js/labels.js',
  './assets/js/scan.js',
  './assets/js/app.js',
  './vendor/bwip-js-min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-180.png'
];
/* 처음 한 번 온라인이면 함께 받아 두어, 나중에 오프라인에서도 PDF·ZIP·스캔이 동작하도록 */
const EXTRA = [
  './vendor/pdf-lib.min.js',
  './vendor/fontkit.umd.min.js',
  './vendor/jszip.min.js',
  './vendor/jsqr.js',
  './assets/fonts/NanumGothic-Regular.ttf'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL);
    try { await cache.addAll(EXTRA); } catch (e) { /* 오프라인 설치 등 — 나중에 런타임 캐시 */ }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 페이지 이동: 네트워크 우선, 실패 시 캐시된 index.html
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put('./index.html', res.clone());
        return res;
      } catch (e) {
        const cache = await caches.open(VERSION);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  // 그 밖의 자원: 캐시 우선 + 백그라운드 갱신
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);
    const network = fetch(req).then(res => {
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await network) || Response.error();
  })());
});
