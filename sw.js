/* Anaesthesia Logbook — offline-first service worker.
   Created by Dr W Khalaf, 2026.

   Policy, deliberately chosen for operating theatres with no signal:
     * cache-first for the app shell — a launch never waits on the network;
     * the update check runs in the background, after the app is already on screen;
     * a failed check (no signal) is silent, never a hang or an error page.
   Bump CACHE when the shell changes; the old cache is dropped on activate.
*/
const CACHE = "alg-shell-b50d0cced475";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL).catch(() => c.add(new Request("./index.html"))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  /* never interfere with another origin — the app makes no external requests anyway */
  if (url.origin !== self.location.origin) return;

  /* navigations: serve the shell from cache, refresh it quietly in the background */
  if (req.mode === "navigate") {
    event.respondWith(
      caches.match("./index.html").then(hit => {
        const net = fetch(req).then(res => {
          if (res && res.ok) caches.open(CACHE).then(c => c.put("./index.html", res.clone()));
          return res;
        }).catch(() => null);
        return hit || net.then(r => r || caches.match("./"));
      })
    );
    return;
  }

  /* everything else: cache first, then network, then whatever we have */
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok && res.type === "basic") {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => hit))
  );
});

/* the page asks for the build id so it can tell the resident a new version has arrived */
self.addEventListener("message", event => {
  if (event.data === "version") {
    self.clients.matchAll({ includeUncontrolled: true }).then(cs =>
      cs.forEach(c => c.postMessage({ type: "version", cache: CACHE })));
  }
});
