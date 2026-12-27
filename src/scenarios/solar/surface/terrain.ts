import { GI_GLSL } from './bounce'
import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DirectionalLight, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  DoubleSide, Matrix4, Mesh, MeshLambertMaterial, NoColorSpace, Quaternion, RedFormat, RepeatWrapping, RGBAFormat, ShaderChunk, Texture, Vector2, Vector3, type IUniform,
} from 'three'
import { SKY_GLSL } from './skylight'
import type { Ground } from './sites'
import { flora } from './flora'
import { River } from './water'

/** Semiancho y desplazamiento al sur del mapa de pavimentos del palacio, m. */
export const PAVE = 330, PSHIFT = -90

export const BASE = import.meta.env.BASE_URL + 'sites/'
export const pause = () => new Promise<void>(r => setTimeout(r))
const clamp01 = (x: number) => Math.min(1, Math.max(0, x)), smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// --- ruido ---------------------------------------------------------------------
const P = new Uint8Array(512); { let s = 1234567; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0;[a[i], a[j]] = [a[j], a[i]] } for (let i = 0; i < 512; i++) P[i] = a[i & 255] }
const GX = new Float32Array(256).map((_, i) => Math.cos(i * 2.399963)), GY = new Float32Array(256).map((_, i) => Math.sin(i * 2.399963))
/** Ruido de gradiente 2D; `per` lo hace periódico. */
export function noise(x: number, y: number, per = 256) {
  const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, w = (a: number) => ((a % per) + per) % per & 255, x0 = w(X), x1 = w(X + 1), y0 = w(Y), y1 = w(Y + 1)
  const g = (a: number, b: number, dx: number, dy: number) => { const h = P[P[a] + b]; return GX[h] * dx + GY[h] * dy }
  const s = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10)
  const a = g(x0, y0, u, v), b = g(x1, y0, u - 1, v), c = g(x0, y1, u, v - 1), d = g(x1, y1, u - 1, v - 1)
  return (a + (b - a) * s + (c + (d - c) * s - a - (b - a) * s) * t) * 1.5
}
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

// --- mapas de altura -------------------------------------------------------------
export interface Meta { L: number; n: number; lo: number; hi: number }
let metas: Promise<Record<string, Meta>> | null = null
export const manifest = () => metas ??= fetch(BASE + 'sites.json').then(r => { if (!r.ok) throw new Error('sites.json: ' + r.status); return r.json() }).catch(e => { metas = null; throw e })
export async function bitmap(file: string) {
  const r = await fetch(`${BASE}${file}.webp`); if (!r.ok) throw new Error(`${file}: ${r.status}`)
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
}
export class HeightMap {
  d!: Float32Array; constructor(public m: Meta) {}
  static async load(file: string, m: Meta, raw?: (d: Uint8ClampedArray) => void) {
    const h = new HeightMap(m), b = await bitmap(file), c = document.createElement('canvas'); c.width = c.height = m.n
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); b.close(); const p = g.getImageData(0, 0, m.n, m.n).data, k = (m.hi - m.lo) / 65535; raw?.(p)
    h.d = new Float32Array(m.n * m.n); for (let i = 0; i < h.d.length; i++) h.d[i] = (p[i * 4] * 256 + p[i * 4 + 1]) * k + m.lo
    return h
  }
  /** Interpolación bicúbica B-spline: superficie sin aristas entre píxeles. */
  at(x: number, z: number) {
    const { n, L } = this.m, u = Math.min(n - 3, Math.max(1, (x + L) / (2 * L) * n - .5)), v = Math.min(n - 3, Math.max(1, (z + L) / (2 * L) * n - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, d = this.d
    const a0 = (1 - a) ** 3 / 6, a3 = a * a * a / 6, a1 = (3 * a * a * a - 6 * a * a + 4) / 6, a2 = 1 - a0 - a1 - a3, b0 = (1 - b) ** 3 / 6, b3 = b * b * b / 6, b1 = (3 * b * b * b - 6 * b * b + 4) / 6, b2 = 1 - b0 - b1 - b3
    const R = (r: number) => { const o = r * n + i; return d[o - 1] * a0 + d[o] * a1 + d[o + 1] * a2 + d[o + 2] * a3 }
    return R(j - 1) * b0 + R(j) * b1 + R(j + 1) * b2 + R(j + 2) * b3
  }
  /** Normales del mapa, para que las montañas lejanas conserven detalle que la malla no tiene. */
  normals() {
    const { n, L } = this.m, o = new Uint8Array(n * n * 4), s = 2 * L / n, d = this.d
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1), gx = (d[j * n + i1] - d[j * n + i0]) / ((i1 - i0) * s), gz = (d[j1 * n + i] - d[j0 * n + i]) / ((j1 - j0) * s), q = 1 / Math.hypot(gx, 1, gz), k = (j * n + i) * 4
      o[k] = 127.5 - gx * q * 127.5; o[k + 1] = 127.5 - gz * q * 127.5; o[k + 2] = q * 255; o[k + 3] = 255
    }
    return data(o, n, true)
  }
}
export function data(o: Uint8Array, n: number, mip = false, repeat = false, red = false) {
  const t = new DataTexture(o as Uint8Array<ArrayBuffer>, n, n, red ? RedFormat : RGBAFormat); t.magFilter = LinearFilter; t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter; t.generateMipmaps = mip; t.anisotropy = mip ? 8 : 1
  t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping; t.unpackAlignment = 1; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t
}
async function colorMap(file: string) {
  const t = new Texture(await bitmap(file) as unknown as HTMLImageElement); t.flipY = false; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t
}

