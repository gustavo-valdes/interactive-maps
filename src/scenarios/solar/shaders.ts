/**
 * GLSL del escenario. Todos los cálculos de cada astro ocurren en su espacio local,
 * con el radio ecuatorial como unidad: así los números quedan cerca de 1 y la
 * precisión de 32 bits alcanza aunque el astro esté a miles de millones de km.
 */

const TONE = /* glsl */ `
vec3 tone(vec3 c){                       // curva fílmica ACES (ajuste de Narkowicz) + sRGB
  c = max(c, 0.0);
  c = clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14), 0.0, 1.0);
  return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-.055, step(.0031308, c));
}`

const NOISE = /* glsl */ `
vec3 hash3(vec3 p){
  uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = q.x ^ q.y ^ q.z;
  return vec3(n * uvec3(1597334673u, 3812015801u, 2798796415u)) * (1.0/float(0xffffffffu));
}
vec4 noised(vec3 x){                     // ruido de gradiente con derivadas analíticas (I. Quílez)
  vec3 i=floor(x), w=fract(x);
  vec3 u=w*w*w*(w*(w*6.-15.)+10.), du=30.*w*w*(w*(w-2.)+1.);
  vec3 ga=hash3(i)*2.-1., gb=hash3(i+vec3(1,0,0))*2.-1., gc=hash3(i+vec3(0,1,0))*2.-1., gd=hash3(i+vec3(1,1,0))*2.-1.;
  vec3 ge=hash3(i+vec3(0,0,1))*2.-1., gf=hash3(i+vec3(1,0,1))*2.-1., gg=hash3(i+vec3(0,1,1))*2.-1., gh=hash3(i+vec3(1,1,1))*2.-1.;
  float va=dot(ga,w), vb=dot(gb,w-vec3(1,0,0)), vc=dot(gc,w-vec3(0,1,0)), vd=dot(gd,w-vec3(1,1,0));
  float ve=dot(ge,w-vec3(0,0,1)), vf=dot(gf,w-vec3(1,0,1)), vg=dot(gg,w-vec3(0,1,1)), vh=dot(gh,w-vec3(1,1,1));
  float v=va+u.x*(vb-va)+u.y*(vc-va)+u.z*(ve-va)+u.x*u.y*(va-vb-vc+vd)+u.y*u.z*(va-vc-ve+vg)+u.z*u.x*(va-vb-ve+vf)+(-va+vb+vc-vd+ve-vf-vg+vh)*u.x*u.y*u.z;
  vec3 d=ga+u.x*(gb-ga)+u.y*(gc-ga)+u.z*(ge-ga)+u.x*u.y*(ga-gb-gc+gd)+u.y*u.z*(ga-gc-ge+gg)+u.z*u.x*(ga-gb-ge+gf)+(-ga+gb+gc-gd+ge-gf-gg+gh)*u.x*u.y*u.z
    + du*(vec3(vb,vc,ve)-va+u.yzx*vec3(va-vb-vc+vd,va-vc-ve+vg,va-vb-ve+vf)+u.zxy*vec3(va-vb-ve+vf,va-vb-vc+vd,va-vc-ve+vg)+u.yzx*u.zxy*(-va+vb+vc-vd+ve-vf-vg+vh));
  return vec4(v, d);
}`

/** Fracción visible del Sol desde p, con penumbra: produce los eclipses. */
const SHADOW = /* glsl */ `
uniform vec3 uSun; uniform float uSunAng;
uniform vec4 uOcc[4]; uniform int uOccN;
float diskShadow(vec3 v, float r){
  float d = length(v); vec3 u = v/d;
  if(dot(u,uSun) < 0.0) return 1.0;
  float a = asin(min(r/d, 1.0)), sep = 2.0*asin(min(length(u-uSun)*.5, 1.0));
  float cover = 1.0 - smoothstep(abs(a-uSunAng), a+uSunAng, sep);
  return 1.0 - cover*min(1.0, (a*a)/(uSunAng*uSunAng));
}
float eclipse(vec3 p){
  float s = 1.0;
  for(int i=0;i<4;i++){ if(i>=uOccN) break; s *= diskShadow(uOcc[i].xyz-p, uOcc[i].w); }
  return s;
}`

