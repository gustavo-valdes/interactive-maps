import { BufferAttribute, BufferGeometry, Color, DataArrayTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhongMaterial, RepeatWrapping, ShapeUtils, Vector2, type IUniform } from 'three'
import { SKY_GLSL } from './skylight'
import { bitmap, pause } from './terrain'
import { GI_GLSL } from './bounce'

/** Materiales del atlas `topkapi_t`, en el orden en que se guardan. */
export const M = { ashlar: 0, rubble: 1, banded: 2, lead: 3, marble: 4, tile: 5, tile2: 6, cobble: 7, slab: 8, plaster: 9, wood: 10, gilt: 11, roof: 12, brick: 13, window: 14, glass: 15, gold: 16 }
/** Metros que cubre cada repetición. */
const SIZE = [2.5, 2.6, 2.1, 2.6, 2.7, .36, .36, 2.2, 3.2, 3.1, 1.5, 1.9, 3.3, 1.5, 1, 1, 1]
export type P3 = [number, number, number]                      // derecha, arriba, adelante, en el eje del palacio
export interface Hole { at: number; w: number; y?: number; h: number; arch?: 'punta' | 'medio' | 'recto'; fill?: number; tint?: number; frame?: boolean }
export interface Seg { ax: number; az: number; bx: number; bz: number; r: number; y0: number; y1: number }

/** Sección de un arco: altura sobre el arranque para x de −1 a 1, como fracción de la semiluz. */
const rise = (a: Hole['arch'], x: number) => a === 'recto' ? 0 : a === 'medio' ? Math.sqrt(Math.max(0, 1 - x * x)) : (() => { const c = .28, R = 1 + c, u = Math.abs(x) + c; return Math.sqrt(Math.max(0, R * R - u * u)) })()
const PEAK = { punta: Math.sqrt(1.28 ** 2 - .28 ** 2), medio: 1, recto: 0 }

