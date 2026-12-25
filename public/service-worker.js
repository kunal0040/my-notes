const CACHE_NAME = "my-notes-shell-v24";
const APP_SHELL_ASSETS = [
  "/",
  "/styles.css",
  "/manifest.json",
  "/images/notebook-bg.jpg",
  "/icons/favicon.png",
  "/icons/logo.jpg",
  "/icons/my-notes%20logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/js/boot.js",
  "/js/app.js",
  "/js/auth.js",
  "/js/db.js",
  "/js/sync.js",
  "/js/editor.js",
  "/js/crypto.js",
  "/js/backup.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.pathname.startsWith("/api/") || request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // Network-First for navigation, CSS, and JS so updates appear immediately on refresh when online,
  // while falling back to the cached shell 100% offline.
  const isCodeOrDoc =
    request.mode === "navigate" ||
    url.pathname === "/" ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js");

  if (isCodeOrDoc) {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            const cacheKey = request.mode === "navigate" ? "/" : request;
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(request.mode === "navigate" ? "/" : request);
        })
    );
    return;
  }

  // Cache-First for static images, icons, and manifest
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      });
    })
  );
});
