import { BufferAttribute, BufferGeometry, DataArrayTexture, DoubleSide, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshDepthMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Texture, Vector3, type IUniform } from 'three'
import { GI_GLSL } from './bounce'
import { SKY_GLSL } from './skylight'
import { BASE, bitmap, pause, rng } from './terrain'

/** Datos de una especie en `topkapi_trees.bin`: tronco y ramas simplificados, y dónde va cada racimo de hojas. */
interface Kind { E: number; n: number; ni: number; nc: number; pos: number; nor: number; uv: number; lay: number; i: number; cards: number }
type Row = [P: number[], N: number[], U: number[], A: number[], I: number[]]

/** Tarjetas de hojas: cada racimo se dibuja con dos planos cruzados que llevan la fotografía de un racimo real. `cell` es la celda del atlas de 4 × 5. */
function card([P, N, U, A, I]: Row, c: Vector3, right: Vector3, up: Vector3, n: Vector3, ao: number, cell: number, flip: boolean) {
  const b = P.length / 3, x = cell % 4, y = cell >> 2; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(c.x + right.x * i + up.x * j, c.y + right.y * i + up.y * j, c.z + right.z * i + up.z * j); N.push(n.x + (right.x * i + up.x * j) * .9 / right.length() * .5, n.y + (right.y * i + up.y * j) * .9 / right.length() * .5, n.z + (right.z * i + up.z * j) * .9 / right.length() * .5); U.push((x + .5 + (flip ? -i : i) * .496) / 4, (y + .5 - j * .496) / 5); A.push(ao) } I.push(b, b + 1, b + 2, b, b + 2, b + 3)
}
const finish = ([P, N, U, A, I]: Row) => { const g = new BufferGeometry(), nn = new Int8Array(P.length / 3 * 4); for (let i = 0; i < P.length / 3; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) nn[i * 4 + k] = N[i * 3 + k] / l * 127 } g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(nn, 4, true)); g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2)); g.setAttribute('aAo', new BufferAttribute(new Float32Array(A), 1)); g.setIndex(I); return g }
/** Celdas de hoja ancha sin tronco a la vista. */
const WIDE = [0, 1, 2, 3, 5, 6, 7]
/** Copa de un árbol escaneado a partir de la posición, el tamaño y la luz de sus racimos. */
function crown(c: Float32Array, seed: number, thin: number) {
  const r = rng(77 + seed), o: Row = [[], [], [], [], []], mid = new Vector3(), v = new Vector3(), n = new Vector3(), a = new Vector3(), b = new Vector3(), k = c.length / 5; for (let i = 0; i < k; i++) mid.add(v.set(c[i * 5], c[i * 5 + 1], c[i * 5 + 2])); mid.multiplyScalar(1 / k); mid.y -= .1; let top = 0; for (let i = 0; i < k; i++) top = Math.max(top, c[i * 5 + 4])
  for (let i = 0; i < k; i++) {
    if (r() < thin) continue; v.set(c[i * 5], c[i * 5 + 1], c[i * 5 + 2]); n.copy(v).sub(mid).normalize(); const s = c[i * 5 + 3] * (thin ? 1.35 : 1), ao = Math.min(1, .16 + .95 * c[i * 5 + 4] / top)
    for (let q = 0; q < 2; q++) { const e = r() * 6.283; b.set(n.x * .35 + Math.cos(e) * .5, .75 + r() * .4, n.z * .35 + Math.sin(e) * .5).normalize(); a.set(n.z + Math.sin(e * 2) * .6, (r() - .5) * .6, -n.x + Math.cos(e * 2) * .6).addScaledVector(b, -a.dot(b)).normalize(); if (q) { const t = a.clone(); a.crossVectors(b, t).normalize() } a.addScaledVector(b, -a.dot(b)).normalize().multiplyScalar(s); card(o, v, a.clone(), b.clone().multiplyScalar(s), n, ao, WIDE[r() * 7 | 0], false) }
  }
  return finish(o)
}
/** Ciprés: columna de ramillas fotografiadas. */
function cypress(count: number, big: number) {
  const r = rng(515), o: Row = [[], [], [], [], []]
  for (let i = 0; i < count; i++) {
    const y = .035 + .95 * r() ** .92, a = r() * 6.2832, lob = 1 + .16 * Math.sin(a * 3 + y * 17) + .12 * Math.sin(a * 5 - y * 31), R = .112 * Math.sin(Math.min(1, (1.015 - y) * 1.25) * Math.PI / 2) ** .8 * Math.min(1, .55 + y * 4) * lob, q = .5 + .5 * Math.sqrt(r()), s = (.030 + .022 * r()) * big * (y > .9 ? .7 : 1) * .5, t = r() * .5 + .12
    const up = new Vector3(Math.cos(a) * t, 1, Math.sin(a) * t).normalize(), side = new Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(up, (r() - .5) * 2); card(o, new Vector3(Math.cos(a) * R * q, y, Math.sin(a) * R * q), side.multiplyScalar(s), up.multiplyScalar(s * 1.1), new Vector3(Math.cos(a), .45, Math.sin(a)).normalize(), Math.min(1, .14 + .95 * (q * lob / 1.1) ** 2.2 * (.55 + .45 * y)), 16 + i % 4, r() < .5)
  }
  return finish(o)
}
export async function photo(file: string, srgb: boolean, half: boolean) { let b = await bitmap(file); if (half) { const s = await createImageBitmap(b, { resizeWidth: b.width / 2, resizeHeight: b.height / 2, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); b.close(); b = s } const t = new Texture<ImageBitmap>(b); t.flipY = false; t.premultiplyAlpha = false; if (srgb) t.colorSpace = SRGBColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t }

// --- materiales ------------------------------------------------------------------
const VERT = 'varying vec3 vW; varying float vA, vHue; uniform mat3 uSite; uniform float uT;'
const FRAG = `varying vec3 vW; varying float vA, vHue; uniform float uFade; uniform vec3 uEye, uSunC; uniform mat3 uSite;\n${SKY_GLSL}\n${GI_GLSL}`
/** Luz indirecta del volumen del palacio y aire interpuesto, comunes a troncos, hojas y vistas lejanas. */
const light = (f: string, leaf: boolean) => {
  f = f.replace('#include <aomap_fragment>', `{ vec3 nS = (vec4(normal, 0.)*viewMatrix).xyz*uSite, q = vW+uEye, skyE = SKYE, sunE = uSunC*(max(uSunL.y, 0.)*.62+.10*smoothstep(-.02, .1, uSunL.y)); float w = giWeight(q); vec4 g = giVis(q, nS); ${leaf ? 'nS = normalize(nS+vec3(0.,.6,0.));' : ''} float vis = mix(.5+.5*nS.y, clamp(g.a+dot(g.xyz, nS), 0., 1.), w), bou = mix((.5-.5*nS.y)*.42, giBounce(q, nS, nS), w); reflectedLight.indirectDiffuse = (skyE*(vis+.10)+(skyE*.9+sunE)*bou${leaf ? '+(skyE*.45+sunE*.24)*vec3(1.05,1.15,.55)' : ''})*diffuseColor.rgb*vA*RECIPROCAL_PI; }`)
    .replace('#include <tonemapping_fragment>', 'if (dith(gl_FragCoord.xy) >= uFade) discard; gl_FragColor = vec4(tone(aerial(gl_FragColor.rgb, vW)), diffuseColor.a);').replace('#include <colorspace_fragment>', '')
  // Las hojas dejan pasar parte de la luz y se iluminan también a contraluz
  return leaf ? f.replace('#include <lights_lambert_pars_fragment>', '#include <lights_lambert_pars_fragment>\nvoid leafDirect(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in LambertMaterial m, inout ReflectedLight r){ float d = dot(n, l.direction); r.directDiffuse += (max(d, 0.)*.80+.10+max(-d, 0.)*vec3(.50,.56,.16)+pow(max(dot(-v, l.direction), 0.), 4.)*vec3(.35,.42,.10))*(.35+.65*vA)*l.color*BRDF_Lambert(m.diffuseColor); }\n#undef RE_Direct\n#define RE_Direct leafDirect').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;') : f
}
const HUE = 'diffuseColor.rgb *= mix(vec3(.86,.92,.86), vec3(1.22,1.10,.92), vHue);'
const place = 'vW = (modelMatrix*instanceMatrix*vec4(transformed, 1.)).xyz*uSite; vHue = fract(instanceMatrix[3].x*.731+instanceMatrix[3].z*.417);'
const sway = '#include <begin_vertex>\n{ float t = uT*1.1+instanceMatrix[3].x*.13+instanceMatrix[3].z*.09, k = transformed.y*transformed.y; transformed.x += (sin(t)*.0030+sin(t*2.9+position.z*40.)*.0014)*k; transformed.z += (cos(t*.8)*.0026+sin(t*3.3+position.x*40.)*.0014)*k; }'
function bark(u: Record<string, IUniform>) {
  const m = new MeshLambertMaterial(); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aLay; attribute vec4 aN; varying vec2 vU; flat varying float vL; ${VERT}`).replace('#include <begin_vertex>', sway).replace('#include <project_vertex>', `#include <project_vertex>\n${place} vU = uv; vL = aLay; vA = max(0., aN.w);`)
    s.fragmentShader = light(s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vU; flat varying float vL; uniform mediump sampler2DArray tBark;\n${FRAG}`).replace('#include <map_fragment>', 'diffuseColor.rgb = pow(texture(tBark, vec3(vU, floor(vL+.5))).rgb, vec3(2.2))*(vL < 1.5 ? vec3(1.5,1.45,1.4) : vec3(1.25,1.2,1.15)); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3,.59,.11)))*vec3(1.12,1.,.84), diffuseColor.rgb, .30)*1.25; { vec3 a = vec3(texture(tBark, vec3(vU+vec2(.002,0.), vL)).g, texture(tBark, vec3(vU+vec2(0.,.002), vL)).g, texture(tBark, vec3(vU, vL)).g); diffuseColor.rgb *= clamp(1.+(a.x+a.y-2.*a.z)*2., .6, 1.4); }'), false)
  }; m.customProgramCacheKey = () => 'corteza'; return m
}
function leaf(u: Record<string, IUniform>, map: Texture<ImageBitmap>) {
  const m = new MeshLambertMaterial({ map, alphaTest: .38, side: DoubleSide, alphaToCoverage: true }); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aAo; ${VERT}`).replace('#include <begin_vertex>', sway).replace('#include <project_vertex>', `#include <project_vertex>\n${place} vA = aAo;`)
    s.fragmentShader = light(s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG + 'uniform sampler2D tLeafN;').replace('#include <map_fragment>', `#include <map_fragment>\n{ vec2 k = fwidth(vMapUv)*vec2(${map.image.width}., ${map.image.height}.); diffuseColor.a *= 1.+max(0., log2(max(k.x, k.y)))*.17; } diffuseColor.rgb *= .62+.38*vA; ${HUE}`), true).replace('vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;', `vec3 normal = normalize(vNormal); if (vMapUv.y < .4) { // cada hoja con su propia inclinación
      vec3 n = texture2D(tLeafN, vec2(vMapUv.x, vMapUv.y*2.5)).xyz*2.-1., dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv); float s = sign(ux.x*uy.y-ux.y*uy.x); vec3 T = normalize((dx*uy.y-dy*ux.y)*s)*-1., B = normalize((dy*ux.x-dx*uy.x)*s), F = normalize(cross(dx, dy)); if (F.z < 0.) F = -F; normal = normalize(normal*.75+(T*n.x+B*n.y)*.95+F*n.z*.30); } vec3 nonPerturbedNormal = normal;`)
  }; m.customProgramCacheKey = () => 'hojas' + map.image.width; return m
}
/** Vista del árbol completo que gira hacia quien mira. En la pasada de sombras se orienta hacia el Sol. */
const BOARD = `
  mat3 R = mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz)); float S = length(instanceMatrix[1].xyz); vec3 c = (instanceMatrix*vec4(0., .5, 0., 1.)).xyz, d = isOrthographic ? vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z) : cameraPosition-(modelMatrix*vec4(c, 1.)).xyz;
  d = normalize(transpose(mat3(modelMatrix))*d); d.y = clamp(d.y, -.2, .985); d = normalize(d); vec3 l = transpose(R)*d, r = normalize(vec3(d.z, 0., -d.x)), t = cross(d, r); float e = asin(l.y) < .33 ? 0. : asin(l.y) < .96 ? 1. : 2., az = mod(floor(atan(l.x, l.z)/.78539816+.5), 8.), E = aKind < .5 ? KE.x : aKind < 1.5 ? KE.y : KE.z;
  transformed = c+(r*position.x+t*position.y)*E*S; vec2 bu = vec2((az+position.x*.498+.5)/8., (aKind*3.+(2.-e)+.5-position.y*.498)/9.);
  vec4 mvPosition = viewMatrix*modelMatrix*vec4(transformed, 1.); gl_Position = projectionMatrix*mvPosition; vMapUv = bu;`
