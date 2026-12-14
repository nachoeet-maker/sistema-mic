/* Sistema Mic · conexión propia con Google Calendar.
   Reemplaza la conexión de Claude (claude.use("mcp")) cuando la app corre fuera de Claude.
   Usa Google Identity Services (token en el navegador, sin secretos) y la API de Calendar. */
(function () {
  var CID = (window.MIC_CFG && window.MIC_CFG.gcalClientId) || "";
  var SCOPE = "https://www.googleapis.com/auth/calendar.events";
  var TZ = "America/Argentina/Buenos_Aires", OFF = "-03:00";
  var API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
  var TK = "gcal-tok";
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
  function pedirToken(conVentana) {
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
        client.requestAccessToken({ prompt: conVentana ? "" : "none" });
      });
    });
  }
  function conZona(s) { return /[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : s + OFF; }
  function cuerpo(a) {
    var b = {};
    if (a.summary != null) b.summary = a.summary;
    if (a.description != null) b.description = a.description;
    if (a.location != null) b.location = a.location;
    if (a.startTime) b.start = { dateTime: conZona(a.startTime), timeZone: TZ };
    if (a.endTime) b.end = { dateTime: conZona(a.endTime), timeZone: TZ };
    if (a.overrideReminders) b.reminders = { useDefault: false, overrides: a.overrideReminders };
    return b;
  }

  function hacerMcp(tok) {
    function llamar(met, url, body) {
      return fetch(url, {
        method: met,
        headers: Object.assign({ Authorization: "Bearer " + tok }, body ? { "Content-Type": "application/json" } : {}),
        body: body ? JSON.stringify(body) : undefined
      }).then(function (r) {
        if (r.status === 401 || r.status === 403) { localStorage.removeItem(TK); throw Object.assign(new Error("auth"), { code: "auth" }); }
        if (r.status === 204 || r.status === 410) return {};
        if (!r.ok) throw Object.assign(new Error("http " + r.status), { code: "http_" + r.status });
        return r.json();
      });
    }
    return {
      callTool: function (srv, nombre, a) {
        a = a || {};
        if (nombre === "list_events") {
          var q = "?singleEvents=true&maxResults=" + (a.pageSize || 10) +
            (a.startTime ? "&timeMin=" + encodeURIComponent(conZona(a.startTime)) : "") +
            (a.endTime ? "&timeMax=" + encodeURIComponent(conZona(a.endTime)) : "") +
            (a.fullText ? "&q=" + encodeURIComponent(a.fullText) : "");
          return llamar("GET", API + q).then(function (j) { return { payload: { events: j.items || [] } }; });
        }
        if (nombre === "create_event") return llamar("POST", API, cuerpo(a)).then(function (j) { return { payload: { id: j.id } }; });
        if (nombre === "update_event") return llamar("PATCH", API + "/" + encodeURIComponent(a.eventId), cuerpo(a)).then(function (j) { return { payload: { id: j.id } }; });
        if (nombre === "delete_event") return llamar("DELETE", API + "/" + encodeURIComponent(a.eventId)).then(function () { return { payload: {} }; });
        return Promise.reject(new Error("no soportado: " + nombre));
      }
    };
  }

  // Lo llama el Briefing en lugar de claude.use("mcp").
  // Con token vigente anda solo; si no, pide permiso a Google solo cuando Nach toca el botón.
  window.__gcalMcp = function (manual) {
    if (!CID) return Promise.reject(new Error("sin client id"));
    var t = tokGuardado();
    if (t) return Promise.resolve(hacerMcp(t));
    if (!manual) return Promise.resolve(null);
    return pedirToken(true).then(hacerMcp);
  };
})();