/** Textura fina repetible: r,g normal; b altura; a variación de tono. `slabs` la forma con lajas separadas por grietas. */
async function detail(slabs: boolean) {
  const n = 512, h = new Float32Array(n * n), tone = new Float32Array(n * n), r = rng(slabs ? 5 : 8)
  const C = slabs ? 9 : 34, px = new Float32Array(C * C), py = new Float32Array(C * C), pv = new Float32Array(C * C)
  for (let i = 0; i < C * C; i++) { px[i] = r(); py[i] = r(); pv[i] = r() }
  for (let y = 0; y < n; y++) { if (y % 32 === 0) await pause(); for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n; let f = 0, a = .5; for (let o = 8; o <= 128; o *= 2) { f += noise(u * o, v * o, o) * a; a *= .55 }
    const wx = u * C + (slabs ? noise(u * 18, v * 18, 18) * .22 : 0), wy = v * C + (slabs ? noise(u * 18 + 40, v * 18, 18) * .22 : 0), cx = Math.floor(wx), cy = Math.floor(wy); let d1 = 9, d2 = 9, id = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = ((cy + j + C) % C) * C + (cx + i + C) % C, d = Math.hypot(cx + i + px[k] - wx, cy + j + py[k] - wy); if (d < d1) { d2 = d1; d1 = d; id = k } else if (d < d2) d2 = d }
    const q = y * n + x
    if (slabs) { const e = smooth(.0, .05 + .10 * clamp01(.5 + noise(u * 14, v * 14, 14)), d2 - d1 + .07 * clamp01(noise(u * 9 + 3, v * 9, 9) * 2)), top = pv[id] > .22 ? 1 : .25; h[q] = e * top * (.55 + .45 * pv[id]) + f * .16; tone[q] = .5 + (e * top - .5) * .5 + (pv[id] - .5) * .22 + f * .3 }
    else { const s = pv[id] > .62 ? .3 * pv[id] : 0, peb = s > 0 ? Math.max(0, 1 - (d1 / s) ** 2) : 0; h[q] = f * .62 + Math.sqrt(peb) * s * 1.5; tone[q] = .5 + f * .55 + (peb > 0 ? (pv[id] - .8) * .5 : 0) }
  } }
  const o = new Uint8Array(n * n * 4), k = slabs ? 26 : 20
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, gx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * k * .5, gz = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * k * .5, l = 1 / Math.hypot(1, gx, gz)
    o[q * 4] = 127.5 - gx * l * 127.5; o[q * 4 + 1] = 127.5 - gz * l * 127.5; o[q * 4 + 2] = clamp01(h[q] * .7 + .35) * 255; o[q * 4 + 3] = clamp01(tone[q]) * 255
  }
  return data(o, n, true, true)
}

/** Cráteres repetibles en el mismo formato: relieve de mediana y larga distancia en mundos sin aire. */
async function craterTile() {
  const n = 512, h = new Float32Array(n * n), r = rng(99), list = Array.from({ length: 620 }, () => ({ x: r() * n, y: r() * n, R: Math.min(62, 2.6 / Math.sqrt(1 - r())), f: .25 + .75 * r() ** 1.6 })).sort((a, b) => b.R - a.R)
  for (let i = 0; i < n * n; i++) { if (i % 65536 === 0) await pause(); const u = (i % n) / n, v = (i / n | 0) / n; let a = 1.6; for (let o = 8; o <= 128; o *= 2) { h[i] += noise(u * o, v * o, o) * a; a *= .55 } }
  for (const c of list) for (let j = Math.floor(-2.3 * c.R); j <= 2.3 * c.R; j++) for (let i = Math.floor(-2.3 * c.R); i <= 2.3 * c.R; i++) {
    const d = Math.hypot(i, j) / c.R; if (d > 2.3) continue
    h[((Math.floor(c.y) + j + n) % n) * n + (Math.floor(c.x) + i + n) % n] += c.R * c.f * (d < 1 ? (d * d - 1) * .36 + .07 : .07 * d ** -3.2 * clamp01((2.3 - d) / 1.1))
  }
  const o = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = y * n + x, gx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * .5, gz = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * .5, l = 1 / Math.hypot(1, gx, gz)
    o[q * 4] = 127.5 - gx * l * 127.5; o[q * 4 + 1] = 127.5 - gz * l * 127.5; o[q * 4 + 2] = clamp01(.6 + h[q] * .03) * 255; o[q * 4 + 3] = clamp01(.5 + Math.hypot(gx, gz) * .35) * 255
  }
  return data(o, n, true, true)
}

// --- material ----------------------------------------------------------------------
const PARS = /* glsl */ `
varying vec3 vP, vNl; uniform mat3 uSite; uniform vec3 uEye; uniform float uFade, uEdge, uLn, uLf;
uniform sampler2D tNn, tNf, tShN, tShF, tC, tCm, tCf, tDet, tDet2, tFlow; uniform vec3 uRock;
float sunSeen = 1., gloss = 0.; vec3 nL = vec3(0,1,0), glow = vec3(0.);
${SKY_GLSL}
vec2 rot(vec2 p){ return vec2(p.x*.8-p.y*.6, p.x*.6+p.y*.8); }
vec4 det(vec2 p, out vec2 g){                      // tres escalas giradas entre sí, para ocultar la repetición
  vec4 a = texture2D(tDet, p/DS), b = texture2D(tDet, rot(p)/(DS*.23)), c = texture2D(tDet, rot(rot(p))/(DS*5.7));
  vec2 gb = b.rg*2.-1., gc = c.rg*2.-1.; gb = vec2(gb.x*.8+gb.y*.6, -gb.x*.6+gb.y*.8); gc = vec2(gc.x*.28+gc.y*.96, -gc.x*.96+gc.y*.28);
  g = (a.rg*2.-1.)*DW.x + gb*DW.y + gc*DW.z; return vec4(a.b, b.b, c.b, a.a*.5+b.a*.2+c.a*.3);
}
`
const ALB = /* glsl */ `
  vec3 rel = vP - uEye; float dist = length(rel), r0 = max(abs(vP.x), abs(vP.z)); vec2 uvN = vP.xz/(2.*uLn)+.5, uvF = vP.xz/(2.*uLf)+.5;
  float inN = 1.-smoothstep(.80, .94, r0/uLn), dt = dith(gl_FragCoord.xy);
  if (uFade < 1. && dt >= uFade) discard;
  if (uEdge < 1. && smoothstep(.55, 1., length(vP.xz)/uLf) > uEdge + dt*.4) discard;
  sunSeen = mix(texture2D(tShF, uvF).r, texture2D(tShN, uvN).r, inN);
  vec2 dg; vec3 alb;
#ifdef RIVER
  float sh = mix(-400., (texture2D(tFlow, uvN).b*255.-128.)*.5, step(r0, uLn));                         // metros hacia dentro del cauce
#else
  float sh = -400.;
#endif
#ifdef PLANT
  alb = vCol*(.82+.36*vTone); nL = normalize(vNl);
#elif defined(ROCK)
  vec3 an = abs(vNl); vec2 rp = an.y > an.x && an.y > an.z ? vP.xz : an.x > an.z ? vP.zy : vP.xy;
  vec4 dv = det(rp*1.7, dg); nL = normalize(vNl + .55*(an.y > an.x && an.y > an.z ? vec3(dg.x, 0, dg.y) : an.x > an.z ? vec3(0, dg.y, dg.x) : vec3(dg, 0)));
  alb = uRock*(.62+.76*dv.a)*(.8+.4*vTone); alb = mix(alb, uDustC, smoothstep(.55, .95, nL.y)*.45); ROCKFX
#else
  vec3 far3 = texture2D(tNf, uvF).rgb, near3 = texture2D(tNn, uvN).rgb; vec3 nf = normalize(vec3(far3.r*2.-1., far3.b, far3.g*2.-1.)), nn = normalize(vec3(near3.r*2.-1., near3.b, near3.g*2.-1.));
  nL = normalize(mix(normalize(vNl), mix(nf, nn, inN), smoothstep(260., 900., dist)*step(r0, uLf*.98)));
  vec4 dv = det(vP.xz, dg); float steep = smoothstep(.82, .55, nL.y); float dk = (1.-smoothstep(60., 1500., dist)*.7);
  float big = texture2D(tDet, vP.xz/437.).a*.6+texture2D(tDet, rot(vP.xz)/1911.).a*.4;
  SURF
  nL = normalize(nL + vec3(dg.x, 0, dg.y)*dk);
#endif
  diffuseColor.rgb = max(alb, 0.);
`
const FAR = `vec4 k1 = texture2D(tDet2, vP.xz/830.), k2 = texture2D(tDet2, rot(vP.xz)/6100.), k3 = texture2D(tDet2, rot(rot(vP.xz))/47000.);
  dg = dg*dk + (k1.rg*2.-1.)*smoothstep(150., 700., dist)*.8 + (k2.rg*2.-1.)*smoothstep(1500., 6000., dist)*.7 + (k3.rg*2.-1.)*smoothstep(9000., 30000., dist)*.35; dk = 1.;`