/** Dispersión simple de Rayleigh y Mie; profundidad óptica hacia el Sol con la función de Chapman (C. Schüler). */
const ATMOS = /* glsl */ `
uniform vec3 uBr, uBm, uAbs, uMs; uniform float uHr, uHm, uG, uTop;
float chap(float X, float h, float c){
  float cc = sqrt(X+h);
  if(c >= 0.0) return cc/(cc*c+1.0)*exp(-h);
  float x0 = sqrt(max(1.0-c*c, 0.0))*(X+h), c0 = sqrt(x0);
  return 2.0*c0*exp(min(X-x0, 30.0)) - cc/(1.0-cc*c)*exp(-h);
}
vec3 sunOD(vec3 p){
  float r = length(p), h = max(r-1.0, 0.0), c = dot(p, uSun)/r;
  return (uBr+uAbs)*uHr*chap(1.0/uHr, h/uHr, c) + (uBm+uMs)*uHm*chap(1.0/uHm, h/uHm, c);
}
bool hit(vec3 o, vec3 d, float R, out float a, out float b){
  float B = dot(o,d); vec3 q = o-B*d; float D = R*R-dot(q,q);
  if(D < 0.0) return false;
  D = sqrt(D); a = -B-D; b = -B+D; return true;
}
vec3 scatter(vec3 o, vec3 d, float t0, float t1, float jit, out vec3 T){
  float mu = dot(d,uSun), dt = (t1-t0)/float(STEPS);
  float pr = .0596831*(1.0+mu*mu), g2 = uG*uG;
  float pm = .1193662*((1.0-g2)*(1.0+mu*mu))/((2.0+g2)*pow(max(1.0+g2-2.0*uG*mu, 1e-4), 1.5));
  vec3 L = vec3(0), od = vec3(0);
  for(int i=0;i<STEPS;i++){
    vec3 p = o+d*(t0+dt*(float(i)+jit));
    float h = max(length(p)-1.0, 0.0), dr = exp(-h/uHr)*dt, dm = exp(-h/uHm)*dt;
    vec3 e = (uBr+uAbs)*dr+(uBm+uMs)*dm;
    vec3 s = exp(-min(od+e*.5+sunOD(p), 60.0));
    vec3 soft = exp(-min(od+e*.5, 60.0))*exp(-min(sunOD(p)*.28, 60.0))*.045;   // aproxima la dispersión múltiple
    L += s*(uBr*dr*pr+uBm*dm*pm) + soft*(uBr*dr+uBm*dm);
    od += e;
  }
  T = exp(-min(od, 60.0));
  return L*eclipse(o+d*(t0+t1)*.5);
}`

