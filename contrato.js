/* Nuestro contrato: botón en Configuración, debajo de «Mejoras a realizar en la app».
 * Es el mismo archivo en el Briefing (js/contrato.js) y en la app (contrato.js).
 * El texto NO está acá: vive en la clave «contrato» ({t: texto, f: fecha}) y se sincroniza como el resto de los datos. */
(function () {
  "use strict";
  if (window.__contrato) return;
  window.__contrato = true;
  var K = "contrato", box = null;
  var MEJ = "https://claude.ai/new?q=" + encodeURIComponent("Mic, soy Nach. Quiero mejorar nuestro contrato. Leelo en Supabase (proyecto sistema-mic, tabla mic_datos, clave contrato), preguntame qué cambio quiero y guardalo ahí mismo.");

  function leer() { try { var o = JSON.parse(localStorage.getItem(K) || "null"); return o && typeof o.t === "string" ? o : null; } catch (e) { return null; } }
  function hoy() { return new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }); }
  function fecha(f) { var p = String(f || "").split("-"); return p.length === 3 ? +p[2] + "/" + +p[1] + "/" + p[0] : ""; }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function resumen() { var o = leer(); return o ? "Actualizado el " + fecha(o.f) : "Todavía no se sincronizó"; }
  function cab() { return '<div class="oh"><button class="bk" data-o="home" type="button" aria-label="Volver">‹</button><div class="oi">🤝</div><h3>Nuestro contrato</h3><button class="sec" id="ordX" data-o="x" type="button" aria-label="Cerrar">✕</button></div>'; }
  function aviso(t) { var e = box.querySelector("#ctrSt"); if (e) e.textContent = t; }
  var MARCO = "width:100%;box-sizing:border-box;border:1px solid #e3ebe9;border-radius:14px;background:#f7fbfa;color:#1d2b28;padding:12px;margin:0;";

  function ver(msg) {
    var o = leer();
    box.innerHTML = cab() + '<p style="margin:0 4px 10px;color:#6b7c78;font-size:13px">Cómo trabajamos Mic y vos. Copialo al empezar una charla nueva.</p>' +
      (o ? '<div style="' + MARCO + 'white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 system-ui,sans-serif">' + esc(o.t) + '</div><button data-c2="copiar" type="button">📋 Copiar</button><a href="' + MEJ + '" target="_blank" rel="noopener" style="display:inline-block;border-radius:18px;padding:9px 16px;font:600 14px system-ui,sans-serif;background:#1F7A6B;color:#fff;text-decoration:none;margin:6px 6px 0 0">💬 Mejorar con Mic</a><button class="sec" data-c2="editar" type="button">✏️ Editar</button>'
         : '<p style="margin:4px">Todavía no llegó a este dispositivo. Cerrá y volvé a abrir con internet.</p>') +
      '<p id="ctrSt" role="status" style="margin:10px 4px 0;font-size:13px;color:#6b7c78">' + (msg || resumen()) + '</p>';
    box.scrollTop = 0;
  }
  function editar() {
    var o = leer();
    box.innerHTML = cab() + '<textarea id="ctrTx" aria-label="Texto del contrato" style="' + MARCO + 'height:56vh;font:16px/1.5 system-ui,sans-serif;resize:vertical"></textarea><button data-c2="guardar" type="button">Guardar</button><button class="sec" data-c2="cancelar" type="button">Cancelar</button><p id="ctrSt" role="status" style="margin:10px 4px 0;font-size:13px;color:#6b7c78"></p>';
    box.querySelector("#ctrTx").value = o ? o.t : "";
  }
  function copiar() {
    var t = leer().t;
    function plan2() {
      var a = document.createElement("textarea"), ok = false; a.value = t; a.style.cssText = "position:fixed;top:0;opacity:0"; document.body.appendChild(a); a.select();
      try { ok = document.execCommand("copy"); } catch (e) {}
      a.remove(); aviso(ok ? "Copiado ✔" : "No pude copiarlo. Mantené apretado el texto y copialo a mano.");
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { aviso("Copiado ✔"); }, plan2); else plan2();
  }
  function accion(a) {
    if (a === "abrir" || a === "cancelar") ver();
    else if (a === "copiar") copiar();
    else if (a === "editar") editar();
    else if (a === "guardar") {
      var t = box.querySelector("#ctrTx").value.trim();
      if (!t) { aviso("El contrato no puede quedar vacío."); return; }
      try { localStorage.setItem(K, JSON.stringify({ t: t, f: hoy() })); } catch (e) { aviso("No pude guardarlo en este dispositivo."); return; }
      ver("Guardado ✔");
    }
  }
  function fila() {
    var m = box.querySelector('.orow[data-o="mej"]');
    if (!m || box.querySelector('[data-c2="abrir"]')) return;
    var b = document.createElement("button"); b.className = "orow"; b.type = "button"; b.setAttribute("data-c2", "abrir");
    b.innerHTML = '<span class="ic">🤝</span><span class="tx">Nuestro contrato<small>' + resumen() + '</small></span><span class="ch">›</span>';
    m.insertAdjacentElement("afterend", b);
  }
  function arrancar() {
    box = document.getElementById("ordBox"); if (!box) return false;
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-c2]"); if (b) { e.stopPropagation(); accion(b.getAttribute("data-c2")); } });
    new MutationObserver(fila).observe(box, { childList: true });
    fila(); return true;
  }
  if (!arrancar()) { var n = 0, iv = setInterval(function () { if (arrancar() || ++n > 60) clearInterval(iv); }, 500); }
})();