const SURF: Record<string, string> = {
  moon: `${FAR} alb = vec3(.150,.144,.134)*(.62+.42*dv.a+.42*big); alb *= .9+.25*dv.r;`,
  mercury: `${FAR} float g = texture2D(tCf, uvF).r; alb = vec3(.112,.103,.094)*(.55+.5*mix(.62, g*1.25, smoothstep(300., 4000., dist)))*(.6+.45*dv.a+.35*big);`,
  mars: `steep = smoothstep(.95, .78, nL.y); float bed = smoothstep(.43, .53, big*.72+dv.b*.32)*(1.-smoothstep(140., 420., dist)); vec4 sl = texture2D(tDet2, rot(vP.xz)/15.); dg = mix(dg, (sl.rg*2.-1.)*.75+dg*.4, bed);
  float g = mix(.46+.35*(big-.5), texture2D(tCm, vP.xz/1560.+.5).r, 1.-smoothstep(660., 770., r0)); g = mix(g, texture2D(tC, vP.xz/512.+.5).r, 1.-smoothstep(215., 250., r0));
  g = mix(g, .45, .12); g += (dv.a-.5)*.42*dk; alb = mix(vec3(.075,.050,.037), vec3(.40,.235,.138), clamp(g*1.05, 0., 1.)); alb *= mix(1., .62+.72*sl.a, bed); alb = mix(alb, vec3(.27,.145,.08), smoothstep(400., 9000., dist)*.6);
  float beds = texture2D(tDet, vec2(vP.y*.055, (vP.x+vP.z)*.0016)).a; alb *= mix(1., .50+1.*beds, steep*(1.-smoothstep(900., 3000., dist))); dg *= .55+.6*steep;`,
  earth: `vec3 cf = texture2D(tCf, vP.xz/100000.+.5).rgb, cn = texture2D(tC, uvN).rgb; vec3 c = mix(cf, cn, inN); c *= c*.30+.68; { float cl = dot(c, vec3(.3,.59,.11)); c = mix(vec3(cl), c, .72); c = mix(c, cl*vec3(1.22,.97,.74), .45); } steep = smoothstep(.96, .74, nL.y); alb = c*vec3(.52,.485,.45)*(.62+.52*dv.a*dk+.26*(1.-dk)+.24*big);
  float beds = texture2D(tDet, vec2(vP.y*.03, (vP.x-vP.z)*.0011)).a; alb *= mix(1., .62+.76*beds, steep*(1.-smoothstep(1500., 6000., dist))); vec4 sl = texture2D(tDet2, rot(vP.xz)/21.); float crust = smoothstep(.44, .58, big*.7+dv.b*.3)*(1.-steep)*(1.-smoothstep(120., 420., dist)); dg = mix(dg, (sl.rg*2.-1.)*.45+dg*.55, crust); alb *= mix(1., .80+.4*sl.a, crust); float salt = smoothstep(.62, .8, texture2D(tDet, vP.xz/97.).a)*(1.-steep)*(1.-smoothstep(150., 500., dist)); alb = mix(alb, vec3(.50,.45,.40), salt*.3); alb = mix(alb, vec3(.62), smoothstep(2650., 3050., vP.y+dot(vP.xz,vP.xz)*7.84e-8)*.25);`,
  venus: `vec4 gr = texture2D(tDet2, rot(vP.xz)/2.6), g2 = texture2D(tDet2, vP.xz/.61); dg = dg*1.15+(gr.rg*2.-1.)*.42+(g2.rg*2.-1.)*.3; alb = mix(vec3(.050,.043,.037), vec3(.155,.135,.112), dv.a)*(.7+.6*big)*(.42+.72*gr.a+.46*g2.a); alb *= .74+.36*dv.r; alb = mix(alb, vec3(.062,.052,.043)*(.6+.8*dv.g), smoothstep(.50,.66,big*.6+(1.-dv.r)*.35)*.8);`,
  patagonia: `vec3 cf = texture2D(tCf, vP.xz/100000.+.5).rgb, cn = texture2D(tC, uvN).rgb, c = mix(cf, cn, inN); { float cl = dot(c, vec3(.3,.59,.11)); c = mix(c, vec3(cl)*vec3(1.,1.02,.94), mix(.42, .85, smoothstep(.35, .75, cl))*smoothstep(600., 5000., dist)); } dg += ((texture2D(tDet2, vP.xz/830.).rg*2.-1.)*smoothstep(200., 900., dist)*.5+(texture2D(tDet2, rot(vP.xz)/6100.).rg*2.-1.)*smoothstep(2500., 9000., dist)*.55)*smoothstep(1., .9, nL.y); c *= vec3(.46,.45,.41)*(.62+.5*dv.a*dk+.25*(1.-dk)+.24*big);
  steep = smoothstep(.93, .72, nL.y); float grass = smoothstep(.40, .62, big*.75+dv.b*.22), nearD = 1.-smoothstep(90., 700., dist);
  vec3 soil = mix(vec3(.115,.088,.062), vec3(.20,.165,.12), dv.a), herb = mix(vec3(.135,.125,.052), vec3(.23,.19,.085), dv.a*.7+dv.r*.3), ston = mix(vec3(.105,.10,.092), vec3(.235,.225,.205), dv.a)*(.75+.5*big);
  vec3 g = mix(soil, herb, grass*.85); g = mix(g, ston, max(steep, smoothstep(.56, .72, dv.b*.5+(1.-big)*.55)*.6)); alb = mix(c, g, nearD*.86);
  float bank = smoothstep(-13.-6.*big, -3., sh); alb = mix(alb, ston*mix(1., .8+.5*dv.g, .6), bank); dg *= 1.+.7*max(bank, steep); alb *= mix(1., .50, smoothstep(-1.6-dv.a, -.2, sh)); alb = mix(alb, vec3(.72,.75,.78), smoothstep(1500., 1900., vP.y+dot(vP.xz,vP.xz)*7.84e-8+(big-.5)*500.)*smoothstep(.45, .8, nL.y)*.35);`,
  titan: `steep = smoothstep(.93, .70, nL.y); alb = mix(vec3(.085,.058,.036), vec3(.21,.155,.10), dv.a)*(.66+.7*big); alb = mix(alb, vec3(.27,.215,.15)*(.6+.6*dv.a), smoothstep(.55, .72, dv.b*.6+big*.4)*.6*(1.-steep));
  float beds = texture2D(tDet, vec2(vP.y*.021, (vP.x+vP.z)*.0012)).a; alb *= mix(1., .42+1.15*beds, steep); vec4 sl = texture2D(tDet2, rot(vP.xz)/37.); dg += (sl.rg*2.-1.)*.35*steep; alb *= mix(1., .46, smoothstep(-5.-3.*dv.a, -.5, sh));`,
  io: `vec4 k1 = texture2D(tDet2, vP.xz/830.), k2 = texture2D(tDet2, rot(vP.xz)/6100.); dg = dg*dk+(k1.rg*2.-1.)*smoothstep(150., 700., dist)*.5; vec3 c = texture2D(tCf, uvF).rgb;
  vec3 sul = mix(vec3(.44,.36,.14), vec3(.62,.56,.31), dv.a*.6+k1.a*.5); sul = mix(sul, vec3(.74,.72,.62), smoothstep(.50, .66, k1.a*.55+big*.5)*.75); sul = mix(sul, vec3(.42,.19,.07), smoothstep(.60, .72, texture2D(tDet, rot(vP.xz)/311.).a*.6+(1.-k1.a)*.42)*.7); sul = mix(sul, c*.72, smoothstep(900., 6000., dist));
  float lob = smoothstep(-210., -70., sh+(big-.5)*190.)*.94; lob = max(lob, smoothstep(.60, .68, k2.a*.55+k1.a*.22+big*.26)*.85*(1.-smoothstep(900., 5000., dist))); { float rim = r0/uLn+(texture2D(tDet, vP.xz/1911.).a-.5)*.7; lob *= 1.-smoothstep(.42, .80, rim)*smoothstep(500., 2500., dist); } vec4 pa = texture2D(tDet2, rot(vP.xz)/13.); vec3 bas = mix(vec3(.016,.014,.0135), vec3(.055,.047,.042), dv.a*.7+pa.a*.35); bas = mix(bas, vec3(.27,.23,.11), smoothstep(.62, .80, dv.b*.55+big*.42)*.4*(1.-smoothstep(-120., -45., sh)));
  alb = mix(sul*(.6+.5*dv.a), bas*.62, min(1., lob*1.06)); dg = mix(dg, (pa.rg*2.-1.)*.8+dg*.6, lob*(1.-smoothstep(120., 500., dist)));
  float hot = exp(min(0., sh+.8)*.17); glow = vec3(1.,.16,.018)*exp(min(0., sh+.8)*.11)*alb*1.1 + vec3(1.1,.13,.01)*smoothstep(-3.4, -.7, sh)*smoothstep(.50, .22, pa.a*.6+pa.b*.4)*1.1;`,
  enceladus: `vec4 k1 = texture2D(tDet2, vP.xz/830.), k2 = texture2D(tDet2, rot(vP.xz)/6100.); dg = dg*dk*.75 + (k1.rg*2.-1.)*smoothstep(150., 700., dist)*.55 + (k2.rg*2.-1.)*smoothstep(1500., 6000., dist)*.9 + (texture2D(tDet2, rot(rot(vP.xz))/31000.).rg*2.-1.)*smoothstep(8000., 20000., dist)*.7; steep = smoothstep(.97, .86, nL.y);
  alb = vec3(.84,.875,.91)*(.80+.22*dv.a+.08*big); alb = mix(alb, vec3(.50,.68,.80)*(.75+.4*k1.a), smoothstep(.45, .75, steep*.6+(1.-big)*.5)*.40); alb = mix(alb, vec3(.42,.62,.74), smoothstep(-190., -300., vP.y+dot(vP.xz,vP.xz)*1.98e-6)*.5*step(r0, uLn));`,
  pluto: `vec4 k1 = texture2D(tDet2, vP.xz/830.), k2 = texture2D(tDet2, rot(vP.xz)/6100.); dg = dg*dk*.7 + (k1.rg*2.-1.)*smoothstep(150., 700., dist)*.35 + (k2.rg*2.-1.)*smoothstep(1500., 6000., dist)*.4; float g = texture2D(tCf, uvF).r, mt = smoothstep(130., 420., vP.y+dot(vP.xz,vP.xz)*4.2e-7); steep = smoothstep(.95, .75, nL.y);
  vec3 n2 = vec3(.80,.725,.625)*(.80+.24*dv.a+.12*big); n2 = mix(n2, vec3(.62,.52,.42), smoothstep(.55, .75, dv.b*.4+(1.-big)*.6)*.45); n2 = mix(n2, vec3(.46,.34,.25)*(.7+.5*dv.a), smoothstep(-7., -18., vP.y+dot(vP.xz,vP.xz)*4.2e-7)*inN*.55); vec3 wat = mix(vec3(.30,.20,.145), vec3(.78,.74,.68), smoothstep(.28, .72, g*.55+k2.a*.35+dv.a*.12-steep*.10)); alb = mix(n2, wat, mt);`,
}
/** Pavimentos y césped según `tPave`; más lejos, la imagen satelital, y el mar donde lo indica la máscara. */
SURF.estambul = `vec3 cf = texture2D(tCf, vP.xz/100000.+.5).rgb, cn = texture2D(tC, uvN).rgb, c = mix(cf, cn, inN); { float cl = dot(c, vec3(.3,.59,.11)); c = mix(vec3(cl), c, 1.1); } c *= c*.55+.45; c *= vec3(.50,.485,.45)*(.70+.4*dv.a*dk+.2*(1.-dk)+.22*big); steep = smoothstep(.90, .70, nL.y);
  vec2 um = (vP.xz+vec2(0., PSHIFT))/(2.*PAVE)+.5; vec3 mk = all(lessThan(abs(um-.5), vec2(.498))) ? texture2D(tPave, um).rgb : vec3(0.); float nearD = 1.-smoothstep(350., 1300., dist), fine = 1.-smoothstep(60., 260., dist);
  float gn = clamp(dv.a*.5+big*.5, 0., 1.), k1 = smoothstep(.40, .60, texture2D(tDet, vP.xz/19.).a); vec3 g1 = pow(mix(texture(tLay, vec3(vP.xz/2.7, 17.)).rgb, texture(tLay, vec3(rot(vP.xz)/3.9+.3, 17.)).rgb, k1), vec3(2.2)), g2 = pow(texture(tLay, vec3(rot(vP.xz)/2.3, 18.)).rgb, vec3(2.2));
  vec3 lawn = mix(g1*vec3(1.16,1.10,.95), g2*vec3(1.32,1.15,.95), smoothstep(.48, .74, big*.6+dv.b*.45))*(.72+.56*gn); lawn = mix(lawn, vec3(.105,.125,.045), (1.-fine)*.5)*1.22; lawn = mix(vec3(dot(lawn, vec3(.3,.59,.11)))*vec3(1.,1.08,.72), lawn, .72);
  float gr = clamp((c.g*1.9-c.r-c.b*.9)*26., 0., 1.); vec3 dirt = mix(vec3(.13,.108,.082), vec3(.22,.19,.145), dv.a)*(.6+.55*g1.r/.1); c = mix(c, mix(dirt, lawn, gr), nearD*.78*step(r0, uLn));
  vec2 q = mat2(.8934, .4493, -.4493, .8934)*vP.xz; vec4 cb = texture(tLay, vec3(q/2.2, 7.)), sb = texture(tLay, vec3(q/3.2, 8.)); vec3 nc = texture(tLayN, vec3(q/2.2, 7.)).rgb, ns = texture(tLayN, vec3(q/3.2, 8.)).rgb; float wear = texture2D(tDet, rot(vP.xz)/11.).a;
  vec3 cob = pow(cb.rgb, vec3(2.2))*(.62+.40*big+.40*wear), slb = pow(sb.rgb, vec3(2.2))*(.62+.35*big+.40*wear); cob = mix(cob, lawn*.8, smoothstep(.55, .75, wear*.6+(1.-cb.g)*.5)*.35);
  float ms = mk.r+mk.g+mk.b, ed = (dv.b-.5)*.30+(wear-.5)*.35+(cb.g-.45)*.25*fine; float kr = smoothstep(.42, .58, mk.r+ed), kg = smoothstep(.4, .6, mk.g); alb = mix(c, lawn, smoothstep(.2, .7, mk.b));
  { float rim = smoothstep(.10, .42, mk.r+ed*.7)*(1.-kr); alb = mix(alb, dirt*.85, rim*.75); }          // tierra pisada en el borde del pavimento
  alb = mix(alb, cob, kr); alb = mix(alb, slb, kg); dg *= 1.-.85*max(kr, kg); vec2 nd = ((nc.rg*2.-1.)*kr+(ns.rg*2.-1.)*kg)*fine; nd = vec2(nd.x*.8934-nd.y*.4493, nd.x*.4493+nd.y*.8934)*vec2(1.,1.); dg += vec2(nd.x, nd.y)*1.1; gloss = kg*(1.-ns.b*.8)+kr*.12; alb = mix(alb, vec3(.27,.24,.19)*(.6+.6*dv.a), steep*.6*nearD);
  { vec2 m2 = vP.xz; float sea = max(abs(m2.x), abs(m2.y)) < 11800. ? texture2D(tCm, m2/24000.+.5).r : max(abs(m2.x), abs(m2.y)) < 49800. ? texture2D(tCm, m2/100000.+.5).g : 0.; sea = max(sea, smoothstep(-1., 1.5, sh)); if (sea > .02) { vec3 v = -rel/dist; vec2 w2 = (texture2D(tDet, vP.xz/61.).rg+texture2D(tDet, rot(vP.xz)/190.).rg-1.)*.16; vec3 n = normalize(vec3(w2.x, 1., w2.y)), rr = reflect(-v, n); rr.y = abs(rr.y)+.03; float fr = (.02+.98*pow(1.-max(dot(n, v), .03), 5.))*.62; nL = mix(nL, vec3(0.,1.,0.), sea); dg *= 1.-sea; alb = mix(alb, vec3(.012,.040,.052), sea); glow = skyColor(normalize(rr))*fr*sea; } }`