export const bodyVert = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP;
void main(){
  vP = position*SHELL;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(vP, 1.0);
  #include <logdepthbuf_vertex>
}`

export const shellFrag = /* glsl */ `
precision highp float;
#include <logdepthbuf_pars_fragment>
varying vec3 vP;
uniform vec3 uCam; uniform float uE;
${TONE}${SHADOW}${ATMOS}
void main(){
  #include <logdepthbuf_fragment>
  vec3 d = vP-uCam; float L = length(d); d /= L;
  float a, b, ga, gb;
  if(!hit(vP, d, 1.0+uTop, a, b)) discard;
  a = max(a, -L);
  if(hit(vP, d, 1.0, ga, gb) && ga > -L) b = min(b, ga);
  if(b <= a) discard;
  vec3 T, c = scatter(vP, d, a, b, .5, T)*uE;
  gl_FragColor = vec4(tone(c), 1.0-dot(T, vec3(.3333)));
}`

export const surfaceFrag = /* glsl */ `
precision highp float;
#include <logdepthbuf_pars_fragment>
varying vec3 vP;
uniform vec3 uCam, uTint, uMsAmb; uniform float uE, uFlat, uAmb, uRed;
uniform sampler2D tMap;
#ifdef RELIEF
uniform sampler2D tRelief; uniform float uSlope;
#endif
#ifdef EARTH
uniform sampler2D tNight, tClouds; uniform float uCloudRot;
#endif
#ifdef RING
uniform sampler2D tRing; uniform vec2 uRing;
#endif
#ifdef GAS
uniform float uFlowA, uFlowB, uFlowMix;
#endif
${TONE}${NOISE}${SHADOW}
#ifdef ATMOS
${ATMOS}
#endif
const float PI = 3.14159265359;
vec2 toUV(vec3 p){ return vec2(atan(-p.z,p.x)/(2.0*PI)+.5, .5-asin(clamp(p.y,-1.0,1.0))/PI); }
vec2 gx, gy;
void grads(vec2 uv){ gx=dFdx(uv); gy=dFdy(uv); gx.x-=floor(gx.x+.5); gy.x-=floor(gy.x+.5); }
vec4 tex(sampler2D s, vec2 uv){ return textureGrad(s, uv, gx, gy); }

#if WIND == 1        // Júpiter: chorros zonales medidos por Cassini, forma aproximada (m/s)
float wind(float l){
  return 95.*exp(-l*l/64.)+140.*exp(-pow((l-23.7)/2.,2.))-25.*exp(-pow((l-17.)/3.,2.))
    -55.*exp(-pow((l+17.)/2.5,2.))+45.*exp(-pow((l+26.)/2.5,2.))+25.*cos(l*.5)*smoothstep(28.,36.,abs(l));
}
#elif WIND == 2      // Saturno
float wind(float l){ return 380.*exp(-l*l/200.)+60.*cos(l*.35)*smoothstep(22.,34.,abs(l)); }
#elif WIND == 3      // Urano y Neptuno: ecuador retrógrado, latitudes medias progradas
float wind(float l){ return mix(-320., 180., smoothstep(0.,1.,abs(l)/62.))*smoothstep(90.,70.,abs(l)); }
#elif WIND == 4      // Venus: superrotación de las nubes altas
float wind(float l){ return -100.*cos(radians(l)); }
#endif
#ifdef GAS
vec3 gasSample(vec3 p, vec2 uv, float t){
  float lat = 90.0-uv.y*180.0;
  float shift = wind(lat)*t;            // t llega en segundos/(circunferencia en m)
  #if WIND == 1                         // Gran Mancha Roja: se conserva y gira en sentido antihorario
  vec2 c = vec2((uv.x-.3655)*2.0, uv.y-.6095); float g = exp(-dot(c/vec2(.034,.020),c/vec2(.034,.020))*.45);
  shift *= 1.0-min(g*1.6,1.0);
  float an = -t*3.2e3*g; c = mat2(cos(an),-sin(an)*1.6,sin(an)/1.6,cos(an))*c;
  uv = mix(uv, vec2(.3655+c.x*.5, .6095+c.y), g);
  #endif
  uv.x -= shift/max(cos(radians(lat)), .15);
  return tex(tMap, uv).rgb;
}
#endif

