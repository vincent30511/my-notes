// VIN NOTE Service Worker (v6.1.0)
const CACHE_NAME = 'lvi-note-cache-v6.1.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./oauth_bridge.html",
  "./native_bridge.js?v=v6.1.0",
  "./manifest.json?v=v6.1.0",
  "./logo.png?v=6.1.0",
  "./icon-192.png?v=6.1.0",
  "./icon-512.png?v=6.1.0",
  "./apple-touch-icon.png?v=6.1.0",
  "./favicon.ico?v=6.1.0",
  "./assets/CasesView-BAxEALtn.js",
  "./assets/codec-CzfAVcsh.js",
  "./assets/CommandPalette-DrHxUgHM.js",
  "./assets/DocsView-ADPVNEU1.js",
  "./assets/heic2any-BMNmXXec.js",
  "./assets/index-AKx7W6dd.css",
  "./assets/index-C8hOt0Gu.js",
  "./assets/jszip.min-9qcmlRwH.js",
  "./assets/MobileViewHeader-CBL8_t5t.js",
  "./assets/PhotoAnnotatorModal-D9LerKMn.js",
  "./assets/RevisionsModal-BPuIH9do.js",
  "./assets/SyncCenterModal-D2gE_lQh.js",
  "./assets/TableView-B83suOp6.js",
  "./assets/TasksView-Bwu0-Z-c.js",
  "./assets/UncategorizedView-DCCsEYpc.js",
  "./assets/vendor-k-GsddSE.js"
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
