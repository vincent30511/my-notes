// VIN NOTE Service Worker (v6.3.0)
const CACHE_NAME = 'lvi-note-cache-v6.3.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v6.3.0",
  "./manifest.json?v=v6.3.0",
  "./logo.png?v=6.3.0",
  "./icon-192.png?v=6.3.0",
  "./icon-512.png?v=6.3.0",
  "./apple-touch-icon.png?v=6.3.0",
  "./favicon.ico?v=6.3.0",
  "./assets/CasesView-DzbRWTAD.js",
  "./assets/codec-B72KUWwv.js",
  "./assets/CommandPalette-DKwqqaWk.js",
  "./assets/DocsView-Ca3zNPp-.js",
  "./assets/heic2any-C3LwgjfU.js",
  "./assets/index-CvExN17e.css",
  "./assets/index-D2e3Tgvh.js",
  "./assets/jszip.min-DI_MzjWx.js",
  "./assets/MobileViewHeader-DwzMGLa0.js",
  "./assets/PhotoAnnotatorModal-KFDbO483.js",
  "./assets/RevisionsModal-DsT89ZcA.js",
  "./assets/SyncCenterModal-XkS8cLoq.js",
  "./assets/TableView-CPhY353Y.js",
  "./assets/TasksView-3HA8yCkk.js",
  "./assets/UncategorizedView-Bb2qGDLX.js",
  "./assets/vendor-qsszFXiA.js"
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