// Detalle procedural: rellena las escalas más finas que la textura al acercarse.
vec4 detail(vec3 p, float fp){
  vec4 n = vec4(0);
  float f = DETAIL_F, a = 1.0;
  for(int i=0;i<OCT;i++){
    float w = smoothstep(.55, .12, f*fp); if(w <= 0.0) break;
    vec4 v = noised(p*f);
    #ifdef CRATER
    vec3 c = p*f*.55, id = floor(c), best = vec3(0); float m = 9.0;
    for(int k=0;k<8;k++){ vec3 o = vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 q = floor(c-.5)+o; vec3 h = hash3(q+31.0); vec3 r = c-(q+.25+.5*h); float s = length(r)/(.18+.3*h.x*h.x); if(s<m){ m=s; best=r; } }
    float rim = m<1.0 ? (m*m*2.0-1.0) : exp(-(m-1.0)*3.5);
    float dr = m<1.0 ? 4.0*m : -3.5*exp(-(m-1.0)*3.5);
    if(m<2.2){ v.x += rim*.35; v.yzw += normalize(best+1e-5)*dr*.55; }
    #endif
    n.x += a*w*v.x; n.yzw += w*v.yzw*a;
    f *= 2.17; a *= .72;
  }
  return n;
}

void main(){
  #include <logdepthbuf_fragment>
  vec3 d = vP-uCam; float L = length(d); d /= L;
  // Punto exacto sobre la esfera (la malla es solo una aproximación poligonal).
  float B = dot(vP,d); vec3 q = vP-B*d; float D = 1.0-dot(q,q);
  vec3 p = D>0.0 ? normalize(vP+d*(-B-sqrt(D))) : normalize(q);
  vec2 uv = toUV(p); grads(uv);
  float fp = max(length(dFdx(vP)), length(dFdy(vP)));
  vec3 sq = vec3(1.0, 1.0-uFlat, 1.0);
  vec3 N0 = normalize(p/sq), N = N0, V = normalize(-d*sq);

  #ifdef GAS
    float warpA = smoothstep(.02, .002, fp);
    vec4 nz = noised(vec3(p.x,p.y*5.0,p.z)*22.0)*warpA; vec4 nz2 = noised(vec3(p.x,p.y*4.0,p.z)*90.0+7.0)*smoothstep(.006,.0008,fp);
    vec2 uw = uv+vec2(nz.y, nz.w)*.00028+vec2(nz2.y, nz2.w*.6)*.00016;
    vec3 alb = mix(gasSample(p,uw,uFlowA), gasSample(p,uw,uFlowB), uFlowMix);
    alb *= 1.0+nz2.x*.10*smoothstep(.003,.0005,fp);
  #else
    vec3 alb = tex(tMap, uv).rgb;
  #endif
  alb *= uTint;
  #ifdef HAZE
  alb = mix(alb, uTint*vec3(.62,.42,.19), HAZE);
  #endif

  float water = 0.0;
  #ifdef RELIEF
    vec3 rl = tex(tRelief, uv).rgb;
    vec2 s = (rl.rg*2.0-1.0)*uSlope;
    #ifdef EARTH
      water = smoothstep(.35,.75,rl.b); s *= 1.0-water;
    #endif
    vec3 E = normalize(vec3(p.z,0.0,-p.x)+1e-6), No = normalize(vec3(-p.y*p.x, 1.0-p.y*p.y, -p.y*p.z)+1e-6);
    N = normalize(N0-s.x*E-s.y*No);
  #endif
  #ifdef ROCK
    vec4 dt = detail(p, fp);
    vec3 g = dt.yzw-dot(dt.yzw,N0)*N0;
    N = normalize(N-g*ROCK*(1.0-water));
    alb *= 1.0+dt.x*.22*(1.0-water);
  #endif

  float mu0 = dot(N,uSun), geo = dot(N0,uSun), mu = max(dot(N0,V), .02);
  float sh = eclipse(p*sq);
  #ifdef RING
  {
    float t = -p.y*sq.y/uSun.y; vec3 h = p*sq+uSun*t; float u = (length(h)-uRing.x)/(uRing.y-uRing.x);
    float lod = log2(max(fwidth(u)*4096.0, 1.0))+.5;
    if(t > 0.0 && u>0.0 && u<1.0) sh *= 1.0-.92*textureLod(tRing, vec2(u,.5), lod).a;
  }
  #endif
  vec3 sunC = vec3(1.0);
  float term = smoothstep(-uSunAng-.004, uSunAng+.004, geo);
  #ifdef ATMOS
    sunC = exp(-min(sunOD(p*1.00002)*ATM_LIGHT, 60.0)); term = smoothstep(-.12,.02,geo);
  #endif
  vec3 light = sunC*sh*term*uE;
  vec3 col;
  #ifdef EARTH
    vec3 land = alb*alb*.25+alb*.62;
    vec3 sea = vec3(.0026,.0088,.0185)+alb*.04;
    vec3 base = mix(land, sea, water);
    // Nubes a 8 km de altura, con paralaje y sombra proyectada
    float ca, cb; vec3 cp = p; if(hit(vP,d,1.00125,ca,cb)) cp = normalize(vP+d*max(ca,-L));
    float cr = cos(uCloudRot), sr = sin(uCloudRot); mat3 R = mat3(cr,0,-sr, 0,1,0, sr,0,cr);
    float cd = tex(tClouds, toUV(R*cp)).r;
    vec3 sp = normalize(p+uSun*.00125/max(geo,.12));
    float cs = tex(tClouds, toUV(R*sp)).r;
    vec4 cn = vec4(0); float near = smoothstep(.0012,.0002,fp);
    if(near>0.0){ cn = noised(cp*900.0)*.5+noised(cp*2300.0)*.3+noised(cp*6100.0)*.2; }
    cd = clamp(cd+cn.x*near*.9*smoothstep(.05,.4,cd), 0.0, 1.0);
    float cov = smoothstep(.03,.80,cd);
    vec3 H = normalize(V+uSun); float nh = max(dot(N0,H),0.0), al = .29;
    float fr = .02+.98*pow(1.0-max(dot(H,V),0.0),5.0);
    float spec = min(al*al*al*al/(PI*pow(nh*nh*(al*al*al*al-1.0)+1.0,2.0)), 60.0)*fr*.25/max(mu, .08);
    float cshade = 1.0-.72*smoothstep(.1,.9,cs);
    vec3 sky = vec3(.030,.062,.125)*smoothstep(-.12,.35,geo)*uE*sh;
    col = (base*light*max(mu0,0.0)+water*spec*light*smoothstep(0.0,.1,geo))*cshade + base*sky;
    vec3 cl = vec3(.86)*light*(max(geo,0.0)*.82+.10*smoothstep(-.02,.2,geo))*(1.0+cn.x*near*.5) + sky*.8;
    vec3 ny = tex(tNight, uv).rgb; ny = max(ny-.006, 0.0);
    col += ny*vec3(1.15,.88,.58)*1.15*smoothstep(.06,-.12,geo)*(1.0-cov*.85);
    col = mix(col, cl, cov);
    col += (base*.6+cov*.4)*uAmb;
  #else
    #ifdef GAS
      col = alb*light*pow(max(mu0,0.0), .92)*pow(mu, .18);
    #elif defined(ATMOS)
      col = alb*light*max(mu0,0.0) + alb*uMsAmb*smoothstep(-.12,.3,geo)*uE*sh;
    #else
      // Lommel-Seeliger + Lambert: el regolito casi no se oscurece hacia el borde
      float m0 = max(mu0,0.0); col = alb*light*mix(m0, 2.0*m0/(m0+mu), .62)*.8;
    #endif
    // Luz refractada por la atmósfera terrestre durante un eclipse lunar
    col += alb*vec3(.26,.058,.018)*uRed*max(geo,0.0)*(1.0-sh);
    col += alb*uAmb;
  #endif
  #ifdef ATMOS
    float a, b;
    if(hit(vP, d, 1.0+uTop, a, b)){
      a = max(a, -L); float ga, gb; float e = hit(vP, d, 1.0, ga, gb) ? ga : -B;
      vec3 T, I = scatter(vP, d, a, max(e,a), .5, T);
      col = col*T+I*uE;
    }
  #endif
  gl_FragColor = vec4(tone(col), 1.0);
}`

export const ringVert = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP;
void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
  #include <logdepthbuf_vertex>
}`

