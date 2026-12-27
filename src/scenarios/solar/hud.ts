import { Quaternion, Vector3 } from 'three'
import type { BodyView } from './body'
import { TOUR, type Layer, type SolarScenario } from './index'
import { M } from './body'
import { sitesOf, type Moment, type Site } from './surface'
import { Gyro } from '../../core/gyro'
import { dateText, distance, duration, num, rateName, timeText, velocity } from './format'

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
const LAYERS: [Layer, string, string][] = [
  ['labels', 'Nombres', ''], ['orbits', 'Órbitas', ''], ['belt', 'Asteroides', '14.485 asteroides reales, con brillo aumentado'],
  ['constellations', 'Constelaciones', ''], ['ambient', 'Aclarar lado nocturno', 'Ayuda visual: no ocurre en la realidad'],
]

/** Interfaz de escritorio y teléfono. */
export class Hud {
  root = el('div', 'hud')
  private dests = el('nav', 'dests'); private card = el('section', 'card'); private labels = el('div', 'labels')
  private live: [HTMLElement, () => string][] = []
  private tags = new Map<BodyView, HTMLButtonElement>(); private stars: { e: HTMLElement; dir: Vector3 }[] = []
  private date = el('strong'); private rate = el('span'); private speed = el('strong'); private where = el('span')
  private pause = this.button('Pausar', () => this.s.togglePause()); private orbitBtn = this.button('Orbitar', () => this.s.orbit())
  private power = el('input'); private powerBox!: HTMLElement; private jump = this.button('Saltar', () => this.s.landing.jump()); private stone = this.button('Tomar piedra', () => {}); private trial = this.button('Martillo y pluma', () => this.s.landing.toss?.experiment()); private heli = this.button('Volar helicóptero', () => this.s.landing.pilot()); private rise = this.hold('Subir', 1); private sink = this.hold('Bajar', -1); private car = this.button('Conducir rover', () => this.s.landing.ride()); private view = this.button('Ver desde el suelo', () => this.s.landing.camera()); private side = el('div', 'side'); private flying = el('p', 'flying'); private tourBar = el('div', 'tour'); private snd!: HTMLButtonElement; private note = el('p', 'note'); private noteT = 0; private tick = -1e9

