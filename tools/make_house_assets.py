"""Genera los recursos de la casa rural, el patio, el jefe y las armas (v0.7).

Uso:  python tools/make_house_assets.py     (Pillow + numpy + OpenCV)

Las láminas de Imagenes/ no se modifican. Texturas reales de la lámina
«Puerta entreabierta bajo la lluvia» (piedra, madera de la puerta) se proyectan
sobre una habitación modelada con la MISMA cámara del juego (perspectiva de
src/game/systems/perspective.ts con el punto de fuga centrado), de modo que los
infectados pisan el suelo pintado. Después: luz ámbar de la lámpara, luz fría
de la ventana, desaturación, grano y viñeta.

Salidas (public/assets):
  bg-salon.jpg, bg-bedroom.jpg              fondos 720x1280
  cover-sofa.png, cover-nightstand.png,
  cover-wall.png                            coberturas en primer plano (720 de ancho)
  infected-spitter.png                      escupidor (a partir de la corredora)
  boss-linebacker.png                       jefe: jugador de fútbol americano (a partir del infectado mayor)
  fp-pistol.png, fp-shotgun.png, fp-rifle.png,
  fp-knife.png, fp-axe.png                  armas en primera persona
  pickup-rifle.png                          fusil en el suelo (perfil)
"""
import os
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, 'Imagenes')
OUT = os.path.join(ROOT, 'public', 'assets')
W, H = 720, 1280
FOCAL = 190 * 6  # px por metro a 1 m (como en config.ts)
EYE = 1.65
rng = np.random.default_rng(7)

door = np.asarray(Image.open(os.path.join(IMG, 'Puerta entreabierta bajo la lluvia-1.png')).convert('RGB')).astype(np.float32) / 255


def crop(img, x0, y0, x1, y1):
    return img[y0:y1, x0:x1].copy()


# ---------- Texturas ----------
STONE = crop(door, 425, 470, 600, 830)       # muro de piedra con hiedra junto a la ventana
STONE2 = crop(door, 40, 420, 175, 980)       # pilar de bloques grandes
WOOD = crop(door, 215, 520, 300, 960)        # tablas verticales de la puerta
FLAG = crop(door, 360, 1080, 900, 1400)      # losas mojadas


def tile(tex, w, h):
    th, tw = tex.shape[:2]
    reps_y = int(np.ceil(h / th)) + 1
    reps_x = int(np.ceil(w / tw)) + 1
    rows = []
    for j in range(reps_y):
        row = []
        for i in range(reps_x):
            t = tex
            if (i + j) % 2:
                t = t[:, ::-1]
            row.append(t)
        rows.append(np.concatenate(row, axis=1))
    return np.concatenate(rows, axis=0)[:h, :w]


def planks(w, h, n, base=(0.36, 0.25, 0.16)):
    """Tablas de madera procedurales (vetas y juntas) para suelos y techos."""
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None, :]
    board = np.floor(x * n)
    tone = 0.75 + 0.35 * np.sin(board * 12.9898) % 0.3
    grain = 0.85 + 0.15 * np.sin((x * n * 40 + np.sin(y * 9 + board) * 3) * 6.283)
    noise = rng.normal(0, 0.04, (h, w))
    joint = (np.abs((x * n) % 1 - 0.5) > 0.47).astype(np.float32)
    v = np.clip(tone * grain + noise - joint * 0.45, 0, 1.4)
    img = np.stack([v * base[0], v * base[1], v * base[2]], axis=2)
    # Juntas transversales al azar.
    for b in range(n):
        for _ in range(2):
            yy = int(rng.uniform(0, h))
            x0, x1 = int(b / n * w), int((b + 1) / n * w)
            img[max(0, yy - 1):yy + 1, x0:x1] *= 0.4
    return img.astype(np.float32)


def plaster(w, h, base=(0.42, 0.39, 0.34)):
    n = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 18)
    n = (n - n.min()) / (np.ptp(n) + 1e-6)
    fine = rng.normal(0, 0.035, (h, w))
    stains = cv2.GaussianBlur((rng.random((h, w)) > 0.9985).astype(np.float32), (0, 0), 30) * 40
    v = 0.78 + 0.25 * n + fine - np.clip(stains, 0, 0.35)
    return np.stack([v * base[0], v * base[1], v * base[2]], axis=2).astype(np.float32)


# ---------- Cámara ----------
VX, VY = 360, 610


def proj(X, Y, Z):
    return (VX + X * FOCAL / Z, VY + (EYE - Y) * FOCAL / Z)


class Canvas:
    def __init__(self):
        self.img = np.zeros((H, W, 3), np.float32)

    def quad(self, tex, pts3, shade=1.0, alpha=1.0):
        """Proyecta una textura sobre un cuadrilátero 3D (orden: sup-izq, sup-der, inf-der, inf-izq)."""
        dst = np.float32([proj(*p) for p in pts3])
        th, tw = tex.shape[:2]
        src = np.float32([[0, 0], [tw - 1, 0], [tw - 1, th - 1], [0, th - 1]])
        M = cv2.getPerspectiveTransform(src, dst)
        warped = cv2.warpPerspective(tex, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
        mask = cv2.warpPerspective(np.ones((th, tw), np.float32), M, (W, H), flags=cv2.INTER_LINEAR)
        m = (mask * alpha)[..., None]
        if callable(shade):
            warped = shade(warped)
        else:
            warped = warped * shade
        self.img = self.img * (1 - m) + warped * m

    def box(self, x0, x1, y0, y1, z0, z1, tex, shades=(1.0, 0.7, 0.55, 0.45), sides=True):
        """Caja: tapa, frente y laterales visibles según la posición respecto a la cámara."""
        top, front, side, back = shades
        tx = lambda wm, hm: cv2.resize(tex, (max(8, int(wm * 160)), max(8, int(hm * 160))))
        # Lateral (el que mira a la cámara).
        if sides:
            if x0 > 0:
                self.quad(tx(z1 - z0, y1 - y0), [(x0, y1, z1), (x0, y1, z0), (x0, y0, z0), (x0, y0, z1)], side)
            elif x1 < 0:
                self.quad(tx(z1 - z0, y1 - y0), [(x1, y1, z0), (x1, y1, z1), (x1, y0, z1), (x1, y0, z0)], side)
        if y1 < EYE:
            self.quad(tx(x1 - x0, z1 - z0), [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], top)
        self.quad(tx(x1 - x0, y1 - y0), [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], front)


def grade(img, cool=(0.82, 0.9, 1.08), warm_pts=(), cold_pts=(), dark=0.55, desat=0.35, grain=0.035):
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    light = np.full((h, w, 3), 0.0, np.float32)
    for (cx, cy, r, col, k) in warm_pts:
        d2 = ((xx - cx) ** 2 + ((yy - cy) * 0.9) ** 2) / (r * r)
        light += (np.exp(-d2) * k)[..., None] * np.array(col, np.float32)
    for (cx, cy, rx, ry, col, k) in cold_pts:
        d2 = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
        light += (np.exp(-d2) * k)[..., None] * np.array(col, np.float32)
    base = img * dark * np.array(cool, np.float32)
    out = base + img * light
    lum = out.mean(axis=2, keepdims=True)
    out = out * (1 - desat) + lum * desat
    # Viñeta y grano.
    v = 1 - 0.55 * np.clip(((xx - w / 2) / (w * 0.62)) ** 2 + ((yy - h * 0.52) / (h * 0.62)) ** 2, 0, 1)
    out *= v[..., None]
    out += rng.normal(0, grain, out.shape).astype(np.float32)
    return np.clip(out, 0, 1)


def save_jpg(arr, name):
    Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=86, optimize=True)
    print('->', name)


