// VIN NOTE Service Worker (v7.0.0)
const CACHE_NAME = 'lvi-note-cache-v7.0.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.0.0",
  "./manifest.json?v=v7.0.0",
  "./logo.png?v=7.0.0",
  "./icon-192.png?v=7.0.0",
  "./icon-512.png?v=7.0.0",
  "./apple-touch-icon.png?v=7.0.0",
  "./favicon.ico?v=7.0.0",
  "./assets/CasesView-CP0Ta3Ea.js",
  "./assets/codec-9dDodotU.js",
  "./assets/CommandPalette-Dr00nHKg.js",
  "./assets/DocsView-BIBO8zUl.js",
  "./assets/heic2any-CQ17li3o.js",
  "./assets/index-Bl6UnMXp.js",
  "./assets/index-RQOpNh2g.css",
  "./assets/jszip.min-D14nAj9r.js",
  "./assets/MobileViewHeader-DcaU4zIY.js",
  "./assets/PhotoAnnotatorModal-CQx8e4Dj.js",
  "./assets/RevisionsModal-BzhrW7C-.js",
  "./assets/SyncCenterModal-DjBthV3D.js",
  "./assets/TableView-yY65o91K.js",
  "./assets/TasksView-Lqqf8HKy.js",
  "./assets/ThemeGalleryModal-BzSffR4v.js",
  "./assets/UncategorizedView-CKfkeAo1.js",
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
