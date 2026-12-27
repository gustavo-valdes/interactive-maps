// Convierte el modelo del helicóptero Ingenuity (NASA 3D Resources) al formato compacto del proyecto.
// uso: node tools/build_ingenuity.mjs modelo.glb   → public/sites/ingenuity.json e ingenuity.webp
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'

const file = readFileSync(process.argv[2]), n = file.readUInt32LE(12), j = JSON.parse(file.subarray(20, 20 + n).toString()), bin = file.subarray(28 + n)
const view = i => { const v = j.bufferViews[i]; return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) }
const require = createRequire(import.meta.url), base = 'node_modules/three/examples/jsm/libs/draco/gltf/', mod = { exports: {} }
vm.runInThisContext(`(function(module, exports, require, __dirname, __filename){${readFileSync(base + 'draco_decoder.js', 'utf8')}\n})`)(mod, mod.exports, require, base, base)
const D = await new Promise(r => { const p = mod.exports({ onModuleLoaded: r }); p?.then?.(m => r(m)) })
function decode(p) {
  const e = p.extensions.KHR_draco_mesh_compression, b = view(e.bufferView), buf = new D.DecoderBuffer(), dec = new D.Decoder(), m = new D.Mesh(); buf.Init(new Int8Array(b), b.length); if (!dec.DecodeBufferToMesh(buf, m).ok()) throw new Error('draco')
  const get = (k, s) => { const a = dec.GetAttributeByUniqueId(m, e.attributes[k]), o = new D.DracoFloat32Array(); dec.GetAttributeFloatForAllPoints(m, a, o); return Float32Array.from({ length: m.num_points() * s }, (_, i) => o.GetValue(i)) }
  const f = new D.DracoInt32Array(), idx = []; for (let i = 0; i < m.num_faces(); i++) { dec.GetFaceFromMesh(m, i, f); idx.push(f.GetValue(0), f.GetValue(1), f.GetValue(2)) }
  return { p: get('POSITION', 3), n: get('NORMAL', 3), t: get('TEXCOORD_0', 2), idx }
}
const groups = new Map(), v = new Vector3(), nm = new Matrix3()
const visit = (i, parent) => {
  const x = j.nodes[i], M = parent.clone().multiply(new Matrix4().compose(new Vector3(...x.translation ?? [0, 0, 0]), new Quaternion(...x.rotation ?? [0, 0, 0, 1]), new Vector3(...x.scale ?? [1, 1, 1]))); nm.getNormalMatrix(M)
  for (const p of j.meshes[x.mesh]?.primitives ?? []) {
    const d = decode(p), part = x.name.startsWith('rotors') ? x.name : 'cuerpo', key = part + '|' + j.materials[p.material].name, g = groups.get(key) ?? { part, mat: j.materials[p.material].name, p: [], n: [], t: [], i: [] }; groups.set(key, g); const o = g.p.length / 3
    for (let k = 0; k < d.p.length; k += 3) { v.fromArray(d.p, k).applyMatrix4(M); g.p.push(v.x, v.y, v.z); v.fromArray(d.n, k).applyMatrix3(nm).normalize(); g.n.push(v.x, v.y, v.z) }
    g.t.push(...d.t); g.i.push(...d.idx.map(q => q + o))
  }
  for (const c of x.children ?? []) visit(c, M)
}
for (const r of j.scenes[0].nodes) visit(r, new Matrix4())
const all = [...groups.values()], ys = all.flatMap(g => g.p.filter((_, i) => i % 3 === 1)), y0 = Math.min(...ys), box = [0, 1, 2].map(a => all.flatMap(g => g.p.filter((_, i) => i % 3 === a))).map(l => [l.reduce((a, b) => Math.min(a, b)), l.reduce((a, b) => Math.max(a, b))])
const enc = a => Buffer.from(a.buffer).toString('base64'), out = { scale: 1 / 20000, parts: [] }
for (const g of all) {
  const uv = ['blades', 'chopper_sp', 'binoculars'].includes(g.mat); g.p.forEach((q, i) => { if (i % 3 === 1) g.p[i] = q - y0 })
  out.parts.push({ part: g.part, mat: g.mat, p: enc(Int16Array.from(g.p, q => Math.round(q * 20000))), n: enc(Int8Array.from(g.n, q => Math.round(q * 127))), ...(uv ? { t: enc(Int16Array.from(g.t, q => Math.round(q * 8192))) } : {}), i: enc(Uint16Array.from(g.i)) })
  console.log(g.part, g.mat, g.p.length / 3, 'vértices', g.i.length / 3, 'caras', uv ? [Math.min(...g.t), Math.max(...g.t)] : '')
}
console.log('dimensiones, m:', box.map(b => b.map(q => +q.toFixed(3))), Object.keys(j.materials[6]), JSON.stringify(j.materials[6].pbrMetallicRoughness), JSON.stringify(j.materials[7].pbrMetallicRoughness.baseColorTexture))
writeFileSync('public/sites/ingenuity.json', JSON.stringify(out))
const x = j.textures[j.materials[6].pbrMetallicRoughness.baseColorTexture.index]; writeFileSync('public/sites/ingenuity.webp', view(j.images[x.extensions?.EXT_texture_webp?.source ?? x.source].bufferView))
