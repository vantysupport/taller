// Solo muestra los avisos de las citas. No guarda páginas ni datos, y no funciona con la app cerrada.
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
