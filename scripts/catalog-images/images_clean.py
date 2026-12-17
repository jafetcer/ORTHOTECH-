#!/usr/bin/env python3
"""Limpia los recortes de images_map.py: quita líneas de tabla, recorta al contenido,
reduce a tamaño web y exporta PNG (con transparencia) + JPEG (para el PDF).

Salida: /home/ubuntu/catalog/images_final/<hash>.png y .jpg
        /home/ubuntu/catalog/images_final_map.json  {code: {"key": hash, "w":.., "h":..}}
"""
import json, os, hashlib
from PIL import Image, ImageFilter
import numpy as np

SRC_MAP = "/home/ubuntu/catalog/images_map.json"
OUT = "/home/ubuntu/catalog/images_final"
os.makedirs(OUT, exist_ok=True)
MAX_W, MAX_H = 420, 260
PAD = 6


def alpha_from_bg(im: Image.Image) -> Image.Image:
    """Pasa a RGBA usando transparencia existente o blanco como fondo."""
    im = im.convert("RGBA")
    a = np.asarray(im)
    if a[:, :, 3].min() < 250:
        return im
    rgb = a[:, :, :3].astype(int)
    # fondo: color blanco; convierte a alfa suave (conserva antialias)
    mn = rgb.min(axis=2)
    alpha = np.clip((255 - mn) * 255 / 60, 0, 255).astype(np.uint8)  # <195 gris = opaco
    # píxeles casi blancos -> transparentes
    alpha = np.where(mn > 235, 0, alpha)
    out = np.dstack([a[:, :, :3], alpha]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def strip_lines(im: Image.Image) -> Image.Image:
    """Borra filas/columnas que sean líneas oscuras largas (bordes de tabla)."""
    a = np.array(im)
    rgb = a[:, :, :3].astype(int)
    dark = (rgb.max(axis=2) < 110) & (a[:, :, 3] > 40)
    h, w = dark.shape
    if h < 4 or w < 4:
        return im
    rows = dark.mean(axis=1) > 0.85
    cols = dark.mean(axis=0) > 0.85
    # sólo líneas con espesor pequeño (<=4 px) para no borrar piezas gruesas
    def thin(mask):
        idx = np.where(mask)[0]
        kill = np.zeros_like(mask)
        if len(idx) == 0:
            return kill
        runs = []
        s = idx[0]; p = idx[0]
        for i in idx[1:]:
            if i == p + 1:
                p = i
            else:
                runs.append((s, p)); s = p = i
        runs.append((s, p))
        for s0, e0 in runs:
            if e0 - s0 < 4:
                kill[s0:e0 + 1] = True
        return kill
    kr, kc = thin(rows), thin(cols)
    a[kr, :, 3] = 0
    a[:, kc, 3] = 0
    # también borra líneas de 1-2 px que estén en el borde (desplazamiento del recorte)
    for edge in (0, 1, h - 2, h - 1):
        if edge >= 0 and dark[edge].mean() > 0.5:
            a[edge, :, 3] = 0
    for edge in (0, 1, w - 2, w - 1):
        if edge >= 0 and dark[:, edge].mean() > 0.5:
            a[:, edge, 3] = 0
    return Image.fromarray(a, "RGBA")


def process(path: str):
    im = Image.open(path)
    im = alpha_from_bg(im)
    im = strip_lines(im)
    bbox = im.getchannel("A").point(lambda v: 255 if v > 25 else 0).getbbox()
    if not bbox:
        return None
    im = im.crop(bbox)
    w, h = im.size
    if w < 24 or h < 10:
        return None
    s = min(MAX_W / w, MAX_H / h, 1.0)
    im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    pad = Image.new("RGBA", (im.width + 2 * PAD, im.height + 2 * PAD), (0, 0, 0, 0))
    pad.paste(im, (PAD, PAD), im)
    return pad


if __name__ == "__main__":
    src = json.load(open(SRC_MAP))
    out, cache = {}, {}
    for code, v in src.items():
        fn = v["file"]
        if fn not in cache:
            try:
                cache[fn] = process(fn)
            except Exception as e:  # noqa
                print("ERR", fn, e); cache[fn] = None
        im = cache[fn]
        if im is None:
            continue
        png = im.tobytes()
        key = hashlib.sha1(f"{im.width}x{im.height}".encode() + png).hexdigest()[:14]
        p1, p2 = f"{OUT}/{key}.png", f"{OUT}/{key}.jpg"
        if not os.path.exists(p1):
            im.save(p1, optimize=True)
            bg = Image.new("RGB", im.size, (255, 255, 255)); bg.paste(im, (0, 0), im)
            bg.save(p2, quality=84, optimize=True, progressive=True)
        out[code] = {"key": key, "w": im.width, "h": im.height, "src": v["src"], "page": v["page"]}
    json.dump(out, open("/home/ubuntu/catalog/images_final_map.json", "w"))
    tot = sum(os.path.getsize(f"{OUT}/{f}") for f in os.listdir(OUT))
    print(len(out), "códigos;", len(os.listdir(OUT)), "archivos;", round(tot / 1e6, 1), "MB")
