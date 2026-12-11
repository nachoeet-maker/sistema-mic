/* Sistema Mic · acciones de Mic (crear y leer en tus datos de este equipo). */
(function () {
  const AMB = [["proyectos","josi","joseias"],["conflictos","problemas","lore","lorena"],["religion","fe","cele","celeste"],["cultura","musica","arte","meli","melina"],["salud","higiene","tramites","nere","nerea"],["hogar","social","viajes","vestimenta","marinita","marina"],["trabajo","educacion","vale","valentina"],["deporte","ejercicio","anto","antonela"],["tecnicas","habilidades","sofi","sofia"],["finanzas","economia","negocios","compras","plata","ari","ariana"],["orden","limpieza","mantenimiento","jardineria","ivo","ivana"],["cocina","gastronomia","maggie"],["mateo","matu"],["vehiculos","moto","fran","franco"],["briefings","briefing","pedro"],["tareas","nai","nair"]];
  const QUIEN = ["Josi","Lore","Cele","Meli","Nere","Marinita","Vale","Anto","Sofi","Ari","Ivo","Maggie","Matu","Fran","Pedro","Nai"];
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const hoy = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const box = () => document.getElementById("hecho");
  function crear_objetivo(p) {
    const t = norm(p.ambito), a = AMB.findIndex(ws => ws.some(w => t.includes(w)));
    if (a < 0) return "No encontré el ámbito «" + p.ambito + "». Pedile que lo diga de otra forma.";
    const texto = String(p.objetivo || "").trim();
    if (!texto) return "Falta el texto del objetivo.";
    const f = /^\d{4}-\d{2}-\d{2}$/.test(p.fecha_limite || "") ? p.fecha_limite : "2027-12-31";
    let items = [];
    try { items = JSON.parse(localStorage.getItem("items") || "[]"); } catch (e) { return "No pude leer tus datos."; }
    const it = { id: "vo-" + Date.now().toString(36), ty: "o", a: a, n: texto, par: "", f1: f, est: "e", done: false, cre: hoy(), ind: "" };
    items.push(it);
    localStorage.setItem("items", JSON.stringify(items));
    localStorage.setItem("mic-cambio", String(Date.now()));
    box().style.display = "block";
    box().textContent = "";
    const l = document.createElement("div"); l.textContent = "✔ Objetivo nuevo para " + QUIEN[a] + ": " + texto + " (hasta " + f + ")";
    const b = document.createElement("button"); b.textContent = "Deshacer";
    b.onclick = () => { try { const L = JSON.parse(localStorage.getItem("items") || "[]").filter(x => x.id !== it.id); localStorage.setItem("items", JSON.stringify(L)); localStorage.setItem("mic-cambio", String(Date.now())); l.textContent = "Lo deshice."; b.remove(); } catch (e) {} };
    box().append(l, b);
    return "Listo: objetivo creado en el ámbito de " + QUIEN[a] + ", con fecha límite " + f + ".";
  }
  const fecha = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "";
  const hora = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || "").trim()); return m ? m[1].padStart(2, "0") + ":" + m[2] : ""; };
  const area = n => { const t = norm(n); return AMB.findIndex(ws => ws.some(w => t.includes(w))); };
  function cargar() { return JSON.parse(localStorage.getItem("items") || "[]"); }
  function guardarItem(it, txt) {
    const items = cargar(); items.push(it);
    localStorage.setItem("items", JSON.stringify(items)); localStorage.setItem("mic-cambio", String(Date.now()));
    box().style.display = "block"; box().textContent = "";
    const l = document.createElement("div"); l.textContent = "✔ " + txt;
    const b = document.createElement("button"); b.textContent = "Deshacer";
    b.onclick = () => { try { localStorage.setItem("items", JSON.stringify(cargar().filter(x => x.id !== it.id))); localStorage.setItem("mic-cambio", String(Date.now())); l.textContent = "Lo deshice."; b.remove(); } catch (e) {} };
    box().append(l, b);
  }
  function buscar(items, a, tipos, txt) {
    const t = norm(txt), L = items.filter(x => tipos.includes(x.ty) && x.a === a && !x.done);
    return L.filter(x => norm(x.n).includes(t) || t.includes(norm(x.n))).concat(L.filter(x => { const w = t.split(/\s+/).filter(z => z.length > 3); return w.length && w.every(z => norm(x.n).includes(z)); }));
  }
  function crear_proyecto(p) {
    const a = area(p.ambito); if (a < 0) return "No encontré el ámbito «" + p.ambito + "».";
    const nombre = String(p.proyecto || "").trim(); if (!nombre) return "Falta el nombre del proyecto.";
    let items; try { items = cargar(); } catch (e) { return "No pude leer tus datos."; }
    const ob = buscar(items, a, ["o"], p.objetivo);
    if (!ob.length) { const os = items.filter(x => x.ty === "o" && x.a === a && !x.done).map(x => x.n); return os.length ? "No encontré ese objetivo. Los objetivos de " + QUIEN[a] + " son: " + os.join(" | ") : QUIEN[a] + " todavía no tiene objetivos. Hay que crear uno primero."; }
    const o = ob[0], f0 = fecha(p.fecha_inicio) || hoy(), f1 = fecha(p.fecha_limite) || o.f1 || "2027-12-31";
    guardarItem({ id: "vp-" + Date.now().toString(36), ty: "p", a: a, n: nombre, par: o.id, f0: f0, f1: f1, est: "e", done: false, cre: hoy(), st: [] }, "Proyecto nuevo para " + QUIEN[a] + ": " + nombre + " (en «" + o.n + "», del " + f0 + " al " + f1 + ")");
    return "Listo: proyecto «" + nombre + "» creado dentro del objetivo «" + o.n + "», del " + f0 + " al " + f1 + ".";
  }
  function crear_tarea(p) {
    const a = area(p.ambito); if (a < 0) return "No encontré el ámbito «" + p.ambito + "».";
    const n = String(p.tarea || "").trim(); if (!n) return "Falta qué hay que hacer.";
    const f = fecha(p.fecha), h0 = hora(p.hora), h1 = hora(p.hora_fin);
    if (!f || !h0) return "Falta la fecha o la hora. Preguntale a Nach y volvé a intentar.";
    let items; try { items = cargar(); } catch (e) { return "No pude leer tus datos."; }
    let par = "", dentro = "";
    if (String(p.dentro_de || "").trim()) {
      const m = buscar(items, a, ["p", "m"], p.dentro_de);
      if (!m.length) { const ps = items.filter(x => (x.ty === "p" || x.ty === "m") && x.a === a && !x.done).map(x => x.n).slice(0, 8); return "No encontré «" + p.dentro_de + "» en " + QUIEN[a] + "." + (ps.length ? " Opciones: " + ps.join(" | ") : ""); }
      par = m[0].id; dentro = m[0].n;
    }
    guardarItem({ id: "vt-" + Date.now().toString(36), ty: "t", a: a, n: n, par: par, f1: f, est: "r", done: false, cre: hoy(), dur: "", fr: "d", h0: h0, h1: h1, cal: "" }, "Tarea nueva para " + QUIEN[a] + ": " + n + " (" + f + " a las " + h0 + (h1 ? " hasta " + h1 : "") + (dentro ? ", en «" + dentro + "»" : "") + ")");
    return "Listo: tarea «" + n + "» para el " + f + " a las " + h0 + (h1 ? " hasta las " + h1 : "") + (dentro ? ", dentro de «" + dentro + "»" : "") + ".";
  }
  function leer_tareas(p) {
    const d = fecha(p && p.fecha) || hoy();
    let items; try { items = cargar(); } catch (e) { return "No pude leer tus datos."; }
    const [Y, M, D] = d.split("-").map(Number), wd = new Date(Y, M - 1, D).getDay();
    const hk = (x) => localStorage.getItem("h-" + Y + "-" + M + "-" + D + "-" + x.a + "-" + x.hk) === "1";
    const hoyL = [], vistos = {};
    items.forEach(x => {
      if (x.done) return;
      if (x.ty === "t" && x.f1 === d) hoyL.push({ h: x.h0 || "", n: x.n, q: QUIEN[x.a] || "" });
      if ((x.ty === "h" || x.ty === "n") && x.h0 && x.hk != null && (x.cre || "") <= d && (!x.days || !x.days.length || x.days.indexOf(wd) > -1) && !hk(x) && !vistos[x.n]) { vistos[x.n] = 1; hoyL.push({ h: x.h0, n: x.n, q: QUIEN[x.a] || "" }); }
    });
    hoyL.sort((a, b) => (a.h || "99") < (b.h || "99") ? -1 : 1);
    const venc = items.filter(x => x.ty === "t" && !x.done && x.f1 && x.f1 < hoy()).sort((a, b) => a.f1 < b.f1 ? 1 : -1);
    const con = hoyL.filter(x => x.h);
    let r = "Día " + d + ". Resumen: " + hoyL.length + " tareas" + (con.length ? ", la primera a las " + con[0].h : "") + ". Vencidas sin hacer: " + venc.length + ".";
    if (hoyL.length) r += " Detalle de hoy: " + hoyL.map(x => (x.h ? x.h + " " : "sin hora ") + x.n + (x.q ? " (" + x.q + ")" : "")).join("; ") + ".";
    if (venc.length) r += " Vencidas (las más recientes primero): " + venc.slice(0, 10).map(x => x.n + " (del " + x.f1 + ", " + (QUIEN[x.a] || "") + ")").join("; ") + (venc.length > 10 ? "; y " + (venc.length - 10) + " más" : "") + ".";
    return r;
  }
  window.MIC_TOOLS = { crear_objetivo, crear_proyecto, crear_tarea, leer_tareas };
})();
