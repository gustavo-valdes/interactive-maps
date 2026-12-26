#!/usr/bin/env python3
"""Ajusta elementos medios con precesión lineal de cada luna a vectores de JPL Horizons (1900-2100).
Parte de los elementos publicados en ssd.jpl.nasa.gov/sats/elem. Escribe src/scenarios/solar/moon-elements.json."""
import json, os, tempfile, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
import numpy as np
from scipy.optimize import least_squares
R = np.pi / 180; Y = 365.25
# id: (horizons, centro, polo RA, Dec, a, e, w, M, i, nodo, P, Papsis, Pnodo)
S = {
 'phobos': (401, 499, 317.7, 52.9, 9375, .015, 216.3, 189.7, 1.1, 169.2, .3187, 1.1, 2.3),
 'deimos': (402, 499, 316.6, 53.5, 23457, 0, 0, 205, 1.8, 54.3, 1.2625, 0, 56.2),
 'enceladus': (602, 699, 40.6, 83.5, 238400, .005, 119.5, 57, 0, 0, 1.370218, 2.916, 0),
 'tethys': (603, 699, 40.6, 83.5, 295000, 0, 335.3, 0, 1.1, 273, 1.887802, 0, 4.982),
 'dione': (604, 699, 40.6, 83.5, 377700, .002, 116, 212, 0, 0, 2.736916, 11.698, 0),
 'rhea': (605, 699, 40.6, 83.5, 527200, .001, 44.3, 31.5, .3, 133.7, 4.517503, 33.939, 35.775),
 'titan': (606, 699, 36.4, 84.0, 1221900, .029, 78.3, 11.7, .3, 78.6, 15.945448, 346.68, 687.37),
 'iapetus': (608, 699, 288.7, 78.9, 3561700, .028, 254.5, 74.8, 7.6, 86.5, 79.331002, 1662.9, 3130.302),
 'miranda': (705, 799, 77.311, 15.175, 129846, .001, 154.8, 73, 4.4, 100.9, 1.413479, 8.939, 17.787),
 'ariel': (701, 799, 77.311, 15.175, 190929, .001, 9.6, 193.5, 0, 0, 2.520379, 28.901, 0),
 'umbriel': (702, 799, 77.311, 15.175, 265986, .004, 183.4, 253, .1, 174.8, 4.144177, 64.126, 129.945),
 'titania': (703, 799, 77.311, 15.175, 436298, .002, 184, 68.1, .1, 29.5, 8.705869, 579.928, 1644.649),
 'oberon': (704, 799, 77.311, 15.175, 583511, .002, 132.2, 143.6, .1, 76.8, 13.463237, 158.604, 192.798),
 'triton': (801, 899, 299.36, 43.46, 354800, 0, 0, 63, 157.3, 177.7, 5.8792, 0, 299.4),
 'charon': (901, 999, 132.993, -6.163, 19600, 0, 0, 304.1, 0, 0, 6.387222, 0, 0),
}
def basis(ra, de):
    ra, de = ra * R, de * R
    z = np.array([np.cos(de) * np.cos(ra), np.cos(de) * np.sin(ra), np.sin(de)]); x = np.array([-np.sin(ra), np.cos(ra), 0])
    return np.stack([x, np.cross(z, x), z], 1)
def fetch(ks):
    k, step = ks; b, c = S[k][:2]
    q = dict(format='text', COMMAND=f"'{b}'", OBJ_DATA='NO', MAKE_EPHEM='YES', EPHEM_TYPE='VECTORS', CENTER=f"'500@{c}'", START_TIME="'1900-01-05'", STOP_TIME="'2099-12-01'",
             STEP_SIZE=f"'{step} d'", REF_PLANE='FRAME', VEC_TABLE='1', OUT_UNITS='KM-S', CSV_FORMAT='YES')
    f = os.path.join(tempfile.gettempdir(), f'horizons_{k}_{step}.txt'); t = open(f).read() if os.path.exists(f) else ''
    for w in (0, 2, 4, 8):
        if '$$SOE' in t: break
        time.sleep(w)
        try: t = urllib.request.urlopen('https://ssd.jpl.nasa.gov/api/horizons.api?' + urllib.parse.urlencode(q, quote_via=urllib.parse.quote), timeout=20).read().decode()
        except OSError as e: print('reintento', k, e)
    open(f, 'w').write(t)
    return np.array([[float(x) for x in np.array(l.split(','))[[0, 2, 3, 4]]] for l in t.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()])
