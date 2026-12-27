// VIN NOTE Service Worker (v8.0.0)
const CACHE_NAME = 'lvi-note-cache-v8.0.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v8.0.0",
  "./manifest.json?v=v8.0.0",
  "./logo.png?v=8.0.0",
  "./icon-192.png?v=8.0.0",
  "./icon-512.png?v=8.0.0",
  "./apple-touch-icon.png?v=8.0.0",
  "./favicon.ico?v=8.0.0",
  "./assets/AiAssistantDrawer-vHuzOlkH.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-B8WGd38O.js",
  "./assets/codec-BLuSqRQ_.js",
  "./assets/CommandPalette-D0E2Us6N.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-Ca_caLLz.js",
  "./assets/exceljs.min-Bw9Ccz8H.js",
  "./assets/heic2any-DC-l9wyH.js",
  "./assets/index-CudQBwNh.js",
  "./assets/index-D8x1IQq9.css",
  "./assets/jszip.min-BVSVTmwx.js",
  "./assets/MobileViewHeader-ou76fNsT.js",
  "./assets/PhotoAnnotatorModal-DUlqbGLl.js",
  "./assets/pptxgen.es-BACWGBiL.js",
  "./assets/RevisionsModal-p68B6X-G.js",
  "./assets/SyncCenterModal-CkrASK5Y.js",
  "./assets/TableView-mAVmFR3-.js",
  "./assets/TasksView-oUpDPNRc.js",
  "./assets/ThemeGalleryModal-Ce8if8w4.js",
  "./assets/UncategorizedView-CNuXBI2x.js",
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
