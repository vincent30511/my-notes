// VIN NOTE Service Worker (v6.1.1)
const CACHE_NAME = 'lvi-note-cache-v6.1.1';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v6.1.1",
  "./manifest.json?v=v6.1.1",
  "./logo.png?v=6.1.1",
  "./icon-192.png?v=6.1.1",
  "./icon-512.png?v=6.1.1",
  "./apple-touch-icon.png?v=6.1.1",
  "./favicon.ico?v=6.1.1",
  "./assets/CasesView-s2fw7K1X.js",
  "./assets/codec-CzfAVcsh.js",
  "./assets/CommandPalette--DBvnXNB.js",
  "./assets/DocsView-QghaPUEp.js",
  "./assets/heic2any-BMNmXXec.js",
  "./assets/index-C84OZskp.css",
  "./assets/index-CWfepsMj.js",
  "./assets/jszip.min-9qcmlRwH.js",
  "./assets/MobileViewHeader-BNtsOndD.js",
  "./assets/PhotoAnnotatorModal-6nBUaVQ3.js",
  "./assets/RevisionsModal-DXL1gwsU.js",
  "./assets/SyncCenterModal-ClfVcLQT.js",
  "./assets/TableView-CZUw_5zE.js",
  "./assets/TasksView-DgTKkGvw.js",
  "./assets/UncategorizedView-DDMRtl0S.js",
  "./assets/vendor-k-GsddSE.js"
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
