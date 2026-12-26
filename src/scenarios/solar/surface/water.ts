import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, type IUniform, type Texture } from 'three'
import type { Water } from './sites'
import { SKY_GLSL } from './skylight'
import { bitmap, data, HeightMap, noise, pause, type Meta } from './terrain'

/** Cauce: nivel del líquido, dirección de la corriente, distancia a la orilla y espuma. */
export class River {
  private lev!: HeightMap; private f!: Uint8ClampedArray; private n = 0; private o = { fx: 0, fz: 0, sd: -99, foam: 0 }
  private foam!: Uint8ClampedArray
  static async load(id: string, m: Record<string, Meta>) {
    const r = new River(), c = m[id + '_water'], [lev, b] = await Promise.all([HeightMap.load(id + '_water', c, d => { r.foam = d }), bitmap(id + '_flow')])
    const k = document.createElement('canvas'); k.width = k.height = r.n = c.n; const g = k.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); r.f = g.getImageData(0, 0, c.n, c.n).data; r.lev = lev; return r
  }
  get L() { return this.lev.m.L }
  level(x: number, z: number) { return this.lev.at(x, z) }
  /** Corriente (−1 a 1, este y sur), distancia a la orilla en m (positiva dentro del agua) y espuma. */
  at(x: number, z: number) {
    const { n, f, foam, o } = this, L = this.L, u = Math.min(n - 1.001, Math.max(0, (x + L) / (2 * L) * n - .5)), v = Math.min(n - 1.001, Math.max(0, (z + L) / (2 * L) * n - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, p = (j * n + i) * 4, q = p + n * 4
    const w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b, s = (d: Uint8ClampedArray, k: number) => d[p + k] * w0 + d[p + 4 + k] * w1 + d[q + k] * w2 + d[q + 4 + k] * w3
    o.fx = (s(f, 0) - 128) / 127; o.fz = (s(f, 1) - 128) / 127; o.sd = Math.max(Math.abs(x), Math.abs(z)) > L * .995 ? -99 : (s(f, 2) - 128) / 2; o.foam = s(foam, 2) / 255; return o
  }
}

/** Oleaje repetible: r,g pendiente; b y a, dos ruidos para la espuma y la costra. */
export function waveTile() {
  const n = 256, h = new Float32Array(n * n), o = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n; let a = 1, s = 0; for (let k = 5; k <= 80; k *= 2) { s += (1 - Math.abs(noise(u * k + 3, v * k, k)) * 2.2) * a; a *= .5 } h[y * n + x] = s }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, u = x / n, v = y / n, gx = h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n], gz = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]; let f = 0, a = .5; for (let k = 6; k <= 96; k *= 2) { f += noise(u * k + 9, v * k + 5, k) * a; a *= .6 }
    o[q * 4] = 127.5 - gx * 150; o[q * 4 + 1] = 127.5 - gz * 150; o[q * 4 + 2] = 127.5 + f * 210; o[q * 4 + 3] = Math.max(0, h[q] / 1.9) * 255
  }
  return data(o, n, true, true)
}

