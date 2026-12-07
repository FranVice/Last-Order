"""Fondo jugable de la misión 1: panel 4 de la introducción sin la silueta pintada.
Usa cv2.inpaint (OpenCV, Apache-2.0) para borrarla y aplica la misma gradación del juego."""
import cv2, numpy as np
from PIL import Image, ImageEnhance

img = cv2.imread('public/assets/comun/intro/first.jpg')
mask = np.zeros(img.shape[:2], np.uint8)
cv2.rectangle(mask, (276, 580), (330, 668), 255, -1)       # silueta del infectado pintado
clean = cv2.inpaint(img, mask, 9, cv2.INPAINT_TELEA)
# Grano suave sobre la zona reconstruida para que no se note el parche liso.
noise = np.random.default_rng(3).normal(0, 3.2, img.shape).astype(np.float32)
blend = (mask[..., None] / 255.0) * noise
clean = np.clip(clean.astype(np.float32) + blend, 0, 255).astype(np.uint8)
cv2.imwrite('public/assets/comun/bg-mission.jpg', clean, [cv2.IMWRITE_JPEG_QUALITY, 82, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
print('ok')
