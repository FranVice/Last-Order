"""Last Order 0.11 · camino forestal: fondos, lobo infectado, oso infectado y zombi cazador.

Origen (design/v0.11/bosque/):
- fondos/01..06 (1024×1536 o 941×1672): de la salida del almacén a la entrada del pueblo.
  Se ajustan a 720×1280 sin estirar: los 2:3 se recortan por los lados (conservando el
  camino) y los 9:16 solo se reducen.
- enemigos/01-lobo-infectado.png (1774×887, 3×2, con alfa): carrera extendida, carrera
  recogida, preparación / salto, aterrizaje, caída.
- enemigos/02-oso-infectado.png (1536×1024, 3×2, con alfa): aproximación, pata alzada,
  zarpazo / apoyo, retirada, caída.
- enemigos/03-zombi-cazador.png (1536×1024, 3×2, con alfa): espera, arma alzada, disparo /
  recuperación, paso, caída.

Las láminas ya traen alfa, con un resplandor de fondo casi transparente y motas rojizas en
el pelo: umbral del alfa propio, se descarta lo saturado rojo/naranja suelto, figura
principal y trozos pegados (cola, garras, fogonazo). Cada grupo comparte la escala de su
lámina y un lienzo uniforme con los pies abajo y centrados → src/game/data/fase2/forestFrames.ts.

Uso:  python tools/v11_prepare_forest.py   (requiere scipy, pillow, numpy)
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design/v0.11/bosque'
OUT = ROOT / 'public/assets/fase2/bosque'
TS = ROOT / 'src/game/data/fase2/forestFrames.ts'
OUT.mkdir(parents=True, exist_ok=True)
W, H = 720, 1280

# ---- Fondos ----
# Recorte horizontal (x inicial sobre el original) de los fondos 2:3; None = solo reducir.
BG = [
    ('01-salida-almacen.png', 'forest-01', 120),
    ('02-curva-pinar.png', 'forest-02', None),
    ('03-cruce-arroyo.png', 'forest-03', 110),
    ('04-subida-collado.png', 'forest-04', None),
    ('05-descenso-pueblo.png', 'forest-05', None),
    ('06-entrada-pueblo.png', 'forest-06', None),
]
for src, name, x0 in BG:
    im = Image.open(SRC / 'fondos' / src).convert('RGB')
    if x0 is not None:
        cw = round(im.height * W / H)
        im = im.crop((x0, 0, x0 + cw, im.height))
    im = im.resize((W, H), Image.LANCZOS)
    im.save(OUT / f'{name}.jpg', quality=84, optimize=True, progressive=True)
    print(name, im.size)

# ---- Cobertura: talud de la cuneta ----
# Sin objetos grandes que tapen la parte de abajo: al cubrirse, el jugador se agacha tras el
# borde del talud de la propia pista (tierra, piedras y hierba del primer plano del fondo,
# más oscuros y con el borde irregular). Asomado ocupa ~12 % de la pantalla; a cubierto, 25 %.
COVER_H = 320
rng = np.random.default_rng(11)
for i in range(2, 7):
    im = Image.open(OUT / f'forest-0{i}.jpg').convert('RGB')
    # El primer plano del fondo (filas de abajo), un poco ampliado: está más cerca.
    strip = im.crop((0, H - COVER_H - 120, W, H)).resize((W, COVER_H + 40), Image.LANCZOS).crop((0, 20, W, COVER_H + 20))
    rgb = np.asarray(strip).astype(np.float32)
    ys = np.arange(COVER_H)[:, None]
    rgb *= (0.62 - 0.22 * ys / COVER_H)[..., None]
    # Borde superior irregular: ruido suavizado (terrones y piedras) de 10 a 46 px.
    n = ndimage.gaussian_filter1d(rng.normal(size=W + 200), 9)[100:W + 100]
    n += 0.5 * ndimage.gaussian_filter1d(rng.normal(size=W + 200), 2.5)[100:W + 100]
    edge = 28 + 16 * n / np.abs(n).max()
    alpha = np.clip((ys - edge[None, :]) / 5.0, 0, 1)
    # Luz fría de luna en el borde.
    rim = np.exp(-((ys - edge[None, :] - 4) ** 2) / 18.0)
    rgb += rim[..., None] * np.array([18, 22, 30], np.float32)
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(OUT / f'forest-0{i}-cover.png', optimize=True)
print('coberturas', COVER_H)


def clean_alpha(a: np.ndarray, lo=70, span=130) -> np.ndarray:
    a = np.clip((a.astype(np.float32) - lo) * 255 / span, 0, 255).astype(np.uint8)
    return np.asarray(Image.fromarray(a).filter(ImageFilter.GaussianBlur(0.6)))


def keep_main(a: np.ndarray, near_px=26, min_area=120, thr=60) -> np.ndarray:
    """Figura principal y trozos grandes pegados a ella (cola, garras, fogonazo)."""
    lab, n = ndimage.label(a > thr)
    if n == 0:
        return a
    areas = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    main = int(np.argmax(areas)) + 1
    keep = lab == main
    ys, xs = np.nonzero(keep)
    mx = (xs.min(), ys.min(), xs.max(), ys.max())
    for i in range(1, n + 1):
        if i == main or areas[i - 1] < min_area:
            continue
        ys, xs = np.nonzero(lab == i)
        if xs.min() < mx[2] + near_px and xs.max() > mx[0] - near_px and ys.min() < mx[3] + near_px and ys.max() > mx[1] - near_px:
            keep |= lab == i
    filled = ndimage.binary_fill_holes(keep)
    holes = filled & ~keep
    lab_h, nh = ndimage.label(holes)
    for i in range(1, nh + 1):
        if (lab_h == i).sum() < 60:
            keep |= lab_h == i
    # Borde suave: se conserva el degradado justo alrededor de lo que se queda.
    near = ndimage.binary_dilation(keep, iterations=2)
    return np.where(near, a, 0).astype(np.uint8)


def cut_cell(sheet: Image.Image, cols: int, rows: int, c: int, r: int) -> np.ndarray:
    Wd, Hd = sheet.size
    cw, ch = Wd // cols, Hd // rows
    return np.asarray(sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)).convert('RGBA')).copy()


def dehalo(cell: np.ndarray, keep_flash=False) -> np.ndarray:
    """Quita motas rojizas sueltas del borde (no las del interior de la figura)."""
    rr, gg, bb = [cell[..., i].astype(int) for i in range(3)]
    reddish = (rr > 150) & (rr - bb > 90) & (rr - gg > 40)
    if keep_flash:
        # El fogonazo es amarillo-blanco (r y g altos): se conserva.
        reddish &= ~((rr > 200) & (gg > 170))
    a = cell[..., 3].astype(np.int32)
    solid = a > 200
    inner = ndimage.binary_erosion(solid, iterations=3)
    return np.where(reddish & ~inner, 0, a).astype(np.uint8)


def nb(v, d) -> float:
    return float(round(float(v) / float(d), 3))


def head_box(am: np.ndarray, band_k: float):
    m = am > 100
    ys, xs = np.nonzero(m)
    top, bot = ys.min(), ys.max()
    fh = bot - top
    band_h = max(8, int(fh * band_k))
    bys, bxs = np.nonzero(m[top: top + band_h])
    cx = np.median(bxs)
    hw = min(band_h * 0.75, max(band_h * 0.5, (np.percentile(bxs, 85) - np.percentile(bxs, 15)) * 0.6))
    return (cx - hw, top - fh * 0.01, 2 * hw, band_h * 1.1)


def export_group(name: str, figs, frames: dict, quad: bool, head_k: dict | None = None, head_at: dict | None = None):
    """Lienzo uniforme por grupo: pies abajo y centrados; cajas por pose."""
    boxes = []
    for pose, rgba in figs:
        ys, xs = np.nonzero(rgba[..., 3] > 30)
        boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    margin = 8
    cw = max(b[2] - b[0] for b in boxes) + margin * 2
    ch = max(b[3] - b[1] for b in boxes) + margin
    cw += cw % 2
    frames[name] = {'w': int(cw), 'h': int(ch), 'poses': {}}
    for (pose, rgba), (bx0, by0, bx1, by1) in zip(figs, boxes):
        canvas = np.zeros((ch, cw, 4), np.uint8)
        fw, fh = bx1 - bx0, by1 - by0
        am = rgba[by0:by1, bx0:bx1, 3]
        band = am[max(0, fh - int(fh * 0.08)):] > 100
        foot = float(np.nonzero(band)[1].mean()) if band.any() else fw / 2
        if quad:
            # Cuadrúpedos: el centro del cuerpo (no el de una pata) bajo el ancla.
            foot = float(np.nonzero(am > 100)[1].mean())
        ox = int(round(cw / 2 - foot))
        ox = max(0, min(cw - fw, ox))
        oy = ch - fh
        canvas[oy:oy + fh, ox:ox + fw] = rgba[by0:by1, bx0:bx1]
        img = Image.fromarray(canvas, 'RGBA')
        r, g, b, al = img.split()
        rgb = Image.merge('RGB', (r, g, b)).filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=2))
        Image.merge('RGBA', (*rgb.split(), al)).save(OUT / f'{name}-{pose}.png', optimize=True)
        am = canvas[..., 3]
        ys, xs = np.nonzero(am > 100)
        upright = not quad and pose != 'fall'
        core = np.nonzero((am > 100).sum(axis=0) > (ys.max() - ys.min()) * 0.25)[0]
        if upright and len(core):
            body = (core.min(), ys.min() + (ys.max() - ys.min()) * 0.12, core.max() - core.min(), (ys.max() - ys.min()) * 0.88)
        else:
            # Cuerpo: el 80 % central (sin la punta de la cola ni las garras extendidas).
            x0, x1 = np.percentile(xs, 6), np.percentile(xs, 94)
            body = (x0, ys.min() + (ys.max() - ys.min()) * 0.1, x1 - x0, (ys.max() - ys.min()) * 0.9)
        if head_at and pose in head_at:
            # Cabeza marcada a mano (normalizada sobre el recorte de la figura).
            hx, hy, hw_, hh_ = head_at[pose]
            hb = (ox + hx * fw, oy + hy * fh, hw_ * fw, hh_ * fh)
        else:
            hb = head_box(am, (head_k or {}).get(pose, 0.16 if upright else 0.24))
        fy = ys.max()
        bandm = am[max(0, fy - int(ch * 0.05)): fy + 1] > 100
        foot_x = float(np.nonzero(bandm)[1].mean()) if not quad else float(np.nonzero(am > 100)[1].mean())
        frames[name]['poses'][pose] = {
            'body': [nb(body[0], cw), nb(body[1], ch), nb(body[2], cw), nb(body[3], ch)],
            'foot': nb(foot_x, cw),
            'head': [nb(max(0, hb[0]), cw), nb(max(0, hb[1]), ch), nb(hb[2], cw), nb(hb[3], ch)],
        }
    print(name, cw, ch)


def sheet_figs(path: str, cols: int, rows: int, poses: list[str], flash=None) -> list:
    sheet = Image.open(SRC / 'enemigos' / path).convert('RGBA')
    figs = []
    for i, pose in enumerate(poses):
        c, r = i % cols, i // cols
        cell = cut_cell(sheet, cols, rows, c, r)
        a = dehalo(cell, keep_flash=pose == flash)
        cell[..., 3] = keep_main(clean_alpha(a))
        figs.append((pose, cell))
    return figs


frames: dict = {}

# Lobo: cabeza marcada sobre la figura (mira a cámara, girada a la derecha).
wolf = sheet_figs('01-lobo-infectado.png', 3, 2, ['run1', 'run2', 'prep', 'jump', 'land', 'fall'])
wolf.insert(0, ('idle', wolf[1][1].copy()))
WOLF_HEAD = {
    'idle': (0.6, 0.0, 0.3, 0.42), 'run1': (0.68, 0.0, 0.26, 0.42), 'run2': (0.6, 0.0, 0.3, 0.42),
    'prep': (0.7, 0.28, 0.27, 0.5), 'jump': (0.62, 0.02, 0.3, 0.42), 'land': (0.56, 0.0, 0.3, 0.42), 'fall': (0.72, 0.38, 0.24, 0.5),
}
export_group('wolf', wolf, frames, quad=True, head_at=WOLF_HEAD)

bear = sheet_figs('02-oso-infectado.png', 3, 2, ['approach', 'raise', 'swipe', 'support', 'retreat', 'fall'])
bear.insert(0, ('idle', bear[0][1].copy()))
BEAR_HEAD = {
    'idle': (0.42, 0.13, 0.36, 0.3), 'approach': (0.42, 0.13, 0.36, 0.3), 'raise': (0.4, 0.06, 0.38, 0.32),
    'swipe': (0.6, 0.02, 0.34, 0.3), 'support': (0.45, 0.14, 0.34, 0.3), 'retreat': (0.72, 0.1, 0.28, 0.3), 'fall': (0.0, 0.42, 0.3, 0.42),
}
export_group('bear', bear, frames, quad=True, head_at=BEAR_HEAD)

hunter = sheet_figs('03-zombi-cazador.png', 3, 2, ['wait', 'raise', 'fire', 'recover', 'step', 'fall'], flash='fire')
hunter.insert(0, ('idle', hunter[0][1].copy()))
export_group('hunter', hunter, frames, quad=False)

lines = [
    '/**',
    ' * Last Order 0.11 · camino forestal: lobo, oso y cazador. Lienzos y cajas de impacto por',
    ' * pose (generado por tools/v11_prepare_forest.py: no editar a mano). Cajas normalizadas',
    ' * [x, y, w, h] sobre el lienzo de cada pose; centro de apoyo = `foot`, al pie del lienzo.',
    ' */',
    "import type { EnemyFrames } from '../comun/enemyFrames';",
    '',
    f'export const FOREST_FRAMES = {json.dumps(frames, indent=2)} as const satisfies Record<string, EnemyFrames>;',
    '',
]
TS.write_text('\n'.join(lines), encoding='utf-8')
print('ok', TS)
