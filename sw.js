// VIN NOTE Service Worker (v8.1.2)
const CACHE_NAME = 'lvi-note-cache-v8.1.2';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v8.1.2",
  "./manifest.json?v=v8.1.2",
  "./logo.png?v=8.1.2",
  "./icon-192.png?v=8.1.2",
  "./icon-512.png?v=8.1.2",
  "./apple-touch-icon.png?v=8.1.2",
  "./favicon.ico?v=8.1.2",
  "./assets/AiAssistantDrawer-D6SvYHSI.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-CTVEGYdM.js",
  "./assets/codec-BLuSqRQ_.js",
  "./assets/CommandPalette-COHP64yf.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-B0xNk1u3.js",
  "./assets/exceljs.min-Bw9Ccz8H.js",
  "./assets/heic2any-DC-l9wyH.js",
  "./assets/index-BHzSHUdQ.js",
  "./assets/index-C3KuD9bX.css",
  "./assets/jszip.min-BVSVTmwx.js",
  "./assets/MobileViewHeader-Cn6n6kYA.js",
  "./assets/PhotoAnnotatorModal-BAQ7Gbdg.js",
  "./assets/pptxgen.es-D9_EkncK.js",
  "./assets/RevisionsModal-BtYut2M3.js",
  "./assets/SyncCenterModal-CwFiVLuz.js",
  "./assets/TableView-C6xY0Wp3.js",
  "./assets/TasksView-Cj4K1LPL.js",
  "./assets/ThemeGalleryModal-hdQKAwob.js",
  "./assets/UncategorizedView-CbhpQFBL.js",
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
