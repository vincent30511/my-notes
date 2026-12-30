// VIN NOTE Service Worker (v8.1.0)
const CACHE_NAME = 'lvi-note-cache-v8.1.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v8.1.0",
  "./manifest.json?v=v8.1.0",
  "./logo.png?v=8.1.0",
  "./icon-192.png?v=8.1.0",
  "./icon-512.png?v=8.1.0",
  "./apple-touch-icon.png?v=8.1.0",
  "./favicon.ico?v=8.1.0",
  "./assets/AiAssistantDrawer-jHtOnE3v.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-Yf-4lVGr.js",
  "./assets/codec-BLuSqRQ_.js",
  "./assets/CommandPalette-vSaXQ3mc.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-BXrjluk0.js",
  "./assets/exceljs.min-Bw9Ccz8H.js",
  "./assets/heic2any-DC-l9wyH.js",
  "./assets/index-D3W1PPg_.js",
  "./assets/index-paZfalyr.css",
  "./assets/jszip.min-BVSVTmwx.js",
  "./assets/MobileViewHeader-URU5Pgt5.js",
  "./assets/PhotoAnnotatorModal-D1KD_FHF.js",
  "./assets/pptxgen.es-CktyByx2.js",
  "./assets/RevisionsModal-E9KOiB0T.js",
  "./assets/SyncCenterModal-C40feCPK.js",
  "./assets/TableView-BgR5FnH7.js",
  "./assets/TasksView-UoRxnjhX.js",
  "./assets/ThemeGalleryModal-CTHeBA4q.js",
  "./assets/UncategorizedView-IivfGt8x.js",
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
