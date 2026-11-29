"""Prepara los recursos del patio a partir de las láminas de Imagenes/ (no se modifican).

Uso:  python tools/make_patio_assets.py      (solo Pillow + numpy)

- Tríptico de infectados y cuervo  -> infected-elder.png, infected-hopper.png, infected-crow.png
- Tres globos de suministros       -> balloon-smg.png (amarillo, maletín), balloon-damage.png
                                      (rojo, cilindro), balloon-ammo.png (azul, bolsa)
- Puerta entreabierta bajo la lluvia -> patio-door.jpg (720x1280, cierre de la misión)

Los fondos de estudio de las láminas son lisos: el recorte se hace por distancia
de color al fondo, relleno por inundación desde los bordes (los huecos interiores
oscuros no se pierden) y una componente conexa por figura (semilla en su centro).
"""
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, 'Imagenes')
OUT = os.path.join(ROOT, 'public', 'assets')


def matte(img: Image.Image, thresh: float, soft: float, holes: bool = False):
    rgb = np.asarray(img.convert('RGB')).astype(np.float32)
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    # Fondo = lo parecido al color de estudio Y conectado con el borde.
    near = Image.fromarray(((dist < thresh) * 255).astype(np.uint8))
    flood = near.copy()
    w, h = flood.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if flood.getpixel(seed) == 255:
            ImageDraw.floodfill(flood, seed, 128)
    background = np.asarray(flood) == 128
    if holes:
        # Huecos interiores grandes y lisos (entre las cuerdas) también son fondo.
        # Apertura morfológica: las sombras con textura no sobreviven a la erosión.
        flat = Image.fromarray(((dist < thresh * 0.7) * 255).astype(np.uint8))
        opened = flat.filter(ImageFilter.MinFilter(11)).filter(ImageFilter.MaxFilter(11))
        background |= np.asarray(opened) > 0
    fg = ~background
    # Borde suave: transición según la distancia de color en la franja del contorno.
    soft_a = np.clip((dist - thresh * 0.55) / soft, 0, 1)
    alpha = np.where(fg, 1.0, soft_a * (dist > thresh * 0.55))
    return rgb, alpha, fg


def component(fg: np.ndarray, seed, grow=9):
    """Componente conexa (sobre la máscara dilatada para unir plumas y cuerdas finas)."""
    m = Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(grow))
    sx, sy = seed
    if m.getpixel(seed) != 255:
        raise SystemExit(f'semilla fuera de la figura: {seed}')
    ImageDraw.floodfill(m, (sx, sy), 128)
    return np.asarray(m) == 128


def cut_sprite(rgb, alpha, region, target_h, name, rim=(70, 82, 96), contrast=1.1, lift=0):
    a = alpha * region
    ys, xs = np.where(a > 0.2)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    pad = 4
    y0, x0 = max(0, y0 - pad), max(0, x0 - pad)
    y1, x1 = min(a.shape[0], y1 + pad), min(a.shape[1], x1 + pad)
    a = a[y0:y1, x0:x1]
    col = rgb[y0:y1, x0:x1].copy()
    am = Image.fromarray((a * 255).astype(np.uint8))
    # Se come 1 px del contorno (halo del fondo) y se suaviza.
    am = am.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    # Contraste y luz de recorte fría: la silueta se separa del fondo nocturno.
    col = np.clip((col - 100) * contrast + 102 + lift, 0, 255)
    edge = ImageChops.subtract(am, am.filter(ImageFilter.MinFilter(7)))
    edge = np.asarray(edge.filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32) / 255
    col = col + edge[..., None] * np.array(rim, dtype=np.float32) * 0.6
    out = Image.merge('RGBA', (*Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).split(), am))
    s = target_h / out.height
    out = out.resize((max(1, round(out.width * s)), target_h), Image.LANCZOS)
    out.save(os.path.join(OUT, name), optimize=True)
    print(name, out.size)
    return out


def infected():
    img = Image.open(os.path.join(IMG, 'Tríptico de infectados y cuervo contaminado-3.png'))
    rgb, alpha, fg = matte(img, thresh=13, soft=18)
    # Semillas: centro del torso de cada figura (de izquierda a derecha).
    elder = component(fg, (240, 420))
    hopper = component(fg, (690, 360)) & ~elder
    crow = component(fg, (1250, 440)) & ~elder & ~hopper
    cut_sprite(rgb, alpha, elder, 520, 'infected-elder.png', rim=(96, 84, 70))
    cut_sprite(rgb, alpha, hopper, 480, 'infected-hopper.png', rim=(110, 150, 70))
    cut_sprite(rgb, alpha, crow, 300, 'infected-crow.png', rim=(80, 90, 120), lift=6)


def balloons():
    img = Image.open(os.path.join(IMG, 'Tres globos de suministros de supervivencia-2.png'))
    rgb, alpha, fg = matte(img, thresh=14, soft=16, holes=True)
    for name, seed in [('balloon-smg.png', (250, 230)), ('balloon-damage.png', (770, 230)), ('balloon-ammo.png', (1280, 230))]:
        region = component(fg, seed, grow=7)
        cut_sprite(rgb, alpha, region, 300, name, rim=(60, 60, 60), contrast=1.05, lift=10)


def door():
    img = Image.open(os.path.join(IMG, 'Puerta entreabierta bajo la lluvia-1.png')).convert('RGB')
    w, h = img.size
    cw = round(h * 9 / 16)
    # Encuadre vertical centrado en la puerta (x≈300 de 1051).
    x0 = max(0, min(w - cw, 300 - cw // 2 + 110))
    img = img.crop((x0, 0, x0 + cw, h)).resize((720, 1280), Image.LANCZOS)
    img.save(os.path.join(OUT, 'patio-door.jpg'), quality=82, optimize=True, progressive=True)
    print('patio-door.jpg', img.size, 'x0', x0)


if __name__ == '__main__':
    infected()
    balloons()
    door()