def window(c, x0, x1, y0, y1, z, rain=True):
    """Ventana en una pared del fondo: noche azul, lluvia en el cristal y marco."""
    tw, th = 240, 300
    glass = np.zeros((th, tw, 3), np.float32)
    g = np.linspace(0.32, 0.12, th)[:, None]
    glass[..., 0] = 0.18 * g / 0.3
    glass[..., 1] = 0.26 * g / 0.3
    glass[..., 2] = 0.42 * g / 0.3
    # Árboles oscuros al fondo.
    for i in range(14):
        cx = rng.uniform(0, tw)
        top = rng.uniform(th * 0.35, th * 0.7)
        pts = np.array([[cx, top], [cx - 30, th], [cx + 30, th]], np.int32)
        cv2.fillPoly(glass, [pts], (0.05, 0.07, 0.1))
    if rain:
        for _ in range(140):
            x = rng.uniform(0, tw)
            y = rng.uniform(0, th)
            l = rng.uniform(6, 26)
            cv2.line(glass, (int(x), int(y)), (int(x - 2), int(y + l)), (0.55, 0.65, 0.8), 1)
    glass = cv2.GaussianBlur(glass, (0, 0), 1.2)
    c.quad(glass, [(x0, y1, z), (x1, y1, z), (x1, y0, z), (x0, y0, z)], 1.0)
    frame = np.full((40, 40, 3), (0.12, 0.09, 0.07), np.float32)
    t = 0.07
    for (a, b, cc, d) in [(x0 - t, x1 + t, y1, y1 + t), (x0 - t, x1 + t, y0 - t, y0), ((x0 + x1) / 2 - t / 2, (x0 + x1) / 2 + t / 2, y0, y1)]:
        c.quad(frame, [(a, d, z - 0.01), (b, d, z - 0.01), (b, cc, z - 0.01), (a, cc, z - 0.01)], 1.0)
    for (a, b) in [(x0 - t, x0), (x1, x1 + t)]:
        c.quad(frame, [(a, y1 + t, z - 0.01), (b, y1 + t, z - 0.01), (b, y0 - t, z - 0.01), (a, y0 - t, z - 0.01)], 1.0)
    hb = (y0 + y1) / 2
    c.quad(frame, [(x0, hb + t / 2, z - 0.01), (x1, hb + t / 2, z - 0.01), (x1, hb - t / 2, z - 0.01), (x0, hb - t / 2, z - 0.01)], 1.0)


def room(c, width, depth, height, wall_tex, floor_tex, ceil_tex, near=1.2):
    hw = width / 2
    ceil = cv2.resize(ceil_tex, (int(width * 120), int((depth - near) * 120)))
    c.quad(ceil, [(-hw, height, depth), (hw, height, depth), (hw, height, near), (-hw, height, near)], 0.5)
    back = cv2.resize(tile(wall_tex, int(width * 160), int(height * 160)), (int(width * 160), int(height * 160)))
    c.quad(back, [(-hw, height, depth), (hw, height, depth), (hw, 0, depth), (-hw, 0, depth)], 0.8)
    side = tile(wall_tex, int((depth - near) * 160), int(height * 160))
    c.quad(side, [(-hw, height, near), (-hw, height, depth), (-hw, 0, depth), (-hw, 0, near)], 0.62)
    c.quad(side[:, ::-1], [(hw, height, depth), (hw, height, near), (hw, 0, near), (hw, 0, depth)], 0.62)
    floor = cv2.resize(floor_tex, (int(width * 140), int((depth - near) * 140)))
    c.quad(floor, [(-hw, 0, depth), (hw, 0, depth), (hw, 0, near), (-hw, 0, near)], 0.9)
    # Vigas del techo.
    beam = planks(60, 300, 1, (0.2, 0.13, 0.08))
    z = depth - 0.4
    while z > near + 0.3:
        c.box(-hw, hw, height - 0.22, height, z - 0.2, z, beam, shades=(0.4, 0.45, 0.35, 0.3), sides=False)
        z -= 1.5


