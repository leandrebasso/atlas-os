// Service worker ATLAS OS : coquille mise en cache, API toujours en reseau.
// Aucune donnee personnelle n'est mise en cache par le service worker.
const VERSION = 'atlas-v2.2.0';
const SHELL = [
  '',
  'index.html',
  'assets/app.css',
  'assets/app.js',
  'assets/accounts.js',
  'assets/api.js',
  'assets/local.js',
  'assets/store.js',
  'assets/charts.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL.map(scopeUrl))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;
  const navigation = event.request.mode === 'navigate';
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached || (navigation ? caches.match(scopeUrl('index.html')) : cached));
      return cached || network;
    })
  );
});
