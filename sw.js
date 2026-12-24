// Only the offline page is cached; shop data is always fetched live
self.addEventListener("install", (e) => e.waitUntil(caches.open("v1").then((c) => c.add("/offline"))));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate")
    e.respondWith(fetch(e.request).catch(() => caches.match("/offline")));
});
