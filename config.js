/* Sistema Mic · configuración pública (sin datos personales). */
window.MIC_CFG = {
  version: "2.4",
  url: "https://maveqbotyooczvlmqoqy.supabase.co",
  key: "sb_publishable_jNJNa6R5QsflV5kYrgn2rw_j9-7IoYT", // clave pública: sin sesión no puede leer ni escribir nada
  bucket: "sistema-mic",   // depósito privado en Supabase
  app: "briefing.html", // tu Briefing (privado)
  estado: "datos/estado.json", // tus datos sincronizados (privado)
  cache: "mic-bundle",
  gcalClientId: "8795101788-hjlnfopehshef56r78tktircl8rdcka1.apps.googleusercontent.com" // ID público de Google (no es secreto)
};
window.MIC = {
  // Lo que se sincroniza nunca lleva la sesión (sb-...) ni las marcas internas (mic-...).
  limpiar: function (d) { var o = {}; Object.keys(d || {}).forEach(function (k) { if (k.indexOf("sb-") !== 0 && k.indexOf("mic-") !== 0) o[k] = d[k]; }); return o; },
  huella: function (d) {
    var s = ""; Object.keys(d).sort().forEach(function (x) { if (x !== "__nach_tick") s += x + "\u0001" + d[x] + "\u0002"; });
    var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h);
  }
};