export const ringFrag = /* glsl */ `
precision highp float;
#include <logdepthbuf_pars_fragment>
varying vec3 vP;
uniform vec3 uCam; uniform float uE, uFlat, uGain; uniform sampler2D tRing; uniform vec2 uRing;
${TONE}${NOISE}${SHADOW}
void main(){
  #include <logdepthbuf_fragment>
  float r = length(vP.xz), u = (r-uRing.x)/(uRing.y-uRing.x);
  if(u<=0.0||u>=1.0) discard;
  float fw = fwidth(r);
  vec4 t = textureGrad(tRing, vec2(u,.5), vec2(fw/(uRing.y-uRing.x),0), vec2(0));
  // Estructura fina: miles de surcos concéntricos, visibles solo de cerca
  float n = 0.0, f = 900.0;
  for(int i=0;i<5;i++){ n += (noised(vec3(r*f,3.7,float(i))).x)*smoothstep(.6,.1,f*fw); f *= 3.1; }
  float a = clamp(t.a*(1.0+n*.28), 0.0, 1.0);
  vec3 V = normalize(uCam-vP);
  vec3 c = t.a>.004 ? t.rgb : vec3(0);
  float same = step(0.0, uSun.y*V.y), ph = dot(V,uSun);
  float tau = -log(max(1.0-a*.985, .004)), m0 = max(abs(uSun.y), .02), mv = max(abs(V.y), .02);
  float refl = (1.0-exp(-tau*(1.0/m0+1.0/mv)))*m0/(m0+mv);
  // Cara opuesta al Sol: solo llega la luz que se filtra entre las partículas
  float md = .55, k = 1.0/md-1.0/mv; float trans = abs(k)<1e-3 ? tau/mv*exp(-tau/mv) : (exp(-tau/mv)-exp(-tau/md))/(k*mv);
  trans = abs(trans)*smoothstep(0.0,.12,abs(uSun.y))+.05*a;
  float phase = mix(.55+1.15*pow(.5+.5*ph,3.0), .35+1.5*pow(.5-.5*ph,6.0), 1.0-same);
  float I = mix(trans*.42, refl*1.25+.05*a, same)*phase;
  vec3 s = vP; s.y = 0.0;
  // Sombra del planeta (achatado) sobre los anillos
  vec3 sq = vec3(1.0,1.0/(1.0-uFlat),1.0), S = normalize(uSun*sq), P = s*sq;
  float bb = dot(P,S), dd = length(P-bb*S), pen = uSunAng*abs(bb)+fw*.5+1e-4;
  float sh = bb<0.0 ? smoothstep(1.0-pen, 1.0+pen, dd) : 1.0;
  vec3 col = c*uGain*I*uE*sh*eclipse(vP)+c*a*.004;
  float cover = 1.0-exp(-tau/max(mv,.12)*.8);
  gl_FragColor = vec4(tone(col), clamp(max(cover,a*.6), 0.0, 1.0));
}`

