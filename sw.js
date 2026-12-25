/* ShiftPay: çevrimdışı açılış için uygulama dosyalarını önbelleğe alır.
   Kullanıcı verilerine dokunmaz (veriler tarayıcının localStorage'ında durur). */
const CACHE = 'maas-takip-v1-2026-12-25-shiftpay-v189';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './icon-maskable-192.png', './icon-maskable-512.png', './badge-96.png', './lib/pdf.min.js', './lib/pdf.worker.min.js', './fonts/bricolage-grotesque-latin-standard-normal.woff2', './fonts/bricolage-grotesque-latin-ext-standard-normal.woff2', './fonts/hanken-grotesk-latin-wght-normal.woff2', './fonts/hanken-grotesk-latin-ext-wght-normal.woff2', './fonts/onest-cyrillic-wght-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'sp-flags').map(k => caches.delete(k)))).then(() => self.clients.claim())); });

/* Önce ağdan dene (güncellemeler hemen gelsin), ağ yoksa önbellekten aç */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (/version\.json$/.test(new URL(e.request.url).pathname)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r && r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});

/* Telefon bildirimi (vardiya hatırlatma, Planbition ve tatil bitişi) */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || 'ShiftPay', { body: d.body || 'Yeni vardiya veya bordro bildirimi var.', icon: './icon-192.png', badge: './badge-96.png', tag: d.tag || 'shiftpay', renotify: true }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const inbox = e.notification.tag === 'report';
  /* v113: sorun bildirimi → uygulama açılınca gelen kutusu açılsın (mesaj kaybolursa diye ayrıca bayrak bırakılır) */
  const flag = inbox ? caches.open('sp-flags').then(c => c.put('./__inbox', new Response(String(Date.now())))).catch(() => {}) : Promise.resolve();
  e.waitUntil(flag.then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true })).then(l => {
    const w = l.find(c => c.visibilityState === 'visible') || l[0];
    if (w) { if (inbox) { try { w.postMessage({ inbox: 1 }); } catch (x) {} } return w.focus().catch(() => self.clients.openWindow(inbox ? './?inbox=1' : './')); }
    return self.clients.openWindow(inbox ? './?inbox=1' : './');
  }));
});
