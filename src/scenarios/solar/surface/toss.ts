import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, Line, LineBasicMaterial, Mesh, PlaneGeometry, Points, PointsMaterial, Quaternion, RingGeometry, MeshBasicMaterial, ShaderMaterial, Vector2, Vector3, type IUniform, type Object3D, type PerspectiveCamera } from 'three'
import type { Sound } from './sound'
import { material } from './props'
import { SKY_GLSL } from './skylight'
import type { Site } from './sites'
import { rock, type Pebble } from './terrain'

/** Densidad del aire junto al suelo, kg/m³, y velocidad del sonido, m/s. Los lugares que no figuran no tienen aire apreciable. */
export const AIR: Record<string, [number, number]> = { venus: [65, 410], earth: [.93, 340], baker: [1.22, 340], mars: [.017, 240], jezero: [.017, 240], titan: [5.4, 195] }
const ICE = new Set(['titan', 'enceladus', 'pluto'])
export const STONE_R = .055, HAND = 1.6                                          // radio de la piedra y altura desde la que caen el martillo y la pluma, m
/** Coeficiente de roce por unidad de masa (1/m): la fuerza es k·v². */
export const stoneDrag = (rho: number, ice = false) => .5 * rho * .5 * .75 / (STONE_R * (ice ? 920 : 2700))
/** Martillo de 1,32 kg, como el del Apolo 15. La pluma alcanza en el aire de la Tierra 1,2 m/s como máximo (valor estimado; la masa que se publicó para la del Apolo 15 es dudosa). */
export const hammerDrag = (rho: number) => .5 * rho * 1.1 * .008 / 1.32, featherDrag = (rho: number) => rho * 9.81 / (1.22 * 1.2 ** 2)

/** Avanza un paso de vuelo. El roce se integra de forma implícita: sigue estable en el aire denso de Venus. */
export function step(p: Vector3, v: Vector3, g: number, k: number, dt: number) {
  const f = 1 / (1 + k * v.length() * dt), y0 = v.y; v.multiplyScalar(f); v.y -= g * dt * f
  p.x += v.x * dt; p.z += v.z * dt; p.y += (y0 + v.y) / 2 * dt
}
/** Alcance (m) y duración (s) de un lanzamiento sobre terreno plano desde la altura `h`. */
export function flat(v: Vector3, h: number, g: number, k: number) {
  const p = new Vector3(0, h, 0), w = v.clone(), dt = Math.max(1e-3, (Math.max(0, v.y) / g + Math.sqrt(2 * (h + Math.max(0, v.y) ** 2 / (2 * g)) / g)) / 1500); let t = 0
  while (p.y > 0 && t < 4000) { step(p, w, g, k, dt); t += dt }
  return { d: Math.hypot(p.x, p.z), t }
}
export const meters = (d: number) => d >= 999.5 ? `${(d / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km` : `${d.toLocaleString('es-CL', { maximumFractionDigits: d < 100 ? 1 : 0, minimumFractionDigits: d < 100 ? 1 : 0 })} m`
export const seconds = (t: number) => t >= 60 ? `${Math.floor(Math.round(t) / 60)} min ${Math.round(t) % 60} s` : `${t.toLocaleString('es-CL', { maximumFractionDigits: t < 10 ? 2 : 0, minimumFractionDigits: t < 10 ? 2 : 0 })} s`

const whole = (t: number) => t >= 60 ? seconds(t) : `${Math.max(1, Math.round(t))} s`

export interface Host {
  site: Site; g: number; eye: Vector3; root: Group; u: Record<string, IUniform>; blocks: { x: number; z: number; r: number }[]; pebbles: Pebble[]
  height(x: number, z: number): number; depth(x: number, z: number): number
  /** Muro que toca una esfera: normal horizontal y cuánto se hunde en él. */
  wall?(x: number, y: number, z: number, r: number): [number, number, number] | null
}
interface Stone { mesh: Mesh; p: Vector3; v: Vector3; spin: Vector3; state: 'libre' | 'vuelo' | 'quieta'; hit: boolean; t: number; from: Vector3; v0: Vector3; eta: number }
interface Drop { o: Object3D; p: Vector3; v: Vector3; k: number; t: number; done: number; feather: boolean; ph: number }
const FAR = 3, N = 900, TR = 160

