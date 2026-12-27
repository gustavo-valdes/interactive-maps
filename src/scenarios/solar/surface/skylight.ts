import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector3 } from 'three'
import type { Air } from './sites'

const AZ = 24, EL = 56, TH = 20, TM = 64, STEPS = 18
export const E0 = Math.PI                         // irradiancia del Sol antes de la atmósfera
const zeros = [0, 0, 0] as const

/**
 * Luz del cielo para un observador en el suelo: dispersión simple integrada numéricamente en una tabla
 * (acimut respecto del Sol × elevación), más una aproximación isótropa de la dispersión múltiple.
 */
export class SkyLight {
  lutR = tex(AZ, EL); lutM = tex(AZ, EL)
  sun = new Vector3(); ambient = new Vector3(); horizon = new Vector3(); dust = new Vector3()
  private col = new Float32Array(TH * TM * 3); private last = 9
  constructor(private air: Air | null, private R: number) { if (air) this.columns(air) }

  private columns(a: Air) {                       // transmitancia hacia el Sol según altura y ángulo
    for (let i = 0; i < TH; i++) for (let j = 0; j < TM; j++) {
      const h = (i / (TH - 1)) ** 2 * a.top, mu = muOf(j / (TM - 1)), r = this.R + h, hit = mu < 0 && r * r * (1 - mu * mu) < this.R * this.R
      let dr = 0, dm = 0; const L = -r * mu + Math.sqrt(Math.max(0, r * r * mu * mu + (this.R + a.top) ** 2 - r * r))
      if (hit) dr = dm = 1e6
      else for (let k = 0; k < 28; k++) { const x = (k + .5) / 28, t = L * x * x, dt = 2 * x * L / 28, y = h + (2 * r * t * mu + t * t) / (Math.sqrt(r * r + 2 * r * t * mu + t * t) + r); dr += Math.exp(-Math.max(0, y) / a.Hr) * dt; dm += Math.exp(-Math.max(0, y) / a.Hm) * dt }
      for (let n = 0; n < 3; n++) this.col[(i * TM + j) * 3 + n] = Math.exp(-(a.br[n] + (a.ab ?? zeros)[n]) * dr - a.be[n] * dm)
    }
  }
  private trans(h: number, mu: number, out: number[]) {
    const a = this.air!, x = Math.sqrt(Math.min(1, Math.max(0, h / a.top))) * (TH - 1), y = Math.min(1, Math.max(0, inv(mu))) * (TM - 1), i = Math.min(TH - 2, x | 0), j = Math.min(TM - 2, y | 0), u = x - i, v = y - j
    const c = this.col
    // Se interpola la transmitancia, no la masa de aire: evita saltos en el borde de la sombra del planeta
    const k = (i * TM + j) * 3, d = k + TM * 3
    for (let n = 0; n < 3; n++) out[n] = (c[k + n] * (1 - v) + c[k + 3 + n] * v) * (1 - u) + (c[d + n] * (1 - v) + c[d + 3 + n] * v) * u
  }

