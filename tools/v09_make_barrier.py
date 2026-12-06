"""Barrera baja de hormigón (cobertura B), a partir de cover-barrier.png (arte del usuario):
se quita la franja de suelo y la cara de hormigón se prolonga hacia abajo, en sombra,
para que llene el borde inferior de la pantalla cuando el jugador se agacha detrás."""
import sys, numpy as np, cv2
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(SRC).convert('RGBA')).astype(np.float32)
h, w = im.shape[:2]
face_end = int(h * 0.74)                       # por debajo: escombros y suelo
top = im[:face_end]
# Prolongación: la parte baja de la cara, invertida, más oscura hacia el jugador.
ext_h = 360 - face_end
# Talud inferior de la barrera (perfil «New Jersey»): hormigón liso, sin franjas, en sombra.
plain = top[50:150, 200:480]
tile_w = plain.shape[1]
row = np.concatenate([plain if i % 2 == 0 else plain[:, ::-1] for i in range(int(np.ceil(w / tile_w)) + 1)], 1)[:, :w]
reps = int(np.ceil(ext_h / row.shape[0])) + 1
band = np.concatenate([row if i % 2 == 0 else row[::-1] for i in range(reps)], 0)[:ext_h].copy()
band = cv2.resize(band, (w, ext_h), interpolation=cv2.INTER_LINEAR)
band = cv2.GaussianBlur(band, (0, 0), 1.2)
g = np.linspace(0.62, 0.28, ext_h)[:, None, None]
band[..., :3] *= g
band[..., 3] = 255
out = np.concatenate([top, band], 0)
# Costura suave entre la cara y la prolongación.
# Arista entre la cara y el talud: línea de sombra y un filo de luz.
for i in range(-6, 7):
    out[face_end + i, :, :3] *= 1 - 0.55 * np.exp(-(i / 3) ** 2)
out[face_end - 7:face_end - 5, :, :3] *= 1.25
# Leve gradación: más oscuro y frío, como la escena.
out[..., :3] *= np.array([0.9, 0.92, 0.98])
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA').save(OUT, optimize=True)
print('ok', out.shape)