export const sunFrag = /* glsl */ `
precision highp float;
#include <logdepthbuf_pars_fragment>
varying vec3 vP;
uniform vec3 uCam, uTint; uniform sampler2D tMap; uniform float uTime;
${TONE}${NOISE}
void main(){
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vP-uCam), p = normalize(vP);
  float mu = max(dot(p,-d), 0.0), fp = max(length(dFdx(vP)),length(dFdy(vP)));
  vec2 uv = vec2(atan(-p.z,p.x)/6.2831853+.5, .5-asin(clamp(p.y,-1.,1.))/3.14159265);
  vec2 gx=dFdx(uv), gy=dFdy(uv); gx.x-=floor(gx.x+.5); gy.x-=floor(gy.x+.5);
  float m = textureGrad(tMap, uv, gx, gy).r;
  float g = 0.0, f = 40.0, a = .5;
  for(int i=0;i<6;i++){ float w = smoothstep(.6,.12,f*fp); if(w<=0.0) break;
    vec3 q = p*f+vec3(0,uTime*.12*float(i+1),uTime*.05); g += a*w*(1.0-2.2*abs(noised(q).x)); f*=2.3; a*=.72; }
  float sn = noised(p*3.1+4.0).x*.8+noised(p*17.0).x*.30+noised(p*46.0).x*.06; float spot = smoothstep(.385,.41,sn)*.45+smoothstep(.43,.45,sn)*.55; spot *= 1.0*smoothstep(.62,.35,abs(p.y))*smoothstep(.03,.12,abs(p.y));
  // Oscurecimiento del limbo en R, G, B (ley cuadrática)
  float k = 1.0-mu; vec3 limb = 1.0-vec3(.42,.58,.74)*k-vec3(.18,.18,.14)*k*k;
  vec3 c = vec3(1.0,.86,.66)*limb*(.60+.62*m+.75*g)*(1.0-.82*spot);
  gl_FragColor = vec4(tone(c*c*.72*uTint), 1.0);
}`