/** Objetos que se toman, se sueltan y se lanzan. Todo se calcula en el marco del lugar (m). */
export class Toss {
  held: Stone | null = null; hand = -1; power = 0
  /** Texto vivo mientras algo vuela y último resultado. */
  live = ''; msg = ''
  onMessage: (t: string) => void = () => {}; onState: () => void = () => {}
  private rho: number; private c: number; private k: number; private ice: boolean
  private stones: Stone[] = []; private last: Stone | null = null; private charging = false; private view = new Quaternion(); private cam: PerspectiveCamera | null = null
  private drag: { n: Vector2; list: { x: number; y: number; t: number }[] } | null = null; private track: { p: Vector3; t: number }[] = []; private back = 0
  private pts: Points; private pp = new Float32Array(N * 3); private pc = new Float32Array(N * 4); private ps = new Float32Array(N * 2); private pv: { v: Vector3; life: number; ttl: number; a: number; k: number; r: number }[] = []; private pi = 0; private busy = 0
  private line: Line; private dots: Points; private trail = new Float32Array(TR * 3); private tn = 0; private tnext = 0; private tstep = .05; private tfade = 0
  private ring: Mesh; private ringT = 9; private drops: Drop[] = []; private kit: Group[] = []; private wait = 0; private H = { value: 900 }

