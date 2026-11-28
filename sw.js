// Service worker do Painel do Grupo de Ofertas.
// - Guarda o "casco" do app (HTML, JS, CSS, config, icones) para abrir rapido e instalar como app.
// - HTML/JS/CSS/config: rede primeiro (atualizacoes chegam sozinhas); cache so como reserva sem internet.
// - NUNCA intercepta nem guarda chamadas ao Supabase (dados e login ficam sempre na rede).
// - Biblioteca do esm.sh: rede primeiro, com copia de reserva em cache separado.
// Para forcar a limpeza de caches antigos, aumente o numero de VERSAO.
const VERSAO = "v1";
const CACHE_APP = "painel-app-" + VERSAO;
const CACHE_CDN = "painel-cdn-" + VERSAO;
const ESPERA_REDE_MS = 4000;
const CASCO = [
  "./",
  "index.html",
  "app.js",
  "styles.css",
  "config.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "apple-touch-icon.png"
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(
    caches.open(CACHE_APP)
      .then((c) => Promise.all(CASCO.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => { }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes
        .filter((n) => n.startsWith("painel-") && n !== CACHE_APP && n !== CACHE_CDN)
        .map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro; se a rede falhar ou demorar demais e houver copia, usa a copia.
function redePrimeiro(req, nomeCache, opcoesMatch) {
  return caches.open(nomeCache).then((cache) => {
    const rede = fetch(req).then((resp) => {
      if (resp && resp.ok && (resp.type === "basic" || resp.type === "cors")) cache.put(req, resp.clone());
      return resp;
    });
    const reserva = () => cache.match(req, opcoesMatch);
    const limite = new Promise((resolve) => setTimeout(() => resolve(null), ESPERA_REDE_MS));
    return Promise.race([rede.catch(() => null), limite]).then((resp) => {
      if (resp) return resp;
      return reserva().then((copia) => copia || rede); // sem copia: espera a rede de verdade
    });
  });
}

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return;

  // Supabase (API, auth, realtime, storage): nunca interceptar.
  if (url.hostname === "supabase.co" || url.hostname.endsWith(".supabase.co") || url.hostname.endsWith(".supabase.in")) return;

  // Biblioteca supabase-js servida pelo esm.sh: cache separado, rede primeiro.
  if (url.hostname === "esm.sh") {
    ev.respondWith(redePrimeiro(req, CACHE_CDN));
    return;
  }

  // Qualquer outra origem: deixa o navegador resolver (sem cache).
  if (url.origin !== self.location.origin) return;

  // Paginas (navegacao): rede primeiro; sem internet, abre o index.html guardado.
  if (req.mode === "navigate") {
    ev.respondWith(
      redePrimeiro(req, CACHE_APP, { ignoreSearch: true })
        .then((r) => r || caches.match("index.html"))
        .catch(() => caches.match("index.html").then((r) => r || caches.match("./")))
    );
    return;
  }

  // Demais arquivos do app (JS, CSS, config, manifest, icones): rede primeiro.
  ev.respondWith(redePrimeiro(req, CACHE_APP));
});
