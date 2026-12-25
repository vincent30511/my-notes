// VIN NOTE Service Worker (v7.2.0)
const CACHE_NAME = 'lvi-note-cache-v7.2.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v7.2.0",
  "./manifest.json?v=v7.2.0",
  "./logo.png?v=7.2.0",
  "./icon-192.png?v=7.2.0",
  "./icon-512.png?v=7.2.0",
  "./apple-touch-icon.png?v=7.2.0",
  "./favicon.ico?v=7.2.0",
  "./assets/CasesView-ChEumiXT.js",
  "./assets/codec-6Fbi3RrO.js",
  "./assets/CommandPalette-CgxqDILT.js",
  "./assets/DocsView-Ch5ZbvEc.js",
  "./assets/heic2any-Cs_XgCnK.js",
  "./assets/index-B-wRfcxh.css",
  "./assets/index-Bn-TOu94.js",
  "./assets/jszip.min-yuhA_bId.js",
  "./assets/MobileViewHeader-CejtdoNt.js",
  "./assets/PhotoAnnotatorModal-D3xvFJmg.js",
  "./assets/RevisionsModal-MV6T4Aph.js",
  "./assets/SyncCenterModal-BGXlxi2P.js",
  "./assets/TableView-vBU8Pbc4.js",
  "./assets/TasksView-CJbAyJXu.js",
  "./assets/ThemeGalleryModal-CfINlmOe.js",
  "./assets/UncategorizedView-C7V_-FHy.js",
  "./assets/vendor-BYJgxEiF.js"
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
