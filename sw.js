// VIN NOTE Service Worker (v7.6.1)
const CACHE_NAME = 'lvi-note-cache-v7.6.1';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.6.1",
  "./manifest.json?v=v7.6.1",
  "./logo.png?v=7.6.1",
  "./icon-192.png?v=7.6.1",
  "./icon-512.png?v=7.6.1",
  "./apple-touch-icon.png?v=7.6.1",
  "./favicon.ico?v=7.6.1",
  "./assets/ai-Ckd4VFQD.js",
  "./assets/AiAssistantDrawer-DHItBIFA.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-D5Df7NCN.js",
  "./assets/codec-D5zKp9Fq.js",
  "./assets/CommandPalette-BsVBxCzE.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-b9VeFCGF.js",
  "./assets/exceljs.min-BiBBumQ-.js",
  "./assets/heic2any-CB_9K3Te.js",
  "./assets/index-CgmBGB5i.css",
  "./assets/index-DUgjyUVu.js",
  "./assets/jszip.min-_mhvgSNg.js",
  "./assets/MobileViewHeader-Dh7LnM18.js",
  "./assets/PhotoAnnotatorModal-D-e6mCRc.js",
  "./assets/pptxgen.es-PbLTK0b1.js",
  "./assets/RevisionsModal-QoFY-OeG.js",
  "./assets/SyncCenterModal-DqRijelq.js",
  "./assets/TableView-G3Cy8Iyk.js",
  "./assets/TasksView-Bl3zgWvd.js",
  "./assets/ThemeGalleryModal-DmZbhbac.js",
  "./assets/UncategorizedView-BK8wwpv6.js",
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
