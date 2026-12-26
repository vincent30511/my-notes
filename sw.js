// VIN NOTE Service Worker (v7.3.0)
const CACHE_NAME = 'lvi-note-cache-v7.3.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.3.0",
  "./manifest.json?v=v7.3.0",
  "./logo.png?v=7.3.0",
  "./icon-192.png?v=7.3.0",
  "./icon-512.png?v=7.3.0",
  "./apple-touch-icon.png?v=7.3.0",
  "./favicon.ico?v=7.3.0",
  "./assets/ai-DIyUB4vh.js",
  "./assets/AiAssistantDrawer-DVv3CxWM.js",
  "./assets/canvasAnnotator-BiKuEnOB.js",
  "./assets/CasesView-CbtDurwR.js",
  "./assets/codec-Bl1ZnYol.js",
  "./assets/CommandPalette-DgXbpE8Z.js",
  "./assets/DocsView-BSgMDEr8.js",
  "./assets/heic2any-si6DtLr8.js",
  "./assets/index-6k8S9TWt.js",
  "./assets/index-BuCYipPW.css",
  "./assets/jszip.min-DB-6AhKd.js",
  "./assets/MobileViewHeader-YQkrIGK2.js",
  "./assets/PhotoAnnotatorModal-Bp8cCugY.js",
  "./assets/RevisionsModal-CWKCYe2a.js",
  "./assets/SyncCenterModal-Ttxd3Zx5.js",
  "./assets/TableView-CpPnJtm8.js",
  "./assets/TasksView-pJdJ928g.js",
  "./assets/ThemeGalleryModal-ku92stB5.js",
  "./assets/UncategorizedView-CHYxyKaM.js",
  "./assets/vendor-D93HKpWr.js"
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
