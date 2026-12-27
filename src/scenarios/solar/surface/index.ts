import { Color, Group, Matrix3, Matrix4, Quaternion, Vector2, Vector3, type IUniform, type Mesh } from 'three'
import type { SolarScenario } from '../index'
import type { BodyView } from '../body'
import { localPosition, orientation, timeOf } from '../ephemeris'
import { BLACK } from '../textures'
import { dateText } from '../format'
import { cloudSea, cloudTexture, Lightning } from './clouds'
import { Panorama } from './panorama'
import { apollo, DECK, platform, venera } from './props'
import { plumes, type Plume } from './plumes'
import { SITES, sitesOf, type Site } from './sites'
import { Heli, LIMIT } from './heli'
import { climbable, Rover, TOP, type Rock } from './rover'
import { Toss } from './toss'
import { heading } from '../../../core/gyro'
import { skyDome } from './skydome'
import { E0, SkyLight } from './skylight'
import { pupil } from './bounce'
import { Istanbul } from './istanbul'
import { lights, Terrain } from './terrain'
import { waterMaterial, waterMesh, waterSurface, waveTile } from './water'

export { SITES, sitesOf, type Site } from './sites'
/** Altura de los ojos; radio que se explora a pie, desde la llegada o desde el rover, y radio para conducir. */
export const EYE = 1.7, RADIUS = 150, RANGE = 700                                          // m
/** Días terrestres entre dos mediodías. */
const DAY: Record<string, number> = { mercury: 176, venus: 116.8, earth: 1, moon: 29.53, mars: 1.0275, jupiter: .4136, saturn: .4441, uranus: .7183, neptune: .6713, io: 1.769, enceladus: 1.370, titan: 15.945, pluto: 6.387 }
export type Moment = 'amanecer' | 'mediodía' | 'atardecer' | 'noche'
export type Phase = 'no' | 'viaje' | 'espera' | 'descenso' | 'suelo' | 'ascenso'
const clamp01 = (x: number) => Math.min(1, Math.max(0, x)), smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)

/** Punto de la superficie del elipsoide (km) y giro del marco local: x este, y arriba, z sur. */
export function siteFrame(lat: number, lon: number, R: number, f: number) {
  const φ = lat * Math.PI / 180, λ = lon * Math.PI / 180, b = R * (1 - f), up = new Vector3(Math.cos(φ) * Math.cos(λ), Math.sin(φ), -Math.cos(φ) * Math.sin(λ))
  const pos = new Vector3(up.x * R * R, up.y * b * b, up.z * R * R).divideScalar(Math.sqrt(R * R * (up.x ** 2 + up.z ** 2) + b * b * up.y ** 2))
  const east = new Vector3(-Math.sin(λ), 0, -Math.cos(λ)), south = new Vector3().crossVectors(east, up)
  return { pos, quat: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(east, up, south)) }
}
/** Elevación del Sol (radianes) sobre el lugar en una fecha. */
export function sunElevation(id: string, parent: string | undefined, up: Vector3, ms: number) {
  const t = timeOf(ms), l = localPosition(id, t, new Vector3()), q = orientation(id, t, l, new Quaternion()), p = l.clone(); if (parent) p.add(localPosition(parent, t, new Vector3()))
  return Math.asin(-up.clone().applyQuaternion(q).dot(p.normalize()))
}
/** Próxima fecha en que el Sol cruza la elevación pedida subiendo (+1) o bajando (−1); si no la cruza, el extremo del día. */
export function findSun(f: (ms: number) => number, from: number, day: number, target: number, way: 1 | -1 | 0) {
  const n = 160, step = day * 1.04 * 864e5 / n; let a = f(from), best = from, top = a * (way || Math.sign(target))
  for (let i = 1; i <= n; i++) {
    const t = from + i * step, b = f(t), s = b * (way || Math.sign(target)); if (way === 0 ? s > top : false) { top = s; best = t }
    if (way && (a - target) * way < 0 && (b - target) * way >= 0) { let lo = t - step, hi = t; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if ((f(m) - target) * way < 0) lo = m; else hi = m } return { ms: hi, found: true } }
    a = b
  }
  return { ms: best, found: way === 0 }
}