def make_salon():
    c = Canvas()
    wall = np.clip(plaster(600, 400, (0.46, 0.4, 0.33)), 0, 1)
    room(c, 5.6, 10.0, 2.8, wall, planks(600, 900, 11), planks(400, 800, 6, (0.22, 0.15, 0.09)))
    stone = np.clip(STONE2 * 1.0, 0, 1)
    c.quad(cv2.resize(tile(stone, 900, 160), (900, 160)), [(-2.8, 0.9, 9.99), (2.8, 0.9, 9.99), (2.8, 0, 9.99), (-2.8, 0, 9.99)], 0.75)
    side = tile(stone, 1400, 160)
    c.quad(side, [(-2.79, 0.9, 1.2), (-2.79, 0.9, 10.0), (-2.79, 0, 10.0), (-2.79, 0, 1.2)], 0.6)
    c.quad(side[:, ::-1], [(2.79, 0.9, 10.0), (2.79, 0.9, 1.2), (2.79, 0, 1.2), (2.79, 0, 10.0)], 0.6)
    # Chimenea de piedra a la izquierda del fondo, con brasas.
    c.box(-2.5, -0.9, 0, 1.4, 9.3, 10.0, STONE2, shades=(0.7, 0.75, 0.6, 0.5))
    c.box(-2.6, -0.8, 1.4, 1.6, 9.2, 10.0, planks(100, 60, 2, (0.25, 0.17, 0.1)), shades=(0.7, 0.8, 0.6, 0.5))
    hearth = np.zeros((80, 120, 3), np.float32)
    hearth[...] = (0.03, 0.02, 0.02)
    for _ in range(60):
        cv2.circle(hearth, (int(rng.uniform(10, 110)), int(rng.uniform(55, 78))), int(rng.uniform(2, 6)), (1.0, rng.uniform(0.3, 0.55), 0.08), -1)
    hearth = cv2.GaussianBlur(hearth, (0, 0), 2)
    c.quad(hearth, [(-2.2, 1.0, 9.29), (-1.2, 1.0, 9.29), (-1.2, 0.05, 9.29), (-1.7 - 0.5, 0.05, 9.29)], 1.0)
    # Puerta de la cocina (por donde entran) a la derecha del fondo: hueco oscuro.
    dark = np.full((80, 40, 3), (0.02, 0.02, 0.025), np.float32)
    c.quad(dark, [(0.9, 2.1, 9.99), (1.9, 2.1, 9.99), (1.9, 0, 9.99), (0.9, 0, 9.99)], 1.0)
    frame = planks(40, 200, 1, (0.2, 0.13, 0.08))
    c.box(0.78, 0.9, 0, 2.2, 9.85, 10.0, frame, sides=False)
    c.box(1.9, 2.02, 0, 2.2, 9.85, 10.0, frame, sides=False)
    c.box(0.78, 2.02, 2.1, 2.22, 9.85, 10.0, frame, sides=False)
    # Ventana en la pared izquierda (luz fría): se simula en el fondo, cerca de la esquina.
    window(c, -0.4, 0.45, 1.05, 2.0, 9.98)
    # Cuadro torcido y estantería.
    pic = np.full((60, 80, 3), (0.16, 0.12, 0.08), np.float32)
    pic[8:52, 8:72] = (0.22, 0.24, 0.2)
    c.quad(pic, [(-1.9, 2.3, 9.28), (-1.3, 2.32, 9.28), (-1.3, 1.85, 9.28), (-1.9, 1.83, 9.28)], 0.9)
    shelf = planks(200, 60, 3, (0.27, 0.18, 0.1))
    c.box(2.1, 2.8, 0, 1.9, 6.0, 7.6, shelf, shades=(0.6, 0.55, 0.45, 0.4))
    for k in range(4):
        c.box(2.08, 2.8, 0.35 + k * 0.42, 0.39 + k * 0.42, 5.95, 7.6, shelf, shades=(0.7, 0.6, 0.5, 0.4))
    # Mesa con mantel y sillas (como la de la lámina), a la derecha media.
    cloth = np.full((60, 80, 3), (0.62, 0.58, 0.5), np.float32) + rng.normal(0, 0.03, (60, 80, 3)).astype(np.float32)
    c.box(0.7, 1.9, 0.72, 0.78, 7.2, 8.4, cloth, shades=(0.85, 0.7, 0.55, 0.5))
    leg = planks(20, 80, 1, (0.2, 0.13, 0.08))
    for (lx, lz) in [(0.75, 7.25), (1.8, 7.25), (0.75, 8.3), (1.8, 8.3)]:
        c.box(lx, lx + 0.07, 0, 0.72, lz, lz + 0.07, leg, shades=(0.5, 0.5, 0.4, 0.3))
    c.box(0.6, 1.95, 0.4, 0.74, 7.15, 7.2, cloth, shades=(0.8, 0.62, 0.5, 0.45), sides=False)
    for (cx, cz) in [(0.5, 7.7), (2.05, 7.6)]:
        c.box(cx - 0.2, cx + 0.2, 0.42, 0.47, cz - 0.2, cz + 0.2, leg, shades=(0.5, 0.45, 0.35, 0.3))
        c.box(cx - 0.2, cx + 0.2, 0.47, 1.0, cz + 0.16, cz + 0.2, leg, shades=(0.5, 0.45, 0.35, 0.3))
    # Sillón volcado a la izquierda media.
    fabric = np.full((80, 120, 3), (0.24, 0.13, 0.1), np.float32) + rng.normal(0, 0.03, (80, 120, 3)).astype(np.float32)
    c.box(-2.6, -1.6, 0, 0.5, 6.4, 7.4, fabric, shades=(0.7, 0.6, 0.5, 0.4))
    c.box(-2.6, -2.3, 0.5, 1.0, 6.4, 7.4, fabric, shades=(0.7, 0.6, 0.5, 0.4))
    # Alfombra.
    rug = np.full((120, 200, 3), (0.28, 0.12, 0.08), np.float32)
    cv2.rectangle(rug, (8, 8), (192, 112), (0.42, 0.3, 0.15), 3)
    rug += rng.normal(0, 0.03, rug.shape).astype(np.float32)
    c.quad(rug, [(-1.2, 0.005, 8.6), (1.0, 0.005, 8.6), (1.0, 0.005, 4.8), (-1.2, 0.005, 4.8)], 0.85, alpha=0.9)
    # Lámpara colgante (bombilla ámbar) en el centro.
    lx, ly = proj(-0.2, 2.25, 6.2)
    top = proj(-0.2, 2.8, 6.2)
    img = c.img
    cv2.line(img, (int(top[0]), int(top[1])), (int(lx), int(ly)), (0.05, 0.04, 0.03), 2)
    cv2.ellipse(img, (int(lx), int(ly) + 6), (30, 14), 0, 180, 360, (0.12, 0.09, 0.06), -1)
    cv2.circle(img, (int(lx), int(ly) + 10), 7, (1.0, 0.85, 0.55), -1)
    out = grade(img, warm_pts=[(lx, ly + 260, 520, (1.0, 0.62, 0.3), 1.25), (lx, ly + 10, 90, (1.0, 0.8, 0.5), 2.2), (proj(-1.7, 0.4, 9.3)[0], proj(-1.7, 0.4, 9.3)[1], 160, (1.0, 0.45, 0.15), 1.0)],
                cold_pts=[(proj(0.0, 1.5, 9.9)[0], proj(0.0, 1.5, 9.9)[1], 120, 160, (0.45, 0.6, 1.0), 0.8), (380, 900, 260, 120, (0.4, 0.55, 0.9), 0.25)], dark=0.5)
    # Brasas: brillo puntual.
    out = np.clip(out, 0, 1)
    save_jpg(out, 'bg-salon.jpg')


