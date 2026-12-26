import { describe, expect, it, vi } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { MakeTime } from 'astronomy-engine'
vi.stubGlobal('fetch', () => Promise.reject(new Error('sin red')))
vi.spyOn(console, 'warn').mockImplementation(() => {})
import { BODIES } from '../src/scenarios/solar/bodies'
import { BodyView } from '../src/scenarios/solar/body'
import { localPosition, orientation } from '../src/scenarios/solar/ephemeris'
import { Flight } from '../src/scenarios/solar/flight'
import type { Input } from '../src/core/input'

const bodies = BODIES.map(d => new BodyView(d, { hdMax: 4096, steps: 8, octaves: 3, mobile: true }, 0))
const get = (id: string) => bodies.find(b => b.data.id === id)!
const put = (ms: number) => { const t = MakeTime(new Date(ms)); for (const b of bodies) { localPosition(b.data.id, t, b.local); b.pos.copy(b.local); if (b.data.parent) b.pos.add(get(b.data.parent).pos); orientation(b.data.id, t, b.local, b.quat) } }
const input = () => ({ gyro: { head: new Quaternion() }, look: new Vector3(), move: new Vector3(), throttle: 1, boost: false }) as unknown as Input
const NOW = Date.UTC(2026, 11, 26)

describe('vuelo', () => {
  it('el piloto automático llega a todos los astros sin atravesar ninguno, incluso a 1 día por segundo', () => {
    let ms = NOW; put(ms)
    const f = new Flight(bodies, get('sun'), get('earth')); f.place(get('earth'), new Vector3(20000, 0, 0))
    for (const b of [...bodies].reverse()) {
      f.travel(b); let t = 0, clear = Infinity
      for (; f.mode === 'viaje' && t < 60; t += 1 / 30) { put(ms += 864e5 / 30); f.update(1 / 30, 2880, input(), false, Infinity); for (const o of bodies) clear = Math.min(clear, f.pos.distanceTo(o.pos) / o.data.R) }
      expect(t, b.data.name).toBeLessThan(45); expect(clear, b.data.name).toBeGreaterThan(1)
    }
  })
  it('volar a máxima potencia contra un planeta no lo atraviesa', () => {
    put(NOW); const f = new Flight(bodies, get('sun'), get('mars')); f.place(get('mars'), new Vector3(30000, 0, 0))
    const i = input(); i.move.set(0, 0, -1); i.boost = true
    for (let k = 0; k < 900; k++) { f.update(1 / 30, 1 / 30, i, false, Infinity); expect(f.pos.distanceTo(get('mars').pos)).toBeGreaterThan(get('mars').data.R) }
  })
  it('la órbita conserva la altura y cumple la tercera ley de Kepler', () => {
    put(NOW); const e = get('earth'), f = new Flight(bodies, get('sun'), e); f.place(e, new Vector3(6378.14 + 420, 0, 0)); f.orbit(e)
    expect(f.orbitPeriod() / 60).toBeCloseTo(92.97, 0)      // periodo de una órbita a 420 km, como la de la Estación Espacial
    const start = f.offset.clone(), T = f.orbitPeriod()
    for (let k = 0; k < 100; k++) f.update(1 / 30, T / 100, input(), false, Infinity)
    expect(f.offset.distanceTo(start)).toBeLessThan(1)
  })
})
