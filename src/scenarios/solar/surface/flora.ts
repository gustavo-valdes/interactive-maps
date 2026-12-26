import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three'
import { noise, rng } from './terrain'

type V = [number, number, number]
class Leaves {
  p: number[] = []; n: number[] = []; c: number[] = []
  tri(a: V, b: V, c: V, n: V, col: V) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.n.push(...n); this.c.push(...col) } }
  done() { const g = new BufferGeometry(); for (const [k, a] of [['position', this.p], ['normal', this.n], ['aCol', this.c]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(a), 3)); return g }
}
/** Mata de coirón: hojas delgadas que se abren desde la base. */
function tuft(seed: number, blades: number) {
  const r = rng(seed), L = new Leaves()
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.283, o = r() * .09, lean = .10 + r() * .42, h = .28 + r() * .30, w = .006 + r() * .006, x = Math.cos(a), z = Math.sin(a), k = .75 + r() * .5, dry = r()
    const col: V = dry > .3 ? [.36 * k, .29 * k, .13 * k] : [.17 * k, .19 * k, .07 * k], b: V = [x * o, 0, z * o], m: V = [x * (o + lean * .32), h * .68, z * (o + lean * .32)], t: V = [x * (o + lean), h, z * (o + lean)], s: V = [-z * w, 0, x * w], n: V = [x * .35, .93, z * .35]
    L.tri([b[0] - s[0], 0, b[2] - s[2]], [b[0] + s[0], 0, b[2] + s[2]], [m[0] + s[0] * .8, m[1], m[2] + s[2] * .8], n, col.map(v => v * .55) as V); L.tri([m[0] - s[0] * .8, m[1], m[2] - s[2] * .8], [m[0] + s[0] * .8, m[1], m[2] + s[2] * .8], t, n, col); L.tri([b[0] - s[0], 0, b[2] - s[2]], [m[0] + s[0] * .8, m[1], m[2] + s[2] * .8], [m[0] - s[0] * .8, m[1], m[2] - s[2] * .8], n, col.map(v => v * .7) as V)
  }
  return L.done()
}
/** Arbusto o árbol: tronco y copas irregulares hechas de hojas sueltas. Altura cercana a 1. */
function plant(seed: number, leaves: number, tree: boolean, big = 1) {
  const r = rng(seed), L = new Leaves(), blobs: { c: V; r: V }[] = [], n = tree ? 17 : 7
  for (let i = 0; i < n; i++) { const y = tree ? .30 + .62 * (i / (n - 1)) : .28 + r() * .38, a = r() * 6.283, d = (tree ? .33 * (1.12 - y) + .04 : .34) * Math.sqrt(r()) * 1.25, q = tree ? .13 + .13 * (1.1 - y) * (1 + r() * .5) : .17 + r() * .12; blobs.push({ c: [Math.cos(a) * d, y, Math.sin(a) * d], r: [q * 1.15, q * .72, q * 1.15] }) }
  const bark: V = [.12, .095, .075], limb = (a: V, b: V, w: number) => { const s = 5; for (let i = 0; i < s; i++) { const f = (k: number, e: V, q: number): V => [e[0] + Math.cos(k / s * 6.283) * q, e[1], e[2] + Math.sin(k / s * 6.283) * q], n: V = [Math.cos((i + .5) / s * 6.283), .1, Math.sin((i + .5) / s * 6.283)]; L.tri(f(i, a, w), f(i + 1, a, w), f(i, b, w * .5), n, bark); L.tri(f(i + 1, a, w), f(i + 1, b, w * .5), f(i, b, w * .5), n, bark) } }
  if (tree) limb([0, -.03, 0], [.02, .74, .01], .022); for (const b of blobs) limb([0, tree ? b.c[1] * .72 : -.02, 0], [b.c[0], b.c[1], b.c[2]], tree ? .009 : .012)
  for (let i = 0; i < leaves; i++) {
    const b = blobs[(r() * n) | 0], u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u), R = .62 + .42 * r(), d: V = [Math.cos(a) * q, u, Math.sin(a) * q], c: V = [b.c[0] + d[0] * b.r[0] * R, b.c[1] + d[1] * b.r[1] * R, b.c[2] + d[2] * b.r[2] * R]
    const s = (tree ? .040 : .046) * big * (.7 + .6 * r()), e = r() * 6.283, t: V = [Math.cos(e) * s, (r() - .5) * s, Math.sin(e) * s], w: V = [-Math.sin(e) * s * .6, (r() - .3) * s, Math.cos(e) * s * .6], k = (.62 + .55 * r()) * (.55 + .5 * R) * (.70 + .38 * d[1]) * (.72 + .4 * c[1]), h = r(), col: V = [(.085 + .05 * h) * k, (.125 + .03 * h) * k, .038 * k]
    const nr: V = [d[0] * .75, d[1] * .6 + .5, d[2] * .75]; L.tri([c[0] - t[0], c[1] - t[1], c[2] - t[2]], [c[0] + t[0], c[1] + t[1], c[2] + t[2]], [c[0] + w[0], c[1] + w[1], c[2] + w[2]], nr, col); L.tri([c[0] - t[0], c[1] - t[1], c[2] - t[2]], [c[0] + t[0], c[1] + t[1], c[2] + t[2]], [c[0] - w[0], c[1] - w[1], c[2] - w[2]], nr, col)
  }
  return L.done()
}

