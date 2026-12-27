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

/** Árbol de copa ancha (plátano oriental) o en columna (ciprés). Altura cercana a 1. */
function crown(seed: number, leaves: number, slim: boolean, big = 1) {
  const r = rng(seed), L = new Leaves(), bark: V = slim ? [.10, .075, .055] : [.21, .19, .155], blobs: { c: V; r: V }[] = [], limb = (a: V, b: V, w: number, e = .55) => { const s = 6, f = (k: number, p: V, q: number): V => [p[0] + Math.cos(k / s * 6.283) * q, p[1], p[2] + Math.sin(k / s * 6.283) * q]; for (let i = 0; i < s; i++) { const n: V = [Math.cos((i + .5) / s * 6.283), .1, Math.sin((i + .5) / s * 6.283)]; L.tri(f(i, a, w), f(i + 1, a, w), f(i, b, w * e), n, bark); L.tri(f(i + 1, a, w), f(i + 1, b, w * e), f(i, b, w * e), n, bark) } }
  if (slim) { limb([0, -.02, 0], [0, .2, 0], .02); for (let i = 0; i < 12; i++) { const y = .10 + .82 * i / 11, q = .085 * Math.sin(Math.min(1, (1.03 - y) * 1.5 + .12) * Math.PI / 2) + .012; blobs.push({ c: [(r() - .5) * .02, y, (r() - .5) * .02], r: [q, .085, q] }) } }
  else {
    limb([0, -.03, 0], [.01, .30, .005], .030, .75); for (let i = 0; i < 15; i++) { const y = .40 + .50 * r(), a = i * 2.4 + r() * .6, d = .34 * Math.sqrt(Math.max(.05, 1 - ((y - .60) / .42) ** 2)) * (.35 + .65 * Math.sqrt(r())), q = .12 + .07 * r(); blobs.push({ c: [Math.cos(a) * d, y, Math.sin(a) * d], r: [q, q * .78, q] }); limb([.01, .28 + r() * .1, .005], [Math.cos(a) * d * .92, y - .02, Math.sin(a) * d * .92], .013, .3) } blobs.push({ c: [0, .86, 0], r: [.15, .11, .15] })
  }
  for (let i = 0; i < leaves; i++) {
    const b = blobs[(r() * blobs.length) | 0], u = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - u * u), R = .70 + .34 * r(), d: V = [Math.cos(a) * q, u, Math.sin(a) * q], c: V = [b.c[0] + d[0] * b.r[0] * R, b.c[1] + d[1] * b.r[1] * R, b.c[2] + d[2] * b.r[2] * R], s = (slim ? .019 : .021) * big * (.7 + .6 * r()), e = r() * 6.283, h = r()
    const t: V = [Math.cos(e) * s, slim ? s * .9 : (r() - .5) * s, Math.sin(e) * s], w: V = [-Math.sin(e) * s * .7, (r() - .3) * s, Math.cos(e) * s * .7], k = (.60 + .55 * r()) * (.5 + .5 * R) * (.74 + .34 * d[1]) * (slim ? .8 : .62 + .5 * c[1]), col: V = slim ? [(.040 + .02 * h) * k, (.070 + .02 * h) * k, .030 * k] : [(.105 + .06 * h) * k, (.165 + .04 * h) * k, .042 * k], n: V = [d[0] * .75, d[1] * .55 + .45, d[2] * .75], p: V = [c[0] - t[0], c[1] - t[1], c[2] - t[2]], o: V = [c[0] + t[0], c[1] + t[1], c[2] + t[2]]
    L.tri(p, o, [c[0] + w[0], c[1] + w[1], c[2] + w[2]], n, col); L.tri(p, o, [c[0] - w[0], c[1] - w[1], c[2] - w[2]], n, col)
  }
  return L.done()
}
/** Árboles de los patios y de los parques: los del plano y, además, donde la imagen satelital muestra verde y no hay edificios ni caminos. */
export class Grove {
  meshes: InstancedMesh[] = []; trunks: { x: number; z: number; r: number }[] = []; private all: { x: number; z: number; k: number; m: Matrix4 }[] = []; private seen = [1e9, 1e9]; private near: [number, number]
  constructor(mat: Material, height: (x: number, z: number) => number, green: (x: number, z: number) => number, free: (x: number, z: number, r: number) => boolean, paved: (x: number, z: number) => boolean, axis: (x: number, z: number) => [number, number], planned: number[], mobile: boolean) {
    const r = rng(909), up = new Vector3(0, 1, 0), { all, trunks } = this
    const put = (x: number, z: number, slim: boolean, s: number, gap: number) => {
      for (const o of all) if (Math.abs(o.x - x) < gap && Math.hypot(o.x - x, o.z - z) < gap) return false
      all.push({ x, z, k: slim ? 2 : r() * 2 | 0, m: new Matrix4().compose(new Vector3(x, height(x, z) - .15, z), new Quaternion().setFromAxisAngle(up, r() * 6.283), new Vector3(s * (.88 + .24 * r()), s, s * (.88 + .24 * r()))) }); if (Math.hypot(x, z) < 520) trunks.push({ x, z, r: s * .028 }); return true
    }
    for (let i = 0; i < planned.length; i += 2) if (free(planned[i], planned[i + 1], 2)) put(planned[i], planned[i + 1], r() < .3, 11 + r() * 7, 3)
    let n = 0; for (let i = 0; i < 9000 && n < 80; i++) { const x = (r() - .5) * 460, z = (r() - .5) * 760, [t, q] = axis(x, z), in2 = t > -22 && t < 82 && q > -146 && q < -18, in1 = t > -60 && t < 45 && q > -330 && q < -225 && (t < 6 || t > 36), in4 = q > 124 && t > 38 && t < 100 && q < 190; if (!in1 && !in2 && !in4 || paved(x, z) || !free(x, z, in4 ? 2.5 : 4)) continue; const slim = r() < (in2 ? .62 : .3); if (put(x, z, slim, slim ? 11 + r() * 8 : 12 + r() * 9, slim ? 5 : 10)) n++ }
    const N = mobile ? 620 : 2100; n = 0; for (let i = 0; i < N * 26 && n < N; i++) { const a = r() * 6.2832, d = 150 + 1500 * r() ** .8, x = Math.cos(a) * d, z = Math.sin(a) * d, [t, q] = axis(x, z); if (t > -45 && t < 128 && q > -340 && q < 198 || green(x, z) < .34 + .3 * r() || paved(x, z) || !free(x, z, 3)) continue; if (put(x, z, r() < .12, 9 + r() * 9, 6)) n++ }
    // Tres niveles de detalle por especie: cerca, a media distancia y lejos
    this.near = mobile ? [20, 80] : [30, 140]; const lv: [number, number, number][] = mobile ? [[4600, 1.05, 8], [760, 2.6, 80], [80, 7.6, all.length]] : [[14500, .60, 14], [2000, 1.7, 160], [120, 6.6, all.length]]
    for (const [leaves, big, cap] of lv) for (let k = 0; k < 3; k++) { const m = new InstancedMesh(crown(k + 1, Math.round(leaves * (k === 2 ? .55 : 1)), k === 2, big), mat, cap); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = leaves > 300; this.meshes.push(m) }
    this.update(1e6, 1e6)
  }
  /** Reparte los árboles según la distancia; solo cuando quien mira avanzó unos metros. */
  update(x: number, z: number) {
    if (Math.hypot(x - this.seen[0], z - this.seen[1]) < 5) return; this.seen = [x, z]; const n = this.meshes.map(() => 0), [a, b] = this.near
    for (const o of this.all) { const d = Math.hypot(o.x - x, o.z - z); let i = (d < a ? 0 : d < b ? 3 : 6) + o.k; while (i < 6 && n[i] >= this.meshes[i].instanceMatrix.count) i += 3; this.meshes[i].setMatrixAt(n[i]++, o.m) }
    this.meshes.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true })
  }
}
