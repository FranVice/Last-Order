"""Recorta la barrera de hormigón (panel 2 de la lámina) como sprite de cobertura.
El borde superior se detecta por columna (máximo salto de luminosidad entre la
carretera y el hormigón) y se suaviza; las asas se conservan con rembg (MIT,
modelo isnet-general-use, Apache-2.0). Los originales no se modifican."""
from PIL import Image, ImageFilter
import numpy as np
from rembg import remove, new_session

SRC = 'Imagenes/Supervivencia en la carretera neblinosa.png'
sheet = Image.open(SRC).convert('RGB')
panel = sheet.crop((728, 3, 1445, 539))
Y0 = 315
band = panel.crop((0, Y0, panel.width, panel.height))
L = np.asarray(band.convert('L')).astype(np.float32)
L = np.asarray(Image.fromarray(L.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32)
h, w = L.shape
lo, hi = 352 - Y0 - 12, 352 - Y0 + 22
grad = L[lo + 2:hi + 2] - L[lo:hi]           # oscuro arriba → claro abajo
top = grad.argmax(axis=0) + lo + 1
# Suavizado: mediana móvil y luego media.
k = 25
pad = np.pad(top, k, mode='edge')
top = np.array([np.median(pad[i:i + 2 * k + 1]) for i in range(w)])
top = np.convolve(np.pad(top, 8, mode='edge'), np.ones(17) / 17, mode='valid')
alpha = np.zeros((h, w), np.float32)
ys = np.arange(h)[:, None]
alpha = np.clip((ys - top[None, :]) * 255 / 2.0 + 128, 0, 255)
# Asas y hierba: lo que rembg detecte por encima del borde.
cut = remove(band, session=new_session('isnet-general-use'), post_process_mask=True)
extra = np.asarray(cut.split()[-1]).astype(np.float32)
extra[ys[:, 0] > top.min() + 40, :] = 0
alpha = np.maximum(alpha, np.where(extra > 140, extra, 0))
img = Image.merge('RGBA', (*band.split(), Image.fromarray(alpha.astype(np.uint8))))
bbox = img.split()[-1].point(lambda v: 255 if v > 30 else 0).getbbox()
img = img.crop((0, bbox[1], w, h))
out = img.resize((720, round(img.height * 720 / img.width)), Image.LANCZOS)
arr = np.asarray(out).astype(np.float32); arr[..., :3] *= 0.8
Image.fromarray(arr.astype(np.uint8), 'RGBA').save('public/assets/comun/cover-barrier.png', optimize=True)
print(out.size, 'borde', round(top.min()), round(top.max()))
