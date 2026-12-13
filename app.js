/* Capa de la app del Briefing (Android y web Sistema Mic).
 * - Guarda una copia de tus datos en el teléfono y la recupera si hace falta.
 * - Exporta e importa la "copia de datos" para pasar datos entre el Briefing de Claude y la app.
 * - Arma los recordatorios a horario y el resumen de la mañana y de la noche, con la voz del teléfono.
 * - Hace que las descargas (PDF, listas, calendario) se guarden en Descargas/Briefing.
 */
(function () {
  "use strict";
  var N = window.NachApp;
  if (!N) return; // abierto fuera de la app: no hace nada

  var LS = window.localStorage;
  var CFG_KEY = "app-cfg";
  var DEF_CFG = { manana: "06:00", noche: "22:30", silDesde: "23:00", silHasta: "06:00", avisos: true };

  function cfg() {
    try { var c = JSON.parse(LS.getItem(CFG_KEY) || "{}"); var o = {};
      for (var k in DEF_CFG) o[k] = (c[k] !== undefined ? c[k] : DEF_CFG[k]); return o;
    } catch (e) { return JSON.parse(JSON.stringify(DEF_CFG)); }
  }

  function snapshot() {
    var d = {};
    for (var i = 0; i < LS.length; i++) { var k = LS.key(i); d[k] = LS.getItem(k); }
    return d;
  }

  /* ---------- 1. Recuperar datos si el almacenamiento quedó vacío ---------- */
  try {
    if (!LS.getItem("items")) {
      var raw = N.readBackup();
      if (raw) {
        var b = JSON.parse(raw), d = b && b.datos ? b.datos : b;
        Object.keys(d || {}).forEach(function (k) { if (typeof d[k] === "string") LS.setItem(k, d[k]); });
      }
    }
  } catch (e) {}

  /* ---------- 2. Copia automática cuando cambia algo ---------- */
  var origSet = Storage.prototype.setItem, origRem = Storage.prototype.removeItem, tmr = null;
  function changed() { clearTimeout(tmr); tmr = setTimeout(guardar, 4000); }
  Storage.prototype.setItem = function (k, v) { var r = origSet.call(this, k, v); if (this === LS && k !== "__nach_tick") changed(); return r; };
  Storage.prototype.removeItem = function (k) { var r = origRem.call(this, k); if (this === LS) changed(); return r; };

  function guardar() {
    try { N.backup(JSON.stringify({ app: "briefing-nach", v: 1, fecha: new Date().toISOString(), datos: snapshot() })); } catch (e) {}
    try { programar(); } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) guardar(); });

  /* ---------- 3. Voz: la página puede usar speechSynthesis y suena la voz del teléfono ---------- */
  if (!N.web) try {
    window.SpeechSynthesisUtterance = function (t) { this.text = t || ""; this.pitch = 1; this.rate = 1; this.lang = "es-AR"; this.voice = null; };
    window.speechSynthesis = {
      getVoices: function () { return [{ name: "Voz del teléfono", lang: "es-AR", localService: true, default: true }]; },
      speak: function (u) { N.speak(String(u.text || ""), +u.pitch || 1, +u.rate || 1, true); },
      cancel: function () { N.stopSpeaking(); }, pause: function () {}, resume: function () {},
      speaking: false, pending: false, onvoiceschanged: null,
      addEventListener: function () {}, removeEventListener: function () {}
    };
  } catch (e) {}
  function decir(t, pitch, queue) { try { N.speak(t, pitch || 1, 1, !!queue); } catch (e) {} }

  /* ---------- 4. Descargas: guardar en Descargas/Briefing ---------- */
  function guardarBlob(href, name) {
    fetch(href).then(function (r) { return r.blob(); }).then(function (bl) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result), b64 = s.slice(s.indexOf(",") + 1);
        var ok = N.saveFile(name || "archivo", b64, bl.type || "");
        toast(ok ? "Guardado en Descargas › Briefing: " + name : "No pude guardar " + name);
      };
      fr.readAsDataURL(bl);
    }).catch(function () { toast("No pude guardar el archivo"); });
  }
  function esDescarga(a) { return a && a.tagName === "A" && a.hasAttribute("download") && /^(blob:|data:)/.test(a.href || ""); }
  var origClick = HTMLAnchorElement.prototype.click;
  if (!N.web) HTMLAnchorElement.prototype.click = function () { if (esDescarga(this)) { guardarBlob(this.href, this.getAttribute("download")); return; } return origClick.call(this); };
  var origDispatch = HTMLAnchorElement.prototype.dispatchEvent;
  if (!N.web) HTMLAnchorElement.prototype.dispatchEvent = function (ev) { if (ev && ev.type === "click" && esDescarga(this)) { guardarBlob(this.href, this.getAttribute("download")); return true; } return origDispatch.call(this, ev); };

  /* ---------- 5. Recordatorios y resúmenes ---------- */
  var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  function ymd(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function hm(s) { var m = /^(\d{1,2}):(\d{2})/.exec(String(s || "")); return m ? [+m[1], +m[2]] : null; }
  function enHora(d, h) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h[0], h[1], 0, 0); return x; }
  function items() { try { var a = JSON.parse(LS.getItem("items") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function persona(a) { try { var p = (window.PERSONAS || {})[a]; return p && p[0] ? p[0] : "Mic"; } catch (e) { return "Mic"; } }
  function tono(nombre) { if (nombre === "Mic") return 1.1; var h = 0; for (var i = 0; i < nombre.length; i++) h = (h * 31 + nombre.charCodeAt(i)) % 997; return 0.85 + (h % 40) / 100; }
  function horaTxt(h) { return h[1] ? h[0] + " y " + (h[1] < 10 ? "0" + h[1] : h[1]) : h[0] + (h[0] === 1 ? " en punto" : ""); }

  /** Lo que toca un día: tareas con esa fecha y hábitos o mínimos de ese día de la semana. */
  function delDia(d) {
    var f = ymd(d), wd = d.getDay(), out = [];
    items().forEach(function (x) {
      if (!x || x.done || x.est === "a" || x.archived) return;
      var h = hm(x.h0);
      if (x.ty === "t" && x.f1 === f) out.push({ x: x, h: h });
      else if ((x.ty === "h" || x.ty === "n") && h && Array.isArray(x.days) && (x.days.length === 0 || x.days.indexOf(wd) >= 0)) out.push({ x: x, h: h });
    });
    var vis = {}; out = out.filter(function (o) { var k = (o.x.n || "") + "|" + (o.h ? o.h.join(":") : ""); if (vis[k]) return false; vis[k] = 1; return true; });
    out.sort(function (a, b) { var A = a.h ? a.h[0] * 60 + a.h[1] : 9999, B = b.h ? b.h[0] * 60 + b.h[1] : 9999; return A - B; });
    return out;
  }
  function atrasadas(d) {
    var f = ymd(d);
    return items().filter(function (x) { return x && x.ty === "t" && !x.done && x.f1 && x.f1 < f; });
  }
  function hechasHoy(d) {
    var f = ymd(d);
    return items().filter(function (x) { return x && x.done && String(x.doneAt || "").slice(0, 10) === f; }).length;
  }

  function resumenManana(d) {
    var l = delDia(d), at = atrasadas(d);
    var t = "Buen día, Nach. Hoy es " + DIAS[d.getDay()] + " " + d.getDate() + " de " + MESES[d.getMonth()] + ". ";
    if (!l.length) t += "No tenés pendientes con fecha para hoy. ";
    else {
      t += "Para hoy tenés " + l.length + (l.length === 1 ? " pendiente. " : " pendientes. ");
      l.slice(0, 6).forEach(function (o) { t += (o.h ? "A las " + horaTxt(o.h) + ", " : "") + o.x.n + ". "; });
      if (l.length > 6) t += "Y " + (l.length - 6) + " más en el tablero. ";
    }
    if (at.length) t += "Hay " + at.length + (at.length === 1 ? " cosa atrasada: " : " cosas atrasadas. La primera: ") + at[0].n + ". ";
    return t + "Vamos de a un paso, corazón.";
  }
  function resumenNoche(d) {
    var man = new Date(d.getTime() + 86400000), l = delDia(man), n = hechasHoy(d);
    var t = "Buenas noches, Nach. ";
    t += n ? "Hoy completaste " + n + (n === 1 ? " cosa. " : " cosas. ") : "";
    t += l.length ? "Mañana arrancás con: " + l[0].x.n + (l[0].h ? ", a las " + horaTxt(l[0].h) : "") + ". " : "Mañana no tenés pendientes con fecha. ";
    return t + "Si querés anotar algo en el diario, es el momento. Descansá, mi vida.";
  }
  window.__nachResumen = function () { var h = new Date().getHours(); decir(h >= 18 ? resumenNoche(new Date()) : resumenManana(new Date()), 1.1, false); };

  function enSilencio(dt, c) {
    var a = hm(c.silDesde), b = hm(c.silHasta); if (!a || !b) return false;
    var m = dt.getHours() * 60 + dt.getMinutes(), A = a[0] * 60 + a[1], B = b[0] * 60 + b[1];
    return A <= B ? (m >= A && m < B) : (m >= A || m < B);
  }

  function programar() {
    var c = cfg(), now = new Date(), list = [];
    for (var k = 0; k < 3; k++) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
      var hM = hm(c.manana), hN = hm(c.noche);
      if (hM) list.push({ id: "man-" + ymd(d), at: enHora(d, hM).getTime(), title: "Buen día, Nach", text: resumenManana(d), pitch: 1.1, rate: 1 });
      if (hN) list.push({ id: "noc-" + ymd(d), at: enHora(d, hN).getTime(), title: "Cierre del día", text: resumenNoche(d), pitch: 1.1, rate: 1 });
      if (c.avisos) delDia(d).forEach(function (o) {
        if (!o.h) return; var at = enHora(d, o.h);
        if (enSilencio(at, c)) return;
        var p = persona(o.x.a);
        list.push({ id: o.x.id + "-" + ymd(d), at: at.getTime(), title: p + " te recuerda", text: p + " te recuerda: " + o.x.n + ".", pitch: tono(p), rate: 1 });
      });
    }
    var visto = {};
    list = list.filter(function (r) { var k = r.at + "|" + r.text; if (visto[k]) return false; visto[k] = 1; return r.at > now.getTime() + 30000; }).sort(function (a, b) { return a.at - b.at; }).slice(0, 60);
    N.setReminders(JSON.stringify(list));
  }

  /* ---------- 6. Copia de datos: exportar e importar ---------- */
  function exportar() {
    var j = JSON.stringify({ app: "briefing-nach", v: 1, fecha: new Date().toISOString(), datos: snapshot() });
    var name = "briefing-copia-" + ymd(new Date()) + ".json";
    var b64 = btoa(unescape(encodeURIComponent(j)));
    var ok = N.saveFile(name, b64, "application/json");
    toast(ok ? "Copia guardada en Descargas › Briefing" : "No pude guardar la copia");
  }
  window.__nachImport = function (text) {
    if (!text) { toast("No pude leer el archivo"); return; }
    var d;
    try { var o = JSON.parse(text); d = o && o.datos ? o.datos : o; } catch (e) { toast("Ese archivo no es una copia del Briefing"); return; }
    if (!d || typeof d !== "object" || !("items" in d)) { toast("Ese archivo no es una copia del Briefing"); return; }
    if (!confirm("¿Reemplazar los datos de la app por los de esta copia? Antes guardo una copia de lo que hay ahora.")) return;
    guardar();
    var keep = LS.getItem(CFG_KEY);
    LS.clear();
    Object.keys(d).forEach(function (k) { if (typeof d[k] === "string") origSet.call(LS, k, d[k]); });
    if (keep && !d[CFG_KEY]) origSet.call(LS, CFG_KEY, keep);
    origSet.call(LS, "__ts", String(Date.now()));
    guardar();
    toast("Datos importados. Recargando…");
    setTimeout(function () { location.reload(); }, 800);
  };

  /* ---------- 7. Botones de la app ---------- */
  function toast(t) {
    var e = document.getElementById("nachToast");
    if (!e) { e = document.createElement("div"); e.id = "nachToast"; document.body.appendChild(e); }
    e.textContent = t; e.className = "on"; clearTimeout(e._t); e._t = setTimeout(function () { e.className = ""; }, 3500);
  }
  window.__nachToast = toast;

  function panel() {
    var c = cfg(), p = document.getElementById("nachPanel");
    if (p) { p.remove(); return; }
    p = document.createElement("div"); p.id = "nachPanel";
    p.innerHTML =
      '<h3>App del Briefing</h3>' +
      '<button data-a="leer">🔊 Leer el resumen ahora</button>' +
      '<button data-a="callar">⏹ Callar</button>' +
      '<button data-a="exp">💾 Guardar copia de datos</button>' +
      '<button data-a="imp">📂 Cargar copia de datos</button>' +
      '<button data-a="pegar">📋 Pegar datos copiados</button>' +
      '<label>Resumen de la mañana <input type="time" data-k="manana" value="' + c.manana + '"></label>' +
      '<label>Cierre de la noche <input type="time" data-k="noche" value="' + c.noche + '"></label>' +
      '<label>Silencio desde <input type="time" data-k="silDesde" value="' + c.silDesde + '"></label>' +
      '<label>Silencio hasta <input type="time" data-k="silHasta" value="' + c.silHasta + '"></label>' +
      '<label class="chk"><input type="checkbox" data-k="avisos"' + (c.avisos ? " checked" : "") + '> Avisos de cada pendiente con horario</label>' +
      '<button data-a="probar">🔔 Probar un aviso en 10 segundos</button>' +
      (N.web ? '<button data-a="bundle">📦 Instalar versión nueva del Briefing</button>' + '<button data-a="salir">🚪 Cerrar sesión</button>'
              : '<button data-a="act">⬆️ Buscar una versión nueva</button>') +
      '<p class="ver">Versión ' + N.version() + ' · funciona sin internet</p>' +
      '<button data-a="cerrar" class="x">Cerrar</button>';
    document.body.appendChild(p);
    p.addEventListener("change", function (e) {
      var k = e.target.getAttribute("data-k"); if (!k) return;
      var o = cfg(); o[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
      LS.setItem(CFG_KEY, JSON.stringify(o)); programar(); toast("Listo, guardado");
    });
    p.addEventListener("click", function (e) {
      var a = e.target.getAttribute("data-a"); if (!a) return;
      if (a === "leer") window.__nachResumen();
      else if (a === "callar") N.stopSpeaking();
      else if (a === "exp") exportar();
      else if (a === "imp") N.pickImport();
      else if (a === "pegar") { p.remove(); pegar(); }
      else if (a === "probar") { programar(); var l = []; l.push({ id: "prueba", at: Date.now() + 10000, title: "Prueba", text: "Hola, Nach. Así te voy a avisar cada pendiente.", pitch: 1.1, rate: 1 });
        try { N.setReminders(JSON.stringify(l)); setTimeout(programar, 15000); } catch (x) {} toast(N.web ? "Esperá 10 segundos" : "Bloqueá la pantalla y esperá 10 segundos"); }
      else if (a === "bundle") N.uploadBundle();
      else if (a === "salir") N.logout();
      else if (a === "act") N.openExternal("https://github.com/nachoeet-maker/Briefing-app/releases/latest");
      else if (a === "cerrar") p.remove();
    });
  }

  function pegar() {
    var o = document.createElement("div"); o.id = "nachPegar";
    o.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:12px";
    o.innerHTML = '<div style="background:#fff;color:#1a1a1a;border-radius:16px;padding:16px;width:100%;max-width:520px;font-size:16px;color-scheme:light">' +
      '<b>Pegar datos del Briefing viejo</b><p style="margin:6px 0 8px;font-size:14px">Mantené apretado adentro del cuadro y elegí <b>Pegar</b>. Después tocá <b>Cargar</b>.</p>' +
      '<textarea style="width:100%;height:160px;box-sizing:border-box;font-size:12px;border:1px solid #bbb;border-radius:8px;padding:6px"></textarea>' +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button data-p="no" style="font-size:16px;padding:8px 14px">Cancelar</button><button data-p="si" style="font-size:16px;padding:8px 14px;font-weight:700">Cargar</button></div></div>';
    document.body.appendChild(o);
    var ta = o.querySelector("textarea");
    try { if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (t) { if (t && !ta.value) ta.value = t; }, function () {}); } catch (e) {}
    o.addEventListener("click", function (e) {
      var b = e.target.getAttribute && e.target.getAttribute("data-p");
      if (b === "no") o.remove();
      else if (b === "si") { var t = ta.value.trim(); if (!t) { toast("El cuadro está vacío"); return; } o.remove(); window.__nachImport(t); }
    });
  }

  function montar() {
    var st = document.createElement("style");
    st.textContent =
      "#nachFab{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 60px);z-index:9998;display:flex;flex-direction:column;gap:8px}" +
      "#nachFab button{width:40px;height:40px;border-radius:50%;border:0;background:rgba(255,255,255,.85);color:#1a1a1a;font-size:20px;line-height:1;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.2)}" +
      "#nachPanel{position:fixed;left:10px;right:60px;top:calc(env(safe-area-inset-top,0px) + 60px);z-index:99999;background:#fff!important;border-radius:16px;padding:16px;box-shadow:0 6px 24px rgba(0,0,0,.3);max-height:75vh;overflow:auto;font-size:17px;color:#1a1a1a!important;color-scheme:light}" +
      "#nachPanel *{color:#1a1a1a!important;opacity:1!important;text-shadow:none!important}" +
      "#nachPanel h3{margin:0 0 10px;font-weight:800}#nachPanel button{display:block;width:100%;margin:6px 0;padding:12px;border-radius:10px;border:1px solid #d9c9a8!important;background:#FFF1D6!important;font-size:17px;font-weight:600;text-align:left}" +
      "#nachPanel label{display:flex;justify-content:space-between;align-items:center;margin:8px 0;font-weight:600}#nachPanel label.chk{justify-content:flex-start;gap:8px}" +
      "#nachPanel input[type=time]{font-size:17px;padding:4px 6px;background:#fff!important;border:1px solid #999!important;border-radius:6px}#nachPanel input[type=checkbox]{width:22px;height:22px;accent-color:#F5A623}" +
      "#nachPanel .ver{color:#444!important;font-size:14px}#nachPanel .x{text-align:center}" +
      "#nachToast{position:fixed;left:50%;bottom:84px;transform:translateX(-50%);background:#333;color:#fff;padding:10px 16px;border-radius:20px;z-index:100000;opacity:0;transition:opacity .3s;font-size:15px;max-width:85vw;text-align:center}" +
      "#nachToast.on{opacity:1}";
    document.head.appendChild(st);
    var f = document.createElement("div"); f.id = "nachFab";
    f.innerHTML = '<button id="nachLeer" aria-label="Leer el resumen">🔊</button><button id="nachMenu" aria-label="Opciones de la app">⚙️</button>';
    document.body.appendChild(f);
    document.getElementById("nachLeer").onclick = function () { window.__nachResumen(); };
    document.getElementById("nachMenu").onclick = panel;
  }

  window.__nachResume = function () { try { programar(); } catch (e) {} };
  window.addEventListener("load", function () {
    try { montar(); } catch (e) {}
    setTimeout(guardar, 5000);           // primera copia y recordatorios, cuando el Briefing ya cargó
    setInterval(programar, 30 * 60000);  // cada media hora vuelve a armar los avisos
  });

  /* ---------- 8. Clima según dónde estás y noticias del día ---------- */
  var CIUDADES = { sf: { n: "Santa Fe", la: -31.633, lo: -60.700 }, sj: { n: "San Justo", la: -30.789, lo: -60.592 } };
  function porDia() { var d = new Date().getDay(); return (d === 4 || d === 5) ? CIUDADES.sj : CIUDADES.sf; }
  function km(a, b, c, d) { var r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * 6371; }
  function lugar(cb) {
    var f = porDia(), listo = false;
    var t = setTimeout(function () { if (!listo) { listo = true; cb(f.la, f.lo, f.n); } }, 8000);
    try {
      navigator.geolocation.getCurrentPosition(function (p) {
        if (listo) return; listo = true; clearTimeout(t);
        var la = p.coords.latitude, lo = p.coords.longitude, n = "donde estás";
        Object.keys(CIUDADES).forEach(function (k) { var c = CIUDADES[k]; if (km(la, lo, c.la, c.lo) < 40) n = c.n; });
        cb(la, lo, n);
      }, function () { if (!listo) { listo = true; clearTimeout(t); cb(f.la, f.lo, f.n); } }, { maximumAge: 1800000, timeout: 7000 });
    } catch (e) { if (!listo) { listo = true; clearTimeout(t); cb(f.la, f.lo, f.n); } }
  }
  function tipo(c) { if (c <= 1) return "sol"; if (c === 2) return "parcial"; if (c === 45 || c === 48) return "niebla"; if (c >= 95) return "tormenta";
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return "lluvia"; return "nublado"; }
  var EMO = { sol: "☀️", parcial: "⛅", nublado: "☁️", lluvia: "🌧️", tormenta: "⛈️", niebla: "🌫️" };
  function guardarCache(k, o) { try { caches.open("clima-cache").then(function (c) { c.put("/" + k, new Response(JSON.stringify(o))); }); } catch (e) {} }
  function leerCache(k) { try { return caches.open("clima-cache").then(function (c) { return c.match("/" + k); }).then(function (r) { return r ? r.json() : null; }); } catch (e) { return Promise.resolve(null); } }
  function hoyAR() { try { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  // El clima elige solo la opción que corresponde entre las del cronograma de HOY.
  function pintarClima(o) {
    if (!o) return;
    try { if (typeof FC !== "undefined") { (o.dias || []).forEach(function (x) { FC[x.d] = [x.k, Math.round(x.max)]; }); FCLOC = o.lugar; if (typeof bgFondos === "function") bgFondos(); } } catch (x) {}
  }
  function clima() {
    leerCache("clima").then(pintarClima);
    if (!navigator.onLine) return;
    lugar(function (la, lo, n) {
      var u = "https://api.open-meteo.com/v1/forecast?latitude=" + la.toFixed(3) + "&longitude=" + lo.toFixed(3) +
        "&daily=weather_code,temperature_2m_max&timezone=America%2FArgentina%2FBuenos_Aires&forecast_days=7";
      fetch(u).then(function (r) { return r.json(); }).then(function (j) {
        var o = { ts: Date.now(), lugar: n === "donde estás" ? n : "en " + n, dias: [] };
        j.daily.time.forEach(function (d, i) { o.dias.push({ d: d, k: tipo(j.daily.weather_code[i]), max: j.daily.temperature_2m_max[i] }); });
        guardarCache("clima", o); pintarClima(o);
      }).catch(function () {});
    });
  }
  // Noticias y charlas, y Eventos, adentro del botón flotante de Mic (se guardan donde Mic ya los lee).
  var CAT = { "Argentina": "Actualidad", "Santa Fe": "Santa Fe", "Economía": "Economía", "River": "Fútbol" };
  function volcar(o) {
    if (!o || !o.grupos) return;
    var k = hoyAR(), bz;
    try { bz = JSON.parse(LS.getItem("mic-buzon-cache") || "null"); } catch (e) { bz = null; }
    bz = bz || {}; bz.msgs = bz.msgs || []; bz.charlas = bz.charlas || {}; bz.eventos = bz.eventos || {};
    var ch = (bz.charlas[k] || []).filter(function (x) { return !x.auto; });
    o.grupos.forEach(function (g) { g.items.slice(0, 2).forEach(function (x) { ch.push({ cat: CAT[g.n] || g.n, t: x.t, txt: x.f ? "Lo cuenta " + x.f + "." : "", p: "", auto: 1 }); }); });
    bz.charlas[k] = ch;
    var ev = (bz.eventos[k] || []).filter(function (x) { return !x.auto; });
    (o.salidas || []).forEach(function (g) { g.items.slice(0, 4).forEach(function (x) { ev.push({ t: x.t, h: "", l: (g.n.replace("Salidas en ", "")) + (x.f ? " · " + x.f : ""), p: "", auto: 1 }); }); });
    bz.eventos[k] = ev;
    var nuevo = JSON.stringify(bz);
    if (nuevo !== LS.getItem("mic-buzon-cache")) LS.setItem("mic-buzon-cache", nuevo);
  }
  function noticias() {
    if (!navigator.onLine) return;
    fetch("noticias.json?t=" + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(volcar).catch(function () {});
  }
  // Botones que se pueden mover con el dedo (Mic, y parlante con configuración).
  function arrastrable(el, clave) {
    if (!el || el._mov) return; el._mov = 1;
    try { var g = JSON.parse(LS.getItem(clave) || "null"); if (g) poner(el, g.x * innerWidth, g.y * innerHeight); } catch (e) {}
    var x0, y0, l0, t0, mov = false, act = false;
    el.style.touchAction = "none";
    el.addEventListener("pointerdown", function (e) { act = true; mov = false; x0 = e.clientX; y0 = e.clientY; var r = el.getBoundingClientRect(); l0 = r.left; t0 = r.top; });
    window.addEventListener("pointermove", function (e) {
      if (!act) return; var dx = e.clientX - x0, dy = e.clientY - y0;
      if (!mov && Math.abs(dx) + Math.abs(dy) < 10) return; mov = true; poner(el, l0 + dx, t0 + dy);
    });
    window.addEventListener("pointerup", function () {
      if (!act) return; act = false;
      if (mov) { var r = el.getBoundingClientRect(); LS.setItem(clave, JSON.stringify({ x: r.left / innerWidth, y: r.top / innerHeight })); }
    });
    el.addEventListener("click", function (e) { if (mov) { e.stopPropagation(); e.preventDefault(); mov = false; } }, true);
  }
  function poner(el, x, y) {
    var r = el.getBoundingClientRect();
    x = Math.max(4, Math.min(innerWidth - r.width - 4, x)); y = Math.max(4, Math.min(innerHeight - r.height - 4, y));
    el.style.left = x + "px"; el.style.top = y + "px"; el.style.right = "auto"; el.style.bottom = "auto";
  }
  function mover() {
    arrastrable(document.getElementById("nachFab"), "mic-pos-botones");
    var m = document.getElementById("micFab"); if (m && !m.hidden) arrastrable(m, "mic-pos-mic"); else setTimeout(mover, 1500);
  }
  function extras() { try { clima(); } catch (e) {} try { noticias(); } catch (e) {} }
  window.addEventListener("load", function () { setTimeout(extras, 1500); setTimeout(mover, 2000); setInterval(extras, 30 * 60000); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(extras, 1000); });
  // «Hablar con Mic» del menú de Mic: abre el chat escrito con su voz adentro de Sistema Mic (misma sesión).
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest('button[data-m="hab"]'); if (!b) return;
    ev.stopPropagation(); ev.preventDefault();
    var menu = b.parentElement; if (menu) menu.hidden = true;
    if (document.getElementById("micChat")) return;
    var antes = LS.getItem("mic-cambio");
    var cap = document.createElement("div"); cap.id = "micChat";
    cap.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:#E9F4F1;display:flex;flex-direction:column";
    cap.innerHTML = '<button type="button" aria-label="Cerrar" style="position:absolute;top:8px;right:10px;z-index:1;border:0;border-radius:50%;width:40px;height:40px;font-size:20px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.2)">✕</button><iframe src="prueba-chat.html" title="Hablar con Mic" style="flex:1;border:0;width:100%"></iframe>';
    cap.querySelector("button").onclick = function () { cap.remove(); if (LS.getItem("mic-cambio") !== antes) location.reload(); };
    document.body.appendChild(cap);
  }, true);
})();

/* ---------- 11. «Llamar a Mic»: llamada de voz con Mic adentro de Sistema Mic ----------
 * Antes abría la app de Claude. Ahora usa el mismo panel del Briefing y el agente de Mic en ElevenLabs.
 * El micrófono solo escucha mientras Nach mantiene apretado el botón: al soltarlo, Mic contesta.
 * Topes para cuidar créditos: 3 minutos por llamada y 5 por día; corta sola si pasan 40 segundos sin hablar.
 * Sin estilo propio: usa las clases del panel de Mic (.mbt, .mlock, .mmsg). */
(function () {
  "use strict";
  var AGENTE = "agent_7001m9jrntjqfesrg4bx99qmgkmc";
  var POR_LLAMADA = 180, POR_DIA = 300, QUIETO = 40; // segundos
  var LS = window.localStorage;
  var conv = null, reloj = null, inicio = 0, ultimo = 0, antes, hablando = false, panelLl = null;
  var cambio = function () { return String(LS.getItem("mic-cambio")); };
  var hubo = function () { return antes !== undefined && cambio() !== antes; };
  var hoy = function () { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  var kd = function () { return "mic-llamada-" + hoy(); };
  var usados = function () { return +(LS.getItem(kd()) || 0); };
  var mmss = function (s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  var cargados = {};
  function cargar(src) {
    if (cargados[src]) return cargados[src];
    return (cargados[src] = new Promise(function (ok, mal) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { delete cargados[src]; mal(new Error("No se pudo cargar " + src)); }; document.head.appendChild(s); }));
  }
  function $(id) { return document.getElementById(id); }
  function estado(t) { var e = $("micLlEst"); if (e) e.textContent = t; }
  function pintar() {
    var c = $("micLlCaja"); if (!c) return;
    var resto = POR_DIA - usados();
    if (conv) {
      c.innerHTML = '<button type="button" class="mbt" data-llam="hab" style="font-size:17px;padding:14px 20px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none">🎙️ Mantené apretado para hablar</button><button type="button" class="mbt sec" data-llam="fin">Cortar</button>';
    } else {
      c.innerHTML = resto > 0
        ? '<button type="button" class="mbt" data-llam="ini" style="font-size:17px;padding:12px 18px">📞 Llamar a Mic</button>'
        : '<p>Por hoy ya usamos los ' + (POR_DIA / 60) + ' minutos de llamada, mi vida. Mañana seguimos, o escribime en «Hablar con Mic».</p>';
      estado("Minutos de hoy: " + mmss(usados()) + " de " + mmss(POR_DIA) + ".");
    }
  }
  function mic(abierto) {
    if (!conv) return;
    hablando = abierto;
    try { conv.setMicMuted(!abierto); } catch (e) {}
    var b = document.querySelector('#micPan [data-llam="hab"]');
    if (b) b.textContent = abierto ? "🔴 Te escucho… soltá para que conteste" : "🎙️ Mantené apretado para hablar";
    if (abierto) ultimo = Date.now();
  }
  async function cortar(motivo) {
    clearInterval(reloj); reloj = null;
    var c = conv; conv = null; hablando = false;
    if (inicio) { LS.setItem(kd(), String(usados() + Math.round((Date.now() - inicio) / 1000))); inicio = 0; }
    if (c) { try { await c.endSession(); } catch (e) {} }
    pintar(); if (motivo) estado(motivo);
    if (hubo() && !$("micLlCaja")) location.reload();
  }
  async function llamar() {
    if (conv || usados() >= POR_DIA) return;
    estado("Conectando con Mic…");
    try {
      await cargar("elevenlabs-client.js"); await cargar("mic-herramientas.js");
      var Conv = window.ElevenLabsClient && window.ElevenLabsClient.Conversation;
      if (!Conv) throw new Error("No se cargó la parte de ElevenLabs");
      if (antes === undefined) antes = cambio();
      conv = await Conv.startSession({
        agentId: AGENTE, connectionType: "websocket", libsampleratePath: "libsamplerate.worklet.js",
        clientTools: window.MIC_TOOLS || {},
        onConnect: function () { try { conv && conv.setMicMuted(true); } catch (e) {} },
        onModeChange: function (m) { if (!conv) return; if (m && m.mode === "speaking") { ultimo = Date.now(); estado("Mic está hablando…"); } else if (!hablando) estado("Tu turno: mantené apretado el botón y hablá."); },
        onDisconnect: function () { if (conv) cortar("La llamada terminó."); },
        onError: function (e) { estado("Problema en la llamada: " + (e && e.message || e)); },
      });
      conv.setMicMuted(true);
      inicio = Date.now(); ultimo = Date.now();
      pintar(); estado("Mic te está saludando. Después, mantené apretado el botón y hablá.");
      reloj = setInterval(function () {
        if (!conv) return;
        var dur = (Date.now() - inicio) / 1000;
        if (dur >= POR_LLAMADA || usados() + dur >= POR_DIA) { cortar("Corté para cuidar los créditos: llegamos al tope de minutos."); return; }
        if (!hablando && (Date.now() - ultimo) / 1000 >= QUIETO) { cortar("Corté porque no hablaste por un rato."); return; }
        var e = $("micLlEst"); if (e && !hablando && e.textContent.indexOf("Tu turno") === 0) e.textContent = "Tu turno: mantené apretado el botón y hablá. Llevamos " + mmss(dur) + ".";
      }, 1000);
    } catch (e) {
      conv = null; pintar();
      var t = String(e && e.message || e);
      estado(/Permission|NotAllowed|denied/i.test(t) ? "Necesito permiso para usar el micrófono. Tocá el candado de la barra de arriba y permitilo." : "No me pude conectar: " + t);
    }
  }
  // Cuando el Briefing abre su panel «Llamar a Mic», cambiamos el contenido por la llamada de acá.
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest('button[data-m="call"]'); if (!b) return;
    setTimeout(function () {
      var mp = document.querySelector('#micPan .mp[aria-label="Llamar a Mic"]'); if (!mp) return;
      var cab = mp.querySelector(".mph");
      while (cab && cab.nextSibling) cab.parentNode.removeChild(cab.nextSibling);
      var d = document.createElement("div");
      d.innerHTML = '<p>Charlá conmigo por voz, como una llamada. <b>Mantené apretado</b> el botón mientras hablás y <b>soltalo</b> para que te conteste.</p>' +
        '<div id="micLlCaja"></div><p class="mlock" id="micLlEst" style="margin-top:12px"></p><div id="hecho" class="mmsg" style="display:none"></div>' +
        '<p class="mlock">Cada minuto de llamada gasta créditos de ElevenLabs. Corto sola a los 3 minutos o si no hablás por un rato.</p>';
      mp.appendChild(d); panelLl = mp; pintar();
      // Si se cierra el panel, se corta la llamada.
      var obs = new MutationObserver(function () { if (!document.body.contains(panelLl)) { obs.disconnect(); panelLl = null; if (conv) cortar(); else if (hubo()) location.reload(); } });
      obs.observe(document.getElementById("micPan"), { childList: true, subtree: true });
    }, 0);
  });
  // Botones del panel de llamada (no pasan al Briefing).
  function boton(ev) { return ev.target.closest && ev.target.closest("#micPan [data-llam]"); }
  document.addEventListener("click", function (ev) {
    var b = boton(ev); if (!b) return; ev.stopPropagation(); ev.preventDefault();
    if (b.dataset.llam === "ini") llamar(); else if (b.dataset.llam === "fin") cortar("Cortaste la llamada.");
  }, true);
  document.addEventListener("pointerdown", function (ev) {
    var b = boton(ev); if (!b || b.dataset.llam !== "hab") return; ev.preventDefault();
    try { b.setPointerCapture(ev.pointerId); } catch (e) {}
    mic(true);
  }, true);
  ["pointerup", "pointercancel"].forEach(function (t) { document.addEventListener(t, function () { if (hablando) mic(false); }, true); });
  document.addEventListener("contextmenu", function (ev) { if (boton(ev)) ev.preventDefault(); }, true);
  document.addEventListener("visibilitychange", function () { if (document.hidden && conv) cortar("Corté porque saliste de la app."); });
})();

