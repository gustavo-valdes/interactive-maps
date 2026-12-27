import { describe, expect, it } from 'vitest'
import { Flight, LIMIT } from '../src/scenarios/solar/surface/heli'

const G = 3.73, fly = (f: Flight, sec: number, s: { x?: number; z?: number; lift?: number }, each = () => {}, dt = 1 / 60) => { const out = new Set<string>(); for (let t = 0; t < sec; t += dt) { out.add(f.step(dt, { x: 0, z: 0, lift: 0, ...s })); each() } return out }
const start = (height = (_x: number, _z: number) => 0) => { const f = new Flight({ height, g: G }); f.p.y = height(0, 0); fly(f, 6, { lift: 1 }); return f }

describe('helicóptero', () => {
  it('los rotores aceleran antes de despegar', () => { const f = new Flight({ height: () => 0, g: G }); fly(f, 1, { lift: 1 }); expect(f.up).toBe(false); fly(f, 2, { lift: 1 }); expect(f.up).toBe(true); expect(f.height).toBeGreaterThan(.5) })
  it('no supera la altura, la rapidez ni la inclinación máximas', () => {
    const f = start(); let v = 0, a = 0; fly(f, 40, { x: 1, z: 1, lift: 1 }, () => { v = Math.max(v, Math.hypot(f.v.x, f.v.z)); a = Math.max(a, Math.hypot(f.a.x, f.a.z)) })
    expect(f.log.top).toBeGreaterThan(23.5); expect(f.log.top).toBeLessThan(24.05); expect(v).toBeGreaterThan(9.8); expect(v).toBeLessThan(10.01); expect(Math.atan(a / G)).toBeLessThanOrEqual(LIMIT.tilt + 1e-6)
  })
  it('sin mando se detiene y conserva la altura', () => { const f = start(); fly(f, 10, { x: 1 }); const h = f.height; fly(f, 14, {}); expect(Math.hypot(f.v.x, f.v.z)).toBeLessThan(.05); expect(f.height).toBeCloseTo(h, 0) })
  it('aterriza con suavidad e informa', () => { const f = start(); fly(f, 10, { x: 1 }); expect(fly(f, 60, { lift: -1 }).has('toca')).toBe(true); expect(f.up).toBe(false); expect(f.height).toBeLessThan(1e-6); expect(f.touch).toBeLessThan(1); expect(f.report).toMatch(/^Aterrizaste: \d+ m recorridos en/) })
  it('no atraviesa una ladera ni sale de la zona', () => {
    const slope = (x: number) => Math.max(0, x - 30) * .6, f = start(slope); let low = 9; const out = fly(f, 200, { x: 1 }, () => { low = Math.min(low, f.height) }); expect(low).toBeGreaterThan(.3); expect(Math.hypot(f.p.x, f.p.z)).toBeLessThan(LIMIT.radius + 1); expect(out.has('borde')).toBe(true); expect(f.report).toContain('')
  })
  it('es estable con cuadros lentos', () => { const f = start(); fly(f, 60, { x: 1, z: -.4 }, () => { expect(Number.isFinite(f.p.x + f.p.y + f.p.z)).toBe(true) }, .25); expect(f.height).toBeLessThan(24.1) })
})