function board(u: Record<string, IUniform>, map: Texture<ImageBitmap>, E: number[]) {
  const ke = `attribute float aKind; const vec3 KE = vec3(${E.map(v => v.toFixed(4)).join()});`, m = new MeshLambertMaterial({ map, alphaTest: .32, alphaToCoverage: true, side: DoubleSide }), z = new MeshDepthMaterial({ map, alphaTest: .4 })
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ke} flat varying vec2 vR; ${VERT}`).replace('#include <project_vertex>', `${BOARD}\nvR = R[0].xz; vW = (modelMatrix*vec4(transformed, 1.)).xyz*uSite; vHue = fract(instanceMatrix[3].x*.731+instanceMatrix[3].z*.417); vA = 1.;`)
    s.fragmentShader = light(s.fragmentShader.replace('#include <common>', `#include <common>\nflat varying vec2 vR; uniform sampler2D tViewN;\n${FRAG}`).replace('#include <map_fragment>', `#include <map_fragment>\n{ vec2 k = fwidth(vMapUv)*vec2(${map.image.width}., ${map.image.height}.); diffuseColor.a *= 1.+max(0., log2(max(k.x, k.y)))*.35; } ${HUE}`), true).replace('vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;', 'vec3 no = texture2D(tViewN, vMapUv).xyz*2.-1.; no = vec3(no.x*vR.x-no.z*vR.y, no.y, no.x*vR.y+no.z*vR.x); vec3 normal = normalize(mat3(viewMatrix)*(uSite*no)), nonPerturbedNormal = normal;')
  }; m.customProgramCacheKey = () => 'vista' + E + map.image.width
  z.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ke}`).replace('#include <project_vertex>', BOARD) }; z.customProgramCacheKey = () => 'vista-sombra' + E; return { m, z }
}

/**
 * Árboles de los patios y de los parques: los del plano y, además, donde la imagen satelital muestra verde y no hay edificios ni caminos.
 * Provienen de árboles reales escaneados: de cerca, tronco y racimos de hojas; de lejos, vistas del árbol completo desde 24 direcciones.
 */
export class Grove {
  meshes: InstancedMesh[] = []; trunks: { x: number; z: number; r: number }[] = []; private all: { x: number; z: number; k: number; m: Matrix4 }[] = []; private seen = [1e9, 1e9]; private near = 0; private far!: InstancedMesh; private close: InstancedMesh[][] = []; private tex: { dispose(): void }[] = []
  constructor(private u: Record<string, IUniform>, height: (x: number, z: number) => number, green: (x: number, z: number) => number, free: (x: number, z: number, r: number) => boolean, paved: (x: number, z: number) => boolean, axis: (x: number, z: number) => [number, number], planned: number[], private mobile: boolean) {
    const r = rng(909), up = new Vector3(0, 1, 0), { all, trunks } = this
    const put = (x: number, z: number, slim: boolean, s: number, gap: number) => {
      for (const o of all) if (Math.abs(o.x - x) < gap && Math.hypot(o.x - x, o.z - z) < gap) return false
      const w = .9 + .2 * r(); all.push({ x, z, k: slim ? 2 : s > 13.5 || r() < .3 ? 1 : 0, m: new Matrix4().compose(new Vector3(x, height(x, z) - .12, z), new Quaternion().setFromAxisAngle(up, r() * 6.283), new Vector3(s * w, s, s * w)) }); if (Math.hypot(x, z) < 520) trunks.push({ x, z, r: s * .028 }); return true
    }
    for (let i = 0; i < planned.length; i += 2) if (free(planned[i], planned[i + 1], 2)) put(planned[i], planned[i + 1], r() < .3, 10 + r() * 8, 3)
    let n = 0; for (let i = 0; i < 9000 && n < 80; i++) { const x = (r() - .5) * 460, z = (r() - .5) * 760, [t, q] = axis(x, z), in2 = t > -22 && t < 82 && q > -146 && q < -18, in1 = t > -60 && t < 45 && q > -330 && q < -225 && (t < 6 || t > 36), in4 = q > 124 && t > 38 && t < 100 && q < 190; if (!in1 && !in2 && !in4 || paved(x, z) || !free(x, z, in4 ? 2.5 : 4)) continue; const slim = r() < (in2 ? .62 : .3); if (put(x, z, slim, slim ? 11 + r() * 8 : 12 + r() * 8, slim ? 5 : 10)) n++ }
    const N = mobile ? 900 : 2600; n = 0; for (let i = 0; i < N * 26 && n < N; i++) { const a = r() * 6.2832, d = 150 + 1500 * r() ** .8, x = Math.cos(a) * d, z = Math.sin(a) * d, [t, q] = axis(x, z); if (t > -45 && t < 128 && q > -340 && q < 198 || green(x, z) < .34 + .3 * r() || paved(x, z) || !free(x, z, 3)) continue; if (put(x, z, r() < .12, 9 + r() * 9, 6)) n++ }
  }
  async load() {
    const { u, mobile } = this, [bin, tl, tv, tn, tb, tr] = await Promise.all([fetch(BASE + 'topkapi_trees.bin').then(r => { if (!r.ok) throw new Error('topkapi_trees.bin: ' + r.status); return r.arrayBuffer() }), photo('topkapi_tl', true, mobile), photo('topkapi_tv', true, false), photo('topkapi_tn', false, mobile), bitmap('topkapi_tb'), photo('topkapi_tr', false, mobile)]), hl = new DataView(bin).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, hl))) as Record<'A' | 'B' | 'C', Kind>, o = 4 + hl
    { const n = mobile ? 512 : 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!, d = new Uint8Array(n * n * 16), s = tb.width / 2; g.imageSmoothingQuality = 'high'; for (let i = 0; i < 4; i++) { g.drawImage(tb, i % 2 * s, (i >> 1) * s, s, s, 0, 0, n, n); d.set(g.getImageData(0, 0, n, n).data, i * n * n * 4); await pause() } tb.close(); const t = new DataArrayTexture(d, n, n, 4); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; u.tBark = { value: t }; this.tex.push(t) }
    u.tViewN = { value: tn }; u.tLeafN = { value: tr }; this.tex.push(tl, tv, tn, tr); this.near = mobile ? 24 : 52; const cap = mobile ? [5, 6, 8] : [16, 20, 30], bm = bark(u), lm = leaf(u, tl)
    const add = (g: BufferGeometry, m: MeshLambertMaterial, n: number, shadow = true) => { const e = new InstancedMesh(g, m, n); e.count = 0; e.frustumCulled = false; e.castShadow = shadow; e.receiveShadow = true; this.meshes.push(e); return e }
    ;(['A', 'B'] as const).forEach((t, k) => {
      const h = head[t], g = new BufferGeometry(), p = new Int16Array(bin, o + h.pos, h.n * 3), P = new Float32Array(p.length); for (let i = 0; i < p.length; i++) P[i] = p[i] / 16000
      const nr = new BufferAttribute(new Int8Array(bin, o + h.nor, h.n * 4), 4, true); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', nr); g.setAttribute('aN', nr); g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, o + h.uv, h.n * 2), 2)); g.setAttribute('aLay', new BufferAttribute(new Uint8Array(bin, o + h.lay, h.n), 1)); g.setIndex(new BufferAttribute(new Uint16Array(bin, o + h.i, h.ni), 1))
      this.close[k] = [add(g, bm, cap[k]), add(crown(new Float32Array(bin, o + h.cards, h.nc * 5), k, mobile ? .4 : 0), lm, cap[k])]
    }); this.close[2] = [add(cypress(mobile ? 1300 : 3400, mobile ? 2.3 : 1.55), lm, cap[2])]
    const q = new PlaneGeometry(2, 2), { m, z } = board(u, tv, [head.A.E, head.B.E, head.C.E]); q.setAttribute('aKind', new InstancedBufferAttribute(new Float32Array(this.all.length), 1)); this.far = add(q, m, this.all.length); this.far.customDepthMaterial = z; this.far.receiveShadow = false; this.seen = [1e9, 1e9]; this.update(0, 0)
  }
  /** Reparte los árboles según la distancia; solo cuando quien mira avanzó unos metros. */
  update(x: number, z: number) {
    if (!this.far || Math.hypot(x - this.seen[0], z - this.seen[1]) < 4) return; this.seen = [x, z]; const n = [0, 0, 0], kind = this.far.geometry.getAttribute('aKind') as InstancedBufferAttribute, list = this.all.map(o => ({ o, d: Math.hypot(o.x - x, o.z - z) })).sort((a, b) => a.d - b.d); let f = 0
    for (const { o, d } of list) { const c = this.close[o.k]; if (d < this.near && n[o.k] < c[0].instanceMatrix.count) { for (const m of c) m.setMatrixAt(n[o.k], o.m); n[o.k]++ } else { kind.setX(f, o.k); this.far.setMatrixAt(f++, o.m) } }
    this.close.forEach((c, k) => { for (const m of c) { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true } }); this.far.count = f; this.far.instanceMatrix.needsUpdate = true; kind.needsUpdate = true
  }
  dispose() { this.meshes.forEach(m => m.dispose()); this.tex.forEach(t => t.dispose()) }
}

/** Pasto de los prados: matas fotografiadas alrededor de quien mira, que se desvanecen con la distancia y dejan paso a la textura del suelo. */
export class Meadow {
  mesh: InstancedMesh; private cells = new Map<number, Float32Array>(); private seen = [1e9, 1e9]; private R: number; private per: number
  constructor(u: Record<string, IUniform>, private map: Texture<ImageBitmap>, private height: (x: number, z: number) => number, private lawn: (x: number, z: number) => boolean, mobile: boolean) {
    this.R = mobile ? 9 : 17; this.per = mobile ? 26 : 56; const R = this.R, g = new BufferGeometry(), P: number[] = [], U: number[] = [], I: number[] = []
    for (let q = 0; q < 2; q++) { const a = q * 1.75, x = Math.cos(a) * .5, z = Math.sin(a) * .5, b = P.length / 3; P.push(-x, 0, -z, x, 0, z, x - z * .5, 1, z + x * .5, -x - z * .5, 1, -z + x * .5); U.push(0, 1, 1, 1, 1, 0, 0, 0); I.push(b, b + 1, b + 2, b, b + 2, b + 3) } g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(U), 2)); g.setAttribute('normal', new BufferAttribute(new Float32Array(P.map((_, i) => i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I)
    const m = new MeshLambertMaterial({ map, alphaTest: .3, side: DoubleSide, alphaToCoverage: true }); m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n{ vec3 w = (modelMatrix*vec4(instanceMatrix[3].xyz, 1.)).xyz; float k = 1.-smoothstep(${(R * .55).toFixed(1)}, ${(R * .97).toFixed(1)}, length(w-cameraPosition)), t = uT*1.7+instanceMatrix[3].x*.7+instanceMatrix[3].z*.5; transformed.y *= k; transformed.xz += vec2(sin(t), cos(t*.83))*.05*position.y*k; }`).replace('#include <project_vertex>', `#include <project_vertex>\n${place} vA = .6+.4*position.y; vMapUv.x = (floor(vHue*3.999)+vMapUv.x)*.25;`)
      s.fragmentShader = light(s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <map_fragment>', `#include <map_fragment>\n{ vec2 k = fwidth(vMapUv)*vec2(${map.image.width}., ${map.image.height}.); diffuseColor.a *= 1.+max(0., log2(max(k.x, k.y)))*.28; } diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.3,.59,.11)))*vec3(.93,1.14,.46), diffuseColor.rgb, .35)*mix(1.15, 1.75, fract(vHue*7.3));`), true)
    }; m.customProgramCacheKey = () => 'pasto' + R + map.image.width
    this.mesh = new InstancedMesh(g, m, Math.ceil(Math.PI * (R + 2) ** 2 * this.per)); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true
  }
  /** Matas de una celda de 2 m: posición, giro y tamaño. */
  private cell(i: number, j: number) {
    const k = (i + 4096) * 8192 + j + 4096; let c = this.cells.get(k); if (c) return c; const r = rng(k), o: number[] = []
    for (let n = 0; n < this.per * 4; n++) { const x = (i + r()) * 2, z = (j + r()) * 2, a = r() * 6.283, w = .13 + .10 * r(), h = .05 + .055 * r() ** 2; if (!this.lawn(x, z)) continue; o.push(x, this.height(x, z) - .008, z, Math.cos(a) * w, Math.sin(a) * w, h) }
    this.cells.set(k, c = new Float32Array(o)); return c
  }
  update(x: number, z: number) {
    if (Math.hypot(x - this.seen[0], z - this.seen[1]) < 1.6) return; this.seen = [x, z]; const { R } = this, a = this.mesh.instanceMatrix.array as Float32Array, max = this.mesh.instanceMatrix.count, q = R + 2; let n = 0; if (this.cells.size > 4000) this.cells.clear()
    for (let i = Math.floor((x - q) / 2); i <= (x + q) / 2; i++) for (let j = Math.floor((z - q) / 2); j <= (z + q) / 2; j++) { if (Math.hypot(i * 2 + 1 - x, j * 2 + 1 - z) > q) continue; const c = this.cell(i, j); for (let k = 0; k < c.length && n < max; k += 6, n++) { const o = n * 16; a[o] = c[k + 3]; a[o + 1] = 0; a[o + 2] = c[k + 4]; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = c[k + 5]; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = -c[k + 4]; a[o + 9] = 0; a[o + 10] = c[k + 3]; a[o + 11] = 0; a[o + 12] = c[k]; a[o + 13] = c[k + 1]; a[o + 14] = c[k + 2]; a[o + 15] = 1 } }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true
  }
  dispose() { this.map.dispose(); this.mesh.dispose() }
}
