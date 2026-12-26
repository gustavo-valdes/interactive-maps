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

# --- ríos ------------------------------------------------------------------------
def geodesic(mask, src, px):
    """Distancia (m) hasta src por dentro de la máscara."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    N, M = mask.shape; ids = -np.ones(mask.shape, np.int64); ids[mask] = np.arange(mask.sum()); I, J, W = [], [], []
    for dj, di in ((0, 1), (1, 0), (1, 1), (1, -1)):
        a = ids[:N - dj, max(0, -di):M - max(0, di)]; b = ids[dj:, max(0, di):M + min(0, di)]; ok = (a >= 0) & (b >= 0); I.append(a[ok]); J.append(b[ok]); W.append(np.full(ok.sum(), np.hypot(di, dj) * px))
    g = coo_matrix((np.concatenate(W), (np.concatenate(I), np.concatenate(J))), shape=(mask.sum(),) * 2).tocsr(); d = dijkstra(g, directed=False, indices=np.unique(ids[src & mask]), min_only=True)
    o = np.full(mask.shape, np.inf, np.float32); o[mask] = d; return o
def signed(mask, px): m = mask.astype(np.uint8); return (cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)) * px
def save_river(name, level, fx, fz, dist, foam, L):
    """Agua: nivel en 16 bits y espuma. Corriente: dirección (este, sur) y distancia a la orilla, 2 unidades por metro."""
    lo, hi = float(level.min()), float(level.max()); q = np.round((level - lo) / (hi - lo) * 65535).astype(np.uint16); u8 = lambda a: np.clip(np.round(a), 0, 255).astype(np.uint8)
    Image.fromarray(np.dstack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), u8(foam * 255)])).save(f'{OUT}/{name}_water.webp', lossless=True, quality=100, method=6)
    META[name + '_water'] = {'L': L, 'n': level.shape[0], 'lo': round(lo, 3), 'hi': round(hi, 3)}
    Image.fromarray(np.dstack([u8(fx * 127 + 128), u8(fz * 127 + 128), u8(128 + dist * 2)])).save(f'{OUT}/{name}_flow.webp', lossless=True, quality=100, method=6)
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def baker():
    """Salto del río Baker y confluencia con el Nef: cauce, color y rápidos según la imagen Sentinel-2."""
    E0, N0, L, N = 66, 84, 1600, 1024; px = 2 * L / N
    def s(a, l, order=1): n0 = a.shape[0]; return lambda e, n: map_coordinates(a.astype(np.float32), [(l - n) / (2 * l) * n0 - .5, (e + l) / (2 * l) * n0 - .5], order=order, mode='nearest')
    z = load('bk_near'); v = z['visual'].astype(np.float32); nir = z['nir'][0].astype(np.float32); g = v[1] / 255 * 3558; e, n = grid(L, N); E, M = e + E0, n + N0
    nd = s((g - nir) / (g + nir + 1), 2560, 3)(E, M); rgb = np.dstack([s(v[i], 2560, 3)(E, M) for i in range(3)]); white = sm(150, 235, rgb.min(2))
    X, Y = E / 5 + 512, 512 - M / 5                                                    # píxeles de la imagen de trabajo (5 m)
    m = (nd > .12) | ((white > .3) & (nd > -.08)) | ((X > 497) & (X < 522) & (Y > 494) & (Y < 522) & (white > .05)); m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    k, lab, st, _ = cv2.connectedComponentsWithStats(m); m = lab == 1 + np.argmax(st[1:, 4]); m = gaussian_filter(m.astype(np.float32), 1.1) > .5
    k, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8)); m = lab == 1 + np.argmax(st[1:, 4]); print('agua', m.mean(), k)
    out = m & (e > L - 3 * px); d = geodesic(m, out, px); lip = (X - 497) * 25 + (Y - 503) * 9 < 0                              # aguas arriba del salto
    up = m & lip & (Y < 512); k, lab, st, _ = cv2.connectedComponentsWithStats(up.astype(np.uint8)); up = lab == lab[tuple(np.argwhere(up)[np.argmin(np.hypot(*(np.argwhere(up) - np.array([(1600 - (512 - 492) * 5 + N0) / px, ((485 - 512) * 5 - E0 + 1600) / px])).T))])]
    dem = s(load('bk_dnear')['a'], 2560)(E, M); base = gaussian_filter(dem, 1.5); D0 = d[up].min(); print('salto a', D0, 'm de la salida')
    nef = m & ~up & (d > np.min(d[m & (np.hypot(X - 524, Y - 530) < 3)])); down = m & ~up & ~nef
    def profile(sel, start, lo, hi):                                                    # nivel que solo baja aguas abajo
        q = d[sel]; h = base[sel]; b = np.arange(start, q.max() + 30, 30); v = np.array([np.percentile(h[(q >= a - 30) & (q < a + 60)], 25) if ((q >= a - 30) & (q < a + 60)).any() else np.nan for a in b]); v = np.interp(b, b[~np.isnan(v)], v[~np.isnan(v)])
        v = np.maximum.accumulate(np.clip(gaussian_filter(v, 2), lo, hi)); return lambda x: np.interp(x, b, v)
    pool = 179.; DROP = 9.; lev = np.full(m.shape, np.nan, np.float32); fd = profile(down, 0, 100, pool); top = fd(d[down].max()); print('perfil', [round(float(fd(x)), 1) for x in range(0, 1700, 200)])
    lev[down] = fd(d[down]) + (pool - top) * sm(0, 1, d[down] / d[down].max()); dn = d[nef].min(); lev[nef] = pool + np.minimum(6, .012 * (d[nef] - dn)); lev[up] = pool + DROP + .0012 * (d[up] - D0)
    from scipy.ndimage import distance_transform_edt; idx = distance_transform_edt(~m, return_distances=False, return_indices=True); full = lev[tuple(idx)]
    level = gaussian_filter(full, 1.1); sd = signed(m, px); fall = np.hypot(*np.gradient(level, px)); foam = np.clip(np.maximum(white, sm(.05, .4, fall)), 0, 1); foam = gaussian_filter(np.where(m, foam, 0), .8)
    dd = np.where(np.isfinite(d), d, 0); w = gaussian_filter(m.astype(np.float32), 2) + 1e-3; ds = gaussian_filter(dd, 2) / w; gy, gx = np.gradient(ds, px); q = np.hypot(gx, gy) + 1e-3; width = np.maximum(12, 2 * gaussian_filter(np.maximum(sd, 0), 6) * 2); sp = np.clip(38 / width, .22, 1) * m; fx, fz = [gaussian_filter(-a / q * sp, 1) for a in (gx, gy)]
    # Relieve: cauce bajo el agua y riberas por encima de ella
    land = base + 0; bank = full + .5 + 2.4 * sm(0, 16, -sd) - 60 * sm(40, 110, -sd); rock = fbm(N, 61, 1.7); land = np.maximum(land, bank); land = np.where(sd < 0, np.minimum(land, full + 1.0 + np.abs(sd) * .6 + 40 * sm(60, 160, -sd)), land)
    bed = level - np.minimum(4.5, .35 + .17 * np.maximum(sd, 0)) - np.maximum(0, rock) * .3; h = np.where(m, bed, gaussian_filter(land, .6) + rock * .8 * sm(2, 30, -sd))
    h = np.where(m, h, np.maximum(h, level + .25 * sm(0, 4, -sd))); z0 = float(h[512, 512]); print('origen', z0, 'nivel', level[512, 512], 'orilla a', -sd[512, 512]); save_h('baker_near', h - z0, L); save_river('baker', level - z0, fx, fz, sd, foam, L)
    e, n = grid(58000, 1024); save_h('baker_far', gaussian_filter(s(load('bk_dfar')['a'], 60000)(e + E0, n + N0), .6) - z0, 58000)
    save_c('baker_c', rgb, 88); e, n = grid(50000, 1024); z = load('bk_far'); save_c('baker_cf', np.dstack([s(z['a'][i], float(z['L']))(e + E0, n + N0) for i in range(3)]), 84)

def jezero():
    R, lat, lon, L = 3396190, 18.43811364273689, 77.41356702209737, 1280
    near, z = eqc(load('jez_dem'), R, lat, lon), load('jez_ctx'); e, n = grid(L, 1024); h = gaussian_filter(median_filter(near(e, n), 5), .6); z0 = float(h[512, 512]); save_h('jezero_near', h - z0, L)
    a = z['a'].copy(); a[a < -1e5] = np.median(a); k = np.radians(R); e, n = grid(45000, 1024)      # proyección con paralelo base 18,4663°
    f = map_coordinates(a, [(lat * k + n - float(z['y'])) / float(z['dy']), (lon * k * np.cos(np.radians(18.4663)) + e - float(z['x'])) / float(z['dx'])], order=1, mode='nearest'); f = gaussian_filter(f, .8)
    x = (lon * k * np.cos(np.radians(18.4663)) + e - float(z['x'])); w = sm(-1500, 2500, x); f = f * w + (gaussian_filter(f, 40) + fbm(1024, 111, 2.4) * 60) * (1 - w)      # al oeste de los datos: relieve genérico, oculto tras el borde del cráter
    e2, n2 = grid(L, 128); c = map_coordinates(f, [(45000 - n2) / 90000 * 1024 - .5, (e2 + 45000) / 90000 * 1024 - .5], order=1); print('desfase CTX', np.median(near(e2, n2) - c)); save_h('jezero_far', f + np.median(near(e2, n2) - c) - z0, 45000)
    save_c('jezero_c', stretch(load('jez_o1')['a'].astype(np.float32), .5, 99.7) * 255, 78); save_c('jezero_cm', stretch(load('jez_o2')['a'].astype(np.float32), .5, 99.7) * 255, 80)

def axis(e, n, az): a = np.radians(az); return e * np.sin(a) + n * np.cos(a), e * np.cos(a) - n * np.sin(a)      # a lo largo y a la derecha del rumbo
def titan():
    """Tramo de cañón generado con las dimensiones medidas por el radar de la Cassini en Vid Flumina."""
    AZ, W = 318, 46
    def path(s): return 150 * np.sin(s / 520 + .55) + 62 * np.sin(s / 213 + 2.1) + 900 * np.sin(s / 7100) * sm(1500, 6000, np.abs(s))
    p0 = path(0.)
    def geo(e, n):
        s, d = axis(e, n, AZ); d = d - (W + 13); c = path(s) - p0; sl = (path(s + 5) - path(s - 5)) / 10; q = (d - c) / np.sqrt(1 + sl ** 2)
        s2, d2 = axis(e, n, AZ + 74); c2 = 90 * np.sin(s2 / 260) + 300 * np.sin(s2 / 2600); trib = np.where(s2 > 0, np.abs(d2 - c2 - 640) * .9, np.hypot(s2, d2 - c2 - 640)); return s, q, sl, trib
    def shape(e, n, N, amp):
        s, q, sl, trib = geo(e, n); L = e.max(); big = fbm(N, 71, 2.5); a = np.minimum(np.abs(q), trib + 25); wob = fbm(N, 72, 2.3) * amp
        r = np.maximum(0, a - 105 - wob); D = 380 + 40 * big; w = 1 - np.exp(-r / 290); lay = w * 7; st = np.floor(lay) + sm(.25, .8, lay - np.floor(lay)); w = w * .55 + st / 7 * .45
        return s, q, sl, w * D + 60 * big * sm(200, 1500, a)
    L, N = 2048, 1024; e, n = grid(L, N); s, q, sl, wall = shape(e, n, N, 26); sd = W + 7 * np.sin(s / 61) + 4 * np.sin(s / 23 + 1) - np.abs(q); level = -.00035 * s
    gully = np.abs(fbm(N, 73, 2.5)); h = level + np.where(sd > 0, -np.minimum(5, .12 + .09 * sd), .10 + 2.6 * (1 - np.exp(sd / 26)) + wall - gully * 9 * sm(20, 120, wall) * sm(330, 160, wall)) + fbm(N, 74, 1.6) * .18 * sm(3, 30, -sd)
    z0 = float(h[512, 512]); save_h('titan_near', h - z0, L); sp = .55 * sm(0, 12, sd); k = np.sqrt(1 + sl ** 2); a = np.radians(AZ); de, dn = (np.sin(a) + sl * np.cos(a)) / k, (np.cos(a) - sl * np.sin(a)) / k; save_river('titan', level - z0, de * sp, -dn * sp, sd, 0 * sd, L); print('titan origen', z0, 'orilla', -sd[512, 512])
    e, n = grid(60000, 1024); s, q, sl, wall = shape(e, n, 1024, 0); save_h('titan_far', gaussian_filter(wall, .5) - .00035 * s * (np.abs(s) < 20000) - z0, 60000)

def io():
    """Canal de lava generado; el color lejano procede del mosaico Galileo-Voyager de 1 km."""
    AZ, W, L, N = 236, 15, 1536, 1024
    path = lambda s: 60 * np.sin(s / 170 + 1.2) + 24 * np.sin(s / 71) + 9 * np.sin(s / 27 + 2)
    e, n = grid(L, N); s, d = axis(e, n, AZ); c = path(s) - path(0.); sl = (path(s + 2) - path(s - 2)) / 4; q = (d - (W + 21) - c) / np.sqrt(1 + sl ** 2); wid = W + 4 * np.sin(s / 47 + 1) + 3 * np.sin(s / 19); sd = wid - np.abs(q)
    s2 = s + 210; c2 = -.42 * s2 - 30 * np.sin(s2 / 90); q2 = np.where(s2 > 0, (d - (W + 21) - c - c2) / 1.08, 1e4); sd2 = 7 + 2 * np.sin(s2 / 31) - np.abs(q2); sd2 = np.minimum(sd2, (430 - s2) / 6); two = sd2 > sd; sd = np.maximum(sd, sd2)      # brazo secundario
    level = -.006 * s; f = fbm(N, 81, 3.1); lobe = sm(-.1, .12, f + sm(420, 110, np.abs(q)) * 5 - .55); rough = fbm(N, 82, 1.4); plates = np.abs(fbm(N, 83, 1.8))
    h = level + np.where(sd > 0, -1.5, .15 + 1.5 * sm(0, 7, -sd) * np.exp(sd / 40) + (lobe - 1) * 5 + rough * .22 * sm(1, 10, -sd) - sm(.12, 0, plates) * .5 * lobe * sm(3, 12, -sd) + .8 * f * (1 - lobe))
    z0 = float(h[512, 512]); save_h('io_near', h - z0, L); k = np.sqrt(1 + sl ** 2); a = np.radians(AZ); de, dn = (np.sin(a) + sl * np.cos(a)) / k, (np.cos(a) - sl * np.sin(a)) / k; sp = np.where(two, .35, .6) * sm(0, 7, sd); save_river('io', level - z0, de * sp, -dn * sp, sd, 0 * sd, L); print('io origen', z0, 'orilla', -sd[512, 512])
    e, n = grid(60000, 512); f = fbm(512, 84, 2.6) * 26; r = np.hypot(e, n); s, d = axis(e, n, AZ); save_h('io_far', -.006 * s * np.exp(-r / 9000) + f * sm(1500, 9000, r) - 5 + 130 * sm(.4, .62, fbm(512, 85, 2.8) * .5) * sm(9000, 16000, r) - z0, 60000)
    z = load('io'); a = z['a'].astype(np.float32); R, lat, lon = 1821460, -50.2862, -57.2952; e, n = grid(60000, 256); q = lambda i: eqc({'a': a[i], **{k: z[k] for k in ('x', 'y', 'dx', 'dy')}}, R, lat, lon)(e, n); save_c('io_cf', np.dstack([q(i) for i in range(3)]), 90)

def encelado():
    """Surco generado con las medidas publicadas: dos crestas paralelas de 100 a 150 m y un valle en V, en unos 5 km."""
    AZ = 258
    def shape(e, n, N):
        s, d = axis(e, n, AZ); d = d - 640 + 60 * np.sin(s / 900) + 25 * np.sin(s / 310 + 1) + 700 * np.sin(s / 21000) * sm(2000, 9000, np.abs(s)); a = np.abs(d); v = 1 + .22 * np.sin(s / 700 + np.sign(d) * 1.3) + .1 * np.sin(s / 260)
        ridge = 135 * v * np.where(a < 640, 1 - (1 - a / 640) * 2.9, np.exp(-(np.maximum(0, a - 640) / 900) ** 1.5)); return s, d, a, ridge
    L, N = 2048, 1024; e, n = grid(L, N); s, d, a, r = shape(e, n, N); f = fbm(N, 91, 2.2); g = fbm(N, 92, 1.5)
    rib = np.abs(np.sin(s / 34 + f * 1.4 + d / 130)); h = r + f * 7 + g * .55 - (1 - rib) ** 3 * 9 * sm(60, 260, a) * sm(900, 560, a) - 26 * np.exp(-(a / 20) ** 2); z0 = float(h[512, 512]); save_h('enceladus_near', h - z0, L)
    e, n = grid(60000, 1024); s, d, a, r = shape(e, n, 1024); f = fbm(1024, 93, 2.0); band = sum(110 * np.exp(-((np.abs(d - D) - 700) / 600) ** 2) for D in (-35000, 35000)); groove = np.sin(d / 520 + f * 2.2 + 3 * np.sin(s / 9000)) * 38 * sm(2600, 5000, a); save_h('enceladus_far', r + groove + f * 24 + band - z0, 60000)

def pluton():
    """Borde de Sputnik Planitia: montañas del modelo de 300 m de la New Horizons; hoyos y grietas de la llanura, generados."""
    R, lat, lon = 1188300, 18.21, 161.78; z = load('pluto_dem'); d = z['a'].astype(np.float32); d[d < -30000] = -1171; img = load('pluto_img')
    def cut(q): return eqc({'a': q, **{k: z[k] for k in ('x', 'y', 'dx', 'dy')}}, R, lat, lon, 180)
    e, n = grid(60000, 1024); h = cut(d)(e, n); g = cut(img['a'])(e, n); soft = gaussian_filter(h, 9); up = sm(-820, -420, soft); up = np.maximum(up, sm(-700, -250, gaussian_filter(h, 3)) * sm(-1000, -800, soft)); print('centro', soft[512, 512], up[512, 512], 'máx', h.max())
    dist = cv2.distanceTransform((up < .5).astype(np.uint8), cv2.DIST_L2, 5) * 117.; print('montaña a', dist[512, 512]); plain = -1130 + gaussian_filter(h - gaussian_filter(h, 30), 14) * .5
    f = plain * (1 - up) + (gaussian_filter(h, 1.2) + (np.abs(fbm(1024, 101, 2.1)) * -170 + fbm(1024, 102, 1.6) * 28)) * up; z0 = float(f[512, 512]); f = f - z0; save_c('pluto_cf', g, 86)
    L = 2048; E, M = grid(L, 1024); r = np.random.default_rng(7); near = map_coordinates(f, [(60000 - M) / 120000 * 1024 - .5, (E + 60000) / 120000 * 1024 - .5], order=1); H = np.zeros_like(near)
    for _ in range(2600):                                                                  # hoyos de sublimación alargados
        x, y, a = *r.uniform(-L, L, 2), .5 + r.normal() * .35; b = r.uniform(9, 34); l = b * r.uniform(1.2, 3.2)
        if np.hypot(x, y) < l + 14: continue
        i0, i1, j0, j1 = [int(np.clip(v, 0, 1024)) for v in ((x - l + L) / 4, (x + l + L) / 4 + 2, (L - y - l) / 4, (L - y + l) / 4 + 2)]; X, Y = E[j0:j1, i0:i1] - x, M[j0:j1, i0:i1] - y; u, v = X * np.cos(a) + Y * np.sin(a), -X * np.sin(a) + Y * np.cos(a)
        H[j0:j1, i0:i1] = np.minimum(H[j0:j1, i0:i1], -b * .30 * sm(1, .45, np.sqrt((u / l) ** 2 + (v / b) ** 2)))
    s, q = axis(E, M, 20); tr = np.abs(q + 330 + 60 * np.sin(s / 400)); H += -22 * np.exp(-(tr / 45) ** 2) + 7 * np.exp(-((tr - 110) / 60) ** 2); H *= sm(L, L * .62, np.maximum(np.abs(E), np.abs(M)) + fbm(1024, 104, 2.4) * 160); near = near + H + fbm(1024, 103, 2.2) * 1.3;   # los hoyos se espacian hacia el borde del mapa cercano
    near -= near[512, 512]; save_h('pluto_near', near, L); save_h('pluto_far', f, 60000)

for f in (marte, luna, mercurio, tierra, venus, modulo, baker, jezero, titan, io, encelado, pluton):                # con nombres adicionales se regeneran solo esos sitios
    if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]: f()
json.dump(META, open(f'{OUT}/sites.json', 'w'), separators=(',', ':')); print(json.dumps(META))
