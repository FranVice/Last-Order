"""Last Order 0.13 · Bonus Track «Dead Man's Carnival»: fondo, disco, impactos, feriante y cabezas.

Origen (design/v0.13/bonus/arte/), referencias del usuario (no son sprites finales):
- fondo_vertical.png (941×1672): puesto de feria vacío con la rueda de madera estática.
  → fondo.jpg 720×1280 (9:16, solo se reduce). Se tapa la firma de la esquina inferior
  izquierda con el suelo de al lado. Sin textos ni HUD incrustados.
- El disco giratorio NO se recorta de una escena compuesta (duplicaría la rueda): se pinta
  aquí → disco.png, sectores rojo/hueso con la veta de la propia rueda del fondo, aro de
  hierro con remaches y eje. Sin anillos de puntuación: los blancos los dibuja Phaser.
- impactos.png (690×91): cuatro agujeros sobre madera y una chispa → agujero-1..4.png (alfa
  circular difuminada) y chispa.png (alfa = luminancia).
- feriante_pose_01..08.png (≈200×221, fondo negro): poses clave del feriante. Se recortan con
  rembg, se quita la franja del mostrador de abajo y se igualan escala y pivote (manos al
  borde del mostrador, centrado por la cabeza) → feriante-1..8.png.
- galeria_cabezas_v2.png (1024×1536): las cinco cabezas de feria (policía, oficinista,
  banquero, payaso, sanitario). Se recorta cada una sin su poste, rembg, y se localiza la
  diana roja de la frente → cabeza-*.png y las cajas de impacto (frente, accesorio, cabeza).

Salida: public/assets/bonus/ y src/game/data/bonus/bonusFrames.ts (cajas normalizadas 0..1).

Uso:  <venv con rembg, pillow, numpy>/python tools/v13_prepare_bonus.py
"""
from pathlib import Path
import io
import json
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from rembg import remove, new_session

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design/v0.13/bonus/arte'
OUT = ROOT / 'public/assets/bonus'
TS = ROOT / 'src/game/data/bonus/bonusFrames.ts'
OUT.mkdir(parents=True, exist_ok=True)
TS.parent.mkdir(parents=True, exist_ok=True)

W, H = 720, 1280
SESSION = new_session('isnet-general-use')


def cut(im: Image.Image) -> Image.Image:
    buf = io.BytesIO()
    im.convert('RGB').save(buf, 'PNG')
    out = Image.open(io.BytesIO(remove(buf.getvalue(), session=SESSION, post_process_mask=True))).convert('RGBA')
    return out


def keep_main(rgba: Image.Image, thresh=40) -> Image.Image:
    """Quita motas sueltas: se queda con la componente más grande del alfa (y lo que la toca)."""
    from collections import deque
    a = np.array(rgba)
    mask = a[:, :, 3] > thresh
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    best, best_n, cur = 0, 0, 0
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not lab[y, x]:
                cur += 1
                n = 0
                q = deque([(y, x)])
                lab[y, x] = cur
                while q:
                    cy, cx = q.popleft()
                    n += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = cur
                            q.append((ny, nx))
                if n > best_n:
                    best, best_n = cur, n
    keep = lab == best
    # Conserva el alfa suave del borde alrededor de la figura principal.
    grow = Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    a[:, :, 3] = np.minimum(a[:, :, 3], np.array(grow))
    return Image.fromarray(a)


def trim(rgba: Image.Image, pad=2) -> Image.Image:
    box = rgba.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox()
    if not box:
        return rgba
    l, t, r, b = box
    return rgba.crop((max(0, l - pad), max(0, t - pad), min(rgba.width, r + pad), min(rgba.height, b + pad)))


# ---------- Fondo ----------

def make_background() -> dict:
    src = Image.open(SRC / 'fondo_vertical.png').convert('RGB')
    # Firma de la esquina inferior izquierda (≈ 0..140 × 1645..1672): se tapa con el suelo de encima.
    patch = src.crop((0, 1606, 150, 1640))
    src.paste(patch, (0, 1640))
    bg = src.resize((W, H), Image.LANCZOS)
    bg.save(OUT / 'fondo.jpg', quality=84, optimize=True, progressive=True)
    k = W / src.width
    # Rueda estática del fondo (centro y radio del canto de hierro) en px del lienzo.
    wheel = {'x': round(667 * k), 'y': round(703 * k), 'r': round(222 * k)}
    return {'wheel': wheel, 'counterY': round(1000 * k)}


# ---------- Disco giratorio ----------

