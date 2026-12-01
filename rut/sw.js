// Rut Breaker's service worker: keeps the app shell on the device so it opens
// offline (changes save locally and sync when the connection is back).
//
// Every request revalidates with the server (cache: "no-cache"), because on
// dhole.dev the zone's Browser Cache TTL stamps static files with a 4-hour
// max-age that overrides _headers: a plain fetch would serve a stale mix of
// old and new modules. Revalidation is a cheap 304 when nothing changed. The
// cache here is only the offline fallback. The vault API is never cached.

const CACHE = "rut-shell-v4";
const SHELL = [
  "/rut/",
  "/rut/rut.css",
  "/rut/rut.entry.js",
  "/rut/app.js",
  "/rut/agenda.js",
  "/rut/water.js",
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
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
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
    fetch(url.pathname + url.search, { cache: "no-cache", credentials: "same-origin" })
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

// Tapping a timer notification brings the app forward.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      const open = list.find(c => new URL(c.url).pathname.startsWith("/rut/"));
      return open ? open.focus() : self.clients.openWindow("/rut/");
    })
  );
});
