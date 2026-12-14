/* Sistema Mic · capa web.
 * Hace de "puente" para app.js cuando el Briefing corre en el navegador (notebook o teléfono):
 * voz del dispositivo, avisos mientras la app está abierta, descargas, importar copias
 * y sincronización de los datos con Supabase (archivo privado datos/estado.json).
 */
(function () {
  "use strict";
  var C = window.MIC_CFG;
  var sb = window.__mic || (window.supabase && window.supabase.createClient(C.url, C.key, { auth: { persistSession: true } }));
  window.__mic = sb;

  var synth = window.speechSynthesis, Utt = window.SpeechSynthesisUtterance;
  var aClick = HTMLAnchorElement.prototype.click;
  var LS = window.localStorage, timers = [], pushT = null;

  function vozES() {
    var v = (synth && synth.getVoices()) || [], pref = ["es-ar", "es-us", "es-419", "es-mx", "es-es", "es"];
    for (var i = 0; i < pref.length; i++) {
      for (var j = 0; j < v.length; j++) if (String(v[j].lang || "").replace("_", "-").toLowerCase().indexOf(pref[i]) === 0) return v[j];
    }
    return null;
  }

  var limpiar = MIC.limpiar, huella = MIC.huella;

  // Anota cuándo cambió algo en este dispositivo (para saber qué datos son los más nuevos).
  var nSet = Storage.prototype.setItem, nRem = Storage.prototype.removeItem;
  function marca(k) { if (k.indexOf("sb-") !== 0 && k.indexOf("mic-") !== 0 && k !== "__nach_tick") nSet.call(LS, "mic-cambio", String(Date.now())); }
  Storage.prototype.setItem = function (k, v) { var r = nSet.call(this, k, v); if (this === LS) marca(String(k)); return r; };
  Storage.prototype.removeItem = function (k) { var r = nRem.call(this, k); if (this === LS) marca(String(k)); return r; };

  function subir(json) {
    if (!sb || !navigator.onLine) return;
    var o; try { o = JSON.parse(json); } catch (e) { return; }
    o.datos = limpiar(o.datos || {});
    o.mic_ts = +(LS.getItem("mic-cambio") || 0);
    var h = huella(o.datos);
    if (h === sessionStorage.getItem("mic-huella")) return; // nada cambió
    clearTimeout(pushT);
    pushT = setTimeout(function () {
      sb.storage.from(C.bucket).upload(C.estado, new Blob([JSON.stringify(o)], { type: "application/json" }), { upsert: true, contentType: "application/json" })
        .then(function (r) { if (!r.error) sessionStorage.setItem("mic-huella", h); else console.warn("Sistema Mic: no pude subir los datos", r.error); });
    }, 2500);
  }

  function aviso(r) {
    // Sin voz del teléfono (regla de Nach): solo la notificación.
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    var op = { body: r.text, icon: "icons/icon-192.png", tag: r.id };
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(function (reg) { reg ? reg.showNotification(r.title, op) : new Notification(r.title, op); });
    else try { new Notification(r.title, op); } catch (e) {}
  }

  window.NachApp = {
    web: true,
    version: function () { return C.version; },
    speak: function (t, pitch, rate, queue) {
      if (!synth || !Utt) return;
      if (!queue) synth.cancel();
      var u = new Utt(String(t || "")); u.lang = "es-AR"; var v = vozES(); if (v) u.voice = v;
      u.pitch = +pitch || 1; u.rate = +rate || 1; synth.speak(u);
    },
    stopSpeaking: function () { if (synth) synth.cancel(); },
    voiceReady: function () { return !!synth; },
    setReminders: function (json) {
      timers.forEach(clearTimeout); timers = [];
      var l = []; try { l = JSON.parse(json) || []; } catch (e) {}
      var now = Date.now();
      l.forEach(function (r) { var ms = r.at - now; if (ms >= 0 && ms < 2147000000) timers.push(setTimeout(function () { aviso(r); }, ms)); });
    },
    backup: function (json) { try { subir(json); return true; } catch (e) { return false; } },
    readBackup: function () { return window.__micRemote || ""; },
    saveFile: function (name, b64, mime) {
      var bin = atob(b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([arr], { type: mime || "application/octet-stream" }));
      var a = document.createElement("a"); a.href = url; a.download = name || "archivo"; document.body.appendChild(a);
      aClick.call(a); setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
      return true;
    },
    pickImport: function () {
      var i = document.createElement("input"); i.type = "file"; i.accept = "application/json,.json";
      i.onchange = function () { var f = i.files[0]; if (f) f.text().then(function (t) { if (window.__nachImport) window.__nachImport(t); }); };
      i.click();
    },
    openExternal: function (u) { window.open(u, "_blank", "noopener"); },
    uploadBundle: function () {
      var i = document.createElement("input"); i.type = "file"; i.accept = ".html,text/html";
      i.onchange = function () {
        var f = i.files[0]; if (!f) return;
        if (!confirm("¿Instalar " + f.name + " como versión nueva del Briefing en todos tus dispositivos?")) return;
        sb.storage.from(C.bucket).upload(C.app, f, { upsert: true, contentType: "text/html" }).then(function (r) {
          if (r.error) { alert("No pude subirla: " + r.error.message); return; }
          caches.open(C.cache).then(function (c) { return c.put("bundle", new Response(f)); }).then(function () { location.reload(); });
        });
      };
      i.click();
    },
    logout: function () {
      if (!confirm("¿Cerrar sesión? Tus datos quedan guardados en Supabase.")) return;
      bajaPush().then(function () { return sb.auth.signOut(); }).then(function () { location.reload(); });
    }
  };

  // Avisos con la app cerrada (Web Push): anota este equipo en Supabase para que la función mic-push le mande los avisos.
  var PUSH = C.url + "/functions/v1/mic-push";
  function u8(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var b = atob(s), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; }
  function anotarPush() {
    if (!sb || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || Notification.permission !== "granted") return Promise.resolve();
    return sb.auth.getSession().then(function (r) {
      if (!r.data.session) return;
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) return sub;
          return fetch(PUSH, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"modo":"clave"}' })
            .then(function (x) { return x.json(); })
            .then(function (j) { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(j.clave) }); });
        });
      }).then(function (sub) {
        if (!sub) return;
        var j = sub.toJSON();
        return sb.rpc("mic_push_alta", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent })
          .then(function (x) { if (!x.error) nSet.call(LS, "mic-push-on", "1"); else console.warn("Sistema Mic: no pude anotar los avisos", x.error); });
      });
    }).catch(function (e) { console.warn("Sistema Mic: avisos con la app cerrada", e); });
  }
  function bajaPush() {
    if (!("serviceWorker" in navigator)) return Promise.resolve();
    return navigator.serviceWorker.getRegistration().then(function (reg) {
      return reg && reg.pushManager && reg.pushManager.getSubscription().then(function (sub) {
        if (!sub) return;
        return sb.rpc("mic_push_baja", { p_endpoint: sub.endpoint }).then(function () { return sub.unsubscribe(); });
      });
    }).then(function () { nRem.call(LS, "mic-push-on"); }).catch(function () {});
  }
  window.__micPushPrueba = function () {
    return anotarPush().then(function () { return sb.auth.getSession(); }).then(function (r) {
      var s = r.data.session; if (!s) return { error: "sin sesión" };
      return fetch(PUSH, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + s.access_token }, body: '{"modo":"prueba"}' }).then(function (x) { return x.json(); });
    });
  };
  // Con los avisos del servidor activos, las notificaciones que el Briefing arma con la app en segundo plano
  // (tarjetas con clave «…@AAAA-MM-DDTHH:MM») ya llegan por ahí: no las repito.
  if (window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype.showNotification) {
    var sN = ServiceWorkerRegistration.prototype.showNotification;
    ServiceWorkerRegistration.prototype.showNotification = function (t, o) {
      if (LS.getItem("mic-push-on") === "1" && navigator.onLine && o && /@\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(String(o.tag || ""))) return Promise.resolve();
      return sN.call(this, t, o);
    };
  }

  // Permiso para avisos: se pide con el primer toque, como exige el navegador.
  if ("Notification" in window && Notification.permission === "default") {
    document.addEventListener("click", function pedir() { document.removeEventListener("click", pedir); Notification.requestPermission().then(function (p) { if (p === "granted") anotarPush(); }); });
  }
  setTimeout(anotarPush, 4000);
  // Compartir con Mic: lo que llega del menú Compartir del celu entra en Absorción de datos.
  (function () {
    try {
      var q = new URLSearchParams(location.search);
      var L0 = [q.get("mic_t"), q.get("mic_x"), q.get("mic_u")].map(function (v) { return String(v || "").trim(); }).filter(Boolean);
      if (!L0.length) return;
      try { history.replaceState(null, "", location.pathname); } catch (e) {}
      var L1 = L0.filter(function (p, i) { return !L0.some(function (o, j) { return j != i && o.length > p.length && o.indexOf(p) >= 0; }) && L0.indexOf(p) == i; });
      var tx = L1.join("\n"), n = 0;
      (function ir() {
        if (typeof window.__absOpen != "function") { if (++n < 360) setTimeout(ir, 500); return; }
        window.__absOpen();
        setTimeout(function () {
          var a = document.getElementById("absTx"); if (!a) return;
          a.value = (a.value ? a.value.replace(/\s*$/, "") + "\n" : "") + tx;
          if (/https?:\/\//.test(tx)) window.__absTipo = "enlace";
          try { a.focus(); } catch (e) {}
        }, 400);
      })();
    } catch (e) {}
  })();

  // Al volver a la app, el puente del Briefing trae lo nuevo (y si hace falta recarga detrás de la pantalla «MIC»).
})();
