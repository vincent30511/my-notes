// VIN NOTE Service Worker (v6.2.0)
const CACHE_NAME = 'lvi-note-cache-v6.2.0';
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./native_bridge.js?v=v6.2.0",
  "./manifest.json?v=v6.2.0",
  "./logo.png?v=6.2.0",
  "./icon-192.png?v=6.2.0",
  "./icon-512.png?v=6.2.0",
  "./apple-touch-icon.png?v=6.2.0",
  "./favicon.ico?v=6.2.0",
  "./assets/CasesView-Co4-ICwO.js",
  "./assets/codec-CzfAVcsh.js",
  "./assets/CommandPalette-CTRAuopd.js",
  "./assets/DocsView-B0egFTnj.js",
  "./assets/heic2any-BMNmXXec.js",
  "./assets/index-Bx4HhJe4.js",
  "./assets/index-DrAXdDB6.css",
  "./assets/jszip.min-9qcmlRwH.js",
  "./assets/MobileViewHeader-Df4AWqE9.js",
  "./assets/PhotoAnnotatorModal-DRabYaEM.js",
  "./assets/RevisionsModal-CLq4y0HL.js",
  "./assets/SyncCenterModal-VtjJ7OA9.js",
  "./assets/TableView-_fpW9ldY.js",
  "./assets/TasksView-DykxLMOu.js",
  "./assets/UncategorizedView-B6p0xmYg.js",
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
