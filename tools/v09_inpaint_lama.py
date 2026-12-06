"""Borra un objeto de un fondo con LaMa (ONNX, Apache-2.0) por ventanas cuadradas.
Uso: python tools/v09_inpaint_lama.py ruta/lama_fp32.onnx
Modelo: https://huggingface.co/Carve/LaMa-ONNX (lama_fp32.onnx). Requiere onnxruntime y opencv-python-headless.
Las rutas de entrada y salida están al final del archivo."""
import sys, numpy as np, cv2, onnxruntime as ort
from PIL import Image, ImageFilter
MODEL = sys.argv[1]
sess = ort.InferenceSession(MODEL, providers=['CPUExecutionProvider'])
ins = [i.name for i in sess.get_inputs()]

def lama(img, mask):
    """img HxWx3 uint8 cuadrado, mask HxW 0/1 → img rellena (mismo tamaño)."""
    n = img.shape[0]
    a = cv2.resize(img, (512, 512), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    m = (cv2.resize(mask.astype(np.float32), (512, 512), interpolation=cv2.INTER_NEAREST) > 0.5).astype(np.float32)
    feed = {ins[0]: a.transpose(2, 0, 1)[None], ins[1]: m[None, None]}
    out = sess.run(None, feed)[0][0].transpose(1, 2, 0)
    if out.max() <= 1.5: out = out * 255
    return cv2.resize(out.clip(0, 255).astype(np.uint8), (n, n), interpolation=cv2.INTER_CUBIC)

def remove(bg_path, mask, windows, out_path, grain=2.5):
    img = np.asarray(Image.open(bg_path).convert('RGB')).copy()
    soft = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(np.float32) / 255
    hard = mask > 0.02
    for (x, y, s) in windows:
        crop = img[y:y + s, x:x + s].copy()
        mk = hard[y:y + s, x:x + s]
        if not mk.any(): continue
        filled = lama(crop, mk).astype(np.float32)
        # grano para igualar la textura de la foto
        filled += np.random.normal(0, grain, filled.shape[:2] + (1,))
        w = soft[y:y + s, x:x + s][..., None]
        img[y:y + s, x:x + s] = (crop * (1 - w) + filled * w).clip(0, 255).astype(np.uint8)
        hard[y:y + s, x:x + s] = False
    Image.fromarray(img).save(out_path, quality=92)

if __name__ == '__main__':
    S = 'C:/Users/Favic/Desktop/05.ProyectoDev/01.Last-Order/public/assets/v08/scenes/'
    O = 'C:/Users/Favic/AppData/Local/Temp/claude/s/511433430348/scratchpad/lo/art/'
    for sid, ox, oy in (('car', 0, 487), ('container', 0, 351)):
        occ = Image.open(S + f'{sid}-occ.png')
        a = np.asarray(occ.split()[-1]).astype(np.float32) / 255
        m = np.zeros((1280, 720), np.float32)
        m[oy:oy + a.shape[0], ox:ox + a.shape[1]] = a
        m = (m > 0.08).astype(np.uint8)
        m = cv2.dilate(m, np.ones((21, 21), np.uint8))
        if sid == 'container':
            # el bidón y los palés delante del contenedor también se van
            m[700:1280, 0:330] = 1
            m[860:1080, 300:520] = 1
        cv2.imwrite(O + f'{sid}-mask.png', m * 255)
        # ventanas de abajo arriba (la de arriba ve ya el relleno de la de abajo)
        remove(S + f'{sid}-bg.jpg', m.astype(np.float32), [(0, 560, 720), (0, 200, 720)], O + f'{sid}-clean.jpg')
        print(sid, 'ok')
