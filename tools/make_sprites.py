"""Recorta los tres infectados del panel de personajes de la lámina de concepto.
Requiere rembg (MIT) con el modelo isnet-general-use (Apache-2.0). Uso:
  python tools/make_sprites.py
Los originales en Imagenes/ no se modifican."""
from PIL import Image, ImageFilter, ImageChops
import numpy as np
from rembg import remove, new_session

SRC = 'Imagenes/Supervivencia en la carretera neblinosa.png'
OUT = 'public/assets/comun'
NAMES = ['walker', 'runner', 'brute']   # de izquierda a derecha en la lámina
TARGET_H = 520

sheet = Image.open(SRC).convert('RGB')
panel = sheet.crop((3, 546, 720, 1083))
up = panel.resize((panel.width * 2, panel.height * 2), Image.LANCZOS)   # más detalle para el recorte
cut = remove(up, session=new_session('isnet-general-use'), post_process_mask=True)
alpha = np.asarray(cut.split()[-1])
cols = (alpha > 40).sum(axis=0)

# Separa las figuras por columnas vacías.
spans, inside, start = [], False, 0
for x, c in enumerate(cols):
    if c > 3 and not inside: inside, start = True, x
    elif c <= 3 and inside:
        inside = False
        if x - start > 60: spans.append((start, x))
if inside: spans.append((start, len(cols)))
print('figuras', spans)
assert len(spans) == 3, spans

for name, (x0, x1) in zip(NAMES, spans):
    fig = cut.crop((max(0, x0 - 6), 0, min(cut.width, x1 + 6), cut.height))
    bbox = fig.split()[-1].point(lambda v: 255 if v > 40 else 0).getbbox()
    fig = fig.crop(bbox)
    # Limpieza del borde: se recorta el halo gris del fondo de estudio.
    r, g, b, a = fig.split()
    a = a.point(lambda v: 0 if v < 70 else min(255, int((v - 70) * 255 / 150)))
    a = a.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    rgb = Image.merge('RGB', (r, g, b))
    # Contraste y una luz de recorte fría para separar la silueta del fondo oscuro.
    arr = np.asarray(rgb).astype(np.float32)
    arr = np.clip((arr - 110) * 1.12 + 112, 0, 255)
    rim_src = a.filter(ImageFilter.GaussianBlur(3))
    edge = ImageChops.subtract(a, a.filter(ImageFilter.MinFilter(7)))
    edge = np.asarray(edge.filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32) / 255
    arr = arr + edge[..., None] * np.array([70, 82, 96]) * 0.55
    out = Image.merge('RGBA', (*Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).split(), a))
    s = TARGET_H / out.height
    out = out.resize((round(out.width * s), TARGET_H), Image.LANCZOS)
    out.save(f'{OUT}/infected-{name}.png', optimize=True)
    print(name, out.size)
