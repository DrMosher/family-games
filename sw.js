// Offline support: every file is kept on the device. The saved copy opens at once,
// and a fresh copy is fetched in the background when there is a connection.
// Bump VERSION when files are added or removed, or when a page and its scripts change together.
// Files are always checked against the site (no-cache): the browser's own 10-minute copies
// could otherwise mix an old script with a new page.
const VERSION = 'games-v62';
// Delta Drive (about 4 MB) is not in this list: a device keeps it after the first time it is played.
const FILES = [
  '/', '/index.html', '/manifest.webmanifest', '/favicon.ico', '/icons/favicon-96.png',
  '/icons/icon-180.png?v=2', '/icons/icon-192.png?v=2', '/icons/icon-512.png?v=2',
  '/home/case-cornell.webp', '/home/case-delta.webp', '/home/case-marquettevania.webp', '/home/case-olympics.webp', '/home/pine.webp', '/home/room.webp?v=2', '/home/sign-font.woff2', '/home/sign.webp', '/home/case-starfall.webp', '/home/case-super.webp', '/home/case-widowmaker.webp', '/profiles.js?v=3', '/online.js?v=2', '/counts/', '/avatars/cap.svg', '/avatars/long.svg', '/avatars/teal.svg', '/avatars/blue.svg', '/avatars/micah.svg', '/avatars/simon.svg', '/avatars/smiley.svg', '/avatars/bill.svg', '/starfall/', '/super-armor-warrior/', '/olympics/', '/cornell-survivors/', '/super-marquettevania/', '/widowmaker/', '/widowmaker/engine2.js?v=4', '/widowmaker/net2.js'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const saved = await cache.match(e.request, {ignoreSearch: e.request.mode === 'navigate'});
    const fresh = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
    return fresh;
  }));
});
