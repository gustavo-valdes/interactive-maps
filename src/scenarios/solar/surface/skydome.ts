import { AddEquation, BackSide, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, type IUniform } from 'three'
import { SKY_GLSL } from './skylight'

/** Cielo diurno. Se dibuja sobre estrellas, planetas y Sol, y los oculta según su brillo. */
export function skyDome(u: Record<string, IUniform>, cirrus: boolean, cover: boolean, photo = false) {
  const m = new Mesh(new SphereGeometry(6e5, 48, 32), new ShaderMaterial({
    side: BackSide, transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: u, defines: { ...(cirrus ? { CIRRUS: 1 } : {}), ...(cover ? { COVER: 1 } : {}), ...(photo ? { PHOTO: 1 } : {}) },
    vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.);\n#include <logdepthbuf_vertex>\n}`,
    fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${SKY_GLSL}
varying vec3 vD; uniform float uDome, uT; uniform vec3 uSunC, uAmbC;
#ifdef CIRRUS
uniform sampler2D tCloud; uniform float uCirrus; uniform vec3 uCirrusC;
#endif
#ifdef PHOTO
uniform sampler2D tSky; // nubes fotografiadas: brillo y opacidad, con el Sol al centro
#endif
void main(){
#include <logdepthbuf_fragment>
  vec3 d = normalize(vD); d.y = max(d.y, 0.); d = normalize(d+vec3(0,1e-4,0)); vec3 c = skyColor(d); float a = 0.;
#ifdef CIRRUS
  if (d.y > .012) {
    vec2 p = d.xz/(d.y+.05)*.42 + uT*vec2(.0016,.0007); vec2 w = texture2D(tCloud, p*.11).rg-.5; p += w*1.1;
    float n = texture2D(tCloud, p*vec2(.34,.09)).r*.62 + texture2D(tCloud, p*vec2(1.3,.42)+w).g*.38;
    a = smoothstep(.50, .92, n)*uCirrus*smoothstep(.012, .16, d.y); float mu = max(dot(d, uSunL), 0.);
    c = mix(c, uCirrusC*(uSunC*(.10+.32*pow(mu, 9.))+uAmbC*.30), a*.8);
  }
#endif
#ifdef PHOTO
  { float e = asin(clamp(d.y, 0., 1.)), z = atan(d.x, -d.z)-atan(uSunL.x, -uSunL.z); vec2 k = texture2D(tSky, vec2(z/6.2831853+.5, 1.-e/1.5707963)).rg; float b = k.r*1.15, mu = max(dot(d, uSunL), 0.);
    a = k.g*smoothstep(.02, .17, d.y)*.96; b *= b; c = mix(c, uSunC*(b*.215+.10*pow(mu, 24.)*b)+uAmbC*(.16+.16*b)*(.10+.90*smoothstep(-.14, .0, uSunL.y))+c*.12, a); }
#endif
  vec3 o = tone(c); float l = max(o.r, max(o.g, o.b));
#ifdef COVER
  float k = 1.;
#else
  float k = max(smoothstep(.0, .22, l)*.74, a*.8);
#endif
  o += (dith(gl_FragCoord.xy)-.5)/255.;
  gl_FragColor = vec4(o, k)*uDome;
}` }))
  m.renderOrder = 8; m.frustumCulled = false; return m
}
