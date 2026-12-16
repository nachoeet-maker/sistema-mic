/* Sistema Mic · guarda la app para que abra sin internet. Subí VERSION en cada cambio. */
var VERSION = "mic-3.17";
var ARCHIVOS = ["./", "index.html", "config.js", "supabase.js", "loader.js", "web.js", "contrato.js", "app.js", "gcal.js", "gdrive.js", "jspdf.umd.min.js",
  "fonts/bricolage.css", "fonts/bricolage-grotesque-latin-400-normal.woff2", "fonts/bricolage-grotesque-latin-600-normal.woff2",
  "fonts/bricolage-grotesque-latin-800-normal.woff2", "manifest.webmanifest", "icons/logo.svg", "icons/mic.jpg", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ARCHIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("mic-") === 0 && k !== VERSION && k !== "mic-bundle"; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Archivos de la app: primero internet (para tener siempre la última versión), y si no hay, lo guardado.
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(function (r) {
    if (r.ok) { var copia = r.clone(); caches.open(VERSION).then(function (c) { c.put(e.request, copia); }); }
    return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
// Avisos con la app cerrada: los manda la función mic-push de Supabase.
// Si la app está a la vista, no muestro nada: la tarjeta ya aparece adentro.
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { t: "Mic", b: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (cs) {
    if (d.tag !== "prueba" && cs.some(function (c) { return c.visibilityState === "visible"; })) return;
    return self.registration.showNotification(d.t || "Mic", { body: d.b || "", tag: d.tag || "mic", icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { url: "./" } });
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(function (cs) { return cs.length ? cs[0].focus() : self.clients.openWindow("./"); }));
});
