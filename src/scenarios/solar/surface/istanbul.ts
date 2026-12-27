import { CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, type IUniform } from 'three'
import { City } from './city'
import type { Seg } from './masonry'
import { Palace, toAxis } from './palace'
import { bitmap, PAVE, PSHIFT } from './terrain'
import { Grove, Meadow, photo } from './trees'

const CELL = 4
/** Muros, columnas y muebles como tramos rectos con altura, repartidos en una grilla para consultarlos rápido. */
export class Solids {
  private grid = new Map<number, Seg[]>()
  constructor(segs: Seg[]) {
    for (const s of segs) { const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.bz - s.az) / 2)), seen = new Set<number>(), e = s.r + .7; for (let k = 0; k <= n; k++) { const x = s.ax + (s.bx - s.ax) * k / n, z = s.az + (s.bz - s.az) * k / n; for (let i = Math.floor((x - e) / CELL); i <= Math.floor((x + e) / CELL); i++) for (let j = Math.floor((z - e) / CELL); j <= Math.floor((z + e) / CELL); j++) seen.add(i * 8192 + j) } for (const k of seen) { const l = this.grid.get(k); if (l) l.push(s); else this.grid.set(k, [s]) } }
  }
  at(x: number, z: number) { return this.grid.get(Math.floor(x / CELL) * 8192 + Math.floor(z / CELL)) ?? NONE }
  /** Avanza de `a` a `b` sin atravesar lo que hay entre los pies y la cabeza. */
  walk(ax: number, az: number, bx: number, bz: number, feet: (x: number, z: number) => number): [number, number] {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / .15)); let x = ax, z = az
    for (let k = 0; k < n; k++) {
      x += (bx - ax) / n; z += (bz - az) / n; const y = feet(x, z)
      for (let it = 0; it < 2; it++) for (const s of this.at(x, z)) { if (s.y1 < y + .42 || s.y0 > y + 1.75) continue; const [dx, dz, q] = gap(s, x, z), m = s.r + .3; if (q < m && q > 1e-5) { x += dx / q * (m - q); z += dz / q * (m - q) } }
    }
    return [x, z]
  }
  /** Normal del obstáculo que toca una esfera, o nada. */
  touch(x: number, y: number, z: number, r: number): [number, number, number] | null { for (const s of this.at(x, z)) { if (y < s.y0 || y > s.y1) continue; const [dx, dz, q] = gap(s, x, z); if (q < s.r + r && q > 1e-5) return [dx / q, dz / q, s.r + r - q] } return null }
  /** Obstáculos como círculos alrededor de un punto, para el rover. */
  circles(x: number, z: number, R: number, y: number) {
    const o: { x: number; z: number; r: number }[] = [], done = new Set<Seg>()
    for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) for (const s of this.grid.get(i * 8192 + j) ?? NONE) {
      if (done.has(s) || s.y1 < y + .45 || s.y0 > y + 2) continue; done.add(s); const L = Math.hypot(s.bx - s.ax, s.bz - s.az), n = Math.ceil(L / .6); for (let k = 0; k <= n; k++) { const t = n ? k / n : 0, X = s.ax + (s.bx - s.ax) * t, Z = s.az + (s.bz - s.az) * t; if (Math.hypot(X - x, Z - z) < R + 1) o.push({ x: X, z: Z, r: Math.max(.08, s.r) }) }
    }
    return o
  }
}
const NONE: Seg[] = [], gap = (s: Seg, x: number, z: number): [number, number, number] => { const ex = s.bx - s.ax, ez = s.bz - s.az, k = Math.min(1, Math.max(0, ((x - s.ax) * ex + (z - s.az) * ez) / (ex * ex + ez * ez || 1))), dx = x - s.ax - ex * k, dz = z - s.az - ez * k; return [dx, dz, Math.hypot(dx, dz)] }