const RED = /* glsl */ `vec3 cOut = gl_FragColor.rgb;
#ifdef AIR
  cOut = aerial(cOut, vP - uEye);
#endif
  gl_FragColor = vec4(tone(cOut), 1.);`

/** Material iluminado de three.js con el albedo, la normal, la sombra del relieve y el aire de cada sitio. */
export function groundMaterial(kind: Ground['kind'], u: Record<string, IUniform>, air: boolean, rock: boolean, plant = false, river = false, cL: [number, number] = [256, 780]) {
  const m = new MeshLambertMaterial(), slab = kind === 'venus'
  m.defines = { DS: slab ? '11.' : '3.1', DW: slab ? 'vec3(.95,.35,.35)' : kind === 'moon' || kind === 'mercury' ? 'vec3(.42,.34,.45)' : 'vec3(.36,.30,.42)' }
  if (air) m.defines.AIR = 1; if (rock) m.defines.ROCK = 1; if (plant) { m.defines.PLANT = 1; m.side = DoubleSide } if (river) m.defines.RIVER = 1; const cols = { mars: '.27,.145,.08', earth: '.36,.26,.18', venus: '.09,.078,.066', moon: '.135,.13,.122', mercury: '.1,.092,.084', patagonia: '.13,.115,.075', titan: '.15,.105,.065', io: '.40,.34,.16', enceladus: '.84,.87,.90', pluto: '.76,.68,.58', estambul: '.2,.17,.13' }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP, vNl; uniform float uNearer;\n${rock ? 'varying float vTone;' : ''}${plant ? 'attribute vec3 aCol; varying vec3 vCol; uniform float uT;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${rock ? 'vP = (instanceMatrix*vec4(position,1.)).xyz; vNl = normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)))); vTone = fract(instanceMatrix[3].x*7.31);' + (plant ? 'vCol = aCol; { float q = position.y*position.y*length(instanceMatrix[1].xyz), t = uT*1.7+instanceMatrix[3].x*.13+instanceMatrix[3].z*.09; transformed += (vec3(sin(t)+.4*sin(t*2.7+position.x*3.), 0., cos(t*.8))*.030*q)*mat3(instanceMatrix)/dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz); }' : '') : 'vP = position; vNl = normal;'}`)
      .replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\n#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\nvFragDepth = 1. + gl_Position.w*uNearer;\n#endif')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${rock ? `varying float vTone; ${plant ? 'varying vec3 vCol;' : ''} const vec3 uDustC = vec3(${cols[kind]});` : ''}\n${kind === 'estambul' ? `#define PAVE ${PAVE.toFixed(1)}\n#define PSHIFT ${PSHIFT.toFixed(1)}\nuniform mediump sampler2DArray tLay, tLayN; uniform sampler2D tPave; uniform vec3 uSunC;\n${GI_GLSL}` : ''}\n${PARS}`)
      .replace('#include <map_fragment>', ALB.replace('SURF', SURF[kind]).replace('ROCKFX', kind === 'io' ? 'alb *= mix(1., .28, smoothstep(-190., -60., sh)); glow = vec3(1.,.16,.018)*exp(min(0., sh)*.17)*alb*6.*max(0., .6-nL.y*.5);' : river ? 'alb *= mix(1., .55, smoothstep(-1.5, 0., sh));' : '').replaceAll('1560.', (cL[1] * 2).toFixed(1)).replaceAll('512.', (cL[0] * 2).toFixed(1)).replace('smoothstep(660., 770., r0)', `smoothstep(${(cL[1] * .846).toFixed(1)}, ${(cL[1] * .987).toFixed(1)}, r0)`))
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix)*(uSite*nL));')
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= sunSeen;'))
      .replace('#include <aomap_fragment>', kind === 'estambul' ? `{ vec3 n = normalize(nL), skyE = SKYE, sunE = uSunC*(max(uSunL.y, 0.)*.62+.10*smoothstep(-.02, .1, uSunL.y)); float w = giWeight(vP); vec4 g = giVis(vP+vec3(0.,.25,0.), ${rock ? 'n' : 'vec3(0.,1.,0.)'}); float vis = mix(.5+.5*n.y, clamp(g.a+dot(g.xyz, n), 0., 1.), w), bou = mix((.5-.5*n.y)*.42, giBounce(vP+vec3(0.,.25,0.), ${rock ? 'n' : 'vec3(0.,1.,0.)'}, n), w);
        reflectedLight.indirectDiffuse = (skyE*vis+(skyE*.9+sunE*vec3(1.05,1.,.90))*bou+skyE*.012)*diffuseColor.rgb*RECIPROCAL_PI; if (gloss > .01) { vec3 v = normalize(vP-uEye), rv = reflect(v, n); rv.y = abs(rv.y)+.02; reflectedLight.indirectDiffuse += skyColor(normalize(rv))*clamp(g.a+dot(g.xyz, rv), 0., 1.)*(.03+.5*pow(1.-max(0., -dot(v, n)), 5.))*gloss; } }` : '')
      .replace('#include <tonemapping_fragment>', RED).replace('#include <colorspace_fragment>', '')
  }
  m.customProgramCacheKey = () => `suelo-${kind}-${air}-${rock}-${plant}-${river}-${cL}`
  return m
}

