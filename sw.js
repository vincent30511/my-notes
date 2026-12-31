// VIN NOTE Service Worker (v8.1.3)
const CACHE_NAME = 'lvi-note-cache-v8.1.3';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v8.1.3",
  "./manifest.json?v=v8.1.3",
  "./logo.png?v=8.1.3",
  "./icon-192.png?v=8.1.3",
  "./icon-512.png?v=8.1.3",
  "./apple-touch-icon.png?v=8.1.3",
  "./favicon.ico?v=8.1.3",
  "./assets/AiAssistantDrawer-C9JZombF.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-DlD2NIXd.js",
  "./assets/codec-BLuSqRQ_.js",
  "./assets/CommandPalette-9rtoyuFQ.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-7kiTPmnM.js",
  "./assets/exceljs.min-Bw9Ccz8H.js",
  "./assets/heic2any-DC-l9wyH.js",
  "./assets/index-BNd8IKJP.js",
  "./assets/index-C3KuD9bX.css",
  "./assets/jszip.min-BVSVTmwx.js",
  "./assets/MobileViewHeader-Dx09z4pe.js",
  "./assets/PhotoAnnotatorModal-CURDkjtH.js",
  "./assets/pptxgen.es-CT__gQz4.js",
  "./assets/RevisionsModal-CEA9jiKV.js",
  "./assets/SyncCenterModal-Gm2C5YlC.js",
  "./assets/TableView-kYPCU3hZ.js",
  "./assets/TasksView-DaO6IK4S.js",
  "./assets/ThemeGalleryModal-BekFvQDg.js",
  "./assets/UncategorizedView-Dx_9FtPv.js",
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
