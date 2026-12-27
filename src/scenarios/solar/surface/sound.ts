import { HUM } from './heli'
import type { Landing } from './index'
import type { Ground, Site } from './sites'

type Loop = { src: AudioBufferSourceNode; f: BiquadFilterNode; g: GainNode; p: StereoPannerNode }
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), KEY = 'sonido'
const read = () => { try { return localStorage.getItem(KEY) !== 'no' } catch { return true } }
/** Timbre de los pasos: frecuencia central (Hz), duración (s) e intensidad. */
const STEP: Record<Ground['kind'] | 'plataforma', [number, number, number]> = { mars: [900, .10, .30], moon: [500, .1, .3], mercury: [600, .1, .3], earth: [1500, .10, .34], venus: [500, .09, .42], patagonia: [1900, .12, .30], titan: [700, .13, .42], io: [700, .1, .3], enceladus: [1500, .1, .2], pluto: [1300, .1, .25], estambul: [1250, .055, .30], plataforma: [330, .16, .42] }

/**
 * Paisaje sonoro sintetizado en el navegador: no usa grabaciones. El viento, el agua y los truenos parten de ruido filtrado.
 * Donde no hay aire solo se oye el traje y lo que llega por las botas.
 */
export class Sound {
  on = read(); onChange: () => void = () => {}
  ctx: AudioContext | null = null; out: GainNode | null = null
  private white!: AudioBuffer; private brown!: AudioBuffer; private bus: GainNode | null = null; private site: Site | null = null
  private wind: Loop[] = []; private water: Loop[] = []; private falls: Loop[] = []; private roar: Loop | null = null; private rumble: Loop | null = null; private breath: Loop | null = null; private suit: Loop | null = null
  private t = 0; private gust = .5; private aim = .5; private next = 0; private probe = 0; private last = { x: 0, z: 0, alt: 0 }; private walked = 0; private flying = false; private phase = 0; private near = { g: 0, pan: 0, sd: -99 }; private bubble = 0

