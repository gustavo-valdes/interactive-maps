import { describe, expect, it } from 'vitest'
import { Flight, LIMIT, type Ground } from '../src/scenarios/solar/surface/heli'

const fly = (f: Flight, sec: number, s: { x?: number; z?: number; lift?: number }, each = () => {}, dt = 1 / 60) => { const out = new Set<string>(); for (let t = 0; t < sec; t += dt) { out.add(f.step(dt, { x: 0, z: 0, lift: 0, ...s })); each() } return out }
const start = (height = (_x: number, _z: number) => 0, more: Partial<Ground> = {}) => { const f = new Flight({ height, ...more }); f.p.y = height(0, 0); fly(f, 4, { lift: 1 }); return f }

describe('helicóptero', () => {
  it('los rotores aceleran antes de despegar', () => { const f = new Flight({ height: () => 0 }); fly(f, 1, { lift: 1 }); expect(f.up).toBe(false); fly(f, 2, { lift: 1 }); expect(f.up).toBe(true); expect(f.height).toBeGreaterThan(.5) })
  it('no supera la altura, la rapidez ni la aceleración máximas', () => {
    const f = start(); let v = 0, a = 0; fly(f, 40, { x: 1, z: 1, lift: 1 }, () => { v = Math.max(v, Math.hypot(f.v.x, f.v.z)); a = Math.max(a, Math.hypot(f.a.x, f.a.z)) })
    expect(f.log.top).toBeGreaterThan(LIMIT.height - 1); expect(f.log.top).toBeLessThan(LIMIT.height + .1); expect(v).toBeGreaterThan(LIMIT.speed - .2); expect(v).toBeLessThan(LIMIT.speed + .01); expect(a).toBeLessThanOrEqual(LIMIT.pull + 1e-6)
  })
  it('sin mando se detiene y conserva la altura', () => { const f = start(); fly(f, 10, { x: 1 }); const h = f.height; fly(f, 14, {}); expect(Math.hypot(f.v.x, f.v.z)).toBeLessThan(.05); expect(f.height).toBeCloseTo(h, 0) })
  it('aterriza con suavidad e informa', () => { const f = start(); fly(f, 10, { x: 1, lift: 1 }); fly(f, 9, {}); expect(fly(f, 60, { lift: -1 }).has('toca')).toBe(true); expect(f.up).toBe(false); expect(f.height).toBeLessThan(1e-6); expect(f.touch).toBeLessThan(1.2); expect(f.report).toMatch(/^Aterrizaste: \d+ m recorridos en/) })
  it('no atraviesa una ladera ni sale de la zona', () => {
    const f = start(x => Math.max(0, x - 30) * .6); let low = 9; const out = fly(f, 200, { x: 1 }, () => { low = Math.min(low, f.height) }); expect(low).toBeGreaterThan(.3); expect(Math.hypot(f.p.x, f.p.z)).toBeLessThan(LIMIT.radius + 1); expect(out.has('borde')).toBe(true)
  })
  it('sube por un acantilado sin atravesarlo ni posarse', () => {
    const f = start(x => Math.max(0, Math.min(90, (x - 200) * 3))); let low = 9; const out = fly(f, 60, { x: 1 }, () => { low = Math.min(low, f.height) }); expect(low).toBeGreaterThan(.1); expect(out.has('toca')).toBe(false); expect(f.p.x).toBeGreaterThan(260)
  })
  it('sin suelo solo se posa en la plataforma y puede volver a ella', () => {
    const height = (x: number, z: number) => { const r = Math.hypot(x, z) - 30; return r < -.6 ? 0 : r < 1.6 ? 1.5 : Math.max(-LIMIT.drop, 1.5 - (r - 1.6) * .7) }, f = start(height, { deck: true, solid: (x, z) => Math.hypot(x, z) < 29.4 })
    fly(f, 40, { x: 1 }); const out = fly(f, 110, { lift: -1 }); expect(out.has('toca')).toBe(false); expect(f.up).toBe(true); expect(f.p.y).toBeLessThan(-440); expect(f.live).toMatch(/^4\d\d m bajo la plataforma/)
    for (let i = 0; i < 60 * 200 && f.up; i++) f.step(1 / 60, f.auto()); expect(f.up).toBe(false); expect(f.p.y).toBe(0); expect(f.away).toBeLessThan(3)
  })
  it('rodea los obstáculos', () => { const f = start(undefined, { posts: [{ x: 40, z: .2, r: 3.6, h: 4.4 }] }); fly(f, 3, { lift: -1 }); let near = 99; f.p.y = 3; fly(f, 12, { x: .5 }, () => { if (f.p.y < 4.4) near = Math.min(near, Math.hypot(f.p.x - 40, f.p.z - .2)) }); expect(near).toBeGreaterThan(3.59) })
  it('es estable con cuadros lentos', () => { const f = start(); fly(f, 60, { x: 1, z: -.4 }, () => { expect(Number.isFinite(f.p.x + f.p.y + f.p.z)).toBe(true) }, .25); expect(f.height).toBeLessThan(LIMIT.height + .1) })
})
