"""Fotogramas de la introducción (lámina «Aterrizaje en la carretera de niebla»).
Recorta los 4 paneles a 9:16 (720x1280) y genera el fondo jugable limpio a partir
del panel 4 (se borra la silueta pintada para que solo exista el infectado de Phaser).
Los originales no se modifican."""
from PIL import Image, ImageFilter, ImageEnhance
import numpy as np, json, sys

SRC = 'Imagenes/Aterrizaje en la carretera de niebla.png'
OUT = 'public/assets/comun'
sheet = Image.open(SRC).convert('RGB')
PANELS = {                         # caja del panel y centro horizontal del encuadre 9:16
    'approach': ((2, 1, 541, 721), 300),
    'descent':  ((546, 1, 1084, 721), 290),
    'radio':    ((2, 726, 541, 1446), 300),
    'first':    ((546, 726, 1084, 1446), 285),
}
W, H = 720, 1280

def frame(box, cx):
    p = sheet.crop(box)
    cw = round(p.height * 9 / 16)
    x0 = max(0, min(p.width - cw, round(cx - cw / 2)))
    c = p.crop((x0, 0, x0 + cw, p.height)).resize((W, H), Image.LANCZOS)
    return c.filter(ImageFilter.UnsharpMask(radius=2, percent=55, threshold=2)), x0, cw / W

meta = {}
for name, (box, cx) in PANELS.items():
    img, x0, k = frame(box, cx)
    img.save(f'{OUT}/intro/{name}.jpg', quality=80, optimize=True, progressive=True)
    meta[name] = {'x0': x0, 'scale': k}
json.dump(meta, open('tools/intro_meta.json', 'w'), indent=1)
print(meta)
