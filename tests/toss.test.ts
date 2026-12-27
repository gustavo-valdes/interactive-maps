import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { AIR, featherDrag, flat, hammerDrag, HAND, meters, seconds, step, stoneDrag } from '../src/scenarios/solar/surface/toss'

const G = { earth: 9.82, moon: 1.62, mars: 3.73, venus: 8.87, enceladus: .113 }, at45 = (v: number) => new Vector3(v * Math.SQRT1_2, v * Math.SQRT1_2, 0)
const drop = (g: number, k: number, h = HAND) => flat(new Vector3(), h, g, k).t
/** Alcance sin aire desde la altura h, fórmula exacta. */
const exact = (v: number, g: number, h: number) => { const c = v * Math.SQRT1_2; return c * (c + Math.sqrt(c * c + 2 * g * h)) / g }

describe('lanzamientos', () => {
  it('sin aire coincide con la solución exacta', () => {
    for (const g of [G.moon, G.enceladus, 1.796]) for (const v of [4, 10, 18]) expect(flat(at45(v), 1.5, g, 0).d / exact(v, g, 1.5)).toBeCloseTo(1, 2)
  })
  it('el alcance crece cuando baja la gravedad', () => {
    const d = [flat(at45(10), 1.5, G.earth, stoneDrag(1.22)).d, flat(at45(10), 1.5, G.mars, stoneDrag(AIR.mars[0])).d, flat(at45(10), 1.5, G.moon, 0).d]
    expect(d[0]).toBeGreaterThan(9); expect(d[0]).toBeLessThan(11.7); expect(d[1]).toBeGreaterThan(26); expect(d[2]).toBeGreaterThan(60)
  })
  it('el aire denso de Venus acorta el lanzamiento y la integración es estable con pasos largos', () => {
    expect(flat(at45(15), 1.5, G.venus, stoneDrag(AIR.venus[0])).d).toBeLessThan(.6 * flat(at45(15), 1.5, G.venus, 0).d)
    const p = new Vector3(0, 50, 0), v = at45(18); for (let i = 0; i < 400; i++) { step(p, v, G.venus, featherDrag(65), .05); expect(v.length()).toBeLessThan(18.01) }
  })
})
describe('martillo y pluma', () => {
  it('caen a la vez en la Luna, en el tiempo que da la caída libre', () => {
    const t = Math.sqrt(2 * HAND / G.moon); expect(drop(G.moon, hammerDrag(0))).toBeCloseTo(t, 2); expect(drop(G.moon, featherDrag(0))).toBeCloseTo(t, 2)
  })
  it('en la Tierra la pluma se atrasa', () => { expect(drop(G.earth, hammerDrag(1.22))).toBeCloseTo(Math.sqrt(2 * HAND / G.earth), 2); expect(drop(G.earth, featherDrag(1.22))).toBeGreaterThan(1.2) })
})
it('textos', () => { expect(meters(9.96)).toBe('10,0 m'); expect(meters(1234)).toBe('1,2 km'); expect(seconds(1.361)).toBe('1,36 s'); expect(seconds(125)).toBe('2 min 5 s') })
