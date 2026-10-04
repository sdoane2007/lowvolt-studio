const CACHE_NAME = "lowvolt-studio-static-v2";
const CORE_ASSETS = ["/manifest.webmanifest", "/app-icons/icon-192.png", "/app-icons/icon-512.png", "/brand/lowvolt-studio-app-icon.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const cacheable = url.pathname.startsWith("/brand/") || url.pathname.startsWith("/device-library/") || url.pathname.startsWith("/device-models/") || url.pathname.startsWith("/app-icons/") || url.pathname === "/manifest.webmanifest";
  if (!cacheable) return;
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => { if (response.ok) { const copy = response.clone(); void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)); } return response; })));
});
