const CACHE = 'protocols-app-22fffc21ed9a';
const FILES = ["./assets/ibm-plex-sans-cyrillic-ext-wght-normal-Bc1GZrgp.woff2","./assets/ibm-plex-sans-cyrillic-wght-normal-CdRquMN0.woff2","./assets/ibm-plex-sans-extra-wght-normal-Tm2cwQ9G.woff2","./assets/ibm-plex-sans-greek-wght-normal-Dm4IP67-.woff2","./assets/ibm-plex-sans-latin-ext-wght-normal-CRWLVMOw.woff2","./assets/ibm-plex-sans-latin-wght-normal-BBpXhvAb.woff2","./assets/ibm-plex-sans-vietnamese-wght-normal-D83HznOj.woff2","./assets/index-D1yfKkil.js","./assets/index-s0zeT0ed.css","./changes.json","./favicon.svg","./icon-180.png","./icon-192.png","./icon-512.png","./","./manifest.webmanifest"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('protocols-app-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then((c) => c.match(page ? './' : e.request, { ignoreSearch: page })).then((r) => r ?? fetch(e.request)));
});
