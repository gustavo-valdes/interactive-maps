"""Genera public/sites: alturas y color de los lugares de aterrizaje.

Uso: python tools/build_sites.py <dir>
<dir> contiene los recortes .npz descargados de las fuentes citadas en CREDITS.md (proyección local, metros)
y mercdem.tif, el modelo de elevación global de Mercurio del USGS.

Cada sitio tiene dos mapas de altura centrados en él: cercano y lejano. La altura se guarda en 16 bits
repartidos en los canales rojo (alto) y verde (bajo) de una imagen WebP sin pérdida; sites.json trae la escala.
Filas de norte a sur, columnas de oeste a este.
"""
import json, os, sys
import cv2, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, median_filter

SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sites'); os.makedirs(OUT, exist_ok=True)
load = lambda n: np.load(os.path.join(SRC, n + '.npz'))
META = json.load(open(f'{OUT}/sites.json')) if len(sys.argv) > 2 else {}

def grid(L, N):                                  # coordenadas (este, norte) del centro de cada píxel
    g = (np.arange(N) + .5) / N * 2 * L - L
    return np.meshgrid(g, -g)
def eqc(z, R, lat, lon, lon0=0):                 # muestreador de un recorte equirrectangular
    k = np.radians(R); a = z['a'].astype(np.float32); x0, y0, dx, dy = (float(z[i]) for i in ('x', 'y', 'dx', 'dy')); c = np.cos(np.radians(lat))
    return lambda e, n: map_coordinates(a, [((lat * k + n) - y0) / dy, ((lon - lon0) * k + e / c - x0) / dx], order=1, mode='nearest')
def save_h(name, h, L):
    lo, hi = float(h.min()), float(h.max()); q = np.round((h - lo) / (hi - lo) * 65535).astype(np.uint16)
    Image.fromarray(np.dstack([q >> 8, q & 255, 0 * q]).astype(np.uint8)).save(f'{OUT}/{name}.webp', lossless=True, quality=100, method=6)
    META[name] = {'L': L, 'n': h.shape[0], 'lo': round(lo, 3), 'hi': round(hi, 3)}
def save_c(name, c, q=82): Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)
def stretch(a, lo=1, hi=99): p, q = np.percentile(a[a > 0], [lo, hi]); return np.clip((a - p) / (q - p), 0, 1)

def fbm(N, seed, beta=2.2):                      # superficie fractal periódica de varianza unitaria
    r = np.random.default_rng(seed); f = np.hypot(*np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N))); f[0, 0] = 1
    a = np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N))) * f ** (-beta / 2 - .5) * (f > 2 / N)).real; return ((a - a.mean()) / a.std()).astype(np.float32)
def craters(h, L, dmin, dmax, dens, seed, keep=0):
    """Agrega cráteres con abundancia proporcional a D^-2, desgastados en grado variable."""
    r = np.random.default_rng(seed); N = h.shape[0]; px = 2 * L / N; area = (2 * L) ** 2
    n = int(dens * area / dmin ** 2); D = dmin / np.sqrt(r.random(n)); D = np.sort(D[D < dmax])[::-1]
    for d in D:
        x, y = r.uniform(-L, L, 2); fresh = r.random() ** 2 * .85 + .12; R = d / 2
        if np.hypot(x, y) < R * 1.8 + keep: continue
        i0, i1 = [int(np.clip((v + L) / px, 0, N)) for v in (x - 2.6 * R, x + 2.6 * R)]; j0, j1 = [int(np.clip((v + L) / px, 0, N)) for v in (y - 2.6 * R, y + 2.6 * R)]
        if i1 - i0 < 3 or j1 - j0 < 3: continue
        gx, gy = np.meshgrid(np.arange(i0, i1) * px - L - x, np.arange(j0, j1) * px - L - y); q = np.hypot(gx, gy) / R
        inside = (q ** 2 - 1) * .2 * d + .035 * d; rim = .035 * d * np.clip(q, 1, None) ** -3.2 * np.clip((2.6 - q) / 1.2, 0, 1)
        h[j0:j1, i0:i1] += np.where(q < 1, inside, rim) * fresh
    return h

