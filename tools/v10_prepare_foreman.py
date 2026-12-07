"""Last Order 0.10 · prepara a El Encargado, sus objetos y los empleados zombi.

Origen (design/v0.10/encargado/):
- 01-encargado-ataque.png  (1536×1024, 3×2): alerta con llave, preparación, suelta /
  final del gesto, agachado, asomado.
- 02-encargado-objetos.png (1536×1024, 3×2): se incorpora, impacto, de rodillas /
  llave fija, martillo + vaso de carraca, cajón de madera.
- 03-empleados-zombi.png   (1774×887, 4×2, ya con alfa): operario (paso, paso,
  embestida, caída) / empleada (ídem). Los halos rojos y grises tienen alfa < 50.

Láminas del jefe: fondo oscuro con resplandor ámbar → rembg (MIT) + isnet-general-use
(Apache-2.0), umbral de alfa y erosión de 1 px para quitar el halo. Empleados: umbral
del alfa propio (los halos son casi transparentes) y se descarta lo saturado rojo/amarillo.

Cada grupo comparte la escala de su lámina y un lienzo uniforme, con los pies anclados
al pie del lienzo (centro de los pies = `foot`). Se generan cajas de cuerpo y cabeza por
pose → src/game/data/fase1/foremanFrames.ts. Objetos: recorte ajustado con su alfa.

Uso:  python tools/v10_prepare_foreman.py   (requiere rembg, scipy, pillow, numpy)
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter
from rembg import remove, new_session
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design/v0.10/encargado'
OUT = ROOT / 'public/assets/fase1/almacen'
TS = ROOT / 'src/game/data/fase1/foremanFrames.ts'
OUT.mkdir(parents=True, exist_ok=True)
session = new_session('isnet-general-use')


def clean_alpha(a: np.ndarray, lo=60, span=160, erode=True) -> np.ndarray:
    a = np.clip((a.astype(np.float32) - lo) * 255 / span, 0, 255).astype(np.uint8)
    img = Image.fromarray(a)
    if erode:
        img = img.filter(ImageFilter.MinFilter(3))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(0.7)))


def keep_main(a: np.ndarray, near_px=24, min_area=150, thr=60) -> np.ndarray:
    """Figura principal y trozos grandes pegados a ella (mano, herramienta)."""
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
    # Rellena huecos interiores pequeños (entre brazo y cuerpo no: solo agujeros cerrados).
    filled = ndimage.binary_fill_holes(keep)
    holes = filled & ~keep
    lab_h, nh = ndimage.label(holes)
    for i in range(1, nh + 1):
        if (lab_h == i).sum() < 60:
            keep |= lab_h == i
    return np.where(keep, a, 0).astype(np.uint8)


def cut_cell(sheet: Image.Image, cols: int, rows: int, c: int, r: int, pad=0) -> np.ndarray:
    W, H = sheet.size
    cw, ch = W // cols, H // rows
    box = (max(0, c * cw - pad), max(0, r * ch - pad), min(W, (c + 1) * cw + pad), min(H, (r + 1) * ch + pad))
    return np.asarray(sheet.crop(box).convert('RGBA')).copy()


def rembg_cut(cell: np.ndarray) -> np.ndarray:
    out = np.asarray(remove(Image.fromarray(cell[..., :3]), session=session, post_process_mask=True)).copy()
    out[..., :3] = cell[..., :3]
    return out


def head_box(am: np.ndarray, upright: bool):
    m = am > 100
    cols = np.nonzero(m.sum(axis=0) > np.ptp(np.nonzero(m)[0]) * 0.25)[0]
    if upright and len(cols):
        mm = np.zeros_like(m)
        mm[:, cols.min():cols.max() + 1] = m[:, cols.min():cols.max() + 1]
        m = mm
    ys, xs = np.nonzero(m)
    top, bot = ys.min(), ys.max()
    fh = bot - top
    band_h = int(fh * (0.16 if upright else 0.22))
    bys, bxs = np.nonzero(m[top: top + band_h])
    cx = np.median(bxs)
    hw = min(band_h * 0.62, max(band_h * 0.5, (np.percentile(bxs, 85) - np.percentile(bxs, 15)) * 0.6))
    return (cx - hw, top - fh * 0.01, 2 * hw, band_h * 1.08)


def nb(v, d) -> float:
    return float(round(float(v) / float(d), 3))


def export_group(name: str, figs: list[tuple[str, np.ndarray]], frames: dict, crouched=()):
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
        # Centro de los pies (filas inferiores) en el centro del lienzo: anclaje estable.
        am = rgba[by0:by1, bx0:bx1, 3]
        band = am[max(0, fh - int(fh * 0.06)):] > 100
        foot = float(np.nonzero(band)[1].mean()) if band.any() else fw / 2
        ox = int(round(cw / 2 - foot))
        ox = max(0, min(cw - fw, ox))
        oy = ch - fh
        canvas[oy:oy + fh, ox:ox + fw] = rgba[by0:by1, bx0:bx1]
        img = Image.fromarray(canvas, 'RGBA')
        r, g, b, al = img.split()
        rgb = Image.merge('RGB', (r, g, b)).filter(ImageFilter.UnsharpMask(radius=1.2, percent=50, threshold=2))
        Image.merge('RGBA', (*rgb.split(), al)).save(OUT / f'{name}-{pose}.png', optimize=True)
        am = canvas[..., 3]
        ys, xs = np.nonzero(am > 100)
        upright = pose not in ('fall', 'kneel')
        core = np.nonzero((am > 100).sum(axis=0) > (ys.max() - ys.min()) * 0.25)[0]
        if upright and len(core):
            body = (core.min(), ys.min() + (ys.max() - ys.min()) * 0.12, core.max() - core.min(), (ys.max() - ys.min()) * 0.88)
        else:
            body = (xs.min(), ys.min(), xs.max() - xs.min(), ys.max() - ys.min())
        hb = head_box(am, upright or pose in crouched)
        fy = ys.max()
        bandm = am[max(0, fy - int(ch * 0.05)): fy + 1] > 100
        foot_x = float(np.nonzero(bandm)[1].mean())
        frames[name]['poses'][pose] = {
            'body': [nb(body[0], cw), nb(body[1], ch), nb(body[2], cw), nb(body[3], ch)],
            'foot': nb(foot_x, cw),
            'head': [nb(max(0, hb[0]), cw), nb(max(0, hb[1]), ch), nb(hb[2], cw), nb(hb[3], ch)],
        }
    print(name, cw, ch)


def save_object(name: str, rgba: np.ndarray, pad=4):
    ys, xs = np.nonzero(rgba[..., 3] > 30)
    crop = rgba[max(0, ys.min() - pad): ys.max() + 1 + pad, max(0, xs.min() - pad): xs.max() + 1 + pad]
    Image.fromarray(crop, 'RGBA').save(OUT / f'{name}.png', optimize=True)
    print(name, crop.shape[1], crop.shape[0])


frames: dict = {}

# ---- El Encargado ----
s1 = Image.open(SRC / '01-encargado-ataque.png').convert('RGBA')
s2 = Image.open(SRC / '02-encargado-objetos.png').convert('RGBA')
boss = []
for (sheet, c, r, pose) in [
    (s1, 0, 0, 'alert'), (s1, 1, 0, 'prep'), (s1, 2, 0, 'release'),
    (s1, 0, 1, 'follow'), (s1, 1, 1, 'crouch'), (s1, 2, 1, 'peek'),
    (s2, 0, 0, 'rise'), (s2, 1, 0, 'hit'), (s2, 2, 0, 'kneel'),
]:
    cell = rembg_cut(cut_cell(sheet, 3, 2, c, r))
    cell[..., 3] = keep_main(clean_alpha(cell[..., 3]))
    boss.append((pose, cell))
export_group('foreman', boss, frames, crouched=('crouch', 'peek', 'rise'))

# ---- Objetos: llave, martillo, vaso de carraca, cajón ----
for c, names in [(0, ['tool-wrench']), (1, ['tool-hammer', 'tool-socket']), (2, ['foreman-crate'])]:
    cell = rembg_cut(cut_cell(s2, 3, 2, c, 1))
    a = clean_alpha(cell[..., 3], erode=c == 2)
    lab, n = ndimage.label(a > 60)
    areas = ndimage.sum(np.ones_like(a), lab, range(1, n + 1))
    order = [i + 1 for i in np.argsort(-areas)[:len(names)]]
    # De izquierda a derecha (martillo, vaso).
    order.sort(key=lambda i: np.nonzero(lab == i)[1].mean())
    for name, i in zip(names, order):
        m = np.where(lab == i, a, 0).astype(np.uint8)
        if name == 'foreman-crate':
            m = np.where(ndimage.binary_fill_holes(m > 60), np.maximum(m, 0), 0).astype(np.uint8)
        out = cell.copy()
        out[..., 3] = m
        save_object(name, out)

# ---- Empleados zombi (alfa propio, halos casi transparentes) ----
s3 = Image.open(SRC / '03-empleados-zombi.png').convert('RGBA')
for r, name in [(0, 'worker'), (1, 'clerk')]:
    figs = []
    for c, pose in enumerate(['stepL', 'stepR', 'attack', 'fall']):
        cell = cut_cell(s3, 4, 2, c, r)
        rr, gg, bb = [cell[..., i].astype(int) for i in range(3)]
        halo = (rr > 170) & (bb < 110) & (rr - bb > 110)
        a = np.where(halo, 0, cell[..., 3])
        cell[..., 3] = keep_main(clean_alpha(a, lo=70, span=130))
        figs.append((pose, cell))
    figs.insert(0, ('idle', figs[0][1].copy()))
    export_group(name, figs, frames)

lines = [
    '/**',
    ' * Last Order 0.10 · El Encargado y los empleados zombi: lienzos y cajas de impacto por',
    ' * pose (generado por tools/v10_prepare_foreman.py: no editar a mano). Cajas normalizadas',
    ' * [x, y, w, h] sobre el lienzo de cada pose; centro de los pies = `foot`, al pie del lienzo.',
    ' */',
    "import type { EnemyFrames } from '../comun/enemyFrames';",
    '',
    f'export const FOREMAN_FRAMES = {json.dumps(frames, indent=2)} as const satisfies Record<string, EnemyFrames>;',
    '',
]
TS.write_text('\n'.join(lines), encoding='utf-8')
print('ok', TS)
