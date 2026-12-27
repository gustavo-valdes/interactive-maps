import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshPhongMaterial, Quaternion, Vector3, type IUniform } from 'three'
import { M, Mason, masonry } from './masonry'
import { SKY_GLSL } from './skylight'
import { BASE, pause, rng } from './terrain'

const REACH = 1600, STEP = 4, SIDE = REACH * 2 / STEP, up = new Vector3(0, 1, 0)
/** Caja unitaria con techo a cuatro aguas: base en y = 0, muro hasta 1 y cumbrera hasta 1 + `uRise`. */
function house() {
  const p: number[] = [], f = (...v: number[][]) => { for (let i = 1; i < v.length - 1; i++) p.push(...v[0], ...v[i], ...v[i + 1]) }, a = .5
  f([-a, 0, a], [a, 0, a], [a, 1, a], [-a, 1, a]); f([a, 0, a], [a, 0, -a], [a, 1, -a], [a, 1, a]); f([a, 0, -a], [-a, 0, -a], [-a, 1, -a], [a, 1, -a]); f([-a, 0, -a], [-a, 0, a], [-a, 1, a], [-a, 1, -a])
  f([-a, 1, a], [a, 1, a], [.18, 2, 0], [-.18, 2, 0]); f([a, 1, -a], [-a, 1, -a], [-.18, 2, 0], [.18, 2, 0]); f([a, 1, a], [a, 1, -a], [.18, 2, 0]); f([-a, 1, -a], [-a, 1, a], [-.18, 2, 0])
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(p.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); return g
}
function cityMaterial(u: Record<string, IUniform>) {
  const m = new MeshPhongMaterial({ side: DoubleSide, shininess: 5, specular: 0x050505 })
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vL, vS; varying float vR; uniform mat3 uSite;').replace('#include <begin_vertex>', `vec3 sz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vec3 transformed = position; vR = step(1.001, position.y); float rise = min(sz.x, sz.z)*.16; if (position.y > 1.5) transformed.y = 1.+rise/sz.y; vL = vec3(position.x*sz.x, transformed.y*sz.y, position.z*sz.z); vS = sz; vR = position.y;`).replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix*instanceMatrix*vec4(transformed, 1.)).xyz*uSite;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vL, vS; varying float vR; uniform float uFade, uNight; uniform vec3 uEye; uniform mat3 uSite;\nfloat lampOn = 0.;\n${SKY_GLSL}`)
      .replace('#include <normal_fragment_begin>', 'vec3 fN = normalize(cross(dFdx(vW), dFdy(vW))); vec3 normal = normalize(mat3(viewMatrix)*(uSite*fN)); if (dot(normal, normalize(vViewPosition)) < 0.) normal = -normal; vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '')
      .replace('#include <color_fragment>', `float id = fract(sin(dot(floor(vS*7.), vec3(12.9, 78.2, 37.7)))*4375.5), d0 = length(vW); vec3 q = vec3(vL.x, vL.y, vL.z); bool side = vR < 1.0005;
        if (side) { bool ew = abs(abs(vL.x)-vS.x*.5) < abs(abs(vL.z)-vS.z*.5); float a = ew ? vL.z : vL.x, w = 2.6+id*.9; vec2 c = vec2(a/w+.5, (vS.y-vL.y)/3.05), k = fract(c); float fw = max(fwidth(c.x), fwidth(c.y)), win = smoothstep(.24-fw, .24+fw, k.x)*smoothstep(.76+fw, .76-fw, k.x)*smoothstep(.22-fw, .22+fw, k.y)*smoothstep(.80+fw, .80-fw, k.y); win = mix(win, .30, smoothstep(.25, .8, fw));
          vec3 wall = mix(mix(vec3(.50,.43,.34), vec3(.56,.52,.46), fract(id*7.)), mix(vec3(.45,.30,.22), vec3(.38,.40,.40), fract(id*13.)), step(.7, id)); diffuseColor.rgb = mix(wall*(.75+.3*fract(id*31.)), vec3(.045,.052,.060), win*.86); lampOn = win*step(.52, fract(sin(dot(floor(c), vec2(3.1, 7.7))+id*91.)*431.)); }
        else diffuseColor.rgb = vColor.rgb*(.86+.2*sin(vL.x*9.)*(1.-smoothstep(60., 200., d0)));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(.75, .42, .17)*lampOn*uNight*(.35+.65*fract(id*57.))/uE;')
      .replace('#include <tonemapping_fragment>', 'if (dith(gl_FragCoord.xy) >= uFade) discard; gl_FragColor = vec4(tone(aerial(gl_FragColor.rgb, vW)), 1.);').replace('#include <colorspace_fragment>', '')
  }
  m.customProgramCacheKey = () => 'ciudad'; return m
}

/** Estambul alrededor del palacio: casas, mezquitas, puentes, torres y transbordadores. */
export class City {
  group = new Group(); private tops = new Float32Array(SIDE * SIDE).fill(-Infinity); private boats: InstancedMesh | null = null; private lanes: { a: [number, number]; b: [number, number]; v: number; o: number; k: number }[] = []; private t = 0
  constructor(private u: Record<string, IUniform>, private mobile: boolean, private sea: number) {}
  top(x: number, z: number) { const i = Math.floor((x + REACH) / STEP), j = Math.floor((z + REACH) / STEP); return i < 0 || j < 0 || i >= SIDE || j >= SIDE ? -Infinity : this.tops[j * SIDE + i] }
  private cover(x: number, z: number, w: number, d: number, a: number, y: number) {
    const r = Math.hypot(w, d) / 2, c = Math.cos(a), n = Math.sin(a); for (let j = Math.floor((z - r + REACH) / STEP); j <= (z + r + REACH) / STEP; j++) for (let i = Math.floor((x - r + REACH) / STEP); i <= (x + r + REACH) / STEP; i++) { if (i < 0 || j < 0 || i >= SIDE || j >= SIDE) continue; const p = (i + .5) * STEP - REACH - x, q = (j + .5) * STEP - REACH - z; if (Math.abs(p * c + q * n) < w / 2 + 2 && Math.abs(-p * n + q * c) < d / 2 + 2) this.tops[j * SIDE + i] = Math.max(this.tops[j * SIDE + i], y) }
  }
  async load(ground: (x: number, z: number) => number, progress: (f: number) => void) {
    const r = await fetch(BASE + 'topkapi_city.bin'); if (!r.ok) throw new Error('topkapi_city.bin: ' + r.status); const v = new DataView(await r.arrayBuffer()), all = v.byteLength / 14, n = Math.min(all, this.mobile ? 9000 : all), mat = cityMaterial(this.u), g = house()
    const m4 = new Matrix4(), q = new Quaternion(), P = new Vector3(), S = new Vector3(), col = new Color(), cells = new Map<string, { m: Matrix4[]; c: Color[] }>(), m = new Mason([1, 0], [0, -1], this.mobile ? .5 : .75); m.solid = false; let t = performance.now(); const R = rng(3)
    for (let i = 0; i < n; i++) {
      const o = i * 14, x = v.getInt16(o, true) / 8, z = v.getInt16(o + 2, true) / 8, w = v.getUint16(o + 4, true) / 10, d = v.getUint16(o + 6, true) / 10, a = v.getUint8(o + 8) / 256 * Math.PI, h = v.getUint8(o + 9) / 2, y = Math.min(ground(x, z), ground(x + w / 3, z), ground(x - w / 3, z), ground(x, z + d / 3), ground(x, z - d / 3))
      if (LANDMARKS.some(l => Math.hypot(l[0] - x, l[1] - z) < l[2])) continue
      if (v.getUint8(o + 10) === 1) { if (y > this.sea) { this.small(m, x, y, z, a, Math.min(w, 34), Math.min(d, 34), i < 14000, R()); this.cover(x, z, w, d, a, y + h) } continue }
      const k = `${Math.floor(x / 700)},${Math.floor(z / 700)}`; let c = cells.get(k); if (!c) cells.set(k, c = { m: [], c: [] }); q.setFromAxisAngle(up, -a); const long = w >= d; if (!long) q.multiply(tq.setFromAxisAngle(up, Math.PI / 2))
      c.m.push(m4.clone().compose(P.set(x, y - 2, z), q, S.set(long ? w : d, h + 2, long ? d : w))); const A = v.getUint8(o + 11), B = v.getUint8(o + 12), C = v.getUint8(o + 13), red = A - B > 14; col.setRGB(Math.min(1, A / 255 * (red ? 1.18 : 1.05)), Math.min(1, B / 255 * (red ? .92 : 1.05)), Math.min(1, C / 255 * (red ? .80 : 1.03)), 'srgb'); c.c.push(col.clone().multiplyScalar(.72)); if (Math.max(Math.abs(x), Math.abs(z)) < REACH) this.cover(x, z, w, d, a, y + h + Math.min(w, d) * .16)
      if (performance.now() - t > 9) { progress(i / n * .6); await pause(); t = performance.now() }
    }
    for (const c of cells.values()) { const e = new InstancedMesh(g, mat, c.m.length); c.m.forEach((k, i) => { e.setMatrixAt(i, k); e.setColorAt(i, c.c[i]) }); e.computeBoundingSphere(); this.group.add(e) }
    this.landmarks(m, ground); await pause(); const b = await m.build(masonry(this.u), 900, false); this.group.add(b); this.ferries(); progress(1)
  }
  /** Mezquita de barrio: sala con cúpula y un alminar. */
  private small(m: Mason, x: number, y: number, z: number, a: number, w: number, d: number, tower: boolean, r: number) {
    const k = Math.min(w, d), h = 5 + k * .22; m.at(x, y, -z, -a); m.prism([-w / 2, -d / 2, w / 2, -d / 2, w / 2, d / 2, -w / 2, d / 2], -3, h, r < .5 ? M.ashlar : M.banded, 0xece4d4, M.lead); m.dome(0, 0, h, k * .36, { drum: k * .1, gold: false, sides: 12 }); if (tower) this.spire(m, w * .42, d * .5, 0, 17 + k * .75, .75 + k * .012, 1)
  }
  private spire(m: Mason, t: number, s: number, y: number, h: number, r: number, balconies: number) {
    m.lathe(t, y, s, [[r * 1.5, -2], [r * 1.5, h * .16], [r, h * .23], [r * .92, h * .74]], 8, M.ashlar, 0xf4eee2); for (let i = 0; i < balconies; i++) m.lathe(t, y + h * (.62 - i * .15), s, [[r, -h * .022], [r * 1.8, 0], [r * 1.8, h * .02], [r, h * .02]], 8, M.ashlar, 0xf4eee2); m.lathe(t, y, s, [[r * 1.1, h * .74], [r * .55, h * .87], [.001, h]], 8, M.lead)
  }
  /** Mezquita imperial: cúpula central, semicúpulas, cupulines y alminares en las posiciones dadas. */
  private imperial(m: Mason, x: number, z: number, y: number, turn: number, o: { R: number; H: number; w: number; court: number; half: number; mins: [number, number, number, number][] }) {
    const { R, H, w } = o, e = w / 2; m.at(x, y, -z, turn); m.prism([-e, -e, e, -e, e, e, -e, e], -4, H * .40, M.ashlar, 0xeae4d8, M.lead, { windows: L => Array.from({ length: Math.floor(L / 4.4) * 2 }, (_, i) => { const n = Math.floor(L / 4.4); return { at: L / 2 + (i % n - (n - 1) / 2) * 4.4, w: 1.7, h: 3.4, y: 6 + (i / n | 0) * 5.2 } }) }); const c = R * 1.16; m.prism([-c, -c, c, -c, c, c, -c, c], H * .4, H * .62, M.ashlar, 0xeae4d8, M.lead)
    m.dome(0, 0, H * .62, R, { drum: H * .38 - R * .8 > 1 ? H * .38 - R * .8 : 1.5, h: R * .8, windows: this.mobile ? 0 : 20, wall: M.ashlar }); for (let i = 0; i < 4; i++) { if (o.half === 2 && i % 2) continue; const a = i * Math.PI / 2, t = Math.cos(a) * R * 1.02, s = Math.sin(a) * R * 1.02, prof: [number, number][] = []; for (let j = 0; j <= 7; j++) prof.push([Math.max(.001, Math.cos(j / 7 * Math.PI / 2) * R * .92), Math.sin(j / 7 * Math.PI / 2) * R * .72]); m.lathe(t, H * .40, s, [[R * .92, 0], [R * .92, H * .06]], 20, M.ashlar, 0xeae4d8, { arc: [a - Math.PI / 2, a + Math.PI / 2] }); m.lathe(t, H * .46, s, prof, 20, M.lead, 0xffffff, { arc: [a - Math.PI / 2, a + Math.PI / 2] }) }
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m.dome(a * e * .72, b * e * .72, H * .40, R * .33, { drum: H * .04 }); m.lathe(a * c, H * .6, b * c, [[R * .13, 0], [R * .13, H * .13], [.001, H * .19]], 8, M.ashlar, 0xeae4d8) } if (o.half === 2) for (const a of [-1, 0, 1]) for (const b of [-1, 1]) m.dome(a * e * .6, b * e * .78, H * .4, R * .26, { drum: H * .03 })
    if (o.court) { const l = o.court, a = -e, b = -e - l; m.prism([a, b, e, b, e, -e, a, -e], -4, H * .19, M.ashlar, 0xeae4d8, M.lead); const n = Math.round(l / 7); for (let i = 0; i < n; i++) for (const k of [-e + 3.6, e - 3.6]) m.dome(k, b + (i + .5) * l / n, H * .19, 2.6, { drum: .5, gold: false, sides: 10 }); for (let i = 1; i < 7; i++) m.dome(a + w * i / 7, b + 3.6, H * .19, 2.6, { drum: .5, gold: false, sides: 10 }) }
    for (const [t, s, h, r] of o.mins) this.spire(m, t, s, 0, h, 1.9, r); m.reset(); this.cover(x, z, w, w, -turn, y + H * .7)
  }
  private landmarks(m: Mason, ground: (x: number, z: number) => number) {
    const g = (x: number, z: number) => ground(x, z)
    // Santa Sofía
    { const x = -318, z = 492, y = g(x, z), a = -.60, wall = 0xeccab2; m.at(x, y, -z, a); m.prism([-38, -35, 38, -35, 38, 35, -38, 35], -5, 22, M.plaster, wall, M.lead, { windows: L => Array.from({ length: Math.floor(L / 5) * 2 }, (_, i) => { const n = Math.floor(L / 5); return { at: L / 2 + (i % n - (n - 1) / 2) * 5, w: 1.9, h: 3.6, y: 10 + (i / n | 0) * 8 } }) }); m.prism([-19, -20, 19, -20, 19, 20, -19, 20], 22, 40, M.plaster, wall, M.lead); m.dome(0, 0, 40, 16.6, { drum: 3.2, h: 12.4, windows: 32, wall: M.plaster, wallTint: wall })
      for (const k of [1, -1]) { const p: [number, number][] = []; for (let j = 0; j <= 8; j++) p.push([Math.max(.001, Math.cos(j / 8 * Math.PI / 2) * 16), Math.sin(j / 8 * Math.PI / 2) * 13.4]); const c = k > 0 ? 0 : Math.PI; m.lathe(k * 18, 25, 0, p, 22, M.lead, 0xffffff, { arc: [c - Math.PI / 2, c + Math.PI / 2] }); m.lathe(k * 18, 18, 0, [[16, 0], [16, 7]], 22, M.plaster, wall, { arc: [c - Math.PI / 2, c + Math.PI / 2] }); for (const s of [-1, 1]) { m.dome(k * 29, s * 12, 20, 6.4, { drum: 1.5, wall: M.plaster, wallTint: wall, gold: false }); m.box(k * 13 - 4, k * 13 + 4, s * 20, s * 33, 10, 37, M.plaster, wall, { top: M.lead, hit: false }) } }
      m.prism([-56, -34, -38, -34, -38, 34, -56, 34], -4, 15, M.plaster, wall, M.lead); this.spire(m, -46, 44, 0, 60, 3, 1); this.spire(m, -46, -42, 0, 60, 3, 1); this.spire(m, 43, 44, 0, 60, 2.6, 1); this.spire(m, 43, -42, 0, 60, 3.6, 1); m.reset(); this.cover(x, z, 100, 72, -a, y + 45) }
    const T = (a: number) => a * Math.PI / 180, w = (x: number, z: number, turn: number, o: Parameters<City['imperial']>[5]) => this.imperial(m, x, z, g(x, z), turn, o)
    w(-585, 806, T(-44 - 90), { R: 11.8, H: 43, w: 60, court: 50, half: 4, mins: [[-32, -32, 64, 3], [32, -32, 64, 3], [32, 32, 64, 3], [-32, 32, 64, 3], [-32, -80, 58, 2], [32, -80, 58, 2]] })       // Sultanahmet
    w(-1662, -368, T(-48 - 90), { R: 13.2, H: 53, w: 58, court: 46, half: 2, mins: [[-31, -31, 74, 3], [31, -31, 74, 3], [-31, -77, 56, 2], [31, -77, 56, 2]] })       // Süleymaniye
    w(-975, -452, T(-49 - 90), { R: 8.8, H: 36, w: 41, court: 38, half: 4, mins: [[-23, -22, 52, 3], [23, -22, 52, 3]] }); w(-1122, 262, T(-44 - 90), { R: 12.7, H: 43, w: 34, court: 26, half: 0, mins: [[-20, -18, 50, 2], [20, -18, 50, 2]] })
    w(-1552, 288, T(-51 - 90), { R: 8.4, H: 36, w: 40, court: 38, half: 2, mins: [[-44, -20, 46, 1], [44, -20, 46, 1]] }); w(-2228, -108, T(-48 - 90), { R: 9.5, H: 37, w: 42, court: 40, half: 4, mins: [[-24, -22, 55, 2], [24, -22, 55, 2]] })
    // Torre de Gálata y Torre de la Doncella
    { const y = g(-805, -1426); m.at(-805, y, 1426); m.lathe(0, 0, 0, [[8.6, -3], [8.2, 38], [8.9, 39], [8.9, 41], [8.0, 41.2], [8.0, 48.5], [8.7, 48.8]], 28, M.rubble, 0xe6dac4); m.lathe(0, 48.8, 0, [[8.9, 0], [4.4, 8], [.001, 18]], 28, M.lead, 0xb9c2cc); m.finial(0, 0, 66.2, 2.4); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, c = Math.cos(a), n = Math.sin(a), p = (k: number, h: number): [number, number, number] => [c * 8.08 - n * k, h, n * 8.08 + c * k]; m.face([p(-.8, 42.5), p(.8, 42.5), p(.8, 45.6), p(0, 46.6), p(-.8, 45.6)], M.window, 0xffffff, [[0, 0], [1, 0], [1, .8], [.5, 1], [0, .8]]) } m.reset() }
    { const y = this.sea; m.at(1705, y, 922); m.lathe(0, 0, 0, [[24, -6], [22, 1.6], [.001, 1.7]], 20, M.rubble); m.prism([-13, -6, 6, -6, 6, 7, -13, 7], 1.6, 8, M.plaster, 0xf4ecdc, M.lead); m.hip(-13, 6, -6, 7, 8.1, 2.6, .4, M.roof); m.prism([4, -4, 11, -4, 11, 4, 4, 4], 1.6, 16, M.plaster, 0xf4ecdc, M.lead); m.lathe(7.5, 16, 0, [[4.6, 0], [4.6, .6], [2.7, .6], [2.7, 4.2], [3.1, 4.3], [1.6, 6.6], [.001, 8]], 12, M.lead); m.lathe(7.5, 24, 0, [[.1, 0], [.05, 5]], 5, M.lead); m.reset() }
    // Puentes de Gálata, de Atatürk y del 15 de Julio
    for (const [x, z, l, d, a] of [[-880, -806, 466, 42, T(90 - 28.1)], [-1567, -1267, 480, 25, T(90 - 58)]]) { m.at(x, this.sea, -z, a); m.box(-l / 2, l / 2, -d / 2, d / 2, 5.4, 7.2, M.plaster, 0xc9c4ba, { hit: false, under: true, top: M.cobble, topTint: 0x9a9a9a }); for (let i = 0; i < 12; i++) m.box(-l / 2 + (i + .3) * l / 12, -l / 2 + (i + .7) * l / 12, -d / 2 + 2, d / 2 - 2, -3, 5.4, M.plaster, 0xb4aca0, { hit: false }); m.reset() }
    { const L = 1074, a = T(-51.8); m.at(4249, this.sea, 3633, a); m.box(-780, 780, -16, 16, 62, 65, M.plaster, 0xb9bfc6, { hit: false, under: true }); for (const k of [-1, 1]) { for (const s of [-14, 14]) { m.box(k * L / 2 - 3.5, k * L / 2 + 3.5, s - 2.6, s + 2.6, -4, 165, M.plaster, 0xa9b1ba, { hit: false }); const y = (x: number) => 68 + 94 * (x / (L / 2)) ** 2, n = 26; if (k > 0) for (let i = 0; i < n; i++) { const x0 = -L / 2 + L * i / n, x1 = -L / 2 + L * (i + 1) / n; m.face([[x0, y(x0), s], [x1, y(x1), s], [x1, y(x1) + 1.6, s], [x0, y(x0) + 1.6, s]], M.plaster, 0x8f979f); m.face([[x0, 65, s], [x0 + .7, 65, s], [x0 + .7, y(x0), s], [x0, y(x0), s]], M.plaster, 0x8f979f) } m.face([[k * L / 2, 163, s], [k * 780, 65, s], [k * 780, 66.6, s], [k * L / 2, 165, s]], M.plaster, 0x8f979f) } for (const y of [60, 110, 160]) m.box(k * L / 2 - 2.6, k * L / 2 + 2.6, -14, 14, y, y + 5, M.plaster, 0xa9b1ba, { hit: false }) } m.reset() }
  }
  private ferries() {
    const m = new Mason([1, 0], [0, -1], .5); m.solid = false; m.prism([-21, -4.6, 14, -5.2, 24, 0, 14, 5.2, -21, 4.6], -1, 2.6, M.plaster, 0xe9e6dc, M.wood); m.box(-19, 13, -4.2, 4.2, 2.6, 5.2, M.plaster, 0xf4f1e8, { hit: false }); m.panes(-19, -4.2, 13, -4.2, Array.from({ length: 12 }, (_, i) => ({ at: 1.6 + i * 2.6, w: 1.8, h: 1.2, y: 3.4, arch: 'recto' }))); m.panes(13, 4.2, -19, 4.2, Array.from({ length: 12 }, (_, i) => ({ at: 1.6 + i * 2.6, w: 1.8, h: 1.2, y: 3.4, arch: 'recto' }))); m.box(-15, 9, -3.6, 3.6, 5.2, 7.6, M.plaster, 0xf4f1e8, { hit: false }); m.box(5, 9, -2.4, 2.4, 7.6, 9.8, M.plaster, 0xf4f1e8, { hit: false }); m.lathe(-3, 7.6, 0, [[1.5, 0], [1.3, 5], [.001, 5]], 10, M.plaster, 0xd9a02a)
    const g = new BufferGeometry(), n = m.pos.length / 3, c = new Uint8Array(n * 4), e = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) c[i * 4 + k] = m.col[i * 3 + k] * 255; e[i * 4] = m.ext[i * 3]; e[i * 4 + 1] = m.ext[i * 3 + 1] * 255; e[i * 4 + 2] = m.ext[i * 3 + 2] } g.setAttribute('position', new BufferAttribute(new Float32Array(m.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(m.nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(m.uv), 2)); g.setAttribute('color', new BufferAttribute(c, 4, true)); g.setAttribute('aE', new BufferAttribute(e, 4))
    const ports: [number, number][] = [[-560, -720], [1950, -560], [1420, 1150], [-420, -1000], [2050, -1450], [900, -1500]], pick: [number, number][] = [[0, 1], [0, 2], [3, 1], [5, 2], [3, 2], [0, 4], [3, 4], [5, 1]]; this.lanes = pick.map(([a, b], i) => ({ a: ports[a], b: ports[b], v: 6 + i % 3, o: i * .137 * 2 % 2, k: .8 + i % 3 * .2 }))
    this.boats = new InstancedMesh(g, ferryMaterial(this.u), this.lanes.length); this.boats.frustumCulled = false; this.group.add(this.boats); this.update(0)
  }
  /** Los transbordadores cruzan el Bósforo y vuelven. */
  update(dt: number) {
    if (!this.boats) return; this.t += dt; this.lanes.forEach((l, i) => { const L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), p = (this.t * l.v / L + l.o) % 2, k = p < 1 ? p : 2 - p, bend = Math.sin(k * Math.PI) * 90 * (i % 2 ? 1 : -1), nx = -(l.b[1] - l.a[1]) / L, nz = (l.b[0] - l.a[0]) / L, sl = Math.cos(k * Math.PI) * Math.PI * 90 * (i % 2 ? 1 : -1) / L, d = p < 1 ? 1 : -1, dx = ((l.b[0] - l.a[0]) / L + nx * sl) * d, dz = ((l.b[1] - l.a[1]) / L + nz * sl) * d
      tm.compose(tv.set(l.a[0] + (l.b[0] - l.a[0]) * k + nx * bend, this.sea + .3 + Math.sin(this.t * .7 + i) * .12, l.a[1] + (l.b[1] - l.a[1]) * k + nz * bend), tq.setFromAxisAngle(up, Math.atan2(-dz, dx)), ts.setScalar(l.k)); this.boats!.setMatrixAt(i, tm) }); this.boats.instanceMatrix.needsUpdate = true
  }
}
/** El mismo material de los edificios, con la posición de cada barco incluida en el cálculo del aire. */
function ferryMaterial(u: Record<string, IUniform>) { const m = masonry(u), f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.vertexShader = s.vertexShader.replace('modelMatrix*vec4(transformed, 1.)', 'modelMatrix*instanceMatrix*vec4(transformed, 1.)') }; m.customProgramCacheKey = () => 'barco'; return m }
/** Edificios que se modelan aparte: posición y radio que reemplazan, m. */
const LANDMARKS: [number, number, number][] = [[-323, 480, 78], [-600, 822, 70], [-524, 824, 25], [-1678, -382, 72], [-986, -464, 50], [-1130, 272, 42], [-1559, 281, 62], [-2244, -122, 58], [-805, -1426, 14], [1705, -922, 40]]
const tq = new Quaternion(), tm = new Matrix4(), tv = new Vector3(), ts = new Vector3()
