"""Last Order 0.8 · prepara los enemigos A/B/C/D desde la lámina de 24 poses.

Origen: design/v0.8/referencias/enemigos_24_poses.png (1536×1024, 4 filas × 6 poses,
fondo gris de estudio). Se segmenta la lámina completa (no los recortes de 256 px,
que cortan manos y caídas) con rembg (MIT) + isnet-general-use (Apache-2.0).

Para cada tipo:
- todas las poses comparten escala (la de la lámina) y se exportan en un lienzo
  uniforme por tipo, con los pies (borde inferior de la figura) anclados al pie
  del lienzo y centrados en horizontal;
- se calcula una caja de cuerpo y otra de cabeza por pose (normalizadas 0..1)
  a partir de la máscara alfa → src/game/data/comun/enemyFrames.ts;
- el lanzador: el ladrillo de «lanzar» se separa como proyectil propio.

Ampliar no añade detalle: se amplía ×2 (Lanczos + enfoque suave) solo para que
no se vean escalones en primer plano. Uso:  python tools/prepare_v08_enemies.py
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter
from rembg import remove, new_session
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design/v0.8/referencias/enemigos_24_poses.png'
OUT = ROOT / 'public/assets/comun/enemigos'
TS = ROOT / 'src/game/data/comun/enemyFrames.ts'
UP = 2  # ampliación de trabajo
CELL_W, CELL_H = 256, 256
TYPES = [
    ('walker', ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall']),
    ('runner', ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall']),
    ('brute', ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall']),
    ('thrower', ['idle', 'pickup', 'approach', 'windup', 'throw', 'fall']),
]
OUT.mkdir(parents=True, exist_ok=True)

sheet = Image.open(SRC).convert('RGB')
session = new_session('isnet-general-use')


def cut_row(row: int) -> Image.Image:
    band = sheet.crop((0, row * CELL_H, sheet.width, (row + 1) * CELL_H))
    up = band.resize((band.width * UP, band.height * UP), Image.LANCZOS)
    return remove(up, session=session, post_process_mask=True)


def clean_alpha(a: np.ndarray) -> np.ndarray:
    """Quita el halo gris del estudio sin comerse zonas grises del personaje."""
    a = a.astype(np.float32)
    a = np.clip((a - 60) * 255 / 160, 0, 255)
    img = Image.fromarray(a.astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(img)


def components(alpha: np.ndarray, thr=60):
    lab, n = ndimage.label(alpha > thr)
    out = []
    for i in range(1, n + 1):
        ys, xs = np.nonzero(lab == i)
        out.append({'id': i, 'area': len(xs), 'box': (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)})
    return lab, sorted(out, key=lambda c: -c['area'])


def head_box(a: np.ndarray, upright: bool, core: tuple[int, int] | None = None):
    """Cabeza: franja superior de la figura, solo sobre el núcleo del cuerpo (descarta
    un puño o un objeto alzado por encima de la cabeza)."""
    m = a > 100
    if core is not None:
        mm = np.zeros_like(m)
        mm[:, core[0]:core[1]] = m[:, core[0]:core[1]]
        m = mm
    ys, xs = np.nonzero(m)
    top, bot = ys.min(), ys.max()
    fig_h = bot - top
    if not upright:
        # Caída: la cabeza está en un extremo; caja donde haya más masa alta.
        band = m[top: top + max(4, fig_h // 2)]
        cols = band.sum(axis=0)
        cx = int(np.argmax(np.convolve(cols, np.ones(30), 'same')))
        hw = fig_h * 0.45
        return (cx - hw, top, 2 * hw, fig_h * 0.8)
    band_h = int(fig_h * 0.15)
    band = m[top: top + band_h]
    bys, bxs = np.nonzero(band)
    cx = np.median(bxs)
    hw = min(band_h * 0.62, max(band_h * 0.5, (np.percentile(bxs, 85) - np.percentile(bxs, 15)) * 0.6))
    return (cx - hw, top - fig_h * 0.01, 2 * hw, band_h * 1.08)


def nb(v, d) -> float:
    return float(round(float(v) / float(d), 3))


frames = {}
brick_img = None
for row, (kind, poses) in enumerate(TYPES):
    cut = cut_row(row)
    rgba = np.asarray(cut).copy()
    alpha = clean_alpha(rgba[..., 3])
    figs = []
    for i, pose in enumerate(poses):
        x0, x1 = i * CELL_W * UP, (i + 1) * CELL_W * UP
        # Ventana con algo de margen a ambos lados (las caídas invaden la celda vecina poco).
        a = alpha[:, x0:x1].copy()
        rgb = rgba[:, x0:x1, :3]
        lab, comps = components(a)
        main = comps[0]
        keep = lab == main['id']
        extra = None
        for c in comps[1:]:
            if c['area'] < 40:
                continue
            if kind == 'thrower' and pose == 'throw' and c['area'] < main['area'] * 0.08:
                extra = c  # ladrillo en el aire: proyectil propio
                continue
            # Trozos grandes cercanos (mano, objeto en la mano) pertenecen a la figura.
            bx = c['box']
            mx = main['box']
            near = bx[0] < mx[2] + 20 and bx[2] > mx[0] - 20 and bx[1] < mx[3] + 20 and bx[3] > mx[1] - 20
            if near and c['area'] > 200:
                keep |= lab == c['id']
        if extra is not None:
            bx = extra['box']
            m = (lab == extra['id'])
            pad = 6
            crop_a = (a * m)[bx[1] - pad: bx[3] + pad, bx[0] - pad: bx[2] + pad]
            crop_rgb = rgb[bx[1] - pad: bx[3] + pad, bx[0] - pad: bx[2] + pad]
            brick_img = Image.fromarray(np.dstack([crop_rgb, crop_a]).astype(np.uint8), 'RGBA')
        a = np.where(keep, a, 0).astype(np.uint8)
        ys, xs = np.nonzero(a > 30)
        box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        figs.append((pose, rgb, a, box))
    # Lienzo uniforme por tipo: ancho y alto máximos + margen; pies abajo, centrado.
    margin = 10
    cw = max(b[2] - b[0] for *_, b in figs) + margin * 2
    ch = max(b[3] - b[1] for *_, b in figs) + margin
    cw += cw % 2
    frames[kind] = {'w': int(cw), 'h': int(ch), 'poses': {}}
    for pose, rgb, a, (bx0, by0, bx1, by1) in figs:
        canvas = np.zeros((ch, cw, 4), np.uint8)
        fw, fh = bx1 - bx0, by1 - by0
        ox = (cw - fw) // 2
        oy = ch - fh
        canvas[oy:oy + fh, ox:ox + fw, :3] = rgb[by0:by1, bx0:bx1]
        canvas[oy:oy + fh, ox:ox + fw, 3] = a[by0:by1, bx0:bx1]
        img = Image.fromarray(canvas, 'RGBA')
        # Enfoque suave (la ampliación ablanda los bordes).
        r, g, b, al = img.split()
        rgbimg = Image.merge('RGB', (r, g, b)).filter(ImageFilter.UnsharpMask(radius=1.4, percent=60, threshold=2))
        img = Image.merge('RGBA', (*rgbimg.split(), al))
        img.save(OUT / f'{kind}-{pose}.png', optimize=True)
        upright = pose != 'fall'
        am = canvas[..., 3]
        ys, xs = np.nonzero(am > 100)
        body = (xs.min(), ys.min(), xs.max() - xs.min(), ys.max() - ys.min())
        if upright:
            # El cuerpo excluye la cabeza y un brazo extendido: núcleo del 10–90 % de columnas.
            core = np.nonzero((am > 100).sum(axis=0) > (ys.max() - ys.min()) * 0.25)[0]
            if len(core):
                body = (core.min(), ys.min() + (ys.max() - ys.min()) * 0.12, core.max() - core.min(), (ys.max() - ys.min()) * 0.88)
        core_cols = np.nonzero((am > 100).sum(axis=0) > (ys.max() - ys.min()) * 0.25)[0]
        hb = head_box(am, upright, (int(core_cols.min()), int(core_cols.max()) + 1) if upright and len(core_cols) else None)
        # Anclaje: centro de los pies (filas inferiores de la silueta), no del recuadro.
        fy = np.nonzero(am > 100)[0].max()
        band = am[max(0, fy - int(ch * 0.05)): fy + 1] > 100
        foot_x = float(np.nonzero(band)[1].mean()) if upright else float(cw / 2)
        frames[kind]['poses'][pose] = {
            'body': [nb(body[0], cw), nb(body[1], ch), nb(body[2], cw), nb(body[3], ch)],
            'foot': nb(foot_x, cw),
            'head': [nb(max(0, hb[0]), cw), nb(max(0, hb[1]), ch), nb(hb[2], cw), nb(hb[3], ch)],
        }
    print(kind, cw, ch)

if brick_img is not None:
    brick_img.save(OUT / 'brick.png', optimize=True)
    print('brick', brick_img.size)

lines = [
    '/**',
    ' * Last Order 0.8 · lienzos y cajas de impacto por pose (generado por',
    ' * tools/prepare_v08_enemies.py: no editar a mano). Cajas normalizadas',
    ' * [x, y, w, h] sobre el lienzo de cada pose; pies al pie del lienzo, centrado.',
    ' */',
    "export type FrameBox = readonly [number, number, number, number];",
    'export interface PoseFrame { readonly body: FrameBox; readonly head: FrameBox; readonly foot: number }',
    'export interface EnemyFrames { readonly w: number; readonly h: number; readonly poses: Readonly<Record<string, PoseFrame>> }',
    '',
    f'export const ENEMY_FRAMES = {json.dumps(frames, indent=2)} as const satisfies Record<string, EnemyFrames>;',
    '',
]
TS.parent.mkdir(parents=True, exist_ok=True)
TS.write_text('\n'.join(lines), encoding='utf-8')
print('ok', TS)
