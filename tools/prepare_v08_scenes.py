"""Last Order 0.8 · prepara los cuatro puntos de cobertura y los interiores.

Origen: design/v0.8/assets/scenes/*.png (recortes verticales 333×760 de la lámina
de escenarios). Salida en public/assets/v08/scenes y src/game/data/sceneLayers.ts.

Por cada punto (coche, contenedor, furgón, murete):
- <id>-bg.jpg       fondo 720×1280 (encuadre vertical sin estirar: recorte 333×592
                    alrededor del horizonte, ampliado ×2,16 con Lanczos y enfoque suave);
- <id>-occ.png      el objeto de cobertura recortado con alfa, en la misma posición
                    del fondo (capa de oclusión real por delante de los infectados);
- <id>-cover.png    el mismo objeto en primer plano (la cobertura que sube al mantener).
Además: container-clean.jpg (fondo sin contenedor, para la escena del Coloso),
shop.jpg (interior de la tienda) y warehouse.jpg (umbral del almacén).

Máscaras: contenedor con rembg (isnet-general-use); coche, furgón y murete con
polígonos medidos a mano sobre el recorte (el segmentador no los separa del asfalto).
Ampliar no añade detalle: la resolución de origen es la que es. Uso:
  python tools/prepare_v08_scenes.py
"""
from pathlib import Path
import json
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
from rembg import remove, new_session

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design/v0.8/assets/scenes'
OUT = ROOT / 'public/assets/v08/scenes'
TS = ROOT / 'src/game/data/sceneLayers.ts'
OUT.mkdir(parents=True, exist_ok=True)

W, H = 720, 1280
SW = 333
CROP_H = round(SW * H / W)  # 592
TOP = 24  # fila del recorte: deja el horizonte (~y 300) a la altura del de la 0.7
K = W / SW

# Polígonos en coordenadas del recorte de origen (333×760).
POLY = {
    'car': [(0, 250), (105, 255), (130, 272), (160, 290), (180, 310), (198, 350), (230, 350), (232, 372),
            (222, 385), (228, 470), (222, 580), (216, 760), (0, 760)],
    'van': [(0, 222), (60, 224), (180, 240), (195, 252), (218, 262), (232, 290), (228, 360), (214, 388),
            (150, 394), (80, 398), (0, 392)],
    'wall': [(0, 398), (30, 402), (182, 430), (192, 442), (200, 520), (222, 668), (216, 692), (120, 690), (0, 668)],
}
SCENES = [
    ('car', '01_coche.png', 'poly'),
    ('container', '02_contenedor.png', 'rembg'),
    ('van', '03_furgon.png', 'poly'),
    ('wall', '04_murete_tienda.png', 'poly'),
]
# Primer plano: filas del objeto (origen) que forman la cobertura que sube.
COVER_ROWS = {'car': (392, 560), 'container': (330, 520), 'van': (226, 400), 'wall': (398, 600)}

session = new_session('isnet-general-use')


def frame(img: Image.Image) -> Image.Image:
    """Recorte vertical sin estirar + ampliación al lienzo + enfoque suave."""
    c = img.crop((0, TOP, SW, TOP + CROP_H)).resize((W, H), Image.LANCZOS)
    c = c.filter(ImageFilter.UnsharpMask(radius=2.0, percent=70, threshold=3))
    return c


