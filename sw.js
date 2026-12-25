// VIN NOTE Service Worker (v7.1.1)
const CACHE_NAME = 'lvi-note-cache-v7.1.1';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.1.1",
  "./manifest.json?v=v7.1.1",
  "./logo.png?v=7.1.1",
  "./icon-192.png?v=7.1.1",
  "./icon-512.png?v=7.1.1",
  "./apple-touch-icon.png?v=7.1.1",
  "./favicon.ico?v=7.1.1",
  "./assets/CasesView-C5dKAbZi.js",
  "./assets/codec-9dDodotU.js",
  "./assets/CommandPalette-C3eT1ELo.js",
  "./assets/DocsView-D_2OCrtL.js",
  "./assets/heic2any-CQ17li3o.js",
  "./assets/index-BWmSgshW.css",
  "./assets/index-CsMDSlkG.js",
  "./assets/jszip.min-D14nAj9r.js",
  "./assets/MobileViewHeader-BLbC5RbF.js",
  "./assets/PhotoAnnotatorModal-xLnsncuY.js",
  "./assets/RevisionsModal-CM35AfbB.js",
  "./assets/SyncCenterModal-D6Mik_uk.js",
  "./assets/TableView-CGg0txmE.js",
  "./assets/TasksView-uhkYTBoT.js",
  "./assets/ThemeGalleryModal-BMXbdGRN.js",
  "./assets/UncategorizedView-C5Q3wUS2.js",
  "./assets/vendor-vA7O8Za2.js"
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