  constructor(private h: Host, private sound: Sound) {
    const id = h.site.id!, a = AIR[id]; this.rho = a?.[0] ?? 0; this.c = a?.[1] ?? 0; this.ice = ICE.has(id); this.k = stoneDrag(this.rho, this.ice)
    const col = h.site.ground!.rocks.color, geo = [rock(1, 2, h.site.ground!.rocks.round), rock(2, 2, h.site.ground!.rocks.round)], mat = material(h.u, !!h.site.air, { color: new Color().setRGB(col[0], col[1], col[2]), shininess: 6, specular: 0x0c0c0c })
    for (let i = 0; i < 8; i++) { const mesh = new Mesh(geo[i % 2], mat); mesh.scale.set(STONE_R * 2.1, STONE_R * 1.8, STONE_R * 2.3); mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; mesh.frustumCulled = false; h.root.add(mesh); this.stones.push({ mesh, p: new Vector3(), v: new Vector3(), spin: new Vector3(), state: 'libre', hit: false, t: 0, from: new Vector3(), v0: new Vector3(), eta: 0 }) }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(this.pp, 3)); g.setAttribute('aC', new BufferAttribute(this.pc, 4)); g.setAttribute('aS', new BufferAttribute(this.ps, 2))
    for (let i = 0; i < N; i++) this.pv.push({ v: new Vector3(), life: 0, ttl: 1, a: 0, k: 0, r: 0 })
    this.pts = new Points(g, new ShaderMaterial({ uniforms: Object.assign({ uH: this.H }, h.u), transparent: true, depthWrite: false,
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec4 aC; attribute vec2 aS; varying vec4 vC; varying float vA; uniform float uH;\nvoid main(){ vC = aC; vA = aS.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); gl_PointSize = aS.y > 0. ? clamp(aS.x*projectionMatrix[1][1]*uH*.5/gl_Position.w, 1.5, 160.) : 0.;\n#include <logdepthbuf_vertex>\n#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\n vFragDepth = max(1.02, vFragDepth - 2.5*aS.x);\n#endif\n}',
      fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${SKY_GLSL}\nvarying vec4 vC; varying float vA; uniform vec3 uSunC, uAmbC;\nvoid main(){\n#include <logdepthbuf_fragment>\n vec2 q = gl_PointCoord*2.-1.; float r = dot(q, q); if (r > 1. || vA <= 0.) discard; vec3 c = vC.rgb*mix((uSunC*max(uSunL.y+.12, 0.)+uAmbC)*.3183, vec3(1.), vC.a); gl_FragColor = vec4(tone(c), vA*(1.-r)*(1.-r*.4)); }` })); this.pts.frustumCulled = false; this.pts.renderOrder = 10; this.pts.visible = false
    const tg = new BufferGeometry(); tg.setAttribute('position', new BufferAttribute(this.trail, 3)); this.line = new Line(tg, new LineBasicMaterial({ color: 0xffb39e, transparent: true, depthWrite: false })); this.dots = new Points(tg, new PointsMaterial({ color: 0xffd9cc, size: 3.4, sizeAttenuation: false, transparent: true, depthWrite: false }))
    for (const o of [this.line, this.dots]) { o.frustumCulled = false; o.renderOrder = 11; o.visible = false }
    this.ring = new Mesh(new RingGeometry(.86, 1, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: h.site.water?.kind === 'metano' ? 0xc79a5a : 0xffffff, transparent: true, depthWrite: false, side: DoubleSide })); this.ring.renderOrder = 8; this.ring.visible = false
    h.root.add(this.pts, this.line, this.dots, this.ring)
    this.kit = [hammer(h.u, !!h.site.air), feather(h.u, !!h.site.air)]; this.kit.forEach(o => { o.visible = false; h.root.add(o) })
  }

  // --- tomar -----------------------------------------------------------------------
  /** Piedra bajo el puntero: índice entre las del terreno o una lanzada antes. */
  private find(dir: Vector3, reach = 7) {
    let best: { peb?: Pebble; st?: Stone } | null = null, s = Infinity; const e = this.h.eye, d = new Vector3()
    const test = (x: number, y: number, z: number, r: number, o: { peb?: Pebble; st?: Stone }) => { d.set(x - e.x, y - e.y, z - e.z); const l = d.length(); if (l > reach) return; const a = d.angleTo(dir) - r / l; if (a < .035 && a + l * .004 < s) { s = a + l * .004; best = o } }
    for (const q of this.h.pebbles) if (!q.gone) test(q.x, q.y, q.z, q.s * .5, { peb: q })
    for (const q of this.stones) if (q.state === 'quieta') test(q.p.x, q.p.y, q.p.z, STONE_R, { st: q })
    return best as { peb?: Pebble; st?: Stone } | null
  }
  over(dir: Vector3) { return !this.held && !!this.find(dir) }
  tap(dir: Vector3) { if (this.held) return false; const f = this.find(dir); if (!f) return false; if (f.peb) f.peb.take(); this.take(-1, f.st); return true }
  /** Toma la piedra suelta más cercana o, si no hay, una del suelo. */
  take(hand = -1, st?: Stone) {
    if (this.held) return
    if (!st) { const e = this.h.eye; let b: Pebble | null = null, d = 3.2; for (const q of this.h.pebbles) if (!q.gone) { const l = Math.hypot(q.x - e.x, q.z - e.z); if (l < d) { d = l; b = q } } b?.take() }
    const s = st ?? this.stones.find(x => x.state === 'libre') ?? [...this.stones].filter(x => x.state === 'quieta').sort((a, b) => b.p.distanceTo(this.h.eye) - a.p.distanceTo(this.h.eye))[0] ?? this.stones.find(x => x !== this.last)!
    this.held = s; this.hand = hand; s.state = 'libre'; s.mesh.visible = true; s.v.set(0, 0, 0); this.track = []; this.back = 1; this.power = 0; this.charging = false; s.p.copy(this.h.eye).add(new Vector3(0, -1.3, 0)); this.onState()
  }
  /** Al dejar el suelo se suelta lo que haya en la mano. */
  release() { if (this.held) { this.held.mesh.visible = false; this.held = null; this.hand = -1; this.drag = null; this.charging = false; this.live = ''; this.onState() } }

  // --- lanzar ----------------------------------------------------------------------
  private rest() { return new Vector2(0, this.cam!.aspect < 1 ? -.12 : -.42) }
  private ray(n: Vector2) { return new Vector3(n.x, n.y, .5).applyMatrix4(this.cam!.projectionMatrixInverse).normalize() }          // en ejes de la cámara
  grab(n: Vector2, ms: number) { if (!this.held || this.hand >= 0 || !this.cam) return false; const r = this.rest(), H = innerHeight / 2; if (Math.hypot((n.x - r.x) * innerWidth / 2, (n.y - r.y) * H) > Math.max(70, H * .2)) return false; this.drag = { n: n.clone(), list: [{ x: n.x, y: n.y, t: ms }] }; return true }
  move(n: Vector2, ms: number) { const d = this.drag; if (!d) return; d.n.copy(n); d.list.push({ x: n.x, y: n.y, t: ms }); if (d.list.length > 24) d.list.shift() }
  drop(ok: boolean) {
    const d = this.drag; this.drag = null; if (!d || !ok || !this.held) return
    const now = d.list[d.list.length - 1].t, l = d.list.filter(q => now - q.t < 150), a = l[0], b = l[l.length - 1]; this.back = 1; if (!a || b.t - a.t < 8) return this.onMessage('Desliza la piedra hacia arriba y suéltala para lanzarla.')
    const s = (b.t - a.t) / 1000, sy = (b.y - a.y) / 2 / s, sx = (b.x - a.x) / 2 / s * this.cam!.aspect, m = Math.hypot(sx, sy); if (sy < .3) return this.onMessage('Desliza la piedra hacia arriba y suéltala para lanzarla.')
    this.launch(Math.min(18, Math.max(4, 3 + 6 * m)), Math.max(-.7, Math.min(.7, Math.atan2(-sx, sy) * .6)))
  }
  /** Botón o tecla sostenidos: la fuerza crece durante 1,2 s. */
  charge(on: boolean) { if (on) { if (this.held && this.hand < 0) { this.charging = true; this.power = 0 } } else if (this.charging) { this.charging = false; this.launch(4 + 14 * this.power, 0); this.power = 0 } }
  /** Lanza hacia donde se mira, algo por encima de la vista. */
  launch(speed: number, turn: number) {
    const f = new Vector3(0, 0, -1).applyQuaternion(this.view), yaw = Math.atan2(-f.x, -f.z) + turn, el = Math.min(1.35, Math.max(-1, Math.asin(Math.max(-1, Math.min(1, f.y))) * .85 + .56))
    this.send(new Vector3(-Math.sin(yaw) * Math.cos(el), Math.sin(el), -Math.cos(yaw) * Math.cos(el)).multiplyScalar(speed))
  }
  /** Mano de realidad virtual: la piedra sale con la velocidad real del brazo. */
  letGo(hand: number) {
    if (!this.held || this.hand !== hand) return
    const now = performance.now() / 1000, l = this.track.filter((q, i, a) => now - q.t < .12 || i > a.length - 4), a = l[0], b = l[l.length - 1]; this.send(a && b && b.t > a.t ? b.p.clone().sub(a.p).divideScalar(b.t - a.t).clampLength(0, 25) : new Vector3())
  }
  private send(v: Vector3) {
    const s = this.held!; this.held = null; this.hand = -1; this.drag = null; s.state = 'vuelo'; s.hit = false; s.t = 0; s.v.copy(v); s.v0.copy(v); s.spin.set(Math.random() * 8 - 4, Math.random() * 6 - 3, Math.random() * 8 - 4); this.last = s
    const e = this.h.eye; if (this.h.height(s.p.x, s.p.z) + STONE_R > s.p.y) s.p.set(e.x, e.y - .2, e.z)
    s.from.copy(s.p); const f = flat(v, Math.max(.2, s.p.y - this.h.height(s.p.x, s.p.z)), this.h.g, this.k); s.eta = f.t > 4 ? this.predict(s, f.t) : 0
    this.tn = 0; this.tnext = 0; this.tstep = Math.max(.04, f.t / 90); this.tfade = 0; this.msg = ''; if (v.length() > 6) this.sound.whoosh(this.rho, v.length()); this.onState()
  }
  private predict(s: Stone, guess: number) { const p = s.p.clone(), v = s.v.clone(), dt = guess / 700; let t = 0; while (t < guess * 6 && p.y > this.floor(p.x, p.z)) { step(p, v, this.h.g, this.k, dt); t += dt } return t }
  /** Nivel que detiene un objeto: el suelo o la superficie del líquido. */
  private floor(x: number, z: number) { const y = this.h.height(x, z), d = this.h.site.water ? this.h.depth(x, z) : -9; return d > .04 ? y + d : y }

  // --- martillo y pluma -----------------------------------------------------------------
  get ready() { return this.wait > 0 }
  get dropping() { return this.wait > 0 || this.drops.some(d => !d.done) }
  experiment() {
    if (this.dropping) return
    const f = new Vector3(0, 0, -1).applyQuaternion(this.view), e = this.h.eye; let yaw = Math.atan2(-f.x, -f.z); const tall = this.cam!.aspect < 1, W = tall ? .2 : .28; if (tall) yaw += .1          // en vertical, los botones ocupan la derecha
    // Busca al frente un punto seco y sin rocas
    const free = (a: number) => [-W, W].every(s => { const x = e.x - Math.sin(a) * FAR + Math.cos(a) * s, z = e.z - Math.cos(a) * FAR - Math.sin(a) * s; return (!this.h.site.water || this.h.depth(x, z) < 0) && this.h.blocks.every(b => Math.hypot(b.x - x, b.z - z) > b.r + .15) })
    for (const d of [0, .25, -.25, .5, -.5, .8, -.8, 1.4, -1.4, 2.2, -2.2, 3.1]) if (free(yaw + d)) { yaw += d; break }
    this.drops = this.kit.map((o, i) => { const s = i ? W : -W, x = e.x - Math.sin(yaw) * FAR + Math.cos(yaw) * s, z = e.z - Math.cos(yaw) * FAR - Math.sin(yaw) * s; o.visible = true; o.rotation.set(0, yaw, 0); if (i) o.children[0].rotation.set(.8, 0, 0); return { o, p: new Vector3(x, 0, z), v: new Vector3(), k: i ? featherDrag(this.rho) : hammerDrag(this.rho), t: 0, done: 0, feather: !!i, ph: 0 } })
    this.drops.forEach(d => { d.p.y = this.h.height(d.p.x, d.p.z) + HAND + .02; d.o.position.copy(d.p) }); this.wait = 1.3; this.msg = ''; this.live = 'Martillo y pluma: atención…'; this.onState()
  }
  private fall(dt: number) {
    if (!this.drops.length || this.drops.every(d => d.done)) return
    if (this.wait > 0) { if ((this.wait -= dt) > 0) return; this.live = '' }
    const h = this.h
    for (const d of this.drops) {
      if (d.done) continue
      for (let left = dt; left > 1e-9 && !d.done;) {
        const s = Math.min(left, 1 / 240); left -= s; d.t += s; step(d.p, d.v, h.g, d.k, s); const y = h.height(d.p.x, d.p.z) + .02
        if (d.p.y <= y) { d.p.y = y; d.done = d.t; if (!d.feather) { this.puff(d.p, Math.abs(d.v.y), 26); this.sound.impact(this.rho, this.c, this.dist(d.p), this.pan(d.p), 1.1, false) } }
      }
      // En el aire la pluma se mece mientras baja; en el vacío cae recta
      const sway = d.feather && this.rho > .5 ? Math.min(1, d.t * 2) : 0; d.ph += dt * (2.2 + Math.abs(d.v.y)); d.o.position.set(d.p.x + Math.sin(d.ph) * .10 * sway, d.p.y, d.p.z + Math.cos(d.ph * .7) * .05 * sway); d.o.children[0].rotation.z = Math.cos(d.ph) * .5 * sway * (d.done ? 0 : 1); if (d.feather) d.o.children[0].rotation.x = d.done ? .3 : .8
    }
    if (this.drops.every(d => d.done)) {
      const [m, p] = this.drops.map(d => d.done), eq = p - m < .012
      this.say(eq ? `Cayeron a la vez, en ${seconds(m)}. Sin aire que frene la pluma, todo cae igual, como mostró el Apolo 15.` : p / m < 1.25 ? `Martillo: ${seconds(m)}. Pluma: ${seconds(p)}. Casi iguales: el aire es tan tenue que apenas frena la pluma.` : `Martillo: ${seconds(m)}. Pluma: ${seconds(p)}. El aire frena la pluma${h.site.body === 'earth' ? '. Repite el experimento en la Luna' : ''}.`)
    }
  }

  // --- simulación ----------------------------------------------------------------------
  private dist(p: Vector3) { return p.distanceTo(this.h.eye) }
  private pan(p: Vector3) { const f = new Vector3(1, 0, 0).applyQuaternion(this.view), d = p.clone().sub(this.h.eye); return d.lengthSq() < .01 ? 0 : d.normalize().dot(f) * .75 }
  private say(t: string) { this.msg = t; this.live = ''; this.onMessage(t); this.onState() }
  /** `view`: cámara → lugar. `hands`: posición de cada mano en el marco del lugar, solo con visor. */
  update(dt: number, view: Quaternion, cam: PerspectiveCamera, hands: (Vector3 | null)[], H: number) {
    this.view.copy(view); this.cam = cam; this.H.value = H; const real = Math.min(dt, .3), h = this.h, s = this.held
    if (this.charging) this.power = Math.min(1, this.power + dt / 1.2)
    if (s) {
      if (this.hand >= 0) { const p = hands[this.hand]; if (p) { s.p.copy(p); this.track.push({ p: p.clone(), t: performance.now() / 1000 }); if (this.track.length > 40) this.track.shift() } }
      else {
        this.back *= Math.exp(-dt * 9); const n = this.drag?.n ?? this.rest(), r = this.ray(n), l = .8 / -r.z, to = r.multiplyScalar(l); to.z += this.power * .16; to.y += this.power * .04
        to.applyQuaternion(view).add(h.eye); if (this.drag) s.p.copy(to); else s.p.lerp(to, this.back > .02 ? 1 - Math.exp(-dt * 12) : 1)
      }
      s.mesh.position.copy(s.p); s.mesh.quaternion.copy(view)
    }
    for (const q of this.stones) if (q.state === 'vuelo') this.flyStone(q, real)
    this.fall(real); this.particles(real)
    if (this.ringT < 5) { this.ringT += dt; const w = h.site.water?.kind === 'metano' ? .32 : .75, k = this.ringT; this.ring.scale.setScalar(.1 + k * w); (this.ring.material as MeshBasicMaterial).opacity = Math.max(0, .5 * (1 - k / 3.2)); this.ring.visible = k < 3.2 }
    if (this.tn > 1) { if (!this.last || this.last.hit) this.tfade += dt; const o = Math.max(0, Math.min(1, 1.6 - this.tfade / 7)); (this.line.material as LineBasicMaterial).opacity = o * .55; (this.dots.material as PointsMaterial).opacity = o * .95; this.line.visible = this.dots.visible = o > 0 } else this.line.visible = this.dots.visible = false
  }
  private flyStone(q: Stone, dt: number) {
    const h = this.h, n = Math.max(1, Math.ceil(dt * 120)), ds = dt / n, calmV = Math.min(.3, Math.sqrt(2 * h.g * .03))
    for (let i = 0; i < n && q.state === 'vuelo'; i++) {
      const x = q.p.x, z = q.p.z; step(q.p, q.v, h.g, this.k, ds); q.t += ds
      if (q === this.last && !q.hit && q.t >= this.tnext && this.tn < TR) { q.p.toArray(this.trail, this.tn++ * 3); this.tnext += this.tstep }
      const y = this.floor(q.p.x, q.p.z), wet = !!h.site.water && h.depth(q.p.x, q.p.z) > .04
      if (wet && q.p.y <= y) { this.first(q); this.splash(new Vector3(q.p.x, y, q.p.z), q.v.length()); q.state = 'libre'; q.mesh.visible = false; break }
      // Rocas grandes y módulo lunar: rebote contra una esfera o un cilindro
      for (const b of h.blocks) { const dx = q.p.x - b.x, dz = q.p.z - b.z, r = b.r + STONE_R; if (dx * dx + dz * dz > r * r) continue; const yb = h.height(b.x, b.z), big = b.r > 1.2 && h.site.prop, dy = big ? 0 : q.p.y - yb; if (big ? q.p.y > yb + 3 : dx * dx + dy * dy + dz * dz > r * r) continue; const m = new Vector3(dx, dy, dz).normalize(), vn = q.v.dot(m); if (vn < 0) { q.v.addScaledVector(m, -1.35 * vn).multiplyScalar(.8); q.p.x = x; q.p.z = z; this.sound.impact(this.rho, this.c, this.dist(q.p), this.pan(q.p), Math.min(1, -vn / 9), false) } break }
      const w = h.wall?.(q.p.x, q.p.y, q.p.z, STONE_R); if (w) { const vn = q.v.x * w[0] + q.v.z * w[1]; q.p.x += w[0] * w[2]; q.p.z += w[1] * w[2]; if (vn < 0) { q.v.x -= 1.4 * vn * w[0]; q.v.z -= 1.4 * vn * w[1]; q.v.multiplyScalar(.8); this.sound.impact(this.rho, this.c, this.dist(q.p), this.pan(q.p), Math.min(1, -vn / 9), false) } }
      if (!wet && q.p.y <= y + STONE_R * .8) {
        const e = .12, m = new Vector3(h.height(q.p.x - e, q.p.z) - h.height(q.p.x + e, q.p.z), 2 * e, h.height(q.p.x, q.p.z - e) - h.height(q.p.x, q.p.z + e)).normalize(), vn = q.v.dot(m); q.p.y = y + STONE_R * .8
        if (vn < 0) {
          const sp = q.v.length(); if (!q.hit || -vn > .8) { this.puff(q.p, -vn, Math.min(46, 8 + sp * 2.4)); this.sound.impact(this.rho, this.c, this.dist(q.p), this.pan(q.p), Math.min(1, -vn / 9), this.ice) }
          this.first(q); q.v.addScaledVector(m, -vn).multiplyScalar(.62).addScaledVector(m, -vn * (this.ice ? .38 : .26)); q.spin.multiplyScalar(.6); if (q.v.length() < calmV || q.t > 900) { q.state = 'quieta'; q.v.set(0, 0, 0) }
        }
      }
    }
    q.mesh.position.copy(q.p); const w = q.spin.length(); if (w > .01) q.mesh.quaternion.premultiply(new Quaternion().setFromAxisAngle(q.spin.clone().divideScalar(w), w * dt))
    if (q === this.last && !q.hit) { const d = Math.hypot(q.p.x - q.from.x, q.p.z - q.from.z); this.live = q.eta && q.eta - q.t > .5 ? `En vuelo: ${meters(d)}. Caerá en ${whole(q.eta - q.t)}` : `En vuelo: ${meters(d)}` }
  }
  /** Primer contacto con el suelo: ahí se mide el lanzamiento. */
  private first(q: Stone) {
    if (q.hit) return; q.hit = true; if (q !== this.last) return
    if (this.tn < TR) q.p.toArray(this.trail, this.tn++ * 3)
    const d = Math.hypot(q.p.x - q.from.x, q.p.z - q.from.z), earth = this.h.site.body === 'earth', f = flat(q.v0, Math.max(.2, q.from.y - this.h.height(q.from.x, q.from.z)), earth ? 1.62 : 9.81, earth ? 0 : stoneDrag(1.22, this.ice))
    this.say(`Llegó a ${meters(d)} en ${seconds(q.t)}. ${earth ? 'En la Luna' : 'En la Tierra'}, con el mismo impulso, habría llegado a unos ${f.d >= 10 && f.d < 100 ? Math.round(f.d) + ' m' : meters(f.d)}.`)
  }

  // --- polvo y salpicaduras -----------------------------------------------------------------
  private emit(p: Vector3, v: Vector3, size: number, a: number, ttl: number, c: [number, number, number], glow: number, k: number) {
    const i = this.pi = (this.pi + 1) % N, q = this.pv[i]; p.toArray(this.pp, i * 3); this.pc.set([...c, glow], i * 4); this.ps[i * 2] = size; this.ps[i * 2 + 1] = a; q.v.copy(v); q.life = 0; q.ttl = ttl; q.a = a; q.k = k; q.r = size; this.busy = Math.max(this.busy, ttl)
  }
  private puff(p: Vector3, v: number, n: number) {
    if (v < .6) return; const c = this.h.site.ground!.rocks.color, s = Math.min(1, v / 10), air = this.rho > .3
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, o = .25 + Math.random() * .9, w = v * (.10 + .28 * Math.random()); this.emit(p, new Vector3(Math.cos(a) * w * o, w * (.5 + Math.random()), Math.sin(a) * w * o), (.025 + .07 * Math.random()) * (.6 + s) * (air ? 1.6 : 1), .30 + .3 * Math.random(), air ? .7 + Math.random() * 1.1 : Math.min(14, 2.4 * w / this.h.g + .4), [c[0] * 1.25, c[1] * 1.2, c[2] * 1.15], 0, air ? 2.2 : 0) }
  }
  /** Polvo que levanta el aire de los rotores. */
  wash(p: Vector3, k: number) {
    const c = this.h.site.ground!.rocks.color; for (let i = 0; i < 9; i++) { if (Math.random() > k) continue; const a = Math.random() * 6.283, r = .35 + Math.random() * .7, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, w = 1.6 + Math.random() * 2.2; this.emit(new Vector3(x, this.h.height(x, z) + .06, z), new Vector3(Math.cos(a) * w, .25 + Math.random() * .5, Math.sin(a) * w), .22 + .30 * Math.random(), .10 + .12 * Math.random(), 1.1 + Math.random() * 1.3, [c[0] * 3.2, c[1] * 3.3, c[2] * 3.4], 0, 1.3) }
  }
  /**
   * Polvo que lanzan las ruedas; (x, z) es la dirección de avance. Un grano que se suelta a un ángulo q del punto de apoyo lleva
   * una rapidez v(1 − cos q) hacia adelante y v·sen q hacia arriba. Sin aire sigue una parábola; con aire queda en una nube.
   */
  dust(p: Vector3, x: number, z: number, v: number) {
    const c = this.h.site.ground!.rocks.color, air = this.rho > 1e-3
    for (let i = 0; i < (air ? 1 : 3); i++) {
      const q = .15 + Math.random() * .75, k = v * (.25 + .3 * Math.random()), on = k * (1 - Math.cos(q)), up = k * Math.sin(q), side = (Math.random() - .5) * v * .12, a = Math.random() * .3, w = new Vector3(x * on + z * side, up, z * on - x * side), o = new Vector3(p.x - x * a, p.y, p.z - z * a)
      if (air) this.emit(o, w.multiplyScalar(.7), .30 + .5 * Math.random(), .16 + .16 * Math.random(), 1.4 + Math.random() * 1.6, [c[0] * 3.3, c[1] * 3.4, c[2] * 3.5], 0, 1.4)
      else this.emit(o, w, .04 + .10 * Math.random(), .35 + .35 * Math.random(), Math.min(7, 2 * up / this.h.g + .1), [c[0] * 2.1, c[1] * 2.1, c[2] * 2.1], 0, 0)
    }
  }
  private splash(p: Vector3, v: number) {
    const w = this.h.site.water!.kind, hot = w === 'lava', n = hot ? 44 : 70, k = Math.min(v, 14)
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, up = k * (.16 + .30 * Math.random()), o = up * (.12 + .45 * Math.random()); this.emit(p, new Vector3(Math.cos(a) * o, up, Math.sin(a) * o), hot ? .05 + .07 * Math.random() : .03 + .06 * Math.random(), hot ? .95 : .6, 2.6 * up / this.h.g + .3, hot ? [2.4, .55 + Math.random() * .5, .06] : w === 'metano' ? [.55, .40, .22] : [.95, .98, 1], hot ? 1 : 0, 0) }
    if (!hot) { this.ring.position.set(p.x, p.y + .03, p.z); this.ringT = 0 }
    if (hot) this.sound.impact(this.rho, this.c, this.dist(p), this.pan(p), .4, false); else this.sound.splash(this.c, this.dist(p), this.pan(p), Math.min(1, v / 11), w === 'metano')
  }
  private particles(dt: number) {
    if (this.busy <= 0) { this.pts.visible = false; return } this.busy -= dt; this.pts.visible = true; const d = this.pts.geometry.attributes
    for (let i = 0; i < N; i++) {
      const q = this.pv[i]; if (q.a <= 0) continue; q.life += dt; const f = 1 / (1 + q.k * dt); q.v.multiplyScalar(f); q.v.y -= this.h.g * (q.k ? .06 : 1) * dt; this.pp[i * 3] += q.v.x * dt; this.pp[i * 3 + 1] += q.v.y * dt; this.pp[i * 3 + 2] += q.v.z * dt
      const l = q.life / q.ttl; if (l >= 1) { q.a = 0; this.ps[i * 2 + 1] = 0; continue } this.ps[i * 2 + 1] = q.a * (1 - l * l); this.ps[i * 2] = q.r * (q.k ? 1 + 2.6 * l : 1)
    }
    d.position.needsUpdate = d.aC.needsUpdate = d.aS.needsUpdate = true
  }
  /** Los puntos de la trayectoria se envían a la tarjeta gráfica solo cuando cambian. */
  flush() { const g = this.line.geometry; if (g.drawRange.count !== this.tn) { g.setDrawRange(0, this.tn); g.attributes.position.needsUpdate = true } }
}

