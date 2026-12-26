import { AddEquation, BackSide, CustomBlending, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, type Texture } from 'three'
import type { Quality } from '../../core/scenario'
import type { BodyData } from './bodies'
import { bodyVert, ringFrag, ringVert, shellFrag, sunFrag, surfaceFrag } from './shaders'
import { BLACK, FLAT, loadTexture, pixel, ringProfile, WHITE } from './textures'

const SPHERE = new SphereGeometry(1, 320, 160)
const v3 = (a: number[] | undefined, k = 1) => new Vector3(...((a ?? [0, 0, 0]) as [number, number, number])).multiplyScalar(k)
const SUN_R = 695700
/** Exposición por astro: los más reflectantes necesitan menos, igual que en una fotografía. */
const EXPOSURE: Record<string, number> = { mercury: 2.6, venus: 1.25, earth: 3.1, moon: 2.5, mars: 2.7, titan: 4.2, jupiter: 1.7, saturn: 1.75, uranus: 1.7, neptune: 1.7, enceladus: 2, tethys: 2.2, europa: 2.4 }
export const M = 1000          // 1 unidad de escena = 1 metro

export class BodyView {
  group = new Group()
  /** Estado en km, marco heliocéntrico. */
  pos = new Vector3(); quat = new Quaternion(); local = new Vector3()
  rel = new Vector3()          // respecto de la nave, km
  dist = 1; angular = 0        // distancia al centro (km) y radio angular (rad)
  rings?: Mesh; private hull: Mesh[] = []
  private mats: ShaderMaterial[] = []
  private u: Record<string, { value: any }>
  private slots: { u: string; file: string; kind: 'color' | 'data' | 'gray'; hd: boolean; now?: Texture; level: 0 | 1 | 2; busy: boolean }[] = []

  constructor(public data: BodyData, private q: Quality, slope: number) {
    const d = data, A = d.atm, u = this.u = {
      uCam: { value: new Vector3() }, uSun: { value: new Vector3(1, 0, 0) }, uSunAng: { value: .0047 },
      uOcc: { value: [0, 0, 0, 0].map(() => new Vector4()) }, uOccN: { value: 0 },
      uE: { value: 3 }, uFlat: { value: d.f }, uAmb: { value: d.id === 'earth' ? .004 : .0012 }, uRed: { value: d.id === 'moon' ? 1 : 0 },
      uTint: { value: v3(d.tint ?? [1, 1, 1]) }, tMap: { value: d.tex ? pixel(110, 105, 100) : WHITE }, uTime: { value: 0 },
      tRelief: { value: FLAT }, uSlope: { value: slope * (d.relief ?? 0) }, tNight: { value: BLACK }, tClouds: { value: BLACK }, uCloudRot: { value: 0 },
      uFlowA: { value: 0 }, uFlowB: { value: 0 }, uFlowMix: { value: 0 },
      tRing: { value: null as Texture | null }, uRing: { value: new Vector2() }, uGain: { value: 1 },
      uBr: { value: v3(A?.r, d.R) }, uBm: { value: v3(A?.m, d.R) }, uAbs: { value: v3(A?.a, d.R) }, uMs: { value: v3(A?.ms, d.R) },
      uHr: { value: (A?.hr ?? 1) / d.R }, uHm: { value: (A?.hm ?? 1) / d.R }, uG: { value: A?.g ?? 0 }, uTop: { value: (A?.top ?? 0) / d.R },
      uMsAmb: { value: v3(A?.m, A ? A.hm * 1.2 : 0) },
    }
    const def: Record<string, string | number> = { SHELL: '1.0', STEPS: Math.round(q.steps * .7), OCT: q.octaves, DETAIL_F: (d.tex ? (d.hd && q.hdMax >= 8192 ? 420 : 220) : 2.5).toFixed(1) }
    if (d.relief) def.RELIEF = 1
    if (d.id === 'earth') def.EARTH = 1
    def.WIND = d.gas ?? 0; if (d.gas) def.GAS = 1
    if (A) { def.ATMOS = 1; def.ATM_LIGHT = (A.light ?? 0).toFixed(2) }
    if (d.rock) def.ROCK = d.rock.toFixed(3)
    if (d.crater) def.CRATER = 1
    if (d.id === 'titan') def.HAZE = '.86'       // en luz visible la superficie apenas se adivina
    if (d.rings?.tex) def.RING = 1
    if (!d.tex) def.OCT = q.octaves + 7

    const surface = new Mesh(SPHERE, this.mat({ vertexShader: bodyVert, fragmentShader: d.id === 'sun' ? sunFrag : surfaceFrag, defines: def }))
    const scale = new Vector3(d.R, d.R * (1 - d.f), d.R).multiplyScalar(M)
    surface.scale.copy(scale); this.group.add(surface); this.hull.push(surface)
    if (A) {
      const shell = new Mesh(SPHERE, this.mat({
        vertexShader: bodyVert, fragmentShader: shellFrag, defines: { SHELL: (1 + A.top / d.R * 1.03 + 1e-4).toFixed(6), STEPS: q.steps },
        side: BackSide, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      }))
      shell.scale.copy(scale); shell.renderOrder = 2; this.group.add(shell); this.hull.push(shell)
    }
    if (d.rings) {
      const r = d.rings; u.uRing.value.set(r.inner / d.R, r.outer / d.R); u.uGain.value = r.gain
      u.tRing.value = r.bands ? ringProfile(r.inner, r.outer, r.bands, r.color!) : pixel(0, 0, 0, 0)
      if (r.tex) loadTexture(r.tex + '.png', 'color').then(t => { t.wrapS = t.wrapT; u.tRing.value = t; t.needsUpdate = true }).catch(e => console.warn(e))
      const g = new RingGeometry(r.inner / d.R, r.outer / d.R, 512, 1); g.rotateX(-Math.PI / 2)
      this.rings = new Mesh(g, this.mat({ vertexShader: ringVert, fragmentShader: ringFrag, side: DoubleSide, transparent: true, depthWrite: false, defines: {} }))
      this.rings.scale.setScalar(d.R * M); this.rings.renderOrder = 3; this.group.add(this.rings)
    }
    if (d.tex) this.slots.push({ u: 'tMap', file: d.tex, kind: 'color', hd: !!d.hd, level: 0, busy: false })
    if (d.relief) this.slots.push({ u: 'tRelief', file: d.id + '_relief', kind: 'data', hd: true, level: 0, busy: false })
    if (d.id === 'earth') this.slots.push({ u: 'tNight', file: 'earth_night', kind: 'color', hd: true, level: 0, busy: false }, { u: 'tClouds', file: 'earth_clouds', kind: 'gray', hd: true, level: 0, busy: false })
  }
  private mat(p: ConstructorParameters<typeof ShaderMaterial>[0]) { const m = new ShaderMaterial({ uniforms: this.u, ...p }); m.uniforms = this.u; this.mats.push(m); return m }

