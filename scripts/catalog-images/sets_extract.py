"""Extrae los 'instrument sets' de las listas del proveedor.

Un set = fila de producto con precio (col. 0 del PDF) + todas las filas de piezas que siguen
hasta la siguiente fila de producto (puede haber varios sets por página y sets que continúan
en la página siguiente). Código, sistema y nombre en español: de los JSON del mismo PDF.
Salida: /home/ubuntu/catalog/instrument_sets.json
"""
import json, re, os, difflib
import pdfplumber

PDF_DIR = "/home/ubuntu/projects/ortopedia-orthotech-8c848f41"
JSON_DIR = "/home/ubuntu/catalog/json"
OUT = "/home/ubuntu/catalog/instrument_sets.json"
FILES = ["1.Locking Plate Instrument Set-2024", "Locking Plate Instrument Set-2024", "Locking Plate Instrument Set-2025",
         "Intramedullary Nail Instrument Set", "Intramedullary Nail Instrument Set-2026", "Spinal System Instrument Set-GS"]
PRICE_RE = re.compile(r"\$\s*([\d,]+(?:\.\d+)?)")
PAREN_RE = re.compile(r"[（(]\s*(?:PN\s*[：:]?\s*)?([A-Za-z0-9][A-Za-z0-9/\- ]*?)\s*[）)]")
LEAD_RE = re.compile(r"^(?:PN\s*[：:]?\s*)?([A-Z]{1,4}-?\d{1,3}(?:-\d+)?|[A-Z]{3,}[A-Z0-9]*(?:/[A-Z0-9]+)?)(?=\s)")
# Sets que el PDF lista sin fila propia en el JSON (o con código distinto) — nombre y sistema en español
OVERRIDES = {
    "INTERTAN": {"code": "INTERTAN", "nameEs": "Juego de instrumental INTERTAN (clavo cefalomedular)",
                 "system": "Instrumental Clavo Intramedular INTERTAN"},
    "RQRG01": {"code": "RQRG01", "nameEs": "Juego de instrumental para radio distal (2025)",
               "system": "Instrumental para radio distal"},
}
# Piezas sueltas listadas junto a los sets (no son sets): recambios de escariador a $35
LOOSE_PRICES = {35.0}
CJK_RE = re.compile(r"[\u4e00-\u9fff]+")
# layout por nº de columnas de la fila: (idx, código, nombre, qty)
LAYOUTS = {7: (3, 4, 5, 6), 8: (3, 4, 6, 7), 6: (3, None, 4, 5), 5: (2, None, 3, 4)}


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("\n", " ")).strip()


def norm_code(c):
    return re.sub(r"[\s/\-\.]", "", (c or "").upper())


def year(s):
    m = re.search(r"(20\d\d)", s)
    return int(m.group(1)) if m else 0


SCRAMBLED = re.compile(r"[a-z]\.[a-z0-9]|[a-z]\d[a-z]|[A-Z]\.[a-z]{2}")


def letters(x):
    return re.sub(r"[^a-z]", "", x.lower())


def fix_name(name, lines):
    """El PDF a veces fusiona dos líneas de texto en una celda ('2C.a5n/φnu0l.9ated ...').
    Si el nombre parece entrelazado, se recupera el renglón limpio del texto de la página."""
    if not SCRAMBLED.search(name):
        return name
    key = letters(name)[1:]  # sin el número de orden pegado al inicio
    best, score = name, 0
    for l in lines:
        cand = re.sub(r"^\d+\s+", "", clean(l))
        cl = letters(cand)
        sc = difflib.SequenceMatcher(None, key, cl).ratio()
        if sc > score:
            best, score = cand, sc
    return best if score >= 0.75 else name


def page_groups(pg, groups):
    """Agrega a groups (lista global) los sets de la página, continuando el último si hace falta."""
    txt = pg.extract_text() or ""
    lines = txt.splitlines()
    pm = PRICE_RE.search(txt)
    page_price = float(pm.group(1).replace(",", "")) if pm else None
    for t in pg.extract_tables():
        spinal = any("set price" in " ".join(clean(c).lower() for c in (r or []) if c) for r in t[:3])
        for r in t:
            rr = [clean(c) for c in r]
            if not any(rr):
                continue
            if "price" in rr[2].lower() or "price" in " ".join(rr[:3]).lower():
                continue  # encabezado
            m = PRICE_RE.search(rr[2]) if len(rr) > 2 else None
            if rr[0] and len(rr) in LAYOUTS and (m or spinal or (page_price and "set" in rr[0].lower())):
                price = float(m.group(1).replace(",", "")) if m else (None if spinal else page_price)
                groups.append({"raw": rr[0], "price": price, "components": []})
                continue
            if not rr[0] and not groups:
                continue
            lay = LAYOUTS.get(len(rr))
            if not lay or not groups:
                continue
            ci, cc, cn, cq = lay
            if len(rr) == 8 and rr[5]:  # IM-2026: nombre en col 5 (Instrumentos vacío)
                cn = 5
            name = rr[cn]
            if not name or "$" in name:
                continue
            qn = re.sub(r"\D", "", rr[cq]) or "1"
            code_ = rr[cc] if cc is not None else ""
            nm = fix_name(name, lines)
            nm = re.sub(r"^\d+\s+(?=[A-Za-z])", "", nm)  # índice pegado al nombre
            if code_ and nm.upper().startswith(code_.upper() + " "):
                nm = nm[len(code_):].strip()
            groups[-1]["components"].append({"code": code_, "name": nm, "qty": int(qn)})
    return groups


