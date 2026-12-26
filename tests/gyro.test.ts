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
})
