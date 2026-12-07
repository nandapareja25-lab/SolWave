/* Avisos del panel MAXLO: muestra el aviso de pedido nuevo y abre el pedido al tocarlo. No guarda nada en caché. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = data.title || "MAXLO";
  const url = typeof data.url === "string" && data.url.startsWith("/admin") ? data.url : "/admin/pedidos";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "Tienes una novedad en el panel.",
    icon: "/admin-icon-192.png",
    badge: "/admin-icon-192.png",
    tag: data.tag || undefined,
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/admin/pedidos", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.location.origin + "/admin")) { await w.focus(); return w.navigate(url); }
    }
    return self.clients.openWindow(url);
  })());
});
