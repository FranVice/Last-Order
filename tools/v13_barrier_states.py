"""Last Order 0.13 · estados de la barrera de hormigón: intacta → agrietada → destruida.

El Coloso puede romper la barrera física (tres golpes). A partir de los recortes de cobertura
existentes (comun/coberturas/barrier-cover.png y fase1/almacen/barrier-indoor-cover.png) se
generan, con el mismo tamaño y encuadre:
- *-cracked.png: grietas oscuras con canto claro desde dos puntos de impacto;
- *-broken.png: la parte alta del hormigón arrancada con un borde irregular, cascotes y
  varillas asomando. Lo que queda es bajo: ya no protege (lo decide el juego).

Uso:  python tools/v13_barrier_states.py   (pillow, numpy)
"""
from pathlib import Path
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCES = [ROOT / 'public/assets/comun/coberturas/barrier-cover.png', ROOT / 'public/assets/fase1/almacen/barrier-indoor-cover.png']


def concrete_top(a: np.ndarray) -> int:
    rows = np.nonzero((a > 200).mean(axis=1) > 0.6)[0]
    return int(rows[0]) if len(rows) else 0


def crack_lines(w: int, top: int, depth: int, rng: random.Random):
    lines = []
    for cx in (w * 0.3, w * 0.68):
        for _ in range(5):
            pts = [(cx + rng.uniform(-10, 10), top + rng.uniform(6, 22))]
            ang = rng.uniform(math.radians(25), math.radians(155))
            for _ in range(rng.randint(4, 7)):
                ang += rng.uniform(-0.5, 0.5)
                step = rng.uniform(14, 32)
                x, y = pts[-1]
                pts.append((x + math.cos(ang) * step, min(top + depth, y + abs(math.sin(ang)) * step)))
            lines.append(pts)
    return lines


def make(src: Path) -> None:
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    a = np.array(im)[:, :, 3]
    top = concrete_top(a)
    depth = int(h * 0.38)
    rng = random.Random(13)
    cracked = im.copy()
    shade = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(shade)
    for pts in crack_lines(w, top, depth, rng):
        d.line([(x + 1.2, y + 2.0) for x, y in pts], fill=(200, 194, 182, 45), width=2)
        d.line(pts, fill=(10, 8, 7, 240), width=4)
    shade = shade.filter(ImageFilter.GaussianBlur(0.6))
    mask = Image.fromarray((a > 10).astype(np.uint8) * 255)
    shade.putalpha(Image.fromarray(np.minimum(np.array(shade)[:, :, 3], np.array(mask))))
    cracked.alpha_composite(shade)
    cracked.save(src.with_name(src.stem + '-cracked.png'), optimize=True)

    # Destruida: arrancada por encima de una línea irregular a media altura del hormigón.
    broken = cracked.copy()
    arr = np.array(broken)
    cut = top + int(depth * 0.55)
    raw = [18 * math.sin(x / 37.0) + 10 * math.sin(x / 13.0 + 1) + rng.uniform(-8, 8) for x in range(w)]
    edge = [cut + int(sum(raw[max(0, x - 4):x + 5]) / len(raw[max(0, x - 4):x + 5])) for x in range(w)]
    for x in range(w):
        arr[: max(0, edge[x]), x, 3] = 0
        # Canto roto más claro (polvo de hormigón).
        y0 = max(0, edge[x])
        arr[y0:y0 + 4, x, :3] = np.clip(arr[y0:y0 + 4, x, :3].astype(int) + 45, 0, 255)
    broken = Image.fromarray(arr)
    d = ImageDraw.Draw(broken)
    for _ in range(4):
        x = rng.uniform(w * 0.15, w * 0.85)
        y = edge[int(x)]
        d.line([(x, y + 4), (x + rng.uniform(-12, 12), y - rng.uniform(26, 44))], fill=(70, 48, 36, 255), width=4)
    # Cascotes: trozos del propio hormigón (textura real), con sombra debajo.
    for _ in range(22):
        x = rng.uniform(10, w - 30)
        y = edge[int(min(w - 1, x))] + rng.uniform(-10, 6)
        r = rng.uniform(7, 17)
        sx, sy = int(rng.uniform(0, w - 40)), int(top + rng.uniform(10, depth * 0.5))
        chunk = im.crop((sx, sy, sx + int(2 * r), sy + int(1.5 * r)))
        m = Image.new('L', chunk.size, 0)
        poly = [(r + math.cos(t) * r * rng.uniform(0.6, 1.0), 0.75 * r + math.sin(t) * 0.75 * r * rng.uniform(0.6, 1.0)) for t in np.linspace(0, 2 * math.pi, 8)[:-1]]
        ImageDraw.Draw(m).polygon(poly, fill=255)
        chunk.putalpha(m)
        sh = Image.new('RGBA', broken.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse((x - r * 0.2, y + r * 1.0, x + r * 2.2, y + r * 1.5), fill=(0, 0, 0, 110))
        sh.putalpha(Image.fromarray(np.minimum(np.array(sh)[:, :, 3], np.array(broken)[:, :, 3])))
        broken.alpha_composite(sh)
        broken.alpha_composite(chunk, (int(x), int(y)))
    broken.save(src.with_name(src.stem + '-broken.png'), optimize=True)
    print(src.name, im.size, 'top', top)


for s in SOURCES:
    make(s)
