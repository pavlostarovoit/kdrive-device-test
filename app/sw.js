const CACHE = 'protocols-app-74f1140527aa';
const FILES = ["./assets/ibm-plex-sans-cyrillic-ext-wght-normal-Bc1GZrgp.woff2","./assets/ibm-plex-sans-cyrillic-wght-normal-CdRquMN0.woff2","./assets/ibm-plex-sans-extra-wght-normal-Tm2cwQ9G.woff2","./assets/ibm-plex-sans-greek-wght-normal-Dm4IP67-.woff2","./assets/ibm-plex-sans-latin-ext-wght-normal-CRWLVMOw.woff2","./assets/ibm-plex-sans-latin-wght-normal-BBpXhvAb.woff2","./assets/ibm-plex-sans-vietnamese-wght-normal-D83HznOj.woff2","./assets/index-BWtHZcX2.css","./assets/index-CoMzuWeF.js","./assets/pdf.min-CzWvCkeF.js","./assets/pdf.worker.min-B5Yc7dP4.js","./assets/pdf.worker.min-ChrdkRVO.js","./changes.json","./favicon.svg","./icon-180.png","./icon-192.png","./icon-512.png","./","./manifest.webmanifest","./pdf/jbig2_nowasm_fallback.js","./pdf/openjpeg_nowasm_fallback.js"];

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
// Натискання на сповіщення: показати відкрите вікно або відкрити нове.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const path = e.notification.data?.path ?? '/today';
  e.waitUntil((async () => {
    const [w] = (await self.clients.matchAll({ type: 'window' })).sort((a, b) => b.focused - a.focused);
    if (!w) return self.clients.openWindow(`./#${path}`);
    w.postMessage({ path });
    await w.focus();
  })());
});
// «Поділитися» на Android надсилає файл сюди. Він чекає в окремому сховищі, доки його забере застосунок (incoming.ts).
const receive = async (request) => {
  const files = (await request.formData()).getAll('files').filter((f) => typeof f !== 'string');
  await caches.delete('lims-inbox');
  const box = await caches.open('lims-inbox');
  await Promise.all(files.map((f, i) => box.put(`./inbox/${i}`, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name) } }))));
  return Response.redirect('./?open#/today/sync', 303);
};
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.href === new URL('./share', location.href).href) return e.respondWith(receive(e.request));
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then((c) => c.match(page ? './' : e.request, { ignoreSearch: page })).then((r) => r ?? fetch(e.request)));
});
