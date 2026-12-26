import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Input } from '../../core/input'
import type { BodyView } from './body'

export type Mode = 'libre' | 'viaje' | 'órbita'

/**
 * Nave. Su posición se guarda respecto del astro que domina el entorno, de modo que
 * acompaña a ese astro en su órbita incluso con el tiempo acelerado.
 */
export class Flight {
  frame: BodyView; offset = new Vector3()        // km
  quat = new Quaternion(); pos = new Vector3()
  mode: Mode = 'libre'; target: BodyView | null = null
  speed = 0                                      // km/s respecto del marco
  onArrive: (b: BodyView) => void = () => {}
  private vel = new Vector3(); private lookVel = new Vector3()
  private goal = new Vector3(); private t = 0
  private axis = new Vector3(0, 1, 0)

  constructor(private bodies: BodyView[], private sun: BodyView, start: BodyView) { this.frame = start }

  minAlt(b: BodyView) { const d = b.data; return d.R * (d.id === 'sun' ? .25 : d.atm ? (d.id === 'earth' || d.id === 'mars' ? .012 : .02) : d.R < 50 ? .45 : .006) }
  /** Radio dentro del cual la nave acompaña al astro (esfera de influencia de Laplace, con un mínimo). */
  private influence(b: BodyView) {
    if (b === this.sun) return Infinity
    const p = b.data.parent ? this.bodies.find(x => x.data.id === b.data.parent)! : this.sun
    return Math.max(p.pos.distanceTo(b.pos) * (b.data.gm / p.data.gm) ** .4, b.data.R * 10)
  }
  setFrame(b: BodyView) { if (b !== this.frame) { this.offset.add(this.frame.pos).sub(b.pos); this.frame = b } }
  /** Astro cuya gravedad domina en la posición actual. */
  dominant() {
    let best = this.sun, r = Infinity
    for (const b of this.bodies) { const s = this.influence(b), k = b === this.frame ? 1.15 : 1; if (this.pos.distanceTo(b.pos) < s * k && s < r) { best = b; r = s } }
    return best
  }
  /** Astro cuya superficie está más cerca. */
  nearest(skip?: BodyView) {
    let best = this.sun, d = Infinity
    for (const b of this.bodies) if (b !== skip) { const x = this.pos.distanceTo(b.pos) - b.data.R; if (x < d) { d = x; best = b } }
    return { body: best, dist: Math.max(d, 0) }
  }

  viewpoint(b: BodyView, from: Vector3, out = new Vector3()) {
    const s = b === this.sun ? from.clone().normalize() : this.sun.pos.clone().sub(b.pos).normalize()
    const north = new Vector3(0, 1, 0).applyQuaternion(b.quat), side = new Vector3().crossVectors(north, s).normalize()
    if (side.dot(from) < 0) side.negate()
    const big = b.data.rings?.tex, k = b === this.sun ? 5.2 : big ? 5.6 : 3.3
    out.copy(s).multiplyScalar(.80).addScaledVector(side, .62).addScaledVector(north, big ? .30 * Math.sign(north.dot(s) || 1) : .16)
    return out.normalize().multiplyScalar(b.data.R * k)
  }
  travel(b: BodyView) {
    this.target = b; this.mode = 'viaje'; this.t = 0; this.setFrame(b)
    this.viewpoint(b, this.offset, this.goal)
  }
  place(b: BodyView, offset: Vector3) {
    this.frame = b; this.offset.copy(offset); this.pos.copy(b.pos).add(offset); this.vel.set(0, 0, 0); this.mode = 'libre'
    this.lookAt(offset.clone().negate(), new Vector3(0, 1, 0).applyQuaternion(b.quat), 1)
  }
  /** Órbita circular kepleriana alrededor del astro dominante. */
  orbit(b = this.dominant()) {
    this.setFrame(b); this.target = b; this.mode = 'órbita'; this.vel.set(0, 0, 0)
    const right = new Vector3(1, 0, 0).applyQuaternion(this.quat)
    this.axis.crossVectors(this.offset, right)            // avanza hacia la derecha de la vista
    if (this.axis.lengthSq() < 1e-9 * this.offset.lengthSq()) this.axis.crossVectors(this.offset, new Vector3(1, .1, 0))
    this.axis.normalize()
  }
  orbitPeriod() { return 2 * Math.PI * Math.sqrt(this.offset.length() ** 3 / this.frame.data.gm) }
  cancel() { if (this.mode !== 'libre') { this.mode = 'libre'; this.vel.set(0, 0, 0) } }

  private face(b: BodyView) { this.lookAt(this.offset.clone().negate(), new Vector3(0, 1, 0).applyQuaternion(b.quat), 1) }
  lookAt(dir: Vector3, up: Vector3, k: number) {
    const m = new Matrix4().lookAt(new Vector3(), dir, Math.abs(up.clone().normalize().dot(dir.clone().normalize())) > .98 ? new Vector3(1, 0, 0) : up)
    this.quat.slerp(new Quaternion().setFromRotationMatrix(m), k)
  }

