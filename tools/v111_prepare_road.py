"""0.11.1 · Fondos nuevos de la carretera (Fase 1).

Fuente: design/v0.11.1/carretera/*.png (941×1672, vertical 9:16).
Salida (public/assets/fase1/carretera):
  road-01.jpg       carretera de servicio (punto «car»)
  road-02.jpg       curva de acceso (punto «container»)
  road-03.jpg       explanada frente al almacén (punto «van», encuadre abierto)
  road-03-near.jpg  el mismo fondo ×1,5 alrededor del punto de fuga (punto «wall», junto a la puerta)
  road-01-car-occ.png  coche rojo del arcén recortado del fondo nuevo (capa de oclusión)

Uso: python tools/v111_prepare_road.py
"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'design', 'v0.11.1', 'carretera')
OUT = os.path.join(ROOT, 'public', 'assets', 'fase1', 'carretera')
W, H = 720, 1280
# Punto de fuga y horizonte del fondo 03 (medidos sobre la puerta: 5 m de alto ≈ 203 px a 28 m).
VX3, VY3 = 360, 603
NEAR = 1.5


def load(name):
    return Image.open(os.path.join(SRC, name)).convert('RGB')


def fit(im):
    # Ya es 9:16: solo se escala (sin estirar).
    return im.resize((W, H), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    r1 = fit(load('01-carretera-servicio.png'))
    r2 = fit(load('02-curva-acceso.png'))
    src3 = load('03-entrada-almacen.png')
    r3 = fit(src3)
    r1.save(os.path.join(OUT, 'road-01.jpg'), quality=86, optimize=True)
    r2.save(os.path.join(OUT, 'road-02.jpg'), quality=86, optimize=True)
    r3.save(os.path.join(OUT, 'road-03.jpg'), quality=86, optimize=True)

    # Encuadre cercano: recorte de la fuente a resolución completa, mismo punto de fuga en pantalla.
    k = src3.width / W
    cw, ch = W / NEAR, H / NEAR
    left = VX3 - VX3 / NEAR
    top = VY3 - VY3 / NEAR
    near = src3.crop((round(left * k), round(top * k), round((left + cw) * k), round((top + ch) * k))).resize((W, H), Image.LANCZOS)
    near.save(os.path.join(OUT, 'road-03-near.jpg'), quality=86, optimize=True)

    # Coche rojo: silueta de la capa de la 0.9.2 (design/v0.11.1/carretera/car-mask.png), con el color del fondo nuevo.
    old = Image.open(os.path.join(SRC, 'car-mask.png')).convert('RGBA')
    ox, oy = 535, 530
    a = np.asarray(old, float)
    mask = a[..., 3] > 128
    arr = np.asarray(r1, float)
    best = None
    for dy in range(-8, 9):
        for dx in range(-8, 9):
            crop = arr[oy + dy: oy + dy + old.height, ox + dx: ox + dx + old.width]
            if crop.shape[:2] != mask.shape:
                continue
            err = np.abs(crop[mask] - a[..., :3][mask]).mean()
            if best is None or err < best[0]:
                best = (err, dx, dy)
    _, dx, dy = best
    x, y = ox + dx, oy + dy
    rgb = r1.crop((x, y, x + old.width, y + old.height))
    occ = rgb.convert('RGBA')
    occ.putalpha(old.split()[3])
    occ.save(os.path.join(OUT, 'road-01-car-occ.png'), optimize=True)
    print(f'coche: desplazamiento ({dx}, {dy}) -> occluder en ({x}, {y}), error {best[0]:.1f}')


if __name__ == '__main__':
    main()