def marte():
    R, lat, lon = 3396190, -4.69417, 137.35313         # posición oficial del Curiosity en el sol 1448
    dem, far, mola = eqc(load('gale_dem'), R, lat, lon), load('gale_far'), eqc(load('mola'), R, lat, lon)
    e, n = grid(640, 1024); h = gaussian_filter(median_filter(dem(e, n), 5), .7); z0 = h[512, 512]; save_h('mars_near', h - z0, 640)
    a = far['a'].copy(); bad = a < -1e5; m0 = median_filter(np.where(bad, np.median(a[~bad]), a), 21); bad |= np.abs(a - m0) > 90; bad = cv2.dilate(bad.astype(np.uint8), np.ones((5, 5))) > 0; a[bad] = 0; e, n = grid(60000, 1024); k = np.radians(R)
    row, col = ((lat * k + n) - float(far['y'])) / float(far['dy']), (lon * k + e / np.cos(np.radians(lat)) - float(far['x'])) / float(far['dx'])
    v = map_coordinates(a, [row, col], order=1); ok = map_coordinates((~bad).astype(np.float32), [row, col], order=1) > .999; w = gaussian_filter(np.where(ok, 1., 0.), 12); w = np.clip(w * 2 - 1, 0, 1)
    m = mola(e, n); m = gaussian_filter(m, 2); m += np.median((v - m)[w > .99]); v = np.where(ok, v, m + gaussian_filter(np.where(ok, v - m, 0), 5) / (gaussian_filter(ok.astype(np.float32), 5) + 1e-3)); save_h('mars_far', np.where(w > 0, v * w + m * (1 - w), m) - z0, 60000)
    o = eqc(load('gale_ortho'), R, lat, lon)
    for name, L, N in (('mars_c', 256, 2048), ('mars_cm', 780, 1024)):
        e, n = grid(L, N); save_c(name, stretch(gaussian_filter(o(e, n), 0 if L < 300 else .8), .5, 99.7) * 255, 78)

def luna():
    import rasterio
    R, lat, lon = 1737400, .67416, 23.47314; k = np.radians(R)
    with rasterio.open(os.path.join(SRC, 'a11dtm.tif')) as d:
        T = d.transform; e, n = grid(1024, 1024); x, y = (lon - 180) * k + e, lat * k + n
        c0, r0 = int((x.min() - T.c) / 2) - 2, int((T.f - y.max()) / 2) - 2; a = d.read(1, window=((r0, r0 + 1040), (c0, c0 + 1040)))
        h = map_coordinates(a, [(T.f - y) / 2 - r0 - .5, (x - T.c) / 2 - c0 - .5], order=1, mode='nearest')
    h = gaussian_filter(h, .6); z0 = h[512, 512]; save_h('moon_near', h - z0, 1024)
    e, n = grid(60000, 512); f = gaussian_filter(eqc(load('moon_far'), R, lat, lon)(e, n) * .5, .5); save_h('moon_far', f - f[256, 256], 60000)

def mercurio():
    import rasterio
    R, lat, lon = 2439400, 30.0799, 163.2407; k = np.radians(R)   # borde sur del cráter
    with rasterio.open(os.path.join(SRC, '..', 'raw', 'mercdem.tif')) as d:
        T = d.transform; c0, r0 = int((lon * k - 190000 - T.c) / T.a), int((T.f - lat * k - 150000) / -T.e); a = d.read(1, window=((r0, r0 + 460), (c0, c0 + 580)))
    z = {'a': a, 'x': T.c + (c0 + .5) * T.a, 'y': T.f + (r0 + .5) * T.e, 'dx': T.a, 'dy': T.e}; s = eqc(z, R, lat, lon)
    # El modelo de elevación solo resuelve el cráter como un hoyo escalonado: se conserva su profundidad y se regulariza la forma
    CE, CN, RC = 1500, 20300, 20400; e, n = grid(120000, 512); dem = gaussian_filter(s(e, n), 1.5); r = np.hypot(e - CE, n - CN)
    floor, plain = np.median(dem[(r < 11000) & (r > 5000)]), np.median(dem[(r > 38000) & (r < 60000)]); D = plain - floor; print('Apollodorus: profundidad', D)
    def crater(e, n):
        x, y = e - CE, n - CN; a = np.arctan2(y, x); q = np.hypot(x, y) / (RC * (1 + .018 * np.sin(3 * a + 1.37) + .012 * np.sin(7 * a + .4) + .009 * np.sin(13 * a + 1.0) + .006 * np.sin(29 * a) + .004 * np.sin(61 * a + 2)))
        w = np.clip((1 - q) / .36, 0, 1); steps = w + .035 * np.sin(w * 2 * np.pi * 3.2) * (1 - w) * np.clip(w * 6, 0, 1); inside = -(D + 380) * (1 - (1 - np.clip(steps, 0, 1)) ** 1.9) + 380
        peak = 620 * np.exp(-(np.hypot(x - 300, y + 200) / 2300) ** 2); return np.where(q < 1, inside + peak, 380 * np.clip(q, 1, None) ** -3.4)
    w = np.clip((r / RC - 1.35) / .8, 0, 1); w = w * w * (3 - 2 * w); base = dem * w + plain * (1 - w)
    f = base + crater(e, n) + fbm(512, 5, 2.4) * 22; z0 = f[256, 256]; h = craters(np.zeros_like(f), 120000, 1500, 7000, .03, 3, 6000); save_h('mercury_far', f - z0 + h * np.clip(r / RC - .75, 0, 1), 120000)
    e, n = grid(1024, 1024); h = gaussian_filter(crater(e, n), 45) + fbm(1024, 6, 2.6) * 3.2; h -= h[512, 512]; h = craters(h, 1024, 7, 260, .13, 4, 6); h = gaussian_filter(h, .7); save_h('mercury_near', h - h[512, 512], 1024)
    e, n = grid(120000, 1024); save_c('mercury_cf', stretch(eqc(load('merc_alb'), R, lat, lon)(e, n), .5, 99.8) * 255)

