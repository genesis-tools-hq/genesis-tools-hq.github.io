// Retiro de la app en la dirección antigua (mudanza a chile-rutas.cl, 07-12-2026): borra el caché, se da de baja y
// recarga las ventanas abiertas, que caen en la página de mudanza.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (x) { return !/beta/i.test(x); }).map(function (x) { return caches.delete(x); }));
  }).then(function () { return self.registration.unregister(); })
    .then(function () { return self.clients.matchAll({ type: "window" }); })
    .then(function (cs) { cs.forEach(function (c) { c.navigate(c.url); }); }));
});