// --- terreno -------------------------------------------------------------------------
/** Piedra suelta que se puede recoger. */
export interface Pebble { x: number; y: number; z: number; s: number; gone: boolean; take(): void }
export class Terrain {
  pebbles: Pebble[] = []
  group = new Group(); rocks: { x: number; z: number; r: number; h?: number }[] = []
  private tex: Texture[] = []; private near!: HeightMap; private far!: HeightMap; private shade: Shade[] = []; private mats: MeshLambertMaterial[] = []; river: River | null = null
  /** `shape` corrige la altura natural donde hay construcciones. */
  constructor(private g: Ground, private R: number, private u: Record<string, IUniform>, private air: boolean, private mobile: boolean, private wet = false, private shape: ((x: number, z: number, h: number) => number) | null = null) {}

  async load(id: string, clear: [number, number, number][], progress: (f: number) => void) {
    const m = await manifest(), mars = this.g.files, get = (k: string) => mars.includes(k) ? colorMap(`${id}_${k}`) : Promise.resolve(data(new Uint8Array([128, 128, 128, 255]), 1))
    const [near, far, c, cm, cf, river, flow] = await Promise.all([HeightMap.load(id + '_near', m[id + '_near']), HeightMap.load(id + '_far', m[id + '_far']), get('c'), get('cm'), get('cf'), this.wet ? River.load(id, m) : null, this.wet ? colorMap(id + '_flow') : null])
    this.near = near; this.far = far; this.river = river; if (this.shape) { const { n, L } = near.m, s = 2 * L / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) near.d[j * n + i] = this.shape((i + .5) * s - L, (j + .5) * s - L, near.d[j * n + i]) } progress(.35); await pause()
    const set = (k: string, t: Texture) => { this.u[k] = { value: t }; this.tex.push(t) }
    if (flow) { flow.generateMipmaps = false; flow.minFilter = LinearFilter; set('tFlow', flow) } set('tC', c); set('tCm', cm); set('tCf', cf); set('tNn', near.normals()); await pause(); set('tNf', far.normals()); await pause(); set('tDet', await detail(this.g.kind === 'venus')); set('tDet2', this.g.craters ? await craterTile() : await detail(!['venus', 'enceladus', 'pluto'].includes(this.g.kind))); progress(.45); await pause()
    this.u.uLn = { value: near.m.L }; this.u.uLf = { value: far.m.L }; this.u.uRock = { value: new Vector3(...this.g.rocks.color) }
    this.shade = [new Shade(near), new Shade(far)]; set('tShN', this.shade[0].tex); set('tShF', this.shade[1].tex)
    const mesh = new Mesh(await this.build(f => progress(.45 + f * .45)), this.mat(false)); mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh)
    this.scatter(clear); if (this.g.kind === 'patagonia') await this.plant(id, clear[0]); progress(1)
  }
  mat(rock: boolean, plant = false) { const m = groundMaterial(this.g.kind, this.u, this.air, rock, plant, this.wet, this.g.c); this.mats.push(m); return m }

  private levels: { s: number; m: number }[] = []
  /** Altura de la malla dibujada: lejos del punto de llegada sus celdas son más anchas y difiere de `height`. */
  surface(x: number, z: number) {
    const r = Math.max(Math.abs(x), Math.abs(z)), l = this.levels.find(q => r <= q.s * q.m); if (!l || l === this.levels[0]) return this.height(x, z)
    const s = l.s, i = Math.floor(x / s), j = Math.floor(z / s), u = x / s - i, v = z / s - j, h = (a: number, b: number) => this.height((i + a) * s, (j + b) * s), b = h(1, 0), c = h(0, 1)
    if ((i + j) & 1) { if (u + v < 1) { const a = h(0, 0); return a + (b - a) * u + (c - a) * v } const d = h(1, 1); return d + (c - d) * (1 - u) + (b - d) * (1 - v) }
    const a = h(0, 0), d = h(1, 1); return u > v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v
  }
  /** Altura del suelo en metros; x hacia el este, z hacia el sur. */
  height(x: number, z: number) { const h = this.natural(x, z); return this.shape ? this.shape(x, z, h) : h }
  private natural(x: number, z: number) {
    const r = Math.max(Math.abs(x), Math.abs(z)), Ln = this.near.m.L, w = 1 - smooth(Ln * .74, Ln * .97, r), Lf = this.far.m.L; let h = 0
    if (w > 0) h += this.near.at(x, z) * w
    if (w < 1) h += this.far.at(x, z) * (1 - w) * (r > Lf ? Math.exp(-(r - Lf) / Lf) : 1)
    const curve = (x * x + z * z) / (2 * this.R * 1000); if (!this.river || r > this.river.L) return h + this.fine(x, z, r) - curve
    const q = this.river.at(x, z).sd, l = this.river.level(x, z); h += this.fine(x, z, r) * (.25 + .75 * smooth(0, 14, Math.abs(q)))
    if (q > 1.2) h = Math.min(h, l - .10 - .05 * Math.min(q, 6)); else if (q < -1.2 && q > -60) h = Math.max(h, l + .05 + .04 * Math.min(-q, 5))
    return h - curve
  }
  private fine(x: number, z: number, r: number) {
    const k = this.g.rough; let h = 0
    if (r < 2600) { const f = 1 - smooth(1500, 2600, r); let a = k; for (let l = 13; l > .9; l *= .47) { h += noise(x / l + 7.3, z / l - 2.1) * a * f; a *= .56 } }
    if (this.g.kind === 'mars' && r < 600) {                                              // estratos de roca que asoman como repisas en las laderas
      const e = 4, y = this.near.at(x, z), s = Math.hypot(this.near.at(x + e, z) - this.near.at(x - e, z), this.near.at(x, z + e) - this.near.at(x, z - e)) / (2 * e), f = smooth(.20, .45, s) * (1 - smooth(480, 600, r)) * clamp01(.75 + noise(x / 34, z / 34) * 1.4)
      if (f > 0) { const q = y + noise(x / 41, z / 41) * 3 + noise(x / 7, z / 7) * .5; for (const st of [2.3, .8]) { const t = q / st, i = t - Math.floor(t), v = clamp01((i - .3) / .4); h += (v * v * (3 - 2 * v) - i) * st * f * .62 } }
    }
    if (this.g.kind === 'earth' && r < 9000) {                                            // cárcavas en las laderas de arcilla y sal
      const e = 26, s = r < 3900 ? Math.hypot(this.near.at(x + e, z) - this.near.at(x - e, z), this.near.at(x, z + e) - this.near.at(x, z - e)) / (2 * e) : .12, f = smooth(.07, .42, s) * (1 - smooth(6000, 9000, r))
      if (f > 0) { let a = 9.5, q = 0; const wx = x + noise(x / 60, z / 60) * 22, wz = z + noise(x / 60 + 31, z / 60) * 22; for (let l = 62; l > 3; l *= .5) { q += (Math.abs(noise(wx / l, wz / l + 3.7)) * 2 - .55) * a; a *= .52 } h += q * f }
    }
    if (this.g.craters && r < 700) for (let c = 1.7; c < 16; c *= 1.9) {                   // cráteres de 1 a 9 m
      const i = Math.floor(x / c), j = Math.floor(z / c)
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const q = P[P[(i + a) & 255] + ((j + b) & 255)], q2 = P[(q + 57 + (c * 10 | 0)) & 255]; if (q2 > 96) continue
        const D = c * (.28 + .30 * (P[(q2 + 91) & 255] / 255)), d = Math.hypot((i + a + P[(q + 11) & 255] / 255) * c - x, (j + b + P[(q + 133) & 255] / 255) * c - z) / D * 2
        if (d < 2.2) h += (d < 1 ? (d * d - 1) * .15 * D + .028 * D : .028 * D * d ** -3.4 * clamp01((2.2 - d) / .9)) * (.35 + .65 * q2 / 96) * this.g.craters
      }
    }
    return h
  }

  /** Malla de anillos concéntricos: celdas de menos de un metro bajo los pies y de kilómetros en el horizonte. */
  private async build(progress: (f: number) => void) {
    const wide = !!this.shape, m0 = wide ? this.mobile ? 122 : 192 : this.mobile ? 128 : 212, s0 = wide ? this.mobile ? 1.8 : 1.14 : this.mobile ? 1.15 : .72, m1 = this.mobile ? 60 : 96, levels: { s: number; m: number; hole: number }[] = [{ s: s0, m: m0, hole: 0 }]
    let W = m0 * s0; while (W < 160000) { levels.push({ s: 2 * W / m1, m: m1, hole: m1 / 2 }); W *= 2 } this.levels = levels
    const pos: number[] = [], nor: number[] = [], idx: number[] = []; let t = performance.now()
    for (let l = 0; l < levels.length; l++) {
      const { s, m, hole } = levels[l], n = 2 * m + 3, H = new Float32Array(n * n), id = new Int32Array(n * n).fill(-1), next = levels[l + 1]
      const skip = (i: number, j: number, q: number) => Math.max(Math.abs(i), Math.abs(j)) < hole - q
      for (let j = -m - 1; j <= m + 1; j++) {
        for (let i = -m - 1; i <= m + 1; i++) if (!skip(i, j, 1)) H[(j + m + 1) * n + i + m + 1] = this.height(i * s, j * s)
        if (performance.now() - t > 9) { progress((l + (j + m) / (2 * m)) / levels.length); await pause(); t = performance.now() }
      }
      for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
        if (skip(i, j, 0)) continue
        const q = (j + m + 1) * n + i + m + 1; let h = H[q]
        if (next && (Math.abs(i) === m || Math.abs(j) === m)) {                           // el borde se ajusta al anillo siguiente, sin grietas
          const k = next.s, along = Math.abs(i) === m ? j * s : i * s, a = Math.floor(along / k + 1e-6) * k, f = (along - a) / k
          if (f > 1e-4) h = Math.abs(i) === m ? this.height(i * s, a) * (1 - f) + this.height(i * s, a + k) * f : this.height(a, j * s) * (1 - f) + this.height(a + k, j * s) * f
        }
        const gx = (H[q + 1] - H[q - 1]) / (2 * s), gz = (H[q + n] - H[q - n]) / (2 * s), k = 1 / Math.hypot(gx, 1, gz)
        id[q] = pos.length / 3; pos.push(i * s, h, j * s); nor.push(-gx * k, k, -gz * k)
      }
      for (let j = -m; j < m; j++) for (let i = -m; i < m; i++) {
        if (i >= -hole && i < hole && j >= -hole && j < hole) continue
        const q = (j + m + 1) * n + i + m + 1, a = id[q], b = id[q + 1], c = id[q + n], d = id[q + n + 1]; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b)
      }
      await pause(); t = performance.now()
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(new BufferAttribute(new Uint32Array(idx), 1)); return g
  }

  private scatter(clear: [number, number, number][]) {
    const c = this.g.rocks, r = rng(77), n = Math.round(c.n * (this.mobile ? .5 : 1)), mat = this.mat(true), M = new Matrix4(), q = new Quaternion(), e = new Quaternion(), up = new Vector3(0, 1, 0), S = new Vector3(), O = new Vector3()
    const kinds = [0, 1, 2, 3].map(i => rock(i, i === 3 ? 3 : this.mobile ? 1 : 2, c.round)), list: Matrix4[][] = kinds.map(() => []), small: { k: number; j: number; p: Pebble }[] = []
    for (let i = 0; i < n; i++) {
      const a = r() * 6.2832, d = 2 + 210 * r() ** .72, x = Math.cos(a) * d, z = Math.sin(a) * d, s = Math.min(c.max, c.min / (1 - r()) ** (1 / c.pow)), y = this.height(x, z)
      if (clear.some(k => Math.hypot(k[0] - x, k[1] - z) < k[2] + s) || noise(x / 17, z / 17) < -.12 + .3 * r() - .15) continue
      if (this.river) { const q = this.river.at(x, z).sd; if (q > (this.g.kind === 'io' ? -1.6 : .35 + s * 1.2) || q < -34 && this.g.kind === 'patagonia' && r() < .72) continue }
      q.setFromAxisAngle(up, r() * 6.2832).multiply(e.setFromAxisAngle(O.set(r() - .5, 0, r() - .5).normalize(), r() * .5)); S.set(s * (.75 + .5 * r()), s * c.flat * (.7 + .6 * r()), s * (.75 + .5 * r()))
      list[s > .45 ? 3 : i % 3].push(M.clone().compose(O.set(x, y + S.y * .22, z), q, S)); if (s > .4) this.rocks.push({ x, z, r: s * .55, h: S.y * .7 }); if (s < .3) small.push({ k: i % 3, j: list[i % 3].length - 1, p: { x, y: y + S.y * .22, z, s, gone: false, take() {} } })
    }
    kinds.forEach((g, i) => { const m = new InstancedMesh(g, mat, list[i].length); list[i].forEach((k, j) => m.setMatrixAt(j, k)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m)
      for (const o of small) if (o.k === i) o.p.take = () => { o.p.gone = true; m.setMatrixAt(o.j, M.makeScale(0, 0, 0)); m.instanceMatrix.needsUpdate = true }
    }); this.pebbles = small.map(o => o.p)
  }
  private async plant(id: string, start: [number, number, number]) {
    const b = await bitmap(id + '_c'), n = b.width, k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, n, n).data, L = this.near.m.L
    const green = (x: number, z: number) => { const q = (Math.min(n - 1, Math.max(0, ((z + L) / (2 * L) * n) | 0)) * n + Math.min(n - 1, Math.max(0, ((x + L) / (2 * L) * n) | 0))) * 4, l = d[q] + d[q + 1] + d[q + 2]; return clamp01((d[q + 1] * 1.12 - d[q]) / 26 + .5) * smooth(330, 190, l) }
    const f = flora(this.mat(true, true), (x, z) => this.height(x, z), green, (x, z) => this.river!.at(x, z).sd, [start[0], start[1]], this.mobile); this.group.add(...f.meshes); this.rocks.push(...f.trunks)
  }
  /** Sombras que las montañas proyectan; se recalculan por tramos cuando el Sol se mueve. */
  updateShade(sun: Vector3) { for (const s of this.shade) s.step(sun) }
  dispose() { this.group.traverse(o => { const m = o as Mesh; m.geometry?.dispose() }); this.mats.forEach(m => m.dispose()); this.tex.forEach(t => t.dispose()) }
}