def make_disc(wheel: dict) -> None:
    S = 512
    src = Image.open(SRC / 'fondo_vertical.png').convert('RGB')
    cx, cy, r = 667, 703, 200
    wood = src.crop((cx - r, cy - r, cx + r, cy + r)).resize((S, S), Image.LANCZOS)
    lum = np.array(ImageOps.grayscale(wood), np.float32) / 255.0
    lum = 0.55 + 0.75 * (lum - lum.mean())
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = xx - S / 2 + 0.5, yy - S / 2 + 0.5
    rad = np.hypot(dx, dy) / (S / 2)
    ang = (np.arctan2(dy, dx) + 2 * np.pi) % (2 * np.pi)
    sectors = 12
    idx = np.floor(ang / (2 * np.pi / sectors)).astype(int) % 2
    red = np.array([142, 38, 30], np.float32)
    bone = np.array([214, 196, 160], np.float32)
    col = np.where(idx[..., None] == 0, red, bone)
    # Desgaste: manchas oscuras de la veta y bordes de sector más oscuros.
    edge = np.abs(((ang / (2 * np.pi / sectors)) % 1) - 0.5)
    col *= (0.82 + 0.18 * np.clip(edge * 6, 0, 1))[..., None]
    col *= np.clip(lum, 0.35, 1.25)[..., None]
    # Aro de hierro y remaches.
    rim = (rad > 0.9) & (rad <= 1.0)
    iron = np.array([58, 50, 44], np.float32) * np.clip(lum + 0.2, 0.5, 1.3)[..., None]
    col = np.where(rim[..., None], iron, col)
    rim_light = np.clip(1 - np.abs(rad - 0.93) * 40, 0, 1)[..., None]
    col = col + rim_light * np.array([60, 44, 30], np.float32)
    alpha = np.clip((1.0 - rad) * S / 2 + 0.5, 0, 1) * 255
    img = Image.fromarray(np.dstack([np.clip(col, 0, 255), alpha]).astype(np.uint8), 'RGBA')
    d = ImageDraw.Draw(img)
    for i in range(24):
        a = i * 2 * math.pi / 24
        px, py = S / 2 + math.cos(a) * S * 0.475, S / 2 + math.sin(a) * S * 0.475
        d.ellipse((px - 5, py - 5, px + 5, py + 5), fill=(150, 112, 70, 255), outline=(30, 22, 18, 255))
    # Eje (el centro fijo del 5 lo dibuja Phaser encima).
    d.ellipse((S / 2 - 14, S / 2 - 14, S / 2 + 14, S / 2 + 14), fill=(70, 58, 48, 255), outline=(20, 16, 14, 255), width=3)
    img.save(OUT / 'disco.png', optimize=True)


# ---------- Impactos ----------

