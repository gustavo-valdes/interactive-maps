import { describe, expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { MakeTime } from 'astronomy-engine'
import ref from './horizons.json'
import { localPosition, orientation, period } from '../src/scenarios/solar/ephemeris'

// Tolerancia angular (grados) respecto de JPL Horizons entre 1900 y 2050
const LIMIT: Record<string, number> = { phobos: 1.5, tethys: 3, miranda: 3, ceres: 25 }
const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']
const at = (jdTdb: number) => { const t = MakeTime(jdTdb - 2451545); return MakeTime(t.ut - (t.tt - t.ut)) }

describe('posiciones frente a JPL Horizons', () => {
  for (const [id, rows] of Object.entries(ref.km as Record<string, number[][]>)) it(id, () => {
    const err = rows.map((r, i) => {
      const p = localPosition(id, at(ref.jd_tdb[i]), new Vector3()), q = new Vector3(r[0], r[2], -r[1])
      return { deg: p.angleTo(q) * 57.29578, rel: Math.abs(p.length() / q.length() - 1) }
    })
    console.log(id.padEnd(10), err.map(e => e.deg.toFixed(3) + '°').join('  '))
    for (const e of err) {
      expect(e.deg).toBeLessThan(LIMIT[id] ?? (PLANETS.includes(id) || id === 'moon' ? 0.05 : 0.6))
      expect(e.rel).toBeLessThan(id === 'ceres' ? 0.06 : 0.01)
    }
  })
})

describe('orientación', () => {
  const facing = (id: string, ms: number, dir: Vector3) => {
    const t = MakeTime(new Date(ms)), l = localPosition(id, t, new Vector3())
    const v = dir.clone().applyQuaternion(orientation(id, t, l, new Quaternion()).invert()).normalize()
    return { lat: Math.asin(v.y) * 57.29578, lon: Math.atan2(-v.z, v.x) * 57.29578 }
  }
  it('la Tierra muestra al Sol el subpunto solar correcto', () => {
    // Solsticio de junio de 2026, 12:00 UT: declinación +23,44°, longitud cercana a 0° (ecuación del tiempo ≈ -2 min)
    const ms = Date.UTC(2026, 5, 21, 12), sun = localPosition('earth', MakeTime(new Date(ms)), new Vector3()).negate()
    const s = facing('earth', ms, sun)
    expect(s.lat).toBeCloseTo(23.44, 1); expect(Math.abs(s.lon - 0.46)).toBeLessThan(0.3)
  })
  it('la Luna y las lunas síncronas muestran siempre la misma cara', () => {
    for (const id of ['moon', 'io', 'titan', 'triton', 'charon', 'miranda']) for (let k = 0; k < 6; k++) {
      const ms = Date.UTC(2026, 0, 1) + k * period(id) * 0.37 * 864e5
      const f = facing(id, ms, localPosition(id, MakeTime(new Date(ms)), new Vector3()).negate())
      expect(Math.hypot(f.lat, f.lon)).toBeLessThan(11)      // libración lunar máxima ≈ 10°
    }
  })
})
