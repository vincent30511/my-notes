// VIN NOTE Service Worker (v7.5.1)
const CACHE_NAME = 'lvi-note-cache-v7.5.1';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.5.1",
  "./manifest.json?v=v7.5.1",
  "./logo.png?v=7.5.1",
  "./icon-192.png?v=7.5.1",
  "./icon-512.png?v=7.5.1",
  "./apple-touch-icon.png?v=7.5.1",
  "./favicon.ico?v=7.5.1",
  "./assets/ai-Ckd4VFQD.js",
  "./assets/AiAssistantDrawer-DFwJYSae.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-DoOYixx9.js",
  "./assets/codec-D5zKp9Fq.js",
  "./assets/CommandPalette-DjBHUXJf.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-TAFQ1yK8.js",
  "./assets/exceljs.min-BiBBumQ-.js",
  "./assets/heic2any-CB_9K3Te.js",
  "./assets/index-CJllrwAM.css",
  "./assets/index-CL7MGtgU.js",
  "./assets/jszip.min-_mhvgSNg.js",
  "./assets/MobileViewHeader-cREkhweK.js",
  "./assets/PhotoAnnotatorModal-qG28Uqj_.js",
  "./assets/pptxgen.es-CTS8K2H-.js",
  "./assets/RevisionsModal-KxEnwnkQ.js",
  "./assets/SyncCenterModal-F20os1OD.js",
  "./assets/TableView-C9SnwFmO.js",
  "./assets/TasksView-DeNE9LH1.js",
  "./assets/ThemeGalleryModal-8C9egrM7.js",
  "./assets/UncategorizedView-DBYqopMG.js",
  "./assets/vendor-BT6HO798.js",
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
