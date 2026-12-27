// Convierte el modelo del rover Perseverance (NASA 3D Resources) al formato compacto del proyecto:
// un cuerpo y una rueda, con las texturas reunidas en una sola imagen.
// uso: npm i --no-save meshoptimizer && node tools/build_rover.mjs modelo.glb   → public/sites/rover.json y rover.webp (requiere python3 con Pillow)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'

const { MeshoptSimplifier: S } = await import(process.env.MESHOPT ? pathToFileURL(process.env.MESHOPT).href : 'meshoptimizer'); await S.ready
const file = readFileSync(process.argv[2]), n = file.readUInt32LE(12), j = JSON.parse(file.subarray(20, 20 + n).toString()), bin = file.subarray(28 + n)
const view = i => { const v = j.bufferViews[i]; return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) }
const require = createRequire(import.meta.url), base = 'node_modules/three/examples/jsm/libs/draco/gltf/', mod = { exports: {} }
vm.runInThisContext(`(function(module, exports, require, __dirname, __filename){${readFileSync(base + 'draco_decoder.js', 'utf8')}\n})`)(mod, mod.exports, require, base, base)
const D = await new Promise(r => { const p = mod.exports({ onModuleLoaded: r }); p?.then?.(m => r(m)) })
function decode(p) {
  const e = p.extensions.KHR_draco_mesh_compression, b = view(e.bufferView), buf = new D.DecoderBuffer(), dec = new D.Decoder(), m = new D.Mesh(); buf.Init(new Int8Array(b), b.length); if (!dec.DecodeBufferToMesh(buf, m).ok()) throw new Error('draco')
  const get = (k, s) => { if (e.attributes[k] === undefined) return new Float32Array(m.num_points() * s); const a = dec.GetAttributeByUniqueId(m, e.attributes[k]), o = new D.DracoFloat32Array(); dec.GetAttributeFloatForAllPoints(m, a, o); return Float32Array.from({ length: m.num_points() * s }, (_, i) => o.GetValue(i)) }
  const f = new D.DracoInt32Array(), idx = []; for (let i = 0; i < m.num_faces(); i++) { dec.GetFaceFromMesh(m, i, f); idx.push(f.GetValue(0), f.GetValue(1), f.GetValue(2)) }
  const out = { p: get('POSITION', 3), n: get('NORMAL', 3), t: get('TEXCOORD_0', 2), idx }; D.destroy(m); D.destroy(dec); D.destroy(buf); return out
}

// El modelo trae el mástil plegado: se toma la mitad de su animación, con el mástil desplegado; el brazo queda recogido
const mast = ['Cylinder', 'top', 'probe', 'probe.001']
for (const a of j.animations) for (const c of a.channels) if (c.target.path === 'rotation' && mast.includes(j.nodes[c.target.node].name)) {
  const q = j.accessors[a.samplers[c.sampler].output], b = view(q.bufferView), o = (q.byteOffset ?? 0) + (q.count >> 1) * 16; j.nodes[c.target.node].rotation = [0, 4, 8, 12].map(k => b.readFloatLE(o + k))
}

// --- atlas: casillas de 1/4 de lado; la última reúne los colores lisos -----------------------------
const G = 4, cells = [], source = m => { const t = m.pbrMetallicRoughness?.baseColorTexture; if (!t) return -1; const x = j.textures[t.index]; return x.extensions?.EXT_texture_webp?.source ?? x.source }
const images = [...new Set(j.materials.map(source))].filter(i => i >= 0), solid = j.materials.map((m, i) => i).filter(i => source(j.materials[i]) < 0)
if (images.length > G * G - 1 || solid.length > 64) throw new Error('no caben en el atlas')
// Sin reflejos del entorno, los metales pulidos se verían blancos
const rgb = m => { const p = m.pbrMetallicRoughness ?? {}, c = p.baseColorFactor ?? [1, 1, 1], k = (p.metallicFactor ?? 1) > .5 ? .55 : 1; return c.slice(0, 3).map(v => v * k) }
const uvOf = (mi, u, v) => {
  const s = source(j.materials[mi]); if (s < 0) { const q = solid.indexOf(mi), c = G * G - 1; return [((c % G) + (q % 8 + .5) / 8) / G, ((c / G | 0) + ((q >> 3) + .5) / 8) / G] }
  const c = images.indexOf(s), f = x => Math.min(.996, Math.max(.004, x)); return [((c % G) + f(u)) / G, ((c / G | 0) + f(v)) / G]
}

