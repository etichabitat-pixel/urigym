const CACHE_NAME = 'urigym-shell-v13';
// Exercise photos (wger.de) are kept across versions so they work offline
// once seen.
const IMAGE_CACHE = 'urigym-images-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/app.js',
  './js/db.js',
  './js/utils/date.js',
  './js/data/icons.js',
  './js/data/profile.js',
  './js/data/program.js',
  './js/data/exercises.js',
  './js/data/workouts.js',
  './js/data/outdoor.js',
  './js/data/recovery.js',
  './js/data/foods.js',
  './js/data/poses.js',
  './js/data/progression.js',
  './js/data/intensity.js',
  './js/data/weightStats.js',
  './js/data/strengthStats.js',
  './js/data/coachPlan.js',
  './js/data/recipes.js',
  './js/data/menuPlanner.js',
  './js/data/coach.js',
  './js/features/coachMenu.js',
  './js/features/today.js',
  './js/features/start.js',
  './js/features/exerciseVisual.js',
  './js/features/diet.js',
  './js/features/exerciseLibrary.js',
  './js/features/progress.js',
  './js/features/backup.js',
  './js/features/setLogger.js',
  './js/features/workoutPlayer.js',
  './js/features/strengthGoals.js',
  './js/features/restTimer.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache: 'reload' skips the browser's HTTP cache, so a new version never
    // gets filled with stale copies of the files.
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== IMAGE_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Opening the app: network first so a new version is picked up, cached
  // copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  if (url.hostname === 'wger.de' && url.pathname.startsWith('/media/')) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then((cache) =>
        cache.match(req).then((hit) => hit || fetch(req).then((res) => {
          cache.put(req, res.clone());
          return res;
        }))
      )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});
