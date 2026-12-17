"""Fotos de los instrumentales (sets) sin imagen propia.

Los sets salen de sets_extract.py con su página del PDF; el proveedor pone UNA foto por set en la columna
"Pictures". Si images_map.py no pudo asociar la foto (código vacío en la lista, código repetido o título en chino),
se toma la i-ésima foto de la página (los sets aparecen en el mismo orden que sus fotos).
Agrega las entradas a images_map.json (no sobrescribe las existentes); después correr images_clean.py,
images_export.py, copiar a client/public/img y volver a correr el seed.
"""
import json, os, re, subprocess
from collections import defaultdict
import pdfplumber

PDF_DIR = "/home/ubuntu/projects/ortopedia-orthotech-8c848f41"
SETS = "/home/ubuntu/catalog/instrument_sets.json"
MAP = "/home/ubuntu/catalog/images_map.json"
KEYS = "/home/ubuntu/catalog/images_key.json"
OUT = "/home/ubuntu/catalog/images_raw/sets"
os.makedirs(OUT, exist_ok=True)
SCALE = 200 / 72


def slug(s):
    return re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_")[:60]


def main():
    sets = json.load(open(SETS))
    keys = json.load(open(KEYS))
    mp = json.load(open(MAP))
    by_page = defaultdict(list)
    for s in sets:
        by_page[(s["source"], s["page"])].append(s)
    added = []
    cache = {}
    for (src, page), group in sorted(by_page.items()):
        if src not in cache:
            cache[src] = pdfplumber.open(os.path.join(PDF_DIR, src + ".pdf"))
        pdf = cache[src]
        pg = pdf.pages[page - 1]
        imgs = [im for im in pg.images if im["x1"] - im["x0"] >= 30 and im["bottom"] - im["top"] >= 20 and not (im["top"] < 100 and im["x1"] - im["x0"] < 120)]
        imgs.sort(key=lambda im: im["top"])
        for i, s in enumerate(group):
            code = s["code"] or ""
            # el seed desambigua códigos repetidos con sufijo -2, -3; se prueban también
            cands = [code] + [f"{code}-{n}" for n in (2, 3)]
            if any(keys.get(c) for c in cands):
                continue
            if not imgs:
                print("  sin figura en página:", src[:24], page, code)
                continue
            im = imgs[i] if i < len(imgs) else None
            if im is None:
                print("  sin figura i-ésima:", src[:24], page, code)
                continue
            X, Y, W, H = [int(round(v * SCALE)) for v in (im["x0"], im["top"], im["x1"] - im["x0"], im["bottom"] - im["top"])]
            fn = f"{OUT}/{slug(src)}_{page}_{i}.png"
            if not os.path.exists(fn):
                subprocess.run(["pdftoppm", "-png", "-singlefile", "-r", "200", "-f", str(page), "-l", str(page),
                                "-x", str(X), "-y", str(Y), "-W", str(W), "-H", str(H), os.path.join(PDF_DIR, src + ".pdf"), fn[:-4]], check=False)
            if os.path.exists(fn):
                mp[code] = {"src": src, "page": page, "img": i, "file": fn,
                            "bbox": [round(im["x0"], 1), round(im["top"], 1), round(im["x1"], 1), round(im["bottom"], 1)], "score": 0}
                added.append((code, fn))
    json.dump(mp, open(MAP, "w"))
    print("imágenes agregadas:", len(added))
    for c, f in added:
        print("  ", c, f)


if __name__ == "__main__":
    main()
