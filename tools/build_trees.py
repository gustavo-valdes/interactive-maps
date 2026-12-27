"""Empaqueta los árboles de Estambul: hojas en racimos, vistas del árbol completo, corteza y mallas de los troncos.

Uso: python -I tools/build_trees.py <dir de capturas> <dir de modelos>
Las capturas las genera `tools/build_trees.cjs` a partir de los modelos «Tree Small 02», «Jacaranda Tree» y «Fir Tree 01» de Poly Haven (CC0).
"""
import json, os, sys
import cv2, numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

IN, PH = sys.argv[1:3]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'sites')
def raw(n, w, h): return np.fromfile(f'{IN}/{n}.raw', np.uint8).reshape(h, w, 4)[::-1].astype(np.float32)
def shrink(c, a, k):
    """Reduce color y transparencia sin mezclar el fondo, y extiende el color bajo lo transparente."""
    h, w = a.shape; m = cv2.resize(a, (w // k, h // k), interpolation=cv2.INTER_AREA); d = cv2.resize(c * a[..., None], (w // k, h // k), interpolation=cv2.INTER_AREA) / np.maximum(m, 1e-3)[..., None]; i = distance_transform_edt(m < .05, return_distances=False, return_indices=True); return d[i[0], i[1]], m
def save(n, c, a=None, q=86): x = np.clip(c, 0, 255).astype(np.uint8); Image.fromarray(x if a is None else np.dstack([x, np.clip(a * 255, 0, 255).astype(np.uint8)])).save(f'{OUT}/{n}.webp', quality=q, method=6, alpha_quality=80); print(n, x.shape, os.path.getsize(f'{OUT}/{n}.webp'))
VIB = {'A': (1.0, 1.02, .82), 'B': (.86, .98, .80), 'C': (1., 1., 1.)}

# Racimos: 4 columnas × 5 filas
C, A = np.zeros((2560, 2048, 3), np.float32), np.zeros((2560, 2048), np.float32)
def put(i, c, a): y, x = i // 4 * 512, i % 4 * 512; C[y:y + 512, x:x + 512] = c; m = a.copy(); m[:3] = m[-3:] = 0; m[:, :3] = m[:, -3:] = 0; A[y:y + 512, x:x + 512] = m
for t, o in (('A', 0), ('B', 8)):
    for i in range(8): c, k = raw(f'{t}_c{i}_0', 1024, 1024), raw(f'{t}_c{i}_2', 1024, 1024)[..., 0] / 255; a = c[..., 3] / 255; k = k / max(.05, np.percentile(k[a > 0], 85)); put(o + i, *shrink(c[..., :3] * np.array(VIB[t]) * (.45 + .55 * np.clip(k, 0, 1.1))[..., None], a, 2))
tw, al = [cv2.imread(f'{PH}/tr/fir_tree_01__twig_{k}.png')[..., ::-1].astype(np.float32) for k in ('diff', 'alpha')]
for i, (x0, y0, x1, y1) in enumerate([(.20, .03, .42, .37), (.63, .00, .95, .37), (.30, .42, .65, .79), (.20, .03, .42, .37)]): s = np.s_[int(y0 * 1024):int(y1 * 1024), int(x0 * 1024):int(x1 * 1024)]; m = cv2.resize(al[s][..., 0], (1024, 1024)) / 255; put(16 + i, *shrink(cv2.resize(tw[s], (1024, 1024)) * (.80, .88, .70), m, 2))
save('topkapi_tl', C, A)
R = np.full((1024, 2048, 3), (128, 128, 255), np.float32)
for i in range(8): R[i // 4 * 512:i // 4 * 512 + 512, i % 4 * 512:i % 4 * 512 + 512] = shrink(raw(f'A_c{i}_1', 1024, 1024)[..., :3], raw(f'A_c{i}_0', 1024, 1024)[..., 3] / 255, 2)[0]
save('topkapi_tr', R, None, 82)

# Vistas: por especie, tres alturas (abajo 4°, 35° y 75°) y ocho rumbos
V, M, N = [], [], []
for t in 'ABC':
    c, n, k = [raw(f'{t}_v_{i}', 4096, 1536) for i in range(3)]; a = c[..., 3] / 255; ao = k[..., 0] / 255; ao = np.clip(ao / max(.05, np.percentile(ao[a > 0], 92)), 0, 1)
    d, m = shrink(c[..., :3] * np.array(VIB[t]) * (np.array((.74, .96, .86)) if t == 'B' else 1) * {'A': 1.5, 'B': 1.25, 'C': 1.1}[t] * (.42 + .58 * ao)[..., None], a, 2); e, _ = shrink(n[..., :3], a, 2); V.append(d); M.append(m); N.append(e)
save('topkapi_tv', np.vstack(V), np.vstack(M)); save('topkapi_tn', np.vstack(N), None, 84)

# Corteza: tronco y ramas de cada especie
g = lambda k, n: cv2.imread(f'{PH}/gl/{k}/textures/{k}_{n}_1k.jpg')[..., ::-1]
save('topkapi_tb', np.vstack([np.hstack([g('tree_small_02', 'diff'), g('tree_small_02', 'branch_diff')]), np.hstack([g('jacaranda_tree', 'trunk_diff'), g('jacaranda_tree', 'branches_diff')])]), None, 82)

# Troncos (posición, normal y luz, coordenadas de textura) y tarjetas de hojas
head, body = {}, b''
def add(b): global body; o = len(body); body += b + b'\0' * (-len(b) % 4); return o
for i, t in enumerate('AB'):
    P, I, n = [], [], 0
    for w in (0, 1): v = np.fromfile(f'{IN}/{t}_w{w}.f32', np.float32).reshape(-1, 9); P.append(np.hstack([v, np.full((len(v), 1), i * 2 + w)])); I.append(np.fromfile(f'{IN}/{t}_w{w}.u32', np.uint32) + n); n += len(v)
    v = np.vstack(P); c = np.fromfile(f'{IN}/{t}_cards.f32', np.float32).reshape(-1, 5); assert n < 65536
    head[t] = {'n': n, 'pos': add(np.clip(np.round(v[:, :3] * 16000), -32767, 32767).astype('<i2').tobytes()), 'nor': add(np.hstack([np.round(v[:, 3:6] * 127), np.round(v[:, 8:9] * 127)]).astype(np.int8).tobytes()), 'uv': add(v[:, 6:8].astype('<f4').tobytes()), 'lay': add(v[:, 9].astype(np.uint8).tobytes()), 'i': add(np.concatenate(I).astype('<u2').tobytes()), 'ni': int(sum(map(len, I))), 'cards': add(c.astype('<f4').tobytes()), 'nc': len(c), 'E': json.load(open(f'{IN}/{t}_meta.json'))['E']}
head['C'] = {'E': json.load(open(f'{IN}/C_meta.json'))['E']}; h = json.dumps(head).encode(); h += b' ' * (-(len(h) + 4) % 4); open(f'{OUT}/topkapi_trees.bin', 'wb').write(len(h).to_bytes(4, 'little') + h + body); print('mallas', os.path.getsize(f'{OUT}/topkapi_trees.bin'), {k: (v.get('ni', 0) // 3, v.get('nc')) for k, v in head.items()})