/* ---------- 12. Plata del mes (ámbito de Ari): título nuevo y tres subventanas que se despliegan ----------
 * Pedido de Nach (13/12): la ventana se llama «Plata del Mes (Ingresos - Egresos - Balance)» y lo que hacía
 * la ventana muy larga va adentro de tres subventanas: Separación de Ingresos, A Pagar y Movimientos del mes.
 * No borra ni cambia nada del Briefing: solo mueve lo que ya está. Sin estilo propio: usa details.sub del Briefing. */
(function () {
  "use strict";
  var TITULO = "Plata del Mes (Ingresos - Egresos - Balance)";
  var CLAVE = "mic-pl-abiertas";
  var abiertas = {};
  try { abiertas = JSON.parse(sessionStorage.getItem(CLAVE) || "{}"); } catch (e) {}
  function caja(id, titulo) {
    var d = document.createElement("details");
    d.className = "sub"; d.setAttribute("data-mic", id);
    if (abiertas[id]) d.open = true;
    d.innerHTML = '<summary>' + titulo + '</summary><div class="bd"></div>';
    d.addEventListener("toggle", function () { abiertas[id] = d.open; try { sessionStorage.setItem(CLAVE, JSON.stringify(abiertas)); } catch (e) {} });
    return d;
  }
  var ocupado = false;
  function armar() {
    var card = document.getElementById("c-plata"), lista = document.getElementById("plList"), sum = document.getElementById("plSum");
    if (!card || !lista || ocupado) return;
    ocupado = true;
    try {
      var h = card.querySelector("h2");
      if (h && h.textContent !== TITULO) h.textContent = TITULO;
      // 1. Separación de Ingresos: el porcentaje y lo que toca separar este mes.
      var sep = card.querySelector('details[data-mic="sep"]');
      if (!sep) {
        sep = caja("sep", "Separación de Ingresos");
        var pct = document.getElementById("plPct"), pp = pct && pct.closest("p");
        lista.parentNode.insertBefore(sep, lista);
        if (pp) sep.querySelector(".bd").appendChild(pp);
      }
      if (sum) {
        var regla = [].filter.call(sum.querySelectorAll(":scope > p"), function (p) { return /separar este mes|regla de separaci/i.test(p.textContent); })[0];
        if (regla) {
          var bd = sep.querySelector(".bd"), vieja = bd.querySelector('[data-mic="regla"]');
          if (vieja) vieja.remove();
          regla.setAttribute("data-mic", "regla");
          bd.appendChild(regla);
        }
      }
      // 2 y 3. A Pagar y Movimientos del mes: se arman de nuevo cada vez que el Briefing redibuja la lista.
      if (!lista.querySelector(':scope > details[data-mic]')) {
        var hijos = [].slice.call(lista.children), pagar = caja("pagar", "A Pagar"), movs = caja("movs", "Movimientos del mes"), dest = null;
        hijos.forEach(function (n) {
          var t = n.tagName === "P" ? n.textContent.trim() : "";
          if (/^A pagar$/i.test(t)) { dest = pagar; n.remove(); return; }
          if (/^Movimientos del mes$/i.test(t)) { dest = movs; n.remove(); return; }
          (dest || movs).querySelector(".bd").appendChild(n);
        });
        if (!pagar.querySelector(".bd").children.length) pagar.querySelector(".bd").innerHTML = '<p class="muted">Nada para pagar.</p>';
        lista.appendChild(pagar); lista.appendChild(movs);
      }
    } catch (e) {}
    ocupado = false;
  }
  function vigilar() {
    var lista = document.getElementById("plList"), sum = document.getElementById("plSum");
    if (!lista) return false;
    var ob = new MutationObserver(function () { if (!ocupado) armar(); });
    ob.observe(lista, { childList: true });
    if (sum) ob.observe(sum, { childList: true });
    armar();
    return true;
  }
  if (!vigilar()) {
    var n = 0, t = setInterval(function () { if (vigilar() || ++n > 60) clearInterval(t); }, 500);
  }
})();