# Variables no singulares: lambda, h = e sin(pi), k = e cos(pi), p = tan(i/2) sin(nodo), q = tan(i/2) cos(nodo)
def pos(x, t, retro):
    a, e, inc, l0, n, w0, wd, o0, od, acc = x
    lam, pi, om = l0 + n * t + acc * t * t, w0 + wd * t, o0 + od * t
    M = lam - pi; E = M + e * np.sin(M)
    for _ in range(6): E = E - (E - e * np.sin(E) - M) / (1 - e * np.cos(E))
    X, Yv, w = a * (np.cos(E) - e), a * np.sqrt(1 - e * e) * np.sin(E), pi - om
    cw, sw, co, so, ci, si = np.cos(w), np.sin(w), np.cos(om), np.sin(om), np.cos(inc), np.sin(inc)
    return np.stack([(co * cw - so * sw * ci) * X + (-co * sw - so * cw * ci) * Yv, (so * cw + co * sw * ci) * X + (-so * sw + co * cw * ci) * Yv, sw * si * X + cw * si * Yv], 1)
def fit(a):
    k, d = a; b, c, ra, de, A, e, w, M, i, O, P, Pa, Pn = S[k]
    t = d[:, 0] - 2451545.0; v = d[:, 1:] @ basis(ra, de); best = None
    r = lambda P_: 2 * np.pi / (P_ * Y) if P_ else 0.
    n0 = 2 * np.pi / P
    def peak(y, f):                 # frecuencia y fase dominantes de y(t)
        for _ in range(3):
            c = np.array([(y * np.exp(-1j * w_ * t)).mean() for w_ in f]); j = np.argmax(abs(c)); st = f[1] - f[0]
            f, best_ = np.linspace(f[j] - st, f[j] + st, 41), (f[j], np.angle(c[j]))
        return best_
    span = (3.0 * R if k == 'phobos' else 1.3 * R)
    grid = np.arange(n0 - span, n0 + span, .0015 * R)
    th = np.arctan2(v[:, 1], v[:, 0]) if i < 90 else np.arctan2(v[:, 1], v[:, 0])
    if i < 90: n, L0 = peak(np.exp(1j * th), grid)
    else: n, L0 = peak(np.exp(-1j * (th - 2 * (O * R))), grid)
    acc0 = 0.
    if k == 'phobos':                    # solo Fobos tiene aceleración de marea apreciable: búsqueda en (n, aceleración)
        top = 0
        for q in np.linspace(0, 3e-10, 61):
            y = np.exp(1j * (th - q * t * t)); n_, L_ = peak(y, np.arange(n - .02 * R, n + .02 * R, .001 * R)); c = abs((y * np.exp(-1j * n_ * t)).mean())
            if c > top: top, acc0, nb, Lb = c, q, n_, L_
        n, L0 = nb, Lb
    rad = np.sqrt((v ** 2).sum(1)); m, ph = peak(-(rad / rad.mean() - 1), grid) if e else (n, 0.)
    for od, om0 in [(q, w) for q in {-r(Pn), r(Pn)} for w in (range(0, 360, 45) if k == 'phobos' else [O])]:
        x = np.array([A, max(e, 1e-5), max(i * R, 1e-5), L0, n, L0 - ph, n - m, om0 * R, od, acc0])
        lo = np.full(10, -np.inf); hi = np.full(10, np.inf); lo[0], hi[0], lo[1], hi[1], lo[2], hi[2] = A * .98, A * 1.02, 0, .1, 0, np.pi
        N = 10 if k == 'phobos' else 9; full = lambda y: np.concatenate([y, x[N:]])
        sc = np.array([A, .01, .01, .1, 1e-6, 1, 1e-5, 1, 1e-5, 1e-11])
        x = full(least_squares(lambda y: ((pos(full(y), t, 0) - v) / A).ravel(), x[:N], bounds=(lo[:N], hi[:N]), x_scale=sc[:N], max_nfev=80).x)
        rms = np.sqrt(((pos(x, t, 0) - v) ** 2).sum(1).mean()) / A
        if best is None or rms < best[0]: best = (rms, x)
    x = best[1]; g = lambda y: float(y / R)
    return k, best[0], dict(pole=[ra, de], a=round(float(x[0]), 1), e=round(float(x[1]), 6), i=round(g(x[2]), 4), L=round(g(x[3]) % 360, 4), n=round(g(x[4]), 8), w=round(g(x[5]) % 360, 3), wd=round(g(x[6]), 7), O=round(g(x[7]) % 360, 3), Od=round(g(x[8]), 7), acc=float(f'{g(x[9]):.5g}') if k == 'phobos' else 0)
if __name__ == '__main__':
    with ThreadPoolExecutor(3) as p: J = [(k, d) for k in S for d in (97, 89)]; V = list(p.map(fetch, J))   # pasos coprimos: sin aliasing
    D = [(k, np.concatenate(V[2 * i:2 * i + 2])) for i, k in enumerate(S)]
    out = {}
    with ProcessPoolExecutor(4) as p:
        for k, r, o in p.map(fit, D): out[k] = o; print(f'{k:10s} error rms {r*57.3:.3f}°', o)
    json.dump(out, open('src/scenarios/solar/moon-elements.json', 'w'), indent=1)