// --- geometría -------------------------------------------------------------------------------------
const body = new Map(), wheel = new Map(), six = Array.from({ length: 6 }, () => [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]]), v = new Vector3(), nm = new Matrix3(); let odd = 0
const put = (to, mi, d, tris, M) => {
  const g = to.get(mi) ?? { p: [], n: [], t: [], i: [] }; to.set(mi, g); const o = g.p.length / 3, map = new Map(); nm.getNormalMatrix(M)
  for (const q of tris) { let k = map.get(q); if (k === undefined) { k = map.size; map.set(q, k); v.fromArray(d.p, q * 3).applyMatrix4(M); g.p.push(v.x, v.y, v.z); v.fromArray(d.n, q * 3).applyMatrix3(nm).normalize(); g.n.push(v.x, v.y, v.z); const a = d.t[q * 2], b = d.t[q * 2 + 1]; if (source(j.materials[mi]) >= 0 && (a < -.01 || a > 1.01 || b < -.01 || b > 1.01)) odd++; g.t.push(...uvOf(mi, a, b)) } g.i.push(o + k) }
}
const visit = (i, parent) => {
  const x = j.nodes[i], M = parent.clone().multiply(x.matrix ? new Matrix4().fromArray(x.matrix) : new Matrix4().compose(new Vector3(...x.translation ?? [0, 0, 0]), new Quaternion(...x.rotation ?? [0, 0, 0, 1]), new Vector3(...x.scale ?? [1, 1, 1])))
  if (x.skin === undefined) for (const p of j.meshes[x.mesh]?.primitives ?? []) {
    if (j.materials[p.material].name === 'transparent') continue
    const d = decode(p)
    if (x.name !== 'Wheels_objs') { put(body, p.material, d, d.idx, M); continue }
    const one = []; for (let k = 0; k < d.idx.length; k += 3) { v.set(0, 0, 0); for (let q = 0; q < 3; q++) v.add(new Vector3().fromArray(d.p, d.idx[k + q] * 3)); v.divideScalar(3); { const b = six[(v.z > .6 ? 0 : v.z < -.6 ? 4 : 2) + (v.x > 0 ? 0 : 1)]; for (let q = 0; q < 3; q++) { const c = new Vector3().fromArray(d.p, d.idx[k + q] * 3).applyMatrix4(M).toArray(); c.forEach((x, a) => { b[a][0] = Math.min(b[a][0], x); b[a][1] = Math.max(b[a][1], x) }) } } if (v.x > 0 && Math.abs(v.z) < .6) one.push(d.idx[k], d.idx[k + 1], d.idx[k + 2]) }
    put(wheel, p.material, d, one, M)
  }
  for (const c of x.children ?? []) visit(c, M)
}
for (const r of j.scenes[0].nodes) visit(r, new Matrix4())

/** Reduce cada grupo por separado y une todo en una sola malla. */
function pack(groups, ratio, error, name) {
  const p = [], nn = [], t = [], idx = []; let before = 0
  for (const g of groups.values()) {
    before += g.i.length / 3; const P = new Float32Array(g.p), A = new Float32Array(g.p.length / 3 * 5); for (let k = 0; k < P.length / 3; k++) A.set([g.n[k * 3], g.n[k * 3 + 1], g.n[k * 3 + 2], g.t[k * 2] * 8, g.t[k * 2 + 1] * 8], k * 5)
    const want = Math.max(36, Math.floor(g.i.length * ratio / 3) * 3), [ix] = S.simplifyWithAttributes(new Uint32Array(g.i), P, 3, A, 5, [.12, .12, .12, .6, .6], null, Math.min(want, g.i.length), error, ['Prune'])
    const map = new Map(); for (const q of ix) { let k = map.get(q); if (k === undefined) { k = p.length / 3; map.set(q, k); p.push(...P.subarray(q * 3, q * 3 + 3)); nn.push(g.n[q * 3], g.n[q * 3 + 1], g.n[q * 3 + 2]); t.push(g.t[q * 2], g.t[q * 2 + 1]) } idx.push(k) }
  }
  console.log(name, before, '→', idx.length / 3, 'caras,', p.length / 3, 'vértices'); return { p, n: nn, t, i: idx }
}
const box = p => [0, 1, 2].map(a => { let lo = 1e9, hi = -1e9; for (let i = a; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]) } return [lo, hi] })
const B = pack(body, .19, .02, 'cuerpo'), W = pack(wheel, .24, .03, 'rueda'), w = box(W.p), hub = w.map(([a, b]) => (a + b) / 2); for (let i = 0; i < W.p.length; i++) W.p[i] -= hub[i % 3]
console.log('cuerpo, m:', JSON.stringify(box(B.p).map(q => q.map(x => +x.toFixed(2)))), 'eje de la rueda:', hub.map(x => +x.toFixed(3)), 'rueda, m:', w.map(([a, b]) => +(b - a).toFixed(3)), 'ejes:', JSON.stringify(six.map(b => b.map(([p, q]) => +((p + q) / 2).toFixed(3)))), 'uv fuera de rango:', odd)
const enc = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64')
const out = g => ({ p: enc(Int16Array.from(g.p, q => Math.round(q * 10000))), n: enc(Int8Array.from(g.n, q => Math.round(q * 127))), t: enc(Uint16Array.from(g.t, q => Math.round(q * 65535))), i: enc(new Uint16Array(g.i)) })
if (B.p.length / 3 > 65535) throw new Error('demasiados vértices')
writeFileSync('public/sites/rover.json', JSON.stringify({ scale: 1e-4, hubs: six.map(b => b.map(([p, q]) => +((p + q) / 2).toFixed(4))), body: out(B), wheel: out(W) }))
const dir = mkdtempSync(tmpdir() + '/rover-'); images.forEach((s, i) => writeFileSync(`${dir}/${i}.img`, view(j.images[s].bufferView)))
writeFileSync(dir + '/lisos.json', JSON.stringify(solid.map(i => rgb(j.materials[i]))))
console.log(execFileSync('python3', ['-I', '-c', `
import sys, json
from PIL import Image
d, n, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]; C = 512; W = Image.new('RGB', (C * ${G}, C * ${G}), (120, 120, 120))
for i in range(n): W.paste(Image.open(f'{d}/{i}.img').convert('RGB').resize((C, C), Image.LANCZOS), (i % ${G} * C, i // ${G} * C))
s = lambda v: round(255 * (12.92 * v if v < .0031308 else 1.055 * v ** (1 / 2.4) - .055))
for q, c in enumerate(json.load(open(d + '/lisos.json'))): W.paste(tuple(s(v) for v in c), (${G - 1} * C + q % 8 * 64, ${G - 1} * C + q // 8 * 64, ${G - 1} * C + q % 8 * 64 + 64, ${G - 1} * C + q // 8 * 64 + 64))
W.save(out, quality=82, method=6); print('atlas', W.size)
`, dir, String(images.length), 'public/sites/rover.webp']).toString().trim())