/* ---------- 13. Lista de Josi (Proyectos · todos los ámbitos) descargable ----------
 * Pedido de Nach (13/12): que la lista de proyectos de Josi se pueda descargar.
 * Copia el formato de la Lista de compras de Ari: «⬇️ Descargar (Excel)» y «🧾 Descargar en texto».
 * No toca el Briefing: lee lo que ya muestra la lista y los datos guardados. Sin estilo propio (botones qb sec). */
(function () {
  "use strict";
  function hoy() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function fecha(f) { if (!f) return ""; var p = String(f).split("-"); return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : String(f); }
  function items() { try { var a = JSON.parse(localStorage.getItem("items") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function ambito(i) {
    var b = document.querySelector('#at button[data-a="' + i + '"]'), s = b && b.children[1], t = "";
    if (s) [].forEach.call(s.childNodes, function (n) { if (n.nodeType === 3) t += n.textContent; });
    return t.replace(/^\s*\d+\.\s*/, "").trim();
  }
  function texto(el) {
    var c = el.cloneNode(true);
    [].forEach.call(c.querySelectorAll("input,button"), function (n) { n.remove(); });
    return c.textContent.replace(/\s+/g, " ").trim();
  }
  var TIPO = { o: "Objetivo", p: "Proyecto", m: "Meta", t: "Tarea" };
  function porFecha(p, q) { return (p.f1 || "9") < (q.f1 || "9") ? -1 : (p.f1 || "9") > (q.f1 || "9") ? 1 : 0; }
  // Arma las filas: proyectos simples (como se ven en la lista) y proyectos con metas y tareas (de los datos).
  function filas() {
    var bd = document.querySelector('details[data-ok="0-prj"] > .bd'), A = items(), R = [];
    function hijos(pid, nivel, padre) {
      if (nivel > 8) return;
      A.filter(function (y) { return y.par === pid && y.ty !== "o" && y.ty !== "p"; })
        .sort(function (p, q) { return (p.ty === q.ty ? 0 : (p.ty === "m" ? -1 : 1)) || porFecha(p, q); })
        .forEach(function (y) {
          R.push({ n: nivel, amb: ambito(y.a), tipo: TIPO[y.ty] || "", nom: y.n || "", den: padre, ini: fecha(y.f0), fin: (y.est === "e" && y.f1 ? "~" : "") + fecha(y.f1), hecho: !!y.done });
          hijos(y.id, nivel + 1, y.n || "");
        });
    }
    if (bd) [].forEach.call(bd.querySelectorAll(":scope > label[class~='h']"), function (l) {
      var ck = l.querySelector("input[data-pj],input[data-pq]"); if (!ck) return;
      var s = l.querySelector("span"), nom = s ? texto(s) : texto(l), amb = "", m = /\s\(([^()]*)\)$/.exec(nom);
      if (m) { amb = m[1]; nom = nom.slice(0, m.index).trim(); }
      R.push({ n: 0, amb: amb, tipo: "Proyecto", nom: nom, den: "", ini: "", fin: "", hecho: ck.checked });
      var pj = ck.getAttribute("data-pj");
      if (pj) hijos("sp:" + pj.replace("-", ":"), 1, nom);
    });
    A.filter(function (x) { return x.ty === "p"; }).sort(porFecha).forEach(function (x) {
      var padre = x.par && A.filter(function (y) { return y.id === x.par; })[0];
      R.push({ n: 0, amb: ambito(x.a), tipo: "Proyecto", nom: x.n || "", den: padre ? padre.n || "" : "", ini: fecha(x.f0), fin: (x.est === "e" && x.f1 ? "~" : "") + fecha(x.f1), hecho: !!x.done });
      hijos(x.id, 1, x.n || "");
    });
    return R;
  }
  function celda(v) { return '"' + String(v === undefined || v === null ? "" : v).replace(/"/g, '""') + '"'; }
  function csv() {
    var R = [["Estado", "Tipo", "Nombre", "Dentro de", "Ámbito", "Inicio", "Fecha de fin"]];
    filas().forEach(function (f) { R.push([f.hecho ? "Hecho" : "Pendiente", f.tipo, f.nom, f.den, f.amb, f.ini, f.fin]); });
    return "﻿" + R.map(function (r) { return r.map(celda).join(";"); }).join("\r\n");
  }
  function txt() {
    var F = filas(), t = "PROYECTOS · TODOS LOS ÁMBITOS (lista de Josi) · " + fecha(hoy()) + "\n";
    F.forEach(function (f) {
      if (!f.n) t += "\n";
      t += new Array(f.n + 1).join("    ") + (f.hecho ? "[x] " : "[ ] ") + (f.n ? f.tipo + ": " : "") + f.nom
        + (f.fin ? " · fin " + f.fin : "") + (!f.n && f.amb ? " · " + f.amb : "") + "\n";
    });
    if (!F.length) t += "\nNo hay proyectos todavía.\n";
    else t += "\n" + F.filter(function (f) { return !f.n; }).length + " proyectos\n";
    return t;
  }
  function bajar(nombre, contenido, tipo) {
    try {
      var b = new Blob([contenido], { type: tipo }), u = URL.createObjectURL(b), a = document.createElement("a");
      a.href = u; a.download = nombre; document.body.appendChild(a); a.click();
      setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 1500);
    } catch (e) {}
  }
  function poner() {
    var bd = document.querySelector('details[data-ok="0-prj"] > .bd');
    if (!bd || bd.querySelector('[data-mic="josi-dl"]')) return;
    var p = document.createElement("p");
    p.setAttribute("data-mic", "josi-dl"); p.style.margin = "0 0 8px";
    p.innerHTML = '<button class="qb sec" type="button" data-josidl="csv" title="Se abre en Excel o Google Sheets">⬇️ Descargar (Excel)</button> '
      + '<button class="qb sec" type="button" data-josidl="txt" title="La lista con sus metas y tareas, para leer o imprimir">🧾 Descargar en texto</button>';
    bd.insertBefore(p, bd.firstChild);
  }
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("[data-josidl]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var d = hoy();
    if (b.getAttribute("data-josidl") === "csv") bajar("Proyectos_de_Josi_" + d + ".csv", csv(), "text/csv;charset=utf-8");
    else bajar("Proyectos_de_Josi_" + d + ".txt", txt(), "text/plain;charset=utf-8");
  }, true);
  function vigilar() {
    var ap = document.getElementById("ap");
    if (!ap) return false;
    new MutationObserver(poner).observe(ap, { childList: true });
    poner();
    return true;
  }
  if (!vigilar()) {
    var n = 0, t = setInterval(function () { if (vigilar() || ++n > 60) clearInterval(t); }, 500);
  }
})();
