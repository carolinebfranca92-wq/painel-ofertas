// Apenas o casco público do painel entra no cache. As consultas e os links de
// recuperação passam pela rede. Cada versão instala todos os arquivos juntos.
const CACHE = "painel-app-v2.1";
const FILES = [
  "./", "index.html", "app.js", "styles.css", "config.js", "vendor/supabase-2.120.0.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png",
  "icons/icon-maskable-512.png", "apple-touch-icon.png"
];
const allowed = new Set(FILES.map(path => new URL(path, self.registration.scope).href));
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(
    FILES.map(path => new Request(new URL(path, self.registration.scope), { cache: "reload" }))
  )).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key !== CACHE && (key.startsWith("painel-app-") || key === "painel-cdn-v1"))
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || !allowed.has(req.url)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(req)) || fetch(req)));
});
