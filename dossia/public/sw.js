/* Dossia — service worker : affiche les rappels même quand l'application est fermée,
   et reçoit les fichiers partagés depuis Android. Un fichier partagé n'est gardé sur l'appareil
   que le temps que l'écran d'import le reprenne (il l'efface aussitôt). Rien d'autre n'est mis en cache. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "Dossia", body: event.data ? event.data.text() : "" }; }
  event.waitUntil(
    self.registration.showNotification(data.title || "Dossia", {
      body: data.body || "",
      tag: data.tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && "focus" in c) { c.navigate(url); return c.focus(); }
      }
      return self.clients.openWindow(url);
    }),
  );
});

// « Partager → Dossia » : le fichier est remis à l'écran d'import, qui réduit les grosses photos avant l'envoi
// (l'hébergeur refuse les envois de plus de 4,5 Mo). Sans service worker, /api/share prend le relais.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/api/share") return;
  event.respondWith(
    (async () => {
      const form = await event.request.formData();
      const file = form.getAll("file").find((f) => f instanceof File);
      if (!file) return Response.redirect("/importer?erreur=" + encodeURIComponent("Aucun fichier reçu."), 303);
      const cache = await caches.open("dossia-partage");
      await cache.put("/partage/fichier", new Response(file, { headers: { "content-type": file.type, "x-name": encodeURIComponent(file.name) } }));
      return Response.redirect("/importer?partage=1", 303);
    })(),
  );
});