def make_bedroom():
    c = Canvas()
    wall = np.clip(plaster(600, 400, (0.4, 0.38, 0.35)), 0, 1)
    # Zócalo de piedra en la parte baja.
    room(c, 5.0, 9.2, 2.6, wall, planks(600, 900, 8, (0.3, 0.21, 0.13)), planks(400, 800, 5, (0.2, 0.14, 0.09)))
    stone = np.clip(STONE * 0.95, 0, 1)
    c.quad(cv2.resize(stone, (800, 120)), [(-2.5, 0.75, 9.19), (2.5, 0.75, 9.19), (2.5, 0, 9.19), (-2.5, 0, 9.19)], 0.7)
    # Ventana al fondo a la derecha (luz fría, lluvia).
    window(c, 0.9, 1.9, 1.0, 2.05, 9.18)
    # Cama contra la pared del fondo, centrada: el cadáver aparece tumbado aquí (6,2 m).
    wood = planks(200, 120, 3, (0.26, 0.17, 0.1))
    sheet = np.clip(np.full((200, 160, 3), (0.62, 0.6, 0.56), np.float32) + rng.normal(0, 0.04, (200, 160, 3)).astype(np.float32), 0, 1)
    # Arrugas y manchas.
    for _ in range(26):
        p0 = (int(rng.uniform(0, 160)), int(rng.uniform(0, 200)))
        cv2.line(sheet, p0, (p0[0] + int(rng.uniform(-50, 50)), p0[1] + int(rng.uniform(-30, 30))), (0.45, 0.43, 0.4), 3)
    for _ in range(5):
        cv2.circle(sheet, (int(rng.uniform(20, 140)), int(rng.uniform(40, 180))), int(rng.uniform(8, 22)), (0.32, 0.12, 0.1), -1)
    sheet = cv2.GaussianBlur(sheet, (0, 0), 1.5)
    c.box(-1.0, 1.0, 0.0, 1.45, 9.0, 9.17, wood, shades=(0.6, 0.7, 0.5, 0.4), sides=False)  # cabecero
    c.box(-0.95, 0.95, 0.0, 0.38, 5.6, 9.05, wood, shades=(0.6, 0.65, 0.5, 0.4))
    c.box(-0.95, 0.95, 0.38, 0.6, 5.6, 9.0, sheet, shades=(0.9, 0.7, 0.55, 0.45))
    c.box(-0.7, -0.05, 0.6, 0.75, 8.3, 8.9, sheet, shades=(0.95, 0.75, 0.6, 0.5))
    c.box(0.05, 0.7, 0.6, 0.75, 8.3, 8.9, sheet, shades=(0.95, 0.75, 0.6, 0.5))
    c.box(-1.0, 1.0, 0, 0.75, 5.5, 5.62, wood, shades=(0.6, 0.75, 0.5, 0.4), sides=False)  # piecero
    # Mesilla junto a la cama con lámpara (luz ámbar tenue).
    c.box(-1.8, -1.25, 0, 0.6, 8.5, 9.1, wood, shades=(0.6, 0.6, 0.5, 0.4))
    lx, ly = proj(-1.52, 0.95, 8.8)
    img = c.img
    cv2.ellipse(img, (int(lx), int(ly)), (26, 18), 0, 0, 360, (0.7, 0.5, 0.3), -1)
    cv2.rectangle(img, (int(lx) - 3, int(ly) + 14), (int(lx) + 3, int(ly) + 38), (0.1, 0.08, 0.06), -1)
    # Armario a la izquierda.
    c.box(-2.5, -1.9, 0, 2.1, 6.2, 7.8, planks(200, 300, 4, (0.24, 0.16, 0.1)), shades=(0.6, 0.6, 0.5, 0.4))
    # Puerta a la derecha (entreabierta, luz del pasillo).
    hall = np.full((80, 40, 3), (0.12, 0.08, 0.05), np.float32)
    c.quad(hall, [(2.49, 2.05, 5.8), (2.49, 2.05, 6.8), (2.49, 0, 6.8), (2.49, 0, 5.8)], 1.0)
    out = grade(c.img, warm_pts=[(lx, ly, 70, (1.0, 0.72, 0.4), 2.4), (lx + 40, ly + 160, 360, (1.0, 0.6, 0.3), 0.9), (proj(2.4, 1.0, 6.3)[0], proj(2.4, 1.0, 6.3)[1], 160, (1.0, 0.6, 0.3), 0.7)],
                cold_pts=[(proj(1.4, 1.5, 9.1)[0], proj(1.4, 1.5, 9.1)[1], 110, 150, (0.45, 0.6, 1.0), 0.9), (430, 860, 240, 170, (0.4, 0.55, 0.95), 0.45)], dark=0.5)
    save_jpg(out, 'bg-bedroom.jpg')


# ---------- Coberturas en primer plano ----------

def to_rgba(arr, alpha):
    a = np.clip(alpha, 0, 1)
    return Image.fromarray(np.dstack([(np.clip(arr, 0, 1) * 255).astype(np.uint8), (a * 255).astype(np.uint8)]), 'RGBA')


def make_cover_wall():
    """Murete de piedra del patio (piedra de la lámina), con remate y musgo."""
    w, h = 720, 230
    tex = tile(np.clip(STONE2 * 1.1, 0, 1), w, h)
    tex = cv2.resize(tex, (w, h))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    top = 26 + 8 * np.sin(xx / 60) + 5 * np.sin(xx / 17)
    alpha = (yy > top).astype(np.float32)
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.2)
    shade = 0.55 + 0.45 * np.clip((yy - top) / 50, 0, 1) * (1 - 0.5 * (yy / h))
    light = np.exp(-((yy - top - 8) ** 2) / 60)[..., None] * np.array([0.18, 0.2, 0.26], np.float32)
    moss = (cv2.GaussianBlur(rng.random((h, w)).astype(np.float32), (0, 0), 6) > 0.53) * (yy < top + 40)
    tex = tex * shade[..., None] * np.array([0.82, 0.88, 1.0], np.float32) + light
    tex[moss] = tex[moss] * 0.6 + np.array([0.12, 0.17, 0.08], np.float32)
    to_rgba(tex * 0.85, alpha).save(os.path.join(OUT, 'cover-wall.png'))
    print('-> cover-wall.png')


