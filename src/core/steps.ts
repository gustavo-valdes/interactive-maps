/** Avance por paso, en metros: el doble de una caminata tranquila (unos 70 cm), para recorrer más terreno. */
export const STEP = 1.4
const CUT = 3, TURN = 250                                              // Hz; °/s
/** Amplitud mínima del balanceo vertical, de valle a cresta y ya filtrado (m/s²). */
const SWING = .8

/**
 * Podómetro para avanzar caminando con el teléfono en la mano. El navegador no entrega la posición del equipo,
 * pero al caminar el cuerpo sube y baja una vez por paso, y eso sí lo mide el acelerómetro.
 */
export class Steps {
  count = 0; active = false
  private a = 0; private b = 0; private mean = 0
  private high = false; private top = 0; private low = 0; private t = 0; private bad = true; private size = 0
  private run = 0; private rest = 9
  private due = 0; private v = 0
  private last = 0; private g = [0, 0, 0]

  /** Aceleración vertical sin la gravedad (m/s²) y rapidez de giro del equipo (°/s). */
  push(acc: number, turn: number, dt: number) {
    if (!(dt > 0) || dt > .3 || !Number.isFinite(acc)) { this.still(); return }
    const k = 1 - Math.exp(-dt * 2 * Math.PI * CUT); this.a += (acc - this.a) * k; this.b += (this.a - this.b) * k; this.mean += (this.b - this.mean) * (1 - Math.exp(-dt / .9))
    const x = this.b - this.mean, edge = Math.max(SWING * .28, this.size * .22)
    this.t += dt; this.rest += dt; if (turn > TURN) this.bad = true
    if (this.rest > 1.3) { this.run = 0; this.size *= Math.exp(-dt * 2) }
    if (this.high) this.top = Math.max(this.top, x); else this.low = Math.min(this.low, x)
    if (this.high && x < -edge) { this.high = false; this.low = x }
    else if (!this.high && x > edge) {                                   // termina un ciclo completo: cresta y valle
      const size = this.top - this.low, ok = !this.bad && size > SWING && this.t > .27 && this.t < 1.1
      this.high = true; this.top = x; this.t = 0; this.bad = false; this.size += (Math.min(size, 12) - this.size) * .5
      if (ok) { this.run++; this.rest = 0; if (this.run === 2) this.add(2); else if (this.run > 2) this.add(1) } else this.run = 0   // un solo golpe no cuenta como caminar
    }
  }
  private add(n: number) { this.count += n; this.due += n * STEP }
  /** Metros que corresponde avanzar en este cuadro, repartidos para que el paso sea continuo. */
  take(dt: number) {
    const out = Math.min(this.due, Math.min(this.due / .45, 5.2) * dt); this.due -= out
    this.v += out; const d = this.v * (1 - Math.exp(-dt / .22)); this.v -= d; return d
  }
  private still() { this.run = 0; this.bad = true; this.high = false; this.t = 0; this.top = this.low = 0; this.a = this.b = this.mean = 0 }

  start() { if (this.active) return; this.active = true; this.last = 0; this.due = this.v = 0; this.still(); addEventListener('devicemotion', this.read) }
  stop() { this.active = false; this.due = this.v = 0; removeEventListener('devicemotion', this.read) }

  private read = (e: DeviceMotionEvent) => {
    const t = e.accelerationIncludingGravity, dt = this.last ? (e.timeStamp - this.last) / 1000 : 0; this.last = e.timeStamp
    if (t?.x == null || t.y == null || t.z == null) return
    // iOS y Android informan signos opuestos; al proyectar sobre la gravedad que mide el mismo sensor, el resultado no cambia
    const a = e.acceleration, all = [t.x, t.y, t.z], free = a?.x != null && a.y != null && a.z != null ? [a.x, a.y, a.z] : null
    const k = free || !dt ? 1 : 1 - Math.exp(-dt / .6); this.g = this.g.map((v, i) => v + ((free ? all[i] - free[i] : all[i]) - v) * k)
    const n = Math.hypot(...this.g); if (n < 5) return
    const r = e.rotationRate, up = (free ?? all).reduce((s, v, i) => s + v * this.g[i], 0) / n - (free ? 0 : n)
    this.push(up, Math.hypot(r?.alpha ?? 0, r?.beta ?? 0, r?.gamma ?? 0), dt)
  }
}
