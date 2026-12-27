import { Data3DTexture, LinearFilter, RGBAFormat, RGFormat, type IUniform } from 'three'
import { bitmap, pause } from './terrain'

/** Celdas de 1 m del volumen: derecha, adelante y arriba en el eje del palacio, y su esquina de origen. */
const NT = 192, NS = 545, NY = 44, T0 = -62, S0 = -345, Y0 = -9

/**
 * Luz indirecta del palacio, calculada de antemano con `tools/bake_topkapi.c`: cuánto cielo ve cada punto y
 * cuánta luz le llega rebotada de muros y pisos, ambas con su dirección (armónicos de primer orden).
 */
export async function bounce(u: Record<string, IUniform>) {
  const read = async (f: string) => { const b = await bitmap(f), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); b.close(); return g.getImageData(0, 0, c.width, c.height).data }
  const a = await read('topkapi_gi'); await pause(); const b = await read('topkapi_gi2'); await pause(); const v = new Uint8Array(NT * NS * NY * 4), r = new Uint8Array(NT * NS * NY * 2), W = NT * 11
  for (let y = 0; y < NY; y++) { const ox = y % 11 * NT, oy = (y / 11 | 0) * NS; for (let s = 0; s < NS; s++) { let k = ((oy + s) * W + ox) * 4, o = (y * NS + s) * NT; for (let t = 0; t < NT; t++, k += 4, o++) { v[o * 4] = a[k]; v[o * 4 + 1] = a[k + 1]; v[o * 4 + 2] = a[k + 2]; v[o * 4 + 3] = b[k]; r[o * 2] = b[k + 1]; r[o * 2 + 1] = b[k + 2] } } if (y % 8 === 7) await pause() }
  const tex = (d: Uint8Array<ArrayBuffer>, f: typeof RGBAFormat | typeof RGFormat) => { const t = new Data3DTexture(d, NT, NS, NY); t.format = f; t.minFilter = t.magFilter = LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t }
  u.tGi = { value: tex(v, RGBAFormat) }; u.tGi2 = { value: tex(r, RGFormat) }
}
/** Cuánto se abre la pupila en un punto: 1 al aire libre y más en portales y salas, donde llega poca luz. */
export function pupil(u: Record<string, IUniform>, x: number, y: number, z: number) {
  const a = (u.tGi?.value as Data3DTexture | undefined)?.image.data as Uint8Array | undefined, b = u.tGi2?.value.image.data as Uint8Array; if (!a) return 1
  const t = Math.floor(x * .8934 + z * .4493 - T0), s = Math.floor(x * .4493 - z * .8934 - S0), h = Math.floor(y - Y0); if (t < 0 || s < 0 || h < 0 || t >= NT || s >= NS || h >= NY) return 1
  const o = (h * NS + s) * NT + t; return Math.min(7, Math.max(1, ((a[o * 4 + 3] / 250 + b[o * 2] / 320 * .6 + .008) / .36) ** -.55))
}
/** Requiere posiciones y normales en el marco del sitio. */
export const GI_GLSL = /* glsl */ `
uniform mediump sampler3D tGi, tGi2;
vec3 giAxis(vec3 v){ return vec3(v.x*.8934+v.z*.4493, v.x*.4493-v.z*.8934, v.y); }          // derecha, adelante, arriba
vec3 giUv(vec3 p, vec3 n){ return (giAxis(p+n*.85)-vec3(${T0.toFixed(1)}, ${S0.toFixed(1)}, ${Y0.toFixed(1)}))/vec3(${NT.toFixed(1)}, ${NS.toFixed(1)}, ${NY.toFixed(1)}); }
float giWeight(vec3 p){ vec3 c = giUv(p, vec3(0.)), e = min(c, 1.-c)*vec3(${NT.toFixed(1)}, ${NS.toFixed(1)}, ${NY.toFixed(1)}); return smoothstep(0., 6., min(min(e.x, e.y), max(e.z, 0.)*3.)); }
vec4 giVis(vec3 p, vec3 n){ vec4 g = texture(tGi, giUv(p, n)); vec3 d = (g.xyz*255.-128.)/240.; return vec4(d.x*.8934+d.z*.4493, d.y, d.x*.4493-d.z*.8934, g.a*1.02); }
float giBounce(vec3 p, vec3 n, vec3 ns){ vec2 g = texture(tGi2, giUv(p, n)).rg*255.; return max(0., g.x/320.+(g.y-128.)/320.*ns.y); }
`
