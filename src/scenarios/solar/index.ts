import { NextGlobalSolarEclipse, NextLunarEclipse, SearchGlobalSolarEclipse, SearchLunarEclipse } from 'astronomy-engine'
import { BufferAttribute, BufferGeometry, Line, LineBasicMaterial, Quaternion, Vector2, Vector3 } from 'three'
import type { Ray } from '../../core/input'
import type { Context, Scenario } from '../../core/scenario'
import { BODIES } from './bodies'
import { BodyView, M } from './body'
import { localPosition, orientation, period, timeOf } from './ephemeris'
import { Flight } from './flight'
import { RATES } from './format'
import { Hud } from './hud'
import { RingField } from './ringfield'
import { radec, Sky } from './sky'
import { Landing } from './surface'
import { Sound } from './surface/sound'
import { XRPanel } from './xrpanel'

const MIN = Date.UTC(1700, 0, 1), MAX = Date.UTC(2300, 0, 1)
export const TOUR = ['sun', 'mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']
export type Layer = 'labels' | 'orbits' | 'belt' | 'constellations' | 'ambient'

export class SolarScenario implements Scenario {
  ctx!: Context
  bodies: BodyView[] = []; byId: Record<string, BodyView> = {}
  sun!: BodyView; sky!: Sky; flight!: Flight; hud!: Hud; panel!: XRPanel; ringField!: RingField
  landing = new Landing(this); sound = new Sound()
  time = Date.now(); rateIndex = 1; paused = false; live = true
  selected: BodyView | null = null
  layers: Record<Layer, boolean> = { labels: true, orbits: true, belt: true, constellations: false, ambient: false }
  tour: { i: number; wait: number } | null = null
  private orbits: { b: BodyView; line: Line; built: number }[] = []
  private clock = 0; private dazzle = 0

