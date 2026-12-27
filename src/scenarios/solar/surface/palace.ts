import { bounce } from './bounce'
import { Group, type IUniform } from 'three'
import { layers, M, Mason, masonry, type Hole, type Seg } from './masonry'
import { BASE, pause, PAVE, PSHIFT, rng } from './terrain'

/** Eje del palacio: 26,7° al este del norte. Las plantas se dan en metros, a la derecha (t) y adelante (s) de ese eje. */
const A = 26.7 * Math.PI / 180, RIGHT: [number, number] = [Math.cos(A), Math.sin(A)], AHEAD: [number, number] = [Math.sin(A), -Math.cos(A)]
export const toAxis = (x: number, z: number): [number, number] => [x * RIGHT[0] + z * RIGHT[1], x * AHEAD[0] + z * AHEAD[1]]
export const toSite = (t: number, s: number): [number, number] => [t * RIGHT[0] + s * AHEAD[0], t * RIGHT[1] + s * AHEAD[1]]
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Desnivel del jardín bajo del cuarto patio, m. Estimado. */
const LOW = -3.5
interface Plan { b: Record<string, { p: number[]; i?: number[][]; h?: number; l?: number; n?: string }>; trees: number[]; walls: { k: string; id: number; p: number[] }[]; paths: { k: string; p: number[] }[]; castle: number[] }
export interface Pad { t: number; s: number; c: number; n: number; t0: number; t1: number; s0: number; s1: number; y0: number; y1: number }

/** Distancia con signo a un polígono: negativa adentro. */
export function signed(p: number[], x: number, y: number) {
  let d = 1e18, inside = false; const n = p.length
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const ax = p[j], ay = p[j + 1], bx = p[i], by = p[i + 1], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, k = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1))), qx = wx - ex * k, qy = wy - ey * k; d = Math.min(d, qx * qx + qy * qy); if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside }
  return (inside ? -1 : 1) * Math.sqrt(d)
}
/** Primer patio: entre la Puerta Imperial y la Puerta de la Salutación. */
const OUTER = [-60, -168, 48, -172, 30, -300, 28, -430, 66, -480, 66, -506, 10, -512, -40, -470, -95, -420, -120, -330, -110, -240]
/** Nivel del terreno dentro del palacio. La terraza de mármol y las escaleras son pisos aparte, apoyados sobre el jardín bajo. */
export function court(t: number, s: number) {
  if (s < 97) return 0
  if (t > 66 && t < 74) return s < 120 ? LOW * (s - 97) / 23 - .4 * smooth(97, 99, s) : LOW
  return s < (t < 36 ? 117 : 111) ? 0 : LOW
}

/** Edificios visibles del palacio, con sus pisos, obstáculos y techos. */
export class Palace {
  group = new Group(); segs: Seg[] = []; pads: Pad[] = []; plan!: Plan; castle: number[] = []
  private roof = new Float32Array(0); private cells = new Map<number, Pad[]>()
  constructor(private u: Record<string, IUniform>, private mobile: boolean) {}

  async plans() { const r = await fetch(BASE + 'topkapi_plan.json'); if (!r.ok) throw new Error('topkapi_plan.json: ' + r.status); this.plan = await r.json() as Plan; this.castle = this.axis(this.plan.castle) }
  private axis(p: number[]) { const o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push(...toAxis(p[i], p[i + 1])); return o }
  /** Corrige el relieve satelital: patios parejos, terrazas y muros de contención. */
  level(x: number, z: number, h: number) {
    if (Math.abs(x) > 420 || Math.abs(z) > 620) return h; const [t, s] = toAxis(x, z)
    if (s < -100 && s > -560) { const d = signed(OUTER, t, s); if (d < 30) h += (-.2 - .0095 * Math.max(0, -170 - s) - h) * smooth(30, 0, d) }
    if (t < -125 || t > 150 || s < -200 || s > 220) return h
    const d = signed(this.castle, t, s); if (d <= 0 && d > -5 && (t > 98 && s < 0 || t > 100 && s < 112)) return h + (court(t, s) - h) * smooth(-1.5, -5, d)          // bajo las cocinas, el desnivel queda dentro del edificio
    return d <= 0 ? court(t, s) : d < 1.4 && s > -160 ? court(t, s) + (h - court(t, s)) * smooth(0, 1.4, d) : h
  }
  /** Altura del piso construido, o −∞ donde no hay. */
  floor(x: number, z: number) { const [t, s] = toAxis(x, z), l = this.cells.get(key(t, s)); let h = -Infinity; if (l) for (const p of l) { const a = t - p.t, b = s - p.s, u = a * p.c + b * p.n, v = -a * p.n + b * p.c; if (u >= p.t0 && u <= p.t1 && v >= p.s0 && v <= p.s1) h = Math.max(h, p.y0 + (p.y1 - p.y0) * (v - p.s0) / (p.s1 - p.s0)) } return h }
  /** Altura de los techos, para volar sobre ellos. */
  top(x: number, z: number) { const i = Math.floor(x + SPAN), j = Math.floor(z + SPAN), n = SPAN * 2; return i < 0 || j < 0 || i >= n || j >= n || !this.roof.length ? -Infinity : this.roof[j * n + i] }

  async load(ground: (x: number, z: number) => number, progress: (f: number) => void) {
    const n = this.mobile ? 512 : 1024, [a, b] = await Promise.all([layers(this.mobile ? 'topkapi_t' : 'topkapi_tt', n), layers(this.mobile ? 'topkapi_n' : 'topkapi_nn', n), bounce(this.u)]); this.u.tLay = { value: a }; this.u.tLayN = { value: b }; progress(.3)
    const m = new Mason(RIGHT, AHEAD, this.mobile ? .6 : 1); for (const f of [this.gate, this.second, this.kitchens, this.divan, this.felicity, this.third, this.privy, this.terrace, this.garden, this.harem, this.edges]) { f.call(this, m); await pause() }
    this.outer(m, ground); await pause(); progress(.7); this.segs = m.segs
    for (const p of this.pads) { const r = Math.hypot(Math.max(Math.abs(p.t0), Math.abs(p.t1)), Math.max(Math.abs(p.s0), Math.abs(p.s1))); for (let i = Math.floor((p.t - r) / 8); i <= Math.floor((p.t + r) / 8); i++) for (let j = Math.floor((p.s - r) / 8); j <= Math.floor((p.s + r) / 8); j++) { const k = i * 4096 + j; let l = this.cells.get(k); if (!l) this.cells.set(k, l = []); l.push(p) } }
    this.skyline(m); this.group = await m.build(masonry(this.u, true)); progress(1); return m.triangles
  }
  private skyline(m: Mason) {
    const n = SPAN * 2, r = this.roof = new Float32Array(n * n).fill(-Infinity), p = m.pos
    for (let i = 0; i < p.length; i += 9) { const e = Math.max(Math.hypot(p[i] - p[i + 3], p[i + 2] - p[i + 5]), Math.hypot(p[i] - p[i + 6], p[i + 2] - p[i + 8]), Math.hypot(p[i + 3] - p[i + 6], p[i + 5] - p[i + 8])), k = Math.min(60, Math.ceil(e / .7) + 1); for (let a = 0; a <= k; a++) for (let b = 0; b <= k - a; b++) { const u = a / k, v = b / k, w = 1 - u - v, x = Math.floor(p[i] * w + p[i + 3] * u + p[i + 6] * v + SPAN), z = Math.floor(p[i + 2] * w + p[i + 5] * u + p[i + 8] * v + SPAN); if (x >= 0 && z >= 0 && x < n && z < n) { const y = p[i + 1] * w + p[i + 4] * u + p[i + 7] * v; if (y > r[z * n + x]) r[z * n + x] = y } } }
  }

