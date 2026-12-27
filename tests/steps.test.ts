import { afterEach, describe, expect, it } from 'vitest'
import { STEP, Steps } from '../src/core/steps'

/** Balanceo vertical de una caminata: fundamental, armónico y ruido del sensor (m/s²). */
const gait = (hz: number, amp: number) => { let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647 - .5; return (t: number) => amp * (Math.sin(t * hz * 6.283) + .45 * Math.sin(t * hz * 12.566 + 1)) + rnd() * 1.2 }
const feed = (s: Steps, sec: number, f: (t: number) => number, turn = 30, hz = 60) => { let d = 0; for (let i = 0; i < sec * hz; i++) { s.push(f(i / hz), turn, 1 / hz); d += s.take(1 / hz) } return d }
const g = globalThis as unknown as Record<string, unknown>

describe('podómetro', () => {
  it('cuenta los pasos a distintas cadencias, amplitudes y frecuencias de muestreo', () => {
    for (const hz of [1.3, 1.8, 2.4]) for (const amp of [1, 3]) for (const rate of [50, 60, 100]) { const s = new Steps(); feed(s, 20, gait(hz, amp), 30, rate); expect(Math.abs(s.count - 20 * hz), `${hz} Hz ${amp} ${rate}`).toBeLessThan(3) }
  })
  it('avanza 1,4 m por paso y se detiene pronto', () => {
    const s = new Steps(), a = feed(s, 20, gait(1.8, 2)), b = feed(s, .8, () => 0); feed(s, 5, () => 0)
    expect(a + b).toBeGreaterThan((s.count - 2) * STEP); let more = 0; for (let i = 0; i < 300; i++) more += s.take(1 / 60); expect(more).toBeLessThan(.01)
  })
  it('el avance es continuo, sin tirones', () => {
    const s = new Steps(), f = gait(1.8, 2), v: number[] = []; for (let i = 0; i < 1200; i++) { s.push(f(i / 60), 30, 1 / 60); const d = s.take(1 / 60); if (i > 300) v.push(d * 60) }
    expect(Math.min(...v)).toBeGreaterThan(1.4); expect(Math.max(...v)).toBeLessThan(4)
  })
  it('quieto, con temblor o un golpe aislado, no avanza', () => {
    for (const f of [gait(1.8, 0), (t: number) => .25 * Math.sin(t * 50), (t: number) => t > 2 && t < 2.15 ? 14 : 0, (t: number) => t > 2 && t < 3 ? 3 * Math.sin((t - 2) * 6.283) : 0]) { const s = new Steps(); expect(feed(s, 10, f)).toBe(0) }
  })
  it('girar el teléfono con rapidez no cuenta', () => { const s = new Steps(); expect(feed(s, 6, gait(1.8, 3), 300)).toBe(0) })

  describe('con los datos del navegador', () => {
    afterEach(() => { delete g.addEventListener; delete g.removeEventListener })
    // teléfono inclinado: la gravedad se reparte entre dos ejes
    const walk = (sign: number, free: boolean) => {
      let on: ((e: unknown) => void) | null = null; g.addEventListener = (_: string, f: typeof on) => { on = f }; g.removeEventListener = () => { on = null }
      const s = new Steps(), f = gait(1.8, 2), n = [0, .8, .6]; s.start()
      for (let i = 0; i < 1200; i++) { const a = f(i / 60), v = (k: number) => { const [x, y, z] = n.map(q => q * k * sign); return { x, y, z } }; on!({ timeStamp: 1000 + i * 16.667, acceleration: free ? v(a) : null, accelerationIncludingGravity: v(a + 9.81), rotationRate: { alpha: 5, beta: 5, gamma: 5 } }) }
      const c = s.count; s.stop(); expect(on).toBeNull(); return c
    }
    it('iPhone y Android, con o sin aceleración pura, cuentan lo mismo', () => { for (const sign of [1, -1]) for (const free of [true, false]) expect(Math.abs(walk(sign, free) - 36), `${sign} ${free}`).toBeLessThan(3) })
  })
})