/** Resplandor del Sol: función de dispersión de punto en tamaño angular constante + corona cercana. */
export const glareVert = /* glsl */ `
uniform float uSize; varying vec2 vQ;
void main(){
  vQ = position.xy*2.0;
  vec4 c = modelViewMatrix*vec4(0,0,0,1);
  float dist = length(c.xyz);
  vec3 f = c.xyz/dist, r = normalize(cross(f, vec3(0,1,0))), u = cross(r, f);
  vec3 q = f + (r*vQ.x+u*vQ.y)*uSize;
  gl_Position = projectionMatrix*vec4(q*100.0, 1.0);
}`
export const glareFrag = /* glsl */ `
precision highp float;
varying vec2 vQ; uniform float uSize, uAng, uVis, uPow, uTime; uniform vec3 uTint;
${NOISE}
void main(){
  float r = length(vQ); if(r>1.0) discard;
  float th = r*uSize, x = max(th-uAng, 0.0), edge = pow(1.0-r, 2.0);
  float big = smoothstep(.004,.09,uAng);
  float core = 1.0*exp(-x*x/(2.0*pow(.0045+uAng*.02,2.0)));
  float halo = .0105/(x+.012)+.0016/(x*x*9.0+.004)*.12;
  halo *= mix(1.0, smoothstep(uAng*.995, uAng*1.05, th), big);            // no vela la superficie al estar cerca
  float an = atan(vQ.y,vQ.x);
  float rays = pow(abs(cos(an*3.0+.35)), 90.0)*.05*exp(-x*7.0)+pow(abs(cos(an*3.0+.35)), 700.0)*.18*exp(-x*4.5);
  float streams = big*smoothstep(uAng*.995, uAng*1.03, th)*exp(-x/(uAng*.55+1e-4))*(.32+.5*noised(vec3(cos(an)*2.6,sin(an)*2.6,uTime*.02+x/uAng*.35)).x);
  float I = (core*(1.0-big)+halo*mix(.55,.16,big)+rays*(1.0-big)+streams)*edge*uPow;
  vec3 c = mix(vec3(1.0,.90,.76), vec3(1.0,.97,.92), exp(-x*30.0))*I*uVis*uTint;
  gl_FragColor = vec4(1.0-exp(-c*1.5), 1.0);
}`

