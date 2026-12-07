"""Iconos PWA a partir del fondo y del sprite del caminante."""
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

bg = Image.open('design/iconos/bg-mountain-road.jpg').convert('RGB')
walker = Image.open('public/assets/comun/infected-walker.png').convert('RGBA')

def icon(size, maskable=False):
    base = bg.crop((60, 380, 560, 880)).resize((size, size), Image.LANCZOS)
    base = ImageEnhance.Brightness(base).enhance(0.55).convert('RGBA')
    safe = 0.72 if maskable else 0.9
    h = int(size * safe * 1.05)
    w = int(walker.width * h / walker.height)
    fig = walker.resize((w, h), Image.LANCZOS)
    # Silueta oscura con borde ámbar: se lee bien a tamaño pequeño.
    a = fig.split()[-1]
    rim = Image.new('RGBA', fig.size, (232, 163, 61, 0)); rim.putalpha(a.filter(ImageFilter.MaxFilter(5)))
    dark = Image.new('RGBA', fig.size, (14, 15, 17, 255)); dark.putalpha(a)
    x = (size - w) // 2; y = int(size * (1 - safe) / 2 + size * 0.06)
    base.alpha_composite(rim, (x, y)); base.alpha_composite(dark, (x, y))
    d = ImageDraw.Draw(base)
    cx, cy, r = size // 2 + int(size * 0.05), y + int(h * 0.09), int(size * 0.075)
    lw = max(2, size // 64)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(232, 163, 61, 255), width=lw)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        d.line((cx + dx * r * 0.55, cy + dy * r * 0.55, cx + dx * r * 1.45, cy + dy * r * 1.45), fill=(232, 163, 61, 255), width=lw)
    return base.convert('RGB')

icon(192).save('public/icons/icon-192.png', optimize=True)
icon(512).save('public/icons/icon-512.png', optimize=True)
icon(512, maskable=True).save('public/icons/icon-maskable-512.png', optimize=True)
icon(180).save('public/icons/apple-touch-icon.png', optimize=True)
icon(48).convert('RGBA').save('src/app/favicon.ico', sizes=[(48, 48), (32, 32), (16, 16)])
print('ok')
