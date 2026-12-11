"""Arma noticias.json con titulares públicos de Google Noticias (sin claves ni costo)."""
import json, urllib.request, urllib.parse, xml.etree.ElementTree as ET
from datetime import datetime, timezone

BASE = "https://news.google.com/rss"
Q = "hl=es-419&gl=AR&ceid=AR:es-419"
GRUPOS = [
    ("Argentina", BASE + "?" + Q),
    ("Santa Fe", BASE + "/search?q=" + urllib.parse.quote('"Santa Fe" provincia when:1d') + "&" + Q),
    ("Economía", BASE + "/search?q=" + urllib.parse.quote("economía Argentina dólar when:2d") + "&" + Q),
    ("River", BASE + "/search?q=" + urllib.parse.quote('"River Plate" when:2d') + "&" + Q),
]
SALIDAS = [
    ("Salidas en Santa Fe", BASE + "/search?q=" + urllib.parse.quote('"Santa Fe" (show OR recital OR feria OR festival OR agenda OR peña) when:7d') + "&" + Q),
    ("Salidas en San Justo", BASE + "/search?q=" + urllib.parse.quote('"San Justo" Santa Fe (show OR feria OR festival OR fiesta OR peña) when:14d') + "&" + Q),
]

def leer(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (sistema-mic noticias)"})
    root = ET.fromstring(urllib.request.urlopen(req, timeout=30).read())
    out = []
    for it in root.iter("item"):
        t = (it.findtext("title") or "").strip()
        f = (it.findtext("source") or "").strip()
        if f and t.endswith(" - " + f):
            t = t[: -len(" - " + f)]
        l = (it.findtext("link") or "").strip()
        if t and l.startswith("https://"):
            out.append({"t": t, "l": l, "f": f})
        if len(out) >= 6:
            break
    return out

grupos = []
for n, u in GRUPOS:
    try:
        grupos.append({"n": n, "items": leer(u)})
    except Exception as e:
        print("falló", n, e)
salidas = []
for n, u in SALIDAS:
    try:
        salidas.append({"n": n, "items": leer(u)})
    except Exception as e:
        print("falló", n, e)
data = {"ts": datetime.now(timezone.utc).isoformat(), "grupos": [g for g in grupos if g["items"]], "salidas": [g for g in salidas if g["items"]]}
if data["grupos"]:
    json.dump(data, open("noticias.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