def make_impacts() -> None:
    src = Image.open(SRC / 'impactos.png').convert('RGB')
    tiles = [(8, 0, 143, 91), (140, 0, 270, 91), (268, 0, 398, 91), (395, 0, 530, 91)]
    for i, (l, t, r, b) in enumerate(tiles, 1):
        tile = src.crop((l, t, r, b))
        w, h = tile.size
        # Centro del agujero = píxel más oscuro suavizado.
        g = np.array(ImageOps.grayscale(tile.filter(ImageFilter.GaussianBlur(4))), np.float32)
        y0, x0 = np.unravel_index(np.argmin(g), g.shape)
        R = 40
        box = (int(x0 - R), int(y0 - R), int(x0 + R), int(y0 + R))
        sq = Image.new('RGB', (2 * R, 2 * R))
        sq.paste(tile.crop(box))
        yy, xx = np.mgrid[0:2 * R, 0:2 * R]
        dist = np.hypot(xx - R, yy - R) / R
        dark = 1 - np.array(ImageOps.grayscale(sq), np.float32) / 255
        a = np.clip((1 - dist) * 2.2, 0, 1) * np.clip(0.35 + dark * 1.6, 0, 1)
        out = np.dstack([np.array(sq), (a * 255).astype(np.uint8)])
        Image.fromarray(out, 'RGBA').save(OUT / f'agujero-{i}.png', optimize=True)
    spark = src.crop((560, 0, 690, 91))
    arr = np.array(spark, np.float32)
    lum = arr.max(axis=2)
    a = np.clip((lum - 30) / 200, 0, 1) * 255
    out = np.dstack([np.clip(arr * 1.2, 0, 255), a]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(OUT / 'chispa.png', optimize=True)


# ---------- Feriante ----------

FERIANTE_H = 380  # alto del lienzo común de cada pose (px)


def make_feriante() -> dict:
    poses = []
    for i in range(1, 9):
        src = Image.open(SRC / f'feriante_pose_{i:02d}.png').convert('RGB')
        # Franja del mostrador (abajo): fuera antes de recortar.
        src = src.crop((0, 0, src.width, int(src.height * 0.9)))
        rgba = trim(keep_main(cut(src)))
        poses.append(rgba)
    # Escala común: por la altura de la figura (todas comparten encuadre en la lámina).
    ref = max(p.height for p in poses)
    k = FERIANTE_H / ref
    meta = []
    for i, p in enumerate(poses, 1):
        p = p.resize((max(1, round(p.width * k)), max(1, round(p.height * k))), Image.LANCZOS)
        # Pivote horizontal: centro de la cabeza (columna con más alfa en el 30 % superior).
        a = np.array(p.getchannel('A'), np.float32)
        top = a[: max(1, int(p.height * 0.3))]
        cols = top.sum(axis=0)
        head_x = float((cols * np.arange(len(cols))).sum() / max(1, cols.sum()))
        canvas_w = 440
        canvas = Image.new('RGBA', (canvas_w, FERIANTE_H), (0, 0, 0, 0))
        ox = round(canvas_w / 2 - head_x)
        l = max(0, -ox)
        r = min(p.width, canvas_w - ox)
        canvas.alpha_composite(p.crop((l, 0, r, p.height)), (max(0, ox), FERIANTE_H - p.height))
        canvas.save(OUT / f'feriante-{i}.png', optimize=True)
        meta.append({'w': canvas_w, 'h': FERIANTE_H})
    return {'feriante': meta}


# ---------- Cabezas ----------

HEADS = {
    # id: caja en la lámina (l, t, r, b) sin el poste; accesorio: fracción superior que ocupa.
    'policia': {'box': (8, 160, 332, 632), 'accessory': True},
    'oficinista': {'box': (378, 236, 668, 700), 'accessory': False},
    'banquero': {'box': (668, 255, 1024, 690), 'accessory': False},
    'payaso': {'box': (58, 792, 474, 1300), 'accessory': True},
    'sanitario': {'box': (552, 780, 982, 1300), 'accessory': True},
}
HEAD_H = 300


def find_dot(rgb: np.ndarray, alpha: np.ndarray):
    r, g, b = rgb[..., 0].astype(int), rgb[..., 1].astype(int), rgb[..., 2].astype(int)
    red = (r > 170) & (g < 70) & (b < 70) & (alpha > 128)
    h = red.shape[0]
    red[int(h * 0.55):] = False
    red[: int(h * 0.06)] = False  # la cruz roja del gorro del sanitario queda arriba del todo
    ys, xs = np.nonzero(red)
    if len(xs) == 0:
        return None
    # Agrupa alrededor de la mediana (la diana es la mancha roja saturada más compacta).
    mx, my = np.median(xs), np.median(ys)
    sel = (np.abs(xs - mx) < 25) & (np.abs(ys - my) < 25)
    return float(xs[sel].mean()), float(ys[sel].mean()), float(max(6, np.sqrt(sel.sum() / math.pi)))


def make_heads() -> dict:
    src = Image.open(SRC / 'galeria_cabezas_v2.png').convert('RGB')
    out = {}
    for hid, spec in HEADS.items():
        crop = src.crop(spec['box'])
        rgba = trim(keep_main(cut(crop)))
        k = HEAD_H / rgba.height
        rgba = rgba.resize((round(rgba.width * k), HEAD_H), Image.LANCZOS)
        rgba.save(OUT / f'cabeza-{hid}.png', optimize=True)
        arr = np.array(rgba)
        dot = find_dot(arr[..., :3], arr[..., 3])
        w, h = rgba.size
        out[hid] = {'w': w, 'h': h, 'dot': None if dot is None else [round(dot[0] / w, 4), round(dot[1] / h, 4), round(dot[2] / w, 4)]}
        print(hid, rgba.size, out[hid]['dot'])
    return out


def main() -> None:
    bg = make_background()
    make_disc(bg['wheel'])
    make_impacts()
    fer = make_feriante()
    heads = make_heads()
    (ROOT / 'design/v0.13/bonus/meta.json').write_text(json.dumps({'bg': bg, **fer, 'heads': heads}, indent=1), encoding='utf-8')
    print(json.dumps(bg))


if __name__ == '__main__':
    main()