/** Entorno de un sitio: relieve o nubes, cielo, luces y objetos. */
class World {
  root = new Group(); u: Record<string, IUniform>; light: SkyLight; terrain?: Terrain; dome?: Mesh; sea?: Mesh; pan?: Panorama; storm?: Lightning; lamps: ReturnType<typeof lights>
  ready = false; told = false; progress = 0; failed = false; blocks: Rock[] = []; toss: Toss | null = null; heli: Heli | null = null; rover: Rover | null = null; town: Istanbul | null = null
  constructor(public site: Site, public b: BodyView, private mobile: boolean) {
    const a = site.air, k = (i: number) => a ? a.br[i] + (a.ab?.[i] ?? 0) + a.be[i] : 0
    this.light = new SkyLight(a, b.data.R)
    this.u = {
      uSite: { value: new Matrix3() }, uEye: { value: new Vector3() }, uFade: { value: 0 }, uEdge: { value: 1 }, uNearer: { value: 1 }, uE: { value: site.ev }, uT: { value: 0 }, uDome: { value: 0 },
      uSunL: { value: new Vector3(0, 1, 0) }, uSunC: { value: new Vector3() }, uAmbC: { value: new Vector3() }, uG: { value: new Vector3(...(a?.g ?? [0, 0, 0])) }, uFog: { value: new Vector3(k(0), k(1), k(2)) },
      tSkyR: { value: this.light.lutR }, tSkyM: { value: this.light.lutM }, tCloud: { value: BLACK }, uCirrus: { value: site.clouds?.cirrus ?? 0 }, uCirrusC: { value: new Vector3(...(site.clouds?.cirrusColor ?? [1, 1, 1])) },
    }
    this.lamps = lights(mobile, !!site.town); this.root.add(this.lamps.sun, this.lamps.sun.target); this.root.visible = false
  }
  readonly fog0 = new Vector3()
  async load(s: SolarScenario) {
    const { site, b, u } = this, id = site.id!, self = this; this.fog0.copy(u.uFog.value)
    // El rover se descarga en paralelo. Si falla, el lugar funciona igual
    const car: Rover = new Rover({ height: (x, z) => this.ground(x, z), depth: (x, z) => this.depth(x, z), g: b.data.gm / b.data.R ** 2 * 1000, radius: site.clouds ? DECK - 2 : site.zone ?? RANGE, get rocks() { return self.terrain?.rocks ?? [] }, get blocks() { const l = self.blocks.filter(o => !car.blocks.includes(o)), p = car.drive.p; return self.town ? [...l, ...self.town.solids.circles(p.x, p.z, 8, p.y)] : l } })
    const model = car.load(u, !!site.air || !!site.clouds, this.mobile).then(() => true, e => { console.warn('Rover:', e); return false })
    const wing: Heli = new Heli({ height: (x, z) => this.floor(x, z), solid: (x, z) => this.solid(x, z), deck: !!site.clouds, get posts() { const p = site.prop ? [{ x: 0, z: 0, r: site.prop === 'apolo' ? 3.6 : 2, h: site.prop === 'apolo' ? 4.4 : 3 }] : []; if (self.rover) { const q = self.rover.drive.p; p.push({ x: q.x, z: q.z, r: 2.3, h: 2.6 }) } return p } })
    const craft = wing.load(u, !!site.air || !!site.clouds).then(() => true, e => { console.warn('Helicóptero:', e); return false })
    if (site.clouds) {
      const t = await cloudTexture(); u.tCloud.value = t; this.progress = .6
      this.sea = cloudSea(u, site.clouds, b.data.R, this.mobile); this.pan = await Panorama.create(u, this.mobile); this.root.add(this.sea, platform(u), this.pan.mesh); if (site.clouds.storm) this.storm = new Lightning()
    } else {
      const clear: [number, number, number][] = [[site.start[0], site.start[1], 2.4]], tile = site.water || site.plumes ? waveTile() : null; if (tile) this.tile = tile; if (site.prop) { const r = site.prop === 'apolo' ? 6 : 1.9; clear.push([0, 0, r]); this.blocks.push({ x: 0, z: 0, r: site.prop === 'apolo' ? 3 : 1.35 }) }
      if (site.heli) clear.push([site.heli[0], site.heli[1], 1.3])
      const town = site.town ? new Istanbul(u, this.mobile, SEA) : null; if (town) await town.plans()
      this.terrain = new Terrain(site.ground!, b.data.R, u, !!site.air, this.mobile, !!site.water, town && ((x, z, h) => town.level(x, z, h))); this.root.add(this.terrain.group)
      await this.terrain.load(id, clear, f => { this.progress = f * (town ? .4 : .86) }); if (town) { const v = this.terrain.river!; await town.load((x, z) => this.height(x, z), (x, z) => v.at(x, z).sd, f => { this.progress = .4 + f * .46 }); this.town = town; this.root.add(town.group); this.blocks.push(...town.trunks) } this.blocks.push(...this.terrain.rocks.filter(r => r.r > .3))
      if (site.water && tile) { const v = this.terrain.river!, g = await waterMesh(v, (x, z) => this.height(x, z), b.data.R, this.mobile); this.root.add(waterSurface(g, waterMaterial(site.water, u, tile, site.ground!.files.includes('c'), !!site.air))) }
      if (site.plumes && tile) { const p: Plume[] = site.plumes.list.map(([x, z, w, h, a]) => ({ x, y: this.height(x, z) - (site.plumes!.jet ? 14 : 1), z, w, h, a })); this.root.add(plumes(p, u, tile, site.plumes.jet, !!site.air)) }
      if (site.prop) { const o = site.prop === 'apolo' ? await apollo(u) : venera(u); o.position.y = this.height(0, 0) + (site.prop === 'apolo' ? -.06 : -.05); o.rotation.y = site.prop === 'apolo' ? .3 : .6; this.root.add(o) }
      const eye = s.landing.eye; this.toss = new Toss({ site, g: b.data.gm / b.data.R ** 2 * 1000, eye, root: this.root, u, blocks: this.blocks, pebbles: this.terrain.pebbles, height: (x, z) => self.ground(x, z), depth: (x, z) => self.depth(x, z), wall: this.town ? (x, y, z, r) => self.town!.solids.touch(x, y, z, r) : undefined }, s.sound)
      this.toss.onMessage = t => { s.hud.notice(t); s.panel.toast(t) }; this.toss.onState = () => { s.hud.sync(); if (this.toss!.dropping) s.panel.veil(true); s.panel.draw() }
    }
    const flies = await craft, perch = () => { this.perch(wing); this.heli = wing; this.blocks.push(wing.block); this.root.add(wing.root) }; if (flies && site.heli) perch()
    if (await model) { this.park(car); this.rover = car; this.blocks.push(...car.blocks); this.root.add(car.root) }
    if (flies && !site.heli) perch()
    if (site.air) { this.dome = skyDome(u, !!site.clouds, !!site.air.cover, !!site.town); this.root.add(this.dome) }
    s.ctx.renderer.shadowMap.enabled = true; this.progress = .95; this.root.visible = true
    await s.ctx.renderer.compileAsync(this.root, s.ctx.camera, s.ctx.scene).catch(() => {})
    this.root.visible = false; this.progress = 1; this.ready = true
  }
  /** Estaciona el rover a la vista de quien llega (mejor a la izquierda: la ficha tapa la derecha), donde el suelo sea parejo y esté despejado. */
  private park(car: Rover) {
    const { site } = this, h = -site.heading * Math.PI / 180, at = (a: number, d: number) => [this.home[0] - Math.sin(h + a) * d, this.home[1] - Math.cos(h + a) * d]
    if (site.clouds) { const a = h - .32, d = DECK - 6; car.put(-Math.sin(a) * d, -Math.cos(a) * d, a - Math.PI / 2 - .6); return }
    let best = Infinity, x = 0, z = 0, yaw = 0; const all = [...new Set([...this.blocks, ...this.terrain!.rocks, ...this.walls()])], hard = all.filter(o => !climbable(o))
    for (const d of [8.5, 7.5, 10, 12, 15, 19, 24]) for (const q of [.44, .32, .22, -.24, .52, -.44, .62, -.62, .8, -.8, 1.1, -1.1, 1.5, -1.5, 2.1, -2.1, 3.1]) {
      const [X, Z] = at(q, d), e = 1.6, s = Math.hypot(this.ground(X + e, Z) - this.ground(X - e, Z), this.ground(X, Z + e) - this.ground(X, Z - e)) / (2 * e); let c = s * 9 + Math.max(0, Math.abs(q) - .62) * 5 + (q < 0 ? .9 : 0) + (Math.abs(q) < .4 ? .3 : 0) + Math.abs(d - 8.5) * .12
      if (this.depth(X, Z) > -.1 || this.depth(X + 2, Z) > 0 || this.depth(X - 2, Z) > 0 || this.depth(X, Z + 2) > 0 || this.depth(X, Z - 2) > 0) c += 50
      for (const o of all) { const f = Math.hypot(o.x - X, o.z - Z) - o.r; if (f < 2.4) c += (o.h ?? 1) > .15 ? 4 : .3 }
      if (site.prop) { const [a, b] = this.home, t = (X - a) * -a + (Z - b) * -b; if (t / (Math.hypot(X - a, Z - b) * Math.hypot(a, b)) > .92) c += 6 }                // sin tapar la nave histórica
      if (c >= best) continue
      for (const w of [.75, .3, 1.3, -.4]) {                                             // con camino libre por delante
        const a = h - Math.sign(q) * w; let k = c + Math.abs(w - .75) * .4
        for (let m = 2; m < 13; m += 1.5) { const u = X - Math.sin(a) * m, v = Z - Math.cos(a) * m; if (this.depth(u, v) > .1 || Math.abs(this.ground(u, v) - this.ground(X, Z)) > .5 * m) k += 1; if (hard.some(o => Math.hypot(o.x - u, o.z - v) < o.r + 1.4)) k += 1 }
        if (k < best) { best = k; x = X; z = Z; yaw = a }
      }
    }
    car.put(x, z, yaw)
  }
  /** Deja el helicóptero cerca de quien llega, sin tapar el rover ni su camino. */
  private perch(w: Heli) {
    const { site } = this, h = -site.heading * Math.PI / 180, car = this.rover?.drive; if (site.heli) return w.put(site.heli[0], site.heli[1], h + .5)
    if (site.clouds) { const a = h + .30, d = DECK - 5; return w.put(-Math.sin(a) * d, -Math.cos(a) * d, h) }
    let best = Infinity, x = 0, z = 0; const all = [...new Set([...this.blocks, ...this.terrain!.rocks, ...this.walls()])]
    for (const d of [5, 4.3, 5.8, 6.8, 8, 10, 13]) for (const q of [.38, .26, .5, .14, .62, -.12, -.26, .8, -.4, 1.1, -.7, 1.6, -1.2]) {
      const X = this.home[0] - Math.sin(h + q) * d, Z = this.home[1] - Math.cos(h + q) * d, e = .5, s = Math.hypot(this.ground(X + e, Z) - this.ground(X - e, Z), this.ground(X, Z + e) - this.ground(X, Z - e)) / (2 * e)
      let c = s * 8 + Math.max(0, Math.abs(q) - .5) * 5 + (q < 0 ? .8 : 0) + Math.abs(d - 5) * .15; if (this.depth(X, Z) > -.1 || this.depth(X + 1, Z) > 0 || this.depth(X - 1, Z) > 0 || this.depth(X, Z + 1) > 0 || this.depth(X, Z - 1) > 0) c += 50
      for (const o of all) { const f = Math.hypot(o.x - X, o.z - Z) - o.r; if (f < .75) c += (o.h ?? 1) > .06 ? 5 : .2 }
      if (car) { const u = X - car.p.x, v = Z - car.p.z, f = -u * Math.sin(car.yaw) - v * Math.cos(car.yaw), l = Math.abs(u * Math.cos(car.yaw) - v * Math.sin(car.yaw)); if (Math.hypot(u, v) < 3.6) c += 20; if (f > 0 && f < 12 && l < 2.2) c += 6 }
      if (c < best) { best = c; x = X; z = Z }
    }
    w.put(x, z, h + .5)
  }
  private walls(): Rock[] { return this.town?.solids.circles(...this.home, 32, this.ground(...this.home)) ?? [] }
  /** Altura mínima de vuelo: el suelo, algo sobre los líquidos y, sin suelo, un embudo que baja desde la baranda de la plataforma. */
  floor(x: number, z: number) {
    if (this.site.clouds) { const r = Math.hypot(x, z) - DECK; return r < -.6 ? 0 : r < 1.6 ? 1.5 : Math.max(-LIMIT.drop, 1.5 - (r - 1.6) * .7) }
    const t = this.town?.top(x, z) ?? -Infinity; if (t > this.ground(x, z)) return t
    return this.ground(x, z) + (this.terrain!.river ? Math.max(0, this.depth(x, z) + .5) : 0)
  }
  solid(x: number, z: number) { if (this.town && this.town.top(x, z) > this.ground(x, z) + .5) return false; return this.site.clouds ? Math.hypot(x, z) < DECK - .6 : !this.terrain!.river || this.depth(x, z) < -.05 }
  /** Punto de llegada. */
  get home(): [number, number] { const { site } = this, a = site.heading * Math.PI / 180; return site.clouds ? [Math.sin(a) * (DECK - 1.1), -Math.cos(a) * (DECK - 1.1)] : site.start }
  height(x: number, z: number) { return this.terrain?.height(x, z) ?? 0 }
  /** Altura del suelo tal como se dibuja; difiere de `height` lejos del punto de llegada. */
  ground(x: number, z: number) { const h = this.terrain?.surface(x, z) ?? 0; return this.town ? Math.max(h, this.town.floor(x, z)) : h }
  /** Profundidad del líquido en un punto, m; negativa en tierra. */
  depth(x: number, z: number) { const v = this.terrain?.river; return v ? v.at(x, z).sd < -3 ? -9 : v.level(x, z) - (x * x + z * z) / (2e3 * this.b.data.R) - this.height(x, z) : -9 }
  private tile: { dispose(): void } | null = null
  dispose() { this.town?.dispose(); this.tile?.dispose(); this.heli?.dispose(); this.rover?.dispose(); this.root.removeFromParent(); this.lamps.sky.removeFromParent(); this.lamps.sun.dispose(); this.terrain?.dispose(); this.pan?.dispose(); this.light.dispose(); this.root.traverse(o => { const m = o as Mesh; if (m.geometry) { m.geometry.dispose(); (m.material as { dispose(): void }).dispose() } }); if (this.u.tCloud.value !== BLACK) this.u.tCloud.value.dispose() }
}

