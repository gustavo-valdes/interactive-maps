import { IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BodyView } from './body'

const N = 6000, BOX = 420, THICK = 22           // metros: los anillos de Saturno tienen decenas de metros de espesor
/** Une los vértices repetidos para que las rocas no se vean facetadas. */
function smooth(g: IcosahedronGeometry) { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return mergeVertices(g, 1e-3) }
/** Bloques de hielo alrededor de la nave cuando esta cruza el plano de los anillos, a escala real. */
export class RingField {
  mesh: InstancedMesh
  private seed: { p: Vector3; s: number; q: Quaternion }[] = []
  private u = { uSun: { value: new Vector3() }, uE: { value: 2 }, uFade: { value: 0 } }
  constructor(private planet: BodyView) {
    const g = smooth(new IcosahedronGeometry(1, 3)), P = g.attributes.position
    for (let i = 0; i < P.count; i++) {
      const v = new Vector3().fromBufferAttribute(P, i), n = Math.sin(v.x * 3.1 + 1) * Math.sin(v.y * 2.7 + 2) * Math.sin(v.z * 3.7) * .28 + Math.sin(v.x * 7 + v.y * 5) * Math.sin(v.z * 8) * .09
      v.multiplyScalar(1 + n); P.setXYZ(i, v.x, v.y * .8, v.z)
    }
    g.computeVertexNormals()
    this.mesh = new InstancedMesh(g, new ShaderMaterial({
      uniforms: this.u, transparent: true,
      vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN, vW; varying float vD;
      void main(){ vec4 w = modelMatrix*instanceMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal); vW = w.xyz; vec4 mv = viewMatrix*w; vD = length(mv.xyz); gl_Position = projectionMatrix*mv;
      #include <logdepthbuf_vertex>
      }`,
      fragmentShader: `precision highp float;
      #include <logdepthbuf_pars_fragment>
      varying vec3 vN, vW; varying float vD; uniform vec3 uSun; uniform float uE, uFade;
      void main(){
      #include <logdepthbuf_fragment>
        vec3 n = normalize(vN); float l = max(dot(n,uSun),0.0), b = max(dot(-n,uSun),0.0);
        vec3 c = vec3(.80,.75,.68)*(l*uE*.55+b*.05+.05);
        c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
        gl_FragColor = vec4(pow(c,vec3(1.0/2.2)), uFade*smoothstep(${(BOX / 2).toFixed(1)},${(BOX / 4).toFixed(1)},vD));
      }`,
    }), N)
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4
    let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647
    for (let i = 0; i < N; i++) this.seed.push({ p: new Vector3(rnd() * BOX, (rnd() + rnd() + rnd() - 1.5) * THICK / 1.5, rnd() * BOX), s: Math.min(5.5, .22 * Math.pow(rnd() + .004, -.55)), q: new Quaternion(rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5).normalize() })
  }
  private lp = new Vector3(); private inv = new Quaternion(); private m = new Matrix4(); private a = new Vector3(); private b = new Vector3()
  /** Altura sobre el plano (km) si la nave está sobre los anillos; infinito en caso contrario. */
  height() {
    const r = this.planet.data.rings!
    this.lp.copy(this.planet.rel).negate().applyQuaternion(this.inv.copy(this.planet.quat).invert())
    const rad = Math.hypot(this.lp.x, this.lp.z)
    return rad > 74600 && rad < 136800 && r ? Math.abs(this.lp.y) : Infinity
  }
  update(sun: Vector3) {
    const h = this.height(), rad = Math.hypot(this.lp.x, this.lp.z), gap = rad > 117600 && rad < 122100 ? .12 : 1
    this.mesh.visible = h < .4; if (!this.mesh.visible) return
    this.u.uFade.value = gap; this.u.uSun.value.copy(sun)
    this.mesh.quaternion.copy(this.planet.quat); this.mesh.position.set(0, 0, 0)
    const wrap = (x: number) => ((x % BOX) + BOX) % BOX - BOX / 2
    for (let i = 0; i < N; i++) {
      const s = this.seed[i]
      this.a.set(wrap(s.p.x - this.lp.x * 1000), s.p.y - this.lp.y * 1000, wrap(s.p.z - this.lp.z * 1000))
      this.mesh.setMatrixAt(i, this.m.compose(this.a, s.q, this.b.setScalar(s.s)))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
