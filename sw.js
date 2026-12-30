// VIN NOTE Service Worker (v8.1.1)
const CACHE_NAME = 'lvi-note-cache-v8.1.1';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v8.1.1",
  "./manifest.json?v=v8.1.1",
  "./logo.png?v=8.1.1",
  "./icon-192.png?v=8.1.1",
  "./icon-512.png?v=8.1.1",
  "./apple-touch-icon.png?v=8.1.1",
  "./favicon.ico?v=8.1.1",
  "./assets/AiAssistantDrawer-Q51jYk9A.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-BrTpXGCc.js",
  "./assets/codec-BLuSqRQ_.js",
  "./assets/CommandPalette-Ctkej2co.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-CmbOCOCu.js",
  "./assets/exceljs.min-Bw9Ccz8H.js",
  "./assets/heic2any-DC-l9wyH.js",
  "./assets/index-BYfhX-hq.js",
  "./assets/index-paZfalyr.css",
  "./assets/jszip.min-BVSVTmwx.js",
  "./assets/MobileViewHeader-CevO4s6r.js",
  "./assets/PhotoAnnotatorModal-B32TV9tp.js",
  "./assets/pptxgen.es-Azwf4V7h.js",
  "./assets/RevisionsModal-BJ22TMXw.js",
  "./assets/SyncCenterModal-DBiqaIRM.js",
  "./assets/TableView-Bh5Scb-r.js",
  "./assets/TasksView-Dk6kL5xk.js",
  "./assets/ThemeGalleryModal-D3VyWzNE.js",
  "./assets/UncategorizedView-DXXIQshX.js",
  "./assets/vendor-D21VkCpR.js",
  "./assets/__vite-browser-external-BIHI7g3E.js"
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
