// VIN NOTE Service Worker (v5.1.0)
const CACHE_NAME = 'lvi-note-cache-v5.1.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./oauth_bridge.html",
  "./native_bridge.js?v=v5.1.0",
  "./manifest.json?v=v5.1.0",
  "./logo.png?v=5.1.0",
  "./icon-192.png?v=5.1.0",
  "./icon-512.png?v=5.1.0",
  "./apple-touch-icon.png?v=5.1.0",
  "./favicon.ico?v=5.1.0",
  "./assets/codec-DUqM1IKb.js",
  "./assets/heic2any-DqAVZePU.js",
  "./assets/index-Bt4bzGCa.css",
  "./assets/index-FBRcdoTs.js",
  "./assets/vendor-CAQ3wcX3.js"
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] 部分靜態資源預快取略過:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : Promise.resolve()))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      });
    })
  );
});