def tierra():
    E0, N0 = 500, -850                                 # desplazamiento desde 22,92° S 68,29° O hasta un punto con vista despejada al Licancabur
    def s(a, L, order=1): N = a.shape[0]; return lambda e, n: map_coordinates(a, [(L - n) / (2 * L) * N - .5, (e + L) / (2 * L) * N - .5], order=order, mode='nearest')
    d, f = load('atac_dnear')['a'], load('atac_dfar')['a']; e, n = grid(4000, 1024); h = gaussian_filter(s(d, 5000)(e + E0, n + N0), 1); z0 = h[512, 512]; save_h('earth_near', h - z0, 4000)
    e, n = grid(58000, 1024); save_h('earth_far', gaussian_filter(s(f, 60000)(e + E0, n + N0), .6) - z0, 58000)
    c = load('atac_near')['a']; e, n = grid(4000, 1024); save_c('earth_c', np.dstack([s(c[i].astype(np.float32), 5000)(e + E0, n + N0) for i in range(3)]), 86)
    z = load('atac_far2'); c = z['a'].transpose(1, 2, 0); Lc = float(z['L'])
    e, n = grid(50000, 1024); save_c('earth_cf', np.dstack([s(c[..., i].astype(np.float32), Lc)(e + E0, n + N0) for i in range(3)]), 84)

def venus():
    h = fbm(1024, 21, 2.7) * 2.6; r = fbm(1024, 22, 2.2); h += np.floor(r * 2.2 + fbm(1024, 23, 1.8) * .25) * .35; h = gaussian_filter(h, .8); save_h('venus_near', h - h[512, 512], 1024)
    f = fbm(512, 24, 2.6) * 120; f += np.clip(np.hypot(*grid(60000, 512)) / 60000 - .45, 0, 1) * 500 * (fbm(512, 25, 3) * .5 + .5); save_h('venus_far', gaussian_filter(f - f[256, 256], 1), 60000)

def modulo():
    """Etapa de descenso del módulo lunar, a partir del modelo de la NASA: colores por vértice y menos polígonos."""
    import base64, trimesh, fast_simplification
    s = trimesh.load(os.path.join(SRC, 'lm.glb')); k = 1.4; P, C, F = [], [], []; base = 0
    for node in s.graph.nodes_geometry:
        T, g = s.graph[node]; m = s.geometry[g]; v = trimesh.transform_points(m.vertices, T); lo, hi = v[:, 1].min(), v[:, 1].max()
        if hi * k > 3.75 or lo * k > 3.0: continue
        mat = m.visual.material; t = getattr(mat, 'baseColorTexture', None); c = np.array(t.convert('RGB').resize((1, 1)).getpixel((0, 0)) if t else (mat.baseColorFactor if mat.baseColorFactor is not None else [150, 150, 150, 255])[:3])
        w = trimesh.Trimesh(v, m.faces, process=True); w.merge_vertices(); v, f = w.vertices.astype(np.float32), w.faces.astype(np.int32)
        if len(f) > 260: v, f = fast_simplification.simplify(v, f, target_reduction=.6)
        P.append(v); C.append(np.tile(c, (len(v), 1))); F.append(f + base); base += len(v)
    P, C, F = np.vstack(P) * k, np.vstack(C), np.vstack(F); P[:, 1] -= P[:, 1].min(); print('módulo', len(P), 'vértices', len(F), 'caras', P.min(0), P.max(0))
    q = np.round(P * 4000).astype('<i2'); enc = lambda a: base64.b64encode(a.tobytes()).decode()
    json.dump({'scale': 1 / 4000, 'p': enc(q), 'c': enc(C.astype(np.uint8)), 'i': enc(F.astype('<u2' if len(P) < 65536 else '<u4')), 'big': len(P) >= 65536}, open(f'{OUT}/lm.json', 'w'))

for f in (marte, luna, mercurio, tierra, venus, modulo):                # con nombres adicionales se regeneran solo esos sitios
    if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]: f()
json.dump(META, open(f'{OUT}/sites.json', 'w'), separators=(',', ':')); print(json.dumps(META))
