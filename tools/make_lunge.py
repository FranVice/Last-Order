"""Fogonazo de embestida: panel central de «Embestida en la niebla montañosa» (9:16).
Se muestra un instante cuando un infectado te alcanza. El original no se modifica."""
from PIL import Image, ImageEnhance
im = Image.open('Imagenes/Embestida en la niebla montañosa.png').convert('RGB')
panel = im.crop((545, 0, 1083, 965))
panel = panel.resize((540, 960), Image.LANCZOS)
panel = ImageEnhance.Contrast(panel).enhance(1.08)
panel.save('public/assets/lunge.jpg', quality=78, optimize=True, progressive=True)
print(panel.size)
