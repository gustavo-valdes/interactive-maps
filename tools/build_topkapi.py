"""Genera los archivos del palacio de Topkapı: relieve, mar, ciudad, planta y texturas.

Uso: python -I tools/build_topkapi.py <dir>
<dir> contiene lo que descarga fetch_sites.py (top_dem, top_near, top_far) y además, según CREDITS.md:
osm/map.json (API de OpenStreetMap, 28.9765,41.0070 a 28.9915,41.0190), osm/city.json (edificios) y osm/coast.json (costa y puentes),
iznik1.jpg e iznik2.jpg (paneles 447014 y 447016 del Met) mat/<material>/c.jpg y n.jpg (ambientCG, 1K)
y ph/<material>__{Diffuse,nor_gl,AO,Rough,Displacement}.jpg (Poly Haven, 2K).
"""
import json, os, sys
import cv2, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, grey_opening, map_coordinates

SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'sites'); META = json.load(open(f'{OUT}/sites.json'))
LAT, LON, Z0, L, N = 41.0128, 28.9838, 51., 3200, 1024                              # origen y su altura estimada sobre el mar
load = lambda n: np.load(os.path.join(SRC, n + '.npz')); js = lambda n: json.load(open(os.path.join(SRC, 'osm', n)))['elements']
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def xy(lon, lat): return (np.asarray(lon) - LON) * 111320 * np.cos(np.radians(LAT)), (np.asarray(lat) - LAT) * 111132   # este y norte, m
def grid(l, n): g = (np.arange(n) + .5) / n * 2 * l - l; return np.meshgrid(g, -g)
def pick(a, l, e, n, order=1): k = a.shape[-1]; return map_coordinates(a.astype(np.float32), [(l - n) / (2 * l) * k - .5, (e + l) / (2 * l) * k - .5], order=order, mode='nearest')
def save_h(name, h, l, extra=None):
    lo, hi = float(h.min()), float(h.max()); q = np.round((h - lo) / (hi - lo) * 65535).astype(np.uint16); Image.fromarray(np.dstack([q >> 8, q & 255, 0 * q if extra is None else extra]).astype(np.uint8)).save(f'{OUT}/{name}.webp', lossless=True, quality=100, method=6); META[name] = {'L': l, 'n': h.shape[0], 'lo': round(lo, 3), 'hi': round(hi, 3)}
def save_c(name, c, q=84): Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)

def sea():
    """Costa de OpenStreetMap a 3 m por píxel."""
    n = 2 * N; m = np.zeros((n, n), np.uint8)
    for w in js('coast.json'):
        if w['tags'].get('natural') != 'coastline': continue
        e, k = xy([p['lon'] for p in w['geometry']], [p['lat'] for p in w['geometry']]); cv2.polylines(m, [np.round(np.stack([(e + L) / (2 * L) * n, (L - k) / (2 * L) * n], 1)).astype(np.int32)], False, 1, 1)
    out = np.zeros_like(m); f = m.copy()
    for e, k in ((900, 0), (500, -1500), (500, 800), (-900, 900), (-2500, 2900)):
        p = (int((e + L) / (2 * L) * n), int((L - k) / (2 * L) * n))
        if f[p[1], p[0]] == 0: cv2.floodFill(f, None, p, 2, flags=4)
    s = f == 2; print('mar', s.mean()); d = (cv2.distanceTransform(s.astype(np.uint8), 2, 5) - cv2.distanceTransform((~s).astype(np.uint8), 2, 5)) * 2 * L / n
    return cv2.resize(d.astype(np.float32), (N, N), interpolation=cv2.INTER_AREA)