  // --- piezas ------------------------------------------------------------------------
  /** Piso transitable en el marco actual del albañil; con `y1` distinto, sube hacia adelante. */
  private pad(m: Mason, t0: number, t1: number, s0: number, s1: number, y0: number, y1 = y0) { const o = (m as unknown as { o: number[]; c: number; s: number }); this.pads.push({ t: o.o[0], s: o.o[2], c: o.c, n: o.s, t0, t1, s0, s1, y0: y0 + o.o[1], y1: y1 + o.o[1] }) }
  /** Pórtico: arquería al frente, piso elevado, techo de plomo y muro al fondo. El edificio queda a la izquierda del sentido dado. */
  private portico(m: Mason, t0: number, s0: number, t1: number, s1: number, depth: number, bays: number, o: { y?: number; base?: number; col?: number; top?: number; back?: boolean; lay?: number; holes?: Hole[]; ceil?: number; over?: number; rise?: number; ends?: boolean; r?: number; wallTop?: number; tint?: number } = {}) {
    const L = Math.hypot(t1 - t0, s1 - s0), y = o.y ?? .34, B = o.base ?? 0, col = o.col ?? 3.9, top = o.top ?? 6.1, e = o.over ?? 1.3, up = o.rise ?? 1.5; m.at(t0, B, s0, Math.atan2(s1 - s0, t1 - t0)); const seg = m.solid; m.solid = false; m.ao = .8
    m.box(-.7, L + .7, -.75, depth, -.6, y, M.slab, 0xffffff); m.box(-1.1, L + 1.1, -1.2, 0, -.6, y / 2, M.slab); m.ao = 1; m.solid = seg; this.pad(m, -.7, L + .7, -.75, depth, y); this.pad(m, -1.1, L + 1.1, -1.2, -.7, y / 2)
    m.arcade(0, 0, L, 0, bays, y, col, top, { ends: o.ends, r: o.r }); m.ao = .55; m.face([[0, y + top - .02, .25], [L, y + top - .02, .25], [L, y + top - .02, depth], [0, y + top - .02, depth]], o.ceil ?? M.plaster); m.ao = 1
    const h = y + top; m.face([[-e * .6, h, -e], [L + e * .6, h, -e], [L + e * .6, h + up, depth + .3], [-e * .6, h + up, depth + .3]], M.lead); m.face([[-e * .6, h - .14, -e], [L + e * .6, h - .14, -e], [L + e * .6, h, -e], [-e * .6, h, -e]], M.wood); m.ao = .6; m.face([[-e * .6, h - .14, -e], [L + e * .6, h - .14, -e], [L + e * .6, h - .14, .25], [-e * .6, h - .14, .25]], M.wood, 0xd8c8a8); m.ao = 1
    for (const x of [-e * .6, L + e * .6]) m.face([[x, h - .14, -e], [x, h - .14, depth], [x, h + up, depth + .3], [x, h, -e]], M.lead)
    if (o.back !== false) { m.ao = .62; m.wall(0, depth, L, depth, 0, o.wallTop ?? y + top + up, .7, o.lay ?? M.ashlar, o.tint ?? 0xeee6d6, o.holes ?? [], { inAo: 1 }); m.ao = 1 } m.reset()
  }
  /** Edificio cerrado, con hileras de ventanas y techo de plomo o cúpulas. */
  private hall(m: Mason, t0: number, t1: number, s0: number, s1: number, y0: number, y1: number, o: { lay?: number; tint?: number; win?: [number, number, number, number][]; roof?: number; over?: number; domes?: [number, number, number]; drum?: number; tile?: number; hit?: boolean; cornice?: boolean } = {}) {
    const row = (L: number) => (o.win ?? []).flatMap(([p, w, h, y]) => { const n = Math.floor((L - 1) / p); return Array.from({ length: n }, (_, i): Hole => ({ at: L / 2 + (i - (n - 1) / 2) * p, w, h, y })) })
    m.prism([t0, s0, t1, s0, t1, s1, t0, s1], y0, y1, o.lay ?? M.banded, o.tint, M.lead, { windows: row, hit: o.hit }); if (o.cornice !== false) this.cornice(m, t0, t1, s0, s1, y1)
    if (o.domes) { const [a, b, r] = o.domes; for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) m.dome(t0 + (t1 - t0) * (i + .5) / a, s0 + (s1 - s0) * (j + .5) / b, y1, r, { drum: o.drum }) }
    else if (o.roof) m.hip(t0, t1, s0, s1, y1 + .16, o.roof, o.over ?? .5, o.tile ?? M.lead)
  }
  private cornice(m: Mason, t0: number, t1: number, s0: number, s1: number, y: number) { const g = m.solid; m.solid = false; m.box(t0 - .22, t1 + .22, s0 - .22, s1 + .22, y - .3, y + .04, M.ashlar, 0xf4f0e6, { top: M.lead, under: true }); m.solid = g }
  private merlons(m: Mason, t0: number, s0: number, t1: number, s1: number, y: number, d = .8, lay = M.ashlar) {
    const L = Math.hypot(t1 - t0, s1 - s0), n = Math.max(1, Math.round(L / 1.7)), g = m.solid, a = Math.atan2(s1 - s0, t1 - t0); m.solid = false
    for (let i = 0; i < n; i++) { m.at(t0, 0, s0, a); const x = (i + .5) * L / n; m.box(x - .52, x + .52, 0, d, y, y + .85, lay, 0xffffff, { noTop: true }); m.lathe(x, y + .85, d / 2, [[.74, 0], [.001, .5]], 4, lay, 0xffffff, { smooth: false, turn: Math.PI / 4 }) } m.reset(); m.solid = g
  }
  private bench(m: Mason, t0: number, t1: number, s0: number, s1: number, y: number) { const g = m.solid; m.solid = false; m.box(t0, t1, s0, s1, y, y + .28, M.wood); m.box(t0 + .03, t1 - .03, s0 + .03, s1 - .03, y + .28, y + .46, M.plaster, 0x9c2f2a); m.solid = g }

  // --- primer y segundo patio ----------------------------------------------------------
  /** Puerta de la Salutación (Bâbüsselâm), con sus dos torres octogonales. */
  private gate(m: Mason) {
    for (const t of [13.2, 33.8]) {
      m.lathe(t, -1.5, -172, [[4.7, 0], [4.7, 2.3], [4.35, 2.7], [4.35, 15.2]], 8, M.ashlar, 0xf0ebdf, { smooth: false, turn: Math.PI / 8 }); m.lathe(t, 13.7, -172, [[4.35, 0], [4.9, .7], [4.9, 1.6]], 8, M.ashlar, 0xf0ebdf, { smooth: false, turn: Math.PI / 8 })
      for (let i = 0; i < 24; i++) { const a = (i + .5) / 24 * 6.2832, k = 4.62 * Math.cos(Math.PI / 8) / Math.cos(((a + Math.PI / 8) % (Math.PI / 4)) - Math.PI / 8); m.at(t + Math.cos(a) * k, 0, -172 + Math.sin(a) * k, a); const g = m.solid; m.solid = false; m.box(-.28, .28, -.36, .36, 15.2, 16.1, M.ashlar, 0xf0ebdf); m.solid = g } m.reset()
      m.lathe(t, 15.2, -172, [[4.1, 0], [4.1, 1.7]], 8, M.ashlar, 0xe8e2d4, { smooth: false, turn: Math.PI / 8 }); m.lathe(t, 16.9, -172, [[4.5, 0], [2.2, 5.6], [.001, 11.4]], 8, M.lead, 0xffffff, { smooth: false, turn: Math.PI / 8 }); m.finial(t, -172, 28.2, 1.25)
      for (const a of [-Math.PI / 2, -Math.PI / 4, -Math.PI * .75]) { const c = Math.cos(a), n = Math.sin(a), R = 4.38 * Math.cos(Math.PI / 8) * 1.004 + .05; for (const [y, h] of [[5.2, 1.7], [9.6, 1.7]]) { const p = (k: number, yy: number): [number, number, number] => [t + c * R - n * k, yy, -172 + n * R + c * k]; m.face([p(-.45, y), p(.45, y), p(.45, y + h * .7), p(0, y + h), p(-.45, y + h * .7)], M.window, 0xffffff, [[0, 0], [1, 0], [1, .75], [.5, 1], [0, .75]]) } }
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832, b = (i + 1) / 8 * 6.2832; m.block(t + Math.cos(a) * 4.5, -172 + Math.sin(a) * 4.5, t + Math.cos(b) * 4.5, -172 + Math.sin(b) * 4.5, -2, 15, .1) }
    }
    const door: Hole = { at: 5.8, w: 4.4, h: 6.1, frame: true }
    m.wall(17.7, -173.2, 29.3, -173.2, -.6, 10.6, 1.8, M.ashlar, 0xf0ebdf, [{ ...door, y: -.6, h: 6.7 }], { inAo: .5, reveal: M.marble }); this.merlons(m, 17.7, -173.2, 29.3, -173.2, 10.6, .9)
    m.face([[20.3, 7.2, -173.27], [26.7, 7.2, -173.27], [26.7, 8.5, -173.27], [20.3, 8.5, -173.27]], M.gilt, 0xcfe0d2); m.face(Array.from({ length: 20 }, (_, i) => [23.5 + Math.cos(i * .31416) * .7, 9.5 + Math.sin(i * .31416) * .55, -173.27] as [number, number, number]), M.gold, 0xffffff)          // inscripción y tugra
    m.wall(4, -170.5, 9, -170.5, -.6, 9.2, 1.6, M.ashlar, 0xe9e3d5); m.wall(38, -170.5, 49, -170.5, -.6, 9.2, 1.6, M.ashlar, 0xe9e3d5); this.merlons(m, 4, -170.5, 9, -170.5, 9.2); this.merlons(m, 38, -170.5, 49, -170.5, 9.2)
    // Zaguán y cuerpo de guardia
    m.ao = .5; m.wall(20.6, -171.4, 20.6, -163.6, 0, 7.4, 3, M.ashlar, 0xeee8da, [{ at: 4, w: 1.6, h: 3, y: 0, fill: M.wood, frame: true }]); m.wall(26.4, -163.6, 26.4, -171.4, 0, 7.4, 3, M.ashlar, 0xeee8da, [{ at: 4, w: 1.6, h: 3, y: 0, fill: M.wood, frame: true }]); m.face([[20.6, 7.3, -171.4], [26.4, 7.3, -171.4], [26.4, 7.3, -163.6], [20.6, 7.3, -163.6]], M.gilt, 0xffffff); m.ao = 1
    this.pad(m, 20, 27, -174.5, -163, .06); m.solid = false; m.ao = .5; m.box(20.6, 26.4, -173, -163, -.6, .06, M.slab); m.ao = 1; m.box(20.6, 26.4, -174.5, -173, -.6, .06, M.slab); m.solid = true
    this.hall(m, 6, 17.6, -169, -163.6, -.5, 9.4, { lay: M.ashlar, tint: 0xeae4d6, roof: 1.6, cornice: false }); this.hall(m, 29.4, 48, -169, -163.6, -.5, 9.4, { lay: M.ashlar, tint: 0xeae4d6, roof: 1.6, cornice: false })
    m.wall(43, -163.6, 4, -163.6, 0, 8.4, .5, M.ashlar, 0xeee8da, [{ at: 19.5, w: 4.4, h: 6.1 }]); m.hip(17, 30, -172.6, -163, 10.5, 1.8, .1)
    // Pórtico hacia el segundo patio: diez columnas y alero ancho
    this.portico(m, 44, -156.4, 3, -156.4, 7, 9, { back: false, ceil: M.gilt, over: 2.4, col: 4.4, top: 7, r: .27, rise: 1.6 }); m.solid = false; m.box(20.6, 26.4, -163.7, -155, 0, .345, M.marble); m.solid = true
  }
  private second(m: Mason) {
    const doors = (n: number, p: number, off = p / 2): Hole[] => Array.from({ length: n }, (_, i) => ({ at: off + i * p, w: 1.7, h: 3.3, y: 0, fill: M.wood, frame: true }))
    this.portico(m, 86.5, -163.5, 49, -163.5, 6.5, 8, { holes: doors(3, 12, 6) }); this.hall(m, 49, 94, -181, -170.4, -2, 7.2, { roof: 2.2, win: [[4, 1, 1.6, 4]] })
    this.portico(m, 2, -162.5, -38, -162.5, 6, 9, { holes: doors(2, 18, 9) }); this.portico(m, 87, -9, 87, -163, 7, 28, { holes: doors(9, 17, 8) })
    this.portico(m, -31, -134, -24.4, -69, 5.6, 12, { holes: doors(4, 16, 8), lay: M.rubble }); m.reset()
    m.wall(-37, -133, -39, -163, -.5, 5.2, .8, M.rubble); this.portico(m, 87, -8.2, 86.9, -8.8, 7, 1, { back: false, ends: false })
    // Cisterna, cipreses y las piedras de un pozo antiguo
    m.lathe(3, 0, -80, [[1.7, -.3], [1.7, .8], [1.45, .8], [1.45, .1]], 24, M.marble); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; m.block(3 + Math.cos(a) * 1.6, -80 + Math.sin(a) * 1.6, 3 + Math.cos(a + .52) * 1.6, -80 + Math.sin(a + .52) * 1.6, 0, .9, .1) }
  }
  /** Cocinas: diez salas con cúpula y sus chimeneas, frente al mar de Mármara. */
  private kitchens(m: Mason) {
    this.hall(m, 101, 124.5, -172, 0, -12, 9, { lay: M.banded, tint: 0xf0eadc, win: [[8.6, 1.5, 2.6, 14.5], [8.6, 1.1, 1.8, 18.2]] }); m.wall(94.6, -4, 101, -4, 0, 7, .6, M.rubble)
    for (let i = 0; i < 10; i++) {
      const s = -163.4 + i * 17.2; m.dome(107, s, 9, 5.5, { drum: 1.8, wall: M.banded, h: 4.2 }); m.lathe(107, 14.6, s, [[1.0, 0], [.95, 1.7], [1.25, 1.75], [1.25, 1.95], [.001, 2.9]], 8, M.ashlar, 0xf0ebdf, { smooth: false }); m.finial(107, s, 17.4, .8)
      m.lathe(118, 9, s, [[6.6, 0], [6.6, 1.2], [2.5, 6.6], [1.9, 9.6], [2.25, 9.7], [2.25, 10.1]], 8, M.ashlar, 0xe8e2d4, { smooth: false, turn: Math.PI / 8 }); m.dome(118, s, 19.1, 1.95, { h: 1.7, drum: .5 }); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832 + Math.PI / 8 + .39, c = Math.cos(a), n = Math.sin(a), R = 2.02, p = (q: number, y: number): [number, number, number] => [118 + c * R - n * q, y, s + n * R + c * q]; m.face([p(-.4, 16.9), p(.4, 16.9), p(.4, 18.1), p(-.4, 18.1)], M.window, 0x555555) }
    }
  }
  /** Consejo Imperial (Kubbealtı), Tesoro Exterior y Torre de la Justicia. */
  private divan(m: Mason) {
    const arch = (at: number, w = 3.4, h = 4.8): Hole => ({ at, w, h, y: .5, arch: 'medio' }); m.solid = false; m.box(-13, 3.6, -68.6, -28.6, -.5, .5, M.slab); m.solid = true; this.pad(m, -20.6, 3.6, -68.6, -28.6, .5); this.pad(m, -21, 4.1, -69.2, -28.6, .25); m.solid = false; m.box(-20.6, -13, -68.6, -56, -.5, .5, M.slab); m.box(-21, 4.1, -69.2, -28.6, -.5, .25, M.slab); m.solid = true
    m.arcade(3, -68, 3, -29, 8, .5, 4.4, 7.2, { r: .25 }); m.arcade(-20, -68, 3, -68, 5, .5, 4.4, 7.2, { r: .25 }); m.ao = .55; m.face([[-20, 7.6, -68], [3, 7.6, -68], [3, 7.6, -29], [-2, 7.6, -29], [-2, 7.6, -56], [-20, 7.6, -56]].map(p => p as [number, number, number]).slice(0, 3), M.gilt); m.face([[-20, 7.6, -68], [3, 7.6, -29], [-2, 7.6, -29], [-2, 7.6, -56]], M.gilt); m.face([[-20, 7.6, -68], [-2, 7.6, -56], [-20, 7.6, -56]], M.gilt); m.ao = 1
    // Alero ancho de plomo
    m.solid = false; m.face([[5.2, 7.7, -70.2], [5.2, 7.7, -28.6], [-2, 9.6, -28.6], [-2, 9.6, -56]], M.lead); m.face([[-21.5, 7.7, -70.2], [5.2, 7.7, -70.2], [-2, 9.6, -56], [-21.5, 9.6, -56]], M.lead); m.ao = .6; m.face([[5.2, 7.6, -70.2], [5.2, 7.6, -28.6], [2.7, 7.6, -28.6], [2.7, 7.6, -67.7]], M.gilt); m.face([[-21.5, 7.6, -70.2], [5.2, 7.6, -70.2], [2.7, 7.6, -67.7], [-21.5, 7.6, -67.7]], M.gilt); m.ao = 1; m.face([[5.2, 7.55, -70.2], [5.2, 7.55, -28.6], [5.2, 7.78, -28.6], [5.2, 7.78, -70.2]], M.gold, 0xffffff); m.face([[-21.5, 7.55, -70.2], [5.2, 7.55, -70.2], [5.2, 7.78, -70.2], [-21.5, 7.78, -70.2]], M.gold, 0xffffff); m.solid = true
    // Dos salas abovedadas abiertas hacia el pórtico
    m.ao = .62; m.wall(-2, -56, -2, -29, .5, 11, .8, M.marble, 0xfff6e4, [arch(6.2), arch(6.2 + 14.4)], { back: M.tile, inAo: .5 }); m.wall(-13.8, -29, -13.8, -56, .5, 11, .8, M.ashlar, 0xf0ebdf, [{ at: 6, w: 1.6, h: 1.6, y: 5.4, fill: M.gilt, tint: 0xffd76a }], { back: M.tile, inAo: .5 }); m.wall(-2, -42.5, -13, -42.5, .5, 11, .8, M.tile, 0xffffff, [arch(5.5, 5, 5.4)]); m.wall(-13, -56, -2, -56, .5, 11, .8, M.ashlar, 0xf0ebdf, [], { back: M.tile, inAo: .5 }); m.wall(-2, -29, -13, -29, .5, 11, .8, M.ashlar, 0xf0ebdf, [], { back: M.tile, inAo: .5 }); m.ao = 1
    for (const s of [-35.9, -49.2]) { m.dome(-7.5, s, 11, 5.6, { drum: 1.9, windows: 12, wall: M.ashlar }); m.lathe(-7.5, 11, s, [[5.5, 0], [5.4, 1.9], [4.7, 4], [3, 5.6], [.001, 6.3]], 24, M.gilt, 0xf0e4cc, { ao: .5 }) } m.face([[-13.4, 11, -56.2], [-1.4, 11, -56.2], [-1.4, 11, -28.6], [-13.4, 11, -28.6]], M.lead); m.ao = .45; for (const [a, b] of [[-55.2, -42.6], [-41.7, -29.8]]) m.face([[-12.6, .52, a], [-2.4, .52, a], [-2.4, .52, b], [-12.6, .52, b]], M.gilt, 0xb0483a); for (const [a, b] of [[-55, -43], [-41.4, -30]]) this.bench(m, -12.9, -11.7, a, b, .5); m.ao = 1
    m.solid = false; m.finial(-7.5, -35.9, 5.3, .5); m.solid = true
    // Tesoro Exterior: ocho cúpulas
    this.hall(m, -13, 2.6, -28.2, 3, -.5, 9.4, { lay: M.banded, tint: 0xf4eee0, domes: [2, 4, 3.4], drum: .7, win: [[7.8, 1, 1.7, 6]] })
    // Torre de la Justicia
    m.box(-22, -13, -56, -47, -1, 24, M.ashlar, 0xf2ede2); this.cornice(m, -22, -13, -56, -47, 24); this.cornice(m, -22, -13, -56, -47, 15.5); m.solid = false; m.box(-21.4, -13.6, -55.4, -47.6, 24, 33, M.ashlar, 0xf8f4ea)
    for (const [a, b, c, d] of [[-21.4, -55.4, -13.6, -55.4], [-13.6, -55.4, -13.6, -47.6], [-13.6, -47.6, -21.4, -47.6], [-21.4, -47.6, -21.4, -55.4]]) { m.panes(a, b, c, d, [1.5, 3.9, 6.3].map(at => ({ at, w: 1.35, h: 6.2, y: 25.2, arch: 'medio' }))); for (const k of [.3, 2.7, 5.1, 7.5]) { const f = k / 7.8; m.lathe(a + (c - a) * f, 24.6, b + (d - b) * f, [[.24, 0], [.2, .4], [.2, 7], [.3, 7.4]], 8, M.marble) } }
    m.box(-21.9, -13.1, -55.9, -47.1, 32.6, 33.4, M.ashlar, 0xf8f4ea, { under: true }); m.solid = true; m.lathe(-17.5, 33.4, -51.5, [[5.9, 0], [3.6, 2.6]], 4, M.lead, 0xffffff, { smooth: false, turn: Math.PI / 4 }); m.lathe(-17.5, 36, -51.5, [[2.9, -.5], [2.9, 1.2], [3.2, 1.3], [1.3, 6.4], [.001, 12.6]], 8, M.lead, 0xffffff, { smooth: false, turn: Math.PI / 8 }); m.finial(-17.5, -51.5, 48.5, 1.3)
  }
  /** Puerta de la Felicidad (Bâbüssaâde): dosel con cúpula y paso al tercer patio. */
  private felicity(m: Mason) {
    this.portico(m, 65, -4, 88, -4, 6, 5, { lay: M.ashlar }); this.portico(m, 4, -4, 46.4, -4, 6, 9, { lay: M.ashlar }); this.hall(m, 4, 47, 2.6, 4.6, 0, 8.4, { cornice: false }); this.hall(m, 64, 101, 2.6, 4.6, 0, 8.4, { cornice: false })
    this.portico(m, 47, 11, 5, 11, 6, 9, { back: false }); this.portico(m, 100, 11, 64, 11, 6, 8, { back: false }); m.reset()
    for (const [a, b] of [[5, 47], [64, 100]]) { m.ao = .62; m.wall(b, 5.2, a, 5.2, 0, 8, .5, M.ashlar, 0xf2ece0, Array.from({ length: 5 }, (_, i) => ({ at: 4 + i * 7, w: 1.6, h: 3.2, y: 0, fill: M.wood, frame: true }))); m.ao = 1 }
  }
  private porch(m: Mason) {
    m.solid = false; m.ao = .7; m.box(46.6, 64.4, -13.4, -3.6, -.5, .55, M.marble); m.ao = .5; m.box(46.6, 64.4, -3.6, 11.6, -.5, .55, M.marble); m.ao = 1; m.box(46, 65, -14, 11.6, -.5, .28, M.marble); m.solid = true; this.pad(m, 46.6, 64.4, -13.4, 11.6, .55); this.pad(m, 46, 65, -14, 11.6, .28); this.pad(m, 47, 64, 11.6, 13, .28); m.solid = false; m.box(47, 64, 11.6, 13, -.5, .28, M.marble); m.solid = true
    m.arcade(48, -12.6, 63, -12.6, 3, .55, 4.6, 7, { r: .28, lay: M.marble }); m.arcade(48, -4, 48, -12.6, 2, .55, 4.6, 7, { r: .28, lay: M.marble }); m.arcade(63, -12.6, 63, -4, 2, .55, 4.6, 7, { r: .28, lay: M.marble })
    m.ao = .6; m.wall(47, -3.6, 64, -3.6, .5, 9.4, 1, M.gilt, 0xd9d2b8, [{ at: 8.5, w: 3.8, h: 5.4, y: .55, arch: 'medio', frame: true }], { back: M.marble, reveal: M.marble }); m.wall(64, 10.4, 47, 10.4, .5, 9.4, .8, M.marble, 0xf6f0e2, [{ at: 8.5, w: 3.8, h: 5.4, y: .55, arch: 'medio', frame: true }]); m.wall(53, -2.6, 53, 10, .5, 8, .4, M.plaster, 0xf2e8d2, [{ at: 6, w: 1.6, h: 3, y: .55, fill: M.wood, frame: true }]); m.wall(58, 10, 58, -2.6, .5, 8, .4, M.plaster, 0xf2e8d2, [{ at: 6, w: 1.6, h: 3, y: .55, fill: M.wood, frame: true }]); m.face([[53, 7.6, -2.6], [58, 7.6, -2.6], [58, 7.6, 10], [53, 7.6, 10]], M.gilt); m.face([[48, 7.5, -12.6], [63, 7.5, -12.6], [63, 7.5, -3.6], [48, 7.5, -3.6]], M.gilt); m.ao = 1
    m.hip(47.4, 63.6, -12.6, 11, 7.75, 2.2, 2.1, M.lead, { under: M.gilt, ridge: .9 }); m.dome(55.5, -7.4, 8.6, 3.9, { drum: 1.2, h: 3.3 }); m.solid = false; m.lathe(55.5, 5.5, -7.6, [[.001, 0], [.3, .15], [.42, .42], [.3, .7], [.001, .85]], 14, M.gold, 0xffffff); m.box(55.48, 55.52, -7.62, -7.58, 6.35, 7.5, M.gold, 0xffffff); m.solid = true
  }

  // --- tercer patio ----------------------------------------------------------------------
  private third(m: Mason) {
    this.porch(m)
    // Sala de Audiencias (Arz Odası): 22 columnas y un gran techo con aleros
    const y = .8; m.solid = false; m.box(41, 70, 14.6, 38.6, -.5, y, M.marble); m.box(40.5, 70.5, 14.1, 39.1, -.5, y / 2, M.marble); m.solid = true; this.pad(m, 41, 70, 14.6, 38.6, y); this.pad(m, 40.5, 70.5, 14.1, 39.1, y / 2)
    m.arcade(41.6, 15.2, 69.4, 15.2, 7, y, 4.1, 6.4, { r: .25, lay: M.marble }); m.arcade(69.4, 38, 41.6, 38, 7, y, 4.1, 6.4, { r: .25, lay: M.marble }); m.arcade(69.4, 15.2, 69.4, 38, 4, y, 4.1, 6.4, { r: .25, lay: M.marble, ends: false }); m.arcade(41.6, 38, 41.6, 15.2, 4, y, 4.1, 6.4, { r: .25, lay: M.marble, ends: false })
    m.hip(41.6, 69.4, 15.2, 38, y + 6.5, 5.6, 2.9, M.lead, { under: M.gilt }); m.ao = .55; const door = (at: number): Hole => ({ at, w: 2.4, h: 3.7, y, arch: 'medio', frame: true }), win = (at: number): Hole => ({ at, w: 1.3, h: 2.3, y: y + .8, arch: 'recto', fill: M.window, frame: true }), in1 = { back: M.tile, inAo: .5, reveal: M.marble }
    m.wall(47, 20, 64, 20, y, 7.2, .7, M.tile2, 0xffffff, [win(3), door(8.5), win(14)], in1); m.wall(64, 20, 64, 33.2, y, 7.2, .7, M.tile2, 0xffffff, [win(3.6), win(9.6)], in1); m.wall(64, 33.2, 47, 33.2, y, 7.2, .7, M.tile2, 0xffffff, [win(3), door(8.5), win(14)], in1); m.wall(47, 33.2, 47, 20, y, 7.2, .7, M.tile2, 0xffffff, [win(3.6), win(9.6)], in1)
    m.face([[47, 7.15, 20], [64, 7.15, 20], [64, 7.15, 33.2], [47, 7.15, 33.2]], M.gilt, 0x9fb4ff); m.face([[47.7, y + .015, 20.7], [63.3, y + .015, 20.7], [63.3, y + .015, 32.5], [47.7, y + .015, 32.5]], M.gilt, 0xb34a3a)
    // Trono con dosel
    m.box(47.9, 50.6, 28.8, 32.2, y, y + .7, M.wood); m.solid = false; m.box(48, 50.5, 28.9, 32.1, y + .7, y + .86, M.gilt, 0xd2604a); for (const [a, b] of [[48.1, 29], [50.4, 29], [48.1, 32], [50.4, 32]]) m.lathe(a, y + .7, b, [[.08, 0], [.06, 2.5]], 8, M.gold, 0xffffff); m.dome(49.25, 30.5, y + 3.2, 1.75, { h: .9, drum: 0, lay: M.gilt, tint: 0xe8c874 }); m.solid = true; m.ao = 1
    this.library(m)
    // Mezquita de los Ağas, girada hacia La Meca
    m.at(9, 0, 40.5, -.415); this.hall(m, -7, 7, -13, 13, -.3, 9.5, { lay: M.banded, win: [[4.4, 1.4, 2.6, 1.6], [4.4, 1, 1.4, 6]], roof: 4 }); m.reset(); this.hall(m, -10, -3, 11, 34, -1, 7.5, { roof: 2 })
    // Dormitorio de la Cámara Privada y ala oriental, con sus pórticos
    this.hall(m, -9, 12, 60, 90, -1, 7.8, { roof: 3.6, win: [[4, 1, 1.6, 4.8]], cornice: false }); this.portico(m, 17.6, 62, 17.6, 88, 5.6, 7, { holes: [6, 13, 20].map(at => ({ at, w: 1.7, h: 3.2, y: 0, fill: M.wood, frame: true })) })
    const back = (n: number, p: number): Hole[] => Array.from({ length: n }, (_, i) => ({ at: p * (i + .5), w: 1.7, h: 3.3, y: 0, fill: M.wood, frame: true }))
    this.portico(m, 99.4, 53, 99.4, 13, 5.4, 9, { holes: back(4, 10) }); this.hall(m, 105, 125, 1, 55, -11, 8.4, { roof: 4.2, win: [[4.6, 1.2, 2.2, 13], [4.6, 1, 1.6, 16.4]], cornice: false })
    // Pabellón del Conquistador, que guardó el tesoro
    this.portico(m, 99.4, 90, 99.4, 57, 5.4, 7, { holes: back(3, 11), col: 4.4, top: 6.8, ceil: M.gilt }); this.hall(m, 105, 127, 55, 112, -11, 10.6, { lay: M.ashlar, tint: 0xeee8da, domes: [1, 3, 7.2], drum: 1.6, win: [[4.4, 1.4, 2.8, 13], [4.4, 1.1, 1.7, 17.6]] })
  }
  /** Biblioteca de Ahmed III: cruz griega de mármol con cúpula. */
  private library(m: Mason) {
    const t = 46, s = 52.5, b = 1.7, win: [number, number, number, number][] = [[2.6, 1.3, 2.3, 2.6], [2.6, 1.1, 1.3, 5.7]], w = (x0: number, x1: number, y0: number, y1: number) => this.hall(m, t + x0, t + x1, s + y0, s + y1, -.4, 9, { lay: M.marble, win })
    m.box(t - 8.5, t + 8.5, s - 6.4, s + 6.4, -.4, b, M.marble, 0xf0ece2); w(-3.9, 3.9, -3.9, 3.9); w(-7.4, -3.9, -3, 3); w(3.9, 7.4, -3, 3); w(-3, 3, 3.9, 5.8); m.dome(t, s, 9, 3.8, { drum: 1.4, windows: 8, wall: M.marble }); m.dome(t - 5.7, s, 9, 1.6, { drum: .3 }); m.dome(t + 5.7, s, 9, 1.6, { drum: .3 })
    m.arcade(t - 3.4, s - 6, t + 3.4, s - 6, 3, b, 3.4, 5.2, { r: .2, lay: M.marble }); m.hip(t - 3.4, t + 3.4, s - 6, s - 4, b + 5.3, 1.2, .9, M.lead, { under: M.gilt }); m.lathe(t, 0, s - 8.2, [[1.0, -.3], [.9, 1.1], [1.2, 1.3], [1.2, 1.5]], 8, M.marble, 0xffffff, { smooth: false }); m.block(t - .6, s - 8.2, t + .6, s - 8.2, 0, 1.4, .6)
  }
  /** Cámara Privada, con cuatro cúpulas, y Cámara del Tesoro. */
  private privy(m: Mason) {
    const back = (L: number): Hole[] => Array.from({ length: Math.floor(L / 6) }, (_, i) => ({ at: 3 + i * 6, w: 1.6, h: 3.2, y: 0, fill: i % 2 ? M.window : M.wood, frame: true }))
    this.portico(m, -8, 91, 31.6, 91, 4.4, 8, { holes: back(39), lay: M.tile2, tint: 0xffffff, col: 4.3, top: 6.6, ceil: M.gilt }); this.hall(m, -16, 18, 96, 127, -4, 12, { lay: M.ashlar, tint: 0xeee8da, domes: [2, 2, 6.9], drum: 1.8, win: [[5.4, 1.4, 2.6, 6], [5.4, 1.1, 1.6, 10]] }); this.hall(m, 18, 31.8, 96, 117, -4, 9, { lay: M.ashlar, tint: 0xeee8da, domes: [1, 2, 4.4], drum: .8, win: [[5, 1.2, 2.2, 6]] })
    this.portico(m, 36.8, 91, 67.6, 91, 5.6, 7, { holes: back(30) }); this.hall(m, 36.8, 67.6, 97.4, 118.6, -4, 8.6, { domes: [3, 2, 4.2], drum: .8, win: [[5, 1.2, 2.2, 5.6], [5, 1, 1.4, 9]] })
    this.portico(m, 72.6, 91, 98, 91, 5.6, 6, { holes: back(24) }); this.hall(m, 72.6, 98, 97.4, 119, -4, 8.6, { domes: [2, 2, 4.4], drum: .8, win: [[5, 1.2, 2.2, 5.6]] }); this.hall(m, 98, 105.2, 97, 112, -4, 9, { roof: 2.4 })
    // Paso escalonado hacia el jardín bajo
    m.solid = false; for (let i = 0; i < 20; i++) { const a = 97.6 + i * 1.12, h = LOW * (i + 1) / 20; m.box(67.8, 72.4, a, a + 1.14, h - .6, h + .16, M.slab) } m.solid = true; this.pad(m, 67.6, 72.6, 97.6, 120, .1, LOW + .16)
  }

  // --- cuarto patio -------------------------------------------------------------------------
  /**
   * Quiosco octogonal con pórtico: Bagdad y Revan. Adentro, azulejos, sofás, brasero y cúpula pintada.
   * `R` es la distancia del centro a las columnas.
   */
  private kiosk(m: Mason, t: number, s: number, R: number, bays: number, turn: number) {
    const y = .75, a = R * .62, H = 7.4, K = Math.tan(Math.PI / 8), v = (r: number, i: number): [number, number] => { const q = r / Math.cos(Math.PI / 8), g = i * Math.PI / 4 - Math.PI / 8; return [Math.cos(g) * q, Math.sin(g) * q] }; m.at(t, 0, s, turn)
    const ring = (r: number, y0: number, y1: number, lay: number, g?: number) => { m.solid = false; m.lathe(0, 0, 0, [[r / Math.cos(Math.PI / 8), y0], [r / Math.cos(Math.PI / 8), y1]], 8, lay, 0xffffff, { smooth: false, turn: -Math.PI / 8 }); const q = Array.from({ length: 8 }, (_, i) => { const p = v(r, i); return [p[0], y1, p[1]] as [number, number, number] }); m.face(q, g ?? lay); m.solid = true }
    ring(R + 1.2, -.6, y / 3, M.marble); ring(R + .9, -.6, y * .67, M.marble); ring(R + .6, -.6, y, M.marble, M.slab); this.octagon(m, R + 1.2, y / 3); this.octagon(m, R + .9, y * .67); this.octagon(m, R + .6, y)
    // Pórtico, alero y techo
    for (let i = 0; i < 8; i++) { const p = v(R, i), q = v(R, i + 1); m.arcade(p[0], p[1], q[0], q[1], bays, y, 3.5, 5.3, { r: .17, lay: M.marble, d: .36 }); m.column(p[0], p[1], y, 3.5, .17, 0xffffff, false) }
    const E = (R + 2.1) / Math.cos(Math.PI / 8), I = a / Math.cos(Math.PI / 8); m.lathe(0, 0, 0, [[E, y + 5.2], [E, y + 5.42], [I + .5, H + .4]], 8, M.lead, 0xffffff, { smooth: false, turn: -Math.PI / 8 }); m.lathe(0, 0, 0, [[E, y + 5.2], [I, y + 5.6]], 8, M.gilt, 0xffffff, { smooth: false, turn: -Math.PI / 8, ao: .6 })
    // Muros: azulejos por fuera y por dentro, puertas abiertas en tres lados
    const L = 2 * a * K, side = (i: number): Hole[] => i % 2 === 0 ? [{ at: L / 2, w: 1.35, h: 2.1, y: y + .75, arch: 'recto', fill: M.window, frame: true }, { at: L / 2, w: 1.1, h: 1.5, y: y + 4.0, fill: M.glass }] : i === 3 ? [{ at: L / 2, w: 1.0, h: 1.4, y: y + 4.1, fill: M.glass }] : [{ at: L / 2, w: 1.45, h: 2.75, y, arch: 'punta', frame: true }, { at: L / 2, w: 1.0, h: 1.4, y: y + 4.1, fill: M.glass }]
    m.ao = .62; for (let i = 0; i < 8; i++) { const p = v(a, i), q = v(a, i + 1); m.wall(p[0], p[1], q[0], q[1], y, H + .5, .42, i % 2 ? M.marble : M.tile2, 0xffffff, side(i), { back: M.tile, inAo: .5, reveal: M.marble }) }
    m.ao = .5; const ia = a - .42; m.lathe(0, 0, 0, [[ia / Math.cos(Math.PI / 8), y + 5.75], [ia / Math.cos(Math.PI / 8), y + 6.05]], 8, M.gilt, 0xffe6a8, { smooth: false, turn: -Math.PI / 8 }); const dome: [number, number][] = [[ia * 1.082, 0]]; for (let i = 0; i <= 8; i++) dome.push([Math.max(.001, Math.cos(i / 8 * Math.PI / 2) * ia * .96), .25 + Math.sin(i / 8 * Math.PI / 2) * ia * .8]); m.lathe(0, H - .1, 0, dome, 28, M.gilt, 0xf0c8a0, { ao: .55 }); m.ao = 1
    m.dome(0, 0, H + .3, ia * 1.04, { drum: .9, h: ia * .88, windows: 0 })
    // Sofás bajo las ventanas, alfombra, chimenea y brasero
    m.ao = .5; m.lathe(0, y + .012, 0, [[.001, 0], [ia * .72, .002]], 32, M.gilt, 0xb23c30); const o = this.frame(m)
    for (const i of [0, 2, 4, 6]) { const g = i * Math.PI / 4; m.at(t, 0, s, turn + g); this.bench(m, ia - .95, ia - .02, -L * .36, L * .36, y); m.solid = false; for (const k of [-.27, 0, .27]) m.box(ia - .24, ia - .06, L * k - .3, L * k + .3, y + .46, y + .84, M.gilt, [0xd8a24a, 0x9fc0a8, 0xc8574a][Math.round(k * 4 + 1)]); m.solid = true } m.at(...o)
    m.at(t, 0, s, turn + 3 * Math.PI / 4); m.box(ia - .55, ia, -.75, .75, y, y + 1.1, M.marble); m.solid = false; m.face([[ia - .56, y + .1, -.45], [ia - .56, y + .1, .45], [ia - .56, y + .85, .45], [ia - .56, y + .85, -.45]], M.cobble, 0x1a1512); m.lathe(ia, y + 1.1, 0, [[.85, 0], [.7, .5], [.12, 2.5], [.001, 2.8]], 12, M.gold, 0xffffff, { arc: [Math.PI / 2, Math.PI * 1.5] }); m.solid = true
    m.at(t, 0, s, turn); m.lathe(0, y, 0, [[.42, 0], [.3, .18], [.12, .3], [.12, .5], [.48, .72], [.5, .82], [.4, .95], [.2, 1.12], [.07, 1.2], [.09, 1.32], [.001, 1.4]], 20, M.gold, 0xffffff); m.block(0, 0, .01, 0, y, y + 1.4, .45); m.ao = 1; m.reset()
  }
  private frame(m: Mason): [number, number, number, number] { const o = m as unknown as { o: number[]; c: number; s: number }; return [o.o[0], o.o[1], o.o[2], Math.atan2(o.s, o.c)] }
  /** Piso octogonal, como cuatro rectángulos girados. */
  private octagon(m: Mason, r: number, y: number) { const o = this.frame(m), k = r * Math.tan(Math.PI / 8); for (let i = 0; i < 4; i++) { m.at(o[0], o[1], o[2], o[3] + i * Math.PI / 4); this.pad(m, -r, r, -k, k, y) } m.at(...o) }
  private rail(m: Mason, t0: number, s0: number, t1: number, s1: number, y = 0) { const L = Math.hypot(t1 - t0, s1 - s0), n = Math.max(1, Math.round(L / 3)), g = m.solid; m.at(t0, y, s0, Math.atan2(s1 - s0, t1 - t0)); m.solid = false; m.box(0, L, -.07, .07, 0, .82, M.marble, 0xf2efe6); m.box(0, L, -.13, .13, .82, .96, M.marble); for (let i = 0; i <= n; i++) { m.box(L * i / n - .15, L * i / n + .15, -.15, .15, 0, 1.12, M.marble); m.lathe(L * i / n, 1.12, 0, [[.13, 0], [.16, .1], [.001, .3]], 8, M.marble) } m.solid = g; m.block(0, 0, L, 0, -.5, 1.1, .15); m.reset() }
  /** Muro de contención con su coronación. */
  private hold(m: Mason, t0: number, s0: number, t1: number, s1: number, y0: number, y1 = .1) { m.wall(t0, s0, t1, s1, y0, y1, 1.3, M.rubble, 0xf2ece0, [], { top: M.slab }) }
  /** Terraza de mármol: Quiosco de Bagdad, de Revan, Sala de la Circuncisión, baldaquino del Iftar y estanque. */
  private terrace(m: Mason) {
    m.solid = false; for (const [a, b, c, d] of [[-32, 36, 112, 141], [-32, 8, 141, 182]]) { m.box(a, b, c, d, -.6, .03, M.slab); this.pad(m, a, b, c, d, .03) } m.solid = true
    this.kiosk(m, -11, 164, 8.6, 3, 0); this.kiosk(m, 10.5, 132, 6.2, 2, Math.PI)
    // Sala de la Circuncisión: fachada de azulejos bajo un alero
    const win = (at: number): Hole[] => [{ at, w: 1.4, h: 2.3, y: 1.1, arch: 'recto', fill: M.window, frame: true }, { at, w: 1.1, h: 1.3, y: 4.1, fill: M.glass }]; m.wall(-16, 129, -28.6, 129, -4, 6.6, .7, M.tile2, 0xffffff, [...win(2.4), { at: 6.3, w: 1.7, h: 3, y: .1, fill: M.wood, frame: true }, ...win(10.2)]); m.solid = true; this.hall(m, -28.6, -16, 114, 128.4, -4, 6.5, { lay: M.ashlar, win: [[4, 1.3, 2.3, 5.1]], cornice: false }); m.hip(-28.6, -16, 114, 129, 6.7, 2.4, 1.7, M.lead, { under: M.gilt })
    // Baldaquino del Iftar, asomado al Cuerno de Oro
    const t = -32.1, s = 145, r = 1.45; m.solid = false; m.box(t - 1.9, t + 1.7, s - 1.8, s + 1.8, -4.2, .16, M.marble); m.solid = true; this.pad(m, t - 1.9, t + 1.7, s - 1.8, s + 1.8, .16); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m.lathe(t + a * r, .16, s + b * r, [[.16, 0], [.09, .25], [.075, .5], [.075, 2.9], [.13, 3.05]], 10, M.gold, 0xffffff); m.block(t + a * r, s + b * r, t + a * r, s + b * r, 0, 3, .1) }
    m.solid = false; m.lathe(t, 3.15, s, [[2.5, 0], [2.5, .12], [1.9, .75], [1.25, 1.35], [.6, 1.72], [.001, 1.95]], 16, M.gold, 0xffffff, { smooth: false }); m.finial(t, s, 5.05, .75); m.solid = true; m.ao = .7; m.face([[t - 1.9, 3.14, s - 1.9], [t + 1.9, 3.14, s - 1.9], [t + 1.9, 3.14, s + 1.9], [t - 1.9, 3.14, s + 1.9]], M.gilt); m.ao = 1; this.rail(m, t - 1.8, s - 1.7, t - 1.8, s + 1.7, .16); this.rail(m, t - 1.8, s - 1.75, t + .5, s - 1.75, .16); this.rail(m, t + .5, s + 1.75, t - 1.8, s + 1.75, .16)
    // Estanque con surtidor
    const a = -12, b = 0, c = 138.5, d = 147.5; m.solid = false; for (const [p, q, e, f] of [[a, b, c, c + .5], [a, b, d - .5, d], [a, a + .5, c, d], [b - .5, b, c, d]]) m.box(p, q, e, f, -.3, .5, M.marble); m.face([[a + .4, .3, c + .4], [b - .4, .3, c + .4], [b - .4, .3, d - .4], [a + .4, .3, d - .4]], M.marble, 0x3f8f98); m.lathe(-6, .2, 143, [[.9, 0], [.8, .35], [.2, .5], [.16, .95], [.62, 1.12], [.6, 1.2], [.08, 1.18], [.06, 1.5], [.001, 1.56]], 16, M.marble); m.solid = true; for (const [p, q, e, f] of [[a, c, b, c], [b, c, b, d], [b, d, a, d], [a, d, a, c]]) m.block(p, q, e, f, -.3, .6, .1)
    // Bordes: contención y barandas
    this.hold(m, 8, 182, -32, 182, -16); this.hold(m, -32, 182, -32, 129, -5); this.hold(m, 36, 141, 8, 141, -5); this.hold(m, 8, 141.2, 8, 182, -5); this.hold(m, 36, 119, 36, 126.5, -5); this.hold(m, 36, 133.5, 36, 141, -5)
    this.rail(m, -32, 181.7, 7.8, 181.7); this.rail(m, -31.6, 147, -31.6, 181.7); this.rail(m, -31.6, 130, -31.6, 143); this.rail(m, 7.7, 141.6, 7.7, 181.7); this.rail(m, 8, 140.8, 35.6, 140.8); this.rail(m, 35.6, 134, 35.6, 140.8); this.rail(m, 35.6, 118.6, 35.6, 126.2)
    m.at(36, 0, 130, -Math.PI / 2); m.solid = false; for (let i = 0; i < 20; i++) { const q = i * .4, h = LOW * (i + 1) / 20; m.box(-3.5, 3.5, q, q + .42, LOW - .4, h + .17, M.marble) } m.solid = true; this.pad(m, -3.5, 3.5, -.1, 8, .06, LOW + .06); m.reset()
  }
  /** Jardín de los Tulipanes: Pabellón del Sofá, Quiosco Mecidiye y dependencias. */
  private garden(m: Mason) {
    const row = (L: number) => { const n = Math.floor(L / 1.75); return Array.from({ length: n }, (_, i): Hole => ({ at: L / 2 + (i - (n - 1) / 2) * 1.75, w: 1.25, h: 2.6, y: .5, arch: 'recto' })) }
    for (const [a, b, c, d] of [[13, 22, 153, 165], [22, 34.4, 150, 162]]) { m.box(a + .4, b - .4, c + .4, d - .4, LOW - .5, -.3, M.ashlar, 0xe9e3d5); m.prism([a, c, b, c, b, d, a, d], -.35, 3.6, M.plaster, 0xf4e6c8, M.lead, { windows: row }); m.hip(a, b, c, d, 3.75, 2.1, 1.3, M.lead, { under: M.gilt }) }
    this.hall(m, 89, 105, 148, 186, LOW - 9, LOW + 1, { lay: M.ashlar, cornice: false }); const y = LOW + 1; m.prism([89, 148, 105, 148, 105, 186, 89, 186], y, y + 7.6, M.marble, 0xfaf6ec, M.lead, { windows: L => { const n = Math.floor(L / 3.4); return Array.from({ length: n }, (_, i): Hole => ({ at: L / 2 + (i - (n - 1) / 2) * 3.4, w: 1.6, h: 4.3, y: 1, arch: 'medio' })) } }); this.cornice(m, 89, 105, 148, 186, y + 7.2)
    m.solid = false; for (let i = 0; i <= 11; i++) for (const t of [88.9, 105.1]) m.box(t - .28, t + .28, 149 + i * 3.27 - .3, 149 + i * 3.27 + .3, y, y + 7, M.marble); for (const t of [89.2, 104.8]) m.box(t - .15, t + .15, 148, 186, y + 7.6, y + 8.5, M.marble); m.solid = true
    this.hall(m, 81, 88, 134, 141, LOW - .5, LOW + 5, { lay: M.plaster, tint: 0xf6e2c4, roof: 1.6, win: [[2.4, 1.1, 2.2, 1.4]] }); m.at(106, LOW, 126, .13); this.hall(m, -5, 5, -4, 4, -.5, 6.2, { lay: M.ashlar, win: [[2.8, 1.1, 2.4, 1.6]], roof: 2.6 }); m.reset(); this.minaret(m, 100.5, 121.5, LOW, 17, .75)
    // Fuente y macizos de tulipanes
    m.lathe(60, LOW, 150, [[3.2, -.3], [3.2, .55], [2.8, .55], [2.8, .3], [.001, .3]], 8, M.marble, 0xffffff, { smooth: false }); m.block(58, 150, 62, 150, LOW, LOW + 1, 1.6); m.lathe(60, LOW + .3, 150, [[.3, 0], [.2, .8], [.9, 1.05], [.85, 1.15], [.001, 1.12]], 14, M.marble)
    const r = rng(12), hue = [0xa8281f, 0xcf9a34, 0xb8486a, 0xe2dccb, 0x6e2a55]; m.solid = false; for (const [a, b, c, d] of [[44, 55, 144, 147], [44, 55, 153, 156], [65, 78, 144, 147], [65, 78, 153, 156], [46, 54, 126, 129], [58, 74, 160, 163]]) { m.box(a, b, c, d, LOW - .2, LOW + .12, M.cobble, 0x6a5238); for (let i = 0; i < (this.mobile ? 90 : 300); i++) { const x = a + .2 + r() * (b - a - .4), z = c + .2 + r() * (d - c - .4), h = .24 + r() * .14; m.lathe(x, LOW + .1, z, [[.045, 0], [.028, h * .45], [.005, h * .8], [.005, h]], 4, M.plaster, r() < .5 ? 0x3d5a26 : 0x4b6b2e); m.lathe(x, LOW + .1 + h, z, [[.006, -.01], [.030, .012], [.034, .035], [.020, .072]], this.mobile ? 5 : 7, M.plaster, hue[((x - a) / 1.6 | 0) % 5]) } } m.solid = true
  }
  minaret(m: Mason, t: number, s: number, y: number, h: number, r: number, balconies = 1, tint = 0xf2ede2) {
    const g = m.solid, k = h / 17; m.solid = false; m.lathe(t, y, s, [[r * 1.7, -.5], [r * 1.7, h * .16], [r, h * .24], [r * .94, h * .62]], 12, M.ashlar, tint); for (let i = 0; i < balconies; i++) { const b = h * (.62 - i * .16); m.lathe(t, y + b, s, [[r, -.7 * k], [r * 1.75, 0], [r * 1.75, .9 * Math.sqrt(k)], [r * 1.65, .9 * Math.sqrt(k)], [r * 1.6, .05]], 12, M.marble, tint) }
    m.lathe(t, y, s, [[r * .82, h * .62], [r * .8, h * .78], [r * 1.05, h * .785], [.001, h]], 12, M.ashlar, tint); m.lathe(t, y, s, [[r * 1.12, h * .785], [r * .5, h * .9], [.001, h * 1.002]], 12, M.lead); m.finial(t, s, y + h, .6 * Math.sqrt(k)); m.solid = g; m.block(t, s, t, s, y - 1, y + h * .3, r * 1.7)
  }

  // --- harén, muros y entorno ------------------------------------------------------------------
  private harem(m: Mason) {
    const h = this.plan.b['4743322'], out = this.axis(h.p), holes = (h.i ?? []).map(q => this.axis(q)), r = rng(61); m.prism(out, -10, 6.2, M.rubble, 0xeee6d6, M.lead, { windows: L => { const n = Math.floor(L / 3.6); return Array.from({ length: n }, (_, i) => [{ at: L / 2 + (i - (n - 1) / 2) * 3.6, w: 1.2, h: 2.1, y: 11.6 }, { at: L / 2 + (i - (n - 1) / 2) * 3.6, w: .9, h: 1.3, y: 14.4 }, { at: L / 2 + (i - (n - 1) / 2) * 3.6, w: 1.1, h: 1.7, y: 6.6 }]).flat() } })
    const C = 8.4; m.solid = false; for (let t = -104; t < -8; t += C) for (let s = -53; s < 98; s += C) {
      if (signed(out, t, s) > -4.6 || holes.some(q => signed(q, t, s) < 5)) continue
      const y = 6.2 + [1.2, 2.4, 3.6, 5.6][r() * 4 | 0], a = C / 2 - .15, k = r(), win: [number, number, number, number][] = y > 9 ? [[2.4, .9, 1.5, y - 6.2 + 7]] : []
      this.hall(m, t - a, t + a, s - a, s + a, -1, y, { lay: k < .3 ? M.plaster : M.banded, tint: k < .3 ? 0xf0e2c8 : 0xf2ecde, win, cornice: true, ...(k < .62 ? { domes: [1, 1, 2.6 + r() * 1.1] as [number, number, number], drum: .5 + r() } : { roof: 1.6 + r() }) })
      if (r() < .4) { const x = t + (r() - .5) * 5, z = s + (r() - .5) * 5; m.lathe(x, y, z, [[.55, 0], [.5, 3.4], [.72, 3.5], [.72, 3.8], [.001, 4.7]], 8, M.ashlar, 0xf0ebdf, { smooth: false }) }
    } m.solid = true
    // Sala Imperial: la cúpula mayor del harén
    m.dome(-56, 34, 9, 6.6, { drum: 3, windows: 16, wall: M.ashlar })
  }
  /** Muros exteriores de contención, siguiendo el contorno real. */
  private edges(m: Mason) {
    const p = this.castle; for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length, a = [p[i], p[i + 1]], b = [p[j], p[j + 1]], mt = (a[0] + b[0]) / 2, ms = (a[1] + b[1]) / 2; if (ms < -150 && mt > -78 && mt < 49 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue; const low = court(mt * .985, ms * .985), harem = mt < -30 && ms < 98 && ms > -60; if (harem) continue; m.wall(a[0], a[1], b[0], b[1], -18, low + (mt > 100 && ms < 0 ? -6 : 1.25), .9, M.rubble, 0xe9e1d0, [], { top: M.slab }) }
    this.hold(m, -32, 113, -32, 98, -5); m.prism(this.axis(this.plan.b['32396154'].p), -8, 6.8, M.rubble, 0xf0e8d8, M.lead, { windows: L => Array.from({ length: Math.floor(L / 5) }, (_, i) => ({ at: 2.5 + i * 5, w: 1.1, h: 1.8, y: 11 })) }); for (let i = 0; i < 7; i++) m.dome(-66 + (i % 2) * -10, -152 + i * 14, 6.8, 3.1, { drum: .6 })
    for (const [a, b, c, d] of [[4, -169, -39, -169], [-39, -169, -74, -166]]) { m.wall(c, d, a, b, -2, 6.6, 1.1, M.rubble, 0xf2ecde); this.merlons(m, c, d, a, b, 6.6, 1, M.rubble) } this.hall(m, -20, 0, -168, -163.2, -1, 6, { cornice: false })
  }
  /** Primer patio, Santa Irene, museo arqueológico, murallas y vecinos inmediatos. */
  private outer(m: Mason, ground: (x: number, z: number) => number) {
    const done = new Set('32396096 32396111 32396154 32396205 32396231 32396236 32396254 32396266 32396296 103907772 103907788 103907794 103907804 103907818 194486642 261824324 261824325 335402649 335402652 335402653 335402654 335402670 335402671 335415776 969327995 969865284 969865285 1272157518 1396051571 1272160892 1272160893 1272160894 4743322'.split(' ')), r = rng(8), low = (q: number[]) => { let y = 1e9; for (let i = 0; i < q.length; i += 2) y = Math.min(y, ground(...toSite(q[i], q[i + 1]))); return y }
    for (const [id, b] of Object.entries(this.plan.b)) {
      if (done.has(id) || b.p.length < 6) continue; const q = this.axis(b.p), y = low(q); let t = 0, s = 0; for (let i = 0; i < q.length; i += 2) { t += q[i]; s += q[i + 1] } t /= q.length / 2; s /= q.length / 2; const big = Math.abs(signedArea(q))
      if (id === '109862851' || Math.hypot(...toSite(t, s)) > 470) continue; if (id === '4742554') { this.irene(m, -58, -400, y); continue }
      const museum = id === '319020883', h = b.h ?? (b.l ? b.l * 3.3 + 1 : museum ? 13 : big > 900 ? 9.5 : 5 + r() * 3.5), lay = museum || big > 900 ? M.ashlar : r() < .5 ? M.plaster : M.rubble, tint = museum ? 0xf2e6cc : [0xf0e4cc, 0xe8dcc6, 0xf4ead8, 0xe6d2b4][r() * 4 | 0], win = (L: number) => { const n = Math.floor(L / 4), f = Math.max(1, Math.floor(h / 4)); return Array.from({ length: n * f }, (_, i): Hole => ({ at: L / 2 + (i % n - (n - 1) / 2) * 4, w: 1.2, h: 2, y: 3.4 + (i / n | 0) * 4, arch: 'recto' })) }
      if (q.length === 8 && big < 2200) { const a = Math.atan2(q[3] - q[1], q[2] - q[0]), w = Math.hypot(q[2] - q[0], q[3] - q[1]), d = Math.hypot(q[4] - q[2], q[5] - q[3]); m.at(t, y, s, a); m.prism([-w / 2, -d / 2, w / 2, -d / 2, w / 2, d / 2, -w / 2, d / 2], -2, h, lay, tint, M.lead, { windows: win }); m.hip(-w / 2, w / 2, -d / 2, d / 2, h + .16, Math.min(w, d) * .22, .5, M.roof); m.reset() }
      else { m.prism(q, y - 2, y + h, lay, tint, M.roof, { windows: win }) }
      if (museum) { m.at(t, y, s, 0); m.reset() }
    }
    for (const w of this.plan.walls) {                                                          // murallas y muros del primer patio
      const q = this.axis(w.p); if (w.k === 'hedge') { for (let i = 0; i + 3 < q.length; i += 2) this.hedge(m, q[i], q[i + 1], q[i + 2], q[i + 3], ground); continue } if (w.k === 'fence') continue; const ring = q[0] === q[q.length - 2] && q[1] === q[q.length - 1]
      if (w.k === 'city_wall' && ring) { const y = low(q); m.prism(q.slice(0, -2), y - 6, y + 11, M.rubble, 0xe0d6c2, M.slab); continue }
      if (signed(this.castle, q[0], q[1]) < 0) continue; for (let i = 0; i + 3 < q.length; i += 2) { const y = Math.min(ground(...toSite(q[i], q[i + 1])), ground(...toSite(q[i + 2], q[i + 3]))); if (Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]) > .6) m.wall(q[i], q[i + 1], q[i + 2], q[i + 3], y - 3, y + (w.k === 'city_wall' ? 9 : 4.6), w.k === 'city_wall' ? 1.8 : .8, M.rubble, 0xe9dfcc) }
    }
    // Puerta Imperial (Bâb-ı Hümâyûn)
    const gy = ground(...toSite(45, -495)); m.at(45, gy, -495, -.27); m.wall(-12, -6, 12, -6, -1, 14, 3, M.marble, 0xf4f0e6, [{ at: 12, w: 4.6, h: 8.4, y: -1, frame: true }, { at: 5, w: 1.6, h: 4, y: 1, fill: M.marble, tint: 0xb8b2a4 }, { at: 19, w: 1.6, h: 4, y: 1, fill: M.marble, tint: 0xb8b2a4 }]); m.wall(12, 6, -12, 6, -1, 14, 3, M.ashlar, 0xeee8da, [{ at: 12, w: 4.6, h: 8.4, y: -1, frame: true }]); m.box(-12, -2.6, -3, 3, -1, 14, M.ashlar); m.box(2.6, 12, -3, 3, -1, 14, M.ashlar); m.solid = false; m.face([[-3.4, 8.6, -6.08], [3.4, 8.6, -6.08], [3.4, 10.6, -6.08], [-3.4, 10.6, -6.08]], M.gilt, 0xcfe0d2); m.box(-12.4, 12.4, -6.4, 6.4, 13.6, 14.4, M.marble, 0xffffff, { top: M.lead, under: true }); m.solid = true; m.reset(); this.merlons(m, 33, -497.5, 56, -504, gy + 14.4)
    // Fuente del verdugo, junto a la puerta
    m.solid = false; m.box(40, 43, -178.4, -177.6, -1, 2.6, M.marble); m.box(40.3, 42.7, -179.4, -178.4, -1, .5, M.marble); m.face([[41, 1, -178.42], [42, 1, -178.42], [42, 1.9, -178.42], [41, 1.9, -178.42]], M.gilt); m.solid = true; m.block(40, -178.6, 43, -178.6, -1, 2.6, .6)
  }
  private hedge(m: Mason, t0: number, s0: number, t1: number, s1: number, ground: (x: number, z: number) => number) { const L = Math.hypot(t1 - t0, s1 - s0); if (L < .8 || Math.max(Math.abs(t0), Math.abs(s0)) > 420 || signed(this.castle, t0, s0) < 0) return; const n = Math.ceil(L / 8), g = m.solid; m.solid = false; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, p = t0 + (t1 - t0) * a, q = s0 + (s1 - s0) * a, y = ground(...toSite(p, q)); m.at(p, y, q, Math.atan2(s1 - s0, t1 - t0)); m.box(0, L * (b - a) + .1, -.35, .35, -.5, .7, M.plaster, 0x3f5a2a) } m.reset(); m.solid = g }
  /** Santa Irene, iglesia bizantina del primer patio. */
  private irene(m: Mason, t: number, s: number, y: number) {
    m.at(t, y, s, -.25); this.hall(m, -24, 26, -15, 15, -2, 14, { lay: M.banded, tint: 0xf0dcc8, win: [[5.4, 1.6, 3.2, 5], [5.4, 1.6, 3, 10.5]], roof: 2.4, cornice: false }); this.hall(m, -18, 20, -11, 11, 12, 21, { lay: M.banded, tint: 0xf0dcc8, win: [[4.4, 1.7, 3.6, 4]], roof: 1.6, cornice: false }); m.dome(9, 0, 21, 8.2, { drum: 5.6, windows: 20, wall: M.brick, wallTint: 0xf0d8c4, tint: 0xf2f2f0 }); m.dome(-9, 0, 21, 7, { drum: 2, h: 4.6, wall: M.brick }); m.lathe(26, -2, 0, [[6.5, 0], [6.5, 13], [6.9, 13.1], [3.5, 15.6], [.001, 16.4]], 8, M.banded, 0xf0dcc8, { smooth: false }); m.reset()
  }

  /** Pavimentos y césped: rojo, adoquín; verde, mármol; azul, césped. */
  paving() {
    const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!, k = n / (2 * PAVE); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over'
    g.setTransform(RIGHT[0] * k, RIGHT[1] * k, AHEAD[0] * k, AHEAD[1] * k, n / 2, n / 2 + PSHIFT * k); const poly = (p: number[], f: string) => { g.fillStyle = f; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill() }, line = (w: number, f: string, ...p: number[]) => { g.strokeStyle = f; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke() }, R = '#ff0000', G = '#00ff00', B = '#0000ff'
    poly(OUTER, B); poly(this.castle, B)
    for (const w of this.plan.paths) { const q = this.axis(w.p); if (q[1] > -168 && signed(this.castle, q[0], q[1]) < 3) continue; line(/service|road|resid|pedest|tert|second/.test(w.k) ? 7 : 3.4, R, ...q) }
    line(11, R, 23.5, -176, 24, -230, 6, -330, 10, -430, 45, -485); line(16, R, 10, -180, 40, -180)
    // Segundo patio: senderos que se abren desde la puerta
    line(7, R, 23.5, -156, 40, -80, 55.5, -14); line(4, R, 23.5, -150, 6, -48); line(4, R, 23.5, -150, -26, -110); line(4, R, 26, -148, 84, -90); line(4, R, 50, -40, 84, -40); line(4, R, 48, -30, 6, -30); line(5, R, 0, -158, 46, -158, 84, -158, 84, -10, 6, -10, 6, -70, -20, -72, -27, -132, -34, -158, 0, -158)
    // Tercer patio y terraza
    poly([-3, 9, 101, 9, 101, 92, -9, 92, -9, 58, 20, 56], R); poly([22, 64, 34, 64, 34, 86, 22, 86], B); poly([60, 46, 94, 46, 94, 84, 60, 84], B); poly([76, 16, 95, 16, 95, 40, 76, 40], B); poly([22, 16, 36, 16, 36, 38, 24, 38], B)
    line(3, R, 77, 46, 77, 84); line(3, R, 60, 66, 94, 66); poly([32, 88, 36.6, 88, 36.6, 122, 32, 122], G); poly([-32, 112, 36, 112, 36, 141, 8, 141, 8, 182, -32, 182], G); line(4, R, 70, 118, 70, 130, 44, 130); line(4, R, 70, 130, 88, 144, 88, 190, 40, 190, 38, 150, 44, 130); line(3, R, 60, 130, 60, 190); line(3, R, 40, 150, 88, 150)
    return c
  }
}
const SPAN = 300, key = (t: number, s: number) => Math.floor(t / 8) * 4096 + Math.floor(s / 8), signedArea = (p: number[]) => { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2 }