function hammer(u: Record<string, IUniform>, air: boolean) {
  const o = new Group(), t = new Group(), steel = material(u, air, { color: 0x9a9da2, shininess: 60, specular: 0x777777 }), grip = material(u, air, { color: 0xb9b3a6, shininess: 14, specular: 0x222222 })
  const a = new Mesh(new CylinderGeometry(.012, .015, .30, 12).rotateZ(Math.PI / 2), grip), b = new Mesh(new BoxGeometry(.034, .125, .034), steel), c = new Mesh(new CylinderGeometry(.021, .021, .03, 14), steel); b.position.x = -.155; c.position.set(-.155, .07, 0)
  t.add(a, b, c); t.traverse(m => { m.castShadow = true }); o.add(t); return o
}
function feather(u: Record<string, IUniform>, air: boolean) {
  const o = new Group(), t = new Group(), g = new PlaneGeometry(.26, .06, 26, 4).rotateX(-Math.PI / 2), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / .13, w = Math.sqrt(Math.max(0, 1 - Math.max(-1, x * .98) ** 2)) * (x < -.55 ? Math.max(.08, 1 + (x + .55) * 2.4) : 1) * (1 + .06 * Math.sin(x * 37)); p.setZ(i, p.getZ(i) * w); p.setY(i, .022 * (1 - x * x) - Math.abs(p.getZ(i)) * .25) }
  g.computeVertexNormals(); const m = new Mesh(g, material(u, air, { color: 0xd9cfbf, side: DoubleSide, shininess: 8, specular: 0x111111 })), q = new Mesh(new CylinderGeometry(.0012, .0026, .30, 6).rotateZ(Math.PI / 2), material(u, air, { color: 0xefe6d4 })); q.position.set(-.02, .016, 0)
  t.add(m, q); t.traverse(m => { m.castShadow = true }); o.add(t); return o
}
