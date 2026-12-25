// App shell + the pose model and library, kept after the first load so the app opens offline.
const V = 'texniki-v7';
const SHELL = ['./', 'index.html', 'style.css', 'fonts/sofia-sans-greek.woff2', 'fonts/sofia-sans-latin.woff2', 'fonts/sofia-sans-extra-condensed-greek.woff2', 'fonts/sofia-sans-extra-condensed-latin.woff2', 'app.js', 'analysis.js', 'pose.js', 'draw.js', 'human.js', 'player.glb', 'store.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const heavy = /cdn\.jsdelivr\.net|storage\.googleapis\.com|fonts\.(googleapis|gstatic)\.com/.test(u.host) || /\/(human\.js|player\.glb)$/.test(u.pathname);
  if (heavy) {
    // library, wasm and model never change at a pinned version: cache first
    e.respondWith(caches.open(V).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (u.origin === location.origin) {
    // own files: network first so updates arrive, cache when offline
    e.respondWith(fetch(e.request).then(r => { caches.open(V).then(c => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request)));
  }
});
