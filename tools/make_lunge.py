"""Ataque físico en primera persona: los 3 paneles de «Embestida en la niebla montañosa»
(preparación, golpe, retirada) recortados a 9:16. El original no se modifica."""
from PIL import Image, ImageEnhance
im = Image.open('Imagenes/Embestida en la niebla montañosa.png').convert('RGB')
boxes = {'prep': (0, 0, 541), 'hit': (545, 0, 1083), 'recover': (1089, 0, 1629)}
for name, (x0, y0, x1) in boxes.items():
    p = im.crop((x0, y0, x1, im.height))
    cw = round(p.height * 9 / 16)
    cx = p.width // 2
    p = p.crop((max(0, cx - cw // 2), 0, max(0, cx - cw // 2) + cw, p.height)).resize((540, 960), Image.LANCZOS)
    ImageEnhance.Contrast(p).enhance(1.06).save(f'public/assets/comun/lunge-{name}.jpg', quality=76, optimize=True, progressive=True)
    print(name, p.size)