  async init(ctx: Context, progress: (f: number, l: string) => void) {
    this.ctx = ctx
    progress(.05, 'Calculando posiciones')
    const slopes = await fetch(import.meta.env.BASE_URL + 'data/relief.json').then(r => r.json()) as Record<string, number>
    for (const d of BODIES) { const b = new BodyView(d, ctx.quality, slopes[d.id] ?? 0); this.bodies.push(b); this.byId[d.id] = b; ctx.scene.add(b.group) }
    this.sun = this.byId.sun
    this.ephemeris()
    this.sky = new Sky(this.bodies)
    progress(.2, 'Cargando el catálogo de estrellas')
    await this.sky.load()
    ctx.scene.add(this.sky.group, this.sky.far, this.sky.belt, this.sky.glare)
    this.ringField = new RingField(this.byId.saturn); ctx.scene.add(this.ringField.mesh)

    this.flight = new Flight(this.bodies, this.sun, this.byId.earth)
    this.flight.onArrive = b => { this.select(b); this.landing.arrived(b); if (this.tour) this.tour.wait = 17 }
    // Punto de partida: amanecer sobre la Tierra
    const e = this.byId.earth, s = this.sun.pos.clone().sub(e.pos).normalize(), north = new Vector3(0, 1, 0).applyQuaternion(e.quat), side = new Vector3().crossVectors(north, s).normalize()
    this.flight.place(e, s.clone().multiplyScalar(.30).addScaledVector(side, -.93).addScaledVector(north, .22).normalize().multiplyScalar(e.data.R * 2.75))
    this.flight.quat.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ctx.camera.aspect < 1 ? .06 : .24))
    this.place()
    this.buildOrbits()
    progress(.55, 'Cargando mapas de la Tierra, la Luna y el Sol')
    await Promise.all([e.stream(true), this.byId.moon.stream(true), this.sun.stream(true)])
    this.hud = new Hud(this); this.panel = new XRPanel(this)
    this.select(e)

    const inp = ctx.input; for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, () => this.sound.unlock(), { passive: true })
    inp.onTap = n => { const t = this.landing.toss, h = this.landing.heli; if (h && !h.piloting && !t?.held && h.hit(this.landing.eye, this.landing.inSite(this.screenRay(n).dir))) return this.landing.pilot(true); if (this.landing.piloting) return; if (t?.tap(this.landing.inSite(this.screenRay(n).dir))) return; const b = this.pick(this.screenRay(n), .02); if (b) this.select(b) }
    inp.onHover = n => { ctx.renderer.domElement.style.cursor = n && !this.landing.piloting && (this.landing.heli?.hit(this.landing.eye, this.landing.inSite(this.screenRay(n).dir)) || this.landing.toss?.over(this.landing.inSite(this.screenRay(n).dir)) || this.pick(this.screenRay(n), .012)) ? 'pointer' : '' }
    inp.onGrab = (n, ms) => this.landing.toss?.grab(n, ms) ?? false; inp.onDrag = (n, ms) => this.landing.toss?.move(n, ms); inp.onDrop = ok => this.landing.toss?.drop(ok)
    inp.onKeyUp = c => { if (c === 'KeyE') this.landing.toss?.charge(false) }
    inp.onXRHold = (r, i, down) => { const t = this.landing.toss; if (!t) return; if (!down) t.letGo(i); else if (!t.held && !this.panel.over(r)) { const h = this.landing.heli; if (h?.hit(this.landing.eye, this.landing.inSite(r.dir))) this.landing.pilot(true); else t.take(i) } }
    inp.onKey = c => this.key(c)
    inp.onXRSelect = (r, i) => { this.sound.unlock(); if (this.landing.toss?.hand === i) return; if (!this.panel.press(r)) { const b = this.pick(r, .045); if (b) { this.select(b); this.panel.show(true) } } }
    inp.onXRButton = (h, i) => { if (h === 'left' || i === 5) this.panel.show(!this.panel.mesh.visible); else if (i === 4) { if (this.landing.landed) this.landing.jump(); else if (this.selected) this.travel(this.selected) } }
    progress(1, 'Listo')
  }

  // --- acciones de la interfaz -------------------------------------------------
  select(b: BodyView | null) { this.selected = b; this.hud?.showBody(b); this.panel?.draw() }
  travel(b: BodyView) {
    if (this.landing.phase !== 'no') return this.landing.leave(() => this.travel(b))
    this.ctx.input.gyro.front(this.flight.quat); this.select(b); b.stream(true); this.flight.travel(b); this.hud?.sync()
  }
  land(b: BodyView, id?: string) { this.tour = null; this.ctx.input.gyro.front(this.flight.quat); this.select(b); b.stream(true); this.landing.land(b, id); this.hud.sync() }
  orbit() {
    if (this.landing.phase !== 'no') return this.landing.leave(() => this.orbit())
    this.ctx.input.gyro.settle(this.flight.quat); if (this.flight.mode === 'órbita') this.flight.cancel(); else this.flight.orbit(); this.hud.sync()
  }
  setRate(i: number) { this.rateIndex = Math.max(-RATES.length, Math.min(RATES.length, i || (this.rateIndex > 0 ? -1 : 1))); this.live = false; this.paused = false; this.hud.sync() }
  togglePause() { this.paused = !this.paused; this.live = false; this.hud.sync() }
  setTime(ms: number) { this.time = Math.min(MAX, Math.max(MIN, ms)); this.live = false; this.hud.sync() }
  now() { this.time = Date.now(); this.live = true; this.rateIndex = 1; this.paused = false; this.hud.sync() }
  setLayer(l: Layer, on: boolean) {
    this.layers[l] = on
    if (l === 'ambient') this.bodies.forEach(b => b.setAmbient(on))
  }
  private taught = false
  takeStone() {
    const t = this.landing.toss; if (!t || t.held) return; t.take()
    if (!this.taught) { this.taught = true; this.hud.notice(matchMedia('(pointer: coarse)').matches ? 'Desliza la piedra hacia arriba para lanzarla, o mantén presionado «Lanzar» para darle más fuerza.' : 'Arrastra la piedra hacia arriba y suéltala, o mantén presionada la tecla E para darle más fuerza.') }
  }
  startTour() { this.tour = { i: 0, wait: Infinity }; this.travel(this.byId[TOUR[0]]) }
  nextStop() { if (!this.tour) return; if (++this.tour.i >= TOUR.length) return this.endTour(); this.tour.wait = Infinity; this.travel(this.byId[TOUR[this.tour.i]]) }
  endTour() { this.tour = null; this.hud.sync() }
  /** Lleva la fecha al próximo eclipse y ubica la nave donde se aprecia la sombra. */
  eclipse(kind: 'solar' | 'lunar') {
    this.tour = null; this.landing.reset(); this.ctx.input.gyro.front(this.flight.quat)
    const from = new Date(this.time + 864e5), e = kind === 'solar' ? SearchGlobalSolarEclipse(from) : SearchLunarEclipse(from)
    let k = e.kind as string, peak = e.peak
    for (let i = 0; i < 12 && (k === 'penumbral' || k === 'partial'); i++) { const n = kind === 'solar' ? NextGlobalSolarEclipse(peak) : NextLunarEclipse(peak); k = n.kind as string; peak = n.peak }
    this.time = peak.date.getTime() - (kind === 'solar' ? 50 : 105) * 6e4; this.live = false; this.paused = false; this.rateIndex = 2; this.ephemeris()
    const b = this.byId[kind === 'solar' ? 'earth' : 'moon'], s = this.sun.pos.clone().sub(b.pos).normalize(), north = new Vector3(0, 1, 0).applyQuaternion(b.quat)
    const side = new Vector3().crossVectors(north, s).normalize()
    b.stream(true); this.flight.place(b, s.multiplyScalar(.93).addScaledVector(side, .32).addScaledVector(north, .12).normalize().multiplyScalar(b.data.R * 3.4)); this.select(b)
    const type = ({ total: 'total', annular: 'anular', partial: 'parcial', hybrid: 'híbrido' } as Record<string, string>)[k] ?? k
    this.hud.notice(`Eclipse ${kind === 'solar' ? 'de Sol' : 'de Luna'} ${type}. Máximo: ${peak.date.toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC.`)
    this.hud.sync()
  }
  private key(c: string) {
    if (c === 'KeyE' && this.landing.toss) { const t = this.landing.toss; if (t.held) t.charge(true); else this.takeStone(); return }
    if (c === 'KeyI' && this.landing.heli) return this.landing.pilot()
    if (c === 'KeyC' && this.landing.piloting) return this.landing.camera()
    if (c === 'KeyT' && this.landing.toss) return this.landing.toss.experiment()
    if (c === 'KeyP') this.togglePause(); else if (c === 'Period') this.setRate(this.rateIndex + 1); else if (c === 'Comma') this.setRate(this.rateIndex - 1)
    else if (c === 'KeyO') this.orbit(); else if (c === 'KeyG' && this.selected) this.travel(this.selected); else if (c === 'KeyH') this.hud.toggleUi(); else if (c === 'KeyM') this.sound.toggle(); else if (c === 'Space') this.landing.jump()
    else if (c === 'KeyL') { if (this.landing.active) this.landing.leave(); else if (this.selected) this.land(this.selected) }
    else if (/^Digit[0-9]$/.test(c)) { const id = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'][+c.slice(5)]; this.tour = null; this.travel(this.byId[id]) }
  }

  // --- simulación --------------------------------------------------------------
  get rate() { return this.paused ? 0 : Math.sign(this.rateIndex) * RATES[Math.abs(this.rateIndex) - 1] }
  days = 0
  private ephemeris() {
    const t = timeOf(this.time); this.days = t.tt
    for (const b of this.bodies) {
      localPosition(b.data.id, t, b.local); b.pos.copy(b.local); if (b.data.parent) b.pos.add(this.byId[b.data.parent].pos)
      orientation(b.data.id, t, b.local, b.quat)
    }
  }
  private place() { for (const b of this.bodies) { b.rel.copy(b.pos).sub(this.flight.pos); b.dist = Math.max(b.rel.length(), 1e-3); b.angular = Math.asin(Math.min(1, b.data.R / b.dist)) } }

  private buildOrbits() {
    for (const b of this.bodies) {
      if (b === this.sun) continue
      const g = new BufferGeometry(), n = b.data.parent ? 361 : 1025
      g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
      const line = new Line(g, new LineBasicMaterial({ color: b.data.color, transparent: true, opacity: .3, depthWrite: false }))
      line.frustumCulled = false; line.renderOrder = -1; line.visible = false; this.ctx.scene.add(line); this.orbits.push({ b, line, built: NaN })
    }
  }
  private updateOrbits() {
    let budget = 1; const v = new Vector3()
    for (const o of this.orbits) {
      const b = o.b, parent = b.data.parent ? this.byId[b.data.parent] : this.sun, T = period(b.data.id)
      const near = b.data.parent ? parent.dist < b.local.length() * 14 : true
      o.line.visible = this.layers.orbits && !this.landing.low && near && !Number.isNaN(o.built)
      if (this.layers.orbits && near && budget && !(Math.abs(this.days - o.built) < (b.data.parent ? T * 12 : 9000))) {
        const p = o.line.geometry.attributes.position as BufferAttribute, n = p.count
        // Se recorre un periodo centrado en la fecha actual
        for (let i = 0; i < n; i++) { localPosition(b.data.id, timeOf(this.time + (i / (n - 1) - .5) * T * 864e5), v); p.setXYZ(i, v.x * M, v.y * M, v.z * M) }
        p.needsUpdate = true; o.built = this.days; budget--
      }
      if (!o.line.visible) continue
      o.line.position.copy(parent.rel).multiplyScalar(M)
      const close = Math.min(1, Math.max(0, .5 - b.angular * 4) * 2), sel = b === this.selected
      ;(o.line.material as LineBasicMaterial).opacity = (sel ? .6 : b.data.parent ? .22 : .2) * close
    }
  }

  update(dt: number) {
    dt = Math.min(dt, .1); this.clock += dt
    const before = this.time
    if (this.live) this.time = Date.now(); else this.time = Math.min(MAX, Math.max(MIN, this.time + this.rate * dt * 1000))
    this.landing.clock(dt); this.ephemeris()
    const xr = this.ctx.renderer.xr.isPresenting, inp = this.ctx.input
    inp.update(dt)
    if (this.tour && inp.move.lengthSq() > .02) this.endTour()
    if (this.landing.phase !== 'no') this.landing.update(dt, xr)
    if (!this.landing.active) this.flight.update(dt, (this.time - before) / 1000, inp, xr, this.byId.saturn.dist < 2e5 ? this.ringField.height() : Infinity)
    if (this.tour && (this.tour.wait -= dt) <= 0) this.nextStop()
    this.place()
    this.ctx.rig.quaternion.copy(this.flight.quat); this.ctx.rig.updateMatrixWorld(true)

    for (const b of this.bodies) {
      b.stream(); b.group.visible = b.angular > 1.2e-4 || b === this.sun
      if (b.group.visible) b.update(this.sun, this.days, this.rate, this.neighbours(b), this.clock)
    }
    this.ringField.update(tmp.copy(this.sun.rel).normalize())
    // Adaptación de la exposición: un planeta iluminado que llena la vista apaga las estrellas débiles
    let g = Math.min(1, this.sun.angular * 3)
    for (const b of this.bodies) if (b !== this.sun && b.angular > .05) { const lit = .5 - .5 * b.rel.dot(tmp.copy(this.sun.rel).sub(b.rel).normalize()) / b.dist; g = Math.max(g, Math.min(1, b.angular / .7) * lit) }
    // Mirar de frente al Sol también reduce la visibilidad del fondo
    const facing = tmp.copy(this.sun.rel).normalize().dot(fwd.set(0, 0, -1).applyQuaternion(this.ctx.input.gyro.head).applyQuaternion(this.flight.quat))
    g = Math.max(g, Math.max(0, facing - .55) * 2 * this.sky.uGlare.uVis.value * this.sky.uGlare.uPow.value * .85)
    this.dazzle += (g - this.dazzle) * Math.min(1, dt * 1.8)
    const h = this.ctx.renderer.domElement.clientHeight || 900
    this.sky.update(this.flight.pos, this.days, xr ? Math.max(.8, (this.ctx.renderer.xr.getBaseLayer() as XRWebGLLayer | null)?.framebufferHeight ?? 1700) / 1100 : this.ctx.renderer.getPixelRatio() * Math.max(.8, Math.min(1.5, h / 950)), this.clock, this.sun, this.dazzle)
    this.updateOrbits(); this.sky.belt.visible = this.layers.belt && !this.landing.low; this.sky.constellations.visible = this.layers.constellations && !(this.landing.low && this.landing.site?.air && this.landing.elevation > -.1)
    this.sound.update(dt, this.landing); if (xr) this.panel.update(dt); else this.hud.update()
  }
  private neighbours(b: BodyView) {
    const root = b.data.parent ?? b.data.id
    return this.bodies.filter(o => o !== b && o !== this.sun && (o.data.id === root || o.data.parent === root))
  }

  // --- selección ----------------------------------------------------------------
  private screenRay(n: Vector2): Ray {
    const c = this.ctx.camera, dir = new Vector3(n.x, n.y, .5).applyMatrix4(c.projectionMatrixInverse).normalize().applyQuaternion(c.getWorldQuaternion(new Quaternion()))
    return { origin: new Vector3(), dir }
  }
  visibleFromShip(b: BodyView) {
    for (const o of this.bodies) if (o !== b && o.dist < b.dist && o.rel.angleTo(b.rel) < o.angular * .985) return false
    return true
  }
  pick(r: Ray, tolerance: number) {
    let best: BodyView | null = null, score = Infinity
    for (const b of this.bodies) {
      const a = r.dir.angleTo(b.rel) - b.angular; if (a > tolerance || !this.visibleFromShip(b) || !this.labelled(b) && b.angular < .004) continue
      const s = a < 0 ? b.dist * 1e-12 : a; if (s < score) { best = b; score = s }
    }
    return best
  }
  /** Las lunas se rotulan solo cuando se distinguen de su planeta. */
  labelled(b: BodyView) { return this.landing.labels(b) && (!b.data.parent || b === this.selected || b.local.length() / this.byId[b.data.parent].dist > .03) }
  constellationDirs() { return this.sky.data.labels.map(([name, ra, de]) => ({ name, dir: radec(ra, de).applyQuaternion(this.sky.group.quaternion) })) }

  async toggleGyro() {
    const g = this.ctx.input.gyro; if (g.active) { g.stop(this.flight.quat); return this.landing.absorb() }
    const r = await g.start()
    this.hud.notice({ activo: this.landing.active ? WALK : 'Mueve el teléfono para mirar. La palanca avanza hacia donde miras.', repetir: 'Permiso concedido. Toca otra vez «Usar giroscopio».', rechazado: 'No se autorizó el sensor de movimiento. Puedes permitirlo al recargar la página o en los ajustes del navegador.', 'sin sensor': 'Aquí no se recibe el sensor de movimiento. Abre el enlace en Safari o Chrome, fuera de otras aplicaciones.' }[r])
  }

  onXR(on: boolean) { this.ctx.input.gyro.stop(this.flight.quat); this.landing.absorb(); this.ctx.camera.position.set(0, 0, 0); this.ctx.camera.clearViewOffset(); this.hud.root.hidden = on; this.panel.enter(on) }
  dispose() { if (this.sound.ctx) void this.sound.ctx.close(); this.bodies.forEach(b => { b.dispose(); b.group.removeFromParent() }); this.hud.root.remove(); this.panel.dispose() }
}
const WALK = 'Mueve el teléfono para mirar. Camina, o marcha en tu lugar, y avanzarás hacia donde miras. Cuida el espacio a tu alrededor.'
const tmp = new Vector3(), fwd = new Vector3()
