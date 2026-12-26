/**
 * Posición y orientación de cada astro para una fecha.
 * - Planetas, Luna y lunas galileanas: astronomy-engine (VSOP87 truncada, ELP y teoría L1.2).
 * - Demás lunas: elementos medios ajustados a JPL Horizons (tools/fit_moons.py).
 * - Rotación: polos y meridianos de la IAU; las lunas regulares, en rotación síncrona.
 *
 * Marco de salida: km, ejes de three.js (x al equinoccio J2000, y al polo norte de la eclíptica).
 */
import {
  Body, GeoMoon, HelioVector, InverseRotation, JupiterMoons, MakeTime, RotateVector, RotationAxis, Rotation_EQJ_EQD, SiderealTime, Vector as AVector,
  type AstroTime,
} from 'astronomy-engine'
import { Matrix4, Quaternion, Vector3 } from 'three'
import elements from './moon-elements.json'

export const AU = 149597870.7
const RAD = Math.PI / 180
const CE = Math.cos(23.4392911 * RAD), SE = Math.sin(23.4392911 * RAD)
const J2000_MS = Date.UTC(2000, 0, 1, 12)

/** Ecuatorial J2000 → ejes del mundo. */
export function eqToWorld(x: number, y: number, z: number, out = new Vector3()) {
  return out.set(x, -SE * y + CE * z, -(CE * y + SE * z))
}
export const daysJ2000 = (ms: number) => (ms - J2000_MS) / 86400000

interface MoonElements { pole: number[]; a: number; e: number; i: number; L: number; n: number; w: number; wd: number; O: number; Od: number; acc: number }
const EL = elements as Record<string, MoonElements>
const GALILEAN = { io: 'io', europa: 'europa', ganymede: 'ganymede', callisto: 'callisto' } as const
const PLANET: Record<string, Body> = {
  mercury: Body.Mercury, venus: Body.Venus, earth: Body.Earth, mars: Body.Mars, jupiter: Body.Jupiter,
  saturn: Body.Saturn, uranus: Body.Uranus, neptune: Body.Neptune, pluto: Body.Pluto,
}
// Ceres: elementos osculadores de JPL SBDB, época JD 2461200.5
const CERES = { a: 2.766 * AU, e: 0.0797, i: 10.59, O: 80.25, w: 73.29, M: 274.42, epoch: 2461200.5 - 2451545, n: 0.9856076686 / 2.766 ** 1.5 }

/** Posición kepleriana en el plano de referencia del elemento (ángulos en radianes). */
function kepler(a: number, e: number, M: number, w: number, O: number, i: number): [number, number, number] {
  M %= 2 * Math.PI
  let E = M + e * Math.sin(M)
  for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E))
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E)
  const cw = Math.cos(w), sw = Math.sin(w), co = Math.cos(O), so = Math.sin(O), ci = Math.cos(i), si = Math.sin(i)
  return [(co * cw - so * sw * ci) * x - (co * sw + so * cw * ci) * y, (so * cw + co * sw * ci) * x + (co * cw * ci - so * sw) * y, sw * si * x + cw * si * y]
}

let cached: { ut: number; moons: ReturnType<typeof JupiterMoons> } | null = null
function jupiterMoons(t: AstroTime) {
  if (cached?.ut !== t.ut) cached = { ut: t.ut, moons: JupiterMoons(t) }
  return cached.moons
}

/** Posición relativa al padre (el Sol para los planetas). */
export function localPosition(id: string, t: AstroTime, out: Vector3): Vector3 {
  if (id === 'sun') return out.set(0, 0, 0)
  if (id === 'moon') { const v = GeoMoon(t); return eqToWorld(v.x, v.y, v.z, out).multiplyScalar(AU) }
  if (id in PLANET) { const v = HelioVector(PLANET[id], t); return eqToWorld(v.x, v.y, v.z, out).multiplyScalar(AU) }
  if (id in GALILEAN) { const v = jupiterMoons(t)[id as keyof typeof GALILEAN]; return eqToWorld(v.x, v.y, v.z, out).multiplyScalar(AU) }
  if (id === 'ceres') {
    const c = CERES, p = kepler(c.a, c.e, (c.M + c.n * (t.tt - c.epoch)) * RAD, c.w * RAD, c.O * RAD, c.i * RAD)
    return out.set(p[0], p[2], -p[1])
  }
  const m = EL[id], d = t.tt
  const L = (m.L + m.n * d + m.acc * d * d) * RAD, pi = (m.w + m.wd * d) * RAD, O = (m.O + m.Od * d) * RAD
  const [x, y, z] = kepler(m.a, m.e, L - pi, pi - O, O, m.i * RAD)
  const ra = m.pole[0] * RAD, de = m.pole[1] * RAD, cr = Math.cos(ra), sr = Math.sin(ra), cd = Math.cos(de), sd = Math.sin(de)
  // Base del plano de Laplace: X en el nodo sobre el ecuador ICRF, Z en el polo
  return eqToWorld(-sr * x - sd * cr * y + cd * cr * z, cr * x - sd * sr * y + cd * sr * z, cd * y + sd * z, out)
}

