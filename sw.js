/* Service worker: makes the site installable and lets it open offline.
   Online: pages and data files always come from the network (and the copy is saved).
   Offline: the last saved copy is served instead. */

const CACHE = "job-watcher-v2";
const SHELL = [
  "./",
  "index.html",
  "browse.html",
  "market.html",
  "manifest.webmanifest",
  "assets/style.css",
  "assets/common.js",
  "assets/charts.js",
  "assets/today.js",
  "assets/browse.js",
  "assets/market.js",
  "assets/icon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-maskable-512.png",
  "data/status.json",
  "data/history.csv",
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Fonts never change: use the saved copy when there is one.
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === "opaque") cache.put(req, res.clone());
      return res;
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Everything on this site: network first, saved copy when offline.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) {
        // Mark saved copies so the page can say it is showing offline data.
        const headers = new Headers(hit.headers);
        headers.set("X-Job-Watcher-Offline", "1");
        return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
      }
      if (req.mode === "navigate") return (await cache.match("index.html")) || Response.error();
      throw err;
    }
  })());
});