CODEISH = re.compile(r"^(?:PN\s*[：:]?\s*)?([A-Z0-9][A-Z0-9/\-]{1,30})$")
SIZEISH = re.compile(r"^\d+(\.\d+)?(/\d+(\.\d+)?)*(\s?mm)?$")


def page_code(raw):
    """Código del set: último paréntesis que parezca código, si no, el prefijo alfanumérico."""
    for m in reversed(PAREN_RE.findall(raw)):
        c = clean(m)
        if c and not SIZEISH.match(c) and re.search(r"[A-Z]", c) and re.search(r"\d", c) and " " not in c.lower().replace(" ", "") or (c.isupper() and not c.isalpha()):
            return c
    m = LEAD_RE.match(raw)
    if m:
        return m.group(1)
    return ""


def pdf_name(raw):
    s = PAREN_RE.sub("", raw)
    s = LEAD_RE.sub("", s, count=1) if not CJK_RE.search(s) else CJK_RE.sub("", s)
    return clean(s)


def match_sets(groups, sets):
    """Asigna sets JSON en dos pasadas: 1) por código (seguro); 2) sin código, sólo con precio igual y nombre >=0.85."""
    used, out = set(), []
    for g in groups:
        code = page_code(g["raw"])
        if not code:
            continue
        for i, s in enumerate(sets):
            if i not in used and s.get("code") and (norm_code(s["code"]) == norm_code(code) or norm_code(code) in norm_code(s["code"])):
                used.add(i)
                out.append((g, s, 1.0))
                break
    for g in groups:
        if any(o[0] is g for o in out):
            continue
        nm = pdf_name(g["raw"]).lower()
        best, score = None, 0
        for i, s in enumerate(sets):
            if i in used:
                continue
            sim = max(difflib.SequenceMatcher(None, nm, (s.get("nameEn") or "").lower()).ratio(),
                      difflib.SequenceMatcher(None, nm, (s.get("nameEs") or "").lower()).ratio())
            same_price = s.get("price") and g["price"] and abs(float(s["price"]) - g["price"]) < 1
            if sim >= 0.85 and same_price and sim > score:
                best, score = i, sim
        if best is not None:
            used.add(best)
            out.append((g, sets[best], score))
        elif g["price"] in LOOSE_PRICES:
            print("  descartado (recambio suelto):", pdf_name(g["raw"])[:50], "|", g["price"])
        elif len(g["components"]) >= 2:
            print("  set sin fila en JSON:", g["raw"][:60], "|", g["price"], "|", len(g["components"]))
            out.append((g, None, 0))
        else:
            print("  descartado:", pdf_name(g["raw"])[:50], "|", g["price"])
    return out


def main():
    found = {}
    for f in FILES:
        meta = json.load(open(os.path.join(JSON_DIR, f + ".json")))
        sets = [x for x in meta if x.get("category") == "instrument" and x.get("unit") == "set" and x.get("price")]
        groups = []
        with pdfplumber.open(os.path.join(PDF_DIR, f + ".pdf")) as pdf:
            for pi, pg in enumerate(pdf.pages):
                before = len(groups)
                page_groups(pg, groups)
                if len(groups) > before:
                    for g in groups[before:]:
                        g["page"] = pi + 1
        for g, s, sc in match_sets(groups, sets):
            code = (s or {}).get("code") or page_code(g["raw"])
            ov = OVERRIDES.get(code) or (OVERRIDES.get("INTERTAN") if "INTERTAN" in g["raw"] else None)
            if ov:
                code = ov["code"]
            rec = {"code": code, "nameEn": (s or {}).get("nameEn") or pdf_name(g["raw"]), "nameEs": (s or {}).get("nameEs") or (ov or {}).get("nameEs", ""),
                   "system": (s or {}).get("system") or (ov or {}).get("system", ""), "price": float(s["price"]) if s else g["price"],
                   "source": f, "page": g.get("page", 0), "components": g["components"], "match": round(sc, 2)}
            key = norm_code(code) + "|" + str(int(rec["price"] or 0)) if code else norm_code(rec["nameEn"]) + "|" + str(int(rec["price"] or 0))
            old = found.get(key)
            if (not old or year(f) > year(old["source"])
                    or (year(f) == year(old["source"]) and len(rec["components"]) > len(old["components"]))):
                found[key] = rec
            else:
                print("  dedup", f[:24], "|", code, "| reemplaza", old["source"][:24])
    out = sorted(found.values(), key=lambda s: (FILES.index(s["source"]), s["page"]))
    json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
    print("sets:", len(out), "| sin código:", sum(1 for s in out if not s["code"]),
          "| sin precio:", sum(1 for s in out if not s["price"]), "| sin sistema:", sum(1 for s in out if not s["system"]))
    for s in out:
        print(s["source"][:18], "|", s["code"], "|", (s["nameEs"] or s["nameEn"])[:40], "|", s["price"], "|", len(s["components"]), "|", s["match"])


if __name__ == "__main__":
    main()