def make_cover_sofa():
    """Respaldo de un sofá volcado (tela granate gastada y madera)."""
    w, h = 720, 240
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    base = np.zeros((h, w, 3), np.float32)
    base[...] = (0.3, 0.12, 0.09)
    n = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 3) * 0.06
    weave = 0.04 * np.sin(xx * 1.7) * np.sin(yy * 1.9)
    cushions = 0.12 * np.cos((xx / w) * 6.283 * 1.5) ** 2
    v = 0.75 + n + weave + cushions
    top = 22 + 10 * np.abs(np.sin(xx / w * np.pi * 3))
    shade = np.clip((yy - top) / 70, 0, 1)
    tex = base * (v * (0.55 + 0.45 * shade))[..., None]
    tex += np.exp(-((yy - top - 6) ** 2) / 50)[..., None] * np.array([0.16, 0.1, 0.06], np.float32)
    # Botones y costuras.
    for i in range(1, 6):
        cx = i * w / 6
        cv2.circle(tex, (int(cx), 110), 6, (0.12, 0.05, 0.04), -1)
        cv2.line(tex, (int(cx), int(top[0, int(cx)]) + 10), (int(cx), h), (0.16, 0.06, 0.05), 2)
    # Patas de madera al aire (está volcado) en los extremos.
    alpha = (yy > top).astype(np.float32)
    for x0 in (30, w - 80):
        cv2.rectangle(tex, (x0, 0), (x0 + 50, 40), (0.2, 0.13, 0.08), -1)
        alpha[0:40, x0:x0 + 50] = 1
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.0)
    to_rgba(tex, alpha).save(os.path.join(OUT, 'cover-sofa.png'))
    print('-> cover-sofa.png')


