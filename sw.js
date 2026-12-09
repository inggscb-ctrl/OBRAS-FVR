// sw.js — Service Worker Network-First (Actualización inmediata online + Respaldo Offline)
const CACHE_NAME = "fvr-pwa-v5";
const ASSETS_BASE = [
  "./",
  "./index.html",
  "./styles.css",
  "./mapper.js",
  "./supabase-api.js",
  "./ve-geo.js",
  "./app.js",
  "./mod-portada.js",
  "./logo-fvr-blanco.png",
  "./logo-presidencia-blanco.png",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_BASE).catch(() => {}))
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

  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp && resp.status === 200 && resp.type === "basic") {
          const copia = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
});
