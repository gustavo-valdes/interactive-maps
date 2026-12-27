import { describe, expect, it } from 'vitest'
import { Solids } from '../src/scenarios/solar/surface/istanbul'
import { M, Mason } from '../src/scenarios/solar/surface/masonry'
import { court, signed, toAxis, toSite } from '../src/scenarios/solar/surface/palace'
import { SITES, sitesOf } from '../src/scenarios/solar/surface/sites'

const flat = () => 0, mason = () => new Mason([1, 0], [0, -1])
describe('Palacio de Topkapi', () => {
  it('convierte entre el eje del palacio y el marco del lugar', () => {
    const [x, z] = toSite(23.5, -172), [t, s] = toAxis(x, z); expect(t).toBeCloseTo(23.5); expect(s).toBeCloseTo(-172); expect(toSite(0, 100)[1]).toBeLessThan(0)          // adelante es hacia el norte
  })
  it('llega frente a la Puerta de la Salutación, mirándola', () => {
    const p = SITES.topkapi, [t, s] = toAxis(...p.start), a = p.heading * Math.PI / 180, [dt, ds] = toAxis(Math.sin(a), -Math.cos(a)); expect(Math.abs(t - 23.5)).toBeLessThan(6); expect(s).toBeLessThan(-190); expect(ds).toBeGreaterThan(.999); expect(Math.abs(dt)).toBeLessThan(.02); expect(sitesOf('earth')[0].id).toBe('earth')
  })
  it('mantiene los patios a nivel y baja al jardín por la rampa', () => {
    expect(court(50, -90)).toBe(0); expect(court(50, 60)).toBe(0); expect(court(60, 150)).toBe(-3.5); let last = 0; for (let s = 97; s < 125; s += .5) { const h = court(70, s); expect(h).toBeLessThanOrEqual(last + .41); expect(h).toBeGreaterThan(-4); last = h }
  })
  it('distingue adentro y afuera de un polígono', () => { const q = [0, 0, 10, 0, 10, 10, 0, 10]; expect(signed(q, 5, 5)).toBeCloseTo(-5); expect(signed(q, 13, 5)).toBeCloseTo(3) })
  it('un muro detiene, su puerta deja pasar y el vitral de arriba no la bloquea', () => {
    const m = mason(); m.wall(-10, 0, 10, 0, 0, 8, .5, M.ashlar, 0xffffff, [{ at: 10, w: 1.5, h: 2.7 }, { at: 10, w: 1, h: 1.4, y: 4.5, fill: M.glass }, { at: 4, w: 1.2, h: 2, y: 1, fill: M.window }]); const w = new Solids(m.segs)
    expect(w.walk(0, 3, 0, -3, flat)[1]).toBeLessThan(-2.9); expect(w.walk(5, 3, 5, -3, flat)[1]).toBeGreaterThan(.2); expect(w.walk(-6, 3, -6, -3, flat)[1]).toBeGreaterThan(.2); expect(w.walk(5, 12, 5, -40, flat)[1]).toBeGreaterThan(.2)          // ni corriendo se atraviesa
  })
  it('se pasa bajo lo alto y por encima de lo bajo', () => {
    const m = mason(); m.block(-5, 0, 5, 0, 3, 6); m.block(-5, 5, 5, 5, -2, .3); const w = new Solids(m.segs); expect(w.walk(0, 3, 0, -8, flat)[1]).toBeCloseTo(-8)
  })
  it('las piedras rebotan en los muros y el rover los ve como círculos', () => {
    const m = mason(); m.block(-5, 0, 5, 0, 0, 4, .25); const w = new Solids(m.segs), n = w.touch(1, 1, .28, .05)!; expect(n[1]).toBeCloseTo(1); expect(w.touch(1, 5, .28, .05)).toBeNull(); const c = w.circles(0, 2, 8, 0); expect(c.length).toBeGreaterThan(10); expect(c.every(o => Math.abs(o.z) < 1e-6)).toBe(true)
  })
})
