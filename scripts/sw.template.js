/*
 * Service worker of the installable app (scope /disk-discovery/). Written to dist/sw.js by
 * scripts/static-pages.ts, which fills VERSION and PRECACHE (app shell, styles, card art).
 *
 * - App shell + card art: precached, served cache-first (hashed names never change).
 * - Other /assets/ files (e.g. one album's story chunk): cached the first time they load.
 * - Pages: network first, cached shell when offline (the app routes client-side).
 * - Covers and audio previews come from other sites and are NOT cached here: opaque responses
 *   cost a lot of quota, and the browser's HTTP cache already keeps the covers you saw.
 * - Player data (collection, ratings) lives in localStorage, never in these caches.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = '/disk-discovery/';
const STATIC = `dd-static-${VERSION}`;
const RUNTIME = 'dd-runtime';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll([SHELL, ...PRECACHE])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dd-static-') && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SHELL)) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(STATIC).then((c) => c.put(SHELL, res.clone()));
          return res;
        })
        .catch(() => caches.match(SHELL, { ignoreSearch: true, ignoreVary: true })),
    );
    return;
  }

  if (url.pathname.startsWith(`${SHELL}assets/`) || url.pathname.startsWith(`${SHELL}icons/`)) {
    event.respondWith(
      // ignoreVary: hashed files never change, and Vite's crossorigin tags add an Origin the cached request lacked.
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(RUNTIME).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
  }
});
