// Offline support. Serves the app from cache, refreshes the cache in the background.
// Bump CACHE when you change files so phones pick up the new version.
const CACHE = 'ironlog-v11';

// Every file the app needs offline. Run `python3 tools/check.py` after adding or renaming a file.
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'firebase-config.js',
  'css/base.css', 'css/shell.css', 'css/screens.css', 'css/crew.css',
  'data/exercises.js', 'data/exercise-info.js',
  'js/main.js', 'js/config.js',
  'js/core/auth.js', 'js/core/cloud.js', 'js/core/crew.js', 'js/core/crew-model.js', 'js/core/firebase.js', 'js/core/registry.js', 'js/core/router.js', 'js/core/store.js',
  'js/core/sync-model.js', 'js/core/utils.js', 'js/core/workouts.js',
  'js/ui/charts.js', 'js/ui/dom.js', 'js/ui/icons.js', 'js/ui/media.js', 'js/ui/sheets.js',
  'js/features/account.js', 'js/features/active-workout.js', 'js/features/backup.js', 'js/features/body.js', 'js/features/crew.js', 'js/features/crew-share.js', 'js/features/exercise-list-ui.js',
  'js/features/exercise-picker.js', 'js/features/exercises.js', 'js/features/history.js', 'js/features/home.js',
  'js/features/list-editing.js', 'js/features/progress.js', 'js/features/rest-timer.js', 'js/features/routines.js',
  'js/features/settings.js',
];

// Firebase SDK files, pinned to the version in js/core/firebase.js (tools/check.py checks they match).
// These are the ONLY Firebase requests the service worker touches: sign-in and database traffic
// (firebaseapp.com, googleapis.com and the rest of gstatic.com) always goes straight to the network.
const SDK = ['firebase-app', 'firebase-auth', 'firebase-firestore'].map(f => `https://www.gstatic.com/firebasejs/13.5.1/${f}.js`);

importScripts('data/exercise-info.js'); // sets self.EXERCISE_INFO, used to pre-download exercise photos
const IMAGES = Object.values(self.EXERCISE_INFO).flatMap(m => m.images);

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never stores old files
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([...FILES, ...SDK].map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(k => k !== CACHE);
    const cache = await caches.open(CACHE);
    // Carry exercise photos over from the previous cache, then fetch any missing ones in the background,
    // so every exercise picture works offline in the gym.
    for (const k of old) { const oc = await caches.open(k); for (const req of await oc.keys()) if (req.url.includes('/img/') || SDK.includes(req.url)) { const r = await oc.match(req); if (r) await cache.put(req, r); } }
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    (async () => { for (const url of IMAGES) { if (!(await cache.match(url))) { try { await cache.add(url); } catch (err) { } } } })();
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Pinned SDK files never change at a given version: serve from cache, so the app opens offline
  if (SDK.includes(e.request.url)) {
    e.respondWith(caches.match(e.request.url).then(cached => cached || fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request.url, copy)); }
      return res;
    })));
    return;
  }
  if (new URL(e.request.url).origin !== location.origin) return; // everything else off-site, Firebase included: not touched
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    if (cached && e.request.url.includes('/img/')) return cached; // photos never change
    const fresh = fetch(e.request.url, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => cached);
    return cached || fresh;
  }));
});
