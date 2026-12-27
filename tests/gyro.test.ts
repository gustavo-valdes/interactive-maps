import { describe, expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { Gyro, deviceQuaternion } from '../src/core/gyro'

const see = (a: number, b: number, g: number, s: number) => { const q = deviceQuaternion(a, b, g, s); return { fwd: new Vector3(0, 0, -1).applyQuaternion(q), up: new Vector3(0, 1, 0).applyQuaternion(q) } }
const near = (v: Vector3, x: number, y: number, z: number) => expect(v.distanceTo(new Vector3(x, y, z))).toBeLessThan(1e-6)

// @ts-expect-error entorno sin navegador
globalThis.window ??= globalThis
describe('giroscopio', () => {
  it('teléfono vertical: mira al horizonte, con la vista derecha', () => { const v = see(0, 90, 0, 0); near(v.fwd, 0, 0, -1); near(v.up, 0, 1, 0) })
  it('teléfono sobre la mesa: mira al suelo', () => near(see(0, 0, 0, 0).fwd, 0, -1, 0))
  it('girar el cuerpo a la izquierda gira la vista a la izquierda', () => near(see(90, 90, 0, 0).fwd, -1, 0, 0))
  it('inclinarlo hacia atrás mira hacia arriba', () => expect(see(0, 120, 0, 0).fwd.y).toBeCloseTo(.5, 6))
  it('apaisado: el horizonte se mantiene nivelado a ambos lados', () => {
    for (const [g, s] of [[-90, 90], [90, 270]]) { const v = see(0, 0, g, s); expect(Math.abs(v.fwd.y)).toBeLessThan(1e-6); near(v.up, 0, 1, 0) }
  })
  it('traspasar el giro a la nave no mueve la vista', () => {
    const g = new Gyro(), p = g as unknown as { dev: Quaternion; ref: Quaternion }; g.active = true
    p.ref.copy(deviceQuaternion(10, 70, 5, 0)); p.dev.copy(deviceQuaternion(60, 95, -20, 0)); g.update(.02)
    const ship = new Quaternion(.1, .2, .3, .9).normalize(), before = ship.clone().multiply(g.head), final = ship.clone().multiply(p.ref.clone().invert().multiply(p.dev))
    g.settle(ship); expect(ship.angleTo(before)).toBeLessThan(1e-6)
    g.update(10); expect(ship.clone().multiply(g.head).angleTo(final)).toBeLessThan(1e-6)
  })
  describe('al viajar a otro astro', () => {
    const setup = (a: number, b: number, g: number) => {
      const y = new Gyro(), p = y as unknown as { dev: Quaternion; ref: Quaternion }; y.active = true
      p.ref.copy(deviceQuaternion(200, 40, 12, 0)); p.dev.copy(deviceQuaternion(a, b, g, 0)); y.update(10)
      const ship = new Quaternion(.1, .2, .3, .9).normalize(), before = ship.clone().multiply(y.head); y.front(ship)
      const v = new Vector3(0, 0, -1).applyQuaternion(p.ref), right = new Vector3(1, 0, 0).applyQuaternion(p.ref)
      return { jump: ship.clone().multiply(y.head).angleTo(before), pitch: Math.asin(v.y) * 57.2958, yaw: Math.atan2(-v.x, -v.z) * 57.2958, roll: Math.abs(right.y) }
    }
    it('ubica el astro al frente, derecho y a altura normal, sin saltos', () => {
      // [inclinación del teléfono, altura esperada del astro]: 90 es vertical; más de 90, mirando hacia arriba
      for (const [b, want] of [[90, 0], [140, 0], [165, 0], [75, -15], [30, -30], [5, -30]]) {
        const r = setup(50, b, 0); expect(r.jump).toBeLessThan(1e-6); expect(r.pitch).toBeCloseTo(want, 4); expect(r.yaw).toBeCloseTo(50, 4); expect(r.roll).toBeLessThan(1e-6)
      }
    })
    it('corrige la inclinación lateral', () => { const r = setup(20, 80, 25); expect(r.roll).toBeLessThan(1e-6); expect(r.jump).toBeLessThan(1e-6) })
    it('en tierra conserva la vertical real', () => {
      const y = new Gyro(), p = y as unknown as { ref: Quaternion }, ship = new Quaternion(); y.active = true; y.setLevel(true, ship); const r = p.ref.clone(), s = ship.clone(); y.front(ship); expect(p.ref.equals(r) && ship.equals(s)).toBe(true)
    })
  })
})