/** Estrellas y planetas lejanos comparten la misma escala de magnitudes. */
export const starVert = /* glsl */ `
#include <common>
attribute float mag; attribute vec3 color; uniform float uPx, uGain, uFar; varying vec3 vC; varying float vS;
void main(){
  vec4 mv = modelViewMatrix*vec4(position,1.0);
  gl_Position = projectionMatrix*mv;
  float f = pow(10.0,-.4*(mag-1.0))*uGain;
  float s = 1.7+2.0*pow(f,.30); s = min(s, 7.5);
  gl_PointSize = s*uPx*2.0; vS = s;
  vC = color*min(2.6*pow(f,.38), 3.0);
  if(mag>90.0) gl_Position = vec4(2,2,2,1);
}`
export const starFrag = /* glsl */ `
precision highp float; varying vec3 vC; varying float vS;
void main(){
  vec2 q = gl_PointCoord*2.0-1.0; float r = dot(q,q); if(r>1.0) discard;
  float I = exp(-r*7.5)+.10*exp(-r*2.2)*smoothstep(3.0,7.0,vS);
  gl_FragColor = vec4(vC*I*(1.0-r), 1.0);
  #ifdef FARDEPTH
  gl_FragDepth = 1.0;
  #endif
}`

export const skyVert = /* glsl */ `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`
export const skyFrag = /* glsl */ `
precision highp float; varying vec3 vD; uniform sampler2D tMap; uniform float uGain;
void main(){
  vec3 p = normalize(vD);                                   // marco ecuatorial J2000, eje z al polo norte
  vec2 uv = vec2(.5-atan(p.y,p.x)/6.2831853, .5-asin(clamp(p.z,-1.,1.))/3.14159265);
  vec2 gx=dFdx(uv), gy=dFdy(uv); gx.x-=floor(gx.x+.5); gy.x-=floor(gy.x+.5);
  vec3 c = textureGrad(tMap, uv, gx, gy).rgb; c *= c; float l = dot(c, vec3(.3333));
  c *= smoothstep(.012, .16, l)*(.35+.9*l);                 // el cielo entre estrellas queda negro
  gl_FragColor = vec4(pow(c*uGain, vec3(1.0/2.2)), 1.0);
  gl_FragDepth = 1.0;
}`

/** Cada punto es un asteroide real: la GPU resuelve la ecuación de Kepler con sus elementos orbitales. */
export const beltVert = /* glsl */ `
attribute vec4 el; attribute vec3 el2;     // (a, e, i, nodo) y (argumento, anomalía media J2000, H)
uniform float uDays, uPx, uGain; uniform vec3 uShip; varying float vA;
void main(){
  float a = el.x, e = el.y, M = mod(el2.y+uDays*.01720209895/(a*sqrt(a)), 6.28318530718);
  float E = M+e*sin(M);
  for(int i=0;i<5;i++) E -= (E-e*sin(E)-M)/(1.0-e*cos(E));
  float x = a*(cos(E)-e), y = a*sqrt(1.0-e*e)*sin(E);
  float cw=cos(el2.x),sw=sin(el2.x),cn=cos(el.w),sn=sin(el.w),ci=cos(el.z),si=sin(el.z);
  vec3 p = vec3((cn*cw-sn*sw*ci)*x+(-cn*sw-sn*cw*ci)*y, (sn*cw+cn*sw*ci)*x+(-sn*sw+cn*cw*ci)*y, sw*si*x+cw*si*y);
  vec3 rel = vec3(p.x,p.z,-p.y)-uShip;                      // unidades astronómicas
  gl_Position = projectionMatrix*modelViewMatrix*vec4(rel*1.495978707e11, 1.0);
  float d = length(rel);
  float s = exp2((9.0-el2.z)*.42)*clamp(1.6/(d+.25), .25, 3.0);
  gl_PointSize = clamp(1.1+s*.9, 1.1, 3.4)*uPx; vA = clamp(.16+s*.35, .10, .85)*uGain;
}`
export const beltFrag = /* glsl */ `
precision highp float; varying float vA;
void main(){ vec2 q = gl_PointCoord*2.0-1.0; float r = dot(q,q); if(r>1.0) discard; gl_FragColor = vec4(vec3(.86,.78,.68)*vA*(1.0-r*.7), 1.0); }`
