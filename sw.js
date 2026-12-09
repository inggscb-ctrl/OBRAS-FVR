// sw.js — Service Worker Network-First con revalidación inmediata (cache: "no-cache") + Respaldo Offline
const CACHE_NAME = "fvr-pwa-v6";
const ASSETS_BASE = [
  "./",
  "./index.html",
  "./styles.css",
  "./mapper.js",
  "./supabase-api.js",
  "./ve-geo.js",
  "./app.js",
  "./mod-portada.js",
  "./mod-seguridad.js",
  "./mod-ajustes-permisos.js",
  "./logo-fvr-blanco.png",
  "./logo-presidencia-blanco.png",
  "./manifest.json"
];

function requiereRevalidacionEstricta(request, url) {
  if (request.mode === "navigate") return true;
  const p = url.pathname.toLowerCase();
  return (
    p.endsWith("/") ||
    p.endsWith(".html") ||
    p.endsWith(".js") ||
    p.endsWith(".css") ||
    p.endsWith(".json")
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        ASSETS_BASE.map((asset) =>
          fetch(new Request(asset, { cache: "no-cache" }))
            .then((resp) => {
              if (resp && resp.status === 200) {
                return cache.put(asset, resp);
              }
            })
            .catch(() => {})
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const solicitudRed = requiereRevalidacionEstricta(event.request, url)
    ? new Request(event.request, { cache: "no-cache" })
    : event.request;

  event.respondWith(
    fetch(solicitudRed)
      .then((resp) => {
        if (resp && resp.status === 200 && resp.type === "basic") {
          const copia = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia));
        }
        return resp;
      })
      .catch(() =>
        caches.match(event.request).then((hit) => {
          if (hit) return hit;
          if (event.request.mode === "navigate") {
            return caches.match("./index.html");
          }
          return undefined;
        })
      )
  );
});
