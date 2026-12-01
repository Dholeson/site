// Rut Breaker's service worker: keeps the app shell on the device so it opens
// offline (changes save locally and sync when the connection is back).
// Network first, so an update lands on the next open; the cache is the
// fallback. The vault API is never cached.

const CACHE = "rut-shell-v2";
const SHELL = [
  "/rut/",
  "/rut/rut.css",
  "/rut/rut.entry.js",
  "/rut/app.js",
  "/rut/game.js",
  "/rut/sound.js",
  "/rut/program.js",
  "/rut/praise.js",
  "/rut/state.js",
  "/rut/vault.js",
  "/rut/icon.svg",
  "/rut/manifest.webmanifest"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("rut-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith("/rut/")) return;
  const key = event.request.mode === "navigate" ? "/rut/" : url.pathname;
  event.respondWith(
    fetch(event.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(key, copy));
        }
        return res;
      })
      .catch(() => caches.match(key).then(hit => hit || caches.match("/rut/")))
  );
});
