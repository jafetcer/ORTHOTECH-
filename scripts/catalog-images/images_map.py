#!/usr/bin/env python3
"""Mapea cada código de producto a la imagen de SU CELDA en la tabla del PDF (v4).

Para cada imagen se calcula la celda que ocupa (líneas horizontales y verticales de la tabla) y se asignan
los códigos cuyo centro cae en la misma franja vertical y en la columna inmediata a la derecha (código/ref).
Si no hay líneas de tabla en la página, se usa la cercanía (respaldo v2). Si un código no tiene imagen en su
celda, se queda sin foto (salvo herencia exacta por nombre+sistema en otra lista, que resuelve el seed).

Salida: /home/ubuntu/catalog/images_map.json y recortes en images_raw/.
"""
import json, os, re, subprocess, sys
import pdfplumber

SRC = "/home/ubuntu/projects/ortopedia-orthotech-8c848f41"
JSOND = "/home/ubuntu/catalog/json"
OUT = "/home/ubuntu/catalog/images_raw"
os.makedirs(OUT, exist_ok=True)


def slug(s):
    return re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_")[:60]


def norm_code(s):
    return re.sub(r"\s+", "", s.upper())


only = sys.argv[1:] or None
files = sorted(f[:-5] for f in os.listdir(JSOND) if f.endswith(".json"))
if only:
    files = [f for f in files if any(o == f or o in f for o in only)]