/** Levanta muros, arcos, columnas y cúpulas en un solo conjunto de vértices. Las coordenadas son (derecha, arriba, adelante). */
export class Mason {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; ext: number[] = []; segs: Seg[] = []
  /** Luz del cielo que recibe lo que se construye: 1 al aire libre, menos bajo techo. */
  ao = 1; solid = true
  private o = [0, 0, 0]; private c = 1; private s = 0; private k = new Color(); private id = 0
  constructor(readonly right: [number, number], readonly ahead: [number, number], readonly fine = 1) {}
  /** Mueve el marco de trabajo; `turn` gira en planta, en radianes. */
  at(t: number, y: number, s: number, turn = 0) { this.o = [t, y, s]; this.c = Math.cos(turn); this.s = Math.sin(turn); return this }
  reset() { return this.at(0, 0, 0) }
  world(t: number, y: number, s: number): P3 { const a = this.o[0] + t * this.c - s * this.s, b = this.o[2] + t * this.s + s * this.c; return [a * this.right[0] + b * this.ahead[0], this.o[1] + y, a * this.right[1] + b * this.ahead[1]] }
  private push(p: P3, n: P3, u: number, v: number, lay: number, c: Color, ao: number) { this.pos.push(...p); this.nor.push(...n); this.uv.push(u, v); this.col.push(c.r, c.g, c.b); this.ext.push(lay, ao, this.id) }
  /** Polígono plano convexo. La textura se apoya en el plano: en los muros, horizontal y vertical. */
  face(p: P3[], lay: number, tint = 0xffffff, uv?: [number, number][], ao = this.ao) {
    this.id = (this.id * 73 + 41) & 255; const a = p[0], b = p[1], c = p[2]; let n = cross(sub(b, a), sub(c, a)), l = Math.hypot(...n); if (l < 1e-7 && p[3]) { n = cross(sub(c, a), sub(p[3], a)); l = Math.hypot(...n) } if (l < 1e-7) return; n = [n[0] / l, n[1] / l, n[2] / l]
    const w = p.map(q => this.world(...q)), wn = cross(sub(w[1], w[0]), sub(w[2], w[0])); let N: P3 = wn, L = Math.hypot(...wn); if (L < 1e-7 && w[3]) { N = cross(sub(w[2], w[0]), sub(w[3], w[0])); L = Math.hypot(...N) } N = [N[0] / L, N[1] / L, N[2] / L]
    const flat = Math.abs(n[1]) > .95, h = flat ? 1 : Math.hypot(n[2], n[0]), H: P3 = flat ? [1, 0, 0] : [n[2] / h, 0, -n[0] / h], V: P3 = flat ? [0, 0, 1] : (v => v[1] < 0 ? [-v[0], -v[1], -v[2]] as P3 : v)(cross(n, H)), z = SIZE[lay]; this.k.setHex(tint)
    const e = (i: number) => { const q = p[i], u = uv ? uv[i] : [(q[0] * H[0] + q[2] * H[2]) / z, (q[0] * V[0] + q[1] * V[1] + q[2] * V[2]) / z]; this.push(w[i], N, u[0], u[1], lay, this.k, ao) }
    for (let i = 1; i < p.length - 1; i++) { e(0); e(i); e(i + 1) }
  }
  box(t0: number, t1: number, s0: number, s1: number, y0: number, y1: number, lay: number, tint = 0xffffff, o: { top?: number; topTint?: number; under?: boolean; noTop?: boolean; hit?: boolean } = {}) {
    const f = (a: P3, b: P3, c: P3, d: P3) => this.face([a, b, c, d], lay, tint)
    f([t0, y0, s0], [t1, y0, s0], [t1, y1, s0], [t0, y1, s0]); f([t1, y0, s1], [t0, y0, s1], [t0, y1, s1], [t1, y1, s1]); f([t1, y0, s0], [t1, y0, s1], [t1, y1, s1], [t1, y1, s0]); f([t0, y0, s1], [t0, y0, s0], [t0, y1, s0], [t0, y1, s1])
    if (!o.noTop) this.face([[t0, y1, s0], [t1, y1, s0], [t1, y1, s1], [t0, y1, s1]], o.top ?? lay, o.topTint ?? tint); if (o.under) this.face([[t0, y0, s1], [t1, y0, s1], [t1, y0, s0], [t0, y0, s0]], lay, tint)
    if (o.hit !== false) for (const [a, b, c, d] of [[t0, s0, t1, s0], [t1, s0, t1, s1], [t1, s1, t0, s1], [t0, s1, t0, s0]]) this.block(a, b, c, d, y0, y1, 0)
  }
  /** Obstáculo recto para quien camina, el rover y las piedras. */
  block(t0: number, s0: number, t1: number, s1: number, y0: number, y1: number, r = .2) { if (!this.solid) return; const a = this.world(t0, y0, s0), b = this.world(t1, y1, s1); this.segs.push({ ax: a[0], az: a[2], bx: b[0], bz: b[2], r, y0: a[1], y1: b[1] }) }
  /**
   * Muro recto de (t0, s0) a (t1, s1), con espesor hacia la izquierda de ese sentido, y vanos medidos desde su inicio.
   * `back` es el material de la cara interior.
   */
  wall(t0: number, s0: number, t1: number, s1: number, y0: number, y1: number, d: number, lay: number, tint = 0xffffff, holes: Hole[] = [], o: { back?: number; backTint?: number; inAo?: number; top?: number; reveal?: number } = {}) {
    const L = Math.hypot(t1 - t0, s1 - s0), ut = (t1 - t0) / L, us = (s1 - s0) / L, nt = -us, ns = ut, P = (x: number, y: number, z: number): P3 => [t0 + ut * x + nt * z, y, s0 + us * x + ns * z], ao = this.ao, bl = o.back ?? lay, bt = o.backTint ?? (o.back === undefined ? tint : 0xffffff), ia = o.inAo ?? ao, rl = o.reveal ?? lay
    const both = (q: [number, number][]) => { this.face(q.map(([x, y]) => P(x, y, 0)), lay, tint); this.face([...q].reverse().map(([x, y]) => P(x, y, d)), bl, bt, undefined, ia) }
    const list = holes.filter(h => h.at - h.w / 2 > .001 && h.at + h.w / 2 < L - .001).sort((a, b) => a.at - b.at); let x = 0
    const pier = (a: number, b: number) => { const l = b - a, e = Math.min(d / 2, l / 2), r = Math.max(.1, Math.min(d / 2, l / 2)); if (r >= d / 2 - .01) return this.block(...xy2(P(a + (a > .01 ? e : 0), 0, d / 2)), ...xy2(P(b - (b < L - .01 ? e : 0), 0, d / 2)), y0, y1, d / 2); for (const z of [r, d - r]) this.block(...xy2(P((a + b) / 2, 0, z)), ...xy2(P((a + b) / 2, 0, z)), y0, y1, r) }          // el tramo termina justo en el borde del vano
    const cut = [...new Set(list.map(h => h.at))]                                          // vanos superpuestos en vertical comparten la misma franja
    for (const c of cut) {
      const col = list.filter(h => h.at === c).sort((a, b) => (a.y ?? y0) - (b.y ?? y0)), W = Math.max(...col.map(h => h.w)) / 2, a = c - W, b = c + W; if (a < x) continue
      if (a > x + .001) { both([[x, y0], [a, y0], [a, y1], [x, y1]]); pier(x, a) }
      let y = y0
      for (const h of col) {
        const w = h.w / 2, hy = h.y ?? y0, arch = h.arch ?? 'punta', spring = hy + h.h - PEAK[arch] * w, n = arch === 'recto' ? 1 : Math.max(4, Math.round((w > 1 ? 14 : 8) * this.fine)), X = (i: number) => c - w + h.w * i / n, Yy = (i: number) => spring + rise(arch, i / n * 2 - 1) * w
        const top = Math.max(spring, hy + h.h) + .001, roof = Math.min(y1, top)
        if (hy > y + .001) both([[a, y], [b, y], [b, hy], [a, hy]])
        if (w < W - .001) { both([[a, hy], [c - w, hy], [c - w, roof], [a, roof]]); both([[c + w, hy], [b, hy], [b, roof], [c + w, roof]]) }
        if (arch !== 'recto') for (let i = 0; i < n; i++) both([[X(i), Yy(i)], [X(i + 1), Yy(i + 1)], [X(i + 1), roof], [X(i), roof]])
        // Jambas e intradós
        const m = (ao + ia) / 2; this.face([P(c - w, hy, 0), P(c - w, hy, d), P(c - w, spring, d), P(c - w, spring, 0)], rl, tint, undefined, m); this.face([P(c + w, hy, d), P(c + w, hy, 0), P(c + w, spring, 0), P(c + w, spring, d)], rl, tint, undefined, m)
        for (let i = 0; i < n; i++) this.face([P(X(i), Yy(i), 0), P(X(i), Yy(i), d), P(X(i + 1), Yy(i + 1), d), P(X(i + 1), Yy(i + 1), 0)], rl, tint, undefined, m * .8); if (hy > y0 + .001) this.face([P(c - w, hy, 0), P(c + w, hy, 0), P(c + w, hy, d), P(c - w, hy, d)], rl, tint, undefined, m)
        if (h.fill !== undefined) {
          const z = d * .45, fit = h.fill === M.window || h.fill === M.glass, H = h.h; if (fit) { const q: P3[] = [P(c - w, hy, z), P(c + w, hy, z)], u: [number, number][] = [[0, 0], [1, 0]]; for (let i = n; i >= 0; i--) { q.push(P(X(i), Yy(i), z)); u.push([i / n, (Yy(i) - hy) / H]) } this.face(q, h.fill, h.tint ?? 0xffffff, u, m) }
          else { const q: P3[] = [P(c - w, hy, z), P(c + w, hy, z)]; for (let i = n; i >= 0; i--) q.push(P(X(i), Yy(i), z)); this.face(q, h.fill, h.tint ?? 0xffffff, undefined, m) }
        }
        if (h.frame) { const e = .14, f = .06, g = M.marble; for (const q of [-1, 1]) { const x0 = c + q * w, x1 = c + q * (w + e); this.face([P(x0, hy, -f), P(x1, hy, -f), P(x1, roof, -f), P(x0, roof, -f)], g); this.face([P(x1, hy, -f), P(x1, hy, 0), P(x1, roof, 0), P(x1, roof, -f)], g) } this.face([P(c - w - e, roof, -f), P(c + w + e, roof, -f), P(c + w + e, roof + e, -f), P(c - w - e, roof + e, -f)], g); this.face([P(c - w - e, roof + e, -f), P(c + w + e, roof + e, -f), P(c + w + e, roof + e, 0), P(c - w - e, roof + e, 0)], g) }
        if (h.fill !== undefined || hy > y0 + .5) this.block(...xy2(P(a, 0, d / 2)), ...xy2(P(b, 0, d / 2)), h === col[0] ? y0 : hy, y1, d / 2)
        y = roof
      }
      if (y < y1 - .001) { both([[a, y], [b, y], [b, y1], [a, y1]]); const f = col[0]; if ((f.y ?? y0) <= y0 + .5 && f.fill === undefined) this.block(...xy2(P(a, 0, d / 2)), ...xy2(P(b, 0, d / 2)), y, y1, d / 2) }
      x = b
    }
    if (x < L - .001) { both([[x, y0], [L, y0], [L, y1], [x, y1]]); pier(x, L) }
    this.face([P(0, y1, 0), P(L, y1, 0), P(L, y1, d), P(0, y1, d)], o.top ?? lay, o.top === undefined ? tint : 0xffffff); this.face([P(0, y0, d), P(0, y0, 0), P(0, y1, 0), P(0, y1, d)], lay, tint); this.face([P(L, y0, 0), P(L, y0, d), P(L, y1, d), P(L, y1, 0)], lay, tint)
  }
  /** Superficie de revolución: perfil de pares (radio, altura), de abajo hacia arriba. */
  lathe(t: number, y: number, s: number, prof: [number, number][], n: number, lay: number, tint = 0xffffff, o: { smooth?: boolean; turn?: number; arc?: [number, number]; ao?: number } = {}) {
    const smooth = o.smooth !== false, [a0, a1] = o.arc ?? [0, Math.PI * 2], m = Math.max(3, Math.round(n * (n > 10 ? this.fine : 1) * (a1 - a0) / (Math.PI * 2))), turn = o.turn ?? 0, ao = o.ao ?? this.ao, z = SIZE[lay], R = Math.max(...prof.map(p => p[0])), rep = Math.max(1, Math.round((a1 - a0) * R / z)); this.k.setHex(tint); let v = 0
    if (!smooth) { for (let i = 0; i < m; i++) { const A = turn + a0 + (a1 - a0) * i / m, B = turn + a0 + (a1 - a0) * (i + 1) / m; for (let j = 0; j < prof.length - 1; j++) { const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], p = (r: number, a: number, h: number): P3 => [t + Math.cos(a) * r, y + h, s + Math.sin(a) * r]; this.face(r1 < 1e-4 ? [p(r0, A, y0), p(r0, B, y0), p(0, A, y1)] : r0 < 1e-4 ? [p(0, A, y0), p(r1, B, y1), p(r1, A, y1)] : [p(r0, A, y0), p(r0, B, y0), p(r1, B, y1), p(r1, A, y1)], lay, tint, undefined, ao) } } return }
    const slope = prof.map((_, j) => { const f = (k: number) => { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1; return [(y1 - y0) / l, (r0 - r1) / l] }, a = j ? f(j - 1) : f(0), b = j < prof.length - 1 ? f(j) : a, k = a[0] * b[0] + a[1] * b[1] > .5; return { a: k ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a, b: k ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : b } })
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], v1 = v + Math.hypot(r1 - r0, y1 - y0) / z, n0 = slope[j].b, n1 = slope[j + 1].a
      for (let i = 0; i < m; i++) {
        const q = (r: number, k: number, h: number, nn: number[], vv: number) => { const a = turn + a0 + (a1 - a0) * k / m, c = Math.cos(a), d = Math.sin(a), w = this.world(t + c * r, y + h, s + d * r), e = this.world(c * nn[0], nn[1], d * nn[0]), o = this.world(0, 0, 0), l = Math.hypot(e[0] - o[0], e[1] - o[1], e[2] - o[2]) || 1; return { w, n: [(e[0] - o[0]) / l, (e[1] - o[1]) / l, (e[2] - o[2]) / l] as P3, u: k / m * rep, v: vv } }
        const A = q(r0, i, y0, n0, v), B = q(r0, i + 1, y0, n0, v), C = q(r1, i + 1, y1, n1, v1), D = q(r1, i, y1, n1, v1)
        for (const T of [[A, B, C], [A, C, D]]) { const g = cross(sub(T[1].w, T[0].w), sub(T[2].w, T[0].w)); if (Math.hypot(...g) < 1e-9) continue; const f = g[0] * T[0].n[0] + g[1] * T[0].n[1] + g[2] * T[0].n[2] + g[0] * T[2].n[0] + g[1] * T[2].n[1] + g[2] * T[2].n[2]; for (const e of f < 0 ? [T[0], T[2], T[1]] : T) this.push(e.w, e.n, e.u, e.v, lay, this.k, ao) }
      }
      v = v1
    }
  }
  /** Columna de mármol con basa y capitel. */
  column(t: number, s: number, y: number, h: number, r = .2, tint = 0xffffff, hit = true) {
    const a = this.ao, b = r * 1.45, n = this.fine < 1 ? 8 : 12; this.ao = Math.max(a, .72); const seg = this.solid; this.solid = false
    this.box(t - b, t + b, s - b, s + b, y, y + r * .9, M.marble); this.lathe(t, y, s, [[r * 1.28, r * .9], [r * 1.3, r * 1.15], [r * 1.02, r * 1.6], [r * .9, h - r * 2.9], [r * 1.08, h - r * 2.8], [r * 1.08, h - r * 2.6]], n, M.marble, tint); this.lathe(t, y, s, [[r * 1.27, h - r * 2.6], [r * 1.98, h - r * .6]], 4, M.marble, 0xffffff, { smooth: false, turn: Math.PI / 4 }); this.box(t - b, t + b, s - b, s + b, y + h - r * .6, y + h, M.marble)
    this.solid = seg; this.ao = a; if (hit) this.block(t, s, t, s, y, y + h, r * 1.2)
  }
  /** Arquería: columnas y arcos entre dos puntos. */
  arcade(t0: number, s0: number, t1: number, s1: number, bays: number, y: number, col: number, top: number, o: { r?: number; d?: number; lay?: number; tint?: number; ends?: boolean; arch?: Hole['arch']; gap?: number[] } = {}) {
    const L = Math.hypot(t1 - t0, s1 - s0), p = L / bays, d = o.d ?? .5, ut = (t1 - t0) / L, us = (s1 - s0) / L, r = o.r ?? .21, w = p - r * 1.7, seg = this.solid; this.solid = false
    this.wall(t0 + us * d / 2, s0 - ut * d / 2, t1 + us * d / 2, s1 - ut * d / 2, y + col, y + top, d, o.lay ?? M.ashlar, o.tint, Array.from({ length: bays }, (_, i) => ({ at: (i + .5) * p, w, h: PEAK[o.arch ?? 'punta'] * w / 2 + .02, arch: o.arch ?? 'punta' })), { inAo: .6 }); this.solid = seg
    for (let i = 0; i <= bays; i++) if (o.ends !== false || i && i < bays) this.column(t0 + ut * p * i, s0 + us * p * i, y, col, r)
  }
  /** Cúpula de plomo sobre un tambor, con su remate dorado. */
  dome(t: number, s: number, y: number, r: number, o: { h?: number; drum?: number; lay?: number; tint?: number; gold?: boolean; sides?: number; windows?: number; wall?: number; wallTint?: number } = {}) {
    const h = o.h ?? r * .82, q = o.drum ?? r * .22, n = o.sides ?? (r > 6 ? 32 : r > 2.5 ? 24 : 16)
    if (q > 0) { this.lathe(t, y, s, [[r * 1.05, 0], [r * 1.05, q]], o.windows ? Math.max(8, o.windows) : 8, o.wall ?? M.ashlar, o.wallTint, { smooth: !!o.windows && o.windows > 11, turn: Math.PI / 8 }); this.lathe(t, y, s, [[r * 1.05, q], [r * 1.12, q + .06], [r * 1.12, q + .16], [r, q + .22]], n, M.lead, o.tint) }
    if (o.windows) for (let i = 0; i < o.windows; i++) { const a = (i + .5) / o.windows * Math.PI * 2, R = r * 1.06, w = Math.PI * R / o.windows * .5, c = Math.cos(a), e = Math.sin(a), b = q * .2, u = q * .86, p = (k: number, yy: number): P3 => [t + c * R - e * k, y + yy, s + e * R + c * k]; this.face([p(-w, b), p(w, b), p(w, u - w), p(0, u), p(-w, u - w)], M.window, 0xffffff, [[0, 0], [1, 0], [1, .8], [.5, 1], [0, .8]]) }
    const prof: [number, number][] = [], k = Math.max(4, Math.round((r > 4 ? 10 : 7) * this.fine)); for (let i = 0; i <= k; i++) { const a = i / k * Math.PI / 2; prof.push([i === k ? .001 : Math.cos(a) * r, q + (q > 0 ? .2 : 0) + Math.sin(a) * h]) } this.lathe(t, y, s, prof, n, o.lay ?? M.lead, o.tint)
    if (o.gold !== false) this.finial(t, s, y + q + (q > 0 ? .2 : 0) + h, Math.min(1.5, .28 + r * .12))
  }
  finial(t: number, s: number, y: number, k = 1) { this.lathe(t, y - .1 * k, s, [[.16, 0], [.07, .2], [.2, .36], [.2, .46], [.05, .62], [.13, .74], [.13, .8], [.03, .94], [.07, 1.02], [.012, 1.12], [.001, 1.55]].map(([a, b]) => [a * k, b * k]), 8, M.gold) }
  /** Techo a cuatro aguas con alero. */
  hip(t0: number, t1: number, s0: number, s1: number, y: number, h: number, over = .6, lay = M.lead, o: { tint?: number; under?: number; underTint?: number; ridge?: number; lip?: number } = {}) {
    const a = t0 - over, b = t1 + over, c = s0 - over, d = s1 + over, w = (b - a) / 2, l = (d - c) / 2, k = Math.min(w, l) * (o.ridge ?? 1), mt = (a + b) / 2, ms = (c + d) / 2, rt = Math.max(0, w - k), rs = Math.max(0, l - k), e = o.lip ?? .16, T = (x: number, z: number): P3 => [x, y + h, z]
    this.face([[a, y, c], [b, y, c], T(mt + rt, ms - rs), T(mt - rt, ms - rs)], lay, o.tint); this.face([[b, y, d], [a, y, d], T(mt - rt, ms + rs), T(mt + rt, ms + rs)], lay, o.tint); this.face([[b, y, c], [b, y, d], T(mt + rt, ms + rs), T(mt + rt, ms - rs)], lay, o.tint); this.face([[a, y, d], [a, y, c], T(mt - rt, ms - rs), T(mt - rt, ms + rs)], lay, o.tint); if (rt > .01 && rs > .01) this.face([T(mt - rt, ms - rs), T(mt + rt, ms - rs), T(mt + rt, ms + rs), T(mt - rt, ms + rs)], lay, o.tint)
    const g = this.solid; this.solid = false; if (e) { for (const [p, q] of [[[a, c], [b, c]], [[b, c], [b, d]], [[b, d], [a, d]], [[a, d], [a, c]]]) this.face([[p[0], y - e, p[1]], [q[0], y - e, q[1]], [q[0], y, q[1]], [p[0], y, p[1]]], o.under === undefined ? lay : M.wood) } this.solid = g
    if (over > .05) this.face([[a, y - e, c], [b, y - e, c], [b, y - e, d], [a, y - e, d]], o.under ?? M.plaster, o.underTint, undefined, this.ao * .55)
  }
  /** Gradas que suben hacia adelante de s0 a s1. */
  steps(t0: number, t1: number, s0: number, s1: number, y0: number, y1: number, n: number, lay = M.marble) { const d = (s1 - s0) / n, h = (y1 - y0) / n, g = this.solid; this.solid = false; for (let i = 0; i < n; i++) this.box(t0, t1, Math.min(s0 + d * i, s1), Math.max(s0 + d * i, s1), y0, y0 + h * (i + 1), lay); this.solid = g }
  /** Prisma sobre una planta cualquiera (pares derecha, adelante). */
  prism(p: number[], y0: number, y1: number, lay: number, tint = 0xffffff, top = M.lead, o: { windows?: (len: number) => Hole[]; topTint?: number; hit?: boolean } = {}) {
    const q: [number, number][] = []; for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1]]); if (ShapeUtils.area(q.map(v => new Vector2(...v))) > 0) q.reverse(); const g = this.solid; if (o.hit === false) this.solid = false
    q.forEach((a, i) => { const b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .05) return; const w = L > 3 ? o.windows?.(L) ?? [] : []; if (w.length) this.panes(b[0], b[1], a[0], a[1], w, y0); this.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], lay, tint); this.block(a[0], a[1], b[0], b[1], y0, y1, .05) })
    this.solid = g; for (const [a, b, c] of ShapeUtils.triangulateShape(q.map(v => new Vector2(...v)), [])) this.face([[q[a][0], y1, q[a][1]], [q[b][0], y1, q[b][1]], [q[c][0], y1, q[c][1]]], top, o.topTint)
  }
  /** Ventanas aplicadas sobre un muro ya construido, para edificios lejanos. */
  panes(t0: number, s0: number, t1: number, s1: number, holes: Hole[], y0 = 0) { const L = Math.hypot(t1 - t0, s1 - s0), ut = (t1 - t0) / L, us = (s1 - s0) / L, e = .05; for (const h of holes) { const y = y0 + (h.y ?? 0), w = h.w / 2; for (const k of [1, -1]) { const P = (x: number, yy: number): P3 => [t0 + ut * x + us * e * k, yy, s0 + us * x - ut * e * k]; this.face([P(h.at - w, y), P(h.at + w, y), P(h.at + w, y + h.h - (h.arch === 'recto' ? 0 : w * .9)), ...(h.arch === 'recto' ? [] : [P(h.at, y + h.h)]), P(h.at - w, y + h.h - (h.arch === 'recto' ? 0 : w * .9))], h.fill ?? M.window, h.tint ?? 0xffffff, h.arch === 'recto' ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [1, .8], [.5, 1], [0, .8]]) } } }

  get triangles() { return this.pos.length / 9 }
  /** Reparte los triángulos en celdas, para no dibujar lo que queda fuera de la vista. */
  async build(mat: MeshPhongMaterial, cell = 56, shadow = true) {
    const g = new Group(), map = new Map<string, number[]>(), p = this.pos
    for (let i = 0; i < p.length; i += 9) { const k = `${Math.floor((p[i] + p[i + 3] + p[i + 6]) / 3 / cell)},${Math.floor((p[i + 2] + p[i + 5] + p[i + 8]) / 3 / cell)}`; let l = map.get(k); if (!l) map.set(k, l = []); l.push(i / 3) }
    let t = performance.now()
    for (const l of map.values()) {
      const n = l.length * 3, P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Float32Array(n * 2), C = new Uint8Array(n * 4), E = new Uint8Array(n * 4)
      l.forEach((v, j) => { for (let k = 0; k < 3; k++) { const a = v + k, b = j * 3 + k; for (let c = 0; c < 3; c++) { P[b * 3 + c] = p[a * 3 + c]; N[b * 4 + c] = Math.round(this.nor[a * 3 + c] * 127); C[b * 4 + c] = Math.round(this.col[a * 3 + c] * 255) } U[b * 2] = this.uv[a * 2]; U[b * 2 + 1] = this.uv[a * 2 + 1]; E[b * 4] = this.ext[a * 3]; E[b * 4 + 1] = Math.round(this.ext[a * 3 + 1] * 255); E[b * 4 + 2] = this.ext[a * 3 + 2] } })
      const q = new BufferGeometry(); q.setAttribute('position', new BufferAttribute(P, 3)); q.setAttribute('normal', new BufferAttribute(N, 4, true)); q.setAttribute('uv', new BufferAttribute(U, 2)); q.setAttribute('color', new BufferAttribute(C, 4, true)); q.setAttribute('aE', new BufferAttribute(E, 4)); q.computeBoundingSphere()
      const m = new Mesh(q, mat); m.castShadow = shadow; m.receiveShadow = true; g.add(m); if (performance.now() - t > 9) { await pause(); t = performance.now() }
    }
    return g
  }
}
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], xy2 = (p: P3): [number, number] => [p[0], p[2]]

