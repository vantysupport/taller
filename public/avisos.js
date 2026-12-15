// Muestra los avisos de las citas y recibe los informes compartidos al Escáner.
// No guarda páginas: lo compartido queda guardado solo hasta que el Escáner lo abre.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const ruta = String(e.notification.data?.ruta ?? "");
  const destino = /^\/citas(?:\?|$)/.test(ruta) ? ruta : "/citas";
  e.waitUntil(
    (async () => {
      const [abierta] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (!abierta) return self.clients.openWindow(destino);
      // La app cambia de pantalla sin recargarse, para no perder lo que se estaba escribiendo.
      abierta.postMessage({ tipo: "abrir-cita", ruta: destino });
      return abierta.focus();
    })(),
  );
});

// «Compartir → repar.mecanic»: Android envía los archivos aquí. Se guardan un momento y se abre el Escáner.
const MAX_ARCHIVOS = 8;
const MAX_TAMANO = 25 * 1024 * 1024;
const escaner = (estado) => Response.redirect(new URL(`/escaner?compartido=${estado}`, self.location.origin).href, 303);

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/escaner/compartir") return;
  e.respondWith(
    (async () => {
      try {
        const datos = await e.request.formData();
        const archivos = datos.getAll("archivos").filter((a) => typeof a === "object" && a.size > 0 && a.size <= MAX_TAMANO).slice(0, MAX_ARCHIVOS);
        const cache = await caches.open("compartidos");
        for (const k of await cache.keys()) await cache.delete(k);
        for (const [i, a] of archivos.entries()) {
          await cache.put(`/compartido/${i}`, new Response(a, { headers: { "Content-Type": a.type || "application/octet-stream", "X-Nombre": encodeURIComponent(a.name || "archivo") } }));
        }
        return escaner(archivos.length ? "1" : "vacio");
      } catch {
        return escaner("fallo");
      }
    })(),
  );
});
