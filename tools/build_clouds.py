"""Nubes y matas de pasto de Estambul a partir de fotografías de Poly Haven (CC0).

Uso: python -I tools/build_clouds.py <sky.hdr> <dir con grass_medium_01__Diffuse.png y __Alpha.png>
La fotografía de 360° es «Kloofendal 48d Partly Cloudy (Pure Sky)». Se guarda la mitad superior: brillo de la nube (rojo) y su opacidad (verde).
"""
import os, sys
import cv2, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'sites'); sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
h = cv2.imread(sys.argv[1], cv2.IMREAD_UNCHANGED)[..., ::-1]; H, W = h.shape[:2]; h = h[:H // 2]; L = h.mean(2); y, x = np.unravel_index(np.argmax(gaussian_filter(np.minimum(L, 5000), 6)), L.shape); print('Sol en', x / W * 360, 90 - y / H * 180)
h = np.roll(h, W // 2 - x, 1); L = h.mean(2); r = h[..., 0] / np.maximum(h[..., 2], 1e-4)                                       # el Sol queda al centro
print('rojo/azul', np.percentile(r, [5, 25, 50, 75, 95])); row = np.percentile(r, 22, axis=1, keepdims=True); row = gaussian_filter(row, (25, 0)); a = sm(.10, .44, r - row); e = 90 - np.arange(H // 2)[:, None] / H * 180
halo = np.hypot((np.arange(W)[None] - W / 2) / W * 360 * np.cos(np.radians(e)), e - (90 - y / H * 180)); a = a * sm(5, 16, halo); k = np.percentile(L[a > .8], 97); g = np.clip(L / k, 0, 1.15) / 1.15; g = g ** .5; i = distance_transform_edt(a < .25, return_distances=False, return_indices=True); g = np.where(a < .25, g[i[0], i[1]], g)
o = np.dstack([g * 255, a * 255, np.zeros_like(g)]).clip(0, 255).astype(np.uint8); Image.fromarray(o).save(f'{OUT}/topkapi_sky.webp', quality=88, method=6); print('cielo', o.shape, os.path.getsize(f'{OUT}/topkapi_sky.webp'))
c, m = [cv2.imread(f'{sys.argv[2]}/grass_medium_01__{n}.png', cv2.IMREAD_COLOR)[..., ::-1].astype(np.float32) for n in ('Diffuse', 'Alpha')]; m = m[..., 0] / 255; n = c.shape[0]; T = np.zeros((256, 2048, 4), np.float32)
for i, (x0, y0, x1, y1) in enumerate([(78, 283, 186, 338), (218, 283, 292, 327), (8, 330, 76, 378), (92, 336, 186, 378)]):
    s = np.s_[int(y0 / 380 * n):int(y1 / 380 * n), int(x0 / 380 * n):int(x1 / 380 * n)]; q, w = c[s], m[s]; k = min(500 / q.shape[1], 250 / q.shape[0]); z = (int(q.shape[1] * k), int(q.shape[0] * k)); j = distance_transform_edt(w < .3, return_distances=False, return_indices=True); q = cv2.resize(q[j[0], j[1]], z, interpolation=cv2.INTER_AREA); w = cv2.resize(w, z, interpolation=cv2.INTER_AREA); ox = i * 512 + (512 - z[0]) // 2; T[:, i * 512:(i + 1) * 512, :3] = q.mean((0, 1)); T[256 - z[1]:, ox:ox + z[0], :3] = q; T[256 - z[1]:, ox:ox + z[0], 3] = w * 255
Image.fromarray(T.clip(0, 255).astype(np.uint8)).save(f'{OUT}/topkapi_tg.webp', quality=88, method=6); print('pasto', os.path.getsize(f'{OUT}/topkapi_tg.webp'))