  /** Carga por niveles: 2K al hacerse visible, alta resolución al acercarse y liberación de memoria al alejarse. */
  stream(urgent = false): Promise<unknown> | void {
    const a = this.angular, jobs: Promise<unknown>[] = []
    for (const s of this.slots) {
      if (s.busy) continue
      const want = s.hd && (a > .16 || (s.level === 2 && a > .02)) ? 2 : a > .0015 || urgent ? Math.max(1, s.level === 2 ? 1 : s.level) as 1 : s.level
      if (want === s.level) continue
      const next = s.level === 0 ? 1 : want
      s.busy = true
      jobs.push(loadTexture(`${s.file}_${next === 2 ? 'hd' : '2k'}.webp`, s.kind, this.q.hdMax).then(t => {
        const old = s.now; s.now = t; s.level = next as 1 | 2; this.u[s.u].value = t; old?.dispose()
      }).catch(e => console.warn(e)).finally(() => { s.busy = false }))
    }
    return jobs.length ? Promise.all(jobs) : undefined
  }

  private inv = new Quaternion()
  update(sun: BodyView, simDays: number, rate: number, others: BodyView[], time: number) {
    const d = this.data, u = this.u
    this.group.position.copy(this.rel).multiplyScalar(M); this.group.quaternion.copy(this.quat)
    this.inv.copy(this.quat).invert()
    u.uCam.value.copy(this.rel).negate().applyQuaternion(this.inv).divideScalar(d.R); u.uCam.value.y /= 1 - d.f
    u.uTime.value = time
    if (d.id === 'sun') return
    const s = u.uSun.value.copy(sun.pos).sub(this.pos), r = s.length()
    s.divideScalar(r).applyQuaternion(this.inv)
    u.uSunAng.value = SUN_R / r
    u.uE.value = (EXPOSURE[d.id] ?? (d.gas ? 1.55 : 3.0)) * Math.pow(r / 149597870.7, -.14)        // exposición: compensa casi toda la caída 1/r², como lo haría una cámara
    let n = 0
    for (const o of others) {
      const v = u.uOcc.value[n] as Vector4, p = tmp.copy(o.pos).sub(this.pos).applyQuaternion(this.inv).divideScalar(d.R), along = p.dot(s)
      if (along < 0) continue
      const off = Math.sqrt(Math.max(0, p.lengthSq() - along * along)), R = o.data.R / d.R
      if (off > (d.rings ? d.rings.outer / d.R : 1) + R + along * u.uSunAng.value) continue
      v.set(p.x, p.y, p.z, R); if (++n === 4) break
    }
    u.uOccN.value = n
    if (d.gas) {      // dos fases que se alternan: las nubes avanzan con los vientos sin deformarse indefinidamente
      const T = d.gas === 4 ? 4 : 1.2, ph = simDays / T, circ = 2 * Math.PI * d.R * 1000, k = 86400 * T / circ
      const a = ph - Math.floor(ph), b = ph + .5 - Math.floor(ph + .5), calm = Math.min(1, 1 / (Math.abs(rate) / 86400 + 1e-9) * .5)
      u.uFlowA.value = (a - .5) * k * calm; u.uFlowB.value = (b - .5) * k * calm; u.uFlowMix.value = Math.abs(2 * a - 1)
    }
    if (d.id === 'earth') u.uCloudRot.value = -simDays * .06 % (2 * Math.PI)
  }
  /** Oculta el globo cuando lo reemplaza el terreno detallado; los anillos se conservan. */
  showGlobe(on: boolean) { for (const m of this.hull) m.visible = on }
  /** Color con que el aire del lugar deja pasar la luz (solo se usa para el Sol visto desde tierra). */
  get tint() { return this.u.uTint.value as Vector3 }
  setAmbient(on: boolean) { this.u.uAmb.value = on ? .035 : this.data.id === 'earth' ? .004 : .0012 }
  dispose() { this.mats.forEach(m => m.dispose()); this.slots.forEach(s => s.now?.dispose()); this.rings?.geometry.dispose() }
}
const tmp = new Vector3()
