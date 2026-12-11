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
    window.NachApp.speak(r.text, r.pitch, r.rate, true);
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
      sb.auth.signOut().then(function () { location.reload(); });
    }
  };

  // Permiso para avisos: se pide con el primer toque, como exige el navegador.
  if ("Notification" in window && Notification.permission === "default") {
    document.addEventListener("click", function pedir() { document.removeEventListener("click", pedir); Notification.requestPermission(); });
  }

  // Al volver a la app, si en otro dispositivo hay datos más nuevos, se traen.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || !navigator.onLine || !window.__micTraer) return;
    window.__micTraer().then(function (cambio) { if (cambio) location.reload(); });
  });
})();
