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

  // Trae del puente (tabla mic_datos) los datos que cambiaron en el Briefing de Claude o en otro equipo,
  // ANTES de abrir el Briefing: así el Briefing arranca ya actualizado y no necesita recargarse.
  async function traerPuente() {
    var s = (await sb.auth.getSession()).data.session; if (!s) return null;
    var meta = {}; try { meta = JSON.parse(LS.getItem("__syMeta") || "{}") || {}; } catch (e) { meta = {}; }
    var r = await sb.rpc("mic_bajar", { p_usuario: s.user.id, p_desde: +(LS.getItem("__sySpP") || 0) });
    if (r.error || !r.data) return null;
    var D = r.data.d || {}, ch = false, set = Storage.prototype.setItem, rem = Storage.prototype.removeItem;
    Object.keys(D).forEach(function (k) {
      if (/^(__|sb-|mic-|nach-media)/.test(k) && k !== "mic-buzon-cache") return; // el buzón lo deja la tarea de Claude de las 6:00
      var x = D[k] || {}, t = +x.t || 0; if (t <= (meta[k] || 0)) return;
      if (x.v == null) { if (LS.getItem(k) !== null) { rem.call(LS, k); ch = true; } }
      else if (LS.getItem(k) !== x.v) { try { set.call(LS, k, x.v); ch = true; } catch (e) {} }
      meta[k] = t;
    });
    set.call(LS, "__syMeta", JSON.stringify(meta));
    if (r.data.ahora) set.call(LS, "__sySpP", String(r.data.ahora - 60000));
    return ch;
  }
  window.__micTraer = async function () {
    try { var c = await traerPuente(); if (c !== null) return c; } catch (e) {}
    // Sin puente: el archivo estado.json solo sirve para un dispositivo nuevo.
    var r = await sb.storage.from(C.bucket).download(C.estado);
    if (r.error) return false;
    var txt = await r.data.text(), o = JSON.parse(txt), d = MIC.limpiar(o.datos || {});
    window.__micRemote = txt;
    var remoto = +(o.mic_ts || 0);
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
    // Botón «Nuestro contrato» (contrato.js se saltea solo si el Briefing ya lo trae).
    var fin = html.lastIndexOf("</body>"), tag = '<script src="contrato.js"><\/script>';
    html = fin < 0 ? html + tag : html.slice(0, fin) + tag + html.slice(fin);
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
