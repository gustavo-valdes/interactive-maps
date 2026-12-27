import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshPhongMaterial, SphereGeometry, TorusGeometry, type IUniform } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BASE } from './terrain'
import { SKY_GLSL } from './skylight'

/** Material de los objetos: luces de three.js con la misma exposición y el mismo aire que el terreno. */
export function material(u: Record<string, IUniform>, air: boolean, o: ConstructorParameters<typeof MeshPhongMaterial>[0]) {
  const m = new MeshPhongMaterial(o)
  const foil = !!o?.vertexColors                              // láminas aislantes arrugadas
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform mat3 uSite;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix*vec4(transformed, 1.)).xyz*uSite;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uFade; uniform vec3 uEye; uniform mat3 uSite; uniform sampler2D tDet;\n${SKY_GLSL}`)
      .replace('#include <normal_fragment_maps>', foil ? `vec3 fw = (vW+uEye)*.62, sw = pow(abs((normal*mat3(viewMatrix))*uSite), vec3(4.)); sw /= sw.x+sw.y+sw.z; vec4 f1 = texture2D(tDet, fw.zy)*sw.x+texture2D(tDet, fw.xz)*sw.y+texture2D(tDet, fw.xy)*sw.z; vec3 fn = vec3(f1.r-.5, f1.g-.5, f1.b-.5); float gold = smoothstep(.12, .3, diffuseColor.r-diffuseColor.b); normal = normalize(normal+mat3(viewMatrix)*(uSite*fn)*(.15+1.5*gold)); diffuseColor.rgb *= mix(1., .55+.9*f1.a, .4+.5*gold);` : '')
      .replace('#include <tonemapping_fragment>', `if (dith(gl_FragCoord.xy) >= uFade) discard; vec3 cOut = gl_FragColor.rgb;\n${air ? 'cOut = aerial(cOut, vW);' : ''}\ngl_FragColor = vec4(tone(cOut), 1.);`).replace('#include <colorspace_fragment>', '')
  }
  m.customProgramCacheKey = () => 'objeto-' + air + foil
  return m
}
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer

/** Etapa de descenso del módulo lunar «Eagle», a partir del modelo de la NASA. */
export async function apollo(u: Record<string, IUniform>) {
  const r = await fetch(BASE + 'lm.json'); if (!r.ok) throw new Error('lm.json: ' + r.status)
  const d = await r.json() as { scale: number; p: string; c: string; i: string; big: boolean }
  const p = Float32Array.from(new Int16Array(bytes(d.p)), v => v * d.scale), b = new Uint8Array(bytes(d.c)), c = new Float32Array(b.length), k = new Color()
  for (let i = 0; i < b.length; i += 3) k.setRGB(b[i] / 255, b[i + 1] / 255, b[i + 2] / 255, 'srgb').toArray(c, i)
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('color', new BufferAttribute(c, 3)); g.setIndex(new BufferAttribute(d.big ? new Uint32Array(bytes(d.i)) : new Uint16Array(bytes(d.i)), 1)); g.computeVertexNormals()
  const m = new Mesh(g, material(u, false, { vertexColors: true, flatShading: true, shininess: 38, specular: 0x8a7a55, side: DoubleSide })); m.castShadow = m.receiveShadow = true
  const o = new Group(); o.add(m); return o
}

/** Modelo simplificado de la Venera 13: anillo de apoyo, cuerpo esférico, disco de frenado y antena. */
export function venera(u: Record<string, IUniform>) {
  const o = new Group(), mat = (c: number, s = 25) => material(u, true, { color: c, shininess: s, specular: 0x444444, side: DoubleSide })
  const grey = mat(0x9a948a), dark = mat(0x4b4742), light = mat(0xc9c2b4, 45), add = (g: BufferGeometry, m: MeshPhongMaterial, x = 0, y = 0, z = 0) => { const e = new Mesh(g, m); e.position.set(x, y, z); e.castShadow = e.receiveShadow = true; o.add(e); return e }
  add(new TorusGeometry(1.0, .13, 14, 64), grey, 0, .14).rotation.x = Math.PI / 2
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, t = add(new ConeGeometry(.075, .19, 4), dark, Math.cos(a) * 1.15, .10, Math.sin(a) * 1.15); t.rotation.set(Math.PI / 2, 0, -a - Math.PI / 2, 'YXZ'); t.rotation.set(0, -a, -Math.PI / 2) }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, s = add(new CylinderGeometry(.028, .028, .82, 8), grey, Math.cos(a) * .74, .47, Math.sin(a) * .74); s.rotation.set(0, -a, .72) }
  add(new SphereGeometry(.47, 40, 24), light, 0, .92)
  for (const a of [.5, .5 + Math.PI]) { const c = add(new CylinderGeometry(.085, .085, .22, 20), dark, Math.cos(a) * .49, 1.02, Math.sin(a) * .49); c.rotation.set(0, -a, Math.PI / 2 - .4) }
  add(new CylinderGeometry(.36, .42, .22, 32), grey, 0, 1.42); add(new CylinderGeometry(1.05, .98, .05, 56), light, 0, 1.58); add(new TorusGeometry(1.03, .035, 8, 56), grey, 0, 1.59).rotation.x = Math.PI / 2
  add(new CylinderGeometry(.34, .34, .74, 32), light, 0, 1.98); add(new CylinderGeometry(.40, .40, .05, 32), grey, 0, 2.36)
  for (let i = 0; i < 9; i++) add(new TorusGeometry(.355, .014, 6, 40), dark, 0, 1.68 + i * .078).rotation.x = Math.PI / 2
  const arm = add(new BoxGeometry(.05, .04, .95), grey, 1.25, .33, .55); arm.rotation.set(.28, .75, 0)
  add(new CylinderGeometry(.10, .10, .05, 20), light, 1.75, .04, 1.05)                       // tapa de la cámara, en el suelo
  for (let i = 0; i < 10; i++) add(new BoxGeometry(.05, .02, .06), mat([0x8a2b1d, 0xb7b0a2, 0x2f4d6b, 0x8d7a34][i % 4]), -.62 - i * .05, .30, -.98 + i * .012)
  return o
}

export const DECK = 30
/** Plataforma de observación para los planetas sin suelo. */
export function platform(u: Record<string, IUniform>) {
  const o = new Group(), mat = (c: number, s = 30) => material(u, true, { color: c, shininess: s, specular: 0x333333, side: DoubleSide })
  const deck = mat(0x8b8f8d), rim = mat(0x45494b), rail = mat(0xc4c7c4, 60), add = (g: BufferGeometry, m: MeshPhongMaterial, x = 0, y = 0, z = 0) => { const e = new Mesh(g, m); e.position.set(x, y, z); e.castShadow = e.receiveShadow = true; o.add(e); return e }
  add(new CylinderGeometry(DECK + .5, DECK + .5, .16, 240), deck, 0, -.08); add(new CylinderGeometry(DECK + .55, DECK - 1.6, .9, 240, 1, true), rim, 0, -.6); add(new CylinderGeometry(DECK - 1.6, 1.5, 2.4, 64), rim, 0, -2.25)
  // Juntas entre las planchas del piso
  const flat = (r: number) => new TorusGeometry(r, .025, 4, 160).rotateX(Math.PI / 2).toNonIndexed(), line = (a: number, r0: number, r1: number) => new BoxGeometry(r1 - r0, .02, .035).translate((r0 + r1) / 2, 0, 0).rotateY(a).toNonIndexed()
  add(mergeGeometries([...[2.6, 5.3, 10, 15, 20, 25].map(flat), ...Array.from({ length: 12 }, (_, i) => line(i / 12 * 2 * Math.PI, 0, DECK - .2)), ...Array.from({ length: 12 }, (_, i) => line((i + .5) / 12 * 2 * Math.PI, 10, DECK - .2)), ...Array.from({ length: 24 }, (_, i) => line((i + .5) / 24 * 2 * Math.PI, 20, DECK - .2))]), rim, 0, .002)
  for (const [y, r] of [[1.08, .035], [.72, .014], [.40, .014]]) add(new TorusGeometry(DECK + .32, r, 8, 300), rail, 0, y).rotation.x = Math.PI / 2
  add(mergeGeometries(Array.from({ length: 150 }, (_, i) => { const a = i / 150 * Math.PI * 2; return new CylinderGeometry(.022, .022, 1.08, 6).translate(Math.cos(a) * (DECK + .32), .54, Math.sin(a) * (DECK + .32)) })), rail)
  for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * Math.PI * 2, b = add(new CapsuleGeometry(.95, 3, 6, 20), mat(0x8d918f, 50), Math.cos(a) * (DECK - 2.2), -2.7, Math.sin(a) * (DECK - 2.2)); b.rotation.set(Math.PI / 2, 0, a) }
  return o
}