def make_cover_nightstand():
    """Mesita de noche de madera con cajón, vista muy de cerca (tapa la parte baja)."""
    w, h = 720, 250
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    tex = cv2.resize(planks(720, 250, 1, (0.3, 0.2, 0.12)).transpose(1, 0, 2), (w, h))
    tex = np.clip(cv2.resize(planks(250, 720, 5, (0.3, 0.2, 0.12)), (w, h)), 0, 1)
    alpha = np.zeros((h, w), np.float32)
    left, right = 60, 660
    alpha[:, left:right] = 1
    # Tapa con canto iluminado.
    tex[0:26, left - 20:right + 20] = tex[0:26, left - 20:right + 20] * 1.25
    alpha[0:26, left - 20:right + 20] = 1
    tex[22:28, left - 20:right + 20] *= 0.4
    # Cajón y tirador.
    cv2.rectangle(tex, (left + 30, 50), (right - 30, 150), (0.13, 0.08, 0.05), 3)
    cv2.circle(tex, ((left + right) // 2, 100), 12, (0.55, 0.45, 0.28), -1)
    cv2.circle(tex, ((left + right) // 2 - 3, 97), 4, (0.85, 0.75, 0.5), -1)
    # Objetos encima: vaso y libro (siluetas).
    cv2.rectangle(tex, (140, 0), (260, 10), (0.25, 0.1, 0.08), -1)
    shade = 0.6 + 0.4 * (1 - yy / h)
    tex = tex * shade[..., None] * np.array([1.0, 0.95, 0.92], np.float32)
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.0)
    to_rgba(tex, alpha).save(os.path.join(OUT, 'cover-nightstand.png'))
    print('-> cover-nightstand.png')


# ---------- Volumen ----------

def sphere_shade(size, box, base, light=(-0.5, -0.7, 0.55), spec=0.35, power=18):
    """Elipse con sombreado esférico (difuso + brillo) como capa RGB + alfa."""
    w, h = size
    x0, y0, x1, y1 = box
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx - (x0 + x1) / 2) / ((x1 - x0) / 2)
    ny = (yy - (y0 + y1) / 2) / ((y1 - y0) / 2)
    r2 = nx ** 2 + ny ** 2
    inside = r2 <= 1
    nz = np.sqrt(np.clip(1 - r2, 0, 1))
    L = np.array(light, np.float32)
    L /= np.linalg.norm(L)
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    Hh = L + np.array([0, 0, 1], np.float32)
    Hh /= np.linalg.norm(Hh)
    sp = np.clip(nx * Hh[0] + ny * Hh[1] + nz * Hh[2], 0, 1) ** power
    col = np.array(base, np.float32)[None, None, :] * (0.25 + 0.85 * diff)[..., None] + sp[..., None] * spec
    alpha = np.clip((1 - r2) * 30, 0, 1) * inside
    return col.astype(np.float32), alpha.astype(np.float32)


def comp(dst_rgb, dst_a, rgb, a):
    a3 = a[..., None]
    return dst_rgb * (1 - a3) + rgb * a3, np.maximum(dst_a, a)


def bevel(rgb, al, strength=0.55):
    """Relieve: luz en los bordes de arriba-izquierda y sombra abajo-derecha."""
    a = cv2.GaussianBlur(al.astype(np.float32), (0, 0), 3)
    gx = cv2.Sobel(a, cv2.CV_32F, 1, 0, ksize=5)
    gy = cv2.Sobel(a, cv2.CV_32F, 0, 1, ksize=5)
    edge = gx * 0.6 + gy * 0.8
    edge = edge / (np.abs(edge).max() + 1e-6)
    out = rgb + (edge * strength)[..., None] * np.array([0.6, 0.62, 0.66], np.float32)
    dist = cv2.distanceTransform((al > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    rim = np.clip(1 - dist / 6, 0, 1) * (al > 0.5)
    return np.clip(out * (1 - 0.35 * rim[..., None]), 0, 1)


# ---------- Escupidor y jefe ----------

def load_rgba(name):
    im = Image.open(os.path.join(OUT, name)).convert('RGBA')
    return np.asarray(im).astype(np.float32) / 255


def make_spitter():
    a = load_rgba('infected-runner.png')
    rgb, al = a[..., :3], a[..., 3]
    h, w = al.shape
    lum = rgb.mean(axis=2, keepdims=True)
    sick = rgb * np.array([0.82, 1.0, 0.7], np.float32) + lum * np.array([0.0, 0.08, 0.0], np.float32)
    out = np.clip(sick, 0, 1)
    img = (out * 255).astype(np.uint8)
    pil = Image.fromarray(np.dstack([img, (al * 255).astype(np.uint8)]), 'RGBA')
    glow = Image.new('RGBA', pil.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(glow)
    # Bolsas de ácido en cuello y pecho (brillan) y babas verdes desde la boca.
    for (cx, cy, r) in [(186, 104, 13), (204, 118, 10), (172, 126, 9), (196, 140, 8)]:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(170, 255, 70, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(5))
    pil = Image.alpha_composite(pil, glow)
    d = ImageDraw.Draw(pil)
    for (cx, cy, r) in [(186, 104, 7), (204, 118, 5), (172, 126, 5), (196, 140, 4)]:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(215, 255, 120, 255))
    for k in range(3):
        x0 = 196 + k * 5
        d.line([(x0, 84), (x0 - 2 + k, 110 + k * 14), (x0 - 4 + k, 128 + k * 18)], fill=(150, 230, 60, 230), width=3)
    # Mantener el recorte original (sin salirse de la silueta salvo las babas).
    pil.save(os.path.join(OUT, 'infected-spitter.png'))
    print('-> infected-spitter.png')


def make_boss():
    """El Defensa: a partir del infectado mayor, más ancho, con hombreras,
    camiseta granate con dorsal 54, pantalón claro y casco con rejilla."""
    src = Image.open(os.path.join(OUT, 'infected-elder.png')).convert('RGBA')
    sw, sh = src.size
    W2 = int(sw * 1.22)
    base = src.resize((W2, sh), Image.LANCZOS)
    a = np.asarray(base).astype(np.float32) / 255
    rgb, al = a[..., :3].copy(), a[..., 3].copy()
    h, w = al.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    lum = rgb.mean(axis=2)
    # Camiseta (torso y brazos superiores).
    jersey = (yy > 62) & (yy < 300) & (al > 0.3)
    red = np.stack([lum * 1.9 * 0.62, lum * 1.9 * 0.12, lum * 1.9 * 0.1], axis=2)
    rgb[jersey] = np.clip(red[jersey] + 0.05, 0, 1)
    # Pantalón claro (gris plata sucio).
    pants = (yy >= 300) & (yy < 455) & (al > 0.3)
    pale = np.stack([lum * 1.6 * 0.72, lum * 1.6 * 0.7, lum * 1.6 * 0.66], axis=2) + 0.12
    rgb[pants] = np.clip(pale[pants] * 0.8 + rgb[pants] * 0.2, 0, 1)
    pil = Image.fromarray(np.dstack([(np.clip(rgb, 0, 1) * 255).astype(np.uint8), (al * 255).astype(np.uint8)]), 'RGBA')
    # Lienzo con margen arriba y a los lados para hombreras y casco.
    pad = 40
    canvas = Image.new('RGBA', (w + pad * 2, h + 30), (0, 0, 0, 0))
    canvas.paste(pil, (pad, 30), pil)
    d = ImageDraw.Draw(canvas)
    cx_head = pad + int(w * 0.72)
    cy_head = 30 + 52
    # Hombreras: dos jorobas granates con volumen (sobre los hombros).
    cw, ch = canvas.size
    layer_rgb = np.zeros((ch, cw, 3), np.float32)
    layer_a = np.zeros((ch, cw), np.float32)
    for box in [(pad + 2, 30 + 58, pad + int(w * 0.54), 30 + 140), (pad + int(w * 0.46), 30 + 58, pad + w - 2, 30 + 140)]:
        col, a = sphere_shade((cw, ch), box, (0.4, 0.07, 0.06), spec=0.18)
        layer_rgb, layer_a = comp(layer_rgb, layer_a, col, a)
    noise = cv2.GaussianBlur(rng.normal(0, 1, (ch, cw)).astype(np.float32), (0, 0), 1.2) * 0.04
    layer_rgb = np.clip(layer_rgb + noise[..., None], 0, 1)
    canvas = Image.alpha_composite(canvas, to_rgba(layer_rgb, layer_a))
    d = ImageDraw.Draw(canvas)
    # Franjas blancas en las mangas y dorsal.
    d.rectangle((pad + 10, 30 + 160, pad + 46, 30 + 170), fill=(190, 184, 172, 200))
    d.rectangle((pad + w - 52, 30 + 160, pad + w - 14, 30 + 170), fill=(190, 184, 172, 200))
    try:
        font = ImageFont.truetype('arialbd.ttf', 78)
    except OSError:
        font = ImageFont.load_default()
    num = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(num).text((pad + int(w * 0.26), 30 + 150), '54', font=font, fill=(200, 194, 182, 215), stroke_width=4, stroke_fill=(30, 10, 8, 255))
    # Desgaste del número.
    n = np.asarray(num).astype(np.float32)
    worn = rng.random(n.shape[:2]) > 0.18
    n[..., 3] *= worn
    num = Image.fromarray(n.astype(np.uint8), 'RGBA').filter(ImageFilter.GaussianBlur(0.6))
    canvas = Image.alpha_composite(canvas, num)
    d = ImageDraw.Draw(canvas)
    # Casco: carcasa granate oscuro con volumen, franja central y brillo.
    r = 60
    cw, ch = canvas.size
    col, a = sphere_shade((cw, ch), (cx_head - r, cy_head - r - 8, cx_head + r, cy_head + r - 8), (0.34, 0.06, 0.05), spec=0.5, power=26)
    gy, gx = np.mgrid[0:ch, 0:cw]
    stripe = (np.abs(gx - cx_head - 2) < 6) & (a > 0.5) & (gy < cy_head + 6)
    col[stripe] = col[stripe] * 0.3 + np.array([0.62, 0.6, 0.56], np.float32) * 0.7
    canvas = Image.alpha_composite(canvas, to_rgba(col, a))
    d = ImageDraw.Draw(canvas)
    # Rejilla: hueco oscuro de la cara y barras.
    fx0, fx1, fy0, fy1 = cx_head - 30, cx_head + r + 6, cy_head - 2, cy_head + 52
    d.rounded_rectangle((fx0, fy0, fx1, fy1), 14, fill=(46, 38, 32, 255))
    # Ojos blancos tras la rejilla.
    d.ellipse((fx0 + 22, fy0 + 12, fx0 + 34, fy0 + 20), fill=(220, 225, 210, 255))
    d.ellipse((fx0 + 50, fy0 + 12, fx0 + 62, fy0 + 20), fill=(220, 225, 210, 255))
    d.line([(fx0 + 30, fy0 + 36), (fx0 + 58, fy0 + 38)], fill=(120, 30, 26, 255), width=4)
    for k in range(3):
        y = fy0 + 8 + k * 16
        d.line([(fx0 - 6, y + 2), (fx1 + 4, y + 2)], fill=(20, 20, 20, 255), width=5)
        d.line([(fx0 - 6, y), (fx1 + 4, y)], fill=(128, 128, 124, 255), width=4)
    for x in (fx0 + 12, fx1 - 14):
        d.line([(x + 2, fy0 - 4), (x + 2, fy1 + 2)], fill=(20, 20, 20, 255), width=5)
        d.line([(x, fy0 - 4), (x, fy1 + 2)], fill=(128, 128, 124, 255), width=4)
    d.ellipse((cx_head - r + 18, cy_head - 2, cx_head - r + 34, cy_head + 14), fill=(20, 18, 16, 255))
    d.line([(cx_head - 10, fy1), (cx_head + 30, fy1 + 14)], fill=(30, 30, 28, 255), width=4)
    out = canvas.filter(ImageFilter.GaussianBlur(0.4))
    # Suciedad y sangre.
    o = np.asarray(out).astype(np.float32)
    dirt = cv2.GaussianBlur(rng.random(o.shape[:2]).astype(np.float32), (0, 0), 4)
    o[..., :3] *= (0.82 + 0.25 * dirt)[..., None]
    out = Image.fromarray(np.clip(o, 0, 255).astype(np.uint8), 'RGBA')
    bb = out.getbbox()
    out = out.crop(bb)
    out = out.resize((int(out.width * 520 / out.height), 520), Image.LANCZOS)
    out.save(os.path.join(OUT, 'boss-linebacker.png'))
    print('-> boss-linebacker.png', out.size)


# ---------- Armas en primera persona ----------

def metal(w, h, base=(0.2, 0.21, 0.23), dir_light=(1, 0)):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    g = 0.7 + 0.5 * (xx / w if dir_light[0] else yy / h)
    n = rng.normal(0, 0.03, (h, w))
    v = g + n
    return np.stack([v * base[0], v * base[1], v * base[2]], axis=2)


def poly_layer(size, polys):
    """Dibuja polígonos rellenos con textura: [(puntos, textura RGB float, sombreado)]."""
    w, h = size
    rgb = np.zeros((h, w, 3), np.float32)
    al = np.zeros((h, w), np.float32)
    for pts, tex, edge in polys:
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
        mf = m.astype(np.float32) / 255
        t = cv2.resize(tex, (w, h)) if tex.shape[:2] != (h, w) else tex
        rgb = rgb * (1 - mf[..., None]) + t * mf[..., None]
        al = np.maximum(al, mf)
        if edge:
            cv2.polylines(rgb, [np.array(pts, np.int32)], True, edge, 2, cv2.LINE_AA)
    return rgb, al


def glove(w, h):
    return metal(w, h, (0.09, 0.08, 0.075))


def fingers(rgb, al, x0, x1, y, n=4, r=None):
    """Dedos de guante envolviendo la empuñadura (bultos con volumen)."""
    h, w = al.shape
    step = (x1 - x0) / n
    r = r or step * 0.55
    for k in range(n):
        cx = x0 + step * (k + 0.5)
        col, a = sphere_shade((w, h), (cx - step * 0.52, y - r * 0.75, cx + step * 0.52, y + r * 0.75), (0.13, 0.12, 0.11), spec=0.12)
        rgb, al = comp(rgb, al, col, a)
    return rgb, al


def save_weapon(rgb, al, name, angle=-10):
    rgb = bevel(rgb, al)
    im = to_rgba(rgb, cv2.GaussianBlur(al, (0, 0), 0.7))
    im = im.rotate(angle, resample=Image.BICUBIC, expand=True)
    im = im.crop(im.getbbox())
    im.save(os.path.join(OUT, name))
    print('->', name, im.size)


def make_pistol():
    w, h = 300, 520
    gm = metal(w, h, (0.16, 0.17, 0.19))
    slide_top = metal(w, h, (0.24, 0.25, 0.27), (0, 1))
    polys = [
        # Mano (guante) envolviendo la empuñadura.
        ([(40, 520), (52, 380), (90, 330), (220, 330), (262, 380), (270, 520)], glove(w, h), (0.03, 0.03, 0.03)),
        # Corredera vista desde atrás y arriba (se estrecha hacia la boca).
        ([(118, 40), (182, 40), (214, 360), (86, 360)], gm, (0.05, 0.05, 0.06)),
        ([(126, 40), (174, 40), (196, 330), (104, 330)], slide_top, None),
    ]
    rgb, al = poly_layer((w, h), polys)
    # Estrías traseras y miras.
    for k in range(7):
        y = 280 + k * 9
        cv2.line(rgb, (96 + k, y), (204 - k, y), (0.06, 0.06, 0.07), 2)
    cv2.rectangle(rgb, (100, 346), (126, 372), (0.07, 0.07, 0.08), -1)
    cv2.rectangle(rgb, (174, 346), (200, 372), (0.07, 0.07, 0.08), -1)
    al[346:372, 100:126] = 1
    al[346:372, 174:200] = 1
    cv2.circle(rgb, (113, 352), 3, (0.9, 0.9, 0.85), -1)
    cv2.circle(rgb, (187, 352), 3, (0.9, 0.9, 0.85), -1)
    cv2.rectangle(rgb, (144, 30), (156, 46), (0.08, 0.08, 0.09), -1)
    al[30:46, 144:156] = 1
    cv2.circle(rgb, (150, 36), 3, (0.95, 0.95, 0.9), -1)
    rgb, al = fingers(rgb, al, 52, 262, 350, 4)
    rgb, al = fingers(rgb, al, 70, 250, 410, 4)
    save_weapon(rgb, al, 'fp-pistol.png', -9)


def make_shotgun():
    w, h = 320, 720
    gm = metal(w, h, (0.14, 0.15, 0.17))
    wood = cv2.resize(planks(80, 400, 2, (0.38, 0.22, 0.12)), (w, h))
    polys = [
        ([(30, 720), (60, 560), (250, 560), (300, 720)], cv2.resize(planks(200, 200, 3, (0.32, 0.19, 0.1)), (w, h)), (0.06, 0.04, 0.02)),
        ([(136, 20), (176, 20), (206, 580), (110, 580)], gm, (0.04, 0.04, 0.05)),
        ([(144, 20), (168, 20), (178, 560), (134, 560)], metal(w, h, (0.24, 0.25, 0.27), (0, 1)), None),
        # Guardamanos de madera con la mano izquierda.
        ([(118, 220), (196, 220), (214, 420), (100, 420)], wood, (0.08, 0.05, 0.03)),
        ([(80, 300), (120, 260), (210, 262), (240, 320), (226, 380), (90, 380)], glove(w, h), (0.03, 0.03, 0.03)),
        ([(60, 720), (80, 600), (130, 560), (240, 560), (280, 620), (290, 720)], glove(w, h), (0.03, 0.03, 0.03)),
    ]
    rgb, al = poly_layer((w, h), polys)
    cv2.circle(rgb, (156, 26), 4, (0.95, 0.9, 0.7), -1)
    rgb, al = fingers(rgb, al, 86, 236, 300, 4)
    rgb, al = fingers(rgb, al, 80, 280, 590, 4)
    save_weapon(rgb, al, 'fp-shotgun.png', -11)


def make_rifle():
    w, h = 340, 740
    gm = metal(w, h, (0.11, 0.12, 0.13))
    polys = [
        # Culata y receptor abajo.
        ([(40, 740), (70, 540), (270, 540), (300, 740)], gm, (0.03, 0.03, 0.03)),
        # Guardamanos con raíles.
        ([(124, 120), (216, 120), (236, 560), (104, 560)], metal(w, h, (0.13, 0.14, 0.15)), (0.03, 0.03, 0.04)),
        ([(150, 20), (190, 20), (194, 130), (146, 130)], gm, (0.03, 0.03, 0.03)),
        # Mira de punto rojo.
        ([(130, 400), (210, 400), (214, 500), (126, 500)], metal(w, h, (0.08, 0.08, 0.09)), (0.02, 0.02, 0.02)),
        # Mano izquierda en el guardamanos y derecha abajo.
        ([(70, 330), (110, 280), (230, 282), (268, 340), (250, 400), (84, 400)], glove(w, h), (0.03, 0.03, 0.03)),
        ([(60, 740), (84, 620), (140, 580), (250, 580), (290, 640), (300, 740)], glove(w, h), (0.03, 0.03, 0.03)),
    ]
    rgb, al = poly_layer((w, h), polys)
    for k in range(10):
        y = 140 + k * 14
        cv2.line(rgb, (128, y), (212, y), (0.05, 0.05, 0.06), 2)
    cv2.ellipse(rgb, (170, 430), (26, 18), 0, 0, 360, (0.3, 0.05, 0.05), -1)
    cv2.circle(rgb, (170, 428), 4, (1.0, 0.25, 0.2), -1)
    rgb, al = fingers(rgb, al, 76, 264, 318, 4)
    rgb, al = fingers(rgb, al, 86, 290, 610, 4)
    save_weapon(rgb, al, 'fp-rifle.png', -11)


def make_knife():
    w, h = 160, 460
    blade = metal(w, h, (0.55, 0.57, 0.6))
    polys = [
        ([(80, 10), (112, 120), (110, 280), (52, 280), (54, 140)], blade, (0.2, 0.2, 0.22)),
        ([(40, 280), (122, 280), (122, 296), (40, 296)], metal(w, h, (0.15, 0.15, 0.16)), None),
        ([(54, 296), (108, 296), (112, 450), (50, 450)], metal(w, h, (0.1, 0.08, 0.07)), (0.03, 0.03, 0.03)),
    ]
    rgb, al = poly_layer((w, h), polys)
    cv2.line(rgb, (82, 30), (100, 270), (0.85, 0.87, 0.9), 2)
    save_weapon(rgb, al, 'fp-knife.png', 0)


def make_axe():
    w, h = 300, 620
    wood = cv2.resize(planks(40, 400, 1, (0.4, 0.25, 0.13)), (w, h))
    steel = metal(w, h, (0.32, 0.33, 0.35))
    polys = [
        ([(138, 60), (166, 60), (172, 610), (132, 610)], wood, (0.1, 0.06, 0.03)),
        ([(120, 40), (176, 40), (176, 150), (120, 150)], steel, (0.06, 0.06, 0.07)),
        ([(176, 40), (270, 8), (290, 100), (268, 190), (176, 150)], steel, (0.06, 0.06, 0.07)),
        ([(120, 60), (80, 70), (80, 130), (120, 140)], steel, (0.06, 0.06, 0.07)),
    ]
    rgb, al = poly_layer((w, h), polys)
    cv2.line(rgb, (272, 14), (288, 100), (0.85, 0.85, 0.82), 3)
    cv2.line(rgb, (288, 100), (268, 186), (0.85, 0.85, 0.82), 3)
    save_weapon(rgb, al, 'fp-axe.png', 0)


def make_pickup_rifle():
    w, h = 640, 220
    gm = metal(w, h, (0.13, 0.14, 0.15), (0, 1))
    polys = [
        ([(10, 70), (150, 60), (170, 95), (150, 150), (40, 170), (10, 150)], gm, (0.03, 0.03, 0.03)),       # culata
        ([(150, 60), (360, 58), (370, 112), (160, 118)], metal(w, h, (0.16, 0.17, 0.18), (0, 1)), (0.03, 0.03, 0.03)),  # receptor
        ([(240, 112), (290, 112), (310, 200), (262, 210)], gm, (0.03, 0.03, 0.03)),                        # cargador curvo
        ([(200, 112), (226, 112), (222, 170), (196, 168)], gm, (0.03, 0.03, 0.03)),                        # empuñadura
        ([(360, 62), (540, 66), (540, 104), (360, 108)], metal(w, h, (0.12, 0.13, 0.14), (0, 1)), (0.03, 0.03, 0.03)),  # guardamanos
        ([(540, 78), (630, 80), (630, 92), (540, 94)], gm, (0.03, 0.03, 0.03)),                            # cañón
        ([(250, 30), (330, 30), (330, 58), (250, 58)], gm, (0.03, 0.03, 0.03)),                            # mira
    ]
    rgb, al = poly_layer((w, h), polys)
    for k in range(9):
        cv2.line(rgb, (370 + k * 19, 68), (370 + k * 19, 100), (0.06, 0.06, 0.07), 2)
    cv2.circle(rgb, (318, 44), 5, (1.0, 0.3, 0.2), -1)
    rgb = rgb * 1.25
    im = to_rgba(rgb, cv2.GaussianBlur(al, (0, 0), 0.7))
    im.save(os.path.join(OUT, 'pickup-rifle.png'))
    print('-> pickup-rifle.png')


if __name__ == '__main__':
    make_salon()
    make_bedroom()
    make_cover_wall()
    make_cover_sofa()
    make_cover_nightstand()
    make_spitter()
    make_boss()
    make_pistol()
    make_shotgun()
    make_rifle()
    make_knife()
    make_axe()
    make_pickup_rifle()