def relief():
    e, n = grid(L, N); sd = sea(); d = load('tk_dnear')['a']; k = 2 * 4000 / 1024; bare = gaussian_filter(grey_opening(gaussian_filter(d, 1), size=(9, 9)), 5)   # sin edificios ni árboles
    h = np.maximum(pick(bare, 4000, e, n), 0); land = np.maximum(h, 1.6 + np.minimum(6, np.maximum(-sd, 0) * .02)); land *= 1; bed = -np.minimum(9, .5 + .16 * np.maximum(sd, 0)); h = np.where(sd > 0, bed, land) - Z0
    level = np.full((N, N), -Z0) + (n * 1e-6); save_h('topkapi_near', h, L)
    # corriente superficial del Bósforo, de norte a sur
    a = np.radians(200); f = sm(20, 300, sd); u8 = lambda v: np.clip(np.round(v), 0, 255).astype(np.uint8); save_h('topkapi_water', level, L)
    Image.fromarray(np.dstack([u8(np.sin(a) * f * .5 * 127 + 128), u8(-np.cos(a) * f * .5 * 127 + 128), u8(128 + sd * 2)])).save(f'{OUT}/topkapi_flow.webp', lossless=True, quality=100, method=6)
    E, M = grid(60000, 1024); g = load('tk_dfar')['a'].clip(0); f = load('tk_far')['a'].astype(np.float32); s = np.stack([pick(c, 52000, E, M) for c in f]); lum = s.mean(0); wet = (g < 1.2) & (s[0] < s[2] + 6) & (lum < 75); far = np.where(wet, -3, np.maximum(gaussian_filter(g, .5), 1.5)) - Z0; save_h('topkapi_far', far, 60000)
    # color: cerca, imagen de 10 m; lejos, mosaico. El mar va en un mapa aparte: rojo a 12 km, verde a 50 km
    c = load('tk_near')['a']; save_c('topkapi_c', np.dstack([pick(v, 4000, e, n, 3) for v in c]), 82); E, M = grid(50000, 1024); save_c('topkapi_cf', np.dstack([pick(v, 52000, E, M) for v in f]), 80)
    wide = gaussian_filter(pick(wet.astype(np.float32), 60000, E, M), .5); e2, n2 = grid(12000, 1024); mid = pick(wet.astype(np.float32), 60000, e2, n2); t = np.maximum(abs(e2), abs(n2)); near = pick((sd > 0).astype(np.float32), L, e2, n2); mid = np.where(t < L * .97, near, mid); mid = coast_mid(mid, e2, n2)
    save_c('topkapi_cm', np.dstack([sm(.3, .7, mid) * 255, sm(.3, .7, wide) * 255, 0 * mid]), 90)
def coast_mid(m, e, n):
    """Afina la costa hasta donde llegan los datos de OpenStreetMap (unos 10 km)."""
    k = m.shape[0]; w = np.zeros((k, k), np.uint8); l = 12000
    for q in js('coast.json'):
        if q['tags'].get('natural') != 'coastline': continue
        a, b = xy([p['lon'] for p in q['geometry']], [p['lat'] for p in q['geometry']]); cv2.polylines(w, [np.round(np.stack([(a + l) / (2 * l) * k, (l - b) / (2 * l) * k], 1)).astype(np.int32)], False, 1, 1)
    c, lab, st, _ = cv2.connectedComponentsWithStats((w == 0).astype(np.uint8), connectivity=4); s = np.bincount(lab.ravel(), m.ravel(), c) / np.maximum(1, np.bincount(lab.ravel(), minlength=c)); big = st[:, 4] > 40; s[0] = .5; r = np.where(big, (s > .5).astype(float), s)[lab]; r[w > 0] = .5
    inside = (abs(e) < 9700) & (abs(n) < 9000); return np.where(inside, r, m)

def ring(p): e, n = xy([q['lon'] for q in p], [q['lat'] for q in p]); return np.stack([e, n], 1)
def num(t, k, d=None):
    try: return float(str(t.get(k, '')).split('-')[0].replace('m', '').strip())
    except ValueError: return d
