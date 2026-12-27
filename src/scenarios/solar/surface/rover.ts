import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, Quaternion, SRGBColorSpace, TextureLoader, Vector3, type IUniform, type Texture } from 'three'
import { material } from './props'
import { BASE } from './terrain'

/** Rapidez máxima, m/s: normal, con la palanca táctil, con Mayús y en realidad virtual. Son ficticias: el Perseverance real no pasa de 152 m por hora. */
export const TOP = { cruise: 10, touch: 15, fast: 20, xr: 8, back: 4 }
/** Pendiente en que se detiene. El real resiste 45° sin volcar y sus conductores evitan más de 30°. */
export const STEEP = 35 * Math.PI / 180
/** Profundidad de líquido que puede vadear, m. */
export const FORD = .45
const REAL = 152                                                       // m por hora
const HALF = .95, WIDE = 1.15, R = .262                                // dos círculos que lo contienen y radio de las ruedas, m
/** Ruedas del modelo: x a la izquierda, z hacia adelante. */
const HUBS: [number, number][] = [[1.062, 1.095], [-1.062, 1.095], [1.184, -.09], [-1.184, -.09], [1.062, -1.165], [-1.062, -1.165]]
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const n0 = (x: number) => Math.round(x).toLocaleString('es-CL'), n1 = (x: number) => x.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const span = (s: number) => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(Math.round(s / 60) / 60)} h ${Math.round(s / 60) % 60} min`

/** Obstáculo circular. Con `h` baja (altura, m), la rueda le pasa por encima. */
export interface Rock { x: number; z: number; r: number; h?: number }
export interface Track { height(x: number, z: number): number; depth(x: number, z: number): number; g: number; radius: number; rocks: Rock[]; blocks: Rock[] }
/** Acelerador y dirección (derecha positiva), de −1 a 1; `top`, rapidez máxima. */
export interface Wheel { gas: number; turn: number; top: number; brake?: boolean }
export type Event = '' | 'choque' | 'pendiente' | 'agua' | 'borde' | 'toca'
export const climbable = (o: Rock) => o.h !== undefined && o.h <= .40

/** Mecánica del rover, sin dibujo. */
export class Drive {
  p = new Vector3(); yaw = 0; v = 0; vy = 0; steer = 0; spin = 0; rate = 0; air = false
  /** Inclinación del suelo bajo las ruedas: hacia adelante y hacia la izquierda. */
  fore = 0; side = 0; ground = Array(6).fill(0) as number[]
  /** Fuerza del último golpe, m/s. */
  hit = 0
  log = { distance: 0, time: 0, top: 0, jump: 0 }; private flown = 0; private near: Rock[] = []; private hard: Rock[] = []; private seen = new Vector3(1e9, 0, 0); private rise = 0
  readonly g: number; readonly pull: number; readonly grip: number
  constructor(private t: Track) {
    this.g = Math.max(t.g, 1.6); this.pull = clamp(.7 * this.g, 2.6, 4.2); this.grip = clamp(.8 * this.g, 3, 6)          // en los mundos con menos gravedad que la Luna casi no habría agarre
  }
  get slope() { return Math.atan(Math.hypot(this.fore, this.side)) }
  get still() { return !this.air && Math.abs(this.v) < .01 && Math.abs(this.rate) < .01 }
  private look() {
    if (Math.hypot(this.seen.x - this.p.x, this.seen.z - this.p.z) < 3) return; this.seen.copy(this.p)
    const c = (o: Rock) => Math.abs(o.x - this.p.x) < 7 + o.r && Math.abs(o.z - this.p.z) < 7 + o.r; this.near = this.t.rocks.filter(o => climbable(o) && c(o)); this.hard = [...new Set([...this.t.blocks, ...this.t.rocks])].filter(o => !climbable(o) && c(o))
  }
  /** Altura a la que apoya una rueda: el suelo o la piedra que pisa. */
  private rest(x: number, z: number) { let h = 0; for (const o of this.near) { const d = ((x - o.x) ** 2 + (z - o.z) ** 2) / (o.r * o.r); if (d < 1) h = Math.max(h, o.h! * (1 - d)) } return this.t.height(x, z) + h }
  /** Apoya las seis ruedas y devuelve la altura media. */
  settle() {
    this.look(); const a = this.yaw + Math.PI, c = Math.cos(a), s = Math.sin(a), g = this.ground
    HUBS.forEach(([x, z], i) => { g[i] = this.rest(this.p.x + x * c + z * s, this.p.z - x * s + z * c) })
    this.fore = (g[0] + g[1] - g[4] - g[5]) / 4.52; this.side = (g[0] + g[2] + g[4] - g[1] - g[3] - g[5]) / 6.62; return (g[0] + g[1] + g[2] + g[3] + g[4] + g[5]) / 6
  }
  place(x: number, z: number, yaw: number) { this.p.set(x, 0, z); this.yaw = wrap(yaw); this.seen.x = 1e9; this.rise = this.p.y = this.settle(); this.v = this.vy = 0 }
  private tilt(x: number, z: number) { const h = this.t.height, e = 1.15; return Math.hypot(h(x + e, z) - h(x - e, z), h(x, z + e) - h(x, z - e)) / (2 * e) }
  private wet(x: number, z: number, yaw: number) { const s = Math.sin(yaw) * 1.3, c = Math.cos(yaw) * 1.3; return Math.max(this.t.depth(x - s, z - c), this.t.depth(x + s, z + c)) }

  step(dt: number, w: Wheel): Event {
    let out: Event = ''
    for (let left = dt; left > 1e-6;) {
      const t = Math.min(left, 1 / 60); left -= t; const p = this.p, x0 = p.x, z0 = p.z, yaw0 = this.yaw; this.look()
      this.steer += (clamp(w.turn, -1, 1) - this.steer) * (1 - Math.exp(-t * 7)); const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw)
      if (!this.air) {
        const gas = w.brake ? 0 : clamp(w.gas, -1, 1); let want = gas * (gas < 0 ? Math.min(TOP.back, w.top) : w.top)
        // Cerca del límite solo se admite volver
        const r = Math.hypot(p.x, p.z), away = (fx * p.x + fz * p.z) / (r || 1), room = Math.sqrt(2 * this.pull * Math.max(0, this.t.radius - r)) * .85; if (want * away > room) { want = room / away; if (this.t.radius - r < 6) out = 'borde' }
        const slows = Math.abs(want) < Math.abs(this.v) || want * this.v < 0, a = this.pull * (slows ? w.brake || want * this.v < 0 || out === 'borde' ? 2 : gas ? 1.2 : .7 : 1) * t
        this.v += clamp(want - this.v, -a, a); if (gas) this.v -= this.g * Math.sin(Math.atan(this.fore)) * .25 * t
        const q = Math.abs(this.v), pivot = gas === 0 ? clamp(1 - q / 1.2, 0, 1) : 0; this.spin += (pivot * this.steer - this.spin) * (1 - Math.exp(-t * 8))
        this.rate = -this.steer * (pivot * .8 + Math.sign(this.v) * Math.min(q / 3.2, 1.25, this.grip / Math.max(q, .1)))
      }
      this.yaw = wrap(this.yaw + this.rate * t); p.x += fx * this.v * t; p.z += fz * this.v * t
      // Rocas, troncos y objetos
      for (const o of this.hard) for (const k of [HALF, -HALF]) {
        const cx = p.x - Math.sin(this.yaw) * k, cz = p.z - Math.cos(this.yaw) * k, dx = cx - o.x, dz = cz - o.z, m = o.r + WIDE, d = Math.hypot(dx, dz); if (d >= m || d < 1e-4) continue
        const nx = dx / d, nz = dz / d, on = -(fx * nx + fz * nz) * Math.sign(this.v), k2 = m - d; p.x += nx * k2; p.z += nz * k2; this.yaw = wrap(this.yaw + (nz * fx - nx * fz) * -k2 * .5 * Math.sign(k))
        if (on > 0) { const f = Math.abs(this.v) * on; if (f > 1) { this.hit = f; out = 'choque' } this.v *= 1 - on * on }
      }
      // Los sensores lo detienen ante un líquido profundo o una pendiente fuerte
      if (!this.air && (p.x !== x0 || p.z !== z0 || this.yaw !== yaw0)) {
        const wet = this.wet(p.x, p.z, this.yaw), s = this.tilt(p.x, p.z), e: Event = wet > FORD && wet > this.wet(x0, z0, yaw0) ? 'agua' : s > Math.tan(STEEP) && s > this.tilt(x0, z0) ? 'pendiente' : ''
        if (e) { p.x = x0; p.z = z0; this.yaw = yaw0; if (Math.abs(this.v) > .3) out = e; this.v = 0 }
      }
      const moved = Math.hypot(p.x - x0, p.z - z0); this.log.distance += moved; if (moved > 1e-5) this.log.time += t; this.log.top = Math.max(this.log.top, Math.abs(this.v))
      // Vertical: sigue el suelo hasta que una cresta lo lanza; la suspensión absorbe los saltos pequeños
      const h = this.settle(), up = (h - this.rise) / t, gap = p.y - h; this.rise = h
      this.vy -= (this.g + (gap < .10 ? this.g * 1.5 + 3 : 0)) * t; p.y += this.vy * t
      if (p.y <= h) { const f = clamp(up, -8, 8) - this.vy; if (this.air) { this.log.jump = Math.max(this.log.jump, this.flown); if (this.flown > 1) { this.hit = f; out = 'toca' } } this.air = false; this.flown = 0; p.y = h; this.vy += (clamp(up, -8, 8) - this.vy) * (1 - Math.exp(-t * 14)) }
      else if (p.y - h > .10) { this.air = true; this.flown += moved }
    }
    return out
  }
  get live() { return this.air ? `En el aire · ${n0(Math.abs(this.v) * 3.6)} km/h` : `${n0(Math.abs(this.v) * 3.6)} km/h · ${n0(this.log.distance)} m recorridos · pendiente ${n0(this.slope * 57.3)}°` }
  get report() {
    const l = this.log; if (l.distance < 5) return ''
    return `Recorriste ${n0(l.distance)} m en ${span(l.time)}${l.jump > 2 ? `, con un salto de ${n1(l.jump)} m` : ''}. El Perseverance real, a su velocidad máxima de ${REAL} m por hora, tardaría ${span(l.distance / REAL * 3600)}.`
  }
}

type Part = { p: string; n: string; t: string; i: string }
interface Model { scale: number; hubs: number[][]; body: Part; wheel: Part }
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer
let model: Promise<[Model, Texture]> | null = null
/** El modelo se descarga una vez y sirve para todos los lugares. */
const fetchModel = (mobile: boolean) => model ??= Promise.all([fetch(BASE + 'rover.json').then(r => { if (!r.ok) throw new Error('rover.json: ' + r.status); return r.json() as Promise<Model> }), new TextureLoader().loadAsync(BASE + 'rover.webp')]).then(([d, i]): [Model, Texture] => {
  let t: Texture = i
  if (mobile) { const c = document.createElement('canvas'); c.width = c.height = 1024; c.getContext('2d')!.drawImage(t.image as CanvasImageSource, 0, 0, 1024, 1024); t = new CanvasTexture(c) }
  t.flipY = false; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return [d, t]
}).catch(e => { model = null; throw e })

/** Rover Perseverance, a partir del modelo de la NASA. */
export class Rover {
  root = new Group(); drive: Drive; driving = false; mast = false; blocks: Rock[] = [{ x: 0, z: 0, r: WIDE }, { x: 0, z: 0, r: WIDE }]
  private body = new Group(); private hull!: Mesh; private wheels: { g: Group; m: Mesh; y: number; a: number }[] = []; private tilt = new Quaternion(); private sag = 0; private dip = 0; private lean = 0; private last = 0; private tex: Texture | null = null
  constructor(t: Track) { this.drive = new Drive(t); this.root.add(this.body) }
  async load(u: Record<string, IUniform>, air: boolean, mobile: boolean) {
    const [d, tex] = await fetchModel(mobile); this.tex = tex
    const geo = (q: Part) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(new Int16Array(bytes(q.p)), v => v * d.scale), 3)); g.setAttribute('normal', new BufferAttribute(new Int8Array(bytes(q.n)), 3, true)); g.setAttribute('uv', new BufferAttribute(new Uint16Array(bytes(q.t)), 2, true)); g.setIndex(new BufferAttribute(new Uint16Array(bytes(q.i)), 1)); return g }
    const m = material(u, air, { map: tex, side: DoubleSide, shininess: 34, specular: 0x262626 }), key = m.customProgramCacheKey(); m.customProgramCacheKey = () => key + 'mapa'
    this.hull = new Mesh(geo(d.body), m); this.hull.castShadow = this.hull.receiveShadow = true; this.body.add(this.hull); const w = geo(d.wheel)
    d.hubs.forEach((h, i) => { const g = new Group(), e = new Mesh(w, m); g.position.fromArray(h); e.castShadow = e.receiveShadow = true; e.rotation.order = 'YXZ'; if (i % 2) e.rotation.y = Math.PI; g.add(e); this.body.add(g); this.wheels.push({ g, m: e, y: 0, a: 0 }) })
    this.body.traverse(o => { o.frustumCulled = false })
  }
  put(x: number, z: number, yaw: number) { this.drive.place(x, z, yaw); this.pose(1, 0) }
  /** Punto del rover (izquierda, arriba, adelante) en el marco del lugar. */
  point(x: number, y: number, z: number, out: Vector3) { return out.set(x, y, z).applyQuaternion(this.body.quaternion).add(this.root.position) }
  hit(eye: Vector3, dir: Vector3) { const d = tv.copy(this.drive.p).sub(eye); d.y += .9; const l = d.length(); return l < 60 && d.angleTo(dir) < Math.max(.03, 1.3 / l) }
  update(dt: number, w: Wheel): Event {
    const d = this.drive; if (!this.driving && d.still && Math.abs(this.sag) + Math.abs(this.dip) < .002) return ''
    const e = d.step(Math.min(dt, .25), w); if (e === 'toca') this.dip -= Math.min(1.6, d.hit * .45); this.pose(1 - Math.exp(-dt * 13), Math.min(dt, .25)); return e
  }
  private pose(k: number, dt: number) {
    const d = this.drive, a = d.yaw + Math.PI, up = tv.set(-(d.fore * Math.sin(a) + d.side * Math.cos(a)), 1, -(d.fore * Math.cos(a) - d.side * Math.sin(a))).normalize()
    this.tilt.slerp(tq.setFromUnitVectors(Y, up), d.air ? k * .12 : k); this.body.quaternion.copy(this.tilt).multiply(tq.setFromAxisAngle(Y, a)); this.root.position.copy(d.p)
    // Amortiguación: el casco se hunde al caer y cabecea al acelerar
    for (let left = dt; left > 1e-6; left -= .01) { const t = Math.min(left, .01); this.dip += (-120 * this.sag - 13 * this.dip) * t; this.sag = clamp(this.sag + this.dip * t, -.14, .08) }
    const acc = dt ? clamp((d.v - this.last) / dt, -6, 6) : 0; this.last = d.v; this.lean += (acc * -.006 - this.lean) * k * .5; this.hull.position.y = this.sag; this.hull.rotation.x = this.lean
    const turn = d.steer * .5 / (1 + Math.abs(d.v) * .12), toe = Math.abs(d.spin) * .8
    this.wheels.forEach((w, i) => {
      const [x, z] = HUBS[i], off = d.air ? -.10 : clamp(d.ground[i] - (d.p.y + d.fore * z + d.side * x), -.12, .14); w.y += (off - w.y) * Math.min(1, k * 1.6); w.g.position.y = R + w.y
      const end = Math.sign(z > .5 ? 1 : z < -.5 ? -1 : 0), want = end * (-turn * (1 - Math.min(1, toe * 1.2)) - Math.sign(x) * toe); w.g.rotation.y += (want - w.g.rotation.y) * k
      w.a = (w.a + (d.v - d.rate * x * 1.3) * dt / R) % (2 * Math.PI); w.m.rotation.x = i % 2 ? -w.a : w.a
    })
    for (const [i, s] of [HALF, -HALF].entries()) { this.blocks[i].x = this.driving ? 1e6 : d.p.x - Math.sin(d.yaw) * s; this.blocks[i].z = this.driving ? 1e6 : d.p.z - Math.cos(d.yaw) * s }
  }
  /** Al dejar de conducir vuelve a ser un obstáculo para quien camina. */
  refresh() { this.pose(0, 0) }
  dispose() { this.tex?.dispose() }
}
const Y = new Vector3(0, 1, 0), tv = new Vector3(), tq = new Quaternion()
