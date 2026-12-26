import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Matrix4, Mesh, PlaneGeometry, Points, ShaderMaterial, SphereGeometry, Vector3, Color } from 'three'
import type { BodyView } from './body'
import { AU, eqToWorld } from './ephemeris'
import { beltFrag, beltVert, glareFrag, glareVert, skyFrag, skyVert, starFrag, starVert } from './shaders'
import { BLACK, loadTexture } from './textures'

const BASE = import.meta.env.BASE_URL
export interface SkyData { names: [string, number, number, number, number | null][]; lines: number[]; labels: [string, number, number][] }

/** Índice de color B−V → temperatura (Ballesteros) → color de cuerpo negro. */
function starColor(bv: number): [number, number, number] {
  const t = 4600 * (1 / (.92 * bv + 1.7) + 1 / (.92 * bv + .62)) / 100
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -.1332, g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * (t - 60) ** -.0755
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305
  const c = [r, g, b].map(x => (Math.min(255, Math.max(0, x)) / 255) ** 1.5), m = Math.max(...c)
  return [c[0] / m, c[1] / m, c[2] / m]
}
const points = (frag: string, vert: string, uniforms: any, defines = {}) => new ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, defines, blending: AdditiveBlending, depthWrite: false })

/** Catálogo en base64 (algunos alojamientos no entregan archivos binarios). Si falta, la escena sigue sin él. */
async function floats(name: string) {
  try {
    const r = await fetch(`${BASE}data/${name}.txt`); if (!r.ok) throw new Error(`${name}: ${r.status}`)
    return new Float32Array(Uint8Array.from(atob((await r.text()).trim()), c => c.charCodeAt(0)).buffer)
  } catch (e) { console.warn(e); return new Float32Array(0) }
}

