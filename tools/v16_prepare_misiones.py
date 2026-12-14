"""Last Order 0.16 · arte de las misiones opcionales (búnker, casa, farmacia y ambulancia).

Origen: design/v0.16/gen (generado con Figma a partir de la lámina design/v0.16/misiones/referencia_visual.png;
los recortes de `fondos_borrador/` son de 114–270 px de ancho y no sirven como fondo final).

- bg_*.png (864×1536, 9:16) → 720×1280 JPG en public/assets/misiones/<misión>/bg-*.jpg.
- sk_*.png: hojas de 6 poses (3×2) de un mismo infectado sobre gris liso. Cada celda se recorta
  con rembg (isnet-general-use), se queda la figura principal y sus trozos pegados, y el grupo
  comparte escala y lienzo uniforme con los pies abajo → public/assets/misiones/enemigos/<skin>-<pose>.png
  y src/game/data/misiones/skinFrames.ts (mismas cajas que enemyFrames.ts).
- aliados_madre_hijo.png (4 figuras en fila) → supervivientes quietos y caminando.
- cov_a / cov_b (2×2) → coberturas bajas; objetos.png (5 en fila) → objetos del objetivo y el frasco.
- Miniaturas de las ofertas: franja central de un fondo de cada misión.

Uso:  <venv con pillow, numpy, scipy, rembg>/python tools/v16_prepare_misiones.py
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
from rembg import new_session, remove

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design/v0.16/gen'
MIS = ROOT / 'public/assets/misiones'
ENE = MIS / 'enemigos'
TS = ROOT / 'src/game/data/misiones/skinFrames.ts'
for d in (ENE, MIS / 'bunker', MIS / 'casa', MIS / 'farmacia', MIS / 'ambulancia', MIS / 'objetos'):
    d.mkdir(parents=True, exist_ok=True)
W, H = 720, 1280
SESSION = new_session('isnet-general-use')

# ---------- Fondos ----------
BG = [
    ('bg_bunker_entrada.png', 'bunker/bg-entrada.jpg'),
    ('bg_bunker_interior.png', 'bunker/bg-interior.jpg'),
    ('bg_casa_entrada.png', 'casa/bg-entrada.jpg'),
    ('bg_casa_salon.png', 'casa/bg-salon.jpg'),
    ('bg_casa_cocina.png', 'casa/bg-cocina.jpg'),
    ('bg_casa_salida.png', 'casa/bg-salida.jpg'),
    ('bg_farmacia_exterior.png', 'farmacia/bg-exterior.jpg'),
    ('bg_farmacia_interior.png', 'farmacia/bg-interior.jpg'),
    ('bg_amb_amanecer.png', 'ambulancia/bg-amanecer.jpg'),
]
for src, dst in BG:
    im = Image.open(SRC / src).convert('RGB').resize((W, H), Image.LANCZOS)
    im.save(MIS / dst, quality=85, optimize=True, progressive=True)
print('fondos', len(BG))

# Miniaturas de la oferta (400×188): franja alrededor del horizonte de un fondo de cada misión.
for src, name, cy in (('bg_bunker_entrada.png', 'patrulla', 0.36), ('bg_casa_entrada.png', 'casa', 0.33), ('bg_farmacia_exterior.png', 'farmacia', 0.38)):
    im = Image.open(SRC / src).convert('RGB')
    w, h = im.size
    bh = int(w * 188 / 400)
    top = int(h * cy) - bh // 2
    im.crop((0, top, w, top + bh)).resize((400, 188), Image.LANCZOS).save(MIS / f'mission-thumb-{name}.webp', quality=84)


# Coberturas de exterior de la casa: el borde del primer plano del propio fondo (terraplén,
# como el talud del bosque 0.11): sin objetos grandes que tapen a los infectados.
COVER_H = 320
rng = np.random.default_rng(16)
for src, name in (('casa/bg-entrada.jpg', 'casa/cov-terraplen-entrada'), ('casa/bg-salida.jpg', 'casa/cov-terraplen-salida')):
    im = Image.open(MIS / src).convert('RGB')
    strip = im.crop((0, H - COVER_H - 120, W, H)).resize((W, COVER_H + 40), Image.LANCZOS).crop((0, 20, W, COVER_H + 20))
    rgb = np.asarray(strip).astype(np.float32)
    ys = np.arange(COVER_H)[:, None]
    rgb *= (0.62 - 0.22 * ys / COVER_H)[..., None]
    n = ndimage.gaussian_filter1d(rng.normal(size=W + 200), 9)[100:W + 100]
    n += 0.5 * ndimage.gaussian_filter1d(rng.normal(size=W + 200), 2.5)[100:W + 100]
    edge = 28 + 16 * n / np.abs(n).max()
    alpha = np.clip((ys - edge[None, :]) / 5.0, 0, 1)
    rim = np.exp(-((ys - edge[None, :] - 4) ** 2) / 18.0)
    rgb += rim[..., None] * np.array([26, 20, 12], np.float32)
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(MIS / f'{name}.png', optimize=True)

import os  # noqa: E402
if os.environ.get('V16_SOLO_FONDOS'):
    raise SystemExit('solo fondos')

# ---------- Recorte ----------
def cut(img: Image.Image) -> np.ndarray:
    """RGBA con alfa de rembg (figura sobre gris liso)."""
    out = remove(img.convert('RGB'), session=SESSION)
    return np.asarray(out.convert('RGBA')).copy()


def keep_main(a: np.ndarray, near_px=24, min_area=150, thr=60) -> np.ndarray:
    """Figura principal y trozos grandes pegados a ella (mano, horca, porra, cola)."""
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
    near = ndimage.binary_dilation(keep, iterations=2)
    return np.where(near, a, 0).astype(np.uint8)


def cells(path: str, cols: int, rows: int) -> list[np.ndarray]:
    sheet = Image.open(SRC / path).convert('RGB')
    Wd, Hd = sheet.size
    cw, ch = Wd // cols, Hd // rows
    out = []
    for r in range(rows):
        for c in range(cols):
            rgba = cut(sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)))
            rgba[..., 3] = keep_main(rgba[..., 3])
            out.append(rgba)
    return out


def trim(rgba: np.ndarray, pad=4) -> Image.Image:
    ys, xs = np.nonzero(rgba[..., 3] > 30)
    y0, y1 = max(0, ys.min() - pad), min(rgba.shape[0], ys.max() + 1 + pad)
    x0, x1 = max(0, xs.min() - pad), min(rgba.shape[1], xs.max() + 1 + pad)
    return Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA')


def nb(v, d) -> float:
    return float(round(float(v) / float(d), 3))


def head_box(am: np.ndarray, band_k: float, core: tuple[int, int] | None = None):
    m = am > 100
    if core is not None:
        mm = np.zeros_like(m)
        mm[:, core[0]:core[1]] = m[:, core[0]:core[1]]
        m = mm
    ys, xs = np.nonzero(m)
    top, bot = ys.min(), ys.max()
    fh = bot - top
    band_h = max(8, int(fh * band_k))
    bys, bxs = np.nonzero(m[top: top + band_h])
    cx = np.median(bxs)
    hw = min(band_h * 0.7, max(band_h * 0.5, (np.percentile(bxs, 85) - np.percentile(bxs, 15)) * 0.6))
    return (cx - hw, top - fh * 0.01, 2 * hw, band_h * 1.1)


def export_group(name: str, figs: list, frames: dict, quad: bool, target_h: int):
    """Misma escala para todo el grupo (la del reposo a `target_h`), lienzo uniforme, pies abajo."""
    boxes = []
    for _, rgba in figs:
        ys, xs = np.nonzero(rgba[..., 3] > 30)
        boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    k = target_h / (boxes[0][3] - boxes[0][1])
    scaled = []
    for (pose, rgba), (x0, y0, x1, y1) in zip(figs, boxes):
        im = Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA')
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        scaled.append((pose, np.asarray(im).copy()))
    margin = 8
    cw = max(r.shape[1] for _, r in scaled) + margin * 2
    ch = max(r.shape[0] for _, r in scaled) + margin
    cw += cw % 2
    frames[name] = {'w': int(cw), 'h': int(ch), 'poses': {}}
    for pose, fig in scaled:
        fh, fw = fig.shape[:2]
        am = fig[..., 3]
        band = am[max(0, fh - int(fh * 0.08)):] > 100
        foot = float(np.nonzero(am > 100)[1].mean()) if quad else (float(np.nonzero(band)[1].mean()) if band.any() else fw / 2)
        ox = max(0, min(cw - fw, int(round(cw / 2 - foot))))
        oy = ch - fh
        canvas = np.zeros((ch, cw, 4), np.uint8)
        canvas[oy:oy + fh, ox:ox + fw] = fig
        img = Image.fromarray(canvas, 'RGBA')
        r, g, b, al = img.split()
        rgb = Image.merge('RGB', (r, g, b)).filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=2))
        Image.merge('RGBA', (*rgb.split(), al)).save(ENE / f'{name}-{pose}.png', optimize=True)
        am = canvas[..., 3]
        ys, xs = np.nonzero(am > 100)
        upright = not quad and pose != 'fall'
        core = np.nonzero((am > 100).sum(axis=0) > (ys.max() - ys.min()) * 0.25)[0]
        if upright and len(core):
            body = (core.min(), ys.min() + (ys.max() - ys.min()) * 0.12, core.max() - core.min(), (ys.max() - ys.min()) * 0.88)
            hb = head_box(am, 0.15, (int(core.min()), int(core.max()) + 1))
        else:
            x0, x1 = np.percentile(xs, 6), np.percentile(xs, 94)
            body = (x0, ys.min() + (ys.max() - ys.min()) * 0.1, x1 - x0, (ys.max() - ys.min()) * 0.9)
            hb = head_box(am, 0.3 if quad else 0.24)
        fy = ys.max()
        bandm = am[max(0, fy - int(ch * 0.05)): fy + 1] > 100
        foot_x = float(np.nonzero(am > 100)[1].mean()) if quad else float(np.nonzero(bandm)[1].mean())
        frames[name]['poses'][pose] = {
            'body': [nb(body[0], cw), nb(body[1], ch), nb(body[2], cw), nb(body[3], ch)],
            'foot': nb(foot_x, cw),
            'head': [nb(max(0, hb[0]), cw), nb(max(0, hb[1]), ch), nb(hb[2], cw), nb(hb[3], ch)],
        }
    print(name, cw, ch)


HUMAN = ['idle', 'stepL', 'stepR', 'attack', 'hit', 'fall']
THROWER = ['idle', 'approach', 'pickup', 'windup', 'throw', 'fall']
WOLF = ['run1', 'run2', 'prep', 'jump', 'land', 'fall']
# skin, hoja, poses, cuadrúpedo, altura del reposo (px; la del caminante 0.8 es ~470)
SKINS = [
    ('amb_paciente', 'sk_paciente.png', HUMAN, False, 470),
    ('amb_paramedico', 'sk_paramedico.png', HUMAN, False, 470),
    ('amb_conductor', 'sk_conductor.png', HUMAN, False, 480),
    ('bk_soldado', 'sk_soldado.png', HUMAN, False, 470),
    ('bk_corredor', 'sk_soldado_corredor.png', HUMAN, False, 470),
    ('bk_sargento', 'sk_sargento.png', HUMAN, False, 480),
    ('bk_lobo', 'sk_lobo_mojado.png', WOLF, True, 330),
    ('cs_granjero', 'sk_granjero.png', HUMAN, False, 470),
    ('cs_granjera', 'sk_granjera.png', HUMAN, False, 470),
    ('cs_abuelo', 'sk_abuelo.png', HUMAN, False, 480),
    ('cs_perro', 'sk_perro.png', WOLF, True, 330),
    ('fm_farmaceutico', 'sk_farmaceutico.png', HUMAN, False, 470),
    ('fm_saqueador', 'sk_saqueador.png', HUMAN, False, 470),
    ('fm_cliente', 'sk_cliente.png', THROWER, False, 470),
    ('fm_vigilante', 'sk_vigilante.png', HUMAN, False, 480),
]
frames: dict = {}
for name, sheet, poses, quad, th in SKINS:
    portrait = Image.open(SRC / sheet).height > Image.open(SRC / sheet).width
    cs = cells(sheet, 3, 2) if portrait else cells(sheet, 3, 2)
    figs = list(zip(poses, cs))
    if quad:
        # Reposo del cuadrúpedo = zancada recogida (como el lobo de la 0.11).
        figs.insert(0, ('idle', figs[1][1].copy()))
    export_group(name, figs, frames, quad, th)

lines = [
    '/**',
    ' * Last Order 0.16 · poses de los infectados propios de cada misión opcional (generado por',
    ' * tools/v16_prepare_misiones.py: no editar a mano). Mismo formato que enemyFrames.ts.',
    ' */',
    "import type { EnemyFrames } from '../comun/enemyFrames';",
    '',
    f'export const SKIN_FRAMES = {json.dumps(frames, indent=2)} as const satisfies Record<string, EnemyFrames>;',
    '',
    'export type SkinId = keyof typeof SKIN_FRAMES;',
    '',
]
TS.write_text('\n'.join(lines), encoding='utf-8')

# ---------- Murciélago de conducto (sustituye al cuervo en el búnker) ----------
bat = cut(Image.open(SRC / 'sk_murcielago.png'))
bat[..., 3] = keep_main(bat[..., 3])
b = trim(bat)
k = 200 / b.width
b.resize((200, round(b.height * k)), Image.LANCZOS).save(ENE / 'bk_murcielago.png', optimize=True)

# ---------- Aliados: madre e hijo (quieto, caminando) ----------
al = cells('aliados_madre_hijo.png', 4, 1)
for rgba, name, hh in zip(al, ['madre-quieta', 'madre-camina', 'hijo-quieto', 'hijo-camina'], [420, 420, 330, 330]):
    im = trim(rgba)
    im.resize((max(1, round(im.width * hh / im.height)), hh), Image.LANCZOS).save(MIS / 'casa' / f'{name}.png', optimize=True)

# ---------- Coberturas (anchura 720: cubren la franja inferior al acercarse) ----------
COV = [
    ('cov_a.png', ['bunker/cov-sacos', 'bunker/cov-caja', 'casa/cov-sofa', 'casa/cov-mesa']),
    ('cov_b.png', ['farmacia/cov-mostrador', 'farmacia/cov-estanteria', 'ambulancia/cov-camilla', 'ambulancia/cov-barrera']),
]
for sheet, names in COV:
    for rgba, name in zip(cells(sheet, 2, 2), names):
        im = trim(rgba, pad=2)
        im.resize((640, round(im.height * 640 / im.width)), Image.LANCZOS).save(MIS / f'{name}.png', optimize=True)

# ---------- Objetos ----------
for rgba, name, w in zip(cells('objetos.png', 5, 1), ['diario', 'terminal', 'antibioticos', 'vendas', 'frasco'], [180, 200, 190, 170, 56]):
    im = trim(rgba)
    im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(MIS / 'objetos' / f'{name}.png', optimize=True)
print('ok')
