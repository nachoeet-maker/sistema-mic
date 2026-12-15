/* Sistema Mic · conexión propia con Google Drive (solo los archivos que crea la app).
   La usa Absorción de datos para subir fotos, audios, videos y PDF a «Absorción de datos › Para pasar a Claude»
   cuando la app corre fuera de Claude. Token en el navegador, sin secretos. */
(function () {
  var CID = (window.MIC_CFG && window.MIC_CFG.gcalClientId) || "";
  var SCOPE = "https://www.googleapis.com/auth/drive.file";
  var TK = "gdrive-tok", API = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
  var gisP = null, client = null;

  function loadGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (gisP) return gisP;
    gisP = new Promise(function (ok, ko) {
      var s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client"; s.async = true;
      s.onload = function () { ok(); }; s.onerror = function () { gisP = null; ko(new Error("gis")); };
      document.head.appendChild(s);
    });
    return gisP;
  }
  function tokGuardado() {
    try { var t = JSON.parse(localStorage.getItem(TK) || "null"); if (t && t.v && t.x > Date.now() + 60000) return t.v; } catch (e) {}
    return null;
  }
  function pedirToken() {
    return loadGis().then(function () {
      return new Promise(function (ok, ko) {
        if (!client) client = google.accounts.oauth2.initTokenClient({ client_id: CID, scope: SCOPE, callback: function () {} });
        client.callback = function (r) {
          if (r && r.access_token) {
            localStorage.setItem(TK, JSON.stringify({ v: r.access_token, x: Date.now() + (+r.expires_in || 3600) * 1000 }));
            ok(r.access_token);
          } else ko(Object.assign(new Error("auth"), { code: "auth" }));
        };
        client.error_callback = function () { ko(Object.assign(new Error("auth"), { code: "auth" })); };
        client.requestAccessToken({ prompt: "" });
      });
    });
  }
  function aBytes(b64) { var s = atob(b64 || ""), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function consulta(q) { // la consulta viene escrita como para el conector de Claude
    return String(q || "").replace(/\btitle\s*=/g, "name =").replace(/parentId\s*=\s*'([^']+)'/g, "'$1' in parents");
  }

  function hacerMcp(tok) {
    function llamar(met, url, body, tipo) {
      var h = { Authorization: "Bearer " + tok }; if (tipo) h["Content-Type"] = tipo;
      return fetch(url, { method: met, headers: h, body: body }).then(function (r) {
        if (r.status === 401) { localStorage.removeItem(TK); throw Object.assign(new Error("auth"), { code: "auth" }); }
        if (!r.ok) throw Object.assign(new Error("http " + r.status), { code: "http_" + r.status });
        return r.json();
      });
    }
    return {
      callTool: function (srv, nombre, a) {
        a = a || {};
        if (nombre === "search_files") {
          var q = "?q=" + encodeURIComponent(consulta(a.query)) + "&pageSize=" + (a.pageSize || 10) + "&fields=files(id,name)&spaces=drive";
          return llamar("GET", API + q).then(function (j) { return { payload: { files: j.files || [] } }; });
        }
        if (nombre === "create_file") {
          var meta = { name: a.title || "Sin nombre" };
          if (a.contentMimeType) meta.mimeType = a.contentMimeType;
          if (a.parentId) meta.parents = [a.parentId];
          if (meta.mimeType === "application/vnd.google-apps.folder" || !a.base64Content)
            return llamar("POST", API + "?fields=id", JSON.stringify(meta), "application/json").then(function (j) { return { payload: { id: j.id } }; });
          var B = "micabs" + Date.now(), cuerpo = new Blob([
            "--" + B + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(meta) + "\r\n--" + B + "\r\nContent-Type: " + (meta.mimeType || "application/octet-stream") + "\r\n\r\n",
            aBytes(a.base64Content), "\r\n--" + B + "--"]);
          return llamar("POST", UP + "?uploadType=multipart&fields=id", cuerpo, "multipart/related; boundary=" + B).then(function (j) { return { payload: { id: j.id } }; });
        }
        return Promise.reject(new Error("no soportado: " + nombre));
      }
    };
  }

  // ¿Hay permiso vigente? (si no, Absorción lo pide cuando Nach toca 📎 Subir)
  window.__gdriveOk = function () { return !!tokGuardado(); };
  // Lo llama Absorción de datos en lugar de claude.use("mcp"). Con manual=true abre la ventana de Google.
  window.__gdriveMcp = function (manual) {
    if (!CID) return Promise.reject(new Error("sin client id"));
    var t = tokGuardado();
    if (t) return Promise.resolve(hacerMcp(t));
    if (!manual) return Promise.resolve(null);
    return pedirToken().then(hacerMcp);
  };
})();
