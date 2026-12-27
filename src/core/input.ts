import { Group, Matrix4, Quaternion, Vector2, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { Gyro } from './gyro'

export interface Ray { origin: Vector3; dir: Vector3 }
interface Hand { obj: Group; source: XRInputSource | null; was: boolean[] }

/** Unifica teclado, ratón, pantalla táctil y mandos de realidad virtual. */
export class Input {
  /** Intención de avance en ejes de la vista: x derecha, y arriba, -z adelante. */
  move = new Vector3()
  /** Giro pendiente (radianes): x cabeceo, y guiñada, z alabeo. */
  look = new Vector3()
  /** La misma palanca o teclas, sin girar con la vista: para conducir. */
  readonly stick = new Vector2()
  boost = false; run = false
  /** Subir (+1) o bajar (−1) un vehículo en tierra. */
  lift = 0; touchLift = 0
  throttle = 0.5
  /** Pulsación breve en pantalla, en coordenadas normalizadas. */
  onTap: (ndc: Vector2) => void = () => {}
  onHover: (ndc: Vector2 | null) => void = () => {}
  onKey: (code: string) => void = () => {}
  onKeyUp: (code: string) => void = () => {}
  /** Gesto sobre un objeto: si `onGrab` lo acepta, el puntero mueve el objeto y no la vista. */
  onGrab: (ndc: Vector2, ms: number) => boolean = () => false
  onDrag: (ndc: Vector2, ms: number) => void = () => {}
  onDrop: (ok: boolean) => void = () => {}
  onXRHold: (ray: Ray, hand: number, down: boolean) => void = () => {}
  onXRSelect: (ray: Ray, hand: number) => void = () => {}
  onXRButton: (hand: 'left' | 'right', button: number) => void = () => {}
  onFrame: (() => void) | null = null
  hands: Hand[] = []
  gyro = new Gyro()
  private keys = new Set<string>()
  private snapped = false; private grab = -1
  private touchMove = new Vector2()
  private pointers = new Map<number, { x: number; y: number; x0: number; y0: number; t: number }>()
  private off = new AbortController()

  constructor(private el: HTMLElement, private renderer: WebGLRenderer, private camera: PerspectiveCamera, rig: Group) {
    const o = { signal: this.off.signal }
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement).closest?.('input,select,textarea')) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const onButton = (e.target as HTMLElement).closest?.('button,a,summary')
      if (onButton && (e.code === 'Space' || e.code === 'Enter')) return
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
      if (!e.repeat) this.onKey(e.code)
      this.keys.add(e.code)
    }, o)
    addEventListener('keyup', e => { this.keys.delete(e.code); this.onKeyUp(e.code) }, o)
    addEventListener('blur', () => { this.keys.clear(); this.pointers.clear(); if (this.grab >= 0) { this.grab = -1; this.onDrop(false) } }, o)
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId); (document.activeElement as HTMLElement | null)?.blur?.()
      if (this.grab < 0 && !this.pointers.size && this.onGrab(this.ndc(e), e.timeStamp)) { this.grab = e.pointerId; return }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp })
    }, o)
    el.addEventListener('pointermove', e => {
      if (e.pointerId === this.grab) return this.onDrag(this.ndc(e), e.timeStamp)
      const p = this.pointers.get(e.pointerId)
      if (!p) { if (e.pointerType === 'mouse') this.onHover(this.ndc(e)); return }
      const k = 2.1 * Math.tan(this.camera.fov * Math.PI / 360) / el.clientHeight
      if (this.pointers.size === 1) { this.look.y += (e.clientX - p.x) * k; this.look.x += (e.clientY - p.y) * k }
      else if (this.pointers.size === 2) {           // dos dedos: pellizcar ajusta la potencia de los motores
        const other = [...this.pointers].find(([id]) => id !== e.pointerId)![1]
        const before = Math.hypot(p.x - other.x, p.y - other.y), after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
        this.setThrottle(this.throttle + (after - before) / 400)
      }
      p.x = e.clientX; p.y = e.clientY
    }, o)
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.grab) { this.grab = -1; if (e.type === 'pointerup') this.onDrag(this.ndc(e), e.timeStamp); this.onDrop(e.type === 'pointerup'); return }
      const p = this.pointers.get(e.pointerId); this.pointers.delete(e.pointerId)
      if (e.type === 'pointerup' && p && Math.hypot(p.x - p.x0, p.y - p.y0) < 6 && e.timeStamp - p.t < 450) this.onTap(this.ndc(e))
    }
    el.addEventListener('pointerup', up, o); el.addEventListener('pointercancel', up, o)
    el.addEventListener('pointerleave', () => this.onHover(null), o)
    el.addEventListener('wheel', e => { e.preventDefault(); this.setThrottle(this.throttle - Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 100) / 1600) }, { passive: false, ...o })
    for (const i of [0, 1]) {
      const obj = renderer.xr.getController(i) as unknown as Group, hand: Hand = { obj, source: null, was: [] }
      const c = obj as unknown as { addEventListener(t: string, f: (e: { data: XRInputSource }) => void): void }
      c.addEventListener('connected', e => { hand.source = e.data })
      c.addEventListener('disconnected', () => { hand.source = null })
      c.addEventListener('select', () => this.onXRSelect(this.handRay(i), i))
      c.addEventListener('selectstart', () => this.onXRHold(this.handRay(i), i, true)); c.addEventListener('selectend', () => this.onXRHold(this.handRay(i), i, false))
      rig.add(obj); this.hands.push(hand)
    }
  }
  private ndc(e: PointerEvent) {
    const r = this.el.getBoundingClientRect()
    return new Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2)
  }
  setThrottle(v: number) { this.throttle = Math.min(1, Math.max(0, v)) }
  /** Palanca virtual para pantallas táctiles, de -1 a 1. */
  setTouchStick(x: number, y: number) { this.touchMove.set(x, y) }

  handRay(i: number): Ray {
    const m = new Matrix4().copy(this.hands[i].obj.matrixWorld)
    return { origin: new Vector3().setFromMatrixPosition(m), dir: new Vector3(0, 0, -1).transformDirection(m) }
  }

  update(dt: number) {
    const k = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0)
    this.move.set(k('KeyD', 'KeyA') + this.touchMove.x, k('KeyR', 'KeyF'), k('KeyS', 'KeyW') + this.touchMove.y)
    this.stick.set(this.move.x, this.move.z)
    this.lift = Math.max(-1, Math.min(1, k('KeyR', 'KeyF') + (this.keys.has('Space') ? 1 : 0) + this.touchLift))
    this.look.z += k('KeyQ', 'KeyE') * dt * .9
    this.look.y += k('ArrowLeft', 'ArrowRight') * dt * .9
    this.look.x += k('ArrowUp', 'ArrowDown') * dt * .7
    this.boost = this.keys.has('Space') || this.keys.has('ShiftLeft')
    this.run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    if (this.renderer.xr.isPresenting) this.updateXR()
    else { this.gyro.update(dt); this.camera.quaternion.copy(this.gyro.head); this.move.applyQuaternion(this.gyro.head) }   // se avanza hacia donde se mira
    if (this.move.lengthSq() > 1) this.move.normalize()
  }

  private updateXR() {
    const head = new Quaternion().setFromRotationMatrix(this.camera.matrix)     // orientación de la cabeza respecto de la nave
    for (const h of this.hands) {
      const g = h.source?.gamepad; if (!g || !h.source) continue
      const ax = g.axes, x = dead(ax[2] ?? ax[0] ?? 0), y = dead(ax[3] ?? ax[1] ?? 0)
      if (h.source.handedness === 'left') this.move.add(new Vector3(x, 0, y).applyQuaternion(head))
      else {
        this.move.y -= y; this.lift -= y
        // Giro por pasos de 30°: evita la rotación continua, principal causa de mareo
        if (Math.abs(x) > .7 && !this.snapped) { this.look.y -= Math.sign(x) * Math.PI / 6; this.snapped = true }
        if (Math.abs(x) < .3) this.snapped = false
      }
      if (g.buttons[1]?.pressed) this.boost = this.run = true
      g.buttons.forEach((b, i) => {
        if (b.pressed && !h.was[i] && i > 2) this.onXRButton(h.source!.handedness as 'left' | 'right', i)
        h.was[i] = b.pressed
      })
    }
  }
  dispose() { this.off.abort() }
}
const dead = (v: number) => Math.abs(v) < .12 ? 0 : v
