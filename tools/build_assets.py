#!/usr/bin/env python3
"""Genera public/tex y public/data a partir de los originales descargados.

Uso: python3 tools/build_assets.py <carpeta_originales> [tarea ...]
Convención de salida: equirrectangular, longitud 0 al centro, este a la derecha.
Las fuentes de cada archivo están en CREDITS.md.
"""
import csv, json, os, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
RAW = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
TEX, DATA = os.path.join(ROOT, 'tex'), os.path.join(ROOT, 'data')

def src(f): return os.path.join(RAW, f)

def load(f, width):
    if f.endswith('.jpg'):
        im = Image.open(src(f)); im.draft('RGB', (width, width // 2))
        return im.convert('RGB').resize((width, width // 2), Image.LANCZOS)
    import tifffile
    a = tifffile.memmap(src(f), mode='r')
    if a.ndim == 3 and a.shape[0] == 3: a = np.moveaxis(a, 0, -1)
    k = max(1, a.shape[1] // width)                     # promedio de bloques
    h, w = a.shape[0] // k * k, a.shape[1] // k * k
    if k > 1:
        rows = [a[y:y + 256 * k][:, :w].reshape((-1, k, w // k, k) + a.shape[2:]).mean((1, 3)) for y in range(0, h - h % (256 * k), 256 * k)]
        r = h % (256 * k)
        if r: rows.append(a[h - r:h][:, :w].reshape((-1, k, w // k, k) + a.shape[2:]).mean((1, 3)))
        a = np.concatenate(rows)
    return Image.fromarray(np.asarray(a).round().astype(np.uint8)).resize((width, width // 2), Image.LANCZOS)

def save(im, name, q=82): im.save(os.path.join(TEX, name + '.webp'), quality=q, method=4)

def grade(im, sat=1.0, gain=(1, 1, 1), contrast=1.0):
    a = np.asarray(im.convert('RGB'), np.float32) / 255
    l = (a @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    a = (l + (a - l) * sat)
    m = a.mean()
    a = (m + (a - m) * contrast) * np.array(gain, np.float32)
    return Image.fromarray((a.clip(0, 1) * 255).round().astype(np.uint8))

def ramp(im, dark, light, gamma=1.0):
    """Colorea un mosaico pancromático entre dos tonos según su luminancia."""
    l = (np.asarray(im.convert('L'), np.float32) / 255)[..., None] ** gamma
    a = np.array(dark, np.float32) * (1 - l) + np.array(light, np.float32) * l
    return Image.fromarray((a * l ** .55).clip(0, 255).round().astype(np.uint8))

def fill(im, level=None):
    """Rellena zonas sin datos (negro) con el promedio y un borde difuso."""
    import cv2
    a = np.asarray(im).astype(np.float32); g = a if a.ndim == 2 else a.mean(-1)
    m = cv2.erode((g > 6).astype(np.float32), np.ones((5, 5)))
    m = cv2.GaussianBlur(m, (0, 0), 6) * m
    avg = a[g > 6].mean(0) if level is None else level
    if a.ndim == 3: m = m[..., None]
    return Image.fromarray((a * m + avg * (1 - m)).round().astype(np.uint8))

def roll(im):
    return Image.fromarray(np.roll(np.asarray(im), im.width // 2, 1))

def out(im, name, hd=None, q=82):
    if name in ('mercury', 'moon'): q = 68          # mapas muy ruidosos: evita archivos de 10 MB
    save(im.resize((2048, 1024), Image.LANCZOS), name + '_2k', q)
    if hd: save(im if im.width == hd else im.resize((hd, hd // 2), Image.LANCZOS), name + '_hd', q)

# --- mapas de color ---------------------------------------------------------
def t_mercury(): out(grade(load('8k_mercury.jpg', 8192), .9, (1.02, .98, .93)), 'mercury', 8192)
def t_venus(): out(grade(load('4k_venus_atmosphere.jpg', 4096), .62, (1.12, 1.12, 1.16), .5), 'venus', 4096)
def t_moon(): out(grade(load('8k_moon.jpg', 8192), .7, (1.0, .97, .92)), 'moon', 8192)
def t_mars(): out(grade(load('8k_mars.jpg', 8192), .60, (.98, 1.04, .98), .92), 'mars', 8192)
def t_jupiter(): out(grade(load('8k_jupiter.jpg', 8192), .85, (1.06, 1.0, .92)), 'jupiter', 8192)
def t_saturn(): out(grade(load('8k_saturn.jpg', 4096), .9, (1, .97, .9)), 'saturn', 4096)
def t_uranus(): out(grade(load('2k_uranus.jpg', 2048), .55, (1.04, 1.04, 1.02), .6), 'uranus')
def t_neptune(): out(ramp(load('2k_neptune.jpg', 2048), (132, 170, 205), (236, 250, 255), .75), 'neptune')
def t_earth():
    out(grade(load('8k_earth_daymap.jpg', 8192), .85), 'earth', 8192)
def t_clouds(): out(load('8k_earth_clouds.jpg', 8192).convert('L'), 'earth_clouds', 8192, 78)
def t_night(): out(load('8k_earth_nightmap.jpg', 8192), 'earth_night', 8192, 80)
def t_sun(): out(load('8k_sun.jpg', 4096), 'sun', 4096)
def t_io(): out(fill(load('Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif', 4096)), 'io', 4096)
def t_europa(): out(ramp(roll(fill(load('Europa_Voyager_GalileoSSI_global_mosaic_500m.tif', 4096))), (118, 74, 44), (246, 238, 222)), 'europa', 4096)
def t_ganymede(): out(grade(roll(fill(load('Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif', 4096))), .75), 'ganymede', 4096)
def t_callisto(): out(ramp(roll(fill(load('Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif', 4096))), (92, 74, 58), (226, 212, 190)), 'callisto', 4096)
def t_enceladus(): out(ramp(fill(load('Enceladus_Cassini_mosaic_global_110m.tif', 4096)), (196, 206, 212), (255, 255, 255), .8), 'enceladus', 4096)
def t_tethys(): out(ramp(fill(load('Tethys_Cassini_mosaic_global_293m.tif', 4096)), (200, 198, 190), (250, 248, 242), .9), 'tethys', 4096)
def t_dione(): out(ramp(fill(load('Dione_Cassini_Voyager_mosaic_global_154m.tif', 4096)), (170, 166, 158), (246, 244, 238), .9), 'dione', 4096)
def t_rhea(): out(ramp(fill(load('Rhea_Cassini_Voyager_mosaic_global_417m.tif', 4096)), (168, 160, 150), (244, 240, 232), .9), 'rhea', 4096)
def t_iapetus(): out(ramp(fill(load('Iapetus_Cassini_Voyager_mosaic_global_783m.tif', 4096)), (70, 46, 32), (255, 250, 238), 1.25), 'iapetus', 4096)
def t_titan(): out(ramp(roll(fill(load('Titan_ISS_P19658_Mosaic_Global_4km.tif', 2048))), (150, 92, 34), (240, 178, 92), .8), 'titan')
def t_triton(): out(grade(fill(load('Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif', 4096), (188, 176, 168)), .3, (1.08, 1.0, .95)), 'triton', 4096)
def t_pluto(): out(ramp(roll(fill(load('Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 4096))), (128, 72, 44), (255, 244, 224), .7), 'pluto', 4096)
def t_charon(): out(ramp(fill(load('Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif', 4096)), (112, 94, 82), (214, 206, 198)), 'charon', 4096)
def t_ceres(): out(ramp(roll(fill(load('Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif', 4096))), (74, 70, 66), (190, 184, 176)), 'ceres', 4096)
def t_phobos(): out(ramp(fill(load('Phobos_Viking_Mosaic_40ppd_DLRcontrol.tif', 2048)), (84, 70, 60), (176, 156, 138)), 'phobos')

# --- relieve: pendiente este (R), pendiente norte (G), extra (B) ------------
def slopes(h, radius_m, name, extra=None, width=4096):
    import cv2
    h = cv2.resize(h.astype(np.float32), (width, width // 2), interpolation=cv2.INTER_AREA)
    lat = (.5 - (np.arange(width // 2) + .5) / (width // 2)) * np.pi
    dx = 2 * np.pi * radius_m * np.maximum(np.cos(lat), .03)[:, None] / width
    dy = np.pi * radius_m / (width // 2)
    se = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * dx)
    p = np.pad(h, ((1, 1), (0, 0)), 'edge'); sn = (p[:-2] - p[2:]) / (2 * dy)
    k = float(np.percentile(np.hypot(se, sn), 99.8))
    enc = lambda s: (s / k * .5 + .5).clip(0, 1) * 255
    b = np.full_like(se, 128) if extra is None else cv2.resize(extra.astype(np.float32), (width, width // 2), interpolation=cv2.INTER_AREA)
    im = Image.fromarray(np.stack([enc(se), enc(sn), b], -1).round().astype(np.uint8))
    out(im, name + '_relief', width, 90)
    return {name: round(k, 5)}

def t_r_moon():
    h = np.fromfile(src('ldem16.img'), '<i2').reshape(2880, 5760) * .5
    return slopes(np.roll(h, 2880, 1), 1737400, 'moon')
def t_r_mars():
    h = np.fromfile(src('mola16.img'), '>i2').reshape(2880, 5760)
    return slopes(np.roll(h, 2880, 1), 3389500, 'mars')
def t_r_mercury():
    import tifffile
    h = tifffile.imread(src('mercdem.tif'))[::2, ::2].astype(np.float32)
    h[h < -20000] = 0
    return slopes(h, 2439400, 'mercury')
def t_r_earth():
    import tifffile
    n = tifffile.imread(src('8k_earth_normal_map.tif'))[::2, ::2].astype(np.float32) / 127.5 - 1
    w = tifffile.imread(src('8k_earth_specular_map.tif'))[::2, ::2, 0]
    z = np.maximum(n[..., 2], .2); se, sn = -n[..., 0] / z, -n[..., 1] / z
    k = float(np.percentile(np.hypot(se, sn), 99.8))
    enc = lambda s: (s / k * .5 + .5).clip(0, 1) * 255
    out(Image.fromarray(np.stack([enc(se), enc(sn), w], -1).round().astype(np.uint8)), 'earth_relief', 4096, 90)
    return {'earth': round(k, 5)}

# --- cielo, anillos y catálogos ---------------------------------------------
def t_milky():
    import OpenEXR
    with OpenEXR.File(src('milky.exr')) as f:
        ch = f.channels(); a = ch['RGB'].pixels if 'RGB' in ch else np.stack([ch[c].pixels for c in 'RGB'], -1)
    a = np.asarray(a, np.float32); m = float(np.percentile(a, 99.9))
    save(Image.fromarray(((a / m).clip(0, 1) ** .5 * 255).round().astype(np.uint8)), 'milkyway', 88)
    print('vía láctea', a.shape, 'máx', m)

def t_rings():
    a = np.asarray(Image.open(src('8k_saturn_ring_alpha.png')), np.float32)
    l = a[250]; al = l[:, 3]
    cass = 5200 + int(np.argmin(np.diff(np.convolve(al, np.ones(9) / 9, 'same'))[5200:5600]))   # borde externo del anillo B: 117 580 km
    aout = 7550 + int(np.argmin(np.diff(np.convolve(al, np.ones(9) / 9, 'same'))[7550:7850]))   # borde externo del anillo A: 136 775 km
    k = (136775 - 117580) / (aout - cass); inner = 117580 - cass * k
    im = Image.fromarray(l[None].round().astype(np.uint8), 'RGBA').resize((4096, 1), Image.BOX)
    im.save(os.path.join(TEX, 'saturn_rings.png'))
    print('anillos', cass, aout, 'interior', round(inner), 'exterior', round(inner + 8192 * k))

def t_stars():
    rows, names = [], []
    con = {f['id']: f['properties'] for f in json.load(open(src('cnames.json')))['features']}
    for r in csv.DictReader(open(src('hyg.csv'))):
        if r['proper'] == 'Sol' or not r['mag'] or float(r['mag']) > 7.3: continue
        ra, de = np.radians(float(r['ra']) * 15), np.radians(float(r['dec']))
        v = (np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de))
        rows.append((*v, float(r['mag']), float(r['ci'] or .6)))
        if r['proper'] and float(r['mag']) < 2.2:
            d = float(r['dist']); names.append([r['proper'], *[round(float(x), 5) for x in v], None if d > 99999 else round(d * 3.26156, 1)])
    save_floats('stars', rows)
    lines, labels = [], []
    for f in json.load(open(src('clines.json')))['features']:
        for seg in f['geometry']['coordinates']:
            for p, q in zip(seg, seg[1:]): lines += [round(x, 2) for x in (*p, *q)]
    for i, p in con.items():
        ra, de = p['display'][:2] if 'display' in p else (0, 0)
        labels.append([p.get('es') or p['name'], ra, de])
    json.dump({'names': names, 'lines': lines, 'labels': labels}, open(os.path.join(DATA, 'sky.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print('estrellas', len(rows), 'con nombre', len(names), labels[:2])

def save_floats(name, rows):
    import base64
    with open(os.path.join(DATA, name + '.txt'), 'w') as f: f.write(base64.b64encode(np.array(rows, '<f4').tobytes()).decode())

def t_asteroids():
    d = json.load(open(src('ast.json'))); r = []
    skip = ('134340 Pluto', '1 Ceres')
    for n, H, ep, a, e, i, om, w, ma, c in d['data']:
        if n.strip().startswith(skip) or None in (H, a, e, i, om, w, ma) or float(e) >= .97: continue
        a = float(a); mm = 0.01720209895 / a ** 1.5              # rad/día
        m = np.radians(float(ma)) + mm * (2451545.0 - float(ep)) # anomalía media llevada a J2000
        r.append((a, float(e), *np.radians([float(i), float(om), float(w)]), m % (2 * np.pi), float(H)))
    save_floats('asteroids', r); print('asteroides', len(r))

def run(n):
    try: r = globals()['t_' + n](); return n, r
    except Exception as e: return n, f'ERROR {e!r}'

if __name__ == '__main__':
    os.makedirs(TEX, exist_ok=True); os.makedirs(DATA, exist_ok=True)
    tasks = sys.argv[2:] or [k[2:] for k in list(globals()) if k.startswith('t_')]
    scale = {}
    with Pool(4) as p:
        for n, r in p.imap_unordered(run, tasks):
            print(n, r if r else 'ok', flush=True)
            if isinstance(r, dict): scale.update(r)
    if scale:
        f = os.path.join(DATA, 'relief.json'); old = json.load(open(f)) if os.path.exists(f) else {}
        json.dump({**old, **scale}, open(f, 'w'))
