import { describe, expect, it } from 'vitest'
import { Drive, FORD, STEEP, TOP, type Track, type Wheel } from '../src/scenarios/solar/surface/rover'

const track = (o: Partial<Track> = {}): Track => ({ height: () => 0, depth: () => -9, g: 3.73, radius: 700, rocks: [], blocks: [], ...o })
const start = (o: Partial<Track> = {}) => { const d = new Drive(track(o)); d.place(0, 0, 0); return d }
const go = (d: Drive, sec: number, w: Partial<Wheel>, each = () => {}, dt = 1 / 60) => { const out = new Set<string>(); for (let t = 0; t < sec; t += dt) { out.add(d.step(dt, { gas: 0, turn: 0, top: TOP.cruise, ...w })); each() } return out }

describe('rover', () => {
  it('avanza al doble que antes a pie y no supera su rapidez', () => {
    for (const top of [TOP.cruise, TOP.touch, TOP.fast]) { const d = start(); go(d, 12, { gas: 1, top }); expect(d.v).toBeCloseTo(top, 1); expect(d.p.z).toBeLessThan(-top * 6); expect(Math.abs(d.p.x)).toBeLessThan(1e-6) }
    expect(TOP.cruise).toBeGreaterThan(6.8)
  })
  it('frena, retrocede despacio y queda quieto', () => { const d = start(); go(d, 5, { gas: 1 }); go(d, 5, { gas: -1 }); expect(d.v).toBeCloseTo(-TOP.back, 1); go(d, 4, {}); expect(d.v).toBe(0); const y = d.p.y; go(d, 3, {}); expect(d.still).toBe(true); expect(d.p.y).toBeCloseTo(y, 6) })
  it('la derecha gira a la derecha, y detenido gira en su sitio', () => { const d = start(); go(d, 2, { gas: 1, turn: 1 }); expect(d.p.x).toBeGreaterThan(.5); const e = start(); go(e, 2, { turn: 1 }); expect(e.yaw).toBeLessThan(-1); expect(Math.hypot(e.p.x, e.p.z)).toBeLessThan(.01) })
  it('no atraviesa rocas ni sale de la zona', () => {
    const o = { x: .4, z: -30, r: 1 }, d = start({ blocks: [o] }); let near = 99; const out = go(d, 6, { gas: 1 }, () => { near = Math.min(near, Math.hypot(d.p.x - Math.sin(d.yaw) * .95 - o.x, d.p.z - Math.cos(d.yaw) * .95 - o.z)) }); expect(near).toBeGreaterThan(1.9); expect(out.has('choque')).toBe(true)
    const e = start({ radius: 28 }); expect(go(e, 20, { gas: 1, top: TOP.fast }).has('borde')).toBe(true); expect(-e.p.z).toBeLessThan(28.1); expect(-e.p.z).toBeGreaterThan(24); go(e, 3, { gas: -1 }); expect(-e.p.z).toBeLessThan(22)
  })
  it('pasa sobre las piedras bajas', () => { const d = start({ rocks: [{ x: 1.06, z: -12, r: .5, h: .3 }] }); let top = 0; const out = go(d, 4, { gas: 1, top: 4 }, () => { top = Math.max(top, d.ground[1]) }); expect(top).toBeGreaterThan(.15); expect(d.p.z).toBeLessThan(-12); expect(out.has('choque')).toBe(false) })
  it('se detiene ante el agua honda y las pendientes, y puede volver', () => {
    const d = start({ depth: (_x, z) => (-z - 20) * .2 }); expect(go(d, 8, { gas: 1 }).has('agua')).toBe(true); expect((-d.p.z + 1.3 - 20) * .2).toBeLessThan(FORD + .01); go(d, 3, { gas: -1 }); expect(-d.p.z).toBeLessThan(18)
    const e = start({ height: (_x, z) => Math.max(0, -z - 20) ** 2 * .05 }); expect(go(e, 8, { gas: 1 }).has('pendiente')).toBe(true); expect(e.slope).toBeLessThan(STEEP + .03); go(e, 3, { gas: -1 }); expect(-e.p.z).toBeLessThan(24)
    const f = start({ height: (_x, z) => -(Math.max(0, -z - 20) ** 2) * .05 }); go(f, 8, { gas: 1 }); expect(f.p.y).toBeGreaterThan(-4)
  })
  it('salta en una loma: más lejos con menos gravedad', () => {
    const ramp = (_x: number, z: number) => 3 * Math.exp(-(((z + 80) / 7) ** 2)), jump = (g: number) => { const d = start({ g, height: ramp }); go(d, 30, { gas: 1, top: TOP.fast }); return d.log.jump }
    const earth = jump(9.81), moon = jump(1.62); expect(earth).toBeGreaterThan(5); expect(moon).toBeGreaterThan(earth * 2); expect(moon).toBeLessThan(150)
  })
  it('es estable con cuadros lentos sobre terreno irregular', () => { const d = start({ height: (x, z) => Math.sin(x * .7) * .3 + Math.sin(z * .45) * .5 }); let air = 0, n = 0; go(d, 60, { gas: 1, turn: .2 }, () => { n++; if (d.air) air++; expect(Number.isFinite(d.p.x + d.p.y + d.p.z + d.v)).toBe(true) }, .12); expect(d.p.y).toBeLessThan(6); expect(air / n).toBeLessThan(.8) })
  it('informa el recorrido con la rapidez real', () => { const d = start(); go(d, 16.2, { gas: 1 }); d.log.distance = 152; expect(d.report).toMatch(/^Recorriste 152 m en \d+ s\. El Perseverance real, a su velocidad máxima de 152 m por hora, tardaría 1 h 0 min\.$/) })
})