def mask_for(sid: str, kind: str, img: Image.Image) -> Image.Image:
    if kind == 'poly':
        m = Image.new('L', img.size, 0)
        ImageDraw.Draw(m).polygon(POLY[sid], fill=255)
        return m.filter(ImageFilter.GaussianBlur(0.8))
    up = img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
    m = remove(up, session=session, only_mask=True).resize(img.size, Image.LANCZOS)
    a = np.asarray(m).astype(np.float32)
    a = np.clip((a - 70) * 255 / 120, 0, 255).astype(np.uint8)
    # Solo la mancha principal (descarta reflejos sueltos).
    n, lab, stats, _ = cv2.connectedComponentsWithStats((a > 60).astype(np.uint8))
    if n > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        a = np.where(lab == big, a, 0).astype(np.uint8)
    # Cierre y relleno de huecos: el segmentador deja agujeros en las zonas oscuras.
    b = cv2.morphologyEx((a > 60).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    ff = b.copy()
    cv2.floodFill(ff, np.zeros((b.shape[0] + 2, b.shape[1] + 2), np.uint8), (b.shape[1] - 1, 0), 255)
    holes = cv2.bitwise_not(ff)
    a = np.maximum(a, np.maximum(holes, cv2.erode(b, np.ones((3, 3), np.uint8))))
    return Image.fromarray(a).filter(ImageFilter.GaussianBlur(0.6))


layers = {}
for sid, fname, kind in SCENES:
    src = Image.open(SRC / fname).convert('RGB')
    m = mask_for(sid, kind, src)
    bg = frame(src)
    bg.save(OUT / f'{sid}-bg.jpg', quality=88, optimize=True, progressive=True)
    mf = m.crop((0, TOP, SW, TOP + CROP_H)).resize((W, H), Image.LANCZOS)
    occ = bg.convert('RGBA')
    occ.putalpha(mf)
    box = mf.point(lambda v: 255 if v > 20 else 0).getbbox()
    occ.crop(box).save(OUT / f'{sid}-occ.png', optimize=True)
    # Primer plano: el objeto de cerca, ancho de pantalla, desenfoque leve (profundidad).
    r0, r1 = COVER_ROWS[sid]
    ma = np.asarray(m)
    cols = np.nonzero(ma[r0:r1].max(axis=0) > 40)[0]
    x0, x1 = int(cols.min()), int(cols.max()) + 1
    obj = src.crop((x0, r0, x1, r1)).convert('RGBA')
    # Alfa macizo por columnas desde la silueta superior: la cobertura es una sola pieza.
    sub = np.asarray(m.crop((x0, r0, x1, r1)))
    solid = np.zeros_like(sub)
    for cx in range(sub.shape[1]):
        ys = np.nonzero(sub[:, cx] > 110)[0]
        if len(ys):
            solid[ys.min():, cx] = 255
    solid = cv2.GaussianBlur(solid, (5, 5), 1.2)
    obj.putalpha(Image.fromarray(solid))
    s = (W * 1.04) / obj.width
    obj = obj.resize((round(obj.width * s), round(obj.height * s)), Image.LANCZOS)
    obj = obj.filter(ImageFilter.GaussianBlur(1.1))
    # Borde superior limpio: la cobertura se lee como una sola pieza.
    a = np.asarray(obj.split()[-1]).astype(np.float32)
    rows = np.nonzero(a.max(axis=1) > 40)[0]
    obj = obj.crop((0, int(rows.min()), obj.width, obj.height))
    rgb = ImageEnhance.Brightness(obj.convert('RGB')).enhance(0.86)
    cover = rgb.convert('RGBA')
    cover.putalpha(obj.split()[-1])
    left = (cover.width - W) // 2
    cover = cover.crop((left, 0, left + W, cover.height))
    cover.save(OUT / f'{sid}-cover.png', optimize=True)
    layers[sid] = {'occ': {'x': box[0], 'y': box[1], 'w': box[2] - box[0], 'h': box[3] - box[1]}, 'coverH': cover.height}
    if sid == 'container':
        # Fondo sin contenedor (lo arrastra el Coloso): relleno por difusión + grano.
        arr = cv2.cvtColor(np.asarray(bg), cv2.COLOR_RGB2BGR)
        hole = (np.asarray(mf) > 10).astype(np.uint8) * 255
        hole = cv2.dilate(hole, np.ones((9, 9), np.uint8))
        # Relleno a baja resolución (más suave), sombreado: es la sombra que deja el contenedor.
        small = cv2.resize(arr, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
        hs = cv2.resize(hole, (W // 4, H // 4), interpolation=cv2.INTER_NEAREST)
        fill = cv2.resize(cv2.inpaint(small, hs, 9, cv2.INPAINT_NS), (W, H), interpolation=cv2.INTER_CUBIC)
        k = cv2.GaussianBlur(hole, (31, 31), 0).astype(np.float32)[..., None] / 255.0
        clean = (arr * (1 - k) + fill * k * 0.7).astype(np.uint8)
        noise = np.random.default_rng(7).normal(0, 7, clean.shape).astype(np.float32)
        clean = np.clip(clean.astype(np.float32) + noise * (hole[..., None] / 255.0), 0, 255).astype(np.uint8)
        Image.fromarray(cv2.cvtColor(clean, cv2.COLOR_BGR2RGB)).save(OUT / 'container-clean.jpg', quality=86, optimize=True)
    print(sid, box, cover.size)

for sid, fname in [('shop', '05_interior_tienda.png'), ('warehouse', '06_acceso_almacen.png')]:
    frame(Image.open(SRC / fname).convert('RGB')).save(OUT / f'{sid}.jpg', quality=88, optimize=True, progressive=True)
    print(sid)

TS.write_text(
    '/** Last Order 0.8 · capas de cada punto (generado por tools/prepare_v08_scenes.py). */\n'
    'export interface SceneLayer { readonly occ: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }; readonly coverH: number }\n\n'
    f'export const SCENE_LAYERS = {json.dumps(layers, indent=2)} as const satisfies Record<string, SceneLayer>;\n',
    encoding='utf-8',
)
print('ok')