/** Pasa el atlas de 4 × 5 a un arreglo de texturas, para que cada material se repita por separado. */
export async function layers(file: string, n: number) {
  const b = await bitmap(file), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!, d = new Uint8Array(n * n * 4 * 20), s = b.width / 4; g.imageSmoothingQuality = 'high'
  for (let i = 0; i < 20; i++) { g.drawImage(b, (i % 4) * s, (i >> 2) * s, s, s, 0, 0, n, n); d.set(g.getImageData(0, 0, n, n).data, i * n * n * 4); await pause() } b.close()
  const t = new DataArrayTexture(d, n, n, 20); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t
}
/**
 * Material único de toda la arquitectura: el atributo `aE` indica la capa y la luz del cielo que llega.
 * El color, el relieve y la rugosidad vienen de superficies fotografiadas; el desgaste y las manchas se agregan según la posición.
 */
export function masonry(u: Record<string, IUniform>, volume = false) {
  const m = new MeshPhongMaterial({ vertexColors: true, side: DoubleSide, specular: 0xffffff })
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aE; varying vec2 vU; flat varying float vLay, vId; varying float vAo; varying vec3 vW; uniform mat3 uSite;').replace('#include <project_vertex>', '#include <project_vertex>\nvU = uv; vLay = aE.x; vId = aE.z; vAo = aE.y/255.; vW = (modelMatrix*vec4(transformed, 1.)).xyz*uSite;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vU; flat varying float vLay, vId; varying float vAo; varying vec3 vW; uniform float uFade, uNight; uniform vec3 uEye, uSunC; uniform mat3 uSite; uniform mediump sampler2DArray tLay, tLayN; uniform sampler2D tDet;\n${SKY_GLSL}\n${volume ? GI_GLSL : ''}`)
      .replace('#include <map_fragment>', `vec3 lp = vec3(vU.x, -vU.y, floor(vLay+.5)); bool gold = vLay > 15.5, pane = vLay > 13.5 && !gold, stone = vLay < 2.5 || vLay > 8.5 && vLay < 9.5, marble = vLay > 3.5 && vLay < 4.5; float dV = length(vW); vec3 q = vW+uEye, fN = normalize(cross(dFdx(vW), dFdy(vW)));
        vec3 tx = texture(tLay, lp).rgb; vec4 nr = texture(tLayN, lp); vec2 un = vec2(q.x+q.z*.7, q.y);
        float n1 = texture2D(tDet, q.xz/31.+q.y*.021).a, n2 = texture2D(tDet, un/7.3).a, n3 = texture2D(tDet, vec2(un.x*.55, un.y*.045)).a;
        if (vLay > .5 && vLay < 1.5 || marble || vLay > 2.5 && vLay < 3.5 || vLay > 8.5 && vLay < 9.5) { vec3 l2 = lp+vec3(.37, vLay > 2.5 && vLay < 3.5 ? .5 : .61, 0.); if (vLay > 2.5 && vLay < 3.5) l2.x = lp.x+.5; float k = smoothstep(.44, .56, n1*.6+n2*.4); tx = mix(tx, texture(tLay, l2).rgb, k); nr = mix(nr, texture(tLayN, l2), k); }          // dos muestras mezcladas: oculta la repetición
        tx = pow(tx, vec3(2.2)); if (vLay < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3,.59,.11))), .72); if (vLay < 2.5) tx = mix(vec3(dot(tx, vec3(.3,.59,.11)))*vec3(1.03,1.,.94), tx, vLay < .5 ? .42 : .62); float ro = nr.b; if (gold) { tx = vec3(.80,.50,.13); ro = .30+.25*n2; } diffuseColor.rgb *= tx;
        if (!pane && !gold) {
          float up = clamp(fN.y, 0., 1.), wall = 1.-smoothstep(.3, .7, abs(fN.y)), gr = pow(texture(tLay, vec3(un/5.7, 16.)).g, 2.2)*4.5, near = 1.-smoothstep(9., 26., dV);
          diffuseColor.rgb *= .74+.52*n1; if (stone) diffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.06,1.,.90), vec3(.90,.97,1.03), n2), .8);
          if (stone || marble) { float dirt = smoothstep(.40, .78, n3*.62+n2*.38)*wall*(stone ? .62 : .42); diffuseColor.rgb *= mix(vec3(1.), vec3(.50,.49,.46), dirt); diffuseColor.rgb *= mix(1., clamp(gr, .45, 1.5), stone ? .42 : .16);
            float low = (1.-smoothstep(.05, 1.5+n2*1.2, abs(q.y)))*wall; diffuseColor.rgb *= mix(vec3(1.), vec3(.60,.60,.50), low*.7*(marble ? .5 : 1.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16,.16,.12)*(.6+.8*n2), up*.45*(stone ? 1. : .35)*step(1.2, q.y)); ro = min(1., ro+dirt*.3+up*.2); }
          else if (vLay > 11.5 && vLay < 12.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12,.12,.09)*(.5+n2), smoothstep(.55, .8, n1*.5+n2*.5)*.6);
          else if (vLay < 3.5) diffuseColor.rgb *= mix(1., .72+.56*n3, .7);
          if (near > 0. && !(vLay > 4.5 && vLay < 6.5)) { float f = texture(tLay, vec3(lp.xy*5.3+.17, lp.z)).g/max(.05, textureLod(tLay, vec3(lp.xy, lp.z), 9.).g); diffuseColor.rgb *= mix(1., clamp(f, .6, 1.4), near*.38); }          // grano fino al acercarse
        }`)
      .replace('#include <normal_fragment_maps>', `{ vec3 nm = vec3(nr.xy*2.-1., 0.); nm.xy *= pane ? .8 : 1.15; nm.z = sqrt(max(.05, 1.-dot(nm.xy, nm.xy))); vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vU), s1 = dFdy(vU); vec3 a = cross(q1, normal), b = cross(normal, q0), T = a*s0.x+b*s1.x, B = a*s0.y+b*s1.y; float k = max(dot(T, T), dot(B, B)); if (k > 0. && !gold) normal = normalize((T*nm.x+B*nm.y)*inversesqrt(k)+normal*nm.z); }
        vec3 nS = (vec4(normal, 0.)*viewMatrix).xyz*uSite, nG = (vec4(nonPerturbedNormal, 0.)*viewMatrix).xyz*uSite;`)
      .replace('#include <specularmap_fragment>', 'float specularStrength = 1.;')
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\nfloat al = max(.02, ro*ro); material.specularShininess = clamp(2./(al*al)-2., 1., 1500.); material.specularColor = gold ? vec3(.80,.50,.13) : vec3(.04); if (gold) material.diffuseColor *= .25;')
      .replace('#include <emissivemap_fragment>', 'if (pane && !gl_FrontFacing && vAo < .9) totalEmissiveRadiance += skyColor(normalize(vec3(vW.x, .12*length(vW.xz)+.01, vW.z)))*(vLay > 14.5 ? tx*2.2 : vec3(.62,.56,.50)*(1.-.75*smoothstep(.02, .10, tx.g))); if (pane && (gl_FrontFacing || vAo > .9)) { float on = step(115., vId); totalEmissiveRadiance += (vLay > 14.5 ? tx*vec3(1., .75, .5)*.55 : vec3(.80,.40,.13)*(1.-.8*smoothstep(.02, .10, tx.g)))*uNight*on/uE; }')
      .replace('#include <aomap_fragment>', `{ vec3 skyE = SKYE, sunE = uSunC*(max(uSunL.y, 0.)*.62+.10*smoothstep(-.02, .1, uSunL.y)); float vis, bou, w = 0.; vec3 rv = reflect(normalize(vW), nS); float visR;
        ${volume ? 'w = giWeight(q); vec4 g = giVis(q, nG); vis = clamp(g.a+dot(g.xyz, nS)*1., 0., 1.); visR = clamp(g.a+dot(g.xyz, rv), 0., 1.); bou = giBounce(q, nG, nS);' : 'vis = 0.; bou = 0.; visR = 0.;'}
        float v0 = (.5+.5*nS.y)*vAo; vis = mix(v0, vis, w); bou = mix((.5-.5*nS.y)*.42*vAo+.10*(1.-vAo), bou, w); visR = mix(vAo*smoothstep(-.2, .3, rv.y), visR, w);
        vec3 amb = skyE*vis + (skyE*.9+sunE*vec3(1.05,1.,.90))*bou + (skyE+sunE)*.045; reflectedLight.indirectDiffuse = amb*(gold ? .25 : 1.)*diffuseColor.rgb*RECIPROCAL_PI;
        rv.y = max(rv.y, .02); float nv = clamp(dot(nS, -normalize(vW)), 0., 1.), fr = pow(1.-nv, 5.); vec3 F = gold ? vec3(.80,.50,.13)+vec3(.2,.5,.87)*fr : vec3(.04+.96*fr*(1.-ro)*(1.-ro)); vec3 env = skyColor(normalize(rv))*visR + (skyE*.3+sunE*.3)*bou; reflectedLight.indirectSpecular += env*F*(gold ? 1. : (1.-ro)*(1.-ro*.5)); }
        reflectedLight.indirectDiffuse += diffuseColor.rgb*max(0., .92-vAo)*uNight*vec3(1.05,.62,.31)/uE;`)
      .replace('#include <tonemapping_fragment>', 'if (dith(gl_FragCoord.xy) >= uFade) discard; gl_FragColor = vec4(tone(aerial(gl_FragColor.rgb, vW)), 1.);').replace('#include <colorspace_fragment>', '')
  }
  m.customProgramCacheKey = () => 'obra' + volume
  return m
}
