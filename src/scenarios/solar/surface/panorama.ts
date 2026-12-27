import {
  AddEquation, BackSide, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CustomBlending, Data3DTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OneFactor, OrthographicCamera,
  RedFormat, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, SrcAlphaFactor, Vector2, Vector3, WebGLRenderTarget, type IUniform, type WebGLRenderer,
} from 'three'
import { CLOUD_H } from './clouds'
import { SKY_GLSL } from './skylight'
import { pause, rng } from './terrain'

/** Ruido celular tridimensional repetible: da a las nubes sus abombamientos redondeados. */
async function puffs() {
  const n = 64, o = new Uint8Array(n * n * n), f = new Float32Array(n * n * n), r = rng(41)
  for (const [C, w] of [[4, .55], [8, .29], [16, .16]] as const) {
    const p = new Float32Array(C * C * C * 3).map(() => r())
    for (let z = 0; z < n; z++) {
      if (z % 4 === 0) await pause()
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const X = x / n * C, Y = y / n * C, Z = z / n * C, a = X | 0, b = Y | 0, c = Z | 0; let m = 9
        for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const q = (((c + k + C) % C) * C + (b + j + C) % C) * C + (a + i + C) % C, dx = a + i + p[q * 3] - X, dy = b + j + p[q * 3 + 1] - Y, dz = c + k + p[q * 3 + 2] - Z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d
        }
        f[(z * n + y) * n + x] += (1 - Math.min(1, Math.sqrt(m))) * w
      }
    }
  }
  let m = 0, v = 0; for (const x of f) m += x; m /= f.length; for (const x of f) v += (x - m) ** 2; v = Math.sqrt(v / f.length)
  for (let i = 0; i < f.length; i++) o[i] = Math.min(255, Math.max(0, 128 + (f[i] - m) / v * 46))
  const t = new Data3DTexture(o, n, n, n); t.format = RedFormat; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t
}

const MAP = /* glsl */ `
float vOf(float e){ return e < 0. ? .5-.5*sqrt(-e/1.5708) : .5+.5*sqrt(e/.9); }
float eOf(float v){ float y = v*2.-1.; return y < 0. ? -y*y*1.5708 : y*y*.9; }`
const TOP = .9

/**
 * Nubes con volumen. El observador casi no se desplaza respecto de ellas, así que se calculan
 * por franjas sobre un panorama; mostrarlo cuesta lo mismo que una fotografía.
 */