/** Distribuye la vegetación según el verdor de la imagen satelital. `green` entrega un valor de 0 a 1 y `shore` la distancia al agua. */
export function flora(mat: Material, height: (x: number, z: number) => number, green: (x: number, z: number) => number, shore: (x: number, z: number) => number, start: [number, number], mobile: boolean) {
  const r = rng(404), out: InstancedMesh[] = [], trunks: { x: number; z: number; r: number }[] = [], up = new Vector3(0, 1, 0)
  const put = (kinds: BufferGeometry[], tries: number, rMax: number, pow: number, size: () => number, ok: (x: number, z: number, d: number) => boolean, clear: number, shadow: boolean, solid = 0, far: BufferGeometry[] = [], split = 1e9) => {
    const all = [...kinds, ...far], list: Matrix4[][] = all.map(() => [])
    for (let i = 0; i < tries; i++) {
      const a = r() * 6.2832, d = rMax * r() ** pow, x = start[0] + Math.cos(a) * d, z = start[1] + Math.sin(a) * d; if (d < clear || !ok(x, z, d)) continue
      const y = height(x, z), e = 1.2, sl = Math.hypot(height(x + e, z) - y, height(x, z + e) - y) / e; if (sl > 1.1) continue
      const s = size(); list[i % kinds.length + (d > split ? kinds.length : 0)].push(new Matrix4().compose(new Vector3(x, y - .04 * s, z), new Quaternion().setFromAxisAngle(up, r() * 6.283), new Vector3(s * (.85 + .3 * r()), s, s * (.85 + .3 * r())))); if (solid) trunks.push({ x, z, r: solid * s })
    }
    all.forEach((g, k) => { if (!list[k].length) return g.dispose(); const m = new InstancedMesh(g, mat, list[k].length); list[k].forEach((q, j) => m.setMatrixAt(j, q)); m.castShadow = shadow && k < kinds.length; m.receiveShadow = true; m.frustumCulled = false; out.push(m) })
  }
  const f = mobile ? .4 : 1, patch = (x: number, z: number, l: number) => .5 + noise(x / l + 5, z / l) * .9
  put([1, 2, 3].map(i => tuft(i, mobile ? 18 : 30)), 15000 * f, mobile ? 55 : 85, .62, () => .7 + r() * .75, (x, z) => shore(x, z) < -2.2 && patch(x, z, 9) + .25 * r() > .52, .8, !mobile)
  put([11, 12, 13].map(i => plant(i, mobile ? 260 : 620, false)), 900 * f, 170, .6, () => .7 + r() * 1.3, (x, z) => shore(x, z) < -4 && patch(x, z, 24) * .6 + green(x, z) * .6 + .2 * r() > .72, 5, true, .28)
  put([21, 22, 23].map(i => plant(i, mobile ? 520 : 1300, true)), 5200 * f, 620, .56, () => 4.2 + r() * 4.6, (x, z, d) => shore(x, z) < -7 && green(x, z) + .30 * (patch(x, z, 31) - .5) > .56 + (d < 60 ? .1 : 0), 24, true, .035, [24, 25, 26].map(i => plant(i, mobile ? 90 : 240, true, mobile ? 2.3 : 1.75)), mobile ? 60 : 110)
  return { meshes: out, trunks }
}