export class Sky {
  group = new Group()
  constellations = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0x7f95b8, transparent: true, opacity: .3, depthWrite: false }))
  belt!: Points; data!: SkyData
  far: Points; glare: Mesh
  private uStar = { uPx: { value: 1 }, uGain: { value: 1 } }
  private uSky = { tMap: { value: BLACK as any }, uGain: { value: .3 } }
  private uBelt = { uDays: { value: 0 }, uPx: { value: 1 }, uGain: { value: 1 }, uShip: { value: new Vector3() } }
  uGlare = { uSize: { value: .62 }, uAng: { value: .0047 }, uVis: { value: 1 }, uPow: { value: 1 }, uTime: { value: 0 }, uTint: { value: new Vector3(1, 1, 1) } }
  /** En tierra: astro que se pisa y fracción visible del Sol sobre el relieve. */
  ground: BodyView | null = null; groundVis = 1; day = 0

  constructor(private bodies: BodyView[]) {
    const n = bodies.length, g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('mag', new BufferAttribute(new Float32Array(n), 1))
    g.setAttribute('color', new BufferAttribute(new Float32Array(bodies.flatMap(b => { const c = new Color(b.data.color); const m = Math.max(c.r, c.g, c.b); return [c.r / m, c.g / m, c.b / m] })), 3))
    this.far = new Points(g, points(starFrag, starVert, this.uStar)); this.far.frustumCulled = false; this.far.renderOrder = 1
    this.glare = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ vertexShader: glareVert, fragmentShader: glareFrag, uniforms: this.uGlare, blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true }))
    this.glare.frustumCulled = false; this.glare.renderOrder = 50
  }

  async load() {
    const [stars, sky, belt, milky] = await Promise.all([
      floats('stars'), fetch(BASE + 'data/sky.json').then(r => r.json()),
      floats('asteroids'), loadTexture('milkyway.webp', 'data'),
    ])
    this.data = sky
    // Marco ecuatorial J2000 → mundo
    const x = eqToWorld(1, 0, 0), y = eqToWorld(0, 1, 0), z = eqToWorld(0, 0, 1)
    this.group.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))

    this.uSky.tMap.value = milky
    const dome = new Mesh(new SphereGeometry(1e5, 48, 24), new ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: this.uSky, side: BackSide, depthWrite: false }))
    dome.renderOrder = -20; dome.frustumCulled = false

    const f = stars, n = f.length / 5, p = new Float32Array(n * 3), m = new Float32Array(n), c = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = f[i * 5 + k] * 1e5; m[i] = f[i * 5 + 3]; c.set(starColor(f[i * 5 + 4]), i * 3) }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('mag', new BufferAttribute(m, 1)); g.setAttribute('color', new BufferAttribute(c, 3))
    const s = new Points(g, points(starFrag, starVert, this.uStar, { FARDEPTH: 1 })); s.frustumCulled = false; s.renderOrder = -10

    const L: number[] = []
    for (let i = 0; i < this.data.lines.length; i += 4) {
      const a = radec(this.data.lines[i], this.data.lines[i + 1]), b = radec(this.data.lines[i + 2], this.data.lines[i + 3])
      const u = b.clone().sub(a).normalize().multiplyScalar(.012)         // separa la línea de la estrella
      for (const v of [a.add(u), b.sub(u)]) L.push(v.x * 5e13, v.y * 5e13, v.z * 5e13)
    }
    this.constellations.geometry.setAttribute('position', new BufferAttribute(new Float32Array(L), 3))
    this.constellations.frustumCulled = false; this.constellations.renderOrder = -5; this.constellations.visible = false
    this.group.add(dome, s, this.constellations)

    const e = belt, k = e.length / 7, e1 = new Float32Array(k * 4), e2 = new Float32Array(k * 3)
    for (let i = 0; i < k; i++) { e1.set(e.subarray(i * 7, i * 7 + 4), i * 4); e2.set(e.subarray(i * 7 + 4, i * 7 + 7), i * 3) }
    const bg = new BufferGeometry()
    bg.setAttribute('position', new BufferAttribute(new Float32Array(k * 3), 3)); bg.setAttribute('el', new BufferAttribute(e1, 4)); bg.setAttribute('el2', new BufferAttribute(e2, 3))
    this.belt = new Points(bg, points(beltFrag, beltVert, this.uBelt)); this.belt.frustumCulled = false; this.belt.renderOrder = 0
  }

  update(ship: Vector3, days: number, px: number, time: number, sun: BodyView, glareLight: number) {
    this.uStar.uPx.value = px; this.uBelt.uPx.value = px; this.uBelt.uDays.value = days
    this.uBelt.uShip.value.copy(ship).divideScalar(AU)
    const night = (1 - this.day) ** 2; this.uStar.uGain.value = (1 - .55 * glareLight) * night; this.uSky.uGain.value = .34 * (1 - .8 * glareLight) * night; this.uBelt.uGain.value = 1 - .6 * glareLight
    const P = this.far.geometry.attributes.position as BufferAttribute, G = this.far.geometry.attributes.mag as BufferAttribute
    this.bodies.forEach((b, i) => {
      if (b === sun) { G.setX(i, 99); return }
      const r = b.pos.distanceTo(sun.pos) / AU, cosA = clamp(b.rel.dot(v.copy(b.pos).sub(sun.pos)) / (b.dist * r * AU)), a = Math.acos(cosA)
      const phase = (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI      // esfera de Lambert
      const flux = b.data.albedo * phase * (b.data.R / b.dist) ** 2 / (r * r)
      const fade = Math.max(0, b.angular / .0016 - .4)                         // desaparece cuando el disco ya se resuelve
      G.setX(i, fade > 1.5 || flux <= 0 ? 99 : -26.74 - 2.5 * Math.log10(flux) + fade * 4)
      const k = 1e5 / b.dist; P.setXYZ(i, b.rel.x * k, b.rel.y * k, b.rel.z * k)
    })
    P.needsUpdate = G.needsUpdate = true
    // Fracción visible del Sol desde la nave
    const as = sun.data.R / sun.dist; let vis = 1
    for (const b of this.bodies) {
      if (b === sun || b === this.ground || b.dist > sun.dist || b.angular < as * .05) continue
      const sep = v.copy(b.rel).divideScalar(b.dist).angleTo(w.copy(sun.rel).divideScalar(sun.dist)), ab = Math.asin(Math.min(1, b.data.R / b.dist))
      const t = clamp01((sep - Math.abs(ab - as)) / (2 * Math.min(as, ab) + 1e-9)); vis *= 1 - (1 - t * t * (3 - 2 * t)) * Math.min(1, (ab / as) ** 2)
    }
    const u = this.uGlare
    if (this.ground) vis *= this.groundVis
    u.uVis.value += (vis - u.uVis.value) * .35; u.uAng.value = Math.asin(Math.min(.999, as)); u.uTime.value = time
    u.uPow.value = Math.min(1.25, .30 + .62 * Math.pow(AU / sun.dist, .28))
    this.glare.position.copy(sun.rel).normalize().multiplyScalar(1e4); this.glare.visible = u.uVis.value > .002
  }
}
export const radec = (ra: number, de: number) => { const a = ra * Math.PI / 180, d = de * Math.PI / 180; return new Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)) }
const v = new Vector3(), w = new Vector3()
const clamp = (x: number) => Math.min(1, Math.max(-1, x)), clamp01 = (x: number) => Math.min(1, Math.max(0, x))