MERGE = os.environ.get("IMG_MAP_MERGE") == "1"
result = json.load(open("/home/ubuntu/catalog/images_map.json")) if MERGE and os.path.exists("/home/ubuntu/catalog/images_map.json") else {}
stats = {}
for name in files:
    pdf_path = f"{SRC}/{name}.pdf"
    if not os.path.exists(pdf_path):
        print("SIN PDF", name); continue
    items = json.load(open(f"{JSOND}/{name}.json"))
    # códigos de los instrumentales consolidados (instrument_sets.json): los renglones de producto de
    # esas listas tienen el código en otro formato (paréntesis, sin código) y no coinciden con el JSON
    SETS = "/home/ubuntu/catalog/instrument_sets.json"
    if os.path.exists(SETS):
        for st in json.load(open(SETS)):
            if st.get("source") == name and st.get("code"):
                items.append({"code": st["code"], "nameEn": st.get("nameEn", "")})
    EXT_KITS = "/home/ubuntu/catalog/external_kits.json"
    if os.path.exists(EXT_KITS):
        for st in json.load(open(EXT_KITS)).get("kits", []):
            if st.get("code"):
                items.append({"code": st["code"], "nameEn": st.get("nameEn", "")})
    info = {norm_code(it["code"]): it for it in items if it.get("code")}
    sl = slug(name)
    odir = f"{OUT}/{sl}"; os.makedirs(odir, exist_ok=True)
    own, total = 0, 0
    scale = 200 / 72
    with pdfplumber.open(pdf_path) as pdf:
        for pi, page in enumerate(pdf.pages, start=1):
            words = page.extract_words()
            wmap = {}
            # se indexan también los tokens dentro de la palabra ("（PN：RQDG101）" -> RQDG101)
            for w in words:
                for tok in re.findall(r"[A-Za-z0-9][A-Za-z0-9/\-]*[A-Za-z0-9]", w["text"]):
                    wmap.setdefault(norm_code(tok), []).append(w)
            codes = {}
            for c in info:
                for k in (c, c.split("/")[0]):
                    if k in wmap:
                        codes[c] = wmap[k][0]
                        break
            if not codes:
                continue
            total += len(codes)
            E = page.edges
            # líneas horizontales dobles (doble borde de celda ~0.5 pt): se colapsan en una sola
            H = []; _yt = sorted(e["top"] for e in E if e["orientation"] == "h")
            for y in _yt:
                if not H or y - H[-1] > 1.5:
                    H.append(y)
                else:
                    H[-1] = max(H[-1], y)
            V = [e for e in E if e["orientation"] == "v"]
            imgs = []
            for k, im in enumerate(page.images):
                x0, t, x1, b = im["x0"], im["top"], im["x1"], im["bottom"]
                if x1 - x0 < 12 or b - t < 6:
                    continue
                if t < 100 and x1 - x0 < 120:  # logotipos / encabezado
                    continue
                imgs.append((k, x0, t, x1, b))
            if not imgs:
                continue

            def cell_of(x0, t, x1, b):
                """Celda de tabla de la imagen: (y0,y1,xl,xr,x_left_col,x_right_col)."""
                cx, cy = (x0 + x1) / 2, (t + b) / 2
                # la imagen suele empezar/terminar justo en la línea de la celda (tolerancia 1 pt)
                above = [y for y in H if y <= t + 1.0]
                below = [y for y in H if y >= b - 1.0]
                if not above or not below:
                    return None
                y0, y1 = max(above), min(below)
                if y1 <= y0:
                    return None
                raw = sorted(e["x0"] for e in V if e["top"] - 1 <= cy <= e["bottom"] + 1)
                vv = []
                for x in raw:
                    if not vv or x - vv[-1] > 1.5:
                        vv.append(x)
                lefts = [x for x in vv if x < x0 + 1]
                rights = [x for x in vv if x > x1 - 1]
                if not lefts or not rights:
                    return None
                xl, xr = max(lefts), min(rights)
                prev = [x for x in vv if x < xl - 2]
                nxt = [x for x in vv if x > xr + 2]
                nxt.sort()
                prev.sort()
                xr2 = nxt[1] if len(nxt) > 1 else (nxt[0] + 150 if nxt else xr + 300)
                xl2 = prev[-2] if len(prev) > 1 else (prev[0] - 150 if prev else xl - 200)
                return y0, y1, xl2, xr2

            chosen = {}
            for im in imgs:
                k, x0, t, x1, b = im
                cell = cell_of(x0, t, x1, b)
                used_by = set()
                for c, w in codes.items():
                    ccy = (w["top"] + w["bottom"]) / 2
                    if cell is None:
                        # respaldo: cercanía estricta
                        dx = max(0, x0 - w["x1"]) if x0 >= w["x1"] else (max(0, w["x0"] - x1) if x1 <= w["x0"] else 0)
                        dy = max(0, t - w["bottom"]) if t >= w["bottom"] else (max(0, w["top"] - b) if b <= w["top"] else 0)
                        if dx <= 70 and dy <= 25:
                            sc = dx * 2 + dy
                            if c not in chosen or sc < chosen[c][0]:
                                chosen[c] = (sc, im)
                                used_by.add(c)
                        continue
                    y0, y1, xl_prev, xr_next = cell
                    if not (y0 - 1 <= ccy <= y1 + 1):
                        continue
                    wx0, wx1 = w["x0"], w["x1"]
                    # columna de códigos a la izquierda o a la derecha de la celda de la imagen
                    if xl_prev - 4 <= wx0 <= x0 + 2:
                        sc = abs(x0 - wx1)
                    elif x1 - 2 <= wx0 <= xr_next + 6:
                        sc = abs(wx0 - x1)
                    else:
                        continue
                    if c not in chosen or sc < chosen[c][0]:
                        chosen[c] = (sc, im)
                        used_by.add(c)
                # Listas con instrumentos sueltos (p. ej. fijación externa, "Synthes External Fixators Individual
                # Instrument Set"): la foto está en la columna "Pictures" y el código 2–3 columnas a la derecha
                # (No. | REF | ...). Una misma foto de referencia puede abarcar 2–3 renglones (grupo del mismo tipo),
                # por eso se asigna a TODOS los códigos cuyo centro cae dentro del alto de la foto (y de su celda) y
                # están a la derecha (<= 420 pt). Score +20: nunca reemplaza una asignación por adyacencia real.
                if cell is not None and (b - t) <= 60:
                    y0, y1 = cell[0], cell[1]
                    ta, tb = max(t, y0) - 1, min(b, y1) + 1
                    for c, w in codes.items():
                        ccy = (w["top"] + w["bottom"]) / 2
                        if not (ta <= ccy <= tb) or not (x1 - 2 <= w["x0"] <= x1 + 420):
                            continue
                        sc = abs(w["x0"] - x1) + abs(ccy - (ta + tb) / 2) * 0.5 + 20
                        if c not in chosen or sc < chosen[c][0]:
                            chosen[c] = (sc, im)
            for c, (sc, im) in chosen.items():
                k, x0, t, x1, b = im
                X, Y, W, Hh = [int(round(v * scale)) for v in (x0, t, x1 - x0, b - t)]
                fn = f"{odir}/p{pi}_{k}.png"
                if not os.path.exists(fn):
                    subprocess.run(["pdftoppm", "-png", "-singlefile", "-r", "200", "-f", str(pi), "-l", str(pi),
                                    "-x", str(X), "-y", str(Y), "-W", str(W), "-H", str(Hh), pdf_path, fn[:-4]],
                                   check=False)
                if os.path.exists(fn):
                    own += 1
                    result.setdefault(c, {"src": name, "page": pi, "img": k, "file": fn,
                                          "bbox": [round(x0, 1), round(t, 1), round(x1, 1), round(b, 1)], "score": round(sc, 1)})
    # fotos curadas (image_overrides.json): pisan el resultado automático para códigos imposibles de resolver
    # por regla (una sola foto para un grupo de renglones, código del kit sin foto propia, etc.)
    OV = "/home/ubuntu/ortholist/scripts/catalog-images/image_overrides.json"
    if os.path.exists(OV):
        for c, ov in json.load(open(OV)).get("lists", {}).get(name, {}).items():
            c = norm_code(c)
            if c not in info:
                print("OVERRIDE desconocido (código no está en el JSON):", c, name); continue
            if c in result and result[c].get("score", 1) < 0:
                continue
            pi = ov["page"]; x0, t, x1, b = ov["bbox"]
            X, Y, W, Hh = [int(round(v * scale)) for v in (x0, t, x1 - x0, b - t)]
            fn = f"{odir}/p{pi}_ov_{c}.png"
            if not os.path.exists(fn):
                subprocess.run(["pdftoppm", "-png", "-singlefile", "-r", "200", "-f", str(pi), "-l", str(pi),
                                "-x", str(X), "-y", str(Y), "-W", str(W), "-H", str(Hh), pdf_path, fn[:-4]],
                               check=False)
            if os.path.exists(fn):
                result[c] = {"src": name, "page": pi, "img": f"ov_{c}", "file": fn,
                             "bbox": [round(v, 1) for v in ov["bbox"]], "score": -1}
                own += 1
    stats[name] = (own, total)
    print(f"{name}: {own}/{total}", flush=True)

json.dump(result, open("/home/ubuntu/catalog/images_map.json", "w"))
tot = sum(v[1] for v in stats.values()); got = sum(v[0] for v in stats.values())
print("TOTAL", got, "/", tot, "códigos con imagen;", len({v['file'] for v in result.values()}), "recortes únicos")
