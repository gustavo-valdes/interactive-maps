import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SRGBColorSpace, Sprite, SpriteMaterial, Vector3 } from 'three'
import type { Ray } from '../../core/input'
import type { SolarScenario } from './index'
import { to } from './hud'
import { sitesOf, type Moment } from './surface'
import { dateText, distance, rateName, timeText, velocity } from './format'

const W = 1400, H = 820, INK = '#f3efe8', DIM = '#a9a59d', ACC = '#ff7a5c'
interface Btn { x: number; y: number; w: number; h: number; run: () => void }

/** Interfaz dentro de VR: panel flotante, rótulos y punto de referencia fijo bajo los pies. */
export class XRPanel {
  private ring: Mesh; mesh: Mesh; root = new Group()
  private cv = document.createElement('canvas'); private tex: CanvasTexture; private btns: Btn[] = []; private hot = -1
  private labels = new Map<string, Sprite>(); private rays: Line[] = []; private t = 0
  constructor(private s: SolarScenario) {
    this.cv.width = W; this.cv.height = H; this.tex = new CanvasTexture(this.cv); this.tex.colorSpace = SRGBColorSpace; this.tex.anisotropy = 4
    this.mesh = new Mesh(new PlaneGeometry(1.12, 1.12 * H / W), new MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false }))
    this.mesh.position.set(0, -.62, -1.12); this.mesh.rotation.x = -.5; this.mesh.renderOrder = 60
    // Referencia visual estable respecto del cuerpo: reduce el mareo durante el vuelo
    const ring = new Mesh(new RingGeometry(.62, .635, 96), new MeshBasicMaterial({ color: INK, transparent: true, opacity: .35, depthTest: false, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = -1.25; ring.renderOrder = 59; this.ring = ring
    this.root.add(this.mesh, ring); this.root.visible = false; s.ctx.rig.add(this.root)
    for (const h of s.ctx.input.hands) {
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, -1]), 3))
      const l = new Line(g, new LineBasicMaterial({ color: INK, transparent: true, opacity: .55, depthTest: false, blending: AdditiveBlending })); l.scale.z = 3; l.renderOrder = 61; l.visible = false; l.frustumCulled = false
      h.obj.add(l); this.rays.push(l)
    }
  }
  enter(on: boolean) { this.root.visible = on; this.mesh.visible = on; this.rays.forEach(r => r.visible = on); this.labels.forEach(l => l.visible = false); this.draw() }
  /** Letrero breve frente a la vista, visible aunque el panel esté oculto. */
  private sign: Mesh | null = null; private signT = 0
  toast(t: string) {
    if (!this.root.visible) return
    const k = document.createElement('canvas'); k.width = 1100; k.height = 150; const c = k.getContext('2d')!; c.font = '500 36px "Barlow", sans-serif'; const l = wrap(c, t, 1020).slice(0, 2)
    c.fillStyle = 'rgba(12,12,14,.8)'; c.beginPath(); c.roundRect(0, 0, 1100, 150, 24); c.fill(); c.fillStyle = INK; c.textAlign = 'center'; l.forEach((x, i) => c.fillText(x, 550, l.length > 1 ? 64 + i * 46 : 88))
    if (!this.sign) { this.sign = new Mesh(new PlaneGeometry(1.1, .15), new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false })); this.sign.position.set(0, .34, -1.7); this.sign.renderOrder = 62; this.root.add(this.sign) }
    const m = this.sign.material as MeshBasicMaterial; m.map?.dispose(); m.map = new CanvasTexture(k); m.map.colorSpace = SRGBColorSpace; m.needsUpdate = true; this.sign.visible = true; this.signT = 9
  }
  private veiled = false
  /** Oculta el panel mientras cae algo que quedaría detrás. */
  veil(on: boolean) { if (on && this.mesh.visible) { this.veiled = true; this.mesh.visible = false } else if (!on && this.veiled) { this.veiled = false; this.mesh.visible = true; this.draw() } }
  show(on: boolean) { this.veiled = false; this.mesh.visible = on; this.draw() }

  private hit(r: Ray) {
    if (!this.root.visible || !this.mesh.visible) return null
    const inv = this.mesh.matrixWorld.clone().invert(), o = r.origin.clone().applyMatrix4(inv), d = r.dir.clone().transformDirection(inv)
    if (d.z >= 0) return null
    const k = -o.z / d.z, x = (o.x + d.x * k) / 1.12 + .5, y = .5 - (o.y + d.y * k) / (1.12 * H / W)
    return x < 0 || x > 1 || y < 0 || y > 1 ? null : { x: x * W, y: y * H, k }
  }
  private at(p: { x: number; y: number }) { return this.btns.findIndex(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) }
  over(r: Ray) { return !!this.hit(r) }
  press(r: Ray) { const p = this.hit(r); if (!p) return false; const i = this.at(p); if (i >= 0) { this.btns[i].run(); this.draw() } return true }

  draw() {
    if (!this.root.visible) return
    const c = this.cv.getContext('2d')!, s = this.s; this.btns = []
    c.clearRect(0, 0, W, H); c.fillStyle = 'rgba(12,12,14,.84)'; c.beginPath(); c.roundRect(0, 0, W, H, 26); c.fill()
    const F = (px: number, w = 400, f = 'Barlow') => { c.font = `${w} ${px}px "${f}", sans-serif` }
    const btn = (x: number, y: number, w: number, h: number, label: string, run: () => void, on = false) => {
      const i = this.btns.push({ x, y, w, h, run }) - 1
      c.fillStyle = on ? ACC : i === this.hot ? 'rgba(255,255,255,.24)' : 'rgba(255,255,255,.09)'; c.beginPath(); c.roundRect(x, y, w, h, 10); c.fill()
      c.fillStyle = on ? '#1a0c08' : INK; F(29, 500); c.textAlign = 'center'; c.fillText(label, x + w / 2, y + h / 2 + 10, w - 12); c.textAlign = 'left'
    }
    const mains = s.bodies.filter(b => !b.data.parent), sel = s.selected
    mains.forEach((b, i) => btn(40 + i % 2 * 212, 40 + (i >> 1) * 74, 200, 62, b.data.name, () => s.travel(b), b === sel))
    const root = sel ? sel.data.parent ?? sel.data.id : '', moons = s.bodies.filter(b => b.data.parent === root)
    moons.forEach((b, i) => btn(500 + i % 4 * 218, 520 + (i >> 2) * 62, 206, 52, b.data.name, () => s.travel(b), b === sel))
    const L = s.landing; this.ring.visible = !L.landed
    if (L.active && sel === L.body) {
      const i = L.site!; c.fillStyle = INK; F(54, 600, 'Barlow Condensed'); c.fillText(i.name, 500, 98, 860); c.fillStyle = DIM; F(28); c.fillText(L.landed ? sel!.data.name : L.status, 500, 142)
      c.fillStyle = INK; F(29); let y = 192; for (const l of wrap(c, i.text, 850).slice(0, 5)) { c.fillText(l, 500, y); y += 38 }
      ;(['amanecer', 'mediodía', 'atardecer', 'noche'] as Moment[]).forEach((m, k) => btn(500 + k * 216, 396, 204, 58, m[0].toUpperCase() + m.slice(1), () => L.moment(m))); { const o = sitesOf(sel!.data.id).filter(x => x !== i); const t = L.toss, e = L.driving ? null : L.heli, r = L.piloting ? null : L.rover, below = o.length > 1, n = 1 + (below ? 0 : o.length) + (t ? 1 : 0) + (e ? 1 : 0) + (r ? 1 : 0), w = Math.min(420, (856 - 12 * (n - 1)) / n), at = (k: number) => 500 + k * (w + 12); btn(at(0), 464, w, 50, L.landed ? 'Despegar' : 'Cancelar', () => L.leave(), true); if (t) btn(at(1), 464, w, 50, 'Martillo y pluma', () => t.experiment()); if (e) btn(at(t ? 2 : 1), 464, w, 50, e.piloting ? 'Dejar el mando' : 'Volar helicóptero', () => L.pilot(), e.piloting); if (r) btn(at(1 + (t ? 1 : 0) + (e ? 1 : 0)), 464, w, 50, r.driving ? 'Bajar del rover' : 'Conducir rover', () => L.ride(), r.driving); o.forEach((x, j) => below ? btn(500 + j * 434, 580, 422, 50, `Ir a: ${x.short}`, () => s.land(sel!, x.id)) : btn(at(n - o.length + j), 464, w, 50, `Ir a: ${x.short}`, () => s.land(sel!, x.id)))
      if (e?.piloting) { c.fillStyle = ACC; F(25, 500); c.fillText(e.flight.live, 500, 664); c.fillStyle = DIM; c.fillText('Palanca izquierda: avanzar hacia donde miras. Derecha: subir y bajar.', 500, 694, 860) }
      if (r?.driving) { c.fillStyle = ACC; F(25, 500); c.fillText(r.drive.live, 500, 664); c.fillStyle = DIM; c.fillText('Palanca izquierda: el rover va hacia donde la apuntas.', 500, 694, 860) }
      if (t) { c.fillStyle = t.live || t.msg ? ACC : DIM; F(25, 500); let yy = 664; for (const l of wrap(c, t.live || t.msg || 'Con el gatillo tomas una piedra. Mueve el brazo y suéltalo para lanzarla.', 860).slice(0, 2)) { c.fillText(l, 500, yy); yy += 30 } } }
    } else if (sel) {
      c.fillStyle = INK; F(66, 600, 'Barlow Condensed'); c.fillText(sel.data.name, 500, 98)
      c.fillStyle = DIM; F(28); c.fillText(`${distance(Math.max(0, sel.dist - sel.data.R))} de la nave`, 500, 142)
      c.fillStyle = INK; F(30); let y = 196; for (const l of wrap(c, sel.data.text, 850).slice(0, 5)) { c.fillText(l, 500, y); y += 40 }
      const k = sitesOf(sel.data.id), n = k.length + 2, bw = (856 - 12 * (n - 1)) / n, bx = (i: number) => 500 + i * (bw + 12); btn(bx(0), 418, bw, 66, s.flight.mode === 'viaje' ? 'En viaje' : n > 3 ? 'Viajar' : `Viajar ${to(sel.data.name)}`, () => s.travel(sel)); k.forEach((l, i) => btn(bx(i + 1), 418, bw, 66, k.length > 1 ? l.short : l.clouds ? 'Descender' : 'Aterrizar', () => s.land(sel, l.id))); btn(bx(n - 1), 418, bw, 66, s.flight.mode === 'órbita' ? 'Salir de la órbita' : 'Orbitar aquí', () => s.orbit(), s.flight.mode === 'órbita')
    }
    const y = H - 104
    btn(40, y, 90, 64, '−', () => s.setRate(s.rateIndex - 1)); btn(142, y, 160, 64, s.paused ? 'Seguir' : 'Pausa', () => s.togglePause()); btn(314, y, 90, 64, '+', () => s.setRate(s.rateIndex + 1))
    c.fillStyle = INK; F(30, 500); c.fillText(`${dateText(s.time)}, ${timeText(s.time)}`, 500, y + 26); c.fillStyle = DIM; F(26); c.fillText(`${s.paused ? 'en pausa' : rateName(s.rateIndex)} · ${velocity(s.flight.speed)}`, 500, y + 60)
    if (L.active) btn(1016, y, 160, 64, 'Sonido', () => s.sound.toggle(), s.sound.on); else btn(1016, y, 160, 64, 'Órbitas', () => { s.setLayer('orbits', !s.layers.orbits) }, s.layers.orbits); btn(1188, y, 168, 64, 'Salir de VR', () => { s.ctx.renderer.xr.getSession()?.end() })
    this.tex.needsUpdate = true
  }

  update(dt: number) {
    if (this.sign?.visible && (this.signT -= dt) < 0) this.sign.visible = false; if (this.veiled && !this.s.landing.toss?.dropping) this.veil(false)
    let hot = -1
    this.s.ctx.input.hands.forEach((h, i) => {
      if (!h.source) { this.rays[i].visible = false; return }
      this.rays[i].visible = true; const p = this.hit(this.s.ctx.input.handRay(i)); this.rays[i].scale.z = p ? p.k : 3; if (p) hot = Math.max(hot, this.at(p))
    })
    this.t += dt; if (hot !== this.hot || this.t > .5) { this.hot = hot; this.t = 0; if (this.mesh.visible) this.draw() }
    const inv = this.s.ctx.rig.quaternion.clone().invert()
    for (const b of this.s.bodies) {
      const on = this.s.layers.labels && b.angular < .12 && this.s.labelled(b) && this.s.visibleFromShip(b); let l = this.labels.get(b.data.id)
      if (!on) { if (l) l.visible = false; continue }
      if (!l) { l = label(b.data.name); this.labels.set(b.data.id, l); this.s.ctx.rig.add(l) }
      l.visible = true; l.position.copy(tmp.copy(b.rel).normalize().applyQuaternion(inv)).multiplyScalar(20); l.position.y -= 20 * (b.angular + .022)
    }
  }
  dispose() { this.root.removeFromParent(); this.labels.forEach(l => l.removeFromParent()); this.tex.dispose() }
}
function label(text: string) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 64; const g = c.getContext('2d')!
  g.font = '500 40px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.shadowColor = '#000'; g.shadowBlur = 8; g.fillStyle = INK; g.fillText(text, 192, 45)
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace
  const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, opacity: .85 })); s.scale.set(3, .5, 1); s.renderOrder = 55; return s
}
function wrap(c: CanvasRenderingContext2D, t: string, w: number) { const out: string[] = []; let l = ''; for (const x of t.split(' ')) { if (c.measureText(l + x).width > w) { out.push(l); l = '' } l += x + ' ' } out.push(l); return out }
const tmp = new Vector3()
