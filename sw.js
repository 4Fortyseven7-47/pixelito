const CACHE = "pixelito-v2";
const CORE = ["./", "index.html", "app.css", "app.js", "manifest.json", "catalog.json", "icons/icon-192.png", "icons/icon-512.png",
  "data/loader.js", "data/emulator.min.js", "data/emulator.min.css", "data/cores/mgba-wasm.data", "data/cores/mgba-legacy-wasm.data",
  "data/cores/reports/mgba.json", "data/compression/extractzip.js", "data/compression/extract7z.js", "data/localization/es-ES.json"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  })));
});