def plan():
    """Planta del palacio y sus vecinos: coordenadas en metros, este y sur."""
    E = js('map.json'); nd = {x['id']: x for x in E if x['type'] == 'node'}; way = {x['id']: x for x in E if x['type'] == 'way'}; o = {'b': {}, 'trees': [], 'walls': [], 'paths': []}; pts = lambda w: ring([nd[i] for i in w['nodes'] if i in nd]); q = lambda p: [round(float(v), 1) for a, b in p for v in (a, -b)]
    part = {}
    for r in E:
        if r['type'] == 'relation' and 'building' in r.get('tags', {}):
            for m in r['members']:
                if m['type'] == 'way' and m['ref'] in way: (part.setdefault(r['id'], {'o': [], 'i': []}))['i' if m['role'] == 'inner' else 'o'].append(q(pts(way[m['ref']])))
    for i, w in way.items():
        t = w.get('tags', {}); p = pts(w)
        if len(p) < 2: continue
        c = p.mean(0); d = np.hypot(*c)
        if 'building' in t and d < 470 and len(p) > 3: o['b'][i] = {'p': q(p[:-1]), **({'h': num(t, 'height')} if num(t, 'height') else {}), **({'l': num(t, 'building:levels')} if num(t, 'building:levels') else {}), **({'n': t['name']} if 'name' in t else {})}
        elif t.get('barrier') in ('wall', 'city_wall', 'fence', 'hedge') and d < 700: o['walls'].append({'k': t['barrier'], 'id': i, 'p': q(p)})
        elif 'highway' in t and d < 520: o['paths'].append({'k': t['highway'], 'p': q(p)})
    for i, r in part.items(): o['b'][i] = {'p': r['o'][0][:-2] if r['o'] else [], 'i': [v[:-2] for v in r['i']]}
    for x in nd.values():
        if x.get('tags', {}).get('natural') == 'tree': e, n = xy(x['lon'], x['lat']); o['trees'] += [round(float(e), 1), round(float(-n), 1)]
    o['castle'] = q(pts(way[335415778])[:-1]); o['w'] = q(pts(way[335374185])); o['e'] = q(pts(way[1556502100])); json.dump(o, open(f'{OUT}/topkapi_plan.json', 'w'), separators=(',', ':')); print('planta', len(o['b']), os.path.getsize(f'{OUT}/topkapi_plan.json')); return set(o['b'])

def city(skip):
    """Edificios de la ciudad como prismas: 14 bytes cada uno, del más cercano al más lejano. El color del techo viene de la imagen satelital."""
    c = load('tk_near')['a']; rows = []; rng = np.random.default_rng(5); names = {}
    for w in js('city.json'):
        t = w.get('tags', {}); g = w.get('geometry') or max((m['geometry'] for m in w['members'] if m['type'] == 'way' and m['role'] == 'outer' and m.get('geometry')), key=len, default=None)
        if not g or len(g) < 4: continue
        p = ring(g); (x, y), (a, b), an = cv2.minAreaRect(p.astype(np.float32)); ar = cv2.contourArea(p.astype(np.float32)); d = np.hypot(x, y)
        if t.get('name') and ar > 60 and any(k in t['name'] for k in ('Ayasofya', 'Sultanahmet Camii', 'Sultan Ahmet Camii', 'Galata Kulesi', 'Süleymaniye Camii', 'Kız Kulesi', 'Yeni Cami', 'Nuruosmaniye', 'Beyazıt Camii', 'Şehzade')): names[t['name']] = (w['id'], round(x), round(-y), round(a), round(b), round(an), round(ar))
        if w['id'] in skip or ar < 28 or d > 4000 or max(abs(x), abs(y)) > 3950: continue
        f = np.sqrt(np.clip(ar / max(a * b, 1), .3, 1)); a *= f; b *= f; mosque = t.get('building') == 'mosque' or t.get('amenity') == 'place_of_worship' and t.get('religion') == 'muslim'
        l = num(t, 'building:levels'); h = num(t, 'height') or (l * 3.1 + 1.5 if l else float(np.clip(rng.normal(13.5, 3.2), 6, 21) if ar > 45 else rng.uniform(4, 9)))
        if ar > 1800 and not l: h = float(rng.uniform(9, 17))
        s = np.array([pick(v, 4000, np.array([x]), np.array([y]))[0] for v in c]); s = np.clip(s, 30, 235)
        rows.append((d, x, -y, a, b, np.radians(-an) % np.pi, min(h, 120), 1 if mosque and ar > 90 else 0, *s))
    rows.sort(); o = np.zeros(len(rows), dtype=[('p', '<i2', 2), ('s', '<u2', 2), ('b', 'u1', 6)])
    for i, r in enumerate(rows): o[i] = ((round(r[1] * 8), round(r[2] * 8)), (round(min(r[3], 6000) * 10), round(min(r[4], 6000) * 10)), (int(r[5] / np.pi * 256) & 255, round(r[6] * 2), r[7], *[int(v) for v in r[8:]]))
    o.tofile(f'{OUT}/topkapi_city.bin'); print('ciudad', len(rows), o.itemsize, 'mezquitas', sum(r[7] for r in rows)); print(json.dumps(names, ensure_ascii=False))
    for w in js('coast.json'):
        if w['tags'].get('name') in ('Galata Köprüsü', 'Atatürk Köprüsü', '15 Temmuz Şehitler Köprüsü'): (x, y), (a, b), an = cv2.minAreaRect(ring(w['geometry']).astype(np.float32)); print(w['tags']['name'], round(x), round(-y), round(a), round(b), round(an, 1))

