// ソフトテニス ダブルス乱数表 Service Worker
// アプリを更新したら VERSION を変えてください（古いキャッシュが入れ替わります）。
const VERSION = 'v1.0.2';
const APP = 'ranshu-app-' + VERSION;
const FONT = 'ranshu-font-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

// 同じドメイン（github.io）のほかのアプリの保存分は消さない。消すのは、このアプリの古い版だけ
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('ranshu-') && k !== APP && k !== FONT).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts：キャッシュ優先、裏で更新（オフラインでもフォントを維持）
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;

  // ページ本体：ネット優先（最新版を取得）、圏外ならキャッシュ
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(r => { const cp = r.clone(); caches.open(APP).then(c => c.put('./index.html', cp)); return r; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // その他（アイコン等）：キャッシュ優先
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
