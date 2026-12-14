/* Sistema Mic · entrada de la app.
 * 1. Inicio de sesión con tu mail (enlace mágico de Supabase).
 * 2. Baja tu Briefing privado y tus datos de Supabase y los guarda para usarlos sin internet.
 * 3. Abre el Briefing.
 */
(async function () {
  "use strict";
  var C = window.MIC_CFG, LS = window.localStorage;
  var sb = window.supabase.createClient(C.url, C.key, { auth: { persistSession: true, detectSessionInUrl: true } });
  window.__mic = sb;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});

  var $ = function (id) { return document.getElementById(id); };
  function estado(t) { $("estado").textContent = t; }
  function sinSplash() { var d = $("micSplash"); if (d) d.remove(); }

  // Trae los datos de Supabase si son más nuevos que los de este dispositivo.
  window.__micTraer = async function () {
    var r = await sb.storage.from(C.bucket).download(C.estado);
    if (r.error) return false;
    var txt = await r.data.text(), o = JSON.parse(txt), d = MIC.limpiar(o.datos || {});
    window.__micRemote = txt;
    var remoto = +(o.mic_ts || 0), local = +(LS.getItem("mic-cambio") || 0);
    // Con el puente (tabla mic_datos) los datos se sincronizan dato por dato; este archivo solo sirve para un dispositivo nuevo.
    if (LS.getItem("items")) return false;
    Object.keys(d).forEach(function (k) { if (typeof d[k] === "string") Storage.prototype.setItem.call(LS, k, d[k]); });
    Storage.prototype.setItem.call(LS, "mic-cambio", String(remoto || Date.now()));
    sessionStorage.setItem("mic-huella", MIC.huella(d));
    return true;
  };

  async function bajarBriefing() {
    var r = await sb.storage.from(C.bucket).download(C.app);
    if (r.error) r = await sb.storage.from(C.bucket).download(C.app.replace(/\.html$/, ""));
    // Windows a veces le agrega «.txt» al bajar el archivo: también sirve con ese nombre.
    if (r.error) r = await sb.storage.from(C.bucket).download(C.app + ".txt");
    if (r.error) {
      // Buscar el Briefing dentro de una carpeta del depósito
      var raiz = await sb.storage.from(C.bucket).list();
      var carpetas = (raiz.data || []).filter(function (f) { return !f.id; });
      for (var i = 0; i < carpetas.length && r.error; i++) {
        var dentro = await sb.storage.from(C.bucket).list(carpetas[i].name);
        var hallado = (dentro.data || []).filter(function (f) { return f.id && /^briefing/i.test(f.name); })[0];
        if (hallado) r = await sb.storage.from(C.bucket).download(carpetas[i].name + "/" + hallado.name);
      }
    }
    if (r.error) throw r.error;
    var html = await r.data.text();
    var c = await caches.open(C.cache);
    await c.put("bundle", new Response(html, { headers: { "content-type": "text/html" } }));
    return html;
  }
  async function briefingGuardado() {
    var c = await caches.open(C.cache), r = await c.match("bundle");
    return r ? r.text() : null;
  }

  function abrir(html) {
    document.open(); document.write(html); document.close();
  }

  async function arrancar(sesion) {
    var guardado = await briefingGuardado();
    if (sesion && navigator.onLine) {
      estado("Trayendo tu Briefing…");
      try { await window.__micTraer(); } catch (e) {}
      try { return abrir(await bajarBriefing()); }
      catch (e) { if (!guardado) { sinSplash(); var q = (sesion.user && sesion.user.email) || "?"; var ls = ""; try { var l = await sb.storage.from(C.bucket).list(); ls = l.error ? "lista: " + l.error.message : "veo: " + ((l.data || []).map(function (f) { return f.name; }).join(", ") || "nada"); } catch (x) {} estado("No encontré tu Briefing en Supabase todavía. Revisá que esté subido en sistema-mic/briefing.html. (Detalle: " + ((e && (e.message || e.statusCode || e.name)) || e) + " · entraste como " + q + " · " + ls + " · v2.9)"); return; } }
    }
    if (guardado) return abrir(guardado);
    mostrarIngreso();
  }

  function mostrarIngreso() {
    sinSplash();
    $("ingreso").hidden = false;
    estado(navigator.onLine ? "" : "Sin internet. La primera vez necesitás conexión para entrar.");
  }

  $("ingreso").addEventListener("submit", async function (e) {
    e.preventDefault();
    var mail = $("mail").value.trim(); if (!mail) return;
    $("enviar").disabled = true; estado("Enviando el enlace…");
    var r = await sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: false, emailRedirectTo: location.href.split("#")[0].split("?")[0] } });
    $("enviar").disabled = false;
    estado(r.error ? "No pude enviarlo: " + r.error.message : "Listo. Abrí el mail en este dispositivo y tocá el enlace.");
  });

  sb.auth.onAuthStateChange(function (ev, s) { if (ev === "SIGNED_IN" && s && !window.__micAbierto) { window.__micAbierto = true; arrancar(s); } });
  var s = (await sb.auth.getSession()).data.session;
  if (!window.__micAbierto) { window.__micAbierto = !!s || null; arrancar(s); }
})();
