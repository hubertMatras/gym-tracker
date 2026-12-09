// Offline support. Serves the app from cache, refreshes the cache in the background.
// Bump CACHE when you change files so phones pick up the new version.
const CACHE = 'ironlog-v8';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'exercises.js', 'exercise-info.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
importScripts('exercise-info.js'); // defines EXERCISE_INFO, used to pre-download exercise photos
const IMAGES = Object.values(EXERCISE_INFO).flatMap(m => m.images);

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never stores old files
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(k => k !== CACHE);
    const cache = await caches.open(CACHE);
    // Carry exercise photos over from the previous cache, then fetch any missing ones in the background,
    // so every exercise picture works offline in the gym.
    for (const k of old) { const oc = await caches.open(k); for (const req of await oc.keys()) if (req.url.includes('/img/')) { const r = await oc.match(req); if (r) await cache.put(req, r); } }
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    (async () => { for (const url of IMAGES) { if (!(await cache.match(url))) { try { await cache.add(url); } catch (err) { } } } })();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    if (cached && e.request.url.includes('/img/')) return cached; // photos never change
    const fresh = fetch(e.request.url, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => cached);
    return cached || fresh;
  }));
});
