import { MathUtils, Quaternion, Vector3 } from 'three'
import { Steps } from './steps'

/** Orientación de la vista en un mundo con y hacia arriba, a partir de los ángulos del estándar DeviceOrientation (grados). */
export function deviceQuaternion(alpha: number, beta: number, gamma: number, screenAngle: number, out = new Quaternion()) {
  const r = MathUtils.degToRad
  return out.copy(BACK).multiply(q.setFromAxisAngle(Z, r(alpha))).multiply(q.setFromAxisAngle(X, r(beta))).multiply(q.setFromAxisAngle(Y, r(gamma))).multiply(q.setFromAxisAngle(Z, -r(screenAngle)))
}
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), q = new Quaternion()
const LOW = -Math.PI / 6
const BACK = new Quaternion().setFromAxisAngle(X, -Math.PI / 2)      // de z hacia arriba (sensor) a y hacia arriba (escena)

/** Rumbo (radianes, alrededor de la vertical) hacia el que apunta el equipo. */
export function heading(d: Quaternion) {
  const f = new Vector3(0, 0, -1).applyQuaternion(d)
  const up = f.y > 0; if (Math.abs(f.y) > .9) f.set(0, 1, 0).applyQuaternion(d).multiplyScalar(up ? -1 : 1)   // casi vertical: cuenta el borde superior
  return Math.atan2(-f.x, -f.z)
}

export type GyroResult = 'activo' | 'repetir' | 'rechazado' | 'sin sensor'
interface Permissions { state(n: string): unknown; request(n: string[]): Promise<unknown> }
type Asks = { requestPermission?: () => Promise<string> }

/**
 * Mirar moviendo el teléfono. `head` es el giro del teléfono desde la postura en que se activó,
 * equivalente a la orientación de la cabeza en un visor.
 */
export class Gyro {
  readonly head = new Quaternion()
  active = false
  /** Pasos de quien camina con el teléfono en la mano. */
  readonly steps = new Steps()
  onChange: () => void = () => {}
  /** En tierra firme la vista conserva la vertical real: solo se descuenta el rumbo inicial. */
  private level = false; private ease = 1
  private dev = new Quaternion(); private ref = new Quaternion(); private seen = false
  private host: Permissions | null = null; private allowed = true

  /** Solo tiene sentido en teléfonos y tabletas; los visores ya siguen la cabeza. */
  static get supported() { return 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches && !/OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent) }

  constructor() {
    // Dentro de claude.ai, el alojamiento pide su propio permiso antes que el navegador
    const c = (window as unknown as { claude?: { use(n: string): Promise<Permissions | null> } }).claude
    if (c?.use && Gyro.supported) c.use('permissions').then(async p => { this.host = p; if (p) this.allowed = await p.state('motion') === 'granted' }).catch(() => {})
  }

  /** Debe llamarse desde un toque del usuario: iOS lo exige para mostrar su permiso. */
  async start(): Promise<GyroResult> {
    if (this.active) return 'activo'
    let asked = false
    if (this.host && !this.allowed) {
      asked = true
      try { await this.host.request(['motion']); const s = await this.host.state('motion'); this.allowed = s === 'granted'; if (s === 'unavailable') return 'sin sensor'; if (!this.allowed) return 'rechazado' } catch { return 'rechazado' }
    }
    const ask = (DeviceOrientationEvent as unknown as Asks).requestPermission
    // El acelerómetro comparte el permiso, y hay que pedirlo en el mismo toque. Sin él, se mira pero no se avanza caminando
    const walk = typeof DeviceMotionEvent === 'undefined' ? undefined : (DeviceMotionEvent as unknown as Asks).requestPermission
    if (ask) {
      try { const first = ask.call(DeviceOrientationEvent); walk?.call(DeviceMotionEvent).catch(() => {}); if (await first !== 'granted') return 'rechazado' }
      catch { return asked ? 'repetir' : 'sin sensor' }           // tras el primer permiso, el toque original ya no es válido
    }
    this.seen = false; addEventListener('deviceorientation', this.read)
    const end = performance.now() + 1500
    while (!this.seen && performance.now() < end) await new Promise(r => setTimeout(r, 50))
    if (!this.seen) { removeEventListener('deviceorientation', this.read); return 'sin sensor' }
    this.zero(); this.head.identity(); this.active = true; this.steps.start(); this.onChange()
    return 'activo'
  }
  /** Se detiene sin que la vista salte: `ship` absorbe el giro acumulado. */
  stop(ship: Quaternion) {
    if (!this.active) return
    this.settle(ship); this.active = false; this.steps.stop(); removeEventListener('deviceorientation', this.read); this.onChange()
  }
  /** Traspasa a la nave el giro acumulado: la postura actual del teléfono pasa a ser «al frente». */
  settle(ship: Quaternion) {
    if (!this.active) return
    ship.multiply(this.head).normalize(); this.ref.multiply(this.head).normalize(); this.head.identity()
  }
  /**
   * Prepara la llegada a otro astro: «al frente» pasa a ser el rumbo actual, a la altura en que se sostiene el teléfono,
   * pero nunca sobre el horizonte ni más de 30° por debajo. La vista no salta: la nave absorbe la diferencia.
   * En tierra no hace nada, porque la vista ya sigue la vertical real.
   */
  front(ship: Quaternion) {
    if (!this.active || this.level) return
    const d = this.ref.clone().multiply(this.head), view = ship.clone().multiply(this.head), pitch = Math.asin(MathUtils.clamp(new Vector3(0, 0, -1).applyQuaternion(d).y, -1, 1))
    this.ref.setFromAxisAngle(Y, heading(d)).multiply(q.setFromAxisAngle(X, MathUtils.clamp(pitch, LOW, 0)))
    this.head.copy(this.ref).invert().multiply(d).normalize(); ship.copy(view).multiply(q.copy(this.head).invert()).normalize()
  }
  setLevel(on: boolean, ship: Quaternion) { if (on === this.level) return; this.settle(ship); this.level = on; if (this.active) this.zero() }
  private zero() { if (this.level) { this.ref.setFromAxisAngle(Y, heading(this.dev)); this.ease = 0 } else this.ref.copy(this.dev) }
  update(dt: number) {
    if (!this.active) return
    this.ease = Math.min(1, this.ease + dt / 1.5)
    this.head.slerp(q.copy(this.ref).invert().multiply(this.dev), 1 - Math.exp(-dt * (2 + 26 * this.ease)))
  }

  private read = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return
    const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0
    deviceQuaternion(e.alpha, e.beta, e.gamma, angle, this.dev); this.seen = true
  }
}
