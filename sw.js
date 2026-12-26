// VIN NOTE Service Worker (v7.5.0)
const CACHE_NAME = 'lvi-note-cache-v7.5.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.5.0",
  "./manifest.json?v=v7.5.0",
  "./logo.png?v=7.5.0",
  "./icon-192.png?v=7.5.0",
  "./icon-512.png?v=7.5.0",
  "./apple-touch-icon.png?v=7.5.0",
  "./favicon.ico?v=7.5.0",
  "./assets/ai-CAQv5Gq-.js",
  "./assets/AiAssistantDrawer-DZhvTG01.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-BrPvisi4.js",
  "./assets/codec-C6ywTGvX.js",
  "./assets/CommandPalette-DunnTAp_.js",
  "./assets/dist-BojVU9mt.js",
  "./assets/DocsView-CH6jLO0h.js",
  "./assets/exceljs.min-CrOZxbOf.js",
  "./assets/heic2any-Cp3v9Ejh.js",
  "./assets/index-ADIidnvc.js",
  "./assets/index-DqqqiVhX.css",
  "./assets/jszip.min-TJSCA3DC.js",
  "./assets/MobileViewHeader-wYFo360n.js",
  "./assets/PhotoAnnotatorModal-CUPBnofP.js",
  "./assets/pptxgen.es-BAs2GF5h.js",
  "./assets/RevisionsModal-C5h4n_BD.js",
  "./assets/SyncCenterModal-CUT6bCz6.js",
  "./assets/TableView-Dhq5g8Qv.js",
  "./assets/TasksView-CKt9wcn-.js",
  "./assets/ThemeGalleryModal-CartEzmP.js",
  "./assets/UncategorizedView-BZg7FjhO.js",
  "./assets/vendor-YesZjQYW.js",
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
