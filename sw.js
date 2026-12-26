// VIN NOTE Service Worker (v7.2.2)
const CACHE_NAME = 'lvi-note-cache-v7.2.2';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.2.2",
  "./manifest.json?v=v7.2.2",
  "./logo.png?v=7.2.2",
  "./icon-192.png?v=7.2.2",
  "./icon-512.png?v=7.2.2",
  "./apple-touch-icon.png?v=7.2.2",
  "./favicon.ico?v=7.2.2",
  "./assets/CasesView-C4TMBeLA.js",
  "./assets/codec-CV7FGX1J.js",
  "./assets/CommandPalette-DNKsHX4x.js",
  "./assets/DocsView-nmgAfwQJ.js",
  "./assets/heic2any-BP29HlMx.js",
  "./assets/index-DPxisiso.css",
  "./assets/index-IbAyFYoy.js",
  "./assets/jszip.min-ONIjczlb.js",
  "./assets/MobileViewHeader-CbPtwhKG.js",
  "./assets/PhotoAnnotatorModal-zvr2bjQV.js",
  "./assets/RevisionsModal-Ux1keK9O.js",
  "./assets/SyncCenterModal-Box3E_ly.js",
  "./assets/TableView-Bmalbnqi.js",
  "./assets/TasksView-Dg6tL8cS.js",
  "./assets/ThemeGalleryModal-6PEAmFgI.js",
  "./assets/UncategorizedView-BsX9Ceom.js",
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