S, ROWS = 1024, 5
def textures():
    """Veinte materiales en un atlas de 4 × 5: color, y normales (rojo y verde) con rugosidad (azul). Fuentes: ambientCG y Poly Haven, CC0."""
    fit = lambda a: cv2.resize(a, (S, S), interpolation=cv2.INTER_AREA); rd = lambda m, k: cv2.imread(os.path.join(SRC, 'mat', m, k + '.jpg'))[..., ::-1].astype(np.float32); ph = lambda m, k: fit(cv2.imread(os.path.join(SRC, 'ph', f'{m}__{k}.jpg'))[..., ::-1].astype(np.float32))
    def tone(a, rgb, sat=1., con=1.): g = a.mean(2, keepdims=True); r = g.mean() + (g - g.mean()) * con + (a - g) * sat; return np.clip(r / r.mean((0, 1)).clip(1) * np.array(rgb), 0, 255)
    def slope(h, k): gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; l = 1 / np.sqrt(1 + gx * gx + gy * gy); return np.dstack([127.5 - gx * l * 127.5, 127.5 + gy * l * 127.5, l * 255])
    flat = np.dstack([np.full((S, S), 128.)] * 2 + [np.full((S, S), 255.)]); Y, X = np.mgrid[0:S, 0:S] / S; T = {}; rng = np.random.default_rng(2); G = lambda a, r: gaussian_filter(a, r, mode='wrap')
    def cloud(*rs): o = 0; [o := o + (lambda q: (q - q.mean()) / q.std())(G(rng.standard_normal((S, S)), r)) for r in rs]; return o / len(rs) ** .5
    def scan(m, rgb, sat=1., con=1.): c = ph(m, 'Diffuse') * (.35 + .65 * ph(m, 'AO')[..., :1] / 255); return tone(c, rgb, sat, con), ph(m, 'nor_gl'), ph(m, 'Rough')[..., 0]
    T[0] = scan('sandstone_blocks_08', (166, 157, 138), .75, 1.25); T[1] = scan('old_stone_wall', (142, 131, 114), .8, 1.1); T[13] = scan('castle_brick_07', (150, 92, 68), .75)
    # Hiladas alternadas: dos de piedra y tres de ladrillo
    a, b = scan('white_sandstone_blocks_02', (172, 163, 143), .8), scan('castle_brick_07', (150, 88, 66), .72); H = S // 2; o = []
    for q, w in zip(a, b): q, w = q.reshape(S, S, -1), w.reshape(S, S, -1); st = cv2.resize(q[int(.0 * S):int(.226 * S)], (S, int(H * .58))).reshape(int(H * .58), S, -1); st2 = np.roll(cv2.resize(q[int(.44 * S):int(.665 * S)], (S, int(H * .58))).reshape(int(H * .58), S, -1), S // 3, 1); h = H - st.shape[0]; br = cv2.resize(w[int(.35 * S):int(.35 * S) + int(h * .75)], (S, h)).reshape(h, S, -1); br2 = np.roll(cv2.resize(w[int(.62 * S):int(.62 * S) + int(h * .75)], (S, h)).reshape(h, S, -1), 211, 1); o.append(np.vstack([st, br, st2, br2]).squeeze())
    T[2] = tuple(o)
    # Planchas de plomo con sus costuras, pátina y chorreaduras
    m = tone(fit(rd('Metal055A', 'c')), (112, 118, 121), .35, 1.3); seam = np.minimum(np.mod(X * 4, 1), 1 - np.mod(X * 4, 1)) / 4; q = np.mod(Y * 2 + np.floor(X * 4) * .5, 1); lap = np.minimum(q, 1 - q) / 2; h = np.exp(-(seam / .008) ** 2) + .35 * np.exp(-(lap / .004) ** 2); v = rng.random((2, 4)); dent = cloud(18, 40)
    run = cv2.resize(np.repeat(G(rng.standard_normal((1, S)), (0, 3)), 8, 0), (S, S)); run = run / run.std(); m = m * (1 - .35 * np.exp(-((seam - .010) / .010) ** 2) - .20 * np.exp(-(lap / .006) ** 2) + .05 * run + .06 * cloud(5, 60))[..., None] * (.88 + .24 * v[np.floor(np.mod(Y * 2 + np.floor(X * 4) * .5, 2)).astype(int), np.floor(X * 4).astype(int)])[..., None]; T[3] = np.clip(m, 0, 255), slope(G(h, 1.6) * 7 + dent * .55, 1), 150 + 22 * cloud(9, 50)
    a = fit(rd('Marble012', 'c')); st = ph('yellow_plaster', 'Diffuse').mean(2); st = st / st.mean(); T[4] = np.clip(tone(a, (205, 201, 191), .15, .55) * (st ** .45)[..., None] * (lambda k: np.dstack([1 + .01 * k, np.ones((S, S)), 1 - .025 * k]))(cloud(40, 90)), 0, 255), slope(G(a.mean(2), 1.2) * .02 + cloud(2.2) * .08, 1), 95 + 26 * cloud(8, 40)          # mármol gastado
    def tile(f, x0, x1, y0, y1): i = cv2.imread(os.path.join(SRC, f))[..., ::-1].astype(np.float32); H, W = i.shape[:2]; c = fit(i[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)]); return seamless(c)
    def seamless(c): w = 20; d = c.copy(); r = np.linspace(.5, 0, w)[None, :, None]; d[:, :w] = c[:, :w] * (1 - r) + c[:, ::-1][:, :w] * r; d[:, -w:] = c[:, -w:] * (1 - r[:, ::-1]) + c[:, :w][:, ::-1] * r[:, ::-1]; c = d.copy(); r = r.transpose(1, 0, 2); d[:w] = c[:w] * (1 - r) + c[::-1][:w] * r; d[-w:] = c[-w:] * (1 - r[::-1]) + c[:w][::-1] * r[::-1]; return d
    fx, fy = np.minimum(X, 1 - X), np.minimum(Y, 1 - Y); joint = np.exp(-(np.minimum(fx, fy) / .006) ** 2); pillow = slope(-G(joint, 2) * 6 + cloud(30) * .30, 1)
    for i, f, w, g in ((5, 'iznik1.jpg', IZ1, 1.05), (6, 'iznik2.jpg', IZ2, 1.02)): T[i] = np.clip(tile(f, *w) * g, 0, 255) * (1 - .35 * joint)[..., None], pillow, 42 + 130 * joint          # azulejos de İznik, vidriados
    T[7] = tone(fit(rd('PavingStones070', 'c')), (138, 133, 123), .6, 1.1), fit(rd('PavingStones070', 'n')), np.full((S, S), 200.); T[8] = scan('marble_01', (182, 177, 165), .35, 1.5)
    T[9] = np.clip(tone(fit(rd('Plaster001', 'c')), (205, 194, 172), 1.) * (st ** .8)[..., None], 0, 255), fit(rd('Plaster001', 'n')), np.full((S, S), 225.); T[10] = tone(fit(rd('Wood049', 'c')), (88, 60, 40), .9, 1.2), fit(rd('Wood049', 'n')), np.full((S, S), 150.)
    # Lacería dorada en relieve sobre verde oscuro, envejecida
    def star(x, y): u, w = np.mod(x, 1) - .5, np.mod(y, 1) - .5; return np.maximum(abs(u), abs(w)), (abs(u) + abs(w)) / np.sqrt(2)
    a1, a2 = star(X * 4, Y * 4); f1, f2 = star(X * 4 + .5, Y * 4 + .5); line = np.minimum.reduce([abs(a1 - .30), abs(a2 - .30), abs(np.minimum(f1, f2) - .17)]); g = np.clip(1.6 - line / .022, 0, 1); inn = np.maximum(a1, a2) < .30; rr = np.hypot(np.mod(X * 4, 1) - .5, np.mod(Y * 4, 1) - .5); th = np.arctan2(np.mod(Y * 4, 1) - .5, np.mod(X * 4, 1) - .5); rose = np.clip((.15 + .035 * np.cos(8 * th) - rr) / .012, 0, 1); g = np.maximum(g, rose * (.55 + .45 * np.cos(8 * th) ** 2))
    base = np.where(inn[..., None], (92, 34, 26), (30, 50, 40)); base = np.where((np.minimum(f1, f2) < .17)[..., None], (30, 44, 66), base); w = np.clip(.5 + .35 * cloud(3, 12, 45), 0, 1); T[11] = np.clip((base * (1 - g[..., None]) + np.array((176, 134, 62)) * g[..., None]) * (.62 + .55 * w)[..., None], 0, 255), slope(G(g, 2.2) * 9 + cloud(2) * .06, 1), 175 - 90 * g + 40 * (1 - w)
    T[12] = scan('clay_roof_tiles_02', (150, 88, 60), .62)
    # Ventana con reja: vidrio con barras y marco
    bar = np.minimum(abs(np.mod(X * 4 + .5, 1) - .5) / 4, abs(np.mod(Y * 6 + .5, 1) - .5) / 6); fr = np.minimum(fx, fy); c = np.zeros((S, S, 3)) + (22, 26, 30); c = np.where((bar < .009)[..., None], np.array((52, 48, 43)) * (1 + .15 * cloud(3))[..., None], c); c = np.where((fr < .05)[..., None], T[4][0] * .92, c); T[14] = c, slope(G((fr < .05) * 1. + np.clip(1 - bar / .009, 0, 1) * .8, 2) * 8 + cloud(60) * .5, 1), np.where((bar < .009) | (fr < .05), 170, 18)
    # Vidriera de colores en yeso, para los interiores
    u, w = np.mod((X + Y * .6) * 7, 1) - .5, np.mod((X - Y * .6) * 7, 1) - .5; lead = np.maximum(abs(u), abs(w)); ci = (np.floor((X + Y * .6) * 7) * 3 + np.floor((X - Y * .6) * 7) * 5).astype(int) % 6; pal = np.array([(170, 34, 28), (26, 66, 150), (214, 158, 44), (30, 112, 80), (212, 208, 190), (26, 98, 140)], float); c = pal[ci] * (1 + .16 * cloud(4, 14))[..., None]; k = (lead > .39) | (fr < .05); c = np.where(k[..., None], (158, 150, 134), c); T[15] = np.clip(c, 0, 255), slope(G(k * 1., 2) * 8, 1), np.where(k, 220, 30)
    T[16] = scan('large_sandstone_blocks_01', (128, 128, 128), 1.); T[17] = scan('leafy_grass', (92, 100, 58), .9, 1.1); T[18] = scan('sparse_grass', (74, 78, 46), .9, 1.3); T[19] = T[9]
    n3 = lambda t: np.dstack([t[1][..., 0], t[1][..., 1], np.clip(t[2], 0, 255)]); C, N = [np.vstack([np.hstack([f(T[j * 4 + i]) for i in range(4)]) for j in range(ROWS)]) for f in (lambda t: t[0], n3)]; half = lambda a: cv2.resize(a.astype(np.float32), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    save_c('topkapi_t', half(C), 80); save_c('topkapi_n', half(N), 76); save_c('topkapi_tt', C, 80); save_c('topkapi_nn', N, 72); print('texturas', *[os.path.getsize(f'{OUT}/topkapi_{k}.webp') for k in ('t', 'n', 'tt', 'nn')])
IZ1, IZ2 = (.4185, .6115, .3790, .6045), (.5070, .7905, .2270, .4775)                       # una baldosa de cada panel: x0, x1, y0, y1

todo = sys.argv[2:] or ['relief', 'plan', 'textures']
if 'relief' in todo: relief()
if 'plan' in todo: city(plan())
if 'textures' in todo: textures()
json.dump(META, open(f'{OUT}/sites.json', 'w'), separators=(',', ':')); print({k: v for k, v in META.items() if 'topkapi' in k})
