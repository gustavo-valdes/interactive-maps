#!/usr/bin/env python3
"""Descarga de JPL Horizons los vectores de referencia usados por tests/ephemeris.test.ts."""
import json, os, re, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
DATES = [2415020.5, 2451545.0, 2461400.5, 2469807.5]   # 1900, 2000, 2026-12-26, 2050
B = {'mercury': (199, 10), 'venus': (299, 10), 'earth': (399, 10), 'mars': (499, 10), 'jupiter': (599, 10), 'saturn': (699, 10),
     'uranus': (799, 10), 'neptune': (899, 10), 'pluto': (999, 10), 'ceres': ('1;', 10), 'moon': (301, 399), 'phobos': (401, 499), 'deimos': (402, 499),
     'io': (501, 599), 'europa': (502, 599), 'ganymede': (503, 599), 'callisto': (504, 599), 'enceladus': (602, 699), 'tethys': (603, 699),
     'dione': (604, 699), 'rhea': (605, 699), 'titan': (606, 699), 'iapetus': (608, 699), 'miranda': (705, 799), 'ariel': (701, 799),
     'umbriel': (702, 799), 'titania': (703, 799), 'oberon': (704, 799), 'triton': (801, 899), 'charon': (901, 999)}
def get(kv):
    k, (b, c) = kv
    q = dict(format='text', COMMAND=f"'{b}'", OBJ_DATA='NO', MAKE_EPHEM='YES', EPHEM_TYPE='VECTORS', CENTER=f"'500@{c}'", TLIST="'" + ' '.join(map(str, DATES)) + "'",
             REF_PLANE='ECLIPTIC', VEC_TABLE='1', OUT_UNITS='KM-S', CSV_FORMAT='YES')
    for _ in range(4):
        try:
            t = urllib.request.urlopen('https://ssd.jpl.nasa.gov/api/horizons.api?' + urllib.parse.urlencode(q, quote_via=urllib.parse.quote), timeout=25).read().decode()
            if '$$SOE' in t: break
        except Exception as e: t = repr(e)
    if '$$SOE' not in t: print(k, t[-300:]); return k, None
    return k, [[float(x) for x in l.split(',')[2:5]] for l in t.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines()]
with ThreadPoolExecutor(3) as p: r = dict(p.map(get, B.items()))
os.makedirs('tests', exist_ok=True)
json.dump({'jd_tdb': DATES, 'km': {k: v for k, v in r.items() if v}}, open('tests/horizons.json', 'w'))
print(len([v for v in r.values() if v]), 'cuerpos')
