import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3, type IUniform, type MeshPhongMaterial, type Texture } from 'three'
import { material } from './props'
import { SKY_GLSL } from './skylight'
import { BASE } from './terrain'

/** Límites del vuelo. Altura y rapidez: máximos que alcanzó el Ingenuity. La inclinación limita la aceleración; el ascenso y el descenso son estimados. */
export const LIMIT = { height: 24, speed: 10, tilt: 20 * Math.PI / 180, up: 3, down: 2, radius: 700, sight: 150 }
/** Paso de un aspa (dos por rotor) a 2.537 vueltas por minuto, Hz. */
export const HUM = 2537 / 60 * 2
/** Marcas del Ingenuity: vuelo 25 (m), vuelo 12 (s) y vuelo 1 (m y s). */
const RECORD = { distance: 709, time: 169.5, first: [3, 39] }
const n1 = (x: number) => x.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), n0 = (x: number) => Math.round(x).toLocaleString('es-CL')
const clock = (t: number) => t < 60 ? `${Math.round(t)} s` : `${Math.floor(Math.round(t) / 60)} min ${Math.round(t) % 60} s`

export interface Ground { height(x: number, z: number): number; g: number }
export interface Stick { x: number; z: number; lift: number }
/** Mecánica del vuelo, sin dibujo: se puede probar por separado. */
export class Flight {
  p = new Vector3(); v = new Vector3(); a = new Vector3(); rotor = 0; up = false
  log = { time: 0, distance: 0, top: 0, speed: 0 }; private home = new Vector3()
  /** Último aterrizaje: rapidez vertical al tocar el suelo, m/s. */
  touch = 0
  constructor(private ground: Ground) {}
  get height() { return Math.max(0, this.p.y - this.ground.height(this.p.x, this.p.z)) }
  get away() { return Math.hypot(this.p.x - this.home.x, this.p.z - this.home.z) }
  /** `s`: intención en el marco del lugar, de −1 a 1. Devuelve «toca» al posarse y «borde» al llegar al límite. */
  step(dt: number, s: Stick, radius = LIMIT.radius): '' | 'toca' | 'borde' {
    let out: '' | 'toca' | 'borde' = ''
    if (!this.up) {
      const spin = s.lift > .1; this.rotor = Math.max(0, Math.min(1, this.rotor + dt * (spin ? .55 : -.4))); this.v.set(0, 0, 0); this.a.set(0, 0, 0)
      if (spin && this.rotor >= 1) { this.up = true; this.home.copy(this.p); this.log = { time: 0, distance: 0, top: 0, speed: 0 } } else return out
    }
    for (let left = dt; left > 1e-6 && this.up;) {
      const t = Math.min(left, 1 / 90); left -= t; this.rotor = 1; const { p, v, a } = this, h = this.height, max = this.ground.g * Math.tan(LIMIT.tilt)
      let wx = s.x * LIMIT.speed, wz = s.z * LIMIT.speed, q = Math.hypot(wx, wz); if (q > LIMIT.speed) { wx *= LIMIT.speed / q; wz *= LIMIT.speed / q }
      // Cerca del límite solo se admite volver
      const r = Math.hypot(p.x, p.z), out1 = (wx * p.x + wz * p.z) / (r || 1), room = Math.max(0, Math.sqrt(2 * max * Math.max(0, radius - r)) * .8); if (out1 > room) { wx -= p.x / r * (out1 - room); wz -= p.z / r * (out1 - room); if (radius - r < 12) out = 'borde' }
      if (h < .4) { wx *= h / .4; wz *= h / .4 }
      a.set((wx - v.x) * 1.5, 0, (wz - v.z) * 1.5); q = Math.hypot(a.x, a.z); if (q > max) { a.x *= max / q; a.z *= max / q }
      v.x += a.x * t; v.z += a.z * t
      let wy = s.lift > 0 ? s.lift * LIMIT.up : s.lift * (h < 2.5 ? .35 + .65 * h / 2.5 : 1) * LIMIT.down; wy = Math.min(wy, (LIMIT.height - h) * .7)
      // Mantiene la separación con el terreno que sube por delante
      const sp = Math.hypot(v.x, v.z); if (sp > .8) { const k = 1.6, y1 = this.ground.height(p.x + v.x * k, p.z + v.z * k), need = y1 + 1.4 - p.y; if (need > 0) wy = Math.max(wy, need / k * 1.8) }
      const ay = Math.max(-2.2, Math.min(3.5, (wy - v.y) * 3)); v.y += ay * t; p.addScaledVector(v, t)
      this.log.time += t; this.log.distance += sp * t; this.log.speed = Math.max(this.log.speed, sp); this.log.top = Math.max(this.log.top, h)
      const y = this.ground.height(p.x, p.z); if (p.y <= y) { p.y = y; if (this.log.time < .6 || s.lift > 0) v.y = Math.max(0, v.y); else { this.touch = -v.y; this.up = false; v.set(0, 0, 0); a.set(0, 0, 0); out = 'toca' } }
    }
    return out
  }
  get report() {
    const l = this.log, d = l.distance, t = l.time, cmp = d > RECORD.distance ? `Superaste el vuelo más largo del Ingenuity, de ${RECORD.distance} m.` : t > RECORD.time ? 'Superaste el vuelo de mayor duración del Ingenuity, de 169,5 s.' : l.top > LIMIT.height - .6 ? 'Llegaste a la altura máxima que alcanzó el Ingenuity: 24 m.' : `En su primer vuelo, el Ingenuity subió ${RECORD.first[0]} m y estuvo ${RECORD.first[1]} s en el aire.`
    return `Aterrizaste: ${n0(d)} m recorridos en ${clock(t)}, hasta ${n1(l.top)} m de altura. ${cmp}`
  }
  get live() { return this.up ? `Altura ${n1(this.height)} m · ${n1(Math.hypot(this.v.x, this.v.z))} m/s · a ${n0(this.away)} m del despegue` : this.rotor > .02 ? 'Rotores acelerando…' : 'En el suelo' }
}

