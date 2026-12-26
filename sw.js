// VIN NOTE Service Worker (v7.4.0)
const CACHE_NAME = 'lvi-note-cache-v7.4.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.4.0",
  "./manifest.json?v=v7.4.0",
  "./logo.png?v=7.4.0",
  "./icon-192.png?v=7.4.0",
  "./icon-512.png?v=7.4.0",
  "./apple-touch-icon.png?v=7.4.0",
  "./favicon.ico?v=7.4.0",
  "./assets/ai-CgXTOggt.js",
  "./assets/AiAssistantDrawer-D0vkVZiG.js",
  "./assets/canvasAnnotator-Cr148AXa.js",
  "./assets/CasesView-CJ2T-L15.js",
  "./assets/codec-CJOJw590.js",
  "./assets/CommandPalette-Bq8DXFZp.js",
  "./assets/DocsView-Cfg3iPwQ.js",
  "./assets/heic2any-DbqBXeAV.js",
  "./assets/index-C9HasT7p.js",
  "./assets/index-smpqlVw9.css",
  "./assets/jszip.min-DdQcjwIm.js",
  "./assets/MobileViewHeader-C2ISXkrp.js",
  "./assets/PhotoAnnotatorModal-YZEg4JxZ.js",
  "./assets/RevisionsModal-Wk9v5rf5.js",
  "./assets/SyncCenterModal-kxdi0AyW.js",
  "./assets/TableView-B6FkevE1.js",
  "./assets/TasksView-BYz8bsTh.js",
  "./assets/ThemeGalleryModal-CWuVRkT6.js",
  "./assets/UncategorizedView-BMts_Vqr.js",
  "./assets/vendor-BPf7EXnh.js"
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
