const CACHE = "english-practice-v17";
const FILES = ["./", "./index.html", "./style.css", "./quiz.js", "./app.js", "./words.json", "./verb.json", "./phrase.json", "./manifest.webmanifest", "./icon-180.png?v=2", "./icon-192.png?v=2", "./icon-512.png?v=2"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith("english-practice-") && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
