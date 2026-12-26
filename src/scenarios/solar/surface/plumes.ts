import { AddEquation, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform, type Texture } from 'three'
import { SKY_GLSL } from './skylight'

export interface Plume { x: number; y: number; z: number; w: number; h: number; a: number }
/** Chorros de vapor o nubes de gotas: planos verticales que giran hacia el observador. `jet` los hace angostos en la base. */
export function plumes(list: Plume[], u: Record<string, IUniform>, tile: Texture, jet: boolean, air: boolean) {
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, -.5, 1, 0, .5, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = list.length
  g.setAttribute('aP', new InstancedBufferAttribute(new Float32Array(list.flatMap(p => [p.x, p.y, p.z])), 3)); g.setAttribute('aS', new InstancedBufferAttribute(new Float32Array(list.flatMap((p, i) => [p.w, p.h, p.a, i * .618 % 1])), 4))
  const m = new Mesh(g, new ShaderMaterial({
    uniforms: Object.assign(u, { tWave: { value: tile } }), transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, defines: { ...(jet ? { JET: 1 } : {}), ...(air ? { AIR: 1 } : {}) },
    vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\nattribute vec3 aP; attribute vec4 aS; varying vec2 vQ; varying vec4 vS; varying vec3 vP; uniform vec3 uEye;
void main(){ vQ = position.xy; vS = aS; vec2 d = uEye.xz-aP.xz; vec3 r = normalize(vec3(d.y, 0., -d.x)+1e-5); vP = aP+r*position.x*aS.x+vec3(0., position.y*aS.y, 0.); gl_Position = projectionMatrix*modelViewMatrix*vec4(vP, 1.);\n#include <logdepthbuf_vertex>\n}`,
    fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${SKY_GLSL}
varying vec2 vQ; varying vec4 vS; varying vec3 vP; uniform sampler2D tWave; uniform vec3 uEye, uSunC, uAmbC; uniform float uT, uFade;
void main(){
#include <logdepthbuf_fragment>
  float y = vQ.y, x = vQ.x*2., t = uT; vec3 v = vP-uEye; float d = length(v), mu = dot(v/d, uSunL);
#ifdef JET
  float wd = .05+.95*pow(y, .72), k = x/wd, puff = texture2D(tWave, vec2(x*.35/wd+vS.w*7., y*1.6-t*.055-vS.w)).b, fine = texture2D(tWave, vec2(x*1.1/wd+vS.w*3., y*4.6-t*.16)).b;
  float a = exp(-k*k*4.2)*(1.-smoothstep(.985, 1., abs(x)))*(.30+1.0*puff*(.55+.9*fine))*exp(-y*2.6)*(1.-smoothstep(.72, 1., y))*min(1., .05/wd+.42)*1.5;
  float ph = .75+3.4*pow(max(mu, 0.), 5.);
  vec3 c = vec3(.93,.97,1.)*uSunC*.3183*ph;
#else
  float a = texture2D(tWave, vec2(x*.23+vS.w*5., y*.33-t*.045+vS.w)).b*.6+texture2D(tWave, vec2(x*.61+vS.w*2.-t*.012, y*.8-t*.11)).b*.5; a = smoothstep(.38, .86, a)*exp(-x*x*2.4)*(1.-smoothstep(.93, 1., abs(x)))*smoothstep(0., .10, y)*pow(1.-y, 1.5);
  float ph = .9+1.6*pow(max(mu, 0.), 8.); vec3 c = vec3(.90,.95,1.)*(uSunC*ph*max(uSunL.y+.1, 0.)+uAmbC)*.3183;
#endif
  a = clamp(a*vS.z*smoothstep(1.5, 16., d), 0., 1.)*uFade;
#ifdef AIR
  c = aerial(c, v);
#endif
  gl_FragColor = vec4(tone(c)*a, a);
}` })); m.frustumCulled = false; m.renderOrder = 9; return m
}