  /** Los navegadores solo permiten sonido después de un gesto; se llama en cada uno. */
  unlock() {
    if (!this.on) return
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ latencyHint: 'interactive' }) } catch { return }
      const c = this.ctx, lim = c.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 8; this.out = c.createGain(); this.out.gain.value = .9; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 45; this.out.connect(hp).connect(lim).connect(c.destination); this.buffers(c)
      document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else if (this.on) void c.resume() })
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }
  toggle(on = !this.on) {
    this.on = on; try { localStorage.setItem(KEY, on ? 'sí' : 'no') } catch { /* sin almacenamiento: vale para esta visita */ }
    if (on) this.unlock(); if (this.ctx && this.out) { this.out.gain.setTargetAtTime(on ? .9 : 0, this.ctx.currentTime, .08); if (!on) setTimeout(() => { if (!this.on) void this.ctx!.suspend() }, 500) }
    this.onChange()
  }
  private buffers(c: BaseAudioContext) {
    const mk = (sec: number, f: () => number) => { const n = Math.round(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0), m = Math.round(c.sampleRate * .25), h = new Float32Array(n + m); for (let i = 0; i < h.length; i++) h[i] = f(); for (let i = 0; i < n; i++) d[i] = i < m ? h[i] * Math.sqrt(i / m) + h[n + i] * Math.sqrt(1 - i / m) : h[i]; return b }          // el final se funde con el inicio
    let b = 0; this.white = mk(5.3, () => Math.random() * 2 - 1); this.brown = mk(7.1, () => { b = (b + (Math.random() * 2 - 1) * .022) * .997; return clamp(b * 4.2, -1, 1) })
  }
  private loop(buf: AudioBuffer, type: BiquadFilterType, freq: number, q = .7): Loop {
    const c = this.ctx!, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); src.buffer = buf; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0
    src.connect(f).connect(g).connect(p).connect(this.bus!); src.start(0, Math.random() * buf.duration); return { src, f, g, p }
  }
  private set(l: Loop | null, g: number, pan = 0, tc = .25, freq = 0) { if (!l) return; const t = this.ctx!.currentTime; l.g.gain.setTargetAtTime(g, t, tc); l.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, .12); if (freq) l.f.frequency.setTargetAtTime(freq, t, tc) }

  private build(s: Site | null) {
    const c = this.ctx!, old = this.bus, all = [...this.wind, ...this.water, ...this.falls, this.roar, this.rumble, this.breath, this.suit]
    if (old) { old.gain.setTargetAtTime(0, c.currentTime, .35); setTimeout(() => { all.forEach(l => l?.src.stop()); old.disconnect() }, 2500) }
    this.bus = null; this.wind = []; this.water = []; this.falls = []; this.roar = this.rumble = this.breath = this.suit = null; this.site = s; if (!s) return
    const o = s.sound, bus = this.bus = c.createGain(); bus.gain.value = 1; bus.connect(this.out!)
    if (o.air) this.roar = this.loop(this.brown, 'lowpass', 500)
    if (o.wind) { const p = o.pitch ?? 300; this.wind = [this.loop(this.brown, 'bandpass', p, .5), this.loop(this.white, 'bandpass', p * 2.2, 1.6), this.loop(this.white, 'bandpass', p * 3.4, 9)] }
    if (s.water) { const k = s.water.kind; this.water = k === 'lava' ? [this.loop(this.brown, 'bandpass', 120, .5)] : [this.loop(this.brown, 'bandpass', k === 'metano' ? 260 : 420, .5), this.loop(this.white, 'bandpass', k === 'metano' ? 700 : 1500, .6)] }
    if (s.plumes) this.falls = s.plumes.jet ? [this.loop(this.brown, 'bandpass', 105, .5)] : [this.loop(this.brown, 'lowpass', 240), this.loop(this.white, 'bandpass', 950, .35)]
    if (o.rumble && !s.plumes) this.rumble = this.loop(this.brown, 'lowpass', 70)
    if (!o.air) { this.breath = this.loop(this.white, 'bandpass', 620, 1.1); this.suit = this.loop(this.white, 'lowpass', 210, .4) }
  }

  /** Ruido breve con envolvente: pasos, truenos y chasquidos. */
  private burst(buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number, peak: number, attack: number, decay: number, pan = 0, at = 0) {
    if (!this.bus) return; const c = this.ctx!, t = c.currentTime + at + .005, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; p.pan.value = clamp(pan, -1, 1)
    g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(Math.max(2e-4, peak), t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + attack + decay); s.connect(f).connect(g).connect(p).connect(this.bus); s.start(t, Math.random() * 4); s.stop(t + attack + decay + .05)
  }
  private bird = 1
  private chirp(f: number, peak: number, pan: number, at: number) { if (!this.bus) return; const c = this.ctx!, t = c.currentTime + at + .01, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), d = .045 + Math.random() * .04; p.pan.value = clamp(pan, -1, 1); o.frequency.setValueAtTime(f * .86, t); o.frequency.linearRampToValueAtTime(f * 1.12, t + d * .35); o.frequency.linearRampToValueAtTime(f * .80, t + d); g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(peak, t + d * .3); g.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(g).connect(p).connect(this.bus); o.start(t); o.stop(t + d + .02) }
  private blip(freq: number, peak: number, pan: number) {
    if (!this.bus) return; const c = this.ctx!, t = c.currentTime + Math.random() * .1 + .005, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), d = .03 + Math.random() * .06; p.pan.value = clamp(pan, -1, 1); o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * (1.25 + Math.random() * .6), t + d)
    g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(peak, t + .006); g.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(g).connect(p).connect(this.bus); o.start(t); o.stop(t + d + .02)
  }
  /** Trueno: llega después del relámpago, según la distancia (km), y más grave mientras más lejos. */
  thunder(km: number, pan: number) {
    if (!this.ctx || !this.bus || !this.on) return; const k = clamp(1.25 - km / 55, .25, 1), d = Math.min(15, km / 1.1)
    for (let i = 0; i < 6; i++) this.burst(this.brown, 'lowpass', 150 * k + 50 + Math.random() * 60, .5, (.95 - i * .1) * k * (.6 + Math.random() * .5), .05 + Math.random() * .25, 1.6 + Math.random() * 2.4, pan * .7, d + i * (.35 + Math.random() * .5))
  }

  private get awake() { return this.on && !!this.bus && this.ctx?.state === 'running' }
  /** Golpe de un objeto. El sonido tarda en llegar; sin aire, solo se siente por las botas lo que cae muy cerca. */
  impact(rho: number, c: number, d: number, pan: number, k: number, ice: boolean) {
    if (!this.awake || k < .03) return
    if (rho < 1e-3) { if (d < 3.5) this.burst(this.brown, 'lowpass', 120, .7, .5 * k * (1 - d / 3.5), .006, .12); return }
    const a = Math.min(1, .35 + rho * .6) * k / (1 + d * .09), at = d / c; if (a < .004) return
    this.burst(this.brown, 'lowpass', 260, .7, 1.1 * a, .004, .10, pan, at); this.burst(this.white, 'bandpass', (ice ? 2600 : 1500) / (1 + d * .02), 1.2, .5 * a, .002, .05, pan, at)
  }
  splash(c: number, d: number, pan: number, k: number, thick: boolean) {
    if (!this.awake || !c) return; const a = k / (1 + d * .06), at = d / c, f = thick ? .55 : 1
    this.burst(this.brown, 'lowpass', 420 * f, .6, .9 * a, .012, .22, pan, at); this.burst(this.white, 'bandpass', 1500 * f, .6, .5 * a, .02, thick ? .7 : .42, pan, at + .02)
  }
  whoosh(rho: number, v: number) { if (this.awake && rho > .005) this.burst(this.white, 'bandpass', 500 + v * 45, 1.4, Math.min(.16, .012 * v) * Math.min(1, .3 + rho), .05, .16) }

  private hum: { o: OscillatorNode[]; f: BiquadFilterNode; g: GainNode; p: StereoPannerNode; bus: GainNode; air: Loop } | null = null
  /** Zumbido del Ingenuity: el paso de las aspas, a unos 84 Hz, y el aire que mueven. */
  rotor(k: number, d: number, pan: number, load: number, air: boolean, aboard: boolean) {
    if (!air && !aboard) k = 0                                                             // sin aire solo se oye lo que vibra en el aparato
    if (this.hum && (this.hum.bus !== this.bus || k < .01)) { const h = this.hum, t = this.ctx!.currentTime; this.hum = null; h.g.gain.setTargetAtTime(0, t, .1); h.o.forEach(o => o.stop(t + .8)); h.air.g.gain.setTargetAtTime(0, t, .1); h.air.src.stop(t + .8) }
    if (!this.awake || k < .01) return; const c = this.ctx!, t = c.currentTime
    if (!this.hum) { const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); f.type = 'lowpass'; f.Q.value = .8; g.gain.value = 0; f.connect(g).connect(p).connect(this.bus!); const o = [1, 1.012, 2].map((m, i) => { const q = c.createOscillator(), v = c.createGain(); q.type = i === 2 ? 'triangle' : 'sawtooth'; v.gain.value = [.5, .4, .5][i]; q.connect(v).connect(f); q.start(); return q }); this.hum = { o, f, g, p, bus: this.bus!, air: this.loop(this.white, 'bandpass', 900, .8) } }
    const h = this.hum, a = k * k / (1 + d * .16) * (air ? 1 : .6), hz = HUM * Math.max(.12, k); h.o.forEach((o, i) => o.frequency.setTargetAtTime(hz * [1, 1.012, 2][i], t, .08)); h.f.frequency.setTargetAtTime(air ? 180 + 620 * k / (1 + d * .03) + 160 * load : 190, t, .1); h.g.gain.setTargetAtTime(.30 * a, t, .1); h.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, .1); this.set(h.air, air ? .10 * a * (1 + 1.4 * load) : 0, pan, .1)
  }

  private engine: { o: OscillatorNode[]; f: BiquadFilterNode; g: GainNode; p: StereoPannerNode; bus: GainNode; grit: Loop } | null = null
  /** Motores eléctricos del rover y ruedas sobre el suelo. Sin aire solo llega, apagado, lo que transmite el chasis. */
  motor(k: number, load: number, d: number, pan: number, air: boolean, kind: Ground['kind'] | 'plataforma') {
    if (this.engine && (this.engine.bus !== this.bus || k <= 0)) { const e = this.engine, t = this.ctx!.currentTime; this.engine = null; e.g.gain.setTargetAtTime(0, t, .08); e.o.forEach(o => o.stop(t + .7)); e.grit.g.gain.setTargetAtTime(0, t, .08); e.grit.src.stop(t + .7) }
    if (!this.awake || k <= 0) return; const c = this.ctx!, t = c.currentTime
    if (!this.engine) { const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); f.type = 'lowpass'; f.Q.value = 1.2; g.gain.value = 0; f.connect(g).connect(p).connect(this.bus!); const o = [1, 1.5, 3.01].map((_, i) => { const q = c.createOscillator(), v = c.createGain(); q.type = i ? 'triangle' : 'sawtooth'; v.gain.value = [.30, .45, .30][i]; q.connect(v).connect(f); q.start(); return q }); this.engine = { o, f, g, p, bus: this.bus!, grit: this.loop(this.white, 'bandpass', 700, .6) } }
    const e = this.engine, thin = this.site?.sound.air ?? 0, a = (thin ? Math.min(1, .45 + thin) : .4) / (1 + d * .06), hz = 58 + 330 * k, cut = thin ? thin < .1 ? 900 : 2600 : 210, [tone, , vol] = STEP[kind]
    e.o.forEach((o, i) => o.frequency.setTargetAtTime(hz * [1, 1.5, 3.01][i], t, .12)); e.f.frequency.setTargetAtTime(Math.min(cut, 260 + 1500 * k + 500 * load), t, .1); e.g.gain.setTargetAtTime(a * (.05 + .13 * load + .10 * Math.min(1, k * 2)), t, .12); e.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, .1)
    this.set(e.grit, air ? 0 : a * vol * 1.5 * Math.min(1, k * 2.4) * (.75 + .5 * Math.random()), pan, .09, thin ? tone * (.6 + k) : 170)
  }

  /** Acerca el sonido del cauce al oído: suma la corriente cercana ponderada por velocidad, espuma y distancia. */
  private listen(L: Landing, yaw: number) {
    const v = L.river!, e = L.eye; let g = 0, sx = 0, sz = 0
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, dx = Math.cos(a), dz = Math.sin(a); for (let d = 3; d < 130; d *= 1.7) { const q = v.at(e.x + dx * d, e.z + dz * d); if (q.sd > 0) { const w = (.12 + Math.hypot(q.fx, q.fz) + q.foam * 1.4) / (1 + d * .16); g += w; sx += dx * w; sz += dz * w } } }
    const n = Math.hypot(sx, sz) || 1; this.near.g = clamp(g / 9) / (1 + Math.max(0, e.y - v.level(e.x, e.z) - 4) / 22); this.near.pan = this.side(sx, sz, yaw) * Math.min(1, n / (g || 1)); this.near.sd = v.at(e.x, e.z).sd
  }
  /** −1 a la izquierda, 1 a la derecha, según hacia dónde se mira. */
  private side(x: number, z: number, yaw: number) { const n = Math.hypot(x, z); return n < .01 ? 0 : (x * Math.cos(yaw) - z * Math.sin(yaw)) / n * .75 }

  update(dt: number, L: Landing) {
    if (!this.ctx || !this.on || this.ctx.state !== 'running') return
    const site = L.active && L.phase !== 'espera' ? L.site : null; if (site !== this.site) { this.build(site); this.last.alt = L.alt; this.last.x = L.eye.x; this.last.z = L.eye.z }
    if (!site) return
    this.t += dt; const o = site.sound, yaw = L.heading(), h = L.alt, H = (site.air?.Hr ?? 8) * 1000, dens = o.air ? Math.exp(-h / H) * Math.min(1, o.air) : 0, still = dens * (1 - clamp(h / 1500)), foot = L.landed ? 1 : 0
    // Ráfagas: el viento busca lentamente un nivel que cambia al azar
    if ((this.next -= dt) < 0) { this.next = 1.2 + Math.random() * 4; this.aim = Math.random() ** 1.4 } this.gust += (this.aim - this.gust) * (1 - Math.exp(-dt * .7))
    if (this.wind.length) { const w = o.wind! * still * (1 - (o.gust ?? .5) * (1 - this.gust)), p = o.pitch! * (.75 + .6 * this.gust), a = Math.min(1, o.air), pan = Math.sin(this.t * .07) * .35; this.set(this.wind[0], w * 1.5, pan, .3, p); this.set(this.wind[1], w * .085 * a, -pan, .3, p * 2.2); this.set(this.wind[2], w * .05 * a * this.gust ** 2, pan * .5, .4, p * (3 + this.gust)) }
    // Aire que roza al descender o despegar: crece con la densidad y la rapidez
    const speed = Math.abs(h - this.last.alt) / Math.max(dt, 1e-3); this.last.alt = h; this.set(this.roar, foot ? 0 : clamp(Math.sqrt(dens) * Math.min(1, Math.sqrt(speed / 900)) * .85), 0, .3, 160 + 700 * Math.min(1, Math.sqrt(speed / 3000)))
    if ((this.probe -= dt) < 0) {
      this.probe = .2; const e = L.eye
      if (L.river) { this.listen(L, yaw); const k = this.near.g * (1 - clamp(h / 600)), q = site.water!.kind; if (q === 'lava') this.set(this.water[0], clamp(1.4 * Math.exp(Math.min(0, this.near.sd) / 26)) * .8 * foot, 0, .4); else { const m = q === 'metano' ? .45 : 1; this.set(this.water[0], k * .5 * m, this.near.pan); this.set(this.water[1], k * .26 * m, this.near.pan) } }
      if (site.plumes) {
        let g = 0, sx = 0, sz = 0; for (const [x, z, w] of site.plumes.list) { const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz), q = site.plumes.jet ? w / 300 / (1 + d / 500) : 1 / site.plumes.list.length * Math.min(1.6, (55 / (d + 12)) ** 1.25); g += q; sx += dx / d * q; sz += dz / d * q }
        const pan = this.side(sx, sz, yaw) * Math.min(1, Math.hypot(sx, sz) / g); if (site.plumes.jet) this.set(this.falls[0], clamp(g * .22, 0, .55) * foot); else { const k = clamp(g, 0, 1.6) * (1 - clamp(h / 1200)); this.set(this.falls[0], k * .34, pan * .6); this.set(this.falls[1], k * .30, pan) }
      }
      this.set(this.rumble, (o.rumble ?? 0) * still * .5)
    }
    // Gorriones: series cortas de trinos agudos, más frecuentes con luz
    if (site.birds && foot && (this.bird -= dt) < 0) { const day = clamp(.12 + L.elevation * 5); this.bird = (.5 + Math.random() * 3.4) / day; const n = 1 + (Math.random() * 5 | 0), f = 2900 + Math.random() * 1700, p = Math.random() * 1.8 - .9, a = .004 + .012 * Math.random() ** 2; for (let i = 0; i < n; i++) this.chirp(f * (.92 + Math.random() * .16), a, p, i * (.10 + Math.random() * .07)) }
    // Gorgoteo del agua o crepitar de la lava en la orilla
    if (L.river && foot && (this.bubble -= dt) < 0) {
      const q = site.water!.kind, c = clamp(1 + (this.near.sd + 1) / (q === 'lava' ? 40 : 13)); this.bubble = q === 'agua' ? .05 + Math.random() * .12 : q === 'metano' ? .16 + Math.random() * .4 : .1 + Math.random() * .7
      if (c > 0) { if (q === 'lava') this.burst(this.white, 'lowpass', 260, .8, .30 * c * Math.random(), .004, .05 + Math.random() * .08, Math.random() - .5); else this.blip((q === 'metano' ? 190 : 420) * (1 + Math.random() * 1.7), .035 * c * (.3 + Math.random()), this.near.pan + Math.random() * .5 - .25) }
    }
    // Respiración dentro del traje
    if (this.breath) { this.phase = (this.phase + dt / 4.6) % 1; const x = this.phase, inn = x < .36 ? Math.sin(x / .36 * Math.PI) : 0, out = x > .46 && x < .9 ? Math.sin((x - .46) / .44 * Math.PI) : 0; this.set(this.breath, inn * .12 + out * .16, 0, .05, inn ? 880 : 560); this.set(this.suit, .08, 0, .5) }
    this.steps(L, site, dt)
  }
  private steps(L: Landing, site: Site, dt: number) {
    const e = L.eye, d = Math.hypot(e.x - this.last.x, e.z - this.last.z); this.last.x = e.x; this.last.z = e.z; if (!L.landed || L.busy) { this.walked = 0; this.flying = false; return }
    const [f, len, vol] = STEP[site.ground?.kind ?? 'plataforma'], hit = (k: number) => {
      const wet = L.river && L.depth() > .03; if (!site.sound.air) { this.burst(this.brown, 'lowpass', 140, .7, .75 * k, .008, .13); this.burst(this.white, 'lowpass', 330, .5, .05 * k, .004, .07); return }
      if (wet) { this.burst(this.white, 'bandpass', 900 + Math.random() * 500, .5, .34 * k, .02, .26); this.burst(this.brown, 'lowpass', 300, .5, .4 * k, .01, .16); return }
      this.burst(this.white, 'bandpass', f * (.8 + Math.random() * .4), .8, vol * .8 * k, .006, len); this.burst(this.white, 'bandpass', f * 1.7, 1, vol * .3 * k, .004, len * .6, 0, .035); this.burst(this.brown, 'lowpass', 160, .6, vol * k, .006, .09)
    }
    if (L.airborne) { this.flying = true; return } if (this.flying) { this.flying = false; hit(1.5); return }
    if (d > 5) return; this.walked += d; if (this.walked > clamp(d / Math.max(dt, .001) / 1.8, .78, 4.8)) { this.walked = 0; hit(.8 + Math.random() * .4) }
  }
}
