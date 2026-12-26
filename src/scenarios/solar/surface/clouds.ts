import { BufferAttribute, BufferGeometry, DataTexture, Mesh, ShaderMaterial, Vector3, type IUniform } from 'three'
import { data, noise, pause } from './terrain'
import { SKY_GLSL } from './skylight'
import type { Clouds } from './sites'

/** Textura repetible: r y g son ruido suave; b, ruido abombado; a, tono. */
export async function cloudTexture(): Promise<DataTexture> {
  const n = 384, o = new Uint8Array(n * n * 4), c = (x: number) => Math.min(255, Math.max(0, x * 255))
  for (let y = 0; y < n; y++) {
    if (y % 24 === 0) await pause()
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n; let f = 0, g = 0, b = 0, a = .5
      for (let l = 4; l <= 128; l *= 2) { f += noise(u * l, v * l, l) * a; if (l < 128) g += noise(u * l + 37.7, v * l + 11.3, l) * a; b += (1 - Math.min(1, Math.abs(noise(u * l + 5.5, v * l + 9.1, l)) * 2.1)) * a * a * 1.4; a *= .55 }
      const k = (y * n + x) * 4; o[k] = c(.5 + f * .62); o[k + 1] = c(.5 + g * .62); o[k + 2] = c(b * 1.5); o[k + 3] = c(.5 + (f - g) * .5)
    }
  }
  return data(o, n, true, true)
}

export const CLOUD_H = /* glsl */ `
uniform sampler2D tCloud; uniform float uT, uTower, uDrift; uniform vec2 uOff;
vec2 R2(vec2 p){ return vec2(p.x*.8-p.y*.6, p.x*.6+p.y*.8); }
vec4 tx(vec2 p, float s, float l){ return textureLod(tCloud, p/s, l); }
/* Altura de la capa: ondulación amplia, torres de convección y abombamientos menores. */
vec2 cloudBase(vec2 p){                              // x: techo medio de la nube; y: cuánto hay de torre
  float r = length(p); p += vec2(uT*uDrift, 0.) + 3000.; vec2 w = (tx(p, 61000., 0.).rg-.5)*9000.;
  float a = tx(R2(p+w), 83000., 0.).r, b = tx(p+w*.6, 27000., 0.).g, t = smoothstep(.50, .74, a)*smoothstep(.34, .72, b), k = smoothstep(500., 9000., r);
  return vec2(-1050.+((a-.5)*1500.+t*5200.*uTower+(b-.5)*700.)*mix(.22, 1., k), t*uTower*k);
}
float cloudH(vec2 p, float l){
  float r = length(p); p += vec2(uT*uDrift, 0.) + 3000.;
  vec2 w = (tx(p, 61000., 0.).rg-.5)*9000.;
  float a = tx(R2(p+w), 83000., 0.).r, b = tx(p+w*.6, 27000., 0.).g, t = smoothstep(.50, .74, a)*smoothstep(.34, .72, b);
  float puff = tx(R2(p)+w*.4, 9100., max(0., l-1.)).b;
  float h = (a-.5)*1500. + t*4200.*uTower*(.55+.7*puff) + (puff-.5)*820. + (tx(p+w*.2, 2300., l).b-.5)*250.*(.5+t);
  float k = smoothstep(500., 9000., r); return -1050. + h*mix(.22, 1., k)*mix(1., .8, smoothstep(6e4, 2e5, r)) - r*r*uOff.x;
}`