/** Roca irregular a partir de un icosaedro cortado por planos y deformado con ruido. */
export function rock(seed: number, detailLevel: number, round = false) {
  const g = new IcosahedronGeometry(.5, detailLevel), p = g.attributes.position as BufferAttribute, r = rng(seed * 31 + 9), v = new Vector3(), cuts = Array.from({ length: 9 }, () => ({ n: new Vector3(r() - .5, r() - .5, r() - .5).normalize(), d: round ? .42 + r() * .07 : .3 + r() * .13 }))
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); for (const c of cuts) { const k = v.dot(c.n) - c.d; if (k > 0) v.addScaledVector(c.n, -k * .92) }
    const s = 1 + noise(v.x * 5 + seed * 9, v.y * 5 + v.z * 4) * .22 + noise(v.x * 13 + v.z * 9, v.y * 13 + seed) * .07; p.setXYZ(i, v.x * s, v.y * s, v.z * s)
  }
  g.deleteAttribute('uv'); g.computeVertexNormals()
  if (detailLevel < 3 && !round) return g                                                           // facetas visibles en piedras pequeñas
  const nrm = g.attributes.normal as BufferAttribute, sum = new Map<string, Vector3>(), key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) ?? new Vector3(); s.add(v.fromBufferAttribute(nrm, i)); sum.set(k, s) }
  for (let i = 0; i < p.count; i++) { v.copy(sum.get(key(i))!).normalize(); nrm.setXYZ(i, v.x, v.y, v.z) }
  return g
}