/** Aterrizaje, exploración a pie y despegue, sin pantallas intermedias. */
export class Landing {
  phase: Phase = 'no'; body: BodyView | null = null; site: Site | null = null
  /** Altura sobre el punto de aterrizaje, m. */
  alt = Infinity; elevation = 0
  yaw = 0; pitch = 0; eye = new Vector3()
  private w: World | null = null; private frame = siteFrame(0, 0, 1, 0); private Sq = new Quaternion()
  private t = 0; private p0 = new Vector3(); private q0 = new Quaternion(); private vy = 0; private air = false; private warned = false
  private sweep: { a: number; b: number; t: number } | null = null; private then: (() => void) | null = null; private ground = 0; private seen = 1; private base = 0; private tick = 0; private told = -1e9; private note = ''
  constructor(private s: SolarScenario) {}

  get active() { return this.phase !== 'no' && this.phase !== 'viaje' }
  get landed() { return this.phase === 'suelo' }
  get river() { return this.w?.terrain?.river ?? null }
  get heli() { return this.landed ? this.w?.heli ?? null : null }
  get piloting() { return !!this.heli?.piloting }
  get rover() { return this.landed ? this.w?.rover ?? null : null }
  get driving() { return !!this.rover?.driving }
  /** Al mando de un vehículo. */
  get busy() { return this.piloting || this.driving }
  get toss() { return this.landed && !this.busy ? this.w?.toss ?? null : null }
  get airborne() { return this.air }
  /** Profundidad del líquido bajo los pies, m. */
  depth() { return this.w?.depth(this.eye.x, this.eye.z) ?? -9 }
  /** Giro de la vista en el marco del lugar, para ubicar los sonidos. */
  heading() { const f = this.forward(); return Math.atan2(-f.x, -f.z) }
  /** Cerca del suelo se ocultan las guías pensadas para el espacio. */
  get low() { return this.active && this.alt < 2e5 }
  get status() { const k = (this.w?.progress ?? 0) * (this.w?.pan && !this.w.pan.done ? .9 : 1); return this.phase === 'espera' ? this.w?.failed ? 'Descenso cancelado' : `Preparando el descenso: ${Math.round(k * 100)} %` : this.phase === 'descenso' ? 'Descendiendo' : this.phase === 'ascenso' ? 'Despegando' : 'A pie' }
  /** Con cielo diurno solo se rotulan los astros que podrían verse. */
  labels(b: BodyView) { return !this.low || !this.site?.air ? true : !this.site.air.cover && (this.elevation < -.08 || b === this.s.sun || b.angular > .001) }

