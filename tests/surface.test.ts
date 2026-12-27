import { Quaternion, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
vi.stubGlobal('matchMedia', () => ({ matches: false }))
const { findSun, siteFrame, sunElevation } = await import('../src/scenarios/solar/surface')
const { SITES, sitesOf } = await import('../src/scenarios/solar/surface/sites')
const { SkyLight } = await import('../src/scenarios/solar/surface/skylight')
const { Gyro, heading } = await import('../src/core/gyro')
const { BY_ID } = await import('../src/scenarios/solar/bodies')
const up = (id: string) => new Vector3(0, 1, 0).applyQuaternion(siteFrame(SITES[id].lat, SITES[id].lon, 1, 0).quat)
const elev = (id: string) => (ms: number) => sunElevation(id, BY_ID[id].parent, up(id), ms)

describe('marco del lugar de aterrizaje', () => {
  it('usa este, vertical y sur en un marco dextrógiro', () => {
    const { quat, pos } = siteFrame(0, 0, 100, 0), v = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(quat)
    expect(pos.distanceTo(new Vector3(100, 0, 0))).toBeLessThan(1e-9)
    expect(v(0, 1, 0).x).toBeCloseTo(1); expect(v(1, 0, 0).z).toBeCloseTo(-1); expect(v(0, 0, -1).y).toBeCloseTo(1)
  })
  it('ubica el punto sobre el elipsoide', () => {
    const { pos } = siteFrame(-36, 40, 60268, .09796), b = 60268 * (1 - .09796)
    expect((pos.x ** 2 + pos.z ** 2) / 60268 ** 2 + pos.y ** 2 / b ** 2).toBeCloseTo(1, 10)
  })
})
describe('altura del Sol', () => {
  // Referencia: mediodía solar en San Pedro de Atacama en el solsticio de diciembre; el Sol culmina a 90 − |22,93 − 23,44| grados
  it('coincide con la culminación en Atacama', () => {
    const f = elev('earth'), r = findSun(f, Date.UTC(2026, 11, 21, 4), 1, 1.57, 0), h = new Date(r.ms).getUTCHours() + new Date(r.ms).getUTCMinutes() / 60
    expect(f(r.ms) * 57.2958).toBeGreaterThan(88.8); expect(h).toBeGreaterThan(16.2); expect(h).toBeLessThan(16.8)
  })
  // Referencia histórica: el Sol estaba unos 11° sobre el horizonte oriental cuando descendió el Apolo 11
  it('reproduce la mañana lunar del Apolo 11', () => {
    const f = elev('moon'), t = Date.UTC(1969, 6, 20, 20, 17, 40), e = f(t) * 57.2958
    expect(e).toBeGreaterThan(9.8); expect(e).toBeLessThan(11.6); expect(f(t + 864e5)).toBeGreaterThan(f(t))
  })
  it('encuentra amanecer y atardecer en cada planeta', () => {
    for (const [id, d] of [['mercury', 176], ['venus', 116.8], ['moon', 29.53], ['mars', 1.0275], ['jupiter', .4136], ['saturn', .4441], ['neptune', .6713]] as const) {
      const f = elev(id), t = Date.UTC(2027, 0, 1), a = findSun(f, t, d, .05, 1), b = findSun(f, t, d, .05, -1)
      expect(a.found && b.found, id).toBe(true); expect(f(a.ms)).toBeCloseTo(.05, 2); expect(f(a.ms + 60000 * d)).toBeGreaterThan(f(a.ms)); expect(f(b.ms + 60000 * d)).toBeLessThan(f(b.ms))
    }
  })
  it('en el casquete norte de Urano el Sol no se pone', () => { const f = elev('uranus'), t = Date.UTC(2027, 0, 1), n = findSun(f, t, .7183, -1.57, 0); expect(f(n.ms)).toBeGreaterThan(0); expect(findSun(f, t, .7183, .03, -1).found).toBe(false) })
})
describe('luz del cielo', () => {
  const sum = (l: InstanceType<typeof SkyLight>) => l.sun.clone()
  it('la Tierra tiene cielo azul de día y luz rojiza al ponerse el Sol', () => {
    const l = new SkyLight(SITES.earth.air, 6378); l.update(.7); expect(l.ambient.z).toBeGreaterThan(l.ambient.x * 1.5); const day = sum(l); l.update(.03); expect(l.sun.x / l.sun.z).toBeGreaterThan(3 * day.x / day.z)
    for (const v of [l.ambient.x, l.ambient.y, l.horizon.x]) expect(Number.isFinite(v)).toBe(true)
  })
  it('sin aire no hay luz difusa y la noche es oscura', () => { const l = new SkyLight(null, 1737); l.update(.5); expect(l.sun.x).toBeCloseTo(Math.PI); l.update(-.1); expect(l.sun.x).toBe(0) })
})
describe('giroscopio en tierra', () => {
  it('calcula el rumbo del equipo', () => { for (const a of [-2, 0, .7, 3]) expect(Math.cos(heading(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a)) - a)).toBeCloseTo(1); void Gyro })
})

describe('lugares nuevos', () => {
  const at = (id: string, ms: number) => { const s = SITES[id]; return sunElevation(s.body!, BY_ID[s.body!].parent, new Vector3(0, 1, 0).applyQuaternion(siteFrame(s.lat, s.lon, 1, 0).quat), ms) * 57.2958 }
  it('cada lugar pertenece a un astro existente y explica qué es real y cómo suena', () => {
    const all = Object.values(SITES); expect(all.length).toBe(16); expect(new Set(all.map(s => s.short)).size).toBe(16)
    for (const s of all) { expect(BY_ID[s.body!], s.id).toBeTruthy(); expect(sitesOf(s.body!)).toContain(s); expect(s.real.length).toBeGreaterThan(40); expect(s.sound.note.length).toBeGreaterThan(20) }
    expect(sitesOf('earth').map(s => s.id)).toEqual(['earth', 'baker', 'topkapi']); expect(sitesOf('mars').map(s => s.id)).toEqual(['mars', 'jezero'])
  })
  it('solo suena el viento donde hay aire', () => { for (const s of Object.values(SITES)) { if (!s.sound.air) expect(s.sound.wind, s.id).toBeUndefined(); if (s.body === 'moon' || s.body === 'mercury') expect(s.sound.air).toBe(0) } })
  // Referencia: en el río Baker (47,1° sur) el Sol culmina a 90 − (47,12 − 23,44) grados en el solsticio de diciembre
  it('reproduce la culminación del Sol en el río Baker', () => { let m = -90; for (let h = 0; h < 24; h += .1) m = Math.max(m, at('baker', Date.UTC(2026, 11, 21, h))); expect(m).toBeGreaterThan(66.0); expect(m).toBeLessThan(66.6) })
  // En el polo sur de Encélado el Sol nunca sube más que la suma de la colatitud del lugar y la latitud subsolar (27° como máximo)
  it('mantiene bajo el Sol en el polo sur de Encélado', () => { let m = -90; for (let h = 0; h < 34; h++) m = Math.max(m, at('enceladus', Date.UTC(2026, 11, 26, h))); expect(m).toBeGreaterThan(5); expect(m).toBeLessThan(36.4) })
})