type Part = { part: string; mat: string; p: string; n: string; t?: string; i: string }
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer
const COLOR: Record<string, [number, number, number]> = { foil_silver: [.62, .60, .57], 'carbon fiber': [.037, .037, .037], aluminum: [.62, .62, .62], binoculars: [.02, .018, .014], gunmetal: [.20, .19, .19], gunmetal_dark: [.08, .078, .078], grey_brushed: [.42, .42, .42], gold: [.72, .45, .05] }
const AXIS = new Vector3(0, 1, 0)

/** Helicóptero Ingenuity, a partir del modelo de la NASA. */
export class Heli {
  root = new Group(); flight: Flight; yaw = 0; piloting = false; close = true; block = { x: 0, z: 0, r: .45 }
  private body = new Group(); private rotors: Group[] = []; private blades: Mesh[] = []; private disc = { value: 0 }; private discs: Mesh[] = []; private shades: Mesh[] = []; private skin: Mesh[] = []; private tex: Texture | null = null; private tilt = new Quaternion(); private spin = 0
  constructor(private ground: Ground) { this.flight = new Flight(ground); this.root.add(this.body) }
  async load(u: Record<string, IUniform>) {
    const [r, tex] = await Promise.all([fetch(BASE + 'ingenuity.json'), new TextureLoader().loadAsync(BASE + 'ingenuity.webp')]); if (!r.ok) throw new Error('ingenuity.json: ' + r.status)
    const d = await r.json() as { scale: number; parts: Part[] }; tex.flipY = false; tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4; this.tex = tex; const mats = new Map<string, MeshPhongMaterial>(), hub = new Map<string, Group>()
    for (const q of d.parts) {
      const map = q.mat === 'blades' || q.mat === 'chopper_sp', g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(new Int16Array(bytes(q.p)), v => v * d.scale), 3)); g.setAttribute('normal', new BufferAttribute(new Int8Array(bytes(q.n)), 3, true)); if (map) g.setAttribute('uv', new BufferAttribute(Float32Array.from(new Int16Array(bytes(q.t!)), v => v / 8192), 2)); g.setIndex(new BufferAttribute(new Uint16Array(bytes(q.i)), 1))
      let m = mats.get(q.mat); if (!m) { m = material(u, true, { ...(map ? { map: tex } : { color: new Color().setRGB(...COLOR[q.mat]) }), side: DoubleSide, shininess: q.mat === 'foil_silver' ? 60 : 30, specular: map ? 0x181818 : q.mat === 'foil_silver' ? 0x666666 : 0x2a2a2a }); if (map) { const key = m.customProgramCacheKey(); m.customProgramCacheKey = () => key + 'mapa' } mats.set(q.mat, m) }
      const e = new Mesh(g, m); e.castShadow = e.receiveShadow = true; this.skin.push(e)
      if (q.part === 'cuerpo') this.body.add(e); else { let h = hub.get(q.part); if (!h) { hub.set(q.part, h = new Group()); this.body.add(h); this.rotors.push(h) } h.add(e); if (q.mat === 'blades') this.blades.push(e) }
    }
    // Con los rotores a plena velocidad las aspas se ven como un disco tenue
    for (const b of this.blades) {
      b.geometry.computeBoundingBox(); const y = (b.geometry.boundingBox!.min.y + b.geometry.boundingBox!.max.y) / 2
      const m = new Mesh(new RingGeometry(.05, .605, 64, 1).rotateX(-Math.PI / 2), new ShaderMaterial({ uniforms: Object.assign({ uK: this.disc }, u), transparent: true, depthWrite: false, side: DoubleSide,
        vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying float vR; varying vec3 vV; uniform mat3 uSite;\nvoid main(){ vR = length(position.xz)/.605; vV = (modelMatrix*vec4(position, 1.)).xyz*uSite; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.);\n#include <logdepthbuf_vertex>\n}',
        fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${SKY_GLSL}\nvarying float vR; varying vec3 vV; uniform vec3 uSunC, uAmbC; uniform float uK;\nvoid main(){\n#include <logdepthbuf_fragment>\n float a = mix(.46, .24, smoothstep(.15, .9, vR))*smoothstep(1., .985, vR)+.16*smoothstep(.95, .975, vR)*smoothstep(1., .99, vR); vec3 c = vec3(.11, .105, .10)*(uSunC*max(uSunL.y, 0.)+uAmbC)*.3183; c = aerial(c, vV); gl_FragColor = vec4(tone(c), a*uK); }` })); m.position.y = y; m.renderOrder = 7; this.discs.push(m); this.body.add(m)
      // Solo proyecta la sombra de las aspas en movimiento
      const g = new Mesh(b.geometry, new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide })); g.castShadow = true; this.shades.push(g); b.parent!.add(g)
    }
    this.body.traverse(o => { o.frustumCulled = false }); this.pose(1)
  }
  put(x: number, z: number, yaw: number) { this.flight.p.set(x, this.ground.height(x, z), z); this.yaw = yaw; this.pose(1) }
  /** Ángulo entre la vista y el helicóptero, para elegirlo con un toque. */
  hit(eye: Vector3, dir: Vector3) { const d = tv.copy(this.flight.p).sub(eye); d.y += .25; const l = d.length(); return l < 40 && d.angleTo(dir) < Math.max(.03, .5 / l) }
  update(dt: number, s: Stick, yaw: number, radius: number) {
    const f = this.flight, r = f.step(Math.min(dt, .25), s, radius); if (f.up && Math.hypot(s.x, s.z) > .1) { let d = yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * 1.8)) }
    this.pose(1 - Math.exp(-dt * 7)); this.spin = (this.spin + dt * f.rotor * 47) % 6.28319
    this.rotors.forEach((o, i) => { o.rotation.y = this.spin * (i ? -1 : 1) }); const k = Math.max(0, Math.min(1, (f.rotor - .35) / .4)); this.disc.value = k; for (const m of this.discs) m.visible = k > 0; for (const m of this.shades) m.visible = k > .6; for (const b of this.blades) { b.visible = k < 1; b.castShadow = k <= .6 }
    for (const m of this.skin) m.receiveShadow = k <= .6                                  // sin el parpadeo de las aspas sobre el fuselaje
    if (f.up) this.block.x = 1e6; else { this.block.x = f.p.x; this.block.z = f.p.z }
    return r
  }
  /** En vuelo se inclina hacia donde acelera; en el suelo sigue la pendiente. */
  private pose(k: number) {
    const f = this.flight, n = tv; if (f.up) { const g = this.ground.g, x = f.a.x + f.v.x * .09, z = f.a.z + f.v.z * .09, k = Math.min(1, g * Math.tan(LIMIT.tilt) / (Math.hypot(x, z) || 1)); n.set(x * k, g, z * k).normalize() } else { const e = .22, h = this.ground, x = f.p.x, z = f.p.z; n.set(h.height(x - e, z) - h.height(x + e, z), 2 * e, h.height(x, z - e) - h.height(x, z + e)).normalize() }
    this.tilt.slerp(tq.setFromUnitVectors(AXIS, n), k); this.body.quaternion.copy(this.tilt).multiply(tq.setFromAxisAngle(AXIS, this.yaw)); this.root.position.copy(f.p)
  }
  dispose() { this.tex?.dispose() }
}
const tv = new Vector3(), tq = new Quaternion()
