// EduTrack — service worker: guarda la app en el dispositivo para que abra sin conexión.
// Los datos (notas, agenda, etc.) los guarda Firebase por su cuenta; esto solo cubre la app en sí.
const VERSION = "edutrack-v1";

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    try {
      // Baja la página y los archivos que usa, así queda lista desde la primera visita
      const res = await fetch("/", { cache: "reload" });
      await cache.put("/", res.clone());
      const html = await res.text();
      const urls = [...html.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:js|css|png|svg|ico|webmanifest))"/g)].map((m) => m[1]);
      await Promise.all([...new Set(urls)].map((u) => cache.add(u).catch(() => {})));
    } catch (_) { /* sin red al instalar: se completa en la próxima visita */ }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Página principal: con internet trae la versión nueva; sin internet (o con señal muy mala) usa la guardada
async function pagina(req) {
  const cache = await caches.open(VERSION);
  const red = fetch(req).then((r) => { if (r.ok) cache.put("/", r.clone()); return r; });
  const guardada = await cache.match("/", { ignoreVary: true });
  if (!guardada) return red;
  return Promise.race([red, new Promise((res) => setTimeout(() => res(guardada), 3000))]).catch(() => guardada);
}

// Archivos (código, estilos, tipografías): se usa el guardado y se actualiza en segundo plano
async function archivo(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req, { ignoreVary: true });
  const red = fetch(req).then((r) => {
    if (r.ok || r.type === "opaque") cache.put(req, r.clone());
    return r;
  }).catch(() => hit);
  return hit || red;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return;
  if (req.mode === "navigate" && url.origin === self.location.origin) { e.respondWith(pagina(req)); return; }
  const fuentes = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin === self.location.origin || fuentes) { e.respondWith(archivo(req)); return; }
  // Todo lo demás (Firebase, Google Calendar, inicio de sesión) va directo a la red
});