const _m = new Matrix4(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3()

/** Eje local y = polo norte; x = meridiano cero; -z = 90° este. */
function fromPole(north: Vector3, spinDeg: number, nodeRef: Vector3, out: Quaternion) {
  _y.crossVectors(north, nodeRef)
  const w = spinDeg * RAD
  _x.copy(nodeRef).multiplyScalar(Math.cos(w)).addScaledVector(_y, Math.sin(w))
  _z.crossVectors(_x, north)
  return out.setFromRotationMatrix(_m.makeBasis(_x, north, _z))
}
const _north = new Vector3(), _node = new Vector3()

export function orientation(id: string, t: AstroTime, local: Vector3, out: Quaternion): Quaternion {
  if (id === 'earth') {     // precesión, nutación y tiempo sidéreo aparente
    const r = InverseRotation(Rotation_EQJ_EQD(t)), g = SiderealTime(t) * 15 * RAD
    const n = RotateVector(r, new AVector(0, 0, 1, t)), x = RotateVector(r, new AVector(Math.cos(g), Math.sin(g), 0, t))
    return fromPole(eqToWorld(n.x, n.y, n.z, _north), 0, eqToWorld(x.x, x.y, x.z, _node), out)
  }
  const body = id === 'sun' ? Body.Sun : id === 'moon' ? Body.Moon : PLANET[id]
  if (body) {
    const a = RotationAxis(body, t), ra = a.ra * 15 * RAD
    eqToWorld(a.north.x, a.north.y, a.north.z, _north).normalize()
    eqToWorld(-Math.sin(ra), Math.cos(ra), 0, _node).normalize()
    return fromPole(_north, a.spin, _node, out)
  }
  if (id === 'ceres') {
    const ra = 291.418 * RAD, de = 66.764 * RAD
    eqToWorld(Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de), _north)
    eqToWorld(-Math.sin(ra), Math.cos(ra), 0, _node)
    return fromPole(_north, 170.65 + 952.1532 * t.tt, _node, out)
  }
  // Rotación síncrona: el meridiano cero mira siempre al planeta
  _x.copy(local).negate().normalize()
  orbitNormal(id, t, _north)
  _z.crossVectors(_x, _north).normalize()
  _north.crossVectors(_z, _x)
  return out.setFromRotationMatrix(_m.makeBasis(_x, _north, _z))
}

const _p1 = new Vector3(), _p2 = new Vector3()
/** Normal de la órbita alrededor del padre, en el sentido del movimiento. */
export function orbitNormal(id: string, t: AstroTime, out: Vector3): Vector3 {
  const step = period(id) / 5
  localPosition(id, t, _p1)
  localPosition(id, t.AddDays(step), _p2)
  return out.crossVectors(_p1, _p2).normalize()
}

const PERIOD: Record<string, number> = {
  mercury: 87.969, venus: 224.701, earth: 365.256, mars: 686.98, jupiter: 4332.59, saturn: 10759.22, uranus: 30688.5, neptune: 60182, pluto: 90560,
  ceres: 1680.2, moon: 27.3217, io: 1.769138, europa: 3.551181, ganymede: 7.154553, callisto: 16.689017,
}
/** Periodo orbital sidéreo en días. */
export const period = (id: string) => PERIOD[id] ?? 360 / Math.abs(EL[id].n)
export const timeOf = (ms: number) => MakeTime(new Date(ms))
