// VIN NOTE Service Worker (v6.5.0)
const CACHE_NAME = 'lvi-note-cache-v6.5.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v6.5.0",
  "./manifest.json?v=v6.5.0",
  "./logo.png?v=6.5.0",
  "./icon-192.png?v=6.5.0",
  "./icon-512.png?v=6.5.0",
  "./apple-touch-icon.png?v=6.5.0",
  "./favicon.ico?v=6.5.0",
  "./assets/CasesView-CJG-nFtE.js",
  "./assets/codec-D4lcZ-NR.js",
  "./assets/CommandPalette-k3Ncd_7D.js",
  "./assets/DocsView-BaH6CLPq.js",
  "./assets/heic2any-D8Vs0VTL.js",
  "./assets/index-DLU9SU3L.js",
  "./assets/index-tJiW0sa7.css",
  "./assets/jszip.min-lIPBouzV.js",
  "./assets/MobileViewHeader-DXzmz33I.js",
  "./assets/PhotoAnnotatorModal-Cx6BWFVj.js",
  "./assets/RevisionsModal-BwDwSQAP.js",
  "./assets/SyncCenterModal-CQUpyLzD.js",
  "./assets/TableView-Df93iSxW.js",
  "./assets/TasksView-Bh0MDrGb.js",
  "./assets/UncategorizedView-djdlKCv0.js",
  "./assets/vendor-BiR7ZzPn.js"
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