class Shade {
  tex: DataTexture; private n = 256; private buf: Uint8Array; private row = 0; private dir = new Vector3(); private done = new Vector3(0, -9, 0); private first = true
  constructor(private h: HeightMap) { this.buf = new Uint8Array(this.n * this.n).fill(255); this.tex = data(new Uint8Array(this.n * this.n).fill(255), this.n, false, false, true) }
  step(sun: Vector3) {
    if (this.row === 0) { if (sun.distanceToSquared(this.done) < 6e-6) return; this.dir.copy(sun) }
    const { n } = this, { L, n: hn } = this.h.m, d = this.h.d, cell = 2 * L / n, end = this.first ? n : Math.min(n, this.row + 24), hxz = Math.hypot(this.dir.x, this.dir.z), tan = this.dir.y / (hxz || 1e-6), dx = this.dir.x / (hxz || 1), dz = this.dir.z / (hxz || 1), max = this.h.m.hi
    const at = (x: number, z: number) => { const u = Math.min(hn - 2, Math.max(0, x / (2 * L) * hn - .5)), v = Math.min(hn - 2, Math.max(0, z / (2 * L) * hn - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * hn + i; return (d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + hn] * (1 - a) + d[o + hn + 1] * a) * b }
    for (let j = this.row; j < end; j++) for (let i = 0; i < n; i++) {
      const x = (i + .5) * cell, z = (j + .5) * cell, h0 = at(x, z); let clear = 1
      if (tan < .02 && this.dir.y < -.03) clear = 0
      else for (let t = cell * .9; ; t *= 1.13) {                                          // penumbra proporcional a la distancia del obstáculo
        const X = x + dx * t, Z = z + dz * t, y = h0 + tan * t + cell * .06; if (X < 0 || Z < 0 || X > 2 * L || Z > 2 * L || y > max) break
        const c = .5 + (y - at(X, Z)) / (t * .014 + cell * .10); if (c < clear) { clear = c; if (c <= 0) { clear = 0; break } }
      }
      this.buf[j * n + i] = clear * 255
    }
    this.row = end
    if (end === n) { (this.tex.image.data as unknown as Uint8Array).set(this.buf); this.tex.needsUpdate = true; this.done.copy(this.dir); this.row = 0; this.first = false }
  }
}

/** Sol y cielo como luces de three.js; la sombra cercana sigue al observador. */
export function lights(mobile: boolean, wide = false) {
  const sun = new DirectionalLight(0xffffff, 1), sky = new HemisphereLight(0xffffff, 0xffffff, 1), c = sun.shadow.camera, s = wide ? mobile ? 60 : 105 : mobile ? 26 : 42
  c.left = c.bottom = -s; c.right = c.top = s; c.near = 1; c.far = wide ? 420 : 260; sun.castShadow = true; sun.shadow.mapSize = new Vector2(1, 1).multiplyScalar((mobile ? 1024 : 2048) * (wide ? 2 : 1)); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 2
  return { sun, sky }
}