export class Panorama {
  mesh: Mesh; done = false; clear = 1
  private rt: WebGLRenderTarget[]; private front = 0; private row = -1; private mix = 1; private age = 0
  private scene = new Scene(); private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1); private mat: ShaderMaterial; private show: ShaderMaterial
  private sun = new Vector3(0, 9, 0); private light = -1; private H: number; private W: number
  private uT = { value: 0 }; private uPrev = { value: null as unknown }; private uKeep = { value: 0 }; private uSeed = { value: 0 }; private uCam = { value: new Vector3() }; private from = [new Vector3(), new Vector3()]; private pass = 0; private made = [1, 1]; private lit = 1
  static async create(u: Record<string, IUniform>, mobile: boolean) { return new Panorama(u, await puffs(), mobile) }

  private constructor(private u: Record<string, IUniform>, private noise: Data3DTexture, private mobile: boolean) {
    this.W = mobile ? 2048 : 3072; this.H = mobile ? 768 : 1280
    this.rt = [0, 1].map(() => { const t = new WebGLRenderTarget(this.W, this.H, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }); t.texture.wrapS = RepeatWrapping; t.texture.wrapT = ClampToEdgeWrapping; t.scissorTest = true; return t })
    u.tPuff = { value: noise }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    this.mat = new ShaderMaterial({
      uniforms: { ...u, uT: this.uT, tPrev: this.uPrev, uKeep: this.uKeep, uSeed: this.uSeed, uCam: this.uCam }, depthTest: false, depthWrite: false, blending: NoBlending, defines: { N: mobile ? 150 : 230 },
      vertexShader: 'varying vec2 vU; void main(){ vU = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp sampler3D;\n${CLOUD_H}\n${SKY_GLSL}\n${MAP}
varying vec2 vU; uniform sampler2D tPrev; uniform float uKeep, uSeed; uniform sampler3D tPuff; uniform vec3 uTop, uMid, uDeep, uSunC, uAmbC, uCam;
float puff(vec3 p, float l){ return textureLod(tPuff, p, l).r; }
/* Densidad: distancia vertical al techo de la nube, erosionada por tres tamaños de abombamiento. */
float dens(vec3 p, float t, out float h){
  float r2 = dot(p.xz, p.xz), y = p.y+r2*uOff.x; vec2 k = cloudBase(p.xz); h = k.x-y; float A = mix(430., 1500., k.y);
  if (h < -A*.6) return 0.; if (h > A*1.1+500.) return 1.;
  vec3 q = mat3(.80, .36, -.48, -.48, .86, -.16, .36, .36, .86)*vec3(p.x+uT*uDrift, y, p.z); float l = max(0., log2(t/9000.));
  float n = puff(q/7300., l)*.60+puff(q.zxy/2150.+.37, l+1.)*.28; if (t < 26000.) n += puff(q.yzx/640.+.11, l+1.)*.12; else n += .055;
  return clamp((h+min(.6, (n-.50)*1.9)*A)/(mix(130., 260., k.y)+t*.006), 0., 1.);
}
float hg(float c, float g){ float k = g*g; return (1.-k)/(12.566*pow(1.+k-2.*g*c, 1.5)); }
void main(){
  float az = (vU.x*2.-1.)*3.14159265, e = eOf(vU.y); vec3 d = vec3(sin(az)*cos(e), sin(e), -cos(az)*cos(e)), c = vec3(0); float T = 1., mu = dot(d, uSunL), h, hd, wD = 0., wS = 0.;
  float jt = fract(uSeed+sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453), t = 420.*(1.+jt*${mobile ? '.075' : '.05'}), sg = .0105, tn = 0.;
  // fases para tres órdenes de dispersión, cada vez más difusos
  float p0 = mix(hg(mu, .78), hg(mu, -.18), .32), p1 = mix(hg(mu, .39), hg(mu, -.09), .32), p2 = .0796;
    for (int i=0;i<N;i++){
    vec3 p = uCam+d*t; float x = dens(p, t, h), ds = (t*${mobile ? '.040' : '.026'}+14.)*(.72+.56*fract(jt*17.+float(i)*.618));
    // Lejos de la capa se avanza según la distancia que falta; junto a ella el paso se acorta para no saltarse las torres
    if (x <= 0.) { t += max(min(ds*1.6, 520.+t*.011), (-h-1000.)*.5); if (t > 260000. || (d.y > 0. && p.y > 9500.)) break; continue; }
    ds = min(ds, 420.+t*.008);
    float tau = 0., s = 90.; for (int j=0;j<5;j++){ tau += dens(p+uSunL*s, t+s, hd)*s*.62; s *= 2.05; } tau *= sg;
    float H0 = -h, y = p.y+dot(p.xz, p.xz)*uOff.x+1050., amb = .30+.70*smoothstep(700., -200., h);
    vec3 alb = mix(uDeep, uMid, smoothstep(-1300., -150., y)); alb = mix(alb, uTop, smoothstep(-100., 1500., y)); alb *= .84+.32*tx(p.xz+vec2(uT*uDrift, 0.), 41000., 0.).a;
    vec3 sc = uSunC*(p0*exp(-tau)+alb*p1*.62*exp(-tau*.34)+alb*alb*p2*.50*exp(-tau*.11))*(1.-.55*exp(-x*3.))*1.9;
    sc = (sc+uAmbC*amb*.3183*.8)*alb; float a = 1.-exp(-x*sg*ds), w = T*a; c += sc*w; wD += t*w; wS += w; T *= 1.-a; if (T < .012) { T = 0.; break; }
    t += ds; if (t > 260000.) break;
  }
  if (wS > 0.) { vec3 v = d*(wD/wS); float f = 1.-T; c = aerial(c/max(f, 1e-4), v)*f; }
  gl_FragColor = vec4(c, T); if (uKeep > 0.) gl_FragColor = mix(gl_FragColor, textureLod(tPrev, vU, 0.), uKeep);
}` })
    const tri = new Mesh(g, this.mat); tri.frustumCulled = false; this.scene.add(tri)
    this.show = new ShaderMaterial({
      uniforms: { ...u, tA: { value: this.rt[0].texture }, tB: { value: this.rt[1].texture }, uMix: { value: 1 }, uLit: { value: new Vector2(1, 1) }, uPan: { value: 0 }, uFrom: { value: this.from }, uPx: { value: new Vector2(1 / this.W, 1 / this.H) } }, side: BackSide, transparent: true, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: SrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor,
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.);\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${SKY_GLSL}\n${MAP}
varying vec3 vD; uniform sampler2D tA, tB; uniform vec2 uLit; uniform float uMix, uPan, uFlash; uniform vec2 uPx; uniform vec3 uFlashP, uDeep, uEye, uFrom[2];
/* Corrige lo que se ha desplazado el observador desde que se calculó el panorama, como si las nubes estuvieran a la altura media de la capa. */
vec2 at(vec3 d, vec3 o){ float t = d.y < 0. ? min((max(uEye.y, -900.)+1050.)/max(-d.y, 1e-4), 6e4) : 6e4; d = normalize(d*t+uEye-o); return vec2(atan(d.x, -d.z)/6.2831853+.5, vOf(asin(clamp(d.y, -1., 1.)))); }
void main(){
#include <logdepthbuf_fragment>
  vec3 d = normalize(vD); float e = asin(clamp(d.y, -1., 1.)); if (e > ${TOP}) discard; vec2 pa = at(d, uFrom[0]), pb = at(d, uFrom[1]);
  vec4 c = vec4(0); for (int i=0;i<4;i++){ vec2 q = vec2(i<2 ? -.75 : .75, i==0||i==2 ? -.75 : .75)*uPx; c += .25*mix(textureLod(tA, pa+q, 0.)*vec4(vec3(uLit.x), 1.), textureLod(tB, pb+q, 0.)*vec4(vec3(uLit.y), 1.), uMix); } float f = max(0., dot(d, normalize(uFlashP+vec3(0,1e-2,0)))); c.rgb += vec3(.7,.78,1.)*uFlash*pow(f, 130.)*(1.-c.a)*.8;
  gl_FragColor = vec4((tone(c.rgb)+(dith(gl_FragCoord.xy)-.5)/255.)*uPan, mix(1., c.a, uPan));
}` })
    this.mesh = new Mesh(new SphereGeometry(5.5e5, 64, 48), this.show); this.mesh.renderOrder = 9; this.mesh.frustumCulled = false
  }

  /** Avanza el cálculo. `fast`: mientras se espera el primer panorama. */
  step(r: WebGLRenderer, dt: number, fast: boolean, opacity: number) {
    // Mientras llega un panorama nuevo, el anterior se atenúa o aclara según la luz actual
    const lit = (this.u.uSunC.value as Vector3).y * Math.max(.05, (this.u.uSunL.value as Vector3).y + .1) + (this.u.uAmbC.value as Vector3).y + 1e-5
    this.show.uniforms.uLit.value.set(Math.min(1.5, lit / this.made[0]), Math.min(1.5, lit / this.made[1]))
    const s = this.show.uniforms, L = this.u.uSunC.value as Vector3; s.uPan.value = opacity; this.mesh.visible = opacity > 0 && this.done; this.age += dt
    if (this.mix < 1) { this.mix = Math.min(1, this.mix + dt / (this.pass > 1 ? .5 : 1.1)); s.uMix.value = this.front ? this.mix : 1 - this.mix; return }
    const sun = this.u.uSunL.value as Vector3
    if (this.row < 0) {
      // Con el Sol quieto se promedian seis pasadas para quitar el grano; luego se rehace cada cierto tiempo, porque las nubes avanzan
      const at = this.u.uEye.value as Vector3, eye = at.lengthSq() < 9e6 ? at : this.uCam.value, still = this.done && eye.distanceTo(this.uCam.value) < 20 && sun.distanceTo(this.sun) < .012 && Math.abs(L.y - this.light) < .06 * L.y + .002, more = still && this.pass < 6
      if (still && !more && this.age < 30) return
      if (!more) { this.pass = 0; this.age = 0; this.uT.value = this.u.uT.value; this.sun.copy(sun); this.light = L.y; this.uCam.value.copy(eye) }
      this.lit = lit; this.row = 0; this.uKeep.value = this.pass / (this.pass + 1); this.uSeed.value = this.pass * .618; this.uPrev.value = this.rt[this.front].texture; this.pass++
    }
    const n = fast ? Math.ceil(this.H / (this.mobile ? 24 : 40)) : Math.ceil(this.H / (this.mobile ? 96 : 128)), t = this.rt[1 - this.front], xr = r.xr.enabled, old = r.getRenderTarget(), auto = r.autoClear
    t.scissor.set(0, this.row, this.W, n); r.xr.enabled = false; r.autoClear = false; r.setRenderTarget(t); r.render(this.scene, this.cam); r.setRenderTarget(old); r.xr.enabled = xr; r.autoClear = auto
    this.row += n
    if (this.row >= this.H) { this.row = -1; this.front = 1 - this.front; this.made[this.front] = this.lit; this.from[this.front].copy(this.uCam.value); if (this.done) this.mix = 0; else s.uMix.value = this.front; this.done = true; this.probe(r, t, sun) }
  }
  /** Lee cuánta luz del Sol pasa entre las nubes, para atenuar su resplandor. */
  private probe(r: WebGLRenderer, t: WebGLRenderTarget, sun: Vector3) {
    const e = Math.asin(sun.y), v = e < 0 ? .5 - .5 * Math.sqrt(-e / 1.5708) : .5 + .5 * Math.sqrt(e / .9); if (e > TOP) { this.clear = 1; return }
    const x = Math.floor(((Math.atan2(sun.x, -sun.z) / (2 * Math.PI) + .5) % 1) * this.W), y = Math.min(this.H - 1, Math.floor(v * this.H)), b = new Uint16Array(4)
    r.readRenderTargetPixelsAsync(t, x, y, 1, 1, b).then(() => { this.clear = DataUtils.fromHalfFloat(b[3]) }).catch(() => {})
  }
  dispose() { this.rt.forEach(t => t.dispose()); this.noise.dispose(); this.mat.dispose(); this.show.dispose(); this.mesh.geometry.dispose() }
}
