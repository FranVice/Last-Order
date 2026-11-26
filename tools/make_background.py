"""Genera el fondo vertical (720x1280) y la textura de niebla a partir de la lámina de concepto.
Los originales en Imagenes/ no se modifican."""
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw
import numpy as np, sys

SRC = 'Imagenes/Supervivencia en la carretera neblinosa.png'
OUT = 'public/assets'
W, H = 720, 1280
S = 1.9          # escala del panel de carretera
CX = 400         # columna del panel en la que se centra el encuadre

sheet = Image.open(SRC).convert('RGB')
road = sheet.crop((3, 3, 720, 539))                       # panel 1: carretera
big = road.resize((round(road.width * S), round(road.height * S)), Image.LANCZOS)
x0 = round(CX * S - W / 2)
top = big.crop((x0, 0, x0 + W, big.height))
top = top.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))

bg = Image.new('RGB', (W, H))
bg.paste(top, (0, 0))
# Primer plano: se prolonga el asfalto inferior con una transición difuminada.
OV = 300
band = top.crop((0, top.height - OV, W, top.height)).resize((W, H - top.height + OV), Image.BICUBIC)
band = band.filter(ImageFilter.GaussianBlur(2))
mask = Image.linear_gradient('L').resize((W, H - top.height + OV))
mask = mask.point(lambda v: min(255, int(v * 3.2)))
bg.paste(band, (0, top.height - OV), mask)
a = np.asarray(bg).astype(np.float32)
y = np.linspace(0, 1, H)[:, None]
# Gradación cinematográfica: más frío y oscuro, el cielo conserva el naranja.
grade = np.clip((y - 0.62) / 0.38, 0, 1) ** 1.4          # oscurece el primer plano
a *= (1 - 0.72 * grade)[..., None]
a = a * np.array([0.92, 0.96, 1.04])
a = (a - 128) * 1.06 + 122
# Viñeta suave
xx = np.linspace(-1, 1, W)[None, :]
yy = np.linspace(-1, 1, H)[:, None]
vig = 1 - 0.38 * np.clip((xx ** 2 * 0.9 + yy ** 2 * 0.5) - 0.15, 0, 1)
a *= vig[..., None]
bg = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
bg = ImageEnhance.Color(bg).enhance(0.82)
bg.save(f'{OUT}/bg-mountain-road.jpg', quality=82, optimize=True, progressive=True)

# Niebla: ruido suave multi-escala, blanco con alfa, ancho repetible.
rng = np.random.default_rng(7)
fw, fh = 1024, 384
acc = np.zeros((fh, fw), np.float32)
for scale, weight in ((8, 1.0), (16, 0.5), (32, 0.25)):
    n = rng.random((fh // scale + 2, fw // scale)).astype(np.float32)
    n = np.concatenate([n, n[:, :1]], axis=1)   # repetible en horizontal
    img = Image.fromarray((n * 255).astype(np.uint8)).resize((fw + scale, fh + 2 * scale), Image.BICUBIC)
    acc += weight * np.asarray(img, np.float32)[:fh, :fw] / 255
acc /= acc.max()
acc = np.clip((acc - 0.35) / 0.65, 0, 1)
fade = np.sin(np.linspace(0, np.pi, fh))[:, None] ** 1.5
alpha = (acc * fade * 150).astype(np.uint8)
fog = np.zeros((fh, fw, 4), np.uint8); fog[..., :3] = (205, 212, 218); fog[..., 3] = alpha
Image.fromarray(fog, 'RGBA').filter(ImageFilter.GaussianBlur(6)).save(f'{OUT}/fog.png', optimize=True)
print('ok')
