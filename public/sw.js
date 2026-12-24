const CACHE_NAME = 'wordloom-shell-v1';
const SCOPE_URL = new URL('./', self.location.href);
const SHELL_URL = new URL('./', self.location.href).href;
const PRECACHE_URLS = [
  SHELL_URL,
  new URL('./manifest.webmanifest', self.location.href).href,
  new URL('./icons/wordloom-192.png', self.location.href).href,
  new URL('./icons/wordloom-512.png', self.location.href).href,
  new URL('./icons/wordloom-maskable-512.png', self.location.href).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('wordloom-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(SCOPE_URL.href)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) void caches.open(CACHE_NAME).then((cache) => cache.put(SHELL_URL, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match(SHELL_URL)) || Response.error())
    );
    return;
  }

  if (request.destination === 'script' || request.destination === 'style' || request.destination === 'image' || request.destination === 'font' || url.pathname.endsWith('.webmanifest')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) void caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
          return response;
        });
      })
    );
  }
});