/** Mar de nubes: malla circular que el sombreador levanta con la textura anterior. */
export function cloudSea(u: Record<string, IUniform>, c: Clouds, R: number, mobile: boolean) {
  const rings = mobile ? 150 : 250, seg = mobile ? 220 : 420, pos = new Float32Array((rings + 1) * (seg + 1) * 3), idx: number[] = []
  for (let i = 0, k = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) { const r = 40 * (Math.exp(i / rings * Math.log(420000 / 40 + 1)) - 1), a = j / seg * 2 * Math.PI; pos[k++] = Math.cos(a) * r; pos[k++] = 0; pos[k++] = Math.sin(a) * r }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(idx)
  Object.assign(u, { uTower: { value: c.tower }, uDrift: { value: c.drift }, uOff: { value: { x: 1 / (2 * R * 1000), y: 0 } }, uTop: { value: new Vector3(...c.top) }, uMid: { value: new Vector3(...c.mid) }, uDeep: { value: new Vector3(...c.deep) }, uFlash: { value: 0 }, uFlashP: { value: new Vector3() } })
  const m = new Mesh(g, new ShaderMaterial({
    uniforms: u,
    vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\n${CLOUD_H}\nvarying vec3 vP; uniform float uNearer;
void main(){ float r = length(position.xz), l = log2(max(1., r*${(2 * Math.PI / seg).toFixed(5)}/6.)); vec3 p = position; p.y = cloudH(p.xz, max(0., l-1.5)); vP = p; gl_Position = projectionMatrix*modelViewMatrix*vec4(p, 1.);
#include <logdepthbuf_vertex>
#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
  vFragDepth = 1. + gl_Position.w*uNearer;
#endif
}`,
    fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${CLOUD_H}\n${SKY_GLSL}
varying vec3 vP; uniform vec3 uEye, uTop, uMid, uDeep, uSunC, uAmbC, uFlashP; uniform float uFade, uEdge, uFlash;
void main(){
#include <logdepthbuf_fragment>
  float dt = dith(gl_FragCoord.xy), r = length(vP.xz); if (dt >= uFade || smoothstep(.55, 1., r/420000.) > uEdge+dt*.4) discard;
  vec3 v = vP-uEye; float d = length(v), e = max(14., d*.0035), l = max(0., log2(e/7.));
  float h = cloudH(vP.xz, l), hx = cloudH(vP.xz+vec2(e, 0.), l), hz = cloudH(vP.xz+vec2(0., e), l);
  vec2 q = vP.xz+vec2(uT*uDrift, 0.); float fine = smoothstep(9000., 500., d); vec4 n1 = texture2D(tCloud, q/610.), n2 = texture2D(tCloud, R2(q)/190.);
  vec3 n = normalize(vec3(h-hx, e, h-hz)+vec3(n1.r-.5, 0., n1.g-.5)*e*2.2*fine+vec3(n2.r-.5, 0., n2.g-.5)*e*1.4*fine);
  float drop = r*r*uOff.x, H0 = h+drop+1050., t = smoothstep(-900., 2600., H0);
  vec3 alb = mix(uDeep, uMid, smoothstep(-900., -50., H0)); alb = mix(alb, uTop, smoothstep(50., 1500., H0+ (n1.b-.5)*300.)); alb *= .86+.28*texture2D(tCloud, q/41000.).a;
  // Sombra propia: se avanza hacia el Sol y se compara con la altura de las nubes
  float s = 1.; vec2 sd = normalize(uSunL.xz+1e-5); float tn = uSunL.y/max(.02, length(uSunL.xz));
  for (int i=1;i<=5;i++){ float k = 170.*pow(2.25, float(i)); s = min(s, .5+(h+tn*k-cloudH(vP.xz+sd*k, 3.))/(k*.42)+.2); } s = clamp(s, 0., 1.);
  float nl = dot(n, uSunL), wrap = clamp((nl+.45)/1.45, 0., 1.), cav = smoothstep(-900., 600., H0)*.55+.45;
  float mu = max(dot(v/d, uSunL), 0.), silver = pow(mu, 12.)*(1.-max(0., n.y))*.7;
  vec3 c = alb*(uSunC*(wrap*wrap*s*.95+silver*s)*.3183+uAmbC*(.35+.65*n.y)*cav*.3183);
  c += alb*uMid*uSunC*.05*s;
  float fl = uFlash*exp(-dot(vP-uFlashP, vP-uFlashP)/1.2e7); c += vec3(.75,.8,1.)*fl*(.4+.6*t);
#ifdef AIR
  c = aerial(c, v);
#endif
  gl_FragColor = vec4(tone(c)+(dt-.5)/255., 1.);
}`, defines: { AIR: 1 },
  })); m.frustumCulled = false; return m
}
/** Relámpagos poco frecuentes, bajo las nubes. El destello se omite si el sistema pide menos movimiento. */
export class Lightning {
  private next = 5; private t = 9; private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  /** Devuelve verdadero cuando cae uno nuevo. */
  update(dt: number, u: Record<string, IUniform>) {
    this.t += dt; this.next -= dt; let hit = false
    if (this.next < 0) { hit = true; this.next = 6 + Math.random() * 14; this.t = 0; const a = Math.random() * 6.28, r = 9000 + Math.random() * 40000; u.uFlashP.value.set(Math.cos(a) * r, -1100, Math.sin(a) * r) }
    u.uFlash.value = this.calm ? 0 : 1.1 * Math.exp(-this.t * 5) * Math.min(1, this.t * 14); return hit
  }
}