  update(dt: number, simDt: number, input: Input, xr: boolean, ringHeight: number) {
    this.pos.copy(this.frame.pos).add(this.offset)
    // Giro con inercia leve; en VR se aplica de inmediato
    const L = input.look; this.lookVel.lerp(L, xr ? 1 : 1 - Math.exp(-dt * 16)); L.sub(this.lookVel)
    if (this.lookVel.lengthSq() > 1e-12) this.quat.multiply(input.gyro.head).multiply(new Quaternion().setFromAxisAngle(Y, this.lookVel.y)).multiply(new Quaternion().setFromAxisAngle(X, this.lookVel.x)).multiply(new Quaternion().setFromAxisAngle(Z, this.lookVel.z)).multiply(input.gyro.head.clone().invert()).normalize()
    if (input.move.lengthSq() > .02) this.cancel()

    if (this.mode === 'órbita') {
      const w = Math.sqrt(this.frame.data.gm / this.offset.length() ** 3), a = w * simDt, q = new Quaternion().setFromAxisAngle(this.axis, a % (2 * Math.PI))
      this.offset.applyQuaternion(q); this.quat.premultiply(q); this.speed = w * this.offset.length()
    } else if (this.mode === 'viaje') this.autopilot(dt, xr)
    else {
      const near = this.nearest(), floor = this.minAlt(near.body)
      const room = Math.min(Math.max(near.dist - floor, near.body.data.R * .002), Math.max(ringHeight * 1.2, .12))
      const max = room * .9 * 10 ** ((input.throttle - .5) * 3) * (input.boost ? 4 : 1)
      const want = input.move.clone().applyQuaternion(this.quat).multiplyScalar(Math.min(max, room * 6))
      this.vel.lerp(want, 1 - Math.exp(-dt * (want.lengthSq() ? 2.6 : 3.4)))
      const step = this.vel.length() * dt, cap = Math.max(near.dist, .5) * .5
      this.offset.addScaledVector(this.vel, dt * Math.min(1, cap / (step || 1))); this.speed = this.vel.length()
      if (this.speed < 1e-5) this.speed = 0
    }
    this.pos.copy(this.frame.pos).add(this.offset)
    // La nave no atraviesa superficies: se desliza sobre la altura mínima
    const n = this.nearest().body, r = this.pos.clone().sub(n.pos), min = n.data.R + this.minAlt(n)
    if (r.length() < min) { r.setLength(min).add(n.pos); this.offset.add(r).sub(this.pos); this.pos.copy(r); this.vel.multiplyScalar(.9) }
    if (this.mode !== 'viaje') { this.setFrame(this.dominant()); this.pos.copy(this.frame.pos).add(this.offset) }
  }

  private autopilot(dt: number, xr: boolean) {
    const b = this.target!; this.t += dt
    const to = this.goal.clone().sub(this.offset), left = to.length(), dir = to.clone().divideScalar(left || 1)
    const near = this.nearest(b), self = Math.max(this.offset.length() - b.data.R, b.data.R * .2)
    // Esquiva los astros que se interponen en la ruta
    for (const o of this.bodies) {
      const c = o.pos.clone().sub(this.pos), along = c.dot(dir), clear = o.data.R * 1.45
      if (along <= 0 || along > left + o.data.R) continue
      const miss = dir.clone().multiplyScalar(along).sub(c), m = miss.length()
      if (m < clear) { if (m < o.data.R * .01) miss.set(dir.y, -dir.x, dir.z * .1).cross(dir); dir.addScaledVector(miss.normalize(), (clear - m) / Math.max(along, o.data.R * .3) * 2.2).normalize() }
    }
    // En VR no se gira la vista durante el trayecto: se orienta una vez al partir y otra al llegar
    if (xr && this.t === dt) this.face(b)
    const ramp = Math.min(1, this.t / 2.2) ** 2, v = 1.25 * Math.min(Math.max(near.dist, self * .02, near.body.data.R * .05), Math.max(self * 1.4, left), left * 1.05) * ramp
    this.offset.addScaledVector(dir, Math.min(v * dt, left)); this.speed = v; this.vel.set(0, 0, 0)
    if (!xr) this.lookAt(this.offset.clone().negate(), new Vector3(0, 1, 0).applyQuaternion(b.quat), 1 - Math.exp(-dt * 1.7 * Math.min(1, this.t / 1.2)))
    if (left < this.goal.length() * .004) { this.mode = 'libre'; this.speed = 0; if (xr) this.face(b); this.onArrive(b) }
  }
}
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)
