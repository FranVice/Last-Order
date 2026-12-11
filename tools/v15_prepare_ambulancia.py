"""0.15 · Misión «Señal de emergencia»: prepara el arte generado con Figma (design/v0.15/ambulancia/gen).

- Fondos 864×1536 → 720×1280 JPG (public/assets/misiones/ambulancia/bg-*.jpg).
- Lámina de sanitarios (4 figuras sobre gris claro) → recortes PNG transparentes con rembg
  (isnet-general-use), cada figura recortada a su caja y con pies abajo.
- Miniatura de la oferta: centro del interior.

Uso: python tools/v15_prepare_ambulancia.py  (venv con pillow, numpy, rembg)
"""
import os
import sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'v0.15', 'ambulancia', 'gen')
OUT = os.path.join(ROOT, 'public', 'assets', 'misiones', 'ambulancia')
os.makedirs(OUT, exist_ok=True)

for src, dst in (('01_llegada.png', 'bg-llegada.jpg'), ('02_puertas.png', 'bg-puertas.jpg'), ('03_interior.png', 'bg-interior.jpg')):
    im = Image.open(os.path.join(SRC, src)).convert('RGB').resize((720, 1280), Image.LANCZOS)
    im.save(os.path.join(OUT, dst), quality=86, optimize=True, progressive=True)

thumb = Image.open(os.path.join(SRC, '02_puertas.png')).convert('RGB')
w, h = thumb.size
box_h = int(w * 188 / 400)
top = int(h * 0.36) - box_h // 2
thumb.crop((0, top, w, top + box_h)).resize((400, 188), Image.LANCZOS).save(os.path.join(ROOT, 'public', 'assets', 'misiones', 'mission-thumb-ambulancia.webp'), quality=84)

from rembg import new_session, remove  # noqa: E402

sheet = Image.open(os.path.join(SRC, '04_sanitarios.png')).convert('RGB')
cut = remove(sheet, session=new_session('isnet-general-use'))
a = np.array(cut)
alpha = a[:, :, 3]
# Separar las cuatro figuras por columnas vacías.
cols = (alpha > 40).sum(axis=0)
runs, start = [], None
for x, v in enumerate(cols):
    if v > 3 and start is None:
        start = x
    elif v <= 3 and start is not None:
        if x - start > 40:
            runs.append((start, x))
        start = None
if start is not None:
    runs.append((start, len(cols)))
names = ['paramedico-quieto', 'paramedico-camina', 'paramedica-quieta', 'paramedica-espalda']
if len(runs) != 4:
    sys.exit(f'se esperaban 4 figuras, hay {len(runs)}: {runs}')
for (x0, x1), name in zip(runs, names):
    sub = alpha[:, x0:x1]
    ys = np.where((sub > 40).any(axis=1))[0]
    y0, y1 = ys[0], ys[-1] + 1
    fig = cut.crop((max(0, x0 - 6), max(0, y0 - 6), min(a.shape[1], x1 + 6), y1 + 2))
    # Altura de juego: 420 px bastan (se ven a ≤ ~360 px en pantalla).
    k = 420 / fig.height
    fig = fig.resize((max(1, round(fig.width * k)), 420), Image.LANCZOS)
    fig.save(os.path.join(OUT, f'{name}.png'), optimize=True)
    print(name, fig.size)
print('ok')
