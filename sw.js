// sw.js — Service Worker Network-First v55 (Purga caché anterior + actualización inmediata online + respaldo offline)
const CACHE_NAME = "fvr-pwa-v55";
const ASSETS_BASE = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./fondo-ficha-ejecutiva.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        ASSETS_BASE.map((url) =>
          fetch(url, { cache: "no-cache" })
            .then((r) => (r.ok ? cache.put(url, r) : null))
            .catch(() => null)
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

  const esCodigo = /\.(html|js|css|json|png|jpg|jpeg|webp|svg|otf|ttf|woff2)$/i.test(url.pathname) || url.pathname.endsWith("/");
  const reqFetch = esCodigo ? new Request(event.request, { cache: "no-cache" }) : event.request;

  event.respondWith(
    fetch(reqFetch)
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
