/* Garde l'application utilisable sans réseau. Les données (/api, /files) ne passent jamais par ce cache. */
const N = 'location-12', OK = /\.(js|css|svg|woff2|webmanifest)$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== N).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(api|files|pieces|plateforme)\b/.test(u.pathname) || !(e.request.mode === 'navigate' || OK.test(u.pathname))) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !r.redirected) { const c = r.clone(); caches.open(N).then(x => x.put(u.pathname, c)); } return r; }).catch(() => caches.match(u.pathname).then(r => r || Response.error())));
});