const VERT = `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aW; varying vec3 vP, vNl; varying vec4 vW; uniform float uNearer;
void main(){ vP = position; vNl = normal; vW = aW; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.);
#include <logdepthbuf_vertex>
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
vFragDepth = 1. + gl_Position.w*uNearer;
#endif
}`
const FRAG = `#include <common>
#include <logdepthbuf_pars_fragment>
${SKY_GLSL}
varying vec3 vP, vNl; varying vec4 vW; uniform vec3 uEye, uSunC, uAmbC, uBody; uniform float uFade, uEdge, uLn, uT, uClear, uWave, uSpeed; uniform sampler2D tFlow, tWave, tC, tShN;
vec4 tap(vec2 p, float s){ return texture2D(tWave, p/s); }
void main(){
#include <logdepthbuf_fragment>
  vec3 rel = vP-uEye; float dist = length(rel), dt = dith(gl_FragCoord.xy); vec2 uv = vP.xz/(2.*uLn)+.5; vec4 fl = texture2D(tFlow, uv); float sh = (fl.b*255.-128.)*.5;
  if (sh < -1.4 || dt >= uFade || uEdge < 1. && smoothstep(.55, 1., length(vP.xz)/uLn) > uEdge+dt*.4) discard;
  // La corriente arrastra la textura en dos fases alternadas, para que no se estire sin límite
  vec2 F = vW.xy*uSpeed; float R = .32, p0 = fract(uT*R), p1 = fract(p0+.5), w = abs(p0*2.-1.); vec2 a = vP.xz-F*(p0-.5)/R, b = vP.xz-F*(p1-.5)/R+17.3; float far = smoothstep(60., 900., dist), depth = max(vW.z, 0.);
#ifdef LAVA
  vec4 n1 = mix(tap(a, 21.), tap(b, 21.), w), n2 = mix(tap(a, 5.3), tap(b, 5.3), w), n3 = tap(vP.xz, 71.);
  float edge = smoothstep(7., 1., sh), pl = n1.b*.62+n2.b*.38+(n3.b-.5)*.35, crust = smoothstep(.36, .50, pl+edge*.12), crack = smoothstep(.70, .93, n2.a)*.55+smoothstep(.78, .96, n1.a)*.9;
  float heat = clamp((1.-crust)*(.62+.5*n2.b)+crack*crust*.62*(1.-edge*.35)+exp(-sh*sh*1.1)*.5, 0., 1.15);
  vec3 em = mix(mix(vec3(.14,.006,.0005), vec3(1.7,.17,.010), smoothstep(.04, .55, heat)), vec3(5.2,1.25,.12), smoothstep(.55, 1.1, heat))*smoothstep(.0, .1, heat);
  vec3 c = em*GLOW + vec3(.022,.019,.018)*(.6+.8*n2.b)*(uSunC*max(uSunL.y, 0.)+uAmbC)*.3183; float al = smoothstep(-1.4, .1, sh);
#else
  vec2 q0 = tap(a, 7.3).rg*2.-1.+(tap(a.yx, 2.1).rg*2.-1.)*.55*(1.-far)+(tap(a, 31.).rg*2.-1.)*.8, q1 = tap(b, 7.3).rg*2.-1.+(tap(b.yx, 2.1).rg*2.-1.)*.55*(1.-far)+(tap(b, 31.).rg*2.-1.)*.8;
  float fast = length(F); vec2 g = mix(q0, q1, w)*uWave*(.35+.32*fast+1.1*vW.w)*mix(1., .30, far);
  vec3 N = normalize(vNl), n = normalize(N+vec3(g.x, 0., g.y)), v = -rel/dist, sun = uSunL; float ct = max(dot(n, v), .03), fr = .02+.98*pow(1.-ct, 5.); fr *= mix(1., .62, far);
  vec3 r = reflect(-v, n); r.y = abs(r.y); vec3 sky = skyColor(normalize(r+vec3(0., .02, 0.))), land = (uSunC*max(sun.y, 0.)*.5+uAmbC)*vec3(.030,.034,.022); vec3 refl = mix(land, sky, smoothstep(LANDLO, LANDHI, r.y));
#ifdef SAT
  vec3 body = texture2D(tC, uv, 1.5).rgb; body = mix(vec3(dot(body, vec3(.33))), body, 1.15)*uBody;
#else
  vec3 body = uBody;
#endif
  float seen = texture2D(tShN, uv).r; vec3 lit = (uSunC*max(sun.y, 0.)*seen+uAmbC)*.3183, c = body*lit;
  c += body*lit*max(0., dot(n, normalize(vec3(-v.x, .4, -v.z)))-.35)*.5;
  float tex = mix(tap(a, 5.1).b*.6+tap(a, 1.35).b*.4, tap(b, 5.1).b*.6+tap(b, 1.35).b*.4, w), lace = mix(tap(a, 3.4).a, tap(b, 3.4).a, w), steep = smoothstep(.985, .80, N.y);
  float fo = clamp(max(vW.w, steep)+smoothstep(.35, .02, depth)*FOAMSHORE*(.4+fast*.4), 0., 1.), foam = smoothstep(1.02-fo*.95, 1.32-fo*.72, tex*.75+lace*.42)*step(.02, fo);
  c = mix(c, refl, fr); c += uSunC*seen*pow(max(dot(normalize(r), sun), 0.), 520.)*9.*(1.-far*.6);
  { float hi = clamp(.5+(tex-.5)*1.5+(lace-.5)*.5, 0., 1.), sl = max(dot(normalize(N+vec3(g.x, 0., g.y)*2.6), sun), 0.); vec3 fl2 = (uSunC*seen*(sl*.8+.12)+uAmbC)*.3183; c = mix(c, mix(vec3(.38,.60,.66), vec3(.92,.96,.97), smoothstep(.12, .62, hi))*fl2, foam); }
  float al = max(1.-exp(-depth*uClear)*(1.-fr), foam)*smoothstep(-.02, .05, depth+foam*.05+far);
#endif
#ifdef AIR
  c = aerial(c, rel);
#endif
  gl_FragColor = vec4(tone(c)*al, al);
}`