  /** `sinE`: seno de la elevación solar. Devuelve si hubo que recalcular. */
  update(sinE: number, force = false) {
    if (!force && Math.abs(sinE - this.last) < .0012) return false
    this.last = sinE; const a = this.air
    if (!a) { this.sun.setScalar(sinE > -.0047 ? E0 * Math.min(1, (sinE + .0047) / .0094) : 0); this.ambient.setScalar(.004); return true }
    if (a.cover) {
      const k = E0 * Math.min(1, Math.max(a.cover.min ?? 0, sinE + .12)) ** .8, c = a.cover, B = .32 * k + .0006
      this.sun.set(...c.light).multiplyScalar(B * Math.PI * .5); this.ambient.set(...c.light).multiplyScalar(B * Math.PI * .62); this.horizon.set(...c.horizon).multiplyScalar(B)
      for (let j = 0; j < EL; j++) { const e = Math.max(0, elev((j + .5) / EL)), m = Math.sin(e) ** .55; for (let i = 0; i < AZ; i++) put(this.lutR, j * AZ + i, [0, 1, 2].map(n => (c.horizon[n] + (c.zenith[n] - c.horizon[n]) * m) * B)) }
      this.lutR.needsUpdate = true; return true
    }
    const T = [0, 0, 0], V = [0, 0, 0], cs = Math.sqrt(1 - sinE * sinE); this.trans(.001, sinE, T); this.sun.set(T[0], T[1], T[2]).multiplyScalar(E0)
    const amb = [0, 0, 0]
    for (let j = 0; j < EL; j++) {
      const raw = elev((j + .5) / EL), e = Math.max(.003, raw), se = Math.sin(e), ce = Math.cos(e), R = this.R, L = Math.min(1600, -R * se + Math.sqrt(R * R * se * se + 2 * R * a.top + a.top * a.top))
      for (let i = 0; i < AZ; i++) {
        const az = i / (AZ - 1) * Math.PI, ca = Math.cos(az), mu = ce * ca * cs + se * sinE, pr = 3 / (16 * Math.PI) * (1 + mu * mu), sr = [0, 0, 0], sm = [0, 0, 0]; let dr = 0, dm = 0
        for (let k = 0; k < STEPS; k++) {
          const x = (k + .5) / STEPS, t = L * x * x, dt = 2 * x * L / STEPS, r = Math.sqrt(R * R + 2 * R * t * se + t * t), h = (2 * R * t * se + t * t) / (r + R), rr = Math.exp(-h / a.Hr), rm = Math.exp(-h / a.Hm)
          dr += rr * dt * .5; dm += rm * dt * .5
          this.trans(h, (t * ce * ca * cs + (R + t * se) * sinE) / r, T)
          for (let n = 0; n < 3; n++) {
            V[n] = Math.exp(-(a.br[n] + (a.ab ?? zeros)[n]) * dr - a.be[n] * dm) * T[n] * dt * E0
            sr[n] += V[n] * (a.br[n] * rr * (pr + a.ms) + a.bs[n] * rm * a.ms); sm[n] += V[n] * a.bs[n] * rm
          }
          dr += rr * dt * .5; dm += rm * dt * .5
        }
        put(this.lutR, j * AZ + i, sr); put(this.lutM, j * AZ + i, sm)
        if (raw > 0) {
          const e0 = elev(j / EL), e1 = elev((j + 1) / EL), w = 2 * Math.PI / (AZ - 1) * (i === 0 || i === AZ - 1 ? .5 : 1) * Math.max(0, e1 - Math.max(0, e0)) * ce * se
          for (let n = 0; n < 3; n++) amb[n] += (sr[n] + sm[n] * hg(mu, a.g[n])) * w
          if (raw < .06 && i === AZ >> 1) this.horizon.set(...sr.map((x, n) => x + sm[n] * hg(mu, a.g[n])) as [number, number, number])
        }
      }
    }
    // Relleno por dispersión múltiple: evita un horizonte negro cuando el Sol está bajo
    for (let j = 0; j < EL; j++) {
      const se = Math.max(.003, Math.sin(elev((j + .5) / EL))), d = this.lutR.image.data as unknown as Uint16Array, m = (H: number) => Math.min(H / se, Math.sqrt(2 * this.R * H * 1.6))
      const f = [0, 1, 2].map(n => amb[n] / Math.PI * .42 * (1 - Math.exp(-a.br[n] * m(a.Hr) - a.bs[n] * m(a.Hm))))
      for (let i = 0; i < AZ; i++) for (let n = 0; n < 3; n++) { const k = (j * AZ + i) * 4 + n; d[k] = DataUtils.toHalfFloat(DataUtils.fromHalfFloat(d[k]) + f[n]) }
    }
    this.ambient.set(amb[0] + .0012, amb[1] + .0014, amb[2] + .0019); this.lutR.needsUpdate = this.lutM.needsUpdate = true
    return true
  }
  dispose() { this.lutR.dispose(); this.lutM.dispose() }
}
const muOf = (x: number) => { const y = x * 1.45 - .45; return Math.sign(y) * y * y }          // más resolución cerca del horizonte
const inv = (mu: number) => (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + .45) / 1.45
const elev = (v: number) => { const y = v * 2 - 1; return Math.sign(y) * y * y * Math.PI / 2 }
const hg = (c: number, g: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * c) ** 1.5)
function tex(w: number, h: number) { const t = new DataTexture(new Uint16Array(w * h * 4), w, h, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t }
function put(t: DataTexture, i: number, c: number[]) { const d = t.image.data as unknown as Uint16Array; for (let n = 0; n < 3; n++) d[i * 4 + n] = DataUtils.toHalfFloat(Math.min(6e4, c[n])); d[i * 4 + 3] = 15360 }

/** Funciones GLSL que leen las tablas. `uSunL` es la dirección del Sol en el marco del sitio (x este, y arriba, z sur). */
export const SKY_GLSL = /* glsl */ `
// Luz del cielo; vale cero en los cuadros en que esa lámpara está apagada
#if NUM_HEMI_LIGHTS > 0
#define SKYE hemisphereLights[0].skyColor
#else
#define SKYE vec3(0.)
#endif
uniform sampler2D tSkyR, tSkyM; uniform vec3 uSunL, uG, uFog; uniform float uE;
vec3 skyColor(vec3 d){
  float e = asin(clamp(d.y, -1., 1.)), v = .5 + .5*sign(e)*sqrt(abs(e)/1.5707963);
  vec2 a = normalize(d.xz+1e-6), s = normalize(uSunL.xz+1e-6);
  float u = (acos(clamp(dot(a, s), -1., 1.))/3.14159265*${(AZ - 1).toFixed(1)}+.5)/${AZ.toFixed(1)}, mu = dot(d, uSunL);
  vec3 g2 = uG*uG, ph = (1.-g2)/(12.566371*pow(1.+g2-2.*uG*mu, vec3(1.5)));
  return texture2D(tSkyR, vec2(u, v)).rgb + texture2D(tSkyM, vec2(u, v)).rgb*ph;
}
vec3 aerial(vec3 c, vec3 v){                       // aire interpuesto entre el observador y el terreno
  float d = length(v); vec3 T = exp(-uFog*d*.001*exp(-max(v.y, 0.)*.00006)), k = v/d; k.y = max(k.y, .004);
  return c*T + skyColor(normalize(k))*(1.-T);
}
vec3 tone(vec3 c){ c = max(c*uE, 0.); c = clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14), 0., 1.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(.0031308, c)); }
float dith(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
`