  constructor(private s: SolarScenario) {
    const top = el('header'), menu = el('details', 'menu')
    menu.append(el('summary', '', 'Capas'))
    const box = el('div', 'pop')
    for (const [id, name, hint] of LAYERS) {
      const l = el('label'), c = el('input'); c.type = 'checkbox'; c.id = 'capa-' + id; c.checked = s.layers[id]; c.onchange = () => s.setLayer(id, c.checked)
      const t = el('span', '', name); if (hint) t.append(el('small', '', hint)); l.append(c, t); box.append(l)
    }
    { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.id = 'capa-sonido'; c.onchange = () => s.sound.toggle(c.checked); const t = el('span', '', 'Sonido'); t.append(el('small', '', 'Solo en tierra: en el espacio hay silencio')); l.append(c, t); box.append(l)
      const m = this.button('', () => s.sound.toggle()); m.classList.add('snd'); s.sound.onChange = () => { const on = s.sound.on; c.checked = on; m.classList.toggle('mute', !on); m.ariaLabel = m.title = on ? 'Silenciar (M)' : 'Activar el sonido (M)' }
      m.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path class="w" d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6"/><path class="x" d="m16 9.5 5 5m0-5-5 5"/></svg>'; s.sound.onChange(); this.snd = m }
    menu.append(box)
    const pl = el('details', 'menu places'); pl.append(el('summary', '', 'Lugares')); const plBox = el('div', 'pop'); plBox.append(el('p', 'tip', 'Elige un lugar para viajar y descender.'))
    for (const b of s.bodies) for (const x of sitesOf(b.data.id)) { const q = this.button(x.short, () => { pl.open = false; this.dests.classList.remove('open'); this.go(b, x) }); q.append(el('small', '', b.data.name)); q.style.setProperty('--c', b.data.color); plBox.append(q) }
    pl.append(plBox)
    const ev = el('details', 'menu'); ev.append(el('summary', '', 'Eventos')); const evBox = el('div', 'pop')
    for (const [t, f] of [['Próximo eclipse de Sol', () => s.eclipse('solar')], ['Próximo eclipse de Luna', () => s.eclipse('lunar')], ['Volver a la fecha actual', () => s.now()]] as [string, () => void][]) evBox.append(this.button(t, () => { ev.open = false; f() }))
    ev.append(evBox)
    const help = el('details', 'menu'); help.append(el('summary', '', 'Controles')); const h = el('div', 'pop keys')
    for (const [k, t] of [['Arrastrar', 'mirar alrededor'], ['W A S D', 'avanzar y desplazarse'], ['R F', 'subir y bajar'], ['Q E', 'inclinar la nave'], ['Rueda', 'potencia de los motores'], ['Espacio', 'impulso ×4'], ['0 a 9', 'viajar al Sol o a un planeta'], ['O', 'entrar en órbita'], [', y .', 'ritmo del tiempo'], ['P', 'pausar'], ['L', 'aterrizar o despegar'], ['M', 'activar o silenciar el sonido'], ['E', 'tomar una piedra; mantén y suelta para lanzarla'], ['T', 'soltar un martillo y una pluma'], ['V', 'conducir el rover, en tierra'], ['I', 'volar el helicóptero, en tierra'], ['Espacio F', 'subir y bajar el helicóptero'], ['C', 'cambiar la vista del rover o del helicóptero'], ['H', 'ocultar la interfaz']]) { const r = el('div'); r.append(el('kbd', '', k), el('span', '', t)); h.append(r) }
    h.append(el('p', '', 'En tierra: W A S D para caminar, Mayús para correr y Espacio para saltar. En el rover, W acelera, S frena y retrocede, A y D giran, Mayús acelera más y Espacio frena.'))
    if (Gyro.supported) h.append(el('p', '', 'En tierra y con el giroscopio activo, cada paso que das avanza 1,4 m, cerca del doble de lo que caminas. Si tienes poco espacio, marcha en tu lugar.'))
    h.append(el('p', '', 'En el teléfono: un dedo para mirar o el giroscopio para hacerlo moviendo el equipo, dos dedos para ajustar la potencia y la palanca para avanzar. En visor VR: palanca izquierda para volar, derecha para girar y subir, gatillo para elegir.'))
    const cr = el('p', '', 'Fuentes: ')
    const links = [['Lista completa de fuentes y licencias', './creditos.txt'], ['Solar System Scope (CC BY 4.0)', 'https://www.solarsystemscope.com/textures/'], ['NASA y USGS Astrogeology', 'https://astrogeology.usgs.gov/search'], ['JPL Solar System Dynamics', 'https://ssd.jpl.nasa.gov/'], ['catálogo HYG (CC BY-SA 4.0)', 'https://codeberg.org/astronexus/hyg'], ['d3-celestial', 'https://github.com/ofrohn/d3-celestial'], ['terreno lunar: NASA/GSFC/Arizona State University', 'https://www.lroc.asu.edu/'], ['Atacama y río Baker: contienen datos Copernicus Sentinel modificados 2026', 'https://dataspace.copernicus.eu/']]
    links.forEach(([t, u], i) => { const a = el('a', '', t); a.href = u; a.target = '_blank'; a.rel = 'noopener'; cr.append(a, i < links.length - 1 ? ', ' : '.') })
    h.append(cr); help.append(h)
    const list = this.button('Destinos', () => { this.dests.classList.toggle('open'); this.card.classList.remove('open') }); list.classList.add('only-small')
    const tour = this.button('Recorrido', () => s.startTour()); tour.append(el('span', 'larga', '\u00a0guiado'))
    tour.classList.add('only-big'); top.append(list, pl, tour, ev, menu, help, this.snd)
    const pops = [pl, menu, ev, help]; for (const d of pops) d.addEventListener('toggle', () => { if (d.open) for (const o of pops) if (o !== d) o.open = false })
    s.ctx.renderer.domElement.addEventListener('pointerdown', () => { for (const o of pops) o.open = false; this.dests.classList.remove('open') })

    const foot = el('footer'), clock = el('div', 'clock'), eng = el('div', 'engine'), ctl = el('div', 'ctl')
    const slower = this.button('−', () => s.setRate(s.rateIndex - 1)), faster = this.button('+', () => s.setRate(s.rateIndex + 1))
    slower.ariaLabel = 'Más lento o hacia atrás'; faster.ariaLabel = 'Más rápido'
    const pick = el('input'); pick.type = 'date'; pick.id = 'fecha'; pick.min = '1700-01-01'; pick.max = '2299-12-31'; pick.ariaLabel = 'Ir a una fecha'; pick.onchange = () => { if (pick.value) s.setTime(Date.parse(pick.value + 'T12:00:00Z')) }
    ctl.append(slower, this.pause, faster, pick); const read = el('div', 'read'); read.append(this.date, this.rate); clock.append(ctl, read)
    this.power.type = 'range'; this.power.id = 'potencia'; this.power.min = '0'; this.power.max = '1'; this.power.step = '.01'; this.power.ariaLabel = 'Potencia de los motores'; this.power.oninput = () => s.ctx.input.setThrottle(+this.power.value)
    const r2 = el('div', 'read'); r2.append(this.speed, this.where); const p = el('label', 'power'); p.append(el('span', '', 'Potencia'), this.power); this.powerBox = p; eng.append(r2, p, this.orbitBtn); foot.append(clock, eng)

    this.note.setAttribute('role', 'status')
    this.root.append(this.labels, top, this.dests, this.card, this.tourBar, this.note, foot, this.stick(), this.flying); this.jump.classList.add('jump'); this.jump.hidden = this.stone.hidden = this.trial.hidden = true; this.throwing(); this.flying.setAttribute('aria-hidden', 'true')
    for (const b of [this.heli, this.car, this.rise, this.sink, this.view]) b.hidden = true; this.rise.classList.add('stone', 'rise'); this.sink.classList.add('stone', 'sink'); this.side.append(this.jump, this.sink, this.rise, this.stone, this.trial, this.view, this.heli, this.car); if (Gyro.supported) this.side.append(this.gyro()); this.root.append(this.side); s.ctx.ui.append(this.root)
    for (const b of s.bodies) { const t = el('button', 'tag' + (b.data.parent ? ' minor' : ''), b.data.name); t.tabIndex = -1; t.style.setProperty('--c', b.data.color); t.onclick = () => s.select(b); this.tags.set(b, t); this.labels.append(t) }
    for (const c of s.constellationDirs()) { const e = el('i', 'con', c.name); this.stars.push({ e, dir: c.dir }); this.labels.append(e) }
    this.sync()
  }
  /** Botón que actúa mientras se mantiene presionado. */
  private hold(t: string, v: number) {
    const b = this.button(t, () => {}), off = () => { if (this.s.ctx.input.touchLift === v) this.s.ctx.input.touchLift = 0; b.classList.remove('on') }
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); this.s.ctx.input.touchLift = v; b.classList.add('on') }; b.onpointerup = b.onpointercancel = off; b.oncontextmenu = e => e.preventDefault()
    b.onkeydown = e => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); this.s.ctx.input.touchLift = v } }; b.onkeyup = off; b.onblur = off; return b
  }
  private button(t: string, f: () => void) { const b = el('button', '', t); b.type = 'button'; b.onclick = f; return b }

  /** Un toque toma la piedra; mantener presionado acumula fuerza y al soltar se lanza. */
  private throwing() {
    const b = this.stone, t = () => this.s.landing.toss; b.classList.add('stone'); let down = false
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); if (t()?.held) { down = true; t()!.charge(true) } }
    b.onpointerup = () => { if (down) { down = false; t()?.charge(false) } else this.s.takeStone() }
    b.onpointercancel = () => { if (down) { down = false; t()?.charge(false) } }
    b.onclick = e => { if (e.detail !== 0) return; const q = t(); if (q?.held) q.launch(11, 0); else this.s.takeStone() }          // teclado y lectores de pantalla
    b.oncontextmenu = e => e.preventDefault()
  }
  private gyro() {
    const g = this.s.ctx.input.gyro, b = this.button('Usar giroscopio', () => this.s.toggleGyro()); b.classList.add('gyro')
    g.onChange = () => { b.textContent = g.active ? 'Detener giroscopio' : 'Usar giroscopio'; b.classList.toggle('on', g.active) }
    return b
  }
  private stick() {
    const base = el('div', 'stick'), knob = el('div'); base.append(knob); let id = -1
    const set = (e: PointerEvent) => { const r = base.getBoundingClientRect(), k = r.width / 2; let x = (e.clientX - r.left) / k - 1, y = (e.clientY - r.top) / k - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l } knob.style.transform = `translate(${x * 34}px,${y * 34}px)`; this.s.ctx.input.setTouchStick(x, y) }
    const end = () => { id = -1; knob.style.transform = ''; this.s.ctx.input.setTouchStick(0, 0) }
    base.onpointerdown = e => { id = e.pointerId; base.setPointerCapture(id); set(e) }; base.onpointermove = e => { if (e.pointerId === id) set(e) }; base.onpointerup = base.onpointercancel = end
    return base
  }

  showBody(b: BodyView | null) {
    const s = this.s; this.live = []; this.card.replaceChildren(); this.card.hidden = !b
    this.dests.replaceChildren()
    const root = b ? b.data.parent ?? b.data.id : ''
    for (const x of s.bodies.filter(x => !x.data.parent)) {
      this.dests.append(this.dest(x, b))
      const moons = s.bodies.filter(m => m.data.parent === x.data.id)
      if (x.data.id === root && moons.length) { const g = el('div', 'moons'); g.append(...moons.map(m => this.dest(m, b))); this.dests.append(g) }
    }
    if (!b) return
    if (s.landing.active && b === s.landing.body) return this.showSite(b)
    const d = b.data, head = el('div', 'head'), h = el('h2', '', d.name), kind = d.parent ? `Luna de ${art(s.byId[d.parent].data.name)}` : d.kind[0].toUpperCase() + d.kind.slice(1)
    head.append(h, el('p', 'kind', kind)); head.onclick = () => this.card.classList.toggle('open')
    const go = this.button('Viajar', () => { s.tour = null; s.travel(b); this.card.classList.remove('open') }); go.className = 'go'; go.append(el('span', 'larga', `\u00a0${to(d.name)}`))
    const acts = el('div', 'acts'), sites = sitesOf(d.id); acts.append(go); if (sites.length === 1) { const l = this.button(sites[0].clouds ? 'Descender' : 'Aterrizar', () => this.go(b, sites[0])); l.classList.add('land'); l.append(el('span', 'larga', `: ${sites[0].short}`)); acts.append(l) }
    const pick = el('div', 'sites'); if (sites.length > 1) pick.append(el('span', '', 'Aterrizar en'), ...sites.map(x => this.button(x.short, () => this.go(b, x))))
    const dl = el('dl'), row = (k: string, v: string | (() => string)) => { const r = el('div'), dd = el('dd'); r.append(el('dt', '', k), dd); dl.append(r); if (typeof v === 'string') dd.textContent = v; else { dd.textContent = v(); this.live.push([dd, v]) } }
    row('Distancia a la nave', () => distance(Math.max(0, b.dist - d.R)))
    if (d.id !== 'sun') {
      row('Distancia al Sol', () => distance(b.pos.length())); row('La luz del Sol tarda', () => duration(b.pos.length() / 299792.458))
    }
    row('Diámetro', `${num(d.R * 2, d.R < 50 ? 1 : 0)} km` + (d.id === 'earth' ? '' : ` (${num(d.R / 6378.14, d.R > 6000 ? 1 : 3)} veces la Tierra)`))
    const g = d.gm / d.R ** 2 * 1000; row('Gravedad', `${num(g, g < .1 ? 4 : 2)} m/s²` + (g > .1 && d.id !== 'earth' ? `: 70 kg se sentirían como ${num(70 * g / 9.8, g < 1 ? 1 : 0)}` : ''))
    if (d.day) row('Día', d.day); if (d.year) row(d.parent ? 'Órbita' : 'Año', d.year); if (d.temp) row('Temperatura', d.temp); if (d.moons) row('Lunas', d.moons)
    const look = el('p', 'look'); look.append(el('b', '', 'Qué observar. '), d.look)
    const body = el('div', 'body'); body.append(el('p', '', d.text), look, dl); this.card.append(head, acts); if (sites.length > 1) this.card.append(pick); this.card.append(body)
  }
  private go(b: BodyView, x: Site) { this.s.land(b, x.id); this.card.classList.remove('open') }
  /** Ficha del lugar mientras se está en tierra. */
  private showSite(b: BodyView) {
    const s = this.s, L = s.landing, i = L.site!, d = b.data, head = el('div', 'head'), kind = el('p', 'kind'); this.live.push([kind, () => L.landed ? `${i.clouds ? 'Atmósfera' : 'Superficie'} de ${art(d.name)}` : L.status])
    kind.textContent = this.live[0][1](); head.append(el('h2', '', i.name), kind); head.onclick = () => this.card.classList.toggle('open')
    const acts = el('div', 'acts'), go = this.button(L.landed || L.phase === 'ascenso' ? 'Despegar' : 'Cancelar', () => L.leave()); go.className = 'go'; acts.append(go); const others = sitesOf(d.id).filter(x => x !== i), pick = el('div', 'sites'); if (others.length) pick.append(el('span', '', 'También aquí'), ...others.map(x => this.button(x.short, () => this.go(b, x))))
    const day = el('div', 'day'); for (const m of ['amanecer', 'mediodía', 'atardecer', 'noche'] as Moment[]) day.append(this.button(cap(m), () => { L.moment(m); this.card.classList.remove('open') }))
    const dl = el('dl'), row = (k: string, v: string | (() => string)) => { const r = el('div'), dd = el('dd', '', typeof v === 'string' ? v : v()); r.append(el('dt', '', k), dd); dl.append(r); if (typeof v !== 'string') this.live.push([dd, v]) }
    const g = d.gm / d.R ** 2 * 1000, deg = (x: number, a: string, c: string) => `${num(Math.abs(x), 2)}° ${x < 0 ? c : a}`
    row('Altura del Sol', () => { const e = L.elevation * 57.2958; return e < -.3 ? `${num(-e)}° bajo el horizonte` : `${num(e)}° sobre el horizonte` })
    row('Gravedad', `${num(g / 9.81, 2)} veces la terrestre`); row('Temperatura', i.temp); row('Presión', i.press); row('Coordenadas', i.lon ? `${deg(i.lat, 'norte', 'sur')}, ${deg(i.lon > 180 ? i.lon - 360 : i.lon, 'este', 'oeste')}` : `Latitud ${deg(i.lat, 'norte', 'sur')}`)
    const look = el('p', 'look'); look.append(el('b', '', 'Qué observar. '), i.look); const body = el('div', 'body'); body.append(day, el('p', '', i.text), look, dl, el('p', 'real', i.real), el('p', 'real', 'Sonido: ' + i.sound.note)); if (others.length) body.append(pick); this.card.append(head, acts, body)
  }
  arrive() { this.notice(this.s.ctx.input.gyro.active ? 'Camina, o marcha en tu lugar, y avanzarás hacia donde miras. También puedes usar la palanca. Cuida el espacio a tu alrededor.' : matchMedia('(pointer: coarse)').matches ? 'Camina con la palanca y arrastra para mirar. Para ir más lejos, usa el rover o el helicóptero.' : 'Camina con W A S D, corre con Mayús y salta con Espacio. Con V conduces el rover y con I vuelas el helicóptero.') }
  private dest(x: BodyView, sel: BodyView | null) { const e = this.button(x.data.name, () => { this.s.tour = null; this.s.travel(x); this.dests.classList.remove('open') }); e.style.setProperty('--c', x.data.color); if (x === sel) e.setAttribute('aria-current', 'true'); return e }

  notice(t: string) { this.note.textContent = t; this.noteT = performance.now() + 14000 }
  toggleUi() { this.root.classList.toggle('clean'); if (this.root.classList.contains('clean')) this.notice('Interfaz oculta. Presiona H para mostrarla.') }
  sync() {
    const s = this.s; this.pause.textContent = s.paused ? 'Continuar' : 'Pausar'; this.orbitBtn.textContent = s.flight.mode === 'órbita' ? 'Salir de la órbita' : 'Orbitar'; this.orbitBtn.classList.toggle('on', s.flight.mode === 'órbita')
    const on = s.landing.active; this.orbitBtn.hidden = this.powerBox.hidden = on; const q = s.landing.toss, h = s.landing.heli, fly = s.landing.piloting, r = s.landing.rover, ride = s.landing.driving, busy = fly || ride; this.jump.hidden = !s.landing.landed || busy; this.heli.hidden = !h || ride; this.car.hidden = !r || fly; this.car.textContent = ride ? 'Bajar del rover' : 'Conducir rover'; this.car.classList.toggle('on', ride); this.heli.textContent = fly ? h!.flight.up ? 'Dejar el mando' : 'Bajar aquí' : 'Volar helicóptero'; this.root.classList.toggle('piloto', busy); this.rise.hidden = this.sink.hidden = !fly; this.view.hidden = !busy; this.view.textContent = ride ? r!.mast ? 'Ver desde atrás' : 'Ver desde el mástil' : h?.aboard && h.close ? 'Ver desde el suelo' : h?.close ? 'Ver desde a bordo' : 'Ver de cerca'; this.stone.hidden = this.trial.hidden = !q; this.stone.textContent = q?.held ? 'Lanzar' : 'Tomar piedra'; this.trial.disabled = !!q?.dropping; this.root.classList.toggle('tierra', on)
    this.tourBar.replaceChildren(); if (s.tour) this.tourBar.append(el('span', '', `Recorrido: ${s.tour.i + 1} de ${TOUR.length}`), this.button('Siguiente', () => s.nextStop()), this.button('Terminar', () => s.endTour()))
  }

  private lastMode = ''; private shift = 0
  update() {
    const s = this.s, f = s.flight
    if (f.mode !== this.lastMode) { this.lastMode = f.mode; this.sync() }
    if (this.note.textContent && performance.now() > this.noteT) this.note.textContent = ''
    const q = s.landing.toss, fly = s.landing.piloting ? s.landing.heli!.flight.live : s.landing.driving ? s.landing.rover!.drive.live : ''; this.stone.style.setProperty('--p', String(q?.power ?? 0)); const live = fly || (q?.live ?? ''); if (this.flying.textContent !== live) { if (!this.flying.textContent && !fly) this.note.textContent = ''; this.flying.textContent = live }
    if (performance.now() - this.tick > 110) {
      this.tick = performance.now()
      this.date.textContent = `${dateText(s.time)}, ${timeText(s.time)}`
      this.rate.textContent = s.paused ? 'En pausa' : s.live ? 'Fecha y hora actuales' : cap(rateName(s.rateIndex))
      this.speed.textContent = f.mode === 'viaje' ? `${velocity(f.speed)} hacia ${f.target!.data.name}` : velocity(f.speed)
      const L = s.landing; if (L.active) { this.speed.textContent = L.busy ? 'Al mando' : L.landed ? 'A pie' : L.status; this.where.textContent = L.piloting ? 'Helicóptero Ingenuity' : L.driving ? 'Rover Perseverance' : L.landed ? `Salto de ${num(3.645 / (L.body!.data.gm / L.body!.data.R ** 2 * 1000), 1)} m de altura` : L.phase === 'espera' ? L.body!.data.name : `${distance(Math.max(0, L.alt / 1000))} de altura` }
      else { const n = f.nearest(); this.where.textContent = f.mode === 'órbita' ? `Órbita ${f.frame.data.name === 'Sol' ? 'al Sol' : 'a ' + art(f.frame.data.name)}: ${duration(f.orbitPeriod())} por vuelta` + (s.rate === 1 ? '. Acelera el tiempo con +' : '') : f.speed > 299792 ? 'Más rápido que la luz: licencia de navegación' : n.dist < n.body.data.R * 4 ? `${distance(n.dist)} sobre ${art(n.body.data.name)}` : `A ${distance(n.dist)} ${n.body.data.name === 'Sol' ? 'del Sol' : 'de ' + art(n.body.data.name)}` }
      if (document.activeElement !== this.power) this.power.value = String(s.ctx.input.throttle)
      for (const [e, v] of this.live) e.textContent = v()
    }
    // Centra la vista en el espacio libre entre la lista y la ficha
    const c = s.ctx.camera, dom = s.ctx.renderer.domElement, W = dom.clientWidth, H = dom.clientHeight
    const want = W > 860 && H > 500 && !this.root.classList.contains('clean') && document.body.classList.contains('volando') ? Math.min(125, W * .1) : 0
    this.shift += (want - this.shift) * .08; c.setViewOffset(W, H, this.shift, 0, W, H)
    this.place()
  }
  /** Ubica los rótulos y oculta los que se superponen; tienen prioridad el astro elegido y los más cercanos. */
  private place() {
    const s = this.s, cam = s.ctx.camera, W = s.ctx.renderer.domElement.clientWidth, H = s.ctx.renderer.domElement.clientHeight
    const inv = cam.getWorldQuaternion(new Quaternion()).invert(), fy = H / 2 / Math.tan(cam.fov * Math.PI / 360), used: [number, number, number][] = []
    const proj = (v: Vector3) => { v.applyQuaternion(inv); return v.z > -1e-9 * v.length() ? null : [W / 2 - this.shift + v.x / -v.z * fy, H / 2 - v.y / -v.z * fy] }
    const order = [...s.bodies].sort((a, b) => +(b === s.selected) - +(a === s.selected) || +!!a.data.parent - +!!b.data.parent || b.angular - a.angular)
    for (const b of order) {
      const t = this.tags.get(b)!; let p: number[] | null = null
      if (s.layers.labels && b.angular < .16 && s.labelled(b) && s.visibleFromShip(b)) p = proj(tmp.copy(b.rel).multiplyScalar(M))
      if (p) { p[1] += Math.tan(b.angular) * fy + 6; const w = b.data.name.length * 8 + 16; if (p[0] < -20 || p[0] > W + 20 || p[1] > H || p[1] < 0 || used.some(u => Math.abs(u[0] - p![0]) < (u[2] + w) / 2 && Math.abs(u[1] - p![1]) < 22)) p = null; else used.push([p[0], p[1], w]) }
      t.hidden = !p; if (p) { t.style.transform = `translate(-50%,0) translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`; t.classList.toggle('sel', b === s.selected) }
    }
    for (const c of this.stars) {
      const p = s.layers.constellations ? proj(tmp.copy(c.dir)) : null, ok = p && p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H && !s.bodies.some(b => b.angular > .03 && b.rel.angleTo(c.dir) < b.angular)
      c.e.hidden = !ok; if (ok) c.e.style.transform = `translate(-50%,-50%) translate(${p![0].toFixed(1)}px,${p![1].toFixed(1)}px)`
    }
  }
}
const tmp = new Vector3(), cap = (t: string) => t[0].toUpperCase() + t.slice(1)
export const to = (n: string) => n === 'Tierra' || n === 'Luna' ? 'a la ' + n : n === 'Sol' ? 'al Sol' : 'a ' + n
const art = (n: string) => n === 'Tierra' || n === 'Luna' ? 'la ' + n : n === 'Sol' ? 'el Sol' : n