export function waterMaterial(w: Water, u: Record<string, IUniform>, tile: Texture, sat: boolean, air: boolean) {
  return new ShaderMaterial({
    uniforms: Object.assign(u, { tWave: { value: tile }, uBody: { value: new Vector3(...w.body) }, uClear: { value: w.clear }, uWave: { value: w.wave }, uSpeed: { value: w.speed } }), transparent: true, depthWrite: false, vertexShader: VERT, fragmentShader: FRAG,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    defines: { GLOW: '1.', FOAMSHORE: w.kind === 'agua' ? '.55' : '.0', LANDLO: w.kind === 'agua' ? '.02' : '.12', LANDHI: w.kind === 'agua' ? '.24' : '.60', ...(sat ? { SAT: 1 } : {}), ...(air ? { AIR: 1 } : {}), ...(w.kind === 'lava' ? { LAVA: 1 } : {}) },
  })
}

/** Superficie del líquido: la misma malla de anillos del suelo, solo donde pasa el cauce. El relieve define la orilla. */
export async function waterMesh(r: River, ground: (x: number, z: number) => number, R: number, mobile: boolean) {
  const m0 = mobile ? 128 : 212, s0 = mobile ? 1.15 : .72, m1 = mobile ? 60 : 96, pos: number[] = [], nor: number[] = [], aw: number[] = [], idx: number[] = []; let W = m0 * s0, s = s0, m = m0, hole = 0, t = performance.now()
  const curve = (x: number, z: number) => r.level(x, z) - (x * x + z * z) / (2 * R * 1000)
  for (;;) {
    const id = new Map<number, number>(), vert = (i: number, j: number) => {
      const k = (j + m) * 4096 + i + m, o = id.get(k); if (o !== undefined) return o
      const x = i * s, z = j * s, h = curve(x, z), e = Math.max(1.5, s * .7), gx = (r.level(x + e, z) - r.level(x - e, z)) / (2 * e), gz = (r.level(x, z + e) - r.level(x, z - e)) / (2 * e), l = 1 / Math.hypot(gx, 1, gz), q = r.at(x, z), d = s < 5 ? h - ground(x, z) : Math.min(4, q.sd * .25), n = pos.length / 3
      pos.push(x, h, z); nor.push(-gx * l, l, -gz * l); aw.push(q.fx, q.fz, d, q.foam); id.set(k, n); return n
    }
    for (let j = -m; j < m; j++) {
      for (let i = -m; i < m; i++) {
        if (i >= -hole && i < hole && j >= -hole && j < hole || r.at((i + .5) * s, (j + .5) * s).sd < -1.4 - s * .75) continue
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); idx.push(a, c, b, b, c, d)
      }
      if (performance.now() - t > 9) { await pause(); t = performance.now() }
    }
    if (W >= r.L) break
    s = 2 * W / m1; m = m1; hole = m1 / 2; W *= 2
  }
  const g = new BufferGeometry(), f = (a: number[], n: number) => new BufferAttribute(new Float32Array(a), n); g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('aW', f(aw, 4)); g.setIndex(new BufferAttribute(new Uint32Array(idx), 1)); return g
}
export function waterSurface(g: BufferGeometry, m: ShaderMaterial) { const o = new Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; return o }
