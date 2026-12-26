// VIN NOTE Service Worker (v7.2.1)
const CACHE_NAME = 'lvi-note-cache-v7.2.1';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.2.1",
  "./manifest.json?v=v7.2.1",
  "./logo.png?v=7.2.1",
  "./icon-192.png?v=7.2.1",
  "./icon-512.png?v=7.2.1",
  "./apple-touch-icon.png?v=7.2.1",
  "./favicon.ico?v=7.2.1",
  "./assets/CasesView-BIm4f6D_.js",
  "./assets/codec-CV7FGX1J.js",
  "./assets/CommandPalette-CJaaDl57.js",
  "./assets/DocsView-D5hV_eP-.js",
  "./assets/heic2any-BP29HlMx.js",
  "./assets/index-Br3Aw6w8.js",
  "./assets/index-CGXp5FCB.css",
  "./assets/jszip.min-ONIjczlb.js",
  "./assets/MobileViewHeader-pSrhYmKs.js",
  "./assets/PhotoAnnotatorModal-DMvy-O0r.js",
  "./assets/RevisionsModal-DCDTrHuX.js",
  "./assets/SyncCenterModal-DJW_2kNs.js",
  "./assets/TableView-DrYXzlmX.js",
  "./assets/TasksView-V468v8oi.js",
  "./assets/ThemeGalleryModal-fLeFuZuB.js",
  "./assets/UncategorizedView-Dmea2yn-.js",
  "./assets/vendor-DfSZOHK1.js"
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
  if (url.pathname.endsWith('/oauth_bridge.html')) return;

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
