"""Extrae los KITS de fijación externa (Synthes / AO) de la lista "External System-2026".

En esa lista conviven dos tipos de tabla (el usuario lo confirmó con capturas):
  1) KITS ("Synthes External Fixator Instrument Set I/II/III", marcos ZKK001…, ZJY003, ZWX001, ZHH001…):
     una sola fila con el código del kit y el precio del SET, y debajo las piezas con su cantidad y su
     precio unitario (informativo). El producto que se vende es el kit: UN renglón con UN precio.
  2) "Synthes External Fixator Individual Instrument" (pág. 20-21) y accesorios sueltos de la pág. 23
     (ZWXR0101/02, ZHHL01L/M/S, ZHHR01, ZHHP01): precio por PIEZA, se venden por separado.

Salida: /home/ubuntu/catalog/external_kits.json
  kits:          [{code, nameEn, nameEs, price, page, pieces:[{code, nameEn, nameEs, qty}]}]
  kitOnlyPieces: {código: {nameEn, nameEs, price, kits:[...]}}  → piezas que SÓLO existen dentro de kits
                 (no se cargan como producto suelto).
"""
import json, os, re
import pdfplumber

PDF = "/home/ubuntu/projects/ortopedia-orthotech-8c848f41/External System-2026.pdf"
LIST = "External System-2026"
JSONF = f"/home/ubuntu/catalog/json/{LIST}.json"
OUT = "/home/ubuntu/catalog/external_kits.json"
PAGES = range(19, 24)  # 1-index
PRICE = re.compile(r"\$\s*([\d,]+(?:\.\d+)?)")
CODE = re.compile(r"^([A-Z]{2,5}[0-9][A-Z0-9\-]{2,10})(?=\s|$)")


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("\n", " ")).strip()


def ncode(c):
    return re.sub(r"[\s/\-\.]", "", (c or "").upper())


def money(s):
    m = PRICE.search(s or "")
    return float(m.group(1).replace(",", "")) if m else None


def qty_of(s):
    m = re.search(r"(\d+)", s or "")
    return int(m.group(1)) if m else None


meta = json.load(open(JSONF))
by_code = {}
for r in meta:
    by_code.setdefault(ncode(r.get("code")), r)
es_by_en = {}
for r in meta:
    if r.get("nameEn") and r.get("nameEs"):
        es_by_en.setdefault(clean(r["nameEn"]).lower(), r["nameEs"])

KIT_ES = {  # kits que el JSON del proveedor no trae con su propio renglón
    "ZKK001": "Fijador externo tipo semianillo (AO)",
    "ZKK002": "Fijador externo condilar (AO)",
}
kits, piece_rows, indiv_codes = [], [], set()
with pdfplumber.open(PDF) as pdf:
    for pn in PAGES:
        t = pdf.pages[pn - 1].extract_tables()
        if not t:
            print("sin tabla", pn); continue
        rows = t[0]
        cur = None
        for r in rows:
            rr = [clean(c) for c in (list(r) + [""] * 10)[:10]]
            prod, cn, pic, sp, no, ref, spec, cspec, q, up = rr
            m = CODE.match(prod)
            if m and money(sp) is not None:
                # fila del KIT (código + precio del set). La primera pieza viene en la misma fila.
                cur = {"code": m.group(1), "raw": prod, "namePdf": clean(prod[len(m.group(1)):]), "price": money(sp),
                       "page": pn, "pieces": []}
                kits.append(cur)
                if ref and spec:
                    cur["pieces"].append({"code": ref, "nameEn": spec, "qty": qty_of(q) or 1, "unitPrice": money(up)})
                    piece_rows.append((ref, spec, money(up)))
                continue
            if money(sp) is not None and not m:
                # renglón INDIVIDUAL (precio por pieza en la columna del precio)
                if ref:
                    indiv_codes.add(ncode(ref))
                cur = None
                continue
            if cur is None or not ref or not spec:
                if not ref and not spec:
                    continue
                if not spec and ref:
                    continue
                continue
            if sp and money(sp) is not None and not m:
                cur = None
                indiv_codes.add(ncode(ref))
                continue
            if money(sp) is not None:
                # fila de pieza con precio de set (no ocurre), ignorar
                continue
            if m and not money(sp):
                continue
            qq = qty_of(q) or 1
            cur["pieces"].append({"code": ref, "nameEn": spec, "qty": qq, "unitPrice": money(up)})
            piece_rows.append((ref, spec, money(up)))

print("kits:", len(kits))
for k in kits:
    j = by_code.get(ncode(k["code"]))
    k["nameEn"] = (j or {}).get("nameEn") or k["namePdf"]
    k["nameEs"] = (j or {}).get("nameEs") or KIT_ES.get(k["code"], "")
    if j and j.get("price") and abs(float(j["price"]) - k["price"]) > 0.5:
        print("  precio JSON != PDF:", k["code"], j["price"], k["price"])
    print(k["page"], k["code"], "|", k["nameEn"][:50], "|", k["price"], "|", len(k["pieces"]), "| piezas")

# piezas sólo de kit: código que NO aparece en las tablas individuales
kit_only = {}
for code, name, up in piece_rows:
    nc = ncode(code)
    if nc in indiv_codes:
        continue
    j = by_code.get(nc)
    rec = kit_only.setdefault(nc, {"code": code, "nameEn": name, "nameEs": (j or {}).get("nameEs") or "",
                                   "price": (j or {}).get("price") or up, "kits": []})
    if rec["nameEs"] == "" and (j or {}).get("nameEs"):
        rec["nameEs"] = j["nameEs"]
    if code not in rec["kits"]:
        rec["kits"].append(code)

# nombre ES de piezas: JSON por código → JSON por nombre EN → vacío
for k in kits:
    for p in k["pieces"]:
        j = by_code.get(ncode(p["code"]))
        p["nameEs"] = (j or {}).get("nameEs") or es_by_en.get(p["nameEn"].lower(), "")

missing = sorted({p["code"] for k in kits for p in k["pieces"] if not p["nameEs"]})
print("piezas sin nombre ES:", missing)
missing_kit = [k["code"] for k in kits if not k["nameEs"]]
print("kits sin nombre ES:", missing_kit)
print("piezas sólo de kit:", len(kit_only))
for c, v in sorted(kit_only.items()):
    print("   ", c, "|", v["nameEn"][:45], "|", v["price"], "|", v["nameEs"][:40])
json.dump({"kits": kits, "kitOnlyPieces": kit_only}, open(OUT, "w"), ensure_ascii=False, indent=1)
print("->", OUT)