  // --- acciones ------------------------------------------------------------------
  land(b: BodyView, id?: string) {
    const site = id ? SITES[id] : sitesOf(b.data.id)[0]; if (!site || this.site === site && this.phase !== 'no' && this.phase !== 'ascenso') return
    if (this.active) return this.leave(() => this.land(b, site.id))
    this.prepare(b, site); const f = this.s.flight
    if (f.frame === b && b.dist < b.data.R * 9 && f.mode !== 'viaje') return this.begin()
    this.phase = 'viaje'; f.travel(b); this.s.hud.sync()
  }
  /** Llega a un lugar sin pasar por el espacio: la nave aparece sobre él y baja. */
  visit(id: string) {
    const site = SITES[id], s = this.s, b = s.byId[site.body!]; if (this.phase !== 'no') return this.leave(() => this.visit(id))
    s.tour = null; this.prepare(b, site); s.select(b); b.stream(true); s.flight.place(b, this.above()); this.begin(); this.quick = true; if (this.sweep) this.sweep.t = .9999
  }
  private quick = false
  /** Posición a 700 km sobre el lugar, en la escena. */
  private above() { return this.frame.pos.clone().addScaledVector(this.up, 700).applyQuaternion(this.body!.quat) }
  arrived(b: BodyView) { if (this.phase === 'viaje' && b === this.body) this.begin() }
  private prepare(b: BodyView, site: Site) {
    this.w?.dispose(); this.body = b; this.site = site; const w = this.w = new World(site, b, this.s.ctx.quality.mobile)
    this.frame = siteFrame(site.lat, site.lon, b.data.R, b.data.f); this.s.ctx.scene.add(w.root, w.lamps.sky); w.lamps.sky.visible = false
    w.load(this.s).catch(e => { console.error(e); w.failed = true; if (this.w === w) { this.s.hud.notice('No se pudo cargar el terreno. Revisa la conexión e inténtalo otra vez.'); this.reset() } })
  }
  private begin() {
    const s = this.s, b = this.body!, inp = s.ctx.input; this.quick = false; this.phase = 'espera'; this.t = 0; this.warned = false; s.tour = null; s.flight.cancel(); s.flight.speed = 0
    inp.gyro.setLevel(true, s.flight.quat); s.flight.setFrame(b)
    const e = this.elev(s.time) * 57.3, lo = this.site!.air?.cover ? 25 : 14
    if (e < lo || e > 72 || this.site!.dusk) { let g = this.find(this.site!.morning, this.site!.dusk ? -1 : 1); if (!g.found) g = this.find(90, 0); if (this.site!.dusk || this.elev(g.ms) * 57.3 > e + 1) { this.go(g.ms); this.note = `Adelanté la fecha al ${dateText(g.ms)} para llegar con luz de día.` } else this.note = '' } else this.note = ''
    s.hud.sync(); s.hud.showBody(b); s.panel.draw()
  }
  private elev = (ms: number) => { const d = this.body!.data; return sunElevation(d.id, d.parent, Y.clone().applyQuaternion(this.frame.quat), ms) }
  private find(deg: number, way: 1 | -1 | 0) { return findSun(this.elev, this.s.time + 1000, DAY[this.body!.data.id], deg / 57.2958, way) }
  private go(ms: number) { this.s.live = false; if (this.s.rateIndex !== 1) this.s.setRate(1); this.sweep = { a: this.s.time, b: ms, t: 0 } }
  /** Avanza la fecha hasta el próximo amanecer, mediodía, atardecer o noche del lugar. */
  moment(m: Moment) {
    if (!this.active) return
    const e = m === 'amanecer' ? this.find(3, 1) : m === 'atardecer' ? this.find(this.site!.air ? 2.2 : 4, -1) : this.find(m === 'noche' ? -90 : 90, 0), up = this.elev(e.ms) * 57.3
    this.go(e.ms); if (!e.found || m === 'noche' && up > -1) this.s.hud.notice('En esta época y latitud el Sol no se pone: avancé hasta el punto más cercano de su recorrido.')
    this.s.hud.sync()
  }
  private aside = 0; private idle = 9; private front = 0; private told2 = ''; private told2T = -1e9; private shown = false
  /** Sube al rover o baja de él. */
  ride(on = !this.driving) {
    const r = this.rover, s = this.s, xr = s.ctx.renderer.xr.isPresenting, gyro = s.ctx.input.gyro; if (!r || on === r.driving) return
    if (on) {
      if (this.air || this.piloting) return; this.w!.toss?.release(); r.driving = true; r.drive.log = { distance: 0, time: 0, top: 0, jump: 0 }; this.aside = 0; this.idle = 9
      this.front = gyro.active ? -heading(gyro.head) : 0                                  // el frente del rover queda hacia donde ya se mira
      this.lens = xr ? this.eye.y : r.drive.p.y; if (!xr) { this.yaw = r.drive.yaw + this.front; this.pitch = gyro.active ? 0 : TILT }
      if (!this.shown || xr) { this.shown = true; const t = xr ? 'Palanca izquierda: el rover va hacia donde la apuntas. La vista lo sigue sin girar, para evitar el mareo.' : matchMedia('(pointer: coarse)').matches ? 'Palanca adelante para avanzar, atrás para frenar y retroceder, a los lados para girar.' : 'W acelera, S frena y retrocede, A y D giran. Mayús: más rápido. Espacio: freno. C cambia la vista.'; s.hud.notice(t); s.panel.toast(t) }
    } else {
      const d = r.drive, limit = this.site!.clouds ? DECK - .4 : this.site!.zone ?? RANGE; d.v = d.rate = 0; r.driving = false; r.refresh(); const t = d.report; if (t) { s.hud.notice(t); s.panel.toast(t) }
      // Baja por el lado que esté despejado
      let best = Infinity; for (const [x, z] of [[2.3, .4], [-2.3, .4], [0, -3.1], [0, 3], [2.4, -2.4], [-2.4, -2.4]]) { r.point(x, 0, z, tv); let c = Math.abs(this.w!.ground(tv.x, tv.z) - d.p.y) + (this.w!.depth(tv.x, tv.z) > .3 ? 20 : 0) + (Math.hypot(tv.x, tv.z) > limit ? 50 : 0); for (const o of this.w!.blocks) if (!r.blocks.includes(o) && Math.hypot(o.x - tv.x, o.z - tv.z) < o.r + .35) c += 5; if (c < best - .5) { best = c; this.eye.copy(tv) } }
      this.ground = this.w!.ground(this.eye.x, this.eye.z); this.eye.y = this.ground + EYE; this.vy = 0; this.air = false; if (!gyro.active && !xr) this.pitch = -.05
    }
    s.ctx.input.touchLift = 0; s.hud.sync(); s.panel.draw()
  }
  private drive(dt: number, xr: boolean) {
    const s = this.s, r = this.w!.rover!, d = r.drive, inp = s.ctx.input, coarse = matchMedia('(pointer: coarse)').matches; let gas = 0, turn = 0, top = TOP.cruise
    if (r.driving && xr) {                                                                // la palanca señala un rumbo, relativo a la vista
      const m = inp.move, len = Math.min(1, Math.hypot(m.x, m.z)); top = inp.run ? TOP.cruise : TOP.xr
      if (len > .05) { const c = Math.cos(this.yaw), n = Math.sin(this.yaw), x = m.x * c + m.z * n, z = -m.x * n + m.z * c; let q = Math.atan2(-x, -z) - d.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); turn = Math.max(-1, Math.min(1, -q * 1.8)); gas = Math.abs(q) > 1.9 && Math.abs(d.v) < 1 ? 0 : len * Math.max(.18, Math.cos(q)) }
    } else if (r.driving) { const x = inp.stick.x, y = inp.stick.y, soft = (v: number) => coarse ? Math.sign(v) * Math.max(0, Math.abs(v) - .12) / .88 : v; turn = soft(x); gas = -soft(y); turn *= coarse ? Math.abs(turn) ** .5 : 1; top = coarse ? TOP.touch : inp.run ? TOP.fast : TOP.cruise }
    const e = r.update(dt, { gas, turn, top, brake: r.driving && inp.lift > .5 }), rho = this.site!.sound.air, dist = tv.copy(d.p).sub(this.eye).length(), a = this.heading(), pan = dist > .1 ? ((d.p.x - this.eye.x) * Math.cos(a) - (d.p.z - this.eye.z) * Math.sin(a)) / dist * .6 : 0
    if (e === 'choque' || e === 'toca') s.sound.impact(Math.max(rho, .02), 340, Math.min(dist, 3), pan, Math.min(1, d.hit / 6), false)
    const why = e === 'pendiente' ? 'La pendiente supera los 35°: el rover se detiene para no volcarse. Retrocede o busca otro camino.' : e === 'agua' ? { agua: 'Es muy hondo para el rover: vadea hasta 45 cm de agua.', metano: 'Es muy hondo para el rover: vadea hasta 45 cm de metano.', lava: 'El rover se detiene antes de tocar la lava.' }[this.site!.water!.kind] : e === 'borde' ? this.site!.clouds ? 'Fin de la plataforma: el rover frena solo.' : `Llegaste al límite de la zona para conducir: ${RANGE} m.` : ''
    if (why && r.driving && (why !== this.told2 || performance.now() - this.told2T > 15e3)) { this.told2 = why; this.told2T = performance.now(); s.hud.notice(why); s.panel.toast(why) }
    const v = Math.abs(d.v), site = this.site!; s.sound.motor(r.driving ? Math.max(.02, v / TOP.fast) : 0, Math.abs(gas), Math.min(dist, 8), pan, d.air, site.clouds ? 'plataforma' : site.ground!.kind)
    // Polvo tras las ruedas
    if (!d.air && v > 1.2 && this.w!.toss && this.w!.depth(d.p.x, d.p.z) < 0) for (const x of [1.06, -1.06]) if (Math.random() < Math.min(1, dt * (10 + v * 3.6))) { r.point(x, 0, d.v < 0 ? 1.25 : -1.3, tv); tv.y = this.w!.ground(tv.x, tv.z) + .05; this.w!.toss.dust(tv, -Math.sin(d.yaw) * Math.sign(d.v), -Math.cos(d.yaw) * Math.sign(d.v), v) }
  }
  /** Vista al conducir: detrás del rover, desde su mástil o, con visor, siguiéndolo sin girar. */
  private follow(dt: number, xr: boolean) {
    const s = this.s, r = this.w!.rover!, d = r.drive, inp = s.ctx.input, gyro = inp.gyro.active, f = s.flight, e = this.eye, near = this.w!.ground.bind(this.w!)
    if (xr) {
      this.yaw += inp.look.y; inp.look.set(0, 0, 0); this.pitch = 0; const x = e.x - d.p.x, z = e.z - d.p.z, q = Math.hypot(x, z) || 1, k = q > 6 ? 6 / q : q < 3.6 ? 3.6 / q : 1; e.x = d.p.x + x * k; e.z = d.p.z + z * k
      const y = Math.max(near(e.x, e.z) + EYE, d.p.y + 2); this.lens += (y - this.lens) * (Math.abs(y - this.lens) > 4 ? 1 : 1 - Math.exp(-dt * 3)); e.y = this.lens
    } else {
      this.idle = Math.abs(inp.look.x) + Math.abs(inp.look.y) > 1e-5 ? 0 : this.idle + dt; this.aside += inp.look.y; const back = this.idle > 1.5 && Math.abs(d.v) > 1 ? 1 - Math.exp(-dt * 1.6) : 0
      this.aside = Math.atan2(Math.sin(this.aside), Math.cos(this.aside)) * (1 - back); let q = d.yaw + this.front + this.aside - this.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); this.yaw += r.mast || this.idle === 0 ? q : q * (1 - Math.exp(-dt * 5))
      this.pitch = gyro ? this.pitch * Math.exp(-dt * 4) : Math.min(r.mast ? 1.2 : .3, Math.max(-1.3, this.pitch + inp.look.x + ((r.mast ? -.06 : TILT) - this.pitch) * back)); inp.look.set(0, 0, 0)
      this.lens += (d.p.y - this.lens) * (Math.abs(d.p.y - this.lens) > 5 ? 1 : 1 - Math.exp(-dt * 9))                  // sin transmitir cada bache
      if (r.mast) { r.point(-.55, 2.35, 1.35, e); e.y += (this.lens - d.p.y) * .6 }
      else { const face = this.face(this.yaw, this.pitch, new Quaternion()).multiply(inp.gyro.head), D = innerWidth < innerHeight ? 9 : 6.4, b = tv2.set(0, 0, D).applyQuaternion(face); e.set(d.p.x + b.x, this.lens + 1.5 + b.y, d.p.z + b.z); e.y = Math.max(e.y, near(e.x, e.z) + .5) }
    }
    this.alt = 0; this.at.copy(this.local(e)); this.place(this.at); this.face(this.yaw, xr ? 0 : this.pitch, f.quat).premultiply(this.Sq)
  }
  private lens = 0
  private post = new Vector3(); private look0 = [0, 0]; private edge = -1e9; private hinted = false
  /** Toma o deja el mando del helicóptero. Quien pilota se queda en su lugar; la vista puede seguir al aparato. */
  pilot(on = !this.piloting) {
    const h = this.heli, s = this.s, xr = s.ctx.renderer.xr.isPresenting; if (!h || on === h.piloting || this.driving) return
    if (on) {
      if (this.air) return; this.w!.toss?.release(); this.post.copy(this.eye); this.look0 = [this.yaw, this.pitch]; h.piloting = true; h.aboard = false; h.close = !xr && !this.fromGround
      if (!xr && !s.ctx.input.gyro.active) { this.pitch = -.2; this.yaw = Math.atan2(-(h.flight.p.x - this.eye.x), -(h.flight.p.z - this.eye.z)) }
      if (!this.hinted || xr) { this.hinted = true; const t = xr ? 'Palanca derecha: subir y bajar. Palanca izquierda: avanzar hacia donde miras.' : matchMedia('(pointer: coarse)').matches ? 'Mantén «Subir» para despegar. La palanca lo lleva hacia donde miras.' : 'Mantén Espacio o R para despegar y F para bajar. W A S D lo lleva hacia donde miras; con Mayús va más rápido. C cambia la vista.'; s.hud.notice(t); s.panel.toast(t) }
    } else {
      const away = h.flight.up, p = h.flight.p; h.piloting = false; this.vy = 0
      if (!away && h.close && !xr) {                                                       // en el suelo, se sigue a pie desde donde quedó
        const a = this.heading(); let best = Infinity; for (const q of [0, .7, -.7, 1.5, -1.5, 2.3, -2.3, 3.1]) { const x = p.x + Math.sin(a + q) * 1.9, z = p.z + Math.cos(a + q) * 1.9; let c = Math.abs(q) * .3 + Math.abs(this.w!.ground(x, z) - p.y) + (this.w!.depth(x, z) > .3 ? 20 : 0) + (this.site!.clouds && Math.hypot(x, z) > DECK - .4 ? 50 : 0); for (const o of this.w!.blocks) if (o !== h.block && Math.hypot(o.x - x, o.z - z) < o.r + .35) c += 5; if (c < best) { best = c; this.eye.set(x, 0, z) } }
        this.ground = this.w!.ground(this.eye.x, this.eye.z); this.eye.y = this.ground + EYE; if (!s.ctx.input.gyro.active) { this.yaw = Math.atan2(this.eye.x - p.x, this.eye.z - p.z); this.pitch = -.25 }
      } else {
        this.eye.copy(this.post); this.ground = this.eye.y - EYE; if (h.close && !s.ctx.input.gyro.active) { this.yaw = this.look0[0]; this.pitch = this.look0[1] }
        if (away) s.hud.notice('El helicóptero vuelve solo a su punto de despegue. Puedes retomar el mando cuando quieras.')
      }
    }
    s.ctx.input.touchLift = 0; s.hud.sync(); s.panel.draw()
  }
  private fromGround = false
  /** Cambia la vista. Con el helicóptero: de cerca, desde a bordo y desde el suelo. */
  camera() { if (this.driving) { if (!this.s.ctx.renderer.xr.isPresenting) { const r = this.rover!; r.mast = !r.mast; if (!this.s.ctx.input.gyro.active) this.pitch = r.mast ? -.06 : TILT; this.s.hud.sync() } return } const h = this.heli; if (!h?.piloting || this.s.ctx.renderer.xr.isPresenting) return; if (h.close && !h.aboard) h.aboard = true; else if (h.aboard) { h.aboard = false; h.close = Math.hypot(h.flight.p.x - this.post.x, h.flight.p.z - this.post.z) > LIMIT.sight } else h.close = true; this.fromGround = !h.close; if (h.close && !this.s.ctx.input.gyro.active) this.pitch = h.aboard ? -.12 : -.2; this.s.hud.sync() }
  /** Vehículo al que se apunta, si no se conduce otro: devuelve cómo tomar el mando. */
  vehicle(dir: Vector3) { if (this.busy || !this.landed) return null; const d = this.inSite(dir); return this.heli?.hit(this.eye, d) ? () => this.pilot(true) : this.rover?.hit(this.eye, d) ? () => this.ride(true) : null }
  private fly(dt: number, xr: boolean) {
    const s = this.s, h = this.w!.heli!, inp = s.ctx.input, f = h.flight, on = h.piloting, m = inp.move, len = Math.min(1, Math.hypot(m.x, m.z)), c = Math.cos(this.yaw), n = Math.sin(this.yaw)
    if (on && !h.close && Math.hypot(f.p.x - this.post.x, f.p.z - this.post.z) > LIMIT.sight * 1.7) { h.close = !xr; s.hud.sync() }
    const pace = len > .02 ? (matchMedia('(pointer: coarse)').matches || xr || inp.run ? 1  : .5) : 0, stick = on ? { x: (m.x * c + m.z * n) * pace, z: (-m.x * n + m.z * c) * pace, lift: Math.max(-1, Math.min(1, inp.lift)) } : f.up ? f.auto() : { x: 0, z: 0, lift: 0 }
    const near = on && !h.close, up = f.up, r = h.update(dt, stick, on ? this.heading() : Math.atan2(-stick.x, -stick.z), near ? LIMIT.sight : LIMIT.radius, near ? this.post.x : 0, near ? this.post.z : 0), d = tv.copy(f.p).sub(this.eye).length(), air = this.site!.sound.air, thick = air && !this.site!.clouds && this.w!.solid(f.p.x, f.p.z)
    if (on && up !== f.up) s.hud.sync()
    if (on && f.up && f.log.time > 12 && !this.w!.told) { this.w!.told = true; const t = FACT[this.site!.id!] ?? FACT[this.body!.data.id] ?? (this.site!.clouds ? FACT.gas : FACT.vacío); s.hud.notice(t); s.panel.toast(t) }
    if (r === 'toca') { if (on) { s.hud.notice(f.report); s.panel.toast(f.report) } if (thick) this.w!.toss?.wash(f.p, 1); s.sound.impact(Math.max(.017, Math.min(1, air)), 340, Math.min(d, 4), 0, .25, false) }
    if (r === 'borde' && performance.now() - this.edge > 2e4) { this.edge = performance.now(); const t = h.close ? `Llegaste al límite de la zona de vuelo: ${LIMIT.radius} m.` : `Desde el suelo se pilota hasta ${LIMIT.sight} m de distancia, para no perderlo de vista.`; s.hud.notice(t); s.panel.toast(t) }
    if (thick && f.rotor > .55 && f.height < 3) this.w!.toss?.wash(f.p, (1 - f.height / 3) * f.rotor * Math.min(1, dt * 30))
    const dir = tv.copy(f.p).sub(this.eye), a = this.heading(); s.sound.rotor(f.rotor, d, d > .1 ? (dir.x * Math.cos(a) - dir.z * Math.sin(a)) / d * .7 : 0, f.up ? Math.min(1.4, Math.hypot(f.a.x, f.a.z) / 6 + Math.hypot(f.v.x, f.v.z) / LIMIT.speed * .7) : 0, air > 0, on && h.close)
  }
  /** Vista mientras se pilota. */
  private chase(dt: number, xr: boolean) {
    const s = this.s, h = this.w!.heli!, inp = s.ctx.input, gyro = inp.gyro.active, f = s.flight, p = h.flight.p; this.yaw += inp.look.y
    this.pitch = gyro || xr ? this.pitch * Math.exp(-dt * 4) : Math.min(h.close && !h.aboard ? .35 : 1.5, Math.max(-1.4, this.pitch + inp.look.x)); inp.look.set(0, 0, 0)
    if (h.aboard && h.close && !xr) {
      const a = this.heading(); this.eye.set(p.x - Math.sin(a) * NOSE[0], p.y + NOSE[1], p.z - Math.cos(a) * NOSE[0]); this.alt = 0; this.at.copy(this.local(this.eye)); this.place(this.at)
      this.face(this.yaw, this.pitch, f.quat); if (!gyro && !calm.matches) f.quat.premultiply(h.lean(.6, tq)); f.quat.premultiply(this.Sq); return
    }
    if (h.close && !xr) {
      const face = this.face(this.yaw, this.pitch, new Quaternion()).multiply(inp.gyro.head), D = (innerWidth < innerHeight ? 3.7 : 2.9) + Math.hypot(h.flight.v.x, h.flight.v.z) * .035, back = new Vector3(0, 0, D).applyQuaternion(face), up = new Vector3(0, .1, 0).applyQuaternion(face)
      const x = p.x + back.x + up.x, z = p.z + back.z + up.z; this.eye.set(x, Math.max(this.w!.floor(x, z) + .3, p.y + .28 + back.y + up.y), z)
    } else {
      this.eye.copy(this.post)
      if (!gyro && !xr && h.flight.up) { const d = tv2.copy(p).sub(this.eye); let q = Math.atan2(-d.x, -d.z) - this.yaw; q = Math.atan2(Math.sin(q), Math.cos(q)); const k = 1 - Math.exp(-dt * 3); this.yaw += q * k; this.pitch += (Math.atan2(d.y, Math.hypot(d.x, d.z)) - .1 - this.pitch) * k }
    }
    this.alt = 0; this.at.copy(this.local(this.eye)); this.place(this.at); this.face(this.yaw, xr ? 0 : this.pitch, f.quat).premultiply(this.Sq)
  }
  jump() { if (this.landed && !this.busy && !this.air) { this.vy = 2.7; this.air = true } }
  leave(then: (() => void) | null = null) {
    if (this.phase === 'viaje') { this.reset(); then?.(); return }
    if (!this.active) { then?.(); return }
    this.then = then; if (this.phase === 'ascenso') return
    if (this.piloting) this.pilot(false); if (this.driving) this.ride(false)
    if (this.phase === 'espera') { this.reset(); this.then = null; then?.(); return }
    if (this.phase === 'descenso') {
      if (this.t < 7.5) { this.reset(); this.then = null; then?.(); return }                                 // todavía en altura: basta con interrumpir
      const v = this.view(this.s.flight.quat); this.yaw = v.yaw; this.pitch = v.pitch
    }
    this.base = Math.max(0, this.alt / 1000); this.phase = 'ascenso'; this.t = 0; this.sweep = null; this.s.hud.sync(); this.s.hud.showBody(this.body); this.s.panel.draw()
  }
  /** Termina de inmediato; la nave queda donde esté. */
  reset() {
    const s = this.s, b = this.body; if (this.phase === 'no') return
    s.ctx.input.gyro.setLevel(false, s.flight.quat); this.phase = 'no'; this.alt = Infinity; this.body = this.site = null; this.sweep = null; this.w?.dispose(); this.w = null
    b?.showGlobe(true); s.sky.ground = null; s.sky.day = 0; s.sky.uGlare.uTint.value.set(1, 1, 1); s.sun.tint.set(1, 1, 1); s.ctx.renderer.shadowMap.enabled = false
    s.hud.sync(); s.hud.showBody(s.selected); s.panel.draw()
  }

  // --- simulación ------------------------------------------------------------------
  /** Antes de calcular las efemérides: desplaza la fecha con suavidad hacia la hora pedida. */
  clock(dt: number) {
    const w = this.sweep; if (!w) return
    w.t = Math.min(1, w.t + dt / (calm.matches ? .01 : 3)); this.s.time = w.a + (w.b - w.a) * smooth(0, 1, w.t); if (w.t === 1) this.sweep = null
  }
  update(dt: number, xr: boolean) {
    const s = this.s, f = s.flight, b = this.body!, inp = s.ctx.input, w = this.w!
    if (this.phase === 'viaje') { if (f.mode !== 'viaje' || f.target !== b) this.reset(); return }
    this.Sq.copy(b.quat).multiply(this.frame.quat); this.t += dt
    if (this.phase === 'espera') {
      if (this.quick) { f.offset.copy(this.above()); if (!xr) { const n = new Vector3(0, 0, -1).applyAxisAngle(Y, -this.site!.heading * Math.PI / 180), k = Y.clone().negate().addScaledVector(n, .35); f.quat.setFromRotationMatrix(tm.lookAt(new Vector3(), k, n)).premultiply(this.Sq); inp.look.set(0, 0, 0) } }
      this.turn(inp.look, f.quat); f.pos.copy(b.pos).add(f.offset); this.alt = (f.offset.length() - b.data.R) * 1000
      if (!w.ready || this.sweep) return
      const S = w.home
      this.eye.set(S[0], (w.town ? w.ground(S[0], S[1]) : w.height(S[0], S[1])) + EYE, S[1])
      if (w.pan && !w.pan.done) { this.at.copy(this.local(this.eye)); this.environment(dt); w.pan.step(s.ctx.renderer, dt, true, 0); return }
      this.ground = this.eye.y - EYE; w.root.visible = w.lamps.sky.visible = true; s.sky.ground = b; this.t = 0; this.phase = 'descenso'
      const inv = b.quat.clone().invert(); this.p0.copy(f.offset).applyQuaternion(inv); this.q0.copy(inv).multiply(f.quat)
      if (xr) this.p0.copy(this.local(this.eye)).addScaledVector(this.up, Math.min(40, b.data.R * .02))       // en VR se aparece sobre el lugar, sin giros
      this.yaw = -this.site!.heading * Math.PI / 180; this.pitch = 0; if (this.note) s.hud.notice(this.note); s.hud.sync()
    }
    const pace = s.ctx.input.gyro.steps.take(dt)                       // solo mueve a quien va a pie
    if (this.phase === 'descenso') this.descend(dt, xr); else if (this.phase === 'ascenso') this.ascend(xr); else { if (w.heli) this.fly(dt, xr); if (w.rover) this.drive(dt, xr); if (this.piloting) this.chase(dt, xr); else if (this.driving) this.follow(dt, xr); else this.walk(dt, xr, pace) }
    if (this.phase === 'no') return
    f.pos.copy(b.pos).add(f.offset); f.speed = 0; this.environment(dt)
    if (w.toss) { if (!this.landed) w.toss.release(); this.handle(w.toss, dt, xr) }
  }
  /** Traspasa a los objetos la orientación de la vista y, con visor, la posición de las manos. */
  private handle(t: Toss, dt: number, xr: boolean) {
    const c = this.s.ctx, rig = this.Sq.clone().invert().multiply(this.s.flight.quat), hands = xr ? c.input.hands.map(h => h.source ? h.obj.position.clone().applyQuaternion(rig).add(this.eye) : null) : []
    if (t.ready && !xr && !c.input.gyro.active) this.pitch += ((c.camera.aspect < 1 ? -.5 : innerHeight < 500 ? -.38 : -.3) - this.pitch) * (1 - Math.exp(-dt * 4))         // encuadra la caída
    t.update(dt, xr ? rig.multiply(tq.setFromRotationMatrix(c.camera.matrix)) : rig.multiply(c.camera.quaternion), c.camera, hands, xr ? (c.renderer.xr.getBaseLayer() as XRWebGLLayer | null)?.framebufferHeight ?? 1700 : c.renderer.domElement.height); t.flush()
  }
  /** Dirección de la escena llevada al marco del lugar. */
  inSite(dir: Vector3) { return dir.clone().applyQuaternion(this.Sq.clone().invert()) }
  private get up() { return Y.clone().applyQuaternion(this.frame.quat) }
  private local(eye: Vector3) { return eye.clone().divideScalar(1000).applyQuaternion(this.frame.quat).add(this.frame.pos) }           // marco del sitio (m) → marco del astro (km)
  private place(local: Vector3) { this.s.flight.offset.copy(local).applyQuaternion(this.body!.quat) }
  private face(yaw: number, pitch: number, out: Quaternion) { return out.setFromAxisAngle(Y, yaw).multiply(tq.setFromAxisAngle(X, pitch)) }
  private view(q: Quaternion) { const d = new Vector3(0, 0, -1).applyQuaternion(this.Sq.clone().invert().multiply(q)); return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(Math.min(1, Math.max(-1, d.y))) } }
  private turn(look: Vector3, q: Quaternion) { q.multiply(tq.setFromAxisAngle(Y, look.y)).multiply(tq.setFromAxisAngle(X, look.x)).normalize(); look.set(0, 0, 0) }

  private descend(dt: number, xr: boolean) {
    const T = xr ? 11 : this.quick ? 10 : 16, k = Math.min(1, this.t / T), f = this.s.flight, b = this.body!, L = this.local(this.eye), a0 = Math.max(.05, this.p0.length() - L.length()), e = smooth(xr ? 0 : .13, 1, k), z = .012
    const a = k >= 1 ? 0 : (a0 + z) * Math.pow(z / (a0 + z), e) - z * e, target = L.clone().addScaledVector(this.up, a), r = target.length(), turn = xr ? 1 : smooth(0, .46, k)
    const d0 = this.p0.clone().normalize(), ang = d0.angleTo(target.divideScalar(r)), axis = new Vector3().crossVectors(d0, target); if (axis.lengthSq() < 1e-12) axis.set(0, 1, 0)
    const p = d0.applyAxisAngle(axis.normalize(), ang * turn).multiplyScalar(r); this.place(p)
    if (xr) { this.face(this.yaw, 0, f.quat).premultiply(this.Sq); this.turnXR() }
    else {
      const dir = L.clone().sub(p), head = new Vector3(0, 0, -1).applyAxisAngle(Y, this.yaw).applyQuaternion(this.frame.quat)
      if (dir.lengthSq() < 1e-8 || turn >= 1) dir.copy(this.up).negate()
      const q = new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), dir, head)); q.multiply(tq.setFromAxisAngle(X, Math.PI / 2 * smooth(.50, .93, k)))
      this.pitch = Math.min(1, Math.max(-1, this.pitch + this.s.ctx.input.look.x)); this.yaw += this.s.ctx.input.look.y; this.s.ctx.input.look.set(0, 0, 0)
      f.quat.copy(this.q0).slerp(q, smooth(0, .40, k)).premultiply(b.quat).multiply(tq.setFromAxisAngle(X, this.pitch * smooth(.6, .95, k)))
    }
    void dt; this.alt = a * 1000; this.at.copy(p)
    if (k >= 1) { this.phase = 'suelo'; this.vy = 0; this.air = false; this.s.hud.sync(); this.s.hud.showBody(b); this.s.panel.draw(); this.s.hud.arrive() }
  }
  private at = new Vector3()
  private turnXR() { const l = this.s.ctx.input.look; this.yaw += l.y; l.set(0, 0, 0) }
  private ascend(xr: boolean) {
    const b = this.body!, T = xr ? 9 : 9, k = Math.min(1, this.t / T), base = this.base
    const top = b.data.R * 1.4, z = Math.max(.012, base), a = z * Math.pow((top + z) / z, k * k * (1.6 - .6 * k)) - z + base * (1 - k), p = this.local(this.eye).addScaledVector(this.up, a); this.place(p); this.alt = a * 1000; this.at.copy(p)
    const look = this.s.ctx.input.look; this.yaw += look.y; look.set(0, 0, 0)
    this.face(this.yaw, xr ? 0 : this.pitch + (-Math.PI / 2 * .96 - this.pitch) * smooth(.12, .85, k), this.s.flight.quat).premultiply(this.Sq)
    if (k >= 1 || this.then && a > b.data.R * .25) {
      const g = this.then, f = this.s.flight; this.then = null; f.pos.copy(b.pos).add(f.offset); f.cancel()
      if (xr) f.lookAt(f.offset.clone().negate(), Y.clone().applyQuaternion(b.quat), 1)
      this.reset(); g?.()
    }
  }
  private walk(dt: number, xr: boolean, pace: number) {
    const inp = this.s.ctx.input, w = this.w!, e = this.eye, f = this.s.flight, limit = this.site!.clouds ? DECK - .25 : this.site!.zone ?? RADIUS
    this.yaw += inp.look.y; this.pitch = inp.gyro.active || xr ? this.pitch * Math.exp(-dt * 4) : Math.min(1.5, Math.max(-1.5, this.pitch + inp.look.x)); inp.look.set(0, 0, 0)
    const m = inp.move, len = Math.min(1, m.length()), v = new Vector2(m.x, m.z)
    if (len > .02 && v.lengthSq() > 1e-4) v.normalize().multiplyScalar(len * (inp.run ? PACE.run : PACE.walk) * dt); else v.set(0, 0)
    if (pace > 1e-5) { const h = heading(inp.gyro.head); v.x -= Math.sin(h) * pace; v.y -= Math.cos(h) * pace }          // pasos reales, hacia donde se mira
    if (v.lengthSq() > 1e-10) {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw); let x = e.x + v.x * c + v.y * s, z = e.z - v.x * s + v.y * c
      for (const o of w.blocks) { const dx = x - o.x, dz = z - o.z, r = o.r + .3, q = Math.hypot(dx, dz); if (q < r && q > 1e-4) { const a = x - e.x, b = z - e.z, t = (b * dx - a * dz < 0 ? -.4 : .4) * Math.hypot(a, b) / q; x = o.x + dx / q * r - dz * t; z = o.z + dz / q * r + dx * t } }            // lo rodea aunque se avance de frente
      if (this.site!.water) {                                                              // se puede vadear la orilla; en la lava no se entra
        const hot = this.site!.water.kind === 'lava', wet = (x: number, z: number) => hot ? w.terrain!.river!.at(x, z).sd > -2.2 : w.depth(x, z) > .62
        if (wet(x, z) && !wet(e.x, e.z)) { if (!wet(x, e.z)) z = e.z; else if (!wet(e.x, z)) x = e.x; else { x = e.x; z = e.z } if (this.s.time && performance.now() - this.told > 2e4) { this.told = performance.now(); this.s.hud.notice(this.site!.water.block) } }
      }
      // Se explora alrededor del punto de llegada o de donde quedaron los vehículos
      const h = w.heli?.flight, mid = this.site!.clouds ? [] : [w.rover?.drive.p, h && (h.up ? h.home : h.p)]; let cx = 0, cz = 0, r = Math.hypot(x, z); for (const o of mid) if (o) { const q = Math.hypot(x - o.x, z - o.z); if (q < r) { r = q; cx = o.x; cz = o.z } }
      if (r > limit) { x = cx + (x - cx) * limit / r; z = cz + (z - cz) * limit / r; if (!this.warned && !this.site!.clouds) { this.warned = true; this.s.hud.notice(`Llegaste al borde de la zona explorable: ${limit} m desde ${this.site!.zone ? 'el centro del palacio. Con el helicóptero puedes ir más lejos.' : 'el punto de llegada, el rover o el helicóptero. Con ellos puedes ir más lejos.'}`) } }
      if (w.town) [x, z] = w.town.solids.walk(e.x, e.z, x, z, (a, b) => Math.min(w.ground(a, b), this.ground + .7) + (this.air ? e.y - this.ground - EYE : 0))
      e.x = x; e.z = z
    }
    const h = w.ground(e.x, e.z), g = this.body!.data.gm / this.body!.data.R ** 2 * 1000
    this.ground += (h - this.ground) * (1 - Math.exp(-dt * 14)); if (Math.abs(h - this.ground) > .6) this.ground = h + .6 * Math.sign(this.ground - h)
    if (this.air) { this.vy -= g * dt; e.y += this.vy * dt; if (e.y <= this.ground + EYE && this.vy < 0) { this.air = false; e.y = this.ground + EYE } } else e.y = this.ground + EYE
    this.alt = 0; this.at.copy(this.local(e)); this.place(this.at); this.face(this.yaw, xr ? 0 : this.pitch, f.quat).premultiply(this.Sq)
  }
  /** El giroscopio traspasó su giro a la nave: se conserva la dirección de la vista. */
  absorb() { if (this.landed) { const v = this.view(this.s.flight.quat); this.yaw = v.yaw; this.pitch = v.pitch } }

  // --- luz y visibilidad ---------------------------------------------------------------
  private environment(dt: number) {
    const s = this.s, b = this.body!, w = this.w!, u = w.u, site = this.site!, inv = this.Sq.clone().invert(), h = this.alt, xz = this.phase === 'suelo' ? this.eye : this.at.clone().sub(this.frame.pos).applyQuaternion(this.frame.quat.clone().invert()).multiplyScalar(1000)
    w.root.quaternion.copy(this.Sq); w.root.position.copy(xz).negate().applyQuaternion(this.Sq); u.uEye.value.copy(xz); u.uSite.value.setFromMatrix4(tm.makeRotationFromQuaternion(this.Sq)); w.dome?.position.copy(xz)
    const cover = !!site.air?.cover, gas = !!site.clouds, globe = h > (cover ? 20e3 : 2200)
    b.showGlobe(globe); u.uNearer.value = globe ? .5 : 1; u.uEdge.value = globe ? .3 : 1
    u.uFade.value = 1 - (cover ? smooth(5e3, 12e3, h) : gas ? smooth(4e4, 14e4, h) : smooth(35e3, 95e3, h)); u.uDome.value = 1 - (cover ? smooth(2e4, 5e4, h) : gas ? smooth(6e3, 3e4, h) : smooth(3e3, 14e3, h))
    const H = site.air?.Hr ?? 8, q = h / 1000 / H; u.uFog.value.copy(w.fog0).multiplyScalar(q > 1e-3 ? (1 - Math.exp(-q)) / q : 1); u.uT.value += dt
    if (w.town) { w.town.update(dt, xz.x, xz.z) }
    const sun = u.uSunL.value.copy(s.sun.pos).sub(b.pos).normalize().applyQuaternion(inv) as Vector3, L = w.light, sin = sun.y; this.elevation = Math.asin(sin); const fresh = L.update(sin); if (w.town) u.uNight.value = smooth(.06, -.08, sin)
    // Luz de las estrellas, aumentada: permite distinguir el suelo de noche
    if (fresh && !cover) { const k = site.air ? .02 * (1 - smooth(-.16, .02, sin)) : .02; L.ambient.x += k * .72; L.ambient.y += k * .86; L.ambient.z += k }
    // Exposición: compensa en parte la falta de luz, como el ojo al adaptarse
    const lum = (v: Vector3) => v.x * .3 + v.y * .59 + v.z * .11, light = lum(L.sun) * Math.max(.12, sin) * (site.air ? 1 : .15 + .85 * this.seen) + lum(L.ambient) * 1.2 + (site.air ? lum(L.horizon) * 1.6 : 0), ref = E0 * .42, want = cover ? site.adapt ? Math.min(6, (.55 / (lum(L.sun) + .005)) ** site.adapt) : 1 : Math.min(site.air ? 26 : 9, Math.max(.82, (ref / (light + .004)) ** (site.adapt ?? (site.air ? .62 : .74))))
    const pup = w.town ? pupil(u, xz.x, xz.y, xz.z) ** (1 - u.uNight.value) : 1; this.gain += (want * pup - this.gain) * (this.fresh ? 1 : 1 - Math.exp(-dt * 1.6)); this.fresh = false; u.uE.value = site.ev * this.gain
    u.uSunC.value.copy(L.sun); u.uAmbC.value.copy(L.ambient)
    const { sun: lamp, sky } = w.lamps; lamp.color.setRGB(L.sun.x, L.sun.y, L.sun.z); lamp.castShadow = (cover || sin > .015) && h < 3000; w.terrain?.updateShade(cover ? Y : sun)
    // La sombra se ancla a la grilla de su mapa para que no vibre al caminar
    if (cover) sun.set(.34, .9, -.27).normalize()                                   // bajo nubes continuas la luz llega de lo alto, sin dirección clara
    const c = lamp.shadow.camera, fly = this.piloting && w.heli!.close ? w.heli!.flight : null, air = fly ? fly.height > 22 && w.terrain ? { p: tv3.set(fly.p.x, w.floor(fly.p.x, fly.p.z), fly.p.z), s: 99 } : { p: fly.p, s: 7 + Math.round(fly.height * 2) * .8 } : this.driving ? { p: w.rover!.drive.p, s: 17 } : null; this.reach ||= c.right
    { const s = air ? Math.min(this.reach, air.s) : this.reach; if (Math.abs(s - c.right) > .01) { c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix() } }          // al pilotar, más detalle alrededor del vehículo
    const px = (c.right - c.left) / lamp.shadow.mapSize.x, r = tv.crossVectors(sun, Math.abs(sun.y) > .9 ? X : Y).normalize(), t = tv2.crossVectors(r, sun), f = this.forward(), o = air ? tv3.copy(air.p) : tv3.copy(xz).addScaledVector(f, (c.right) * .55); if (!air) o.y = xz.y
    o.addScaledVector(r, Math.round(o.dot(r) / px) * px - o.dot(r)).addScaledVector(t, Math.round(o.dot(t) / px) * px - o.dot(t)); lamp.target.position.copy(o); lamp.position.copy(o).addScaledVector(sun, c.far / 2)
    const k = site.air ? .22 : .18, G = Math.max(0, sin) * k; sky.position.copy(Y).applyQuaternion(this.Sq); sky.color.setRGB(L.ambient.x, L.ambient.y, L.ambient.z); if (w.town) { const l = lum(L.ambient); sky.color.lerp(tc.setRGB(l * 1.05, l, l * .94), .5).multiplyScalar(1.3) }          // entre edificios, parte de la luz difusa llega reflejada por los muros, y las nubes aclaran las sombras
    const a = site.ground?.rocks.color ?? site.clouds!.mid; sky.groundColor.setRGB((L.sun.x * G + L.ambient.x * .3) * a[0] * 5, (L.sun.y * G + L.ambient.y * .3) * a[1] * 5, (L.sun.z * G + L.ambient.z * .3) * a[2] * 5)
    // Sol visible sobre el horizonte del lugar
    if (this.tick++ % 6 === 0) this.seen = cover ? 0 : this.sunSeen(sun, xz)
    s.sky.groundVis = 1 + (this.seen - 1) * (cover ? u.uDome.value : smooth(2e4, 1e3, h) || 0); if (h > 2e4 && !cover) s.sky.groundVis = 1
    s.sky.day = site.air ? u.uDome.value * smooth(.02, .12, Math.max(lum(L.horizon), lum(L.ambient) * .32) * u.uE.value) : .62 * smooth(-.02, .06, sin) * (1 - smooth(2e4, 2e5, h))
    const T = L.sun, n = u.uDome.value as number, g = (v: number) => 1 + (Math.sqrt(Math.max(.0, v / E0)) - 1) * n; if (site.air && !cover) { s.sky.uGlare.uTint.value.set(g(T.x), g(T.y), g(T.z)); s.sun.tint.set(g(T.x), g(T.y), g(T.z)) }
    if (w.pan?.done) { const k = 1 - smooth(200, 2600, h); w.pan.step(s.ctx.renderer, dt, false, k); w.sea!.visible = k < 1 }
    w.pan?.mesh.position.copy(xz); if (w.storm && h < 5e4 && w.storm.update(dt, u)) { const p = u.uFlashP.value as Vector3, a = this.heading(); s.sound.thunder(Math.hypot(p.x, p.z) / 1000, (p.x * Math.cos(a) - p.z * Math.sin(a)) / Math.hypot(p.x, p.z)) }
  }
  private reach = 0; private gain = 1; private fresh = true
  private forward() { const d = new Vector3(0, 0, -1).applyQuaternion(this.s.ctx.input.gyro.head).applyQuaternion(this.s.flight.quat).applyQuaternion(this.Sq.clone().invert()); d.y = 0; return d.normalize() }
  private sunSeen(d: Vector3, p: Vector3) {
    const hz = Math.hypot(d.x, d.z), tan = d.y / (hz || 1e-6); if (!this.w!.terrain) return smooth(-.012, .02, d.y) * (this.w!.pan?.clear ?? 1)
    if (d.y < -.06) return 0; let v = 1
    for (let t = 15; t < 9e4 && v > 0; t *= 1.22) v = Math.min(v, .5 + (p.y + t * tan - this.w!.height(p.x + d.x / hz * t, p.z + d.z / hz * t)) / (t * .02)); const T = this.w!.town; if (T) for (let t = 1; t < 160 && v > 0; t += t < 40 ? .7 : 2) if (T.top(p.x + d.x / hz * t, p.z + d.z / hz * t) > p.y + t * tan) v = 0
    return clamp01(v)
  }
}
/** Rapidez a pie, m/s. */
const SEA = -51, PACE = { walk: 6.8, run: 15 }, TILT = -.2
/** Posición de la vista a bordo: hacia adelante y arriba del punto de apoyo, m. */
const NOSE = [.2, .24]
/** Qué cambiaría en cada lugar para un helicóptero real. */
const FACT: Record<string, string> = {
  vacío: 'Aquí casi no hay aire: un helicóptero real no podría despegar. Este vuelo es una licencia.',
  gas: `Bajo las nubes no hay un suelo donde posarse. El helicóptero baja hasta ${LIMIT.drop} m bajo la plataforma, y solo en ella puede aterrizar.`,
  topkapi: 'Vuelas sobre el palacio. Las cocinas son la hilera de cúpulas y chimeneas del costado este; el harén, el conjunto de patios del oeste. Los edificios se rozan sin daño: el helicóptero sube solo para esquivarlos.',
  venus: 'El aire de Venus es unas 50 veces más denso que el terrestre: sobraría sustentación, pero el calor inutilizaría el aparato.',
  earth: 'En la Tierra el aire es mucho más denso que en Marte. El Ingenuity se diseñó para el aire tenue de allá.',
  mars: 'El Ingenuity voló en Marte, donde el aire tiene menos del 1 % de la densidad terrestre. Llegó a 24 m de altura y 10 m/s; aquí vuela más alto y más rápido.',
  titan: 'La NASA prepara el Dragonfly, un helicóptero que explorará Titán. Su lanzamiento está previsto para julio de 2028 o después.',
}
const tc = new Color(), tq = new Quaternion(), tm = new Matrix4(), tv = new Vector3(), tv2 = new Vector3(), tv3 = new Vector3(), calm = matchMedia('(prefers-reduced-motion: reduce)')