/** El palacio de Topkapi y la ciudad que lo rodea. */
export class Istanbul {
  group = new Group(); palace: Palace; city: City; solids = new Solids([]); trunks: { x: number; z: number; r: number }[] = []; private trees: Grove | null = null; private lawn: Meadow | null = null; private mask: Uint8ClampedArray | null = null
  constructor(private u: Record<string, IUniform>, private mobile: boolean, sea: number) { this.palace = new Palace(u, mobile); this.city = new City(u, mobile, sea) }
  plans() { return this.palace.plans() }
  level(x: number, z: number, h: number) { return this.palace.level(x, z, h) }
  async load(ground: (x: number, z: number) => number, shore: (x: number, z: number) => number, progress: (f: number) => void) {
    this.u.uNight = { value: 0 }; const c = this.palace.paving(), t = new CanvasTexture(c); t.flipY = false; t.colorSpace = NoColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; this.u.tPave = { value: t }; this.mask = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    await this.palace.load(ground, f => progress(f * .55)); this.group.add(this.palace.group); this.solids = new Solids(this.palace.segs); await this.city.load(ground, f => progress(.55 + f * .35)); this.group.add(this.city.group)
    const g = await greens(), free = (x: number, z: number, r: number) => { for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.top(x + a, z + b) > ground(x, z) + .5) return false; return true }, paved = (x: number, z: number) => { const n = 1024, i = Math.floor((x / (2 * PAVE) + .5) * n), j = Math.floor(((z + PSHIFT) / (2 * PAVE) + .5) * n); if (i < 0 || j < 0 || i >= n || j >= n) return false; const k = (j * n + i) * 4; return this.mask![k] > 90 || this.mask![k + 1] > 90 }
    const f = this.trees = new Grove(this.u, ground, (x, z) => shore(x, z) > -6 ? 0 : g(x, z), free, (x, z) => paved(x, z) || paved(x + 1, z) || paved(x - 1, z), toAxis, this.palace.plan.trees, this.mobile); this.trunks = f.trunks; const [, sky, blades] = await Promise.all([f.load(), photo('topkapi_sky', false, this.mobile), photo('topkapi_tg', true, this.mobile)]); this.group.add(...f.meshes)
    sky.generateMipmaps = false; sky.minFilter = LinearFilter; sky.wrapS = RepeatWrapping; this.u.tSky = { value: sky }
    const lawn = (x: number, z: number) => { const n = 1024, i = Math.floor((x / (2 * PAVE) + .5) * n), j = Math.floor(((z + PSHIFT) / (2 * PAVE) + .5) * n); if (i >= 0 && j >= 0 && i < n && j < n) { const k = (j * n + i) * 4, m = this.mask!; if (m[k] > 70 || m[k + 1] > 70) return false; if (m[k + 2] > 140) return true } return shore(x, z) < -6 && g(x, z) > .4 }
    this.lawn = new Meadow(this.u, blades, ground, (x, z) => lawn(x, z) && !(this.top(x, z) > ground(x, z) + .3), this.mobile); this.group.add(this.lawn.mesh); progress(1)
  }
  floor(x: number, z: number) { return this.palace.floor(x, z) }
  top(x: number, z: number) { return Math.max(this.palace.top(x, z), this.city.top(x, z)) }
  update(dt: number, x: number, z: number) { this.city.update(dt); this.trees?.update(x, z); this.lawn?.update(x, z) }
  dispose() { for (const k of ['tPave', 'tLay', 'tLayN', 'tGi', 'tGi2', 'tSky']) this.u[k]?.value.dispose(); this.trees?.dispose(); this.lawn?.dispose() }
}
/** Verdor de la imagen satelital, de 0 a 1. */
async function greens() {
  const b = await bitmap('topkapi_c'), n = b.width, k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); b.close(); const d = g.getImageData(0, 0, n, n).data, L = 3200
  return (x: number, z: number) => { const i = Math.floor((x / (2 * L) + .5) * n), j = Math.floor((z / (2 * L) + .5) * n); if (i < 0 || j < 0 || i >= n || j >= n) return 0; const q = (j * n + i) * 4, l = d[q] + d[q + 1] + d[q + 2]; return Math.min(1, Math.max(0, (d[q + 1] - (d[q] + d[q + 2]) / 2) / 22)) * (l < 330 ? 1 : .3) }
}
