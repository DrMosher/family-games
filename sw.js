// Offline support: every file is kept on the device. The saved copy opens at once,
// and a fresh copy is fetched in the background when there is a connection.
// Bump VERSION when files are added or removed.
const VERSION = 'games-v20';
const FILES = [
  '/', '/index.html', '/manifest.webmanifest',
  '/icons/icon-180.png', '/icons/icon-192.png', '/icons/icon-512.png',
  '/profiles.js', '/avatars/cap.svg', '/avatars/long.svg', '/avatars/teal.svg', '/avatars/blue.svg', '/super-armor-warrior/', '/olympics/', '/widowmaker/', '/widowmaker/engine.js', '/widowmaker/net.js'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const saved = await cache.match(e.request, {ignoreSearch: true});
    const fresh = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
    return fresh;
  }));
});
