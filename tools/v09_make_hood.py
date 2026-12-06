"""Capó de coche abandonado en primera persona (cobertura A).

La chapa mojada refleja el propio escenario (cielo, árboles, farolas) invertido,
comprimido y desenfocado según la rugosidad; encima, pintura oscura desgastada,
óxido, impactos y gotas. Todo sale del fondo del juego: misma luz y misma paleta."""
import sys, numpy as np, cv2
from PIL import Image
rng = np.random.default_rng(11)
SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 720, 430
bg = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
edge = 24 + 18 * ((xs / W - 0.5) * 2) ** 2           # borde delantero curvo
d = np.clip(ys - edge, 0, None)                         # distancia al borde (px)
t = np.clip(d / (H - 24), 0, 1)                         # 0 borde lejano → 1 junto al jugador

def noise(scale, octaves=4, seed=0):
    r = np.random.default_rng(seed); acc = np.zeros((H, W), np.float32); amp = 1.0
    for _ in range(octaves):
        s = max(2, int(scale)); n = r.random((H // s + 3, W // s + 3)).astype(np.float32)
        acc += amp * cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC)[:H, :W]; amp *= 0.5; scale /= 2
    return (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)

# 1) Reflejo: el escenario por encima del horizonte, invertido. Cerca del borde se ve el
#    horizonte (farolas, árboles); hacia el jugador, el cielo. Desenfoque creciente.
sky = bg[0:600]
rows = np.clip(np.interp(t, [0, 0.12, 0.45, 1], [585, 330, 110, 0]), 0, 599)
mapx = (xs - W / 2) * (1 - 0.25 * t) + W / 2
refl = cv2.remap(sky, mapx.astype(np.float32), rows.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
k = np.zeros((41, 1), np.float32); k[:, 0] = np.hanning(41); k /= k.sum()
refl = cv2.filter2D(refl, -1, k)                                   # estela vertical (chapa mojada)
refl = 0.6 * cv2.GaussianBlur(refl, (0, 0), 2) + 0.4 * cv2.GaussianBlur(refl, (0, 0), 7)
lum = refl.mean(2, keepdims=True)
refl = refl + np.clip(lum - 90, 0, None) * 1.4                       # las farolas brillan
refl = lum + (refl - lum) * 0.8
# Curvatura del capó: el reflejo se ondula con las abolladuras.
warp = (noise(140, 3, 3) - 0.5) * 18
refl = cv2.remap(refl, (xs + warp).astype(np.float32), (ys + warp * 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

# 2) Pintura: gris oscuro azulado, desgastada.
paint = np.array([46, 50, 56], np.float32) * (0.75 + 0.5 * noise(60, 4, 1))[..., None]

# 3) Óxido: manchas grandes y salpicado fino (más fino lejos: perspectiva).
blot = noise(110, 5, 2)
edge_n = noise(18, 3, 5)
rust_amt = np.clip((blot + 0.35 * edge_n - 0.78) * 5.0 + 0.35 * np.exp(-d / 30), 0, 1)
speck = np.zeros((H, W), np.float32)
for _ in range(900):
    y = rng.uniform(edge.min(), H); x = rng.uniform(0, W)
    s = 0.5 + 2.6 * ((y - 24) / H) ** 1.3 * rng.uniform(0.4, 1.2)
    cv2.ellipse(speck, (int(x), int(y)), (max(1, int(s * 1.4)), max(1, int(s * 0.8))), rng.uniform(0, 180), 0, 360, float(rng.uniform(0.25, 0.7)), -1, cv2.LINE_AA)
rust_amt = np.clip(rust_amt + speck * 0.8, 0, 1)
rust = np.array([74, 46, 30], np.float32) * (0.5 + 0.6 * noise(10, 3, 4))[..., None]

# 4) Mezcla: chapa con reflejo (Fresnel: fuerte lejos, débil cerca); el óxido no refleja.
F = (0.62 - 0.42 * t)[..., None] * (1 - rust_amt[..., None] * 0.9)
img = paint * (1 - F) + refl * F * 1.05
img = img * (1 - rust_amt[..., None] * 0.85) + rust * rust_amt[..., None] * 0.85
# Nervios del capó (dos aristas que convergen hacia el borde lejano).
for side in (-1, 1):
    cx = W / 2 + side * (70 + 120 * t)
    img += (np.exp(-((xs - cx) / (6 + 16 * t)) ** 2) * (16 if side < 0 else -14))[..., None]
# Labio del borde: canto oscuro y brillo fino justo detrás.
img *= (1 - 0.6 * np.exp(-(d / 4) ** 2))[..., None]
img += (np.exp(-((d - 6) / 2.0) ** 2) * 48)[..., None]
# El jugador hace sombra cerca.
img *= (1 - 0.5 * np.clip((t - 0.35) / 0.65, 0, 1) ** 1.3)[..., None]
img = np.clip(img, 0, 255)

# 5) Impactos: agujero, brillo en media luna y desconchado claro alrededor.
for (cx, cy, r) in [(214, 96, 3.5), (476, 150, 4.5), (598, 70, 3), (318, 262, 6), (128, 214, 5)]:
    dd = np.sqrt((xs - cx) ** 2 + ((ys - cy) * 1.7) ** 2)
    chip = np.clip(1 - (dd - r) / (r * 1.6), 0, 1) * (noise(8, 2, int(cx)) > 0.35)
    img = img * (1 - 0.5 * chip[..., None]) + np.array([112, 102, 92]) * 0.5 * chip[..., None]
    lit = np.exp(-((dd - r * 1.15) / 1.2) ** 2) * np.clip((cy - ys) / r + 0.5, 0, 1)
    img += lit[..., None] * 70
    hole = np.clip(1.15 - dd / r, 0, 1)
    img = img * (1 - hole[..., None]) + 8 * hole[..., None]

# 6) Gotas: brillo arriba, sombra abajo; regueros que bajan hacia el jugador.
for _ in range(220):
    y = rng.uniform(30, H); x = rng.uniform(0, W)
    s = 0.6 + 2.4 * (y / H) ** 1.2 * rng.uniform(0.5, 1.2)
    xi, yi = int(x), int(y)
    base = img[min(H - 1, yi), xi].copy()
    cv2.ellipse(img, (xi, yi + 1), (max(1, int(s)), max(1, int(s * 0.7))), 0, 0, 360, tuple(float(v) for v in base * 0.55), -1, cv2.LINE_AA)
    cv2.circle(img, (xi, yi), max(1, int(s * 0.6)), tuple(float(min(255, v * 1.25 + 18)) for v in base), -1, cv2.LINE_AA)
for _ in range(18):
    x = rng.uniform(0, W); y0 = rng.uniform(40, H * 0.7); L = rng.uniform(20, 80)
    tmp = np.zeros((H, W), np.float32)
    cv2.line(tmp, (int(x), int(y0)), (int(x + rng.normal(0, 4)), int(y0 + L)), 1.0, 1, cv2.LINE_AA)
    img += tmp[..., None] * 12
img += rng.normal(0, 2.5, (H, W, 1))
img = np.clip(img, 0, 255).astype(np.uint8)
alpha = (np.clip((ys - edge) * 1.3 + 0.5, 0, 1) * 255).astype(np.uint8)
Image.fromarray(np.dstack([img, alpha]), 'RGBA').save(OUT, optimize=True)
print('ok', OUT)
