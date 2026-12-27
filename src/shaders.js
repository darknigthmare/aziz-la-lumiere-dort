/* Programmes GLSL ES 3.00 d'AZIZ. Repère : x,y = carte, z = hauteur, unités = cases. */
(function (root, factory) {
  const shaders = factory();
  if (typeof module === 'object' && module.exports) module.exports = shaders;
  root.AZIZ_SHADERS = shaders;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DArray;
#define PI 3.14159265
#define sat(x) clamp(x,0.,1.)
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
`;

  const FULLSCREEN = `#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

  /* Ciel : panorama (azimut, racine de l'élévation) + lune, étoiles et éclairs à pleine résolution. */
  const SKY = `
uniform sampler2D uSkyA,uSkyB; uniform float uSkyMix; uniform vec3 uMoonDir,uSunDir; uniform vec4 uBolt; uniform float uDust,uTime;
uniform vec3 uMoonColor;
vec2 skyUv(vec3 d){ return vec2(fract(atan(d.y,d.x)/(2.*PI)), sqrt(sat(asin(clamp(d.z,0.,1.))/(PI*.5)))); }
vec4 skyMap(vec3 d){ vec2 u=skyUv(d); return mix(textureLod(uSkyA,u,0.),textureLod(uSkyB,u,0.),uSkyMix); }
vec3 skyColor(vec3 d,float detail){
  vec4 s=skyMap(d); vec3 c=s.rgb; float clear=s.a;
  float md=acos(clamp(dot(d,uMoonDir),-1.,1.));
  if(detail>.5){
    vec3 q=d*170.; vec3 id=floor(q); vec3 r=h33(id); float star=step(.965,r.x)*smoothstep(.32,.0,length(fract(q)-.5-(r-.5)*.5));
    float night=smoothstep(.02,-.16,uSunDir.z);
    c+=clear*clear*star*night*(.10+r.y*r.y*r.y*1.6)*mix(vec3(.7,.8,1.),vec3(1.,.85,.65),r.z)*(.75+.25*sin(uTime*(2.+r.z*4.)+r.y*40.))*(1.-uDust*.8)*smoothstep(.0,.12,d.z);
    float R=.034; if(md<R){ vec3 t=normalize(cross(uMoonDir,vec3(0,0,1))),b=cross(t,uMoonDir); vec2 m=vec2(dot(d,t),dot(d,b))/R;
      float mare=0.; mare+=smoothstep(.45,.1,length(m-vec2(-.3,.35)))+smoothstep(.35,.1,length(m-vec2(.25,.3)))*.9+smoothstep(.4,.05,length(m-vec2(-.45,-.1)))*.8+smoothstep(.2,.05,length(m-vec2(.5,.05)))*.8;
      mare+=(h21(floor(m*24.))-.5)*.12; float limb=sqrt(max(0.,1.-dot(m,m)));
      c+=clear*uMoonColor*3.*(1.-.55*sat(mare))*(.55+.45*limb)*smoothstep(1.,.92,length(m)); }
  }
  c+=uMoonColor*clear*(.05*exp(-md*14.)+.012*exp(-md*4.));
  if(uBolt.x>.001){ float az=atan(d.y,d.x),da=abs(atan(sin(az-uBolt.y),cos(az-uBolt.y))); float el=asin(clamp(d.z,0.,1.));
    float glow=exp(-(da*da*3.+el*el*1.2)); c+=vec3(.62,.70,1.)*uBolt.x*(glow*(1.1-clear)*1.6+.05);
    if(detail>.5){ float k=el*26.; float j=(h11(floor(k)+uBolt.z)*(1.-fract(k))+h11(floor(k)+1.+uBolt.z)*fract(k)-.5)*.16+(h11(floor(k*4.)+uBolt.z)-.5)*.025;
      float dd=atan(sin(az-uBolt.y-j),cos(az-uBolt.y-j)); c+=vec3(.8,.86,1.)*uBolt.x*uBolt.x*step(el,.75)*(.00001/(dd*dd+.0000025)); } }
  return c; }
`;

  /* Tracé exact du temple : grille (DDA), sol, plafond percé et épaisseur de la voûte. */
  const WORLD = `
#define WH 1.2
#define RZ 1.55
uniform vec3 uCam; uniform vec2 uFwd; uniform vec4 uView; uniform ivec2 uGrid; uniform sampler2D uMap,uRoof; uniform float uRoofOpen; uniform vec2 uJitter; uniform sampler2D uPool;
#define WL -.05 // surface de l'eau, marche puis fond du bassin
#define STEP -.16
#define BED -.36
vec3 camRay(vec2 frag,vec2 res){ vec2 px=vec2(frag.x,res.y-frag.y)+uJitter; vec2 s=(px*uView.xy/res-vec2(uView.x*.5,uView.w))/uView.z; return vec3(uFwd+vec2(-uFwd.y,uFwd.x)*s.x,-s.y); }
bool wallAt(ivec2 c){ if(c.x<0||c.y<0||c.x>=uGrid.x||c.y>=uGrid.y) return true; return texelFetch(uMap,c,0).r>.75; }
float poolAt(vec2 p){ return (textureLod(uPool,p/vec2(uGrid),0.).r-.5)*2.; }
vec2 poolGrad(vec2 p){ vec2 e=vec2(.07,0.); return vec2(poolAt(p+e.xy)-poolAt(p-e.xy),poolAt(p+e.yx)-poolAt(p-e.yx))+1e-5; }
vec2 roofAt(vec2 p){ return textureLod(uRoof,p/vec2(uGrid),0.).rg; }
float openAt(vec2 p){ return smoothstep(.485,.515,roofAt(p).r*uRoofOpen); }
struct Hit{ float t; int k; vec3 n; };
// k : 0 ciel, 1 mur, 2 sol, 3 plafond, 4 tranche de la voûte, 5 colonne
// Colonne papyriforme : base, fût, liens, chapiteau évasé et abaque.
float profile(float z){ float r=.345-.06*z; r=mix(r,.465,pow(smoothstep(.84,1.09,z),1.8)); r=mix(z<.09?.455:.415,r,smoothstep(.12,.17,z)); if(z>1.10) r=.40; if(z>.74&&z<.85) r+=.016*abs(sin(z*86.)); return r; }
bool column(vec3 o,vec3 d,ivec2 c,float tv,inout Hit h){ vec3 q=o-vec3(vec2(c)+.5,0.); float a=dot(d.xy,d.xy)+1e-9,b=dot(q.xy,d.xy),e=b*b-a*(dot(q.xy,q.xy)-.2209); if(e<0.) return false; e=sqrt(e); float t=max(0.,(-b-e)/a),end=min((-b+e)/a,tv),k=.8/length(d);
#ifdef LITE // rebonds diffus : un cylindre suffit
  if(t>end) return false; h.t=t; h.k=5; h.n=vec3(normalize(q.xy+d.xy*t),0.); return true;
#endif
  for(int i=0;i<18;i++){ vec3 p=q+d*t; float l=length(p.xy),g=l-profile(clamp(p.z,0.,WH)); if(g<.002){ h.t=t; h.k=5; float s=(profile(p.z+.012)-profile(p.z-.012))/.024; h.n=normalize(vec3(p.xy/l,-clamp(s,-2.5,2.5))); return true; } t+=max(g*k,.0015); if(t>end) return false; } return false; }
Hit trace(vec3 o,vec3 d){
  Hit h; h.t=60.; h.k=1; h.n=vec3(0,0,1);
  float tf=d.z<-1e-5?-o.z/d.z:1e9, tc=d.z>1e-5?(WH-o.z)/d.z:1e9, tv=min(tf,tc);
  ivec2 c=ivec2(floor(o.xy)),s=ivec2(d.x>0.?1:-1,d.y>0.?1:-1); vec2 inv=1./(abs(d.xy)+1e-7);
  vec2 sd=vec2(d.x>0.?float(c.x)+1.-o.x:o.x-float(c.x), d.y>0.?float(c.y)+1.-o.y:o.y-float(c.y))*inv;
  for(int i=0;i<60;i++){ bool ax=sd.x<sd.y; float t=ax?sd.x:sd.y; if(t>=tv) break;
    if(ax){ c.x+=s.x; sd.x+=inv.x; } else { c.y+=s.y; sd.y+=inv.y; }
    float cell=(c.x<0||c.y<0||c.x>=uGrid.x||c.y>=uGrid.y)?1.:texelFetch(uMap,c,0).r; if(cell>.4&&cell<.75&&column(o,d,c,tv,h)) return h;
    if(cell>.75){ h.t=t; h.k=1; h.n=ax?vec3(-float(s.x),0,0):vec3(0,-float(s.y),0); return h; } }
  if(tf<tc){ h.t=tf; h.k=2; h.n=vec3(0,0,1); return h; }
  vec2 p=o.xy+d.xy*tc; h.t=tc; h.k=3; h.n=vec3(0,0,-1);
  if(roofAt(p).r*uRoofOpen<.5) return h;
  // Pas guidé par la distance au bord, pour ne manquer aucune saillie rasante.
  float tr=(RZ-o.z)/d.z,a=tc,t=tc,k=1./max(length(d.xy),1e-3);
  for(int i=0;i<28&&a<tr;i++){ t=min(tr,a+max(.012,(roofAt(o.xy+d.xy*a).r*uRoofOpen-.5)*.8)*k); vec2 q=o.xy+d.xy*t;
    if(roofAt(q).r*uRoofOpen<.5){ float b=t; for(int j=0;j<4;j++){ float m=(a+b)*.5; if(roofAt(o.xy+d.xy*m).r*uRoofOpen<.5) b=m; else a=m; }
      q=o.xy+d.xy*b; vec2 e=vec2(.09,0.); vec2 g=vec2(roofAt(q+e.xy).r-roofAt(q-e.xy).r,roofAt(q+e.yx).r-roofAt(q-e.yx).r);
      h.t=b; h.k=4; h.n=normalize(vec3(g+1e-5,-.12)); return h; }
    a=t; }
  h.t=1e4; h.k=0; return h; }
// Le sol touché au-dessus d'un bassin est remplacé par sa rive, sa marche ou son fond.
void basin(vec3 o,vec3 d,inout Hit h){ float k=1./max(length(d.xy),1e-3),t=h.t; for(int s=0;s<2;s++){ float inset=s==0?0.:.26,end=((s==0?STEP:BED)-o.z)/d.z; 
    for(int i=0;i<20&&t<end;i++){ float f=poolAt(o.xy+d.xy*t)-inset; if(f<.004&&i>0){ h.t=t; h.k=1; h.n=vec3(normalize(poolGrad(o.xy+d.xy*t)),0.); return; } t+=max(f,.012)*k; }
    t=end; h.t=t; h.k=2; h.n=vec3(0,0,1); if(s==0&&poolAt(o.xy+d.xy*t)<.26) return; } }
`;

  /* Lumières directes, ombres d'objets et éclairage indirect mis en cache. */
  const LIGHT = `
uniform sampler2D uGi0,uGi1; uniform vec4 uLamp,uProj,uProjTint; uniform vec3 uAim,uLampPos,uProjPos; uniform float uFlash,uMoonT; uniform vec4 uOcc[10]; uniform int uOccN; uniform vec4 uGlow[8]; uniform vec3 uGlowColor[8]; uniform int uGlowN; uniform vec4 uRayA[10],uRayB[10]; uniform int uRayN;
float cone(vec3 l,float inner,float outer){ return smoothstep(cos(outer),cos(inner),dot(-l,uAim)); }
// Cœur = zone efficace (Mechanics.LAMP, PROJECTOR_MODES) ; au-delà, un halo huit fois plus faible.
float spot(vec3 l,float d,float a,float range){ return (cone(l,a*.76,a)+.12*cone(l,a,a*1.5))*sat(1.-d/(range+.4)); }
vec3 lampAt(vec3 p,out vec3 l){ vec3 v=uLampPos-p; float d=length(v); l=v/max(d,1e-3); if(uLamp.x<=0.) return vec3(0); float c=spot(l,d,uLamp.y,uLamp.z); float ring=1.+.10*cos(acos(clamp(dot(-l,uAim),-1.,1.))*46.);
  return vec3(1.,.60,.27)*uLamp.x*(c*ring*2.9+.05*sat(1.-d/uLamp.z))/(1.5+d*d*.42); }
vec3 projAt(vec3 p,out vec3 l){ vec3 v=uProjPos-p; float d=length(v); l=v/max(d,1e-3); if(uProj.x<=0.) return vec3(0); return uProjTint.rgb*uProj.x*spot(l,d,uProj.y,uProj.z)*1.3/(1.5+d*d*.12); }
float moonAt(vec3 p){ if(uRoofOpen<=.5) return 0.; vec2 s=uMoonDir.xy/max(uMoonDir.z,.05); vec2 a=p.xy+s*(WH-p.z); float v=1.; if(p.z<WH) v=openAt(a); if(v<=0.) return 0.; v*=openAt(p.xy+s*(RZ-p.z)); if(v<=0.) return 0.;
  for(int i=1;i<5;i++) if(p.z<WH&&wallAt(ivec2(floor(mix(p.xy,a,float(i)/5.))))) return 0.; return v; }
#ifndef SPIN
#define SPIN (h21(gl_FragCoord.xy+uJitter*61.)*6.2832)
#endif
// Cartes d'ombre : profondeur des objets vue de la lampe (0) et du projecteur (1). La pénombre s'élargit avec la distance au bloqueur.
uniform sampler2D uShadowLamp,uShadowProj; uniform vec4 uShadowView; uniform int uOccMap; // focales, pente, taille (0 : sans carte) ; occulteurs présents dans les cartes
float shadowDepth(int s,vec2 u){ return s==0?texelFetch(uShadowLamp,ivec2(u*uShadowView.w),0).r:texelFetch(uShadowProj,ivec2(u*uShadowView.w),0).r; }
float mapped(vec3 p,int s,int taps){ if(uShadowView.w<1.) return 1.; vec3 v=p-(s==0?uLampPos:uProjPos); float z=dot(v.xy,uFwd),F=s==0?uShadowView.x:uShadowView.y; if(z<.05) return 1.;
  vec2 u=vec2(dot(v.xy,vec2(-uFwd.y,uFwd.x)),v.z-uShadowView.z*z)/z*F+.5; if(any(lessThan(u,vec2(.03)))||any(greaterThan(u,vec2(.97)))) return 1.; float ref=z-.014-z*.004; if(taps==1) return step(ref,shadowDepth(s,u));
  float a=SPIN,near=0.,n=0.,size=(s==0?.030:.045)*F; for(int i=0;i<4;i++){ float w=a+float(i)*1.5708,d=shadowDepth(s,clamp(u+vec2(cos(w),sin(w))*min(size/z*1.6,.025),.0,.999)); if(d<ref){ near+=d; n++; } } if(n<.5) return step(ref,shadowDepth(s,u));
  near/=n; float r=clamp(size*(z-near)/(near*z),1./uShadowView.w,.028),o=0.; for(int i=0;i<taps;i++){ float f=float(i),w=a+f*2.39996; o+=step(ref,shadowDepth(s,clamp(u+vec2(cos(w),sin(w))*r*sqrt((f+.5)/float(taps)),.0,.999))); } return o/float(taps); }
float occlusion(vec3 p,vec3 L){ float s=1.; vec2 e=L.xy-p.xy; float ee=max(dot(e,e),1e-4);
  for(int i=0;i<uOccN;i++){ if((uOccMap>>i&1)==1) continue; vec4 o=uOcc[i]; float k=dot(o.xy-p.xy,e)/ee; if(k<.03||k>.97) continue; float r=o.z*(1.+k*.6); float d=length(p.xy+e*k-o.xy); if(d>r*1.35) continue;
    float z=mix(p.z,L.z,k); s*=1.-(1.-smoothstep(r*.55,r*1.3,d))*(1.-smoothstep(o.w*.85,o.w*1.12,z)); } return s; }
vec3 giAt(vec3 p,vec3 n){ vec2 u=(p.xy+n.xy*.17)/vec2(uGrid); vec4 a=textureLod(uGi0,u,0.); vec3 e=a.rgb/max(a.a,.08); vec3 dir=textureLod(uGi1,u,0.).xyz/max(dot(a.rgb,vec3(.3,.55,.15)),1e-4); return e*max(.18,.8+dot(dir,n)*1.25); }
float ggx(float nh,float r){ float a=r*r; a*=a; float d=nh*nh*(a-1.)+1.; return a/(PI*d*d+1e-5); }
vec3 lit(vec3 alb,float rough,float metal,vec3 n,vec3 v,vec3 l,vec3 c){ float nl=sat(dot(n,l)); if(nl<=0.) return vec3(0); vec3 h=normalize(l+v); float nh=sat(dot(n,h)),vh=sat(dot(v,h)); vec3 f0=mix(vec3(.04),alb,metal);
  vec3 f=f0+(1.-f0)*pow(1.-vh,5.); float k=(rough+1.)*(rough+1.)*.125,nv=sat(dot(n,v))+.02; float g=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.); return c*nl*(alb*(1.-metal)*(1.-f)+f*min(ggx(nh,max(rough,.12))*g,24.)); }
vec3 direct(vec3 p,vec3 alb,float rough,float metal,vec3 n,vec3 v,bool shadow){
  vec3 l,c,o=vec3(0); c=lampAt(p,l); if(c.r>.002){ if(shadow) c*=occlusion(p,uLampPos)*mapped(p,0,8); o+=lit(alb,rough,metal,n,v,l,c); }
  c=projAt(p,l); if(c.r>.002){ if(shadow) c*=mix(uShadowView.w<1.?.35:.16,1.,occlusion(p,uProjPos)*mapped(p,1,8)); o+=lit(alb,rough,metal,n,v,l,c); }
  float m=moonAt(p+n*.01); if(m>0.) o+=lit(alb,rough,metal,n,v,uMoonDir,uMoonColor*m*uMoonT*.95);
  if(uBolt.x>.001&&m>0.) o+=alb*vec3(.6,.7,1.)*uBolt.x*m*2.;
  if(uFlash>0.){ vec3 q=uCam-p; float d=length(q); o+=lit(alb,rough,metal,n,v,q/d,vec3(1.,.95,.85)*uFlash*16./(1.+d*d*.5)); }
  // Rayon d'Aziz : éclaire ce qu'il frôle ; une face tournée ailleurs reste noire, donc rien ne traverse un mur.
  for(int i=0;i<uRayN;i++){ vec3 a=uRayA[i].xyz,e=uRayB[i].xyz-a,q=a+e*sat(dot(p-a,e)/dot(e,e))-p; float d2=dot(q,q); if(d2<2.6) o+=alb*vec3(1.,.70,.34)*uRayA[i].w*sat(dot(n,q)/sqrt(d2+1e-4)*.8+.2)*sat(1.-d2/2.6)*.62/(d2*2.2+.10); }
  for(int i=0;i<uGlowN;i++){ vec3 q=uGlow[i].xyz-p; float d2=dot(q,q); if(d2<uGlow[i].w) o+=alb*uGlowColor[i]*sat(dot(n,q)/sqrt(d2)*.7+.3)*sat(1.-d2/uGlow[i].w)/(d2*6.+.25); }
  return o; }
`;

  /* Diffusion sous la surface : lumière qui contourne le bord, puis traverse vers l'œil à contre-jour. */
  const SUBSURFACE = `
float through(vec3 l,vec3 n,vec3 v){ return sat((dot(n,l)+.55)/1.55)*.22*(1.-sat(dot(n,l)))+pow(sat(dot(v,-normalize(l+n*.35))),3.)*.9; }
`;

  /* Matériaux diffusés en flux : tableau A = albédo + hauteur, tableau B = normale, rugosité, métal. */
  const MATERIAL = `
uniform sampler2DArray uMatA,uMatB; uniform float uWet,uRain,uSand,uPoolOn;
void frame(vec3 n,int k,out vec3 T,out vec3 B){ if(k==5){ T=normalize(vec3(-n.y,n.x,0)); B=cross(n,T); } else if(k==1){ T=vec3(-n.y,n.x,0); B=vec3(0,0,1); } else { T=vec3(1,0,0); B=vec3(0,1,0); } }
vec2 matUv(vec3 p,vec3 n,int k){ if(k==5){ vec2 q=fract(p.xy)-.5; return vec2(atan(q.y,q.x)/(2.*PI),p.z/WH); } return k==1?vec2(dot(p.xy,vec2(-n.y,n.x))*.5,p.z/WH):p.xy*.5; }
float layerOf(vec3 p,vec3 n,int k){ if(k==2) return 2.; if(k==3) return 3.; if(k>3) return 1.; return h21(floor((p.xy-n.xy*.5)*.5)+n.xy*3.)>.45?0.:1.; }
vec3 albedoLod(vec3 p,vec3 n,int k,float lod){ if(k==4) return vec3(.23,.17,.12); vec3 a=textureLod(uMatA,vec3(matUv(p,n,k),layerOf(p,n,k)),lod).rgb; return a*a; }
// Réponse simplifiée pour les rebonds et les reflets.
vec3 bounce(vec3 o,vec3 d,float lod){ Hit h=trace(o,d); if(h.k==0) return skyColor(normalize(d),0.); vec3 p=o+d*h.t; vec3 a=h.k==2&&poolAt(p.xy)>0.?vec3(.016,.030,.024):albedoLod(p,h.n,h.k,lod); return direct(p,a,.9,0.,h.n,-normalize(d),false)+a*giAt(p,h.n); }
`;

  /* Cache d'irradiance : rayons stochastiques, rebonds infinis par réinjection, accumulation temporelle. */
  const GI = `${HEAD}#define LITE
${SKY}${WORLD}${LIGHT}${MATERIAL}
uniform int uRays; uniform float uFrame,uGiBlend; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec2 p=gl_FragCoord.xy/4.; if(wallAt(ivec2(floor(p)))){ o0=vec4(0); o1=vec4(0); return; }
  // Régime établi : une sonde sur deux par image, en damier.
  ivec2 q=ivec2(gl_FragCoord.xy); vec4 a0=texelFetch(uGi0,q,0),a1=texelFetch(uGi1,q,0); if(uGiBlend<.2&&a0.a>.5&&((q.x+q.y+int(uFrame))&1)==0){ o0=a0; o1=a1; return; }
  vec3 e=vec3(0),dir=vec3(0); float seed=h21(gl_FragCoord.xy+fract(uFrame*.618)*91.);
  for(int i=0;i<uRays;i++){ float u=(float(i)+h11(seed*97.+float(i)))/float(uRays),a=2.*PI*(float(i)*.6180339+seed); float z=1.-2.*u,r=sqrt(max(0.,1.-z*z)); vec3 d=vec3(cos(a)*r,sin(a)*r,z);
    vec3 c=min(bounce(vec3(p,.55),d,5.),vec3(6.)); e+=c; dir+=d*dot(c,vec3(.3,.55,.15)); }
  e/=float(uRays); dir/=float(uRays); float b=a0.a<.5?1.:uGiBlend;
  o0=vec4(mix(a0.rgb,e,b),1.); o1=vec4(mix(a1.rgb,dir,b),1.); }`;

  const SCENE = `${HEAD}${SKY}${WORLD}${LIGHT}${MATERIAL}
uniform int uDetail; uniform vec2 uResolution; uniform float uContrast; layout(location=0) out vec4 oColor;
// Réseau de caustiques : réfracté au fond des bassins, réfléchi sur les murs et la voûte.
float caustic(vec2 p){ p=mod(p*4.4,2.*PI)-250.; vec2 q=p; float c=1.; for(int i=0;i<5;i++){ float t=uTime*.42*(1.-3.5/float(i+1)); q=p+vec2(cos(t-q.x)+sin(t+q.y),sin(t-q.y)+cos(t+q.x)); c+=1./length(vec2(p.x/(sin(q.x+t)*200.+1e-3),p.y/(cos(q.y+t)*200.+1e-3))); } c=1.17-pow(c*.2,1.4); return min(pow(abs(c),8.)*2.6,5.); }
bool shut(vec2 a,vec2 b){ for(int i=1;i<4;i++) if(wallAt(ivec2(floor(mix(a,b,float(i)/4.))))) return true; return false; }
vec3 mirrored(vec3 p,vec3 n,vec3 L,int source){ vec3 m=vec3(L.xy,2.*WL-L.z),l,q=mix(p,m,(p.z-WL)/(p.z-m.z)); if(poolAt(q.xy)<.02) return vec3(0); vec3 c=source==0?lampAt(q,l):projAt(q,l); if(c.g<.004||shut(q.xy,p.xy)) return vec3(0); vec3 v=q-p; float d=length(v); return c*caustic(q.xy)*sat(dot(n,v)/d)*(.10+.9*pow(1.-sat(l.z),5.))/(1.+d*d*.5); }
float dampness(vec2 p){ return textureLod(uMatA,vec3(p*.6,2.),2.).a-.5; }
float ripple(vec2 p,float t){ float s=0.; for(int i=0;i<2;i++){ vec2 q=p*(5.+float(i)*2.3)+float(i)*7.; vec2 c=floor(q); vec2 r=h22(c+floor(t*1.6+h21(c))*17.); float a=fract(t*1.6+h21(c)); float d=length(fract(q)-.25-r*.5); s+=sin(38.*(d-a*.42))*smoothstep(.09,0.,abs(d-a*.42))*(1.-a); } return s; }
void main(){ vec3 d=camRay(gl_FragCoord.xy,uResolution); Hit h=trace(uCam,d); vec3 rd=normalize(d);
  if(h.k==0){ oColor=vec4(skyColor(rd,1.),200.); gl_FragDepth=1.; return; }
  if(h.k==2&&poolAt((uCam+d*h.t).xy)>0.) basin(uCam,d,h);
  vec3 p=uCam+d*h.t,n=h.n,T,B; float pool=h.k==2||p.z<-.001?poolAt(p.xy):-1.; bool sunk=p.z<-.004; frame(n,h.k,T,B);
  vec3 dx=vec3(-uFwd.y,uFwd.x,0)*(uView.x/uResolution.x)/uView.z,dy=vec3(0,0,uView.y/uResolution.y)/uView.z; float dn=dot(d,n);
  vec3 px=h.t*(dx-d*dot(dx,n)/dn),py=h.t*(dy-d*dot(dy,n)/dn);
  vec2 k=h.k==1?vec2(.5,1./WH):h.k==5?vec2(.5,1./WH):vec2(.5); vec2 uv=matUv(p,n,h.k),gx=vec2(dot(px,T),dot(px,B))*k,gy=vec2(dot(py,T),dot(py,B))*k; float layer=layerOf(p,n,h.k);
  // LOD du relief : parallaxe proche, puis normales, puis mipmaps.
  float relief=sat(1.-h.t/5.5); 
  if(uDetail>0&&relief>0.&&h.k!=4){ int N=uDetail>1?14:8; vec2 st=vec2(dot(rd,T),dot(rd,B))*k/max(.22,-dot(rd,n))*.035*relief/float(N); float z=1.,hh=0.; for(int i=0;i<N;i++){ hh=textureGrad(uMatA,vec3(uv,layer),gx,gy).a; if(hh>=z) break; uv+=st; z-=1./float(N); } }
  vec4 A=textureGrad(uMatA,vec3(uv,layer),gx,gy),M=textureGrad(uMatB,vec3(uv,layer),gx,gy); vec3 alb=A.rgb*A.rgb; float rough=M.z,metal=M.w; vec2 nt=(M.xy*2.-1.);
  if(h.k==4){ vec2 q=vec2((p.x-p.y)*.7,p.z*.8); vec4 r1=textureLod(uMatA,vec3(q*.9,2.),1.),r2=textureLod(uMatA,vec3(q*2.7+.3,2.),1.); alb=mix(r1.rgb*r1.rgb,r2.rgb*r2.rgb,.5)*(.55+.9*r2.a); rough=.95; metal=0.; nt=(textureLod(uMatB,vec3(q*.9,2.),1.).xy*2.-1.)*1.2; }
  float ao=mix(.45,1.,A.a); float E=roofAt(p.xy+n.xy*.1).g*smoothstep(.5,1.,uRoofOpen),spec=0.; float wet=0.;
  if(h.k==5){ vec2 q=fract(p.xy)-.5; float an=atan(q.y,q.x),cap=smoothstep(.86,.92,p.z)*step(p.z,1.10); float shaft=step(.17,p.z)*step(p.z,.74); nt.x+=sin(an*16.)*.30*shaft*(1.-relief*.3);
    float leaf=abs(fract(an*8./(2.*PI))-.5)*2.,tip=smoothstep(.06,-.06,leaf-(1.09-p.z)*5.); vec3 paint=mix(vec3(.05,.16,.19),vec3(.34,.11,.05),tip); alb=mix(alb,paint*(.5+A.a),cap*.62*smoothstep(.25,.6,A.a)); alb=mix(alb,vec3(.46,.28,.08)*(.4+A.a),step(.74,p.z)*step(p.z,.85)*.6); ao*=mix(.5,1.,smoothstep(0.,.2,p.z))*mix(.55,1.,smoothstep(0.,.12,WH-p.z)); wet=uWet*E*.6; }
  else if(h.k==1){ ao*=sunk?.75:mix(.45,1.,smoothstep(0.,.22,p.z))*mix(.6,1.,smoothstep(0.,.2,WH-p.z)); wet=uWet*E*smoothstep(.1,.9,p.z/WH+.35); }
  else if(h.k<4){ vec2 f=fract(p.xy); ivec2 c=ivec2(floor(p.xy)); float w=1.; if(wallAt(c+ivec2(1,0))) w*=1.-.55*exp(-(1.-f.x)*9.); if(wallAt(c-ivec2(1,0))) w*=1.-.55*exp(-f.x*9.); if(wallAt(c+ivec2(0,1))) w*=1.-.55*exp(-(1.-f.y)*9.); if(wallAt(c-ivec2(0,1))) w*=1.-.55*exp(-f.y*9.); ao*=w; }
  if(h.k<4&&!sunk&&h.k==2&&pool>-.55){ // margelle polie, puis dalles humides
    float rim=smoothstep(-.135,-.118,pool),wear=.75+.4*A.a; alb=mix(alb,vec3(.21,.165,.115)*wear,rim*.75); vec2 g=normalize(poolGrad(p.xy)); nt=mix(nt,nt*.45+g*smoothstep(-.035,0.,pool)*.7-g*smoothstep(.02,.0,abs(pool+.127))*.5,smoothstep(-.17,-.12,pool)); ao*=1.-.55*smoothstep(.014,.0,abs(pool+.127)); wet=max(wet,smoothstep(-.42,-.06,pool+dampness(p.xy)*.16)*.85); }
  if(sunk){ float silt=smoothstep(.35,.75,textureLod(uMatA,vec3(p.xy*.4,2.),2.).a+(-p.z-.1)); alb=mix(alb*vec3(1.15,1.30,1.22),vec3(.10,.095,.055),silt*.40*step(1.5,float(h.k))); metal=0.; rough=.9; ao*=mix(1.,.6,smoothstep(.30,.26,pool)*step(p.z,STEP-.02)); }
  else if(h.k==2){ // sable du plateau tombé par les brèches, puis flaques aux points bas
    float dune=textureLod(uMatA,vec3(p.xy*.13,2.),3.).a*.6+textureLod(uMatA,vec3(p.yx*.31,2.),2.).a*.4; float sand=smoothstep(.45,.75,E*(.55+uSand*.5)+dune*.55-A.a*.28); float gr=h21(floor(p.xy*170.));
    float wave=sin((p.x*.8+p.y*.6)*46.+dune*34.+h21(floor(p.xy*170.))*.6); alb=mix(alb,vec3(.42,.29,.165)*(.86+gr*.28),sand); rough=mix(rough,.95,sand); nt=mix(nt,vec2(.8,.6)*wave*.075,sand); metal*=1.-sand;
    wet=max(wet,uWet*smoothstep(.12,.7,E)); spec=smoothstep(.52,.34,A.a*.55+dune*.45)*wet*(1.-sand*.6);
    for(int i=0;i<uOccN;i++){ float q=length(p.xy-uOcc[i].xy)/uOcc[i].z; ao*=1.-.62*exp(-q*q*1.1); } }
  alb*=mix(1.,.48,wet*(1.-metal)); rough=mix(rough,.34,wet*.7); rough=mix(rough,.07,spec); nt*=1.-spec;
  if(spec>.02&&uRain>.05&&h.t<7.) nt+=vec2(ripple(p.xy,uTime),ripple(p.yx+3.,uTime))*.10*uRain*spec;
  vec3 N=normalize(T*nt.x+B*nt.y+n*sqrt(max(.05,1.-dot(nt,nt)))),v=-rd;
  vec3 c=direct(p+n*.004,alb,rough,metal,N,v,true); if(p.z<WL) c*=mix(1.,.60+caustic(p.xy+n.xy*p.z)*1.5,uDetail>0?1.:0.)*exp(-(WL-p.z)*vec3(1.5,.9,.8));
  else if(uDetail>0&&uPoolOn>.5&&h.t<11.){ vec3 e=mirrored(p,n,uLampPos,0)*5.+mirrored(p,n,uProjPos,1)*5.; vec2 q=p.xy+uMoonDir.xy/uMoonDir.z*(p.z-WL); if(poolAt(q)>.02&&!shut(q,p.xy)){ float m=moonAt(vec3(q,WL)); if(m>0.) e+=uMoonColor*uMoonT*m*caustic(q)*sat(dot(n,vec3(uMoonDir.xy,-uMoonDir.z)))*.5; } c+=e*alb*(1.-metal*.6); }
  vec3 g=giAt(p,N); float fr=pow(1.-sat(dot(N,v)),5.); c+=alb*(g*ao+vec3(.010,.011,.014)*uContrast)*(1.-metal*.5)+g*mix(vec3(.04),alb,metal)*ao*(1.-rough)*.8;
  if(uDetail>0&&(spec>.05||(uDetail>1&&metal>.4&&rough<.5&&h.t<6.))){ vec3 r=reflect(rd,normalize(mix(n,N,.5))); if(dot(r,n)>.01) c+=bounce(p+n*.012,r,3.5)*mix(vec3(.02),alb,metal)*mix(1.,0.,rough)*(1.-fr)+(spec>.05?bounce(p+n*.012,r,3.)*spec*(.05+.9*fr):vec3(0)); }
  oColor=vec4(min(c,vec3(60.)),h.t); gl_FragDepth=sat(h.t/60.); }`;

  /* Équation d'onde sur la grille des bassins : sillages, pas, gouttes et pluie. */
  const WAVES = `${HEAD}
uniform sampler2D uPrev,uPool,uRoof; uniform ivec2 uGrid; uniform vec4 uDrops[8]; uniform int uDropN; uniform float uRain,uSeed,uDrip; layout(location=0) out vec4 oColor;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec2 p=gl_FragCoord.xy/16.; vec2 g=vec2(uGrid); if(textureLod(uPool,p/g,0.).r<=.5){ oColor=vec4(0); return; } vec2 a=texelFetch(uPrev,c,0).rg; float s=0.;
  for(int i=0;i<4;i++){ ivec2 o=ivec2(i==0?1:i==1?-1:0,i==2?1:i==3?-1:0); s+=textureLod(uPool,(p+vec2(o)/16.)/g,0.).r>.5?texelFetch(uPrev,c+o,0).r:a.r; }
  float h=(2.*a.r-a.g+(s-4.*a.r)*.24)*.9925-a.r*.0006;
  for(int i=0;i<uDropN;i++){ vec2 q=(p-uDrops[i].xy)/uDrops[i].z; h-=uDrops[i].w*exp(-dot(q,q)*3.); }
  vec2 id=floor(p*3.); float r=h21(id+uSeed*17.3); float rate=uRain*.10*smoothstep(.2,.8,textureLod(uRoof,p/g,0.).g)+uDrip; if(r<rate){ vec2 q=(fract(p*3.)-.25-.5*h22(id+uSeed))*5.; h-=.018*exp(-dot(q,q)*2.5); }
  oColor=vec4(clamp(h,-.06,.06),a.r,0.,1.); }`;

  /* Surface : réfraction de la scène, absorption, reflets écran puis tracés, éclats. */
  const WATER = `${HEAD}${SKY}${WORLD}${LIGHT}${MATERIAL}
uniform sampler2D uScene,uWaves; uniform vec2 uResolution,uWindDir; uniform float uWind; uniform int uDetail; layout(location=0) out vec4 oColor;
vec2 slope(vec2 p,float far){ vec2 u=p/vec2(uGrid),e=1./(vec2(uGrid)*16.); vec2 s=vec2(textureLod(uWaves,u+vec2(e.x,0),0.).r-textureLod(uWaves,u-vec2(e.x,0),0.).r,textureLod(uWaves,u+vec2(0,e.y),0.).r-textureLod(uWaves,u-vec2(0,e.y),0.).r)*8.;
  float gust=.35+1.5*uWind*roofAt(p).g*uRoofOpen; for(int i=0;i<6;i++){ float f=float(i),a=f*2.399+.6,k=5.*pow(1.52,f); vec2 d=normalize(vec2(cos(a),sin(a))+uWindDir*.8); s+=d*cos(dot(p,d)*k+uTime*sqrt(k)*1.15+f*4.1)*.015*gust*exp(-far*k*.012); } return s; }
vec2 screen(vec3 q,out float z){ vec3 v=q-uCam; z=dot(v.xy,uFwd); vec2 s=vec2(dot(v.xy,vec2(-uFwd.y,uFwd.x)),-v.z)/max(z,1e-3)*uView.z+vec2(uView.x*.5,uView.w); s/=uView.xy; return vec2(s.x,1.-s.y); }
void main(){ ivec2 px=ivec2(gl_FragCoord.xy); vec4 s=texelFetch(uScene,px,0); oColor=s; vec3 d=camRay(gl_FragCoord.xy,uResolution); if(d.z>-1e-4) return; float t=(WL-uCam.z)/d.z; if(t>=s.a||t>24.) return; vec3 p=uCam+d*t; float f=poolAt(p.xy); if(f<=0.) return;
  float len=length(d); vec3 rd=d/len; vec2 g=slope(p.xy,t); vec3 N=normalize(vec3(-g,1.)); float path=(s.a-t)*len;
  // Réfraction : la scène déjà rendue est relue à la position déviée.
  vec3 bent=refract(rd,N,.752); float z; vec2 uv=screen(p+bent*min(path,.9),z); vec2 own=gl_FragCoord.xy/uResolution; vec2 flat_=screen(p+refract(rd,vec3(0,0,1),.752)*min(path,.9),z); uv=own+(uv-flat_)*1.6; vec4 under=textureLod(uScene,clamp(uv,.002,.998),0.); if(under.a<t+.002) under=s; path=max(0.,(under.a-t)*len);
  vec3 l,c,T=exp(-path*vec3(2.1,1.25,1.15)); vec3 inside=lampAt(p,l)*.55*sat(l.z+.15); inside+=projAt(p,l)*.6; inside+=uMoonColor*uMoonT*moonAt(p)*.7+giAt(vec3(p.xy,.5),vec3(0,0,1))*.9; vec3 body=under.rgb*T+vec3(.012,.026,.027)*inside*(1.-T);
  vec3 r=reflect(rd,N); r.z=max(r.z,.015); vec3 R=vec3(0); bool found=false;
  if(uDetail>0){ float a=.05; for(int i=0;i<(uDetail>1?20:12);i++){ vec3 q=p+r*a; vec2 w=screen(q,z); if(z<.05||any(lessThan(w,vec2(0)))||any(greaterThan(w,vec2(1)))) break; float sd=textureLod(uScene,w,0.).a; if(z>sd+.015&&z<sd+.10+a*.16&&sd<60.){ float lo=a*.78,hi=a; for(int j=0;j<6;j++){ float m=(lo+hi)*.5; w=screen(p+r*m,z); if(z>textureLod(uScene,w,0.).a+.005) hi=m; else lo=m; } w=screen(p+r*hi,z); R=textureLod(uScene,w,0.).rgb; found=true; break; } a*=1.28; } }
  if(!found) R=bounce(vec3(p.xy,.004),r,2.);
  float F=.02+.98*pow(1.-sat(dot(N,-rd)),5.); vec3 v=-rd; vec3 col=mix(body,min(R,vec3(20.)),F); c=lampAt(p,l); col+=lit(vec3(0),.13,0.,N,v,l,c)*.5; c=projAt(p,l); col+=lit(vec3(0),.13,0.,N,v,l,c)*.5; float m=moonAt(p); if(m>0.) col+=lit(vec3(0),.12,0.,N,v,uMoonDir,uMoonColor*uMoonT*m);
  // Fine pellicule de poussière retenue contre la rive.
  float dust=smoothstep(.09,.0,f+(textureLod(uMatA,vec3(p.xy*.9,2.),1.).a-.5)*.09)*.35; col=mix(col,vec3(.10,.085,.055)*(inside*1.2+.002),dust);
  oColor=vec4(min(col,vec3(60.)),t); }`;

  /* Diffusion volumétrique : poussière, brume, faisceaux et rayons de lune par les brèches. */
  const FOG = `${HEAD}${SKY}${WORLD}${LIGHT}
uniform sampler2D uScene; uniform sampler3D uNoise; uniform vec2 uResolution,uWindDir; uniform int uSteps,uDetail; uniform float uFrame,uFogDensity,uWind; layout(location=0) out vec4 oColor;
float hg(float c,float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.25; }
void main(){ ivec2 at=min(ivec2(gl_FragCoord.xy)*2,ivec2(uResolution)-1); vec2 frag=vec2(at)+.5; vec4 s=texelFetch(uScene,at,0); vec3 d=camRay(frag,uResolution),rd=normalize(d); float len=length(d),end=min(s.a,13.); 
  if(s.a>100.) end=min((RZ-uCam.z)/max(d.z,.02),13.);
  float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(uFrame,64.),vec2(.06711056,.00583715)))); vec3 acc=vec3(0); float T=1.,prev=0.; float mp=hg(dot(rd,uMoonDir),.55)+.12;
  for(int i=0;i<uSteps;i++){ float f=(float(i)+ign)/float(uSteps); float t=end*f*mix(f,1.,.35); float ds=(end*(float(i)+1.)/float(uSteps)*mix((float(i)+1.)/float(uSteps),1.,.35)-prev)*len; prev=end*(float(i)+1.)/float(uSteps)*mix((float(i)+1.)/float(uSteps),1.,.35);
    vec3 p=uCam+d*t; float E=p.z<WH?roofAt(p.xy).g*smoothstep(.5,1.,uRoofOpen):1.; vec3 w=vec3(p.xy*.35-uWindDir*uTime*(.02+uWind*.05),p.z*.5+uTime*.008); float nz=textureLod(uNoise,w,0.).b*.65+textureLod(uNoise,w*2.7,0.).g*.35;
    float den=(uFogDensity*(.35+1.3*nz*nz*2.)*(1.+1.4*exp(-p.z*4.))+uDust*E*(.10+.35*nz)+.012); vec3 l,q=vec3(0);
    vec3 a=lampAt(p,l); if(uDetail>1&&a.r>.01) a*=occlusion(p,uLampPos)*mapped(p,0,1); q+=a*.10; a=projAt(p,l); if(uDetail>0&&a.r>.01) a*=mapped(p,1,1); q+=a*.11; float m=moonAt(p); if(m>0.) q+=(uMoonColor*uMoonT*mp*1.0+vec3(.6,.7,1.)*uBolt.x*.5)*m;
    q+=giAt(vec3(p.xy,.5),vec3(0))*.35; q+=vec3(1.,.95,.85)*uFlash*.6/(1.+t*t); q*=mix(vec3(1.),vec3(1.,.72,.45),sat(uDust*E)); float e=exp(-den*ds); acc+=T*q*(1.-e)*1.25; T*=e; }
  oColor=vec4(acc,T); }`;

  /* Recomposition de la brume guidée par la profondeur, puis particules à pleine résolution. */
  const VOLUME = `${HEAD}${SKY}${WORLD}${LIGHT}
uniform sampler2D uScene,uFog; uniform vec2 uResolution,uWindDir; uniform float uRain,uParticles,uWind; layout(location=0) out vec4 oColor;
void main(){ ivec2 at=ivec2(gl_FragCoord.xy),top=textureSize(uFog,0)-1; vec4 s=texelFetch(uScene,at,0); vec3 d=camRay(gl_FragCoord.xy,uResolution); ivec2 b=at/2; vec2 f=vec2(at-b*2)*.5; vec4 fog=vec4(0); float sum=0.;
  for(int i=0;i<4;i++){ ivec2 o=ivec2(i&1,i>>1),q=min(b+o,top); float z=texelFetch(uScene,min(q*2,ivec2(uResolution)-1),0).a,w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)+.02; w/=.02+abs(min(z,13.)-min(s.a,13.)); fog+=texelFetch(uFog,q,0)*w; sum+=w; }
  fog/=sum; vec3 c=s.rgb*fog.a+fog.rgb;
  // Trait du rayon : distance exacte entre le regard et chaque segment, masquée par la profondeur.
  { vec3 v=normalize(d); float far=s.a*length(d); for(int i=0;i<uRayN;i++){ vec3 e=uRayB[i].xyz-uRayA[i].xyz,w=uRayA[i].xyz-uCam; float ee=dot(e,e),b=dot(e,v),k=sat((b*dot(v,w)-dot(e,w))/max(ee-b*b,1e-4)); vec3 q=w+e*k; float t=dot(q,v); if(t<.02||t>far+.03) continue;
    float r2=dot(q-v*t,q-v*t),m=.75+.25*sin(k*sqrt(ee)*9.-uTime*3.); c+=vec3(1.,.74,.38)*uRayA[i].w*(exp(-r2/.00045)*1.7+.0010*m/(r2+.0022))*exp(-t*.10)*sat(t*2.5); } }
  // Particules ancrées au monde : pluie sous les brèches, sable poussé par le vent, poussière dans les faisceaux.
  if(uParticles>0.){ float hl=length(d.xy); for(int i=0;i<6;i++){ float r=.85*pow(1.45,float(i)),t=r/hl; if(t>s.a&&s.a<100.) break; vec3 p=uCam+d*t; if(p.z<0.||p.z>RZ) continue; float az=atan(d.y,d.x); vec3 li; 
      vec3 L=lampAt(p,li)*.35+projAt(p,li)*.3+giAt(vec3(p.xy,.5),vec3(0))*1.2+uMoonColor*moonAt(p)*uMoonT+vec3(.012,.014,.018);
      if(uRain>.02){ vec2 lean=uWindDir*(WH-p.z)*.18*uWind; if(openAt(p.xy-lean)>.5){ float u=az*r*46.+p.z*uWind*1.2; float cid=floor(u),rn=h11(cid+float(i)*71.); float y=p.z*(1.1+rn*.5)+uTime*(5.+rn*2.)+rn*9.; float seg=fract(y),on=step(h21(vec2(cid,floor(y))),uRain*.62);
          c+=L*on*smoothstep(.11,.02,abs(fract(u)-.5-(rn-.5)*.6))*smoothstep(0.,.2,seg)*smoothstep(.5,.2,seg)*.26*uParticles; } }
      float E=roofAt(p.xy).g*uRoofOpen; if(uDust*E>.08){ vec2 g=vec2(az*r*22.-uTime*uWind*(9.+float(i)),p.z*95.+sin(uTime*2.+az*5.)*1.2); vec2 id=floor(g); float on=step(h21(id+float(i)*13.),uDust*E*.24); vec2 f=fract(g)-.5-(h22(id+3.)-.5)*.6; c+=L*vec3(1.,.75,.48)*on*smoothstep(.42,.05,length(f*vec2(1.,1.6)))*.28*uParticles; }
      vec3 m=p*(16./r)+vec3(uWindDir*uTime*.12,-uTime*.05); vec3 id=floor(m),rn=h33(id+float(i)*31.); float on=step(.93,rn.x); vec3 f=fract(m)-.5-(rn-.5)*.5; c+=lampAt(p,li)*on*smoothstep(.055,.0,length(f))*.8*uParticles; } }
  oColor=vec4(c,s.a); }`;

  /* Embruns, étincelles, poussière : un quadrilatère instancié par particule, éclairé au sommet et adouci par la profondeur. */
  const SPRAY_VERTEX = `${HEAD}#define SPIN 0.
${SKY}${WORLD}${LIGHT}
layout(location=0) in vec4 aPlace; layout(location=1) in vec4 aMotion; uniform vec2 uResolution; out vec2 vQ; out vec4 vColor; flat out float vZ;
void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec3 v=aPlace.xyz-uCam; vec2 side=vec2(-uFwd.y,uFwd.x); float z=dot(v.xy,uFwd),life=fract(aMotion.w); int kind=int(aMotion.w); vQ=q; vZ=z; vColor=vec4(0); gl_Position=vec4(2.,2.,0.,1.); if(z<.12) return;
  vec2 c=vec2(dot(v.xy,side),-v.z)/z*uView.z+vec2(uView.x*.5,uView.w),m=vec2(dot(aMotion.xy,side),-aMotion.z); float speed=length(m),r=max(aPlace.w/z*uView.z,.55*uView.y/uResolution.y); vec2 along=speed>.05&&kind<2?m/speed:vec2(0,1);
  c+=along*q.y*r*(kind<2?1.+min(speed*1.1,3.5):1.)+vec2(-along.y,along.x)*q.x*r; vec2 n=(c/uView.xy*uResolution-uJitter*vec2(1.))/uResolution; gl_Position=vec4(n.x*2.-1.,1.-n.y*2.,0.,1.);
  vec3 l,L=lampAt(aPlace.xyz,l)*.9+projAt(aPlace.xyz,l)*.8+giAt(vec3(aPlace.xy,.5),vec3(0))+uMoonColor*uMoonT*moonAt(aPlace.xyz)+vec3(uFlash*2.); float fade=smoothstep(0.,.35,life)*exp(-z*.10);
  vColor=kind==0?vec4(L*1.4+.003,.35)*fade:kind==1?vec4(vec3(3.4,1.35,.34)*life,0.)*fade:vec4(L*vec3(.30,.23,.15)*.22,.10)*fade; }`;
  const SPRAY = `${HEAD}
uniform sampler2D uScene; in vec2 vQ; in vec4 vColor; flat in float vZ; layout(location=0) out vec4 oColor;
void main(){ float r=dot(vQ,vQ); if(r>1.) discard; float soft=sat((texelFetch(uScene,ivec2(gl_FragCoord.xy),0).a-vZ)*14.+.6); if(soft<=0.) discard; oColor=vColor*(1.-r)*soft; }`;

  /* Panorama : diffusion atmosphérique + nuages volumétriques auto-ombrés, calculé par tuiles. */
  const PANORAMA = `${HEAD}
uniform sampler3D uNoise; uniform vec2 uPanoSize,uWindDir; uniform vec3 uMoonDir,uSunDir,uMoonColor; uniform float uCloudTime,uCover,uDensity,uDust,uWind; uniform int uSteps; layout(location=0) out vec4 oColor;
float remap(float x,float a,float b){ return sat((x-a)/(b-a)); }
// Diffusion simple de Rayleigh et de Mie avec ozone, de la Lune puis du Soleil sous l'horizon : l'ombre de la Terre fait l'aube. Kilomètres.
const vec3 RAY=vec3(5.8,13.5,33.1)*1e-3,OZONE=vec3(.65,1.88,.085)*1e-3; const float MIE=.006,GROUND=6371.,TOP=6431.;
vec3 density(float h){ return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.)); }
float leave(float r,float mu){ return -r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+TOP*TOP)); }
vec3 scatter(vec3 d,vec3 s){ vec3 o=vec3(0),ray=vec3(0),mie=vec3(0); d.z=max(d.z,.004); float far=leave(GROUND+.1,d.z),last=0.;
  for(int i=0;i<12;i++){ float f=float(i+1)/12.,e=far*f*f,t=(last+e)*.5,ds=e-last; last=e; vec3 p=vec3(d.xy*t,GROUND+.1+d.z*t); float r=length(p),mu=dot(p,s)/r; vec3 q=density(max(0.,r-GROUND))*ds; o+=q;
    float seen=mu>0.?1.:sat((r*sqrt(max(0.,1.-mu*mu))-GROUND+1.5)/3.); if(seen<=0.) continue; float l=leave(r,mu); vec3 k=vec3(0); for(int j=0;j<5;j++){ float u=l*(float(j)+.5)/5.; k+=density(max(0.,sqrt(r*r+u*u+2.*r*mu*u)-GROUND))*l/5.; }
    vec3 a=exp(-(RAY*(o.x+k.x)+MIE*1.1*(o.y+k.y)+OZONE*(o.z+k.z)))*seen; ray+=a*q.x; mie+=a*q.y; }
  float c=dot(d,s); return ray*RAY*.0597*(1.+c*c)+mie*MIE*.1194*(1.-.5776)*(1.+c*c)/(2.5776*pow(1.5776-1.52*c,1.5)); }
vec3 air(vec3 d){ float h=pow(1.-sat(d.z),5.),day=smoothstep(-.34,.02,uSunDir.z); vec3 n=scatter(d,uMoonDir)*vec3(.40,.46,.60)+vec3(.0004,.0008,.0022);
  if(day>0.) n+=scatter(d,uSunDir)*80.+mix(vec3(.018,.078,.170),vec3(.62,.27,.12),pow(1.-sat(d.z),2.))*day*day*(.6+.4*dot(d,uSunDir)); // diffusions multiples de l'aube, approchées
  return mix(n,vec3(.036,.021,.0105)*(1.+day*5.),uDust*(.35+.6*h)); }
float cloud(vec3 p,float hf,bool fine){ vec3 q=vec3(p.xy-uWindDir*uCloudTime*(.006+uWind*.014),p.z); float big=textureLod(uNoise,vec3(q.xy*.045,.37),0.).a; vec4 b=textureLod(uNoise,q*vec3(.17,.17,.24),0.);
  float cov=sat(uCover+(big-.5)*.75); float base=remap(b.r*.75+b.g*.25,1.-cov,1.); base*=smoothstep(0.,.12,hf)*smoothstep(1.,.35+.5*cov,hf); if(base<=0.) return 0.;
  if(fine){ vec4 e=textureLod(uNoise,q*.71+vec3(0,0,uCloudTime*.004),0.); base=remap(base,(e.g*.6+e.b*.4)*.42*mix(1.,.5,hf),1.); } return base*uDensity; }
float hg(float c,float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.25/PI; }
#define EARTH 6371.
#define LO 1.3
#define HI 3.7
float shell(vec3 d,float a){ float b=EARTH*d.z; return -b+sqrt(b*b+2.*EARTH*a+a*a); }
void main(){ vec2 u=gl_FragCoord.xy/uPanoSize; float az=u.x*2.*PI,el=u.y*u.y*PI*.5; vec3 d=vec3(cos(az)*cos(el),sin(az)*cos(el),sin(el)); vec3 sky=air(d); 
  float a=shell(d,LO),b=min(shell(d,HI),a+26.),jit=h21(gl_FragCoord.xy); int N=uSteps; float ds=(b-a)/float(N),T=1.; vec3 C=vec3(0); float mc=dot(d,uMoonDir),sc=dot(d,uSunDir),day=smoothstep(-.34,.02,uSunDir.z);
  float pm=mix(hg(mc,.78),hg(mc,-.18),.55)*6.,ps=mix(hg(sc,.7),hg(sc,-.15),.6)*6.; vec3 amb=mix(vec3(.0045,.0060,.0105),vec3(.17,.14,.17),day*day),sunC=vec3(1.5,.62,.24)*day*day; float dist=0.,wsum=0.;
  for(int i=0;i<N;i++){ float t=a+ds*(float(i)+jit); vec3 p=d*t; float alt=p.z+dot(p.xy,p.xy)/(2.*EARTH),hf=(alt-LO)/(HI-LO); float den=cloud(vec3(p.xy,alt),hf,true); if(den<.004) continue;
    float od=0.; for(int j=1;j<=5;j++){ float s=.10*float(j)*float(j)*.55; vec3 q=vec3(p.xy,alt)+uMoonDir*s; od+=cloud(q,(q.z-LO)/(HI-LO),j<3)*.11*float(j); }
    float sh=exp(-od*9.)+.30*exp(-od*2.2); float powder=1.-.65*exp(-den*7.); vec3 Li=uMoonColor*pm*sh*powder*mix(.42,.16,sat(uDensity*1.6-.8))+sunC*ps*(.25+.75*(1.-hf))*exp(-den*1.5)+amb*(.45+.75*hf);
    float e=exp(-den*ds*7.5); C+=T*Li*(1.-e); dist+=T*(1.-e)*t; wsum+=T*(1.-e); T*=e; if(T<.01){ T=0.; break; } }
  float haze=wsum>0.?1.-exp(-dist/wsum*.035):0.; C=mix(C,sky*(1.-T),haze); float veil=uDust*(.35+.6*pow(1.-sat(d.z),3.)); oColor=vec4(sky*T+C*(1.-veil*.5),T*(1.-veil)); }`;

  // Bruit 3D périodique : R Perlin-Worley, V/B Worley fractals, A grandes masses.
  const NOISE = `${HEAD}
uniform float uSlice; layout(location=0) out vec4 oColor;
vec3 hp(vec3 c,float n){ return h33(mod(c,n)+17.); }
float worley(vec3 p,float n){ p*=n; vec3 c=floor(p),f=fract(p); float m=1.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 o=vec3(x,y,z); vec3 r=o+hp(c+o,n)-f; m=min(m,dot(r,r)); } return 1.-sqrt(m); }
float value(vec3 p,float n){ p*=n; vec3 c=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); float r=0.; for(int i=0;i<8;i++){ vec3 o=vec3(i&1,(i>>1)&1,(i>>2)&1); vec3 w=mix(1.-f,f,o); r+=w.x*w.y*w.z*hp(c+o,n).x; } return r; }
void main(){ vec3 p=vec3(gl_FragCoord.xy/64.,uSlice); float v=value(p,4.)*.5+value(p,8.)*.27+value(p,16.)*.15+value(p,32.)*.08; float w1=worley(p,4.),w2=worley(p,8.),w3=worley(p,16.); float wf=w1*.6+w2*.27+w3*.13;
  oColor=vec4(sat((v-(1.-wf)*.55)/(1.-(1.-wf)*.55)*1.5),w2*.62+w3*.38,w3,value(p+.3,3.)*.7+value(p+.7,6.)*.3); }`;

  /* Synthèse des matériaux : appareil de pierre, registres gravés, dalles, plafonds étoilés. */
  const SURFACE = `${HEAD}
uniform sampler2D uGlyph; uniform float uLayer,uSize,uSeed; uniform vec3 uStone,uInk,uInk2,uTrim; uniform vec4 uStyle; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
float vn(vec2 p,float n){ p*=n; vec2 c=floor(p),f=fract(p); f=f*f*(3.-2.*f); 
#define H(o) h21(mod(c+o,n)+uSeed+n)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y); }
float fbm(vec2 p,float n){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p,n); n*=2.; a*=.5; } return s; }
float crack(vec2 p,float n){ p*=n; vec2 c=floor(p),f=fract(p); float a=9.,b=9.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){ vec2 o=vec2(x,y),r=o+h22(mod(c+o,n)+uSeed)-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else b=min(b,d); } return sqrt(b)-sqrt(a); }
float glyph(vec2 uv,vec2 id){ float g=floor(h21(id+uSeed*3.)*16.); if(any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1)))) return 0.; return textureLod(uGlyph,(vec2(mod(g,4.),floor(g/4.))+vec2(uv.x,1.-uv.y))/4.,max(0.,log2(1024./uSize))).r; }
vec4 surf(vec2 uv,out vec2 rm){ float f=fbm(uv,6.),g=fbm(uv+.37,24.),hh; vec3 c; float met=0.,ro=.86;
  float ck=smoothstep(.0,.035,crack(uv+(f-.5)*.12,5.)+smoothstep(.42,.62,f)*.09); 
  if(uLayer<1.5){ float y=uv.y*5.,row=floor(y),sh=mod(row,2.)*.5,x=uv.x*4.+sh,id=floor(x); vec2 q=vec2(fract(x),fract(y)); float rnd=h21(vec2(mod(id,4.),row)+uSeed); vec2 e=min(q,1.-q)*vec2(.5,.24)+(g-.5)*.012; float joint=smoothstep(.0,.020,min(e.x,e.y));
    hh=.30+joint*.42+(rnd-.5)*.12+(g-.5)*.16-(1.-ck)*.20*step(.5,rnd+f*.5); c=uStone*(.74+.30*rnd+.55*(f-.5)+.3*(g-.5))*mix(.45,1.,joint)*mix(.55,1.,ck);
    bool main_=uLayer<.5; vec2 lo=main_?vec2(0.,.40):vec2(.30,.12),hi=main_?vec2(1.,.80):vec2(.70,.92); vec2 z=(uv-lo)/(hi-lo);
    if(all(greaterThan(z,vec2(0)))&&all(lessThan(z,vec2(1)))){ float worn=smoothstep(.36,.52,f+.12+uStyle.w*.2); vec2 n=main_?vec2(10.,2.):vec2(4.,5.); vec2 k=z*n,i=floor(k); vec2 u=(fract(k)-.5)*(main_?vec2(1.08,1.08):vec2(1.1))+.5; float m=glyph(u,i+uLayer*31.); float line=main_?smoothstep(.035,.0,min(z.y,1.-z.y)):smoothstep(.03,0.,min(fract(k.x),1.-fract(k.x)));
      hh=mix(hh,.70+(g-.5)*.07,worn*.75); hh-=(m*.36+line*.25)*worn; vec3 paint=h21(i+uSeed+9.)>.5?uInk:uInk2; c=mix(c,uStone*(1.02+(g-.5)*.3),worn*.6); c=mix(c,paint*(.7+g*.6),m*worn*uStyle.x*smoothstep(.25,.6,g+f*.4)); float gold=line*worn*uStyle.y; c=mix(c,uTrim,gold); met=max(met,gold*.9); ro=mix(ro,.34,gold); }
    if(uStyle.z>.5){ float pl=joint*smoothstep(.45,.6,f+rnd*.25-.08); c=mix(c,uTrim*(.55+.5*g),pl*.75); met=max(met,pl*.85); ro=mix(ro,.38+g*.25,pl); }
  } else if(uLayer<2.5){ vec2 k=uv*3.; float row=floor(k.y); k.x+=mod(row,3.)*.333; vec2 i=vec2(mod(floor(k.x),3.),row),q=fract(k); float rnd=h21(i+uSeed+5.); vec2 e=min(q,1.-q)*.66+(g-.5)*.02; float joint=smoothstep(0.,.03,min(e.x,e.y)); hh=.28+joint*.40+(rnd-.5)*.16+(g-.5)*.16+(f-.5)*.24-(1.-ck)*.22;
    c=uStone*.80*(.72+.3*rnd+.6*(f-.5)+.35*(g-.5))*mix(.5,1.,ck); c=mix(vec3(.30,.205,.12)*(.75+g*.4),c,smoothstep(.22,.46,hh)); ro=.80-.25*uStyle.w*smoothstep(.5,.7,hh);
  } else { vec2 q=fract(uv*2.); float beam=smoothstep(0.,.03,min(q.x,1.-q.x)*.5+(g-.5)*.01); float worn=smoothstep(.34,.50,f+.1); hh=.35+beam*.3+(g-.5)*.12+worn*.12; vec2 k=uv*10.; vec2 s=fract(k)-.5; float an=atan(s.y,s.x)+h21(floor(k))*.5,r=length(s); float st=smoothstep(.02,-.02,r-.27*(.55+.45*pow(abs(cos(an*2.5)),2.5)));
    vec3 sky_=mix(uInk*.55,uInk*.8,g); c=mix(uStone*.7*(.7+f*.6),mix(sky_,uTrim*1.1,st),worn*uStyle.x*beam); hh+=st*worn*.10; met=st*worn*uStyle.y; ro=mix(.9,.4,met); }
  rm=vec2(ro+(g-.5)*.18,met); return vec4(max(c,vec3(.004)),sat(hh)); }
void main(){ vec2 uv=gl_FragCoord.xy/uSize; vec2 rm,t; float e=1./max(uSize,512.); vec4 a=surf(uv,rm); float hx=surf(fract(uv+vec2(e,0)),t).a,hy=surf(fract(uv+vec2(0,e)),t).a; vec2 n=vec2(a.a-hx,a.a-hy)/e*.020; n/=sqrt(1.+dot(n,n));
  oA=vec4(sqrt(sat(a.rgb)),a.a); oB=vec4(n*.5+.5,sat(rm.x),sat(rm.y)); }`;

  /* Accessoires et menaces : volumes signés, un programme par famille, compilé à la demande. */
  const OBJECT_VERTEX = `#version 300 es
uniform vec4 uRect; void main(){ vec2 p=vec2(gl_VertexID&1,(gl_VertexID>>1)&1); gl_Position=vec4(mix(uRect.xy,uRect.zw,p),0.,1.); }`;

  const SDF = `
uniform vec4 uPose; // élan, frappe, affaissement, ombre du Pharaon (-1 fermée, 1 ouverte)
uniform vec4 uS0,uS1; // orientation, cible (-1 : cachée), terminé, actif · progression, désaligné, ouvert, temps
vec2 U(vec2 a,vec2 b){ return a.x<b.x?a:b; }
float sbox(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float cyl(vec3 p,float r,float h){ vec2 d=vec2(length(p.xy)-r,abs(p.z)-h); return min(max(d.x,d.y),0.)+length(max(d,0.)); }
float cylY(vec3 p,float r,float h){ return cyl(p.xzy,r,h); }
float cap(vec3 p,vec3 a,vec3 b,float r){ vec3 q=p-a,e=b-a; return length(q-e*sat(dot(q,e)/dot(e,e)))-r; }
float cone(vec3 p,vec3 a,vec3 b,float ra,float rb){ vec3 q=p-a,e=b-a; float k=sat(dot(q,e)/dot(e,e)); return (length(q-e*k)-mix(ra,rb,k))*.85; }
float ell(vec3 p,vec3 r){ float k=length(p/r); return (k-1.)*min(r.x,min(r.y,r.z)); }
// Union lissée : muscles, épaules et drapés se fondent au lieu de s'emboîter.
float sm(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float cut(float a,float b,float k){ return -sm(-a,b,k); }
// Tête humaine : crâne, orbites, arcades, nez, pommettes, lèvres, menton. Échelle s, visage vers +y.
float face(vec3 p,float s){ p/=s; vec3 q=vec3(abs(p.x),p.yz); float d=ell(p-vec3(0,-.10,.14),vec3(.74,.86,.86)); d=sm(d,ell(p-vec3(0,.16,-.44),vec3(.50,.52,.52)),.35); d=sm(d,ell(q-vec3(.34,.44,-.12),vec3(.20,.18,.15)),.22);
  d=cut(d,length(q-vec3(.27,.80,.10))-.17,.16); d=sm(d,cap(q,vec3(.10,.70,.27),vec3(.44,.52,.29),.06),.12); d=sm(d,cone(p,vec3(0,.70,.18),vec3(0,.90,-.14),.055,.105),.09); d=sm(d,ell(vec3(q.x,p.y-.70,abs(p.z+.40)-.045),vec3(.21,.10,.05)),.05); d=sm(d,ell(p-vec3(0,.52,-.74),vec3(.20,.18,.14)),.16); d=sm(d,ell(q-vec3(.76,-.05,.0),vec3(.07,.15,.20)),.05); return d*s*.86; }
float hand(vec3 p,vec3 a,vec3 b){ vec3 e=normalize(b-a),u=normalize(cross(e,vec3(0,1,0))); float d=ell(p-a,vec3(.026,.017,.026)); for(int i=0;i<4;i++){ vec3 o=u*(float(i)-1.5)*.011; d=sm(d,cap(p,a+o,b+o,.0062),.008); } return d; }
float torY(vec3 p,float R,float r){ return length(vec2(length(p.xz)-R,p.y))-r; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
// Signes du Puits : 0 plume, 1 lèvres closes et doigt levé, 2 disque et rayons.
float sign3(vec3 p,float k){ if(k>2.5){ float n=k-2.,d=ell(p-vec3(0,0,.058),vec3(.040,.013,.040)); for(float i=0.;i<n;i++) d=min(d,sbox(p-vec3((i-(n-1.)*.5)*.040,0,-.052),vec3(.009,.012,.048),.003)); return d; } if(k<.5){ vec3 q=p; q.x-=q.z*q.z*1.8; float d=ell(q-vec3(0,0,.015),vec3(.036,.011,.098)); d=max(d,-(abs(q.x+.012)-.0035)); d=min(d,cap(q,vec3(-.012,0,.06),vec3(-.012,0,-.125),.0055)); for(int i=0;i<2;i++){ vec3 s=q-vec3(.026,0,-.02+float(i)*.055); s.xz=rot(.7)*s.xz; d=max(d,-sbox(s,vec3(.018,.03,.0035),.001)); } return d*.8; }
  if(k<1.5){ float x=abs(p.x),c=.012*cos(x*24.); float d=min(cap(vec3(x,p.y,p.z-c),vec3(0,0,.013),vec3(.088,-.004,.0),.013),cap(vec3(x,p.y,p.z+c*.9),vec3(0,0,-.013),vec3(.088,-.004,.0),.016)); return min(d,min(cap(p,vec3(.0,.024,-.120),vec3(.0,.026,.052),.0125),ell(p-vec3(.0,.020,-.112),vec3(.034,.018,.030))))*.85; }
  float a=atan(p.z,p.x),s=round(a*12./(2.*PI))*PI/6.; vec2 q=vec2(p.x*cos(s)+p.z*sin(s),-p.x*sin(s)+p.z*cos(s)); return min(ell(p,vec3(.066,.024,.066)),cap(vec3(q.x,p.y,q.y),vec3(.084,0,0),vec3(.122,0,0),.0065))*.85; }
vec2 marks(vec3 p,float y,float z){ vec2 r=vec2(9.,0.); vec3 q=p-vec3(0,y,z); if(uS0.z>.5) r=vec2(min(cap(q,vec3(-.052,0,.0),vec3(-.013,0,-.028),.009),cap(q,vec3(-.013,0,-.028),vec3(.057,0,.03),.009)),9.); else if(uS1.y>.5) r=vec2(min(cap(q,vec3(-.03,0,-.025),vec3(.03,0,.025),.007),cap(q,vec3(-.03,0,.025),vec3(.03,0,-.025),.007)),10.); return r; }
vec2 base(vec3 p,float w,float d){ vec2 r=vec2(min(sbox(p-vec3(0,0,.03),vec3(w*.5,d*.5,.03),.008),sbox(p-vec3(0,0,.068),vec3(w*.45,d*.44,.016),.005)),1.); r=U(r,marks(p,d*.5,.035)); if(uS0.w>.5&&uS0.z<.5) r=U(r,vec2(sbox(p-vec3(0,0,.012),vec3(w*.54,d*.56,.006),.004),4.)); return r; }
float taper(vec3 p,float z0,float z1,vec2 a,vec2 b,float r){ float k=sat((p.z-z0)/(z1-z0)); vec2 e=mix(a,b,k); return sbox(vec3(p.xy,p.z-(z0+z1)*.5),vec3(e,(z1-z0)*.5),r)*.92; }
vec2 mirrorDisc(vec3 p,float cz,vec2 R){ vec3 q=p-vec3(0,.02,cz); vec3 e=vec3(q.x/R.x,q.y,q.z/R.y); float rr=length(e.xz); float m=min(R.x,R.y); vec2 r=vec2(max((rr-1.)*m,abs(q.y)-.018),6.); r=U(r,vec2(length(vec2((rr-1.06)*m,q.y))-.022,2.));
  for(int i=0;i<4;i++){ float a=float(i)*PI*.5; vec2 s=vec2(sin(a),cos(a))*R; r=U(r,vec2(cap(q,vec3(s.x*.80,.022,s.y*.80),vec3(s.x*.94,.022,s.y*.94),.007),5.)); }
  if(uS0.y>=0.){ float a=uS0.y*PI*.5; r=U(r,vec2(length(q-vec3(sin(a)*R.x*.87,.03,cos(a)*R.y*.87))-.023,11.)); }
  float a=uS0.x*PI*.5; vec2 t=vec2(sin(a),cos(a))*R*.68; vec3 A=vec3(0,.032,0),B_=vec3(t.x,.032,t.y); vec3 w=q-A,ed=B_-A; float k=sat(dot(w,ed)/dot(ed,ed)); r=U(r,vec2((length(w-ed*k)-mix(.021,.003,k))*.9,20.)); r=U(r,vec2(length(q-A)-.024,2.)); return r; }
`;

  // p : x à droite, y vers le joueur, z vers le haut. Retour : distance, matière.
  const MAPS = {
    seal: `vec2 r=base(p,.42,.30); float pl=taper(p,.07,.36,vec2(.115,.065),vec2(.098,.052),.008); pl=min(pl,sbox(p-vec3(0,0,.35),vec3(.125,.075,.014),.006)); pl=min(pl,sbox(p-vec3(0,0,.10),vec3(.135,.085,.014),.006)); r=U(r,vec2(pl,1.));
      vec3 q=p-vec3(0,.01,.475); vec2 a=abs(q.xz); float oct=max(max(a.x,a.y),(a.x+a.y)*.7071)-.155; r=U(r,vec2(max(oct,abs(q.y)-.045)*.95,3.)); r=U(r,vec2(max(abs(oct+.012)-.010,abs(q.y)-.058),23.)); r=U(r,vec2(max(abs(oct+.040)-.003,abs(q.y)-.051),2.));
      float ang=atan(q.x,q.z)/(2.*PI)+.5; r=U(r,vec2(torY(q-vec3(0,.050,0),.092,.011),uS0.z>.5?9.:ang<uS1.x?11.:4.)); r=U(r,vec2(ell(q-vec3(0,.048,0),vec3(.036,.022,.036)),4.)); for(int i=0;i<4;i++){ q.xz*=rot(PI*.25); r=U(r,vec2(cone(vec3(q.x,q.y-.048,abs(q.z)),vec3(0,0,.034),vec3(0,0,.078),.009,.003),23.)); }
      vec3 w=vec3(abs(p.x),p.y-.01,p.z-.475); float wing=9.; for(int i=0;i<4;i++){ float f=float(i); wing=min(wing,cone(w,vec3(.145,-.01,-.03+f*.018),vec3(.205-f*.004,-.02,.03+f*.036),.012,.006)); } r=U(r,vec2(wing,23.)); return r;`,
    mirror: `vec2 r=base(p,.48,.32); vec3 e=vec3(abs(p.x),p.yz); float st=cone(p,vec3(0,0,.08),vec3(0,0,.30),.042,.022); st=sm(st,ell(p-vec3(0,0,.17),vec3(.046,.046,.034)),.03); st=sm(st,cone(e,vec3(.02,.0,.13),vec3(.13,.05,.085),.020,.012),.03); st=sm(st,ell(e-vec3(.14,.06,.09),vec3(.022,.030,.013)),.015);
      float lotus=9.; vec3 q=p-vec3(0,0,.27); float an=atan(q.y,q.x),k=round(an*7./(2.*PI))*2.*PI/7.; q.xy=mat2(cos(k),-sin(k),sin(k),cos(k))*q.xy; lotus=cone(q,vec3(.012,0,0),vec3(.050,0,.055),.014,.003); r=U(r,vec2(st,2.)); r=U(r,vec2(lotus,23.)); return U(r,mirrorDisc(p,.55,vec2(.19,.25)));`,
    finalMirror: `vec2 r=base(p,.70,.36); vec3 q=vec3(abs(p.x)-.285,p.yz); float post=taper(q,.07,.90,vec2(.040,.052),vec2(.032,.040),.006); post=min(post,sbox(q-vec3(0,0,.12),vec3(.052,.064,.03),.008)); post=min(post,sbox(q-vec3(0,0,.90),vec3(.046,.054,.014),.005)); r=U(r,vec2(post,1.)); r=U(r,vec2(taper(q,.915,1.0,vec2(.036,.042),vec2(.003),.002),23.));
      vec3 c=vec3(q.x,q.y-.050,q.z); float co=cone(c,vec3(0,.0,.20),vec3(0,.018,.44),.018,.013); co=sm(co,ell(c-vec3(0,.022,.50),vec3(.030,.013,.055)),.03); co=sm(co,ell(c-vec3(0,.036,.565),vec3(.013,.022,.012)),.015); r=U(r,vec2(co,23.)); r=U(r,vec2(cone(p,vec3(0,0,.08),vec3(0,0,.36),.06,.030),2.));
      vec3 h=vec3(abs(p.x),p.y,p.z-.985); float horn=cone(h,vec3(.02,0,-.035),vec3(.085,0,.0),.014,.011); horn=sm(horn,cone(h,vec3(.085,0,.0),vec3(.075,0,.065),.011,.003),.015); r=U(r,vec2(horn,23.)); r=U(r,vec2(max(length(h.xz-vec2(0,.025))-.042,abs(h.y)-.012)*.9,4.)); return U(r,mirrorDisc(p,.66,vec2(.235,.29)));`,
    echo: `vec2 r=base(p,.58,.32); for(int i=-1;i<2;i++){ float H=i==0?.55:.40; vec3 q=p-vec3(float(i)*.18,0,0); float l=length(q.xy),R=.056+.010*smoothstep(.07,.0,abs(q.z-H+.01))+.012*smoothstep(.10,.06,q.z); float o=max(l-R,abs(q.z-H*.5-.03)-H*.5+.03)*.85; o=max(o,-cyl(q-vec3(0,0,H),.043,.16)); r=U(r,vec2(o,1.)); for(int j=0;j<2;j++) r=U(r,vec2(length(vec2(l-.058,q.z-H+.05+float(j)*.016))-.0055,23.)); r=U(r,vec2(length(vec2(l-.060,q.z-.19))-.010,uS0.z>.5?9.:4.)); r=U(r,vec2(cyl(q-vec3(0,0,H-.15),.044,.004),uS0.w>.5?4.:3.));
        vec3 m=vec3(q.x,q.y-.056,q.z-.285); r=U(r,vec2(max(length(m.xz*vec2(1.,.62))-.021,abs(m.y)-.006),3.)); r=U(r,vec2(length(vec2(length(m.xz*vec2(1.,.62))-.023,m.y-.004))-.0045,2.)); } r=U(r,vec2(sbox(p-vec3(0,-.055,.20),vec3(.21,.014,.022),.006),1.)); return r;`,
    memory: `vec2 r=base(p,.46,.30); r=U(r,vec2(taper(p,.08,.28,vec2(.155,.105),vec2(.130,.088),.006),1.)); r=U(r,vec2(sbox(p-vec3(0,0,.285),vec3(.145,.100,.010),.004),2.)); float lit=max(uS0.z,uS0.w); // uS0.x : souvenir 0 à 3
      if(uS0.x<.5){ float po=max(abs(length(p.xy)-.052-.030*sat((p.z-.29)/.11))-.008,abs(p.z-.345)-.055); r=U(r,vec2(po*.8,13.)); float tr=cone(p,vec3(0,0,.30),vec3(.014,.006,.60),.015,.010); tr=min(tr,min(cone(p,vec3(.008,0,.50),vec3(-.085,.012,.64),.009,.005),cone(p,vec3(.010,0,.54),vec3(.095,-.012,.66),.008,.005))); r=U(r,vec2(tr,5.));
        float fo=min(ell(p-vec3(-.088,.01,.655),vec3(.092,.080,.066)),min(ell(p-vec3(.095,-.01,.675),vec3(.088,.078,.066)),ell(p-vec3(.012,0,.790),vec3(.108,.092,.082)))); float bu=sin(p.x*74.)*sin(p.y*71.+1.)*sin(p.z*78.); r=U(r,vec2((fo+bu*.014)*.62,26.)); if(fo<.05){ vec3 c=floor(p/.052),f=(fract(p/.052)-.5)*.052; float rn=h21(c.xy+c.z*7.); f+=(vec3(rn,h21(c.yz+3.),h21(c.zx+9.))-.5)*.022; if(rn>.66) r=U(r,vec2(max(length(f)-.013,abs(fo)-.018)*.7,lit>.5?11.:22.)); } }
      else if(uS0.x<1.5){ vec3 q=p-vec3(0,.012*sin(p.x*9.),.690); q.xz=rot(.10)*q.xz; float di=max((abs(q.x)/.165+abs(q.z)/.235-1.)*.125,abs(q.y)-.005); r=U(r,vec2(di*.85,4.)); r=U(r,vec2(min(cap(q,vec3(0,-.008,-.232),vec3(0,-.008,.232),.0065),cap(q,vec3(-.162,-.008,0),vec3(.162,-.008,0),.0065)),5.));
        float ta=length(vec2(p.x-.040*sin(p.z*34.)*sat((.47-p.z)*6.),p.y))-.006; r=U(r,vec2(max(ta,max(p.z-.47,.29-p.z))*.6,22.)); for(int i=0;i<3;i++){ float h=.335+float(i)*.045; vec3 k=p-vec3(.040*sin(h*34.)*sat((.47-h)*6.),0,h); r=U(r,vec2(max(abs(k.x)*.5+abs(k.z)-.017,abs(k.y)-.006)*.8,4.)); } }
      else if(uS0.x<2.5){ float bo=cone(p,vec3(-.02,-.01,.29),vec3(-.03,-.015,.60),.130,.070); bo=sm(bo,cone(p,vec3(-.075,.0,.585),vec3(.055,.075,.445),.036,.028),.03); bo=sm(bo,cone(p,vec3(.055,0,.58),vec3(.095,.070,.430),.036,.028),.03); vec3 h=p-vec3(-.004,.020,.700); h.xz=rot(-.42)*h.xz; h.yz=rot(.30)*h.yz; float ve=sm(ell(h-vec3(0,-.022,.018),vec3(.088,.082,.096)),cone(p,vec3(-.02,-.03,.68),vec3(-.035,-.035,.52),.080,.095),.05); ve=max(ve,-ell(h-vec3(0,.066,-.008),vec3(.052,.052,.070))); r=U(r,vec2(sm(bo,ve,.03),17.+step(.5,lit))); r=U(r,vec2(face(h-vec3(0,.006,0),.062),lit>.5?22.:15.));
        float ch=cone(p,vec3(.050,.085,.300),vec3(.055,.080,.42),.060,.040); r=U(r,vec2(ch,22.)); vec3 g=p-vec3(.048,.088,.492); g.xz=rot(.50)*g.xz; r=U(r,vec2(face(g,.050),lit>.5?22.:15.)); }
      else { vec3 q=p-vec3(-.02,0,.385); float bo=ell(q,vec3(.135,.085,.058)); bo=sm(bo,cone(q,vec3(.08,0,.0),vec3(.175,0,.045),.034,.020),.03); bo=max(bo,-ell(q-vec3(-.01,0,.052),vec3(.085,.050,.030))); r=U(r,vec2(bo*.85,13.)); r=U(r,vec2(cone(p,vec3(-.02,0,.29),vec3(-.02,0,.345),.060,.034),13.)); r=U(r,vec2(length(vec2(length(q.xz-vec2(-.150,.020))-.040,q.y))-.009,13.));
        vec3 f=p-vec3(.160+.010*sin(uS1.w*5.+p.z*16.),0,.445); float hh=lit>.5?.42:.20,k=sat(f.z/hh); float fl=(length(f.xy)-.046*sqrt(k)*(1.-k)*2.1-.004)*.55; r=U(r,vec2(max(fl,max(-f.z,f.z-hh)),lit>.5?11.:10.)); } return r;`,
    pylon: `vec2 r=base(p,.42,.42); r=U(r,vec2(sbox(p-vec3(0,0,.105),vec3(.148,.148,.022),.010),1.)); float o=taper(p,.12,.88,vec2(.122),vec2(.078),.004); float k_=mix(.122,.078,sat((p.z-.12)/.76)); vec2 a2=abs(p.xy); float panel=max(max(min(a2.x,a2.y)-k_*.70,abs(p.z-.50)-.335),-(max(a2.x,a2.y)-k_+.006)); o=max(o,-panel); r=U(r,vec2(o,1.)); r=U(r,vec2(taper(p,.885,1.02,vec2(.080),vec2(.003),.002),23.)); r=U(r,vec2(sbox(p-vec3(0,0,.882),vec3(.086,.086,.007),.003),2.));
      vec3 q=p; if(abs(q.x)>abs(q.y)) q.xy=q.yx; q.y=abs(q.y); for(float i=0.;i<=uS0.x;i++){ float z=.25+i*.13,w=mix(.125,.078,(z-.07)/.81); float c=min(cap(q,vec3(-.06,w,z),vec3(0,w-.004,z+.035),.008),cap(q,vec3(.06,w,z),vec3(0,w-.004,z+.035),.008)); r=U(r,vec2(c,uS0.z>.5?9.:4.)); } vec3 c=vec3(abs(p.xy),p.z)-vec3(.142,.142,.115); r=U(r,vec2(ell(c-vec3(0,0,.03),vec3(.017,.017,.032)),2.)); return r;`,
    bell: `float l=length(p.xy),R=mix(.165,.10,smoothstep(.06,.24,p.z))*sqrt(max(.0,1.-pow(sat((p.z-.20)/.215),3.))); float o=max(l-R,max(.06-p.z,p.z-.41))*.7; o=max(o,-(max(l-R+.016,p.z-.38))*.7); vec2 r=vec2(o,2.); r=U(r,vec2(length(vec2(l-.166,p.z-.072))-.013,23.)); r=U(r,vec2(length(vec2(l-.135,p.z-.125))-.005,23.)); r=U(r,vec2(length(vec2(l-.107,p.z-.25))-.007,4.)); r=U(r,vec2(length(vec2(l-.101,p.z-.295))-.004,23.));
      float an=atan(p.y,p.x),k=round(an*8./(2.*PI))*PI*.25; vec3 q=p; q.xy=mat2(cos(k),-sin(k),sin(k),cos(k))*q.xy; r=U(r,vec2(max(ell(q-vec3(.117,0,.185),vec3(.014,.017,.036)),.0),23.)); vec3 e=vec3(abs(p.x),p.yz); float y=cone(e,vec3(.0,0,.425),vec3(.040,0,.455),.012,.010); y=sm(y,cap(e,vec3(.040,0,.455),vec3(0,0,.482),.009),.012); r=U(r,vec2(y,2.)); r=U(r,vec2(length(p-vec3(0,0,.055))-.03,3.)); r=U(r,vec2(min(sbox(p-vec3(0,0,.012),vec3(.18,.18,.012),.004),sbox(p-vec3(0,0,.028),vec3(.05,.05,.010),.004)),1.)); return U(r,marks(p,.185,.03));`,
    portal: `vec3 q=vec3(abs(p.x)-.37,p.yz); float o=taper(q,0.,1.0,vec2(.085,.13),vec2(.065,.11),.008); vec2 r=vec2(o,1.); r=U(r,vec2(sbox(q-vec3(0,0,.05),vec3(.098,.145,.05),.008),1.)); r=U(r,vec2(cap(q,vec3(-.076,.112,.10),vec3(-.060,.102,.94),.011),1.)); r=U(r,vec2(sbox(p-vec3(0,0,.985),vec3(.43,.12,.045),.006),1.)); r=U(r,vec2(cap(p,vec3(-.43,.125,.94),vec3(.43,.125,.94),.012),1.));
      float cz=sat((p.z-1.025)/.085),cv=.115+.055*cz*cz; r=U(r,vec2(sbox(p-vec3(0,0,1.067),vec3(.40+cv*.45,cv,.040),.004)*.8,1.)); r=U(r,vec2(sbox(p-vec3(0,0,1.118),vec3(.475,.168,.012),.004),1.)); vec3 w=p-vec3(0,.135,.990); r=U(r,vec2(ell(w,vec3(.034,.024,.034)),4.)); vec3 e=vec3(abs(w.x),w.yz); float wing=9.; for(int i=0;i<4;i++){ float f=float(i); wing=min(wing,cone(e,vec3(.036,-.008,.016-f*.011),vec3(.265-f*.045,-.010,.010-f*.012),.010,.004)); } r=U(r,vec2(wing,23.));
      if(uS1.z>.5){ r=U(r,vec2(sbox(p-vec3(0,-.10,.48),vec3(.30,.01,.47),.0),12.)); r=U(r,vec2(sbox(vec3(abs(p.x)-.285,p.y-.10,p.z-.47),vec3(.008,.012,.46),.004),4.)); vec3 a=p-vec3(0,.03,.17); r=U(r,vec2(max(max(abs(a.x)+a.z-.05,-a.z-.03),abs(a.y)-.012)*.7,4.)); r=U(r,vec2(sbox(a-vec3(0,0,-.05),vec3(.022,.012,.03),.003),4.)); }
      else { float leaf=sbox(p-vec3(0,-.01,.47),vec3(.30,.040,.47),.004); vec3 pn=vec3(abs(abs(p.x)-.147),p.y-.036,abs(p.z-.47)-.22); leaf=max(leaf,-sbox(pn,vec3(.115,.012,.175),.004)); leaf=max(leaf,.004-abs(p.x)); r=U(r,vec2(leaf,3.)); for(int i=0;i<3;i++){ float z=.32+float(i)*.18; r=U(r,vec2(sbox(p-vec3(0,.045,z),vec3(.30,.016,.016),.006),2.)); r=U(r,vec2(length(vec3(abs(abs(p.x)-.15)-.10,p.y-.062,p.z-z))-.009,23.)); } vec3 a=p-vec3(0,.07,.50); r=U(r,vec2(max((abs(a.x)+abs(a.z))*.7071-.06,abs(a.y)-.018)*.9,4.)); } return r;`,
    inscription: `vec2 r=base(p,.60,.28); float top=.425+.055*sqrt(max(0.,1.-pow(min(1.,abs(p.x)/.235),2.))); float s_=max(taper(p,.07,.50,vec2(.255,.045),vec2(.228,.032),.006),p.z-top); float y=.045-(p.z-.07)*.030; float rim=max(max(abs(p.x)-.205,p.z-top+.030),.125-p.z); s_=max(s_,-max(rim,y-.006-p.y)); r=U(r,vec2(s_*.9,1.)); vec3 w=p-vec3(0,y-.003,.415); r=U(r,vec2(ell(w,vec3(.020,.010,.020)),4.)); vec3 e=vec3(abs(w.x),w.yz); r=U(r,vec2(min(cone(e,vec3(.02,0,.004),vec3(.115,0,.006),.009,.003),cone(e,vec3(.02,0,-.008),vec3(.085,0,-.010),.007,.003)),23.));
      for(int i=0;i<4;i++) r=U(r,vec2(sbox(p-vec3(0,.040-float(i)*.0022,.355-float(i)*.062),vec3(.195,.004,.0022),.001),2.)); return r;`,
    archive: `vec3 q=vec3(abs(p.x),p.y,p.z-.14); q.xy=rot(-.32)*q.xy; float curl=.010*sin(q.x*34.); vec2 r=vec2(sbox(q-vec3(.066,.002+curl,0),vec3(.064,.007,.122),.003)*.9,5.); for(int i=0;i<2;i++) r=U(r,vec2(sbox(q-vec3(.060-float(i)*.004,.011+float(i)*.003+curl,.002),vec3(.058,.0012,.117-float(i)*.004),.001)*.9,5.)); r=U(r,vec2(sbox(q-vec3(.068,-.010,0),vec3(.073,.004,.134),.003),7.)); r=U(r,vec2(sbox(vec3(q.x-.130,q.y+.009,abs(q.z)-.122),vec3(.013,.0065,.014),.003),23.)); r=U(r,vec2(cap(p,vec3(0,-.006,.012),vec3(0,-.006,.268),.009),7.)); for(int i=-1;i<2;i++) r=U(r,vec2(ell(p-vec3(0,-.006,.14+float(i)*.07),vec3(.012,.012,.006)),23.)); r=U(r,vec2(cap(p,vec3(.006,.008,.26),vec3(.012,.030,.03),.0035),4.)); return r;`,
    oil: `float can=sbox(p-vec3(0,0,.115),vec3(.073,.050,.10),.022); can=max(can,-(length(vec2(can+.001,abs(abs(p.z-.115)-.062)))-.005)); vec2 r=vec2(can,13.); r=U(r,vec2(cone(p,vec3(0,0,.20),vec3(0,0,.245),.05,.022),13.)); r=U(r,vec2(cyl(p-vec3(0,0,.266),.022,.018),2.)); for(int i=0;i<3;i++) r=U(r,vec2(length(vec2(length(p.xy)-.022,p.z-.255-float(i)*.010))-.003,2.)); r=U(r,vec2(torY((p-vec3(0,0,.290)),.013,.004),23.)); vec3 q=p-vec3(.085,0,.165); r=U(r,vec2(torY(q*vec3(1.4,1.,1.),.048,.007),2.)); r=U(r,vec2(cone(p,vec3(-.045,0,.215),vec3(-.105,0,.262),.013,.007),2.)); r=U(r,vec2(sbox(p-vec3(0,.050,.11),vec3(.048,.004,.040),.004),5.)); r=U(r,vec2(ell(p-vec3(0,.055,.104),vec3(.014,.006,.018)),4.)); r=U(r,vec2(cone(p,vec3(0,.055,.112),vec3(0,.055,.136),.010,.002),4.)); return r;`,
    flash: `vec3 q=p-vec3(0,0,.055); q.yz=rot(.35)*q.yz; float s_=sbox(q,vec3(.128,.012,.046),.006); for(int i=-1;i<2;i++) s_=max(s_,-cap(q,vec3(float(i)*.06-.012,.018,-.03),vec3(float(i)*.06+.012,.018,.03),.006)); vec2 r=vec2(s_,14.); vec2 a=abs(q.xz); r=U(r,vec2(max(max(abs(max(a.x-.128,a.y-.044))-.005,abs(q.y)-.016),-.01)*.8,2.)); r=U(r,vec2(length(vec3(a.x-.119,q.y-.015,a.y-.036))-.0065,23.)); r=U(r,vec2(sbox(q-vec3(.112,.012,.0),vec3(.010,.006,.012),.002),4.)); float f=cap(q,vec3(-.128,.006,.02),vec3(-.165,.012,.045),.004); return U(r,vec2(f,5.));`,
    ushabti: `p.x+=sin(uS1.w*5.)*.018*uS1.z*sat(p.z); float R=.125*smoothstep(-.12,.14,p.z)*(1.-.46*smoothstep(.40,.66,p.z))*(1.+.10*smoothstep(.12,.0,abs(p.z-.46))); float b=(length(vec2(p.x,p.y*1.32))-R)*.75; b=max(b,max(-p.z,p.z-.62)); b=sm(b,ell(p-vec3(0,.0,.515),vec3(.122,.072,.060)),.06); b=sm(b,ell(vec3(abs(p.x)-.040,p.y-.085,p.z-.035),vec3(.036,.070,.036)),.05); vec2 r=vec2(b,1.); r=U(r,vec2(sbox(p-vec3(0,.02,.012),vec3(.12,.135,.014),.005),1.));
      vec3 q=vec3(abs(p.x),p.yz); float ar=min(cap(p,vec3(-.108,.045,.475),vec3(.028,.098,.505),.021),cap(p,vec3(.108,.045,.445),vec3(-.028,.098,.468),.021)); ar=sm(ar,hand(p,vec3(.040,.100,.508),vec3(.062,.096,.520)),.015); ar=sm(ar,hand(p,vec3(-.040,.100,.470),vec3(-.062,.096,.480)),.015); r=U(r,vec2(ar,1.)); r=U(r,vec2(min(cap(p,vec3(.050,.112,.40),vec3(.068,.098,.60),.0065),cap(p,vec3(-.050,.112,.38),vec3(-.068,.098,.60),.0065)),2.)); r=U(r,vec2(cap(p,vec3(-.068,.098,.60),vec3(-.030,.104,.585),.0075),2.));
      r=U(r,vec2(face(p-vec3(0,.018,.715),.080),15.)); float w=ell(p-vec3(0,-.016,.745),vec3(.100,.082,.082)); w=sm(w,cone(q,vec3(.082,.006,.72),vec3(.080,.046,.57),.030,.024),.03); w=max(w,-max(ell(p-vec3(0,.075,.700),vec3(.066,.075,.090)),-p.y)); r=U(r,vec2(w,24.)); r=U(r,vec2(cone(p,vec3(0,.078,.655),vec3(0,.094,.585),.010,.014),23.)); r=U(r,vec2(length(vec3(abs(p.x)-.0215,p.y-.080,p.z-.724))-.0080,8.)); return r;`,
    scarabs: `vec2 r=vec2(9.,7.); for(int i=0;i<7;i++){ float f=float(i),a=f*2.4+uS1.w*(.5+.2*mod(f,3.)),d=.035+.018*f; vec3 q=p-vec3(cos(a)*d*1.15,sin(a)*d,.022+max(0.,sin(uS1.w*2.+f*3.))*.05*mod(f,2.)); if(dot(q,q)>.012){ r=U(r,vec2(length(q)-.085,16.)); continue; } float hd=a+1.57; q.xy=rot(-hd)*q.xy; float s_=.75+.35*h11(f+2.); q/=s_; vec3 l=vec3(q.x,abs(q.y),q.z); float b=ell(q-vec3(-.006,0,.008),vec3(.038,.030,.025)); b=max(b,.0012-l.y); b=min(b,ell(q-vec3(.026,0,.010),vec3(.014,.026,.019))); float hd2=ell(q-vec3(.044,0,.003),vec3(.012,.016,.010)); hd2=sm(hd2,cone(q,vec3(.052,0,.006),vec3(.066,0,.024),.004,.0015),.006); b=min(b,hd2); float g=9.; g=min(g,cone(l,vec3(.052,.006,.0),vec3(.066,.012,-.003),.004,.0012));
        for(int j=-1;j<2;j++){ float w=sin(uS1.w*22.+float(j)*2.+f)*.006; vec3 k=vec3(float(j)*.026+w,.044,.004); g=min(g,min(cone(l,vec3(float(j)*.016,.020,.002),k,.0042,.0034),cone(l,k,vec3(float(j)*.036+w,.056,-.020),.0034,.0014))); } r=U(r,vec2(b*s_*.8,16.)); r=U(r,vec2(g*s_*.8,7.)); r=U(r,vec2((length(vec3(q.x-.049,abs(q.y)-.010,q.z-.007))-.0035)*s_,8.)); } return r;`,
    jackal: `float mv=mix(.12,1.,uS1.z),g=uS1.w*mix(1.6,9.,uS1.z); vec3 e=vec3(abs(p.x),p.yz); p.z-=sin(g*2.)*.006*mv; float b=ell(p-vec3(0,-.02,.300),vec3(.070,.125,.088)); b=sm(b,ell(p-vec3(0,-.17,.295),vec3(.052,.10,.058)),.08); b=sm(b,ell(e-vec3(.034,-.245,.275),vec3(.040,.068,.078)),.05); b=sm(b,ell(e-vec3(.046,.050,.290),vec3(.032,.050,.078)),.05); b=sm(b,cone(p,vec3(0,.055,.34),vec3(0,.125,.435),.056,.037),.05);
      float rib=sin(p.y*92.)*.0022*smoothstep(.10,.03,abs(p.y+.05))*smoothstep(.02,.05,e.x); b+=rib; float bk=0.; bk=cone(p,vec3(0,.10,.44),vec3(0,-.20,.365),.016,.012); b=sm(b,bk,.03);
      float hd=ell(p-vec3(0,.150,.455),vec3(.041,.052,.040)); hd=sm(hd,cone(p,vec3(0,.180,.452),vec3(0,.278,.428),.026,.013),.03); hd=sm(hd,cap(e,vec3(.012,.182,.478),vec3(.030,.140,.480),.008),.015); hd=sm(hd,length(p-vec3(0,.288,.432))-.0105,.008); float jaw=cone(p,vec3(0,.165,.430),vec3(0,.255,.396-.010*mv),.018,.008); hd=sm(hd,jaw,.012); b=sm(b,hd,.03); float ear=cone(e,vec3(.024,.130,.482),vec3(.044,.112,.590),.021,.003); ear=max(ear,-cone(e,vec3(.027,.146,.500),vec3(.044,.124,.580),.011,.002)); b=sm(b,ear,.012);
      for(int i=0;i<2;i++){ float ph=g+float(i)*2.2+(p.x>0.?PI:0.),y=i==0?.065:-.255,w=sin(ph)*.075*mv,li=max(0.,cos(ph))*.045*mv; vec3 hip=vec3(.046,y,.255),kn=i==0?vec3(.050,y+w*.45+.012,.150+li*.5):vec3(.052,y+w*.4+.045,.165+li*.5),an=i==0?vec3(.050,y+w*.9,.048+li):vec3(.052,y+w*.8-.035,.085+li),pw=an+vec3(0,i==0?.010:.030,i==0?-.030:-.068); float lg=cone(e,hip,kn,i==0?.028:.036,.017); lg=sm(lg,cone(e,kn,an,.016,.0105),.014); lg=sm(lg,cone(e,an,pw,.0105,.010),.010); lg=sm(lg,ell(e-pw-vec3(0,.014,.0),vec3(.015,.026,.010)),.010); b=sm(b,lg,.025); }
      float tl=cone(p,vec3(0,-.30,.31),vec3(sin(g*.4)*.03,-.385,.225),.018,.022); tl=sm(tl,cone(p,vec3(sin(g*.4)*.03,-.385,.225),vec3(sin(g*.4)*.05,-.41,.10),.022,.004),.02); b=sm(b,tl,.02); vec2 r=vec2(b*.9,7.); for(int i=0;i<3;i++) r=U(r,vec2(cone(e,vec3(.010,.268-float(i)*.022,.424),vec3(.011,.269-float(i)*.022,.409),.0032,.0008),22.)); vec3 cl=p-vec3(0,.090,.388); cl.yz=rot(.62)*cl.yz; r=U(r,vec2(max(abs(length(cl.xy)-.050)-.006,abs(cl.z)-.011)*.9,23.)); r=U(r,vec2(length(vec3(abs(p.x)-.0265,p.y-.184,p.z-.468))-.0078,8.)); return r;`,
    scribe: `float t=uS1.w,a=atan(p.y,p.x),R=mix(.165,.070,smoothstep(.0,.60,p.z)); float f=(sin(a*9.+p.z*4.)*.011+sin(a*17.-p.z*9.)*.004)*(1.-smoothstep(.25,.62,p.z)); float b=(length(vec2(p.x,p.y*1.2))-R-f)*.7; b=max(b,max(-p.z,p.z-.61)); vec3 q=vec3(abs(p.x),p.yz); b=sm(b,ell(p-vec3(0,-.012,.595),vec3(.118,.058,.044)),.05); float el=cone(q,vec3(.112,-.005,.585),vec3(.138,.040,.440),.030,.022); el=sm(el,cone(q,vec3(.138,.040,.440),vec3(.066,.126,.415),.026,.036),.03); b=sm(b,el,.03); vec2 r=vec2(b,17.); r=U(r,vec2(abs(p.z-.405)<.02?max(abs(length(vec2(p.x,p.y*1.2))-.108)-.006,abs(p.z-.405)-.010)*.8:max(.01,abs(p.z-.405)-.010),2.));
      float nk=cone(p,vec3(0,-.004,.60),vec3(0,.010,.70),.030,.026); r=U(r,vec2(sm(nk,face(p-vec3(0,.014,.752),.066),.02),15.)); float w=ell(p-vec3(0,-.014,.782),vec3(.076,.070,.058)); w=sm(w,cone(q,vec3(.062,-.010,.765),vec3(.064,.004,.675),.022,.016),.02); r=U(r,vec2(max(w,-max(ell(p-vec3(0,.074,.742),vec3(.054,.060,.072)),-p.y)),7.)); r=U(r,vec2(min(hand(p,vec3(-.066,.138,.420),vec3(-.050,.146,.442)),hand(p,vec3(.066,.140,.420),vec3(.044,.150,.404))),15.));
      float sag=.012*cos(p.x*17.); r=U(r,vec2(sbox(p-vec3(0,.142+sag,.418),vec3(.082,.0022,.050),.0015)*.8,5.)); r=U(r,vec2(min(cap(p,vec3(-.092,.140,.472),vec3(.092,.140,.472),.0105),cap(p,vec3(-.092,.140,.364),vec3(.092,.140,.364),.0105)),5.)); r=U(r,vec2(cap(p,vec3(.052,.150,.402),vec3(.026,.180,.475),.0035),3.)); r=U(r,vec2(cap(p,vec3(-.10,.05,.36),vec3(-.106,.055,.30),.012),2.)); r=U(r,vec2(length(vec3(abs(p.x)-.0178,p.y-.066,p.z-.7588))-.0058,8.)); return r;`,
    veiled: `float t=uS1.w,z=p.z; vec3 q=p-vec3(sin(t*.9+z*4.)*.012,0,.02+.014*sin(t*1.3)); float a=atan(q.y,q.x),l=length(q.xy); float R=mix(.215,.074,smoothstep(.02,.56,z)); float f=(sin(a*9.+sin(z*7.+t)*1.4)*.016+sin(a*17.-t*.8+z*6.)*.006+sin(a*4.-t*.6)*.012)*(1.-smoothstep(.30,.66,z)); float b=(l-R-f)*.55; b=max(b,max(.02+.030*sin(a*7.+t)+.015*sin(a*19.)-q.z,q.z-.58)); vec3 e=vec3(abs(q.x),q.yz); b=sm(b,ell(q-vec3(0,-.008,.545),vec3(.098,.058,.045)),.06);
      float hd=face(q-vec3(0,-.004,.668),.084); hd=sm(hd,ell(q-vec3(0,-.020,.690),vec3(.092,.090,.094)),.05); float vl=cone(e,vec3(.078,-.012,.70),vec3(.112,.012,.50),.022,.040); hd=sm(hd,vl,.06); b=sm(b,hd,.05); float up=uPose.x*.20; float ar=cone(e,vec3(.088,.010,.52),vec3(.092+up*.3,.115,.425+up),.034,.044); b=sm(b,ar,.04); vec2 r=vec2(b*.92,18.); r=U(r,vec2(hand(e,vec3(.088+up*.3,.140,.408+up),vec3(.080+up*.3,.176,.376+up*1.4)),15.)); vec3 c=q-vec3(0,-.014,.722); r=U(r,vec2(max(abs(length(c.xy)-.090)-.0035,abs(c.z-.004)-.010-.008*max(0.,cos(atan(c.y,c.x)*8.)))*.8,23.)); r=U(r,vec2(length(vec3(abs(q.x)-.0250,q.y-.082,q.z-.672))-.0100,8.)); return r;`,
    pharaoh: `float z=p.z; vec3 q=vec3(abs(p.x),p.yz); vec2 r=vec2(9.,15.); float to=ell(p-vec3(0,.0,.50),vec3(.088,.060,.085)); to=sm(to,ell(q-vec3(.052,.012,.620),vec3(.078,.064,.066)),.05); to=sm(to,ell(q-vec3(.150,-.004,.665),vec3(.046,.044,.044)),.05); to=sm(to,cone(p,vec3(0,-.004,.67),vec3(0,.004,.76),.042,.036),.04); r=U(r,vec2(to,15.)); r=U(r,vec2(max(ell(p-vec3(0,.0,.690),vec3(.158,.092,.050)),-ell(p-vec3(0,.0,.755),vec3(.060,.060,.060))),19.)); r=U(r,vec2(max(abs(length(vec2(p.x,p.y*1.38))-.096)-.010,abs(z-.462)-.017)*.8,23.));
      float ar=cone(q,vec3(.166,-.004,.655),vec3(.178,.045,.52),.034,.026); ar=sm(ar,cone(q,vec3(.178,.045,.52),vec3(.055,.112,.565),.027,.018),.02); r=U(r,vec2(ar,15.)); r=U(r,vec2(hand(q,vec3(.046,.118,.572),vec3(.022,.124,.584)),15.)); vec3 k=q-vec3(.177,.02,.585); r=U(r,vec2(max(abs(length(k.xy)-.034)-.004,abs(k.z)-.013)*.8,23.)); r=U(r,vec2(max(abs(length((q-vec3(.110,.082,.545)).yz)-.027)-.004,abs(q.x-.105)-.012)*.8,23.));
      p.z-=uPose.x*.11; q.z=p.z; r=U(r,vec2(cap(q,vec3(.036,.128,.50),vec3(.116,.120,.80),.0085),p.x>0.?19.:23.)); float hk=length(vec2(length(p.xz-vec2(.139,.800))-.024,p.y-.120))-.0085; r=U(r,vec2(max(hk,.795-p.z),19.)); for(int i=-1;i<2;i++) r=U(r,vec2(cone(p,vec3(-.116,.120,.80),vec3(-.160-float(i)*.012,.124+float(i)*.012,.690),.004,.008),23.)); p.z=z; q.z=z;
      // Les groupes plus éloignés que la surface trouvée sont ignorés.
      if(z-.48<r.x){ float leg=cone(q,vec3(.052,.0,.36),vec3(.055,.012,.05),.052,.032); leg=sm(leg,ell(q-vec3(.056,.055,.022),vec3(.032,.072,.024)),.03); r=U(r,vec2(leg,15.)); float an=atan(p.y,p.x); float kilt=taper(p,.20,.47,vec2(.150,.098),vec2(.092,.066),.022)+sin(an*34.)*.0028; r=U(r,vec2(kilt*.9,22.)); r=U(r,vec2(max(max(abs(p.x)-.050+(.44-z)*.05,abs(p.y-.100+(z-.2)*.10)-.012),abs(z-.30)-.145)*.8,23.)); }
      if(.60-z<r.x){ r=U(r,vec2(face(p-vec3(0,.012,.815),.075),15.)); float ne=ell(p-vec3(0,-.022,.845),vec3(.096,.080,.080)); ne=sm(ne,ell(q-vec3(.086,-.012,.775),vec3(.036,.034,.075)),.04); ne=sm(ne,taper(vec3(q.x-.080,q.y-.040,q.z),.62,.76,vec2(.024,.014),vec2(.028,.022),.008),.02); ne=max(ne,-max(ell(p-vec3(0,.080,.800),vec3(.060,.075,.082)),-p.y)); r=U(r,vec2(ne,19.)); r=U(r,vec2(cone(p,vec3(0,.074,.752),vec3(0,.094,.655),.009,.015),24.));
      float wc=cone(p,vec3(0,-.016,.89),vec3(0,-.036,.995),.056,.026); wc=sm(wc,length(p-vec3(0,-.038,1.012))-.026,.03); r=U(r,vec2(wc,22.)); float rc=max(abs(length(vec2(p.x,p.y+.018))-.070-.10*(z-.89))-.006,max(.865-z,z-.93-.05*smoothstep(.0,-.07,p.y)))*.8; r=U(r,vec2(rc,23.)); float ur=cone(p,vec3(0,.066,.872),vec3(0,.086,.905),.009,.012); ur=sm(ur,ell(p-vec3(0,.092,.922),vec3(.009,.013,.009)),.01); r=U(r,vec2(ur,4.)); r=U(r,vec2(length(vec3(abs(p.x)-.0202,p.y-.0705,p.z-.8235))-.0082,8.)); }
      return r;`,
    guardian: `vec2 r=vec2(sbox(p-vec3(0,0,.035),vec3(.29,.45,.035),.008),1.); float na=taper(p,.07,.44,vec2(.255,.42),vec2(.235,.395),.006); vec2 pa=vec2(abs(abs(p.x)-.0),p.y); float bay=max(abs(mod(p.y+.075,.15)-.075)-.045,abs(p.z-.25)-.125); na=max(na,-max(bay,.232-abs(p.x))); r=U(r,vec2(na,1.)); float cz=sat((p.z-.44)/.07); r=U(r,vec2(sbox(p-vec3(0,0,.475),vec3(.225+.045*cz*cz,.385+.045*cz*cz,.036),.004)*.8,1.)); r=U(r,vec2(sbox(p-vec3(0,0,.517),vec3(.272,.432,.010),.004),23.));
      vec3 q=vec3(abs(p.x),p.yz-vec2(0,.527)); float b=ell(q-vec3(0,-.10,.105),vec3(.098,.235,.100)); b=sm(b,ell(q-vec3(.070,-.215,.085),vec3(.058,.115,.088)),.05); b=sm(b,ell(q-vec3(.055,.085,.115),vec3(.052,.075,.105)),.06); b=sm(b,cone(q,vec3(0,.085,.19),vec3(0,.135,.345),.066,.043),.06); b=sm(b,cone(q,vec3(.072,.10,.050),vec3(.072,.365,.026),.036,.024),.03); b=sm(b,ell(q-vec3(.072,.385,.022),vec3(.028,.036,.021)),.02); b=sm(b,cone(q,vec3(.110,-.10,.028),vec3(.112,-.22,.026),.024,.028),.02); b=sm(b,cone(q,vec3(0,-.33,.07),vec3(0,-.415,-.06),.028,.030),.02);
      float h=ell(q-vec3(0,.160,.375),vec3(.050,.062,.047)); h=sm(h,cone(q,vec3(0,.200,.368),vec3(0,.318,.335),.031,.017),.03); h=sm(h,cap(q,vec3(.018,.205,.396),vec3(.040,.150,.400),.009),.015); float ear=cone(q,vec3(.030,.130,.405),vec3(.052,.112,.555),.026,.004); ear=max(ear,-cone(q,vec3(.034,.150,.425),vec3(.052,.128,.54),.014,.003)); h=sm(h,ear,.014); b=sm(b,h,.03); r=U(r,vec2(b,25.)); vec3 c=q-vec3(0,.108,.265); c.yz=rot(.32)*c.yz; r=U(r,vec2(max(abs(length(c.xy)-.063)-.007,abs(c.z)-.020)*.9,23.)); r=U(r,vec2(ell(q-vec3(.034,.206,.386),vec3(.010,.014,.007)),23.)); return r;`,
    sarcophagus: `vec2 r=vec2(sbox(p-vec3(0,0,.045),vec3(.30,.22,.045),.010),1.); r=U(r,vec2(sbox(p-vec3(0,-.15,.56),vec3(.27,.035,.50),.010),1.)); vec3 q=vec3(abs(p.x),p.yz); float z=p.z,w=.135+.075*smoothstep(.15,.72,z)-.10*smoothstep(.80,.96,z); float b=(length(vec2(p.x/w,(p.y+.03)/(w*.72)))-1.)*w*.66; b=max(b,max(.09-z,z-.86)); b=sm(b,ell(p-vec3(0,.035,.155),vec3(.125,.115,.075)),.05); b=sm(b,ell(p-vec3(0,-.02,.955),vec3(.120,.110,.125)),.05); r=U(r,vec2(b*.9,24.)); r=U(r,vec2(max(abs(b)-.006,abs(p.y+.035)-.008)*.9,23.));
      r=U(r,vec2(face(p-vec3(0,.052,.935),.088),23.)); float ne=cone(q,vec3(.096,.045,.95),vec3(.088,.108,.735),.036,.030); ne=sm(ne,ell(p-vec3(0,-.002,.985),vec3(.118,.108,.092)),.03); ne=max(ne,-max(ell(p-vec3(0,.115,.915),vec3(.074,.085,.100)),-p.y)); r=U(r,vec2(ne,19.)); float ar=min(cap(p,vec3(-.165,.075,.66),vec3(.055,.140,.725),.024),cap(p,vec3(.165,.075,.63),vec3(-.055,.140,.685),.024)); ar=sm(ar,hand(p,vec3(.066,.142,.728),vec3(.090,.138,.742)),.015); ar=sm(ar,hand(p,vec3(-.066,.142,.688),vec3(-.090,.138,.700)),.015); r=U(r,vec2(ar,23.)); r=U(r,vec2(cone(p,vec3(0,.118,.86),vec3(0,.142,.76),.011,.018),24.));
      vec3 e=q-vec3(.0,.128,.545); float wing=9.; for(int i=0;i<4;i++){ float f=float(i); wing=min(wing,cone(e,vec3(.015,.0,-f*.010),vec3(.165-f*.022,-.062+f*.008,.040-f*.028),.010,.005)); } r=U(r,vec2(wing,23.)); for(int i=0;i<3;i++){ float h=.44-float(i)*.095; r=U(r,vec2(max(abs(b+.001)-.006,abs(z-h)-.009)*.9,23.)); } r=U(r,vec2(max(max(b-.006,abs(p.x)-.016),max(abs(z-.33)-.15,-p.y))*.9,23.)); return r;`,
    lotus: `vec2 r=vec2(9.,26.); float sway=sin(uS1.w*.9+uObject.x*3.)*.006; for(int i=0;i<3;i++){ float f=float(i),a=f*2.15+.5,R=.098+.022*f; vec2 c=vec2(cos(a),sin(a))*(.150+.020*f)+sway; vec3 q=p-vec3(c,.013); q.xy=rot(a*2.)*q.xy; float l=length(q.xy),lip=.010*pow(sat(l/R),7.); float d=max(l-R-.003*sin(atan(q.y,q.x)*9.),abs(q.z-lip-.0015*sin(atan(q.y,q.x)*14.)*l/R)-.0028); d=max(d,-max(abs(q.y)-q.x*.26,-q.x)); r=U(r,vec2(d*.75,26.)); }
      vec3 w=p-vec3(-.015+sway*2.,.0,.052); r=U(r,vec2(cap(p,vec3(.03,.01,-.26),vec3(-.015+sway*2.,.0,.045),.006),26.)); if(length(w)<.14){ for(int i=0;i<2;i++){ float f=float(i),an=atan(w.y,w.x)+f*.39,k=round(an*8./(2.*PI))*PI*.25-f*.39; vec3 q=w; q.xy=mat2(cos(k),-sin(k),sin(k),cos(k))*q.xy; float t=mix(.42,.95,f),R=mix(.040,.030,f); q.xz=vec2(q.x*cos(t)+q.z*sin(t),-q.x*sin(t)+q.z*cos(t)); r=U(r,vec2(ell(q-vec3(R+.004,0,-q.y*q.y*0.-.006*sat(q.x*18.)),vec3(R,.0145,.0055))*.8,27.)); } r=U(r,vec2(ell(w-vec3(0,0,.012),vec3(.012,.012,.014)),23.)); } else r=U(r,vec2(length(w)-.10,27.));
      r=U(r,vec2(cap(p,vec3(.02,-.09,-.24),vec3(-.055,-.115,.095),.0052),26.)); return U(r,vec2(ell(p-vec3(-.060,-.117,.118),vec3(.017,.017,.034)),27.)); `,
    papyrus: `vec2 r=vec2(9.,26.); for(int i=0;i<8;i++){ float f=float(i),a=f*2.4,h=.56+.40*h11(f+2.),sw=sin(uS1.w*.8+f*1.7)*.010; vec2 b=vec2(cos(a),sin(a))*.035*sqrt(f+.5); vec3 lo=vec3(b,-.26),hi=vec3(b*2.3+vec2(sw,sw*.6),h); vec3 q=p-hi; r=U(r,vec2(cone(p,lo,hi,.0095,.0055),26.)); float l=length(q); if(l<.17){ float an=atan(q.y,q.x); for(int j=0;j<2;j++){ float g=float(j)*.31,k=round((an+g)*10./(2.*PI))*PI*.2-g; vec3 w=q; w.xy=mat2(cos(k),-sin(k),sin(k),cos(k))*w.xy; vec3 tip=j==0?vec3(.098,0,.030):vec3(.062,0,.082); float d=min(cap(w,vec3(0),tip*vec3(.6,1.,1.35),.0030),cap(w,tip*vec3(.6,1.,1.35),tip,.0028)); r=U(r,vec2(d*.8,26.)); } } else r=U(r,vec2(l-.125,26.)); } return r;`,
    shroud: `vec3 b=vec3(p.x-round(p.x/.142)*.142,p.y,p.z); vec2 r=vec2(max(cap(b,vec3(0,0,-.02),vec3(0,0,1.22),.024),abs(p.x)-.5)*.9,25.); r=U(r,vec2(sbox(p-vec3(0,0,.10),vec3(.50,.030,.034),.010),25.)); r=U(r,vec2(sbox(p-vec3(0,0,1.12),vec3(.50,.030,.034),.010),25.)); vec2 q=p.xz-vec2(0,.80); float l=length(q); r=U(r,vec2(max(l-.185,abs(p.y)-.026)*.9,25.)); r=U(r,vec2(length(vec2(l-.190,p.y))-.020,2.)); float lid=max(abs(length(q-vec2(0,.085))-.135)-.008,max(abs(p.y)-.036,q.y-.012)); for(int i=-1;i<2;i++){ float f=float(i); lid=min(lid,max(cap(vec3(q.x,0.,q.y),vec3(f*.055,0.,-.052+abs(f)*.012),vec3(f*.085,0.,-.098+abs(f)*.016),.007),abs(p.y)-.034)); } return U(r,vec2(lid*.9,23.));`,
    relay: `vec3 q=p-vec3(0,0,.80); vec2 r=vec2(cap(p,vec3(0,0,.95),vec3(0,0,1.26),.011),2.); r=U(r,vec2(ell(p-vec3(0,0,1.17),vec3(.045,.045,.030)),2.)); r=U(r,vec2(length(vec2(length(q.xz)-.142,q.y))-.010,2.)); r=U(r,vec2(max(length(q.xz)-.120,abs(q.y+.030-dot(q.xz,q.xz)*1.6)-.007)*.8,23.)); r=U(r,vec2(cap(vec3(abs(q.x),q.yz),vec3(.115,0,0),vec3(.150,0,0),.012),2.)); return U(r,vec2(ell(q-vec3(0,0,-.178),vec3(.018,.018,.034)),24.));`,
    // Margelle, gouffre noir et trois bouches : est (souffle), ouest (silence), sud (soleil) ; les anneaux donnent l'ordre.
    well: `float l=length(p.xy); vec2 r=vec2(max(max(l-.455,.345-l),abs(p.z-.13)-.13)*.95,1.); r=U(r,vec2(max(max(l-.475,.330-l),abs(p.z-.275)-.022)*.95,3.)); r=U(r,vec2(length(vec2(l-.455,p.z-.232))-.012,23.)); r=U(r,vec2(max(l-.36,abs(p.z-.02)-.02),12.));
      for(int i=0;i<3;i++){ vec3 q=p; if(i==1) q.y=-q.y; if(i==2) q.xy=vec2(p.y,-p.x); float H=i==2?.92:i==0?.76:.60,n=i==2?1.:i==0?2.:3.; q.y-=.185; float c=length(q.xy); float t=max(c-.050,abs(p.z-H*.5+.04)-H*.5+.04); vec3 b=q-vec3(0,0,H-.075); t=sm(t,cone(b,vec3(0),vec3(0,.16,.03),.050,.086),.03); t=max(t,-cone(b,vec3(0,.07,.013),vec3(0,.26,.05),.030,.088)); r=U(r,vec2(t*.9,2.));
        for(float j=0.;j<n;j++) r=U(r,vec2(length(vec2(c-.054,p.z-.36-j*.045))-.0105,23.)); float on=mod(floor(uS0.x/(i==0?1.:i==1?2.:4.)),2.); r=U(r,vec2(sign3(q-vec3(0,.0,H+.115),float(i)),on>.5?9.:20.)); } return r;`,
    emblem: `vec3 q=p-vec3(0,0,.965); vec2 r=vec2(cap(p,vec3(0,0,1.12),vec3(0,0,1.26),.009),2.); r=U(r,vec2(torY(q,.150,.010),2.)); for(int i=0;i<4;i++){ float a=float(i)*PI*.5+PI*.25; vec2 s=vec2(cos(a),sin(a)); r=U(r,vec2(ell(q-vec3(s.x*.150,0,s.y*.150),vec3(.020,.016,.020)),23.)); } return U(r,vec2(sign3(q,uS0.x),uS0.z>.5?9.:20.));`,
    conduit: `vec3 q=p-vec3(0,0,.040); vec2 r=vec2(max(length(q.xz)-.034,abs(q.y)-.52),2.); r=U(r,vec2(max(abs(length(q.xz)-.037)-.006,abs(abs(q.y)-.40)-.022)*.9,23.)); vec3 b=vec3(q.x,abs(q.y)-.20,q.z-.034); return U(r,vec2(ell(b,vec3(.013,.075,.010)),uS0.z>.5?9.:20.));`,
    eye: `vec3 q=p-vec3(0,.004,.80); float x=q.x/.155,al=(abs(q.z)-.066*(1.-x*x))*.72; float g=uS0.w>.5?11.:23.; vec2 r=vec2(max(length(q.xz*vec2(.9,1.25))-.205,abs(q.y+.028)-.014),1.); r=U(r,vec2(max(max(abs(al)-.0085,abs(q.x)-.158),abs(q.y)-.016)*.8,g)); vec2 e=uS0.x<.5?vec2(0):uS0.x<1.5?vec2(-.072,-.004):uS0.x<2.5?vec2(0,.030):vec2(.072,-.004); r=U(r,vec2(ell(q-vec3(e.x,.002,e.y),vec3(.034,.024,.034)),uS0.w>.5?11.:25.));
      vec3 b=vec3(q.x,q.y,q.z-.098-.030*cos(q.x*9.)+.030); r=U(r,vec2(cap(b,vec3(-.150,0,0),vec3(.150,0,0),.0095)*.85,g)); r=U(r,vec2(min(cap(q,vec3(-.030,0,-.066),vec3(-.045,0,-.150),.008),cap(q,vec3(.030,0,-.064),vec3(.130,0,-.135),.008)),g)); return r;`,
    jars: `vec2 r=vec2(sbox(p-vec3(0,0,.05),vec3(.36,.22,.05),.010),1.); r=U(r,vec2(sbox(p-vec3(0,0,.108),vec3(.33,.19,.010),.004),2.)); for(int i=0;i<4;i++){ float f=float(i); vec3 q=p-vec3(-.225+f*.15,.03-.05*mod(f,2.),.118); q.xy=rot(sin(f*5.)*.35)*q.xy; float l=length(q.xy),z=q.z,R=.036+.032*smoothstep(0.,.17,z)-.030*smoothstep(.19,.26,z); float b=max(l-R,max(-z,z-.25))*.8; r=U(r,vec2(b,i==1||i==3?1.:5.)); r=U(r,vec2(length(vec2(l-.040,z-.245))-.007,23.)); r=U(r,vec2(max(abs(l-R-.001)-.003,abs(z-.15)-.030)*.8,24.));
        vec3 h=q-vec3(0,0,.305); vec3 e=vec3(abs(h.x),h.yz); float d; if(i==0) d=face(h,.046); else { d=ell(h,vec3(.036,.038,.042)); if(i==1){ d=sm(d,cone(h,vec3(0,.02,-.004),vec3(0,.085,-.018),.022,.012),.02); d=sm(d,cone(e,vec3(.020,-.004,.030),vec3(.032,-.010,.090),.015,.003),.012); } else if(i==2){ d=sm(d,cone(h,vec3(0,.024,.0),vec3(0,.066,-.014),.020,.004),.012); d=sm(d,length(e-vec3(.022,.026,.010))-.009,.006); } else { d=sm(d,ell(h-vec3(0,.034,-.012),vec3(.024,.026,.018)),.02); d=sm(d,ell(e-vec3(.034,-.004,.018),vec3(.013,.009,.018)),.012); d=sm(d,ell(e-vec3(.024,.020,.012),vec3(.013,.010,.009)),.01); } } r=U(r,vec2(d*.9,i==1?25.:i==0?23.:1.)); } vec3 a=p-vec3(.02,-.12,.118); float l=length(a.xy),R=.030+.055*smoothstep(0.,.20,a.z)-.060*smoothstep(.24,.36,a.z)+.016*smoothstep(.44,.48,a.z); r=U(r,vec2(max(l-R,max(-a.z,a.z-.49))*.75,13.)); return r;`
  };
  // Registres gravés : rectangle [x, bas, haut, taille du signe] sur les faces planes de chaque famille.
  const CARVED = Object.freeze({ seal: [.10, .13, .33, .055], pylon: [.075, .17, .84, .062], portal: [.50, .12, .90, .075], inscription: [.19, .135, .375, .062], memory: [.155, .075, .125, .05],
    finalMirror: [.40, .16, .88, .05], echo: [.27, .20, .34, .05], ushabti: [.09, .08, .40, .045], guardian: [.60, .10, .40, .085], sarcophagus: [.27, .12, .52, .055], jars: [.40, .02, .09, .06] });
  // Gestes d'attaque : le corps entier s'arme, bascule et s'affaisse.
  const POSES = Object.freeze({ ushabti: [.10, .30, .55], scarabs: [.90, 0, .50], jackal: [-.28, .25, .60], scribe: [.14, .22, .50], veiled: [.18, .20, .50], pharaoh: [.08, .16, .34] });
  const FAMILY = Object.freeze({ door: 'portal', exit: 'portal' });
  const family = type => FAMILY[type] || (Object.hasOwn(MAPS, type) ? type : 'inscription');
  const families = level => [...new Set([...level.objects, { type: 'exit' }, ...(level.decor || []), ...(level.gates || []), ...level.enemies].map(item => family(item.type)))];

  const objectShader = type => `${HEAD}${SKY}${WORLD}${LIGHT}${MATERIAL}${SUBSURFACE}
uniform sampler3D uNoise; uniform vec2 uResolution; uniform vec4 uObject; uniform vec3 uAccent; uniform vec2 uHalf; uniform float uDark,uFade,uHeight,uYaw,uLegible,uEye; uniform int uObjectSteps,uDetail,uShadowPass; layout(location=0) out vec4 oColor;
${SDF}
${POSES[type] ? `vec2 body(vec3 p){ ${MAPS[type]} }
const vec3 K=vec3(${POSES[type].map(value => value.toFixed(3)).join(',')}); // étirement, recul, élan vers l'avant
vec2 map(vec3 p){ if(uPose.x+uPose.y+uPose.z<.001) return body(p); float h=max(p.z,0.); p.y-=h*(uPose.y*K.z-uPose.x*K.y)+h*h*uPose.z*.32; p.x-=h*h*uPose.z*.14; p.z/=1.+uPose.x*K.x-uPose.z*.24; vec2 r=body(p); r.x*=.68; return r; }` : `vec2 map(vec3 p){ ${MAPS[type]} }`}
#define CARVED vec4(${(CARVED[type] || [0, 0, 0, 1]).map(value => value.toFixed(3)).join(',')})
uniform sampler2D uGlyph;
float carve(vec2 u,float lod){ if(abs(u.x)>CARVED.x||u.y<CARVED.y||u.y>CARVED.z) return 0.; vec2 k=vec2(u.x,u.y-CARVED.y)/CARVED.w; vec2 c=floor(k),f=(fract(k)-.5)*1.12+.5; float line=smoothstep(.05,.0,min(fract(k.x),1.-fract(k.x)))*.55; if(any(lessThan(f,vec2(0)))||any(greaterThan(f,vec2(1)))) return line; float g=floor(h21(c+floor(uObject.xy)*3.)*16.); return max(line,textureLod(uGlyph,(vec2(mod(g,4.),floor(g/4.))+vec2(f.x,1.-f.y))/4.,lod).r); }
void main(){ vec3 d=camRay(gl_FragCoord.xy,uResolution); float len=length(d); vec3 rd=d/len; float cy=cos(uYaw),sy=sin(uYaw); vec3 X=vec3(sy,-cy,0),Y=vec3(cy,sy,0),Z=vec3(0,0,1); // X = droite vue par le joueur : l'aiguille des miroirs en dépend
  vec3 q=uCam-uObject.xyz; vec3 o=vec3(dot(q,X),dot(q,Y),q.z),r=vec3(dot(rd,X),dot(rd,Y),rd.z); vec3 half_=vec3(uHalf,uHeight*.5+.10),iv=1./(r+vec3(1e-6)),a=(vec3(0,0,uHeight*.5)-o)*iv,b=abs(half_*iv); vec3 lo=a-b,hi=a+b; float t=max(.02,max(lo.x,max(lo.y,lo.z))),end=min(hi.x,min(hi.y,hi.z)); if(t>end) discard; vec2 h; bool hit=false; float eps=max(.0006,t*uView.y/uView.z/uResolution.y*.3);
  for(int i=0;i<uObjectSteps;i++){ h=map(o+r*t); if(h.x<eps){ hit=true; break; } t+=h.x*.92; if(t>end) break; } if(!hit) discard; if(uShadowPass>0){ oColor=vec4(t/len); gl_FragDepth=sat(t/len/60.); return; }
  vec3 lp=o+r*t; float m=h.y; vec2 k=vec2(1,-1); float ep=max(.0012,t*.0009); vec3 n=normalize(k.xyy*map(lp+k.xyy*ep).x+k.yyx*map(lp+k.yyx*ep).x+k.yxy*map(lp+k.yxy*ep).x+k.xxx*map(lp+k.xxx*ep).x);
  float ao=1.; if(uDetail>0){ ao=0.; for(int i=1;i<4;i++){ float s=.022*float(i); ao+=(s-map(lp+n*s).x)/pow(1.8,float(i)); } ao=sat(1.-ao*9.); }
  // Menace vaincue : elle se défait depuis le haut, avec un liseré de braise.
  float ember=0.; if(uFade>0.){ float edge=textureLod(uNoise,lp*3.1,0.).r*.75+(1.-sat(lp.z/uHeight))*.55-uFade*1.35; if(edge<0.) discard; ember=smoothstep(.11,0.,edge); }
  vec4 nz=textureLod(uNoise,lp*2.3+uObject.xyx*.37,0.),nf=textureLod(uNoise,lp*7.,0.); float g=nz.r*.5+nf.g*.5; vec3 alb=vec3(.23,.175,.115)*(.5+.95*g),em=vec3(0); float ink=0.;
  // Micro-relief à l'impact seulement : signes gravés, bandelettes, tissage, pelage, métal battu.
  if(uDetail>0){ float px=t/len*uView.y/uView.z/uResolution.y; vec3 bump=vec3(0);
    if(m<1.5||m>23.5&&m<24.5){ bool side=abs(n.x)>abs(n.y); if(abs(n.z)<.6){ vec2 u=side?lp.yz:lp.xz; float lod=clamp(log2(256.*px/CARVED.w),0.,7.),e=max(CARVED.w*.03,px),c0=carve(u,lod); vec2 gr=vec2(carve(u+vec2(e,0),lod)-c0,carve(u+vec2(0,e),lod)-c0)*.75*sat(1.4-lod*.35); bump+=side?vec3(0,gr):vec3(gr.x,0,gr.y); ink=c0*smoothstep(.22,.42,nz.g+.05); ao*=1.-.35*c0; } }
    float fade=sat(1.3-px*420.); if(m>14.5&&m<15.5&&uS1.w>=0.){ float w=lp.z*92.+sin(lp.x*21.+nz.a*5.)*2.2+nz.r*5.; bump.z+=cos(w)*.28*fade; ao*=1.-.35*fade*smoothstep(.75,1.,sin(w)); }
    else if(m>16.5&&m<18.5){ bump.xz+=vec2(cos(lp.x*620.),cos(lp.z*620.))*.10*fade; bump+=(textureLod(uNoise,vec3(lp.xy*3.,lp.z*.8),0.).gbr-.5)*.45; }
    else if(m>6.5&&m<7.5||m>24.5){ vec3 hr=textureLod(uNoise,vec3(lp.x*9.,lp.y*2.2,lp.z*5.),0.).rgb-.5; bump+=hr*(m>24.5?.10:.55)*fade; } else if(m>1.5&&m<2.5||m>22.5&&m<23.5) bump+=(textureLod(uNoise,lp*5.,0.).gbr-.5)*.20;
    n=normalize(n+bump); } float ro=.85,me=0.; n=normalize(n+(nf.xyz-.45)*(m>5.5&&m<6.5?.012:.24));
  if(m<1.5){ alb*=mix(.55,1.,smoothstep(.15,.4,nz.g+.12)); } else if(m<2.5){ alb=mix(vec3(.60,.37,.13),vec3(.16,.28,.21),smoothstep(.55,.78,nz.a*.6+nf.g*.5)*.75); me=.9; ro=.30+.3*g; } else if(m<3.5){ alb=vec3(.075,.058,.042)*(.7+.6*g); ro=.6; }
  else if(m<4.5){ alb=uAccent*.22; em=uAccent*(uS0.w>.5?1.5:.42); ro=.5; } else if(m<5.5){ alb=vec3(.60,.50,.33)*(.7+.5*g); if(lp.z>.02&&fract(lp.z*28.)<.32&&nz.g>.32) alb*=.5; ro=.9; } else if(m<6.5){ alb=vec3(.80,.70,.52); me=1.; ro=.07+.16*smoothstep(.45,.8,g); }
  else if(m<7.5){ alb=vec3(.040,.030,.026)*(.6+g); ro=.5; } else if(m<8.5){ em=(uEye>.5?vec3(3.2,3.0,2.2):vec3(2.0,.50,.05)*(1.+uPose.x*5.))*(1.+uDark*2.5); } else if(m<9.5){ alb=vec3(.3,.6,.4); em=vec3(.32,1.15,.60); } else if(m<10.5){ alb=vec3(.5,.2,.1); em=vec3(1.1,.36,.16); } else if(m<11.5){ em=vec3(2.3,1.8,.85); } else if(m<12.5){ alb=vec3(.002); em=uAccent*.05*smoothstep(.0,.9,1.-lp.z); }
  else if(m<13.5){ alb=vec3(.42,.17,.045)*(.6+.8*g); me=.55; ro=.38; } else if(m<14.5){ alb=vec3(.62,.67,.70)*(.8+.3*g); me=.9; ro=.33; } else if(m<15.5){ alb=vec3(.20,.155,.105)*(.35+1.1*g)*mix(.45,1.,smoothstep(.2,.42,nz.g)); ro=.6; } else if(m<16.5){ alb=mix(vec3(.03,.12,.13),vec3(.10,.05,.14),n.x*.5+.5); me=.8; ro=.24; } else if(m<17.5){ alb=vec3(.062,.045,.034)*(.4+1.1*g); ro=.92; } 
  else if(m>26.5){ float tip=sat(lp.z*9.); alb=mix(vec3(.72,.70,.58),vec3(.20,.27,.62),tip)*(.8+.4*g); em=alb*.035; ro=.5; } // lotus bleu
  else if(m>25.5){ alb=mix(vec3(.040,.090,.028),vec3(.20,.17,.065),sat(lp.z*.75+nz.r*.7-.25))*(.6+.8*g); ro=.42; } // feuilles et tiges
  else if(m>24.5){ alb=vec3(.018,.016,.017)*(.7+.6*g)+vec3(.09,.07,.05)*smoothstep(.62,.78,nz.g)*smoothstep(-.2,.9,n.z); ro=.26+.3*g; } // laque noire empoussiérée
  else if(m>23.5){ float band_=step(.5,fract(lp.z*26.)); alb=mix(vec3(.020,.060,.150),vec3(.045,.17,.16),band_)*(.55+.8*g); alb=mix(alb,vec3(.23,.175,.115)*(.5+g*.6),smoothstep(.60,.74,nz.a*.5+nf.g*.5)); ro=.5; }
  else if(m>22.5){ alb=mix(vec3(.90,.58,.20),vec3(.26,.15,.06),smoothstep(.50,.72,nz.a*.55+nf.g*.45)*.8); me=.92; ro=.22+.26*g; } // feuille d'or usée
  else if(m>21.5){ alb=vec3(.52,.46,.35)*(.6+.6*g); ro=.45; }
  else if(m>19.5){ alb=vec3(.45,.38,.25); em=uAccent*.45+vec3(.16,.13,.08); ro=.5; }
  else if(m<18.5){ alb=vec3(.27,.265,.25)*(.35+.9*g)*mix(.35,1.,smoothstep(.04,.45,lp.z)); ro=.95; em=vec3(.10,.11,.13)*pow(1.-sat(dot(n,-r)),2.5); } else { float s=step(.5,fract(lp.z*17.+abs(lp.x)*3.)); alb=mix(vec3(.62,.40,.12),vec3(.03,.07,.22),s); me=.7*(1.-s); ro=.35; }
  // Matières translucides : lin, voile, feuilles, pétales.
  vec3 sub=m>4.5&&m<5.5?vec3(.30,.20,.10):m>17.5&&m<18.5?vec3(.42,.46,.52):m>21.5&&m<22.5?vec3(.34,.24,.13):m>25.5&&m<26.5?vec3(.22,.55,.08):m>26.5?vec3(.55,.60,1.):vec3(0);
  alb*=1.-.6*max(0.,-uPose.w); em+=vec3(2.6,1.35,.42)*max(0.,uPose.w)*smoothstep(.05,.0,abs(nz.r*.6+nf.g*.4-.5)); // fissures de lumière
  em+=vec3(2.6,.85,.16)*ember; alb=mix(alb,vec3(.30,.20,.11),sat(uFade*2.5));
  if(m<1.5) alb=mix(alb,h21(floor(lp.xz*16.))>.5?vec3(.20,.055,.030):vec3(.028,.10,.115),ink*.72); else if(m>23.5&&m<24.5) alb=mix(alb,vec3(.62,.40,.13),ink*.8);
  vec3 N=X*n.x+Y*n.y+Z*n.z,wp=uCam+rd*t; vec3 v=-rd; vec3 col=direct(wp+N*.01,alb,ro,me,N,v,uShadowView.w>1.)+alb*(giAt(wp,N)+uLegible*.022)*ao*(1.-me*.4)+em;
  if(uDetail>0&&sub.g>0.){ float thin=exp(-max(0.,-map(lp-n*.035).x)*55.); vec3 l,c,s=lampAt(wp,l); s*=through(l,N,v); c=projAt(wp,l); s+=c*through(l,N,v); float mo=moonAt(wp); if(mo>0.) s+=uMoonColor*mo*uMoonT*through(uMoonDir,N,v);
    for(int i=0;i<uRayN;i++){ vec3 a=uRayA[i].xyz,e=uRayB[i].xyz-a,q=a+e*sat(dot(wp-a,e)/dot(e,e))-wp; float d2=dot(q,q); if(d2<2.6) s+=vec3(1.,.70,.34)*uRayA[i].w*sat(1.-d2/2.6)*.62/(d2*2.2+.10)*through(q/sqrt(d2+1e-4),N,v); } col+=s*sub*thin; }
  if(me>.5&&uDetail>0){ vec3 R=reflect(rd,N); vec3 f=alb+(1.-alb)*pow(1.-sat(dot(N,v)),5.); col+=(m>5.5&&m<6.5||uDetail>1?bounce(wp+N*.02,R,ro*5.):giAt(wp,R))*f*(1.-ro*.6)*ao; }
  col+=uAccent*uLegible*.05*pow(1.-sat(dot(N,v)),3.); oColor=vec4(min(col,vec3(60.)),t/len); gl_FragDepth=sat(t/len/60.); }`;

  /* Accumulation temporelle : reprojection par la profondeur et limitation au voisinage. */
  const TEMPORAL = `${HEAD}
uniform sampler2D uCurrent,uHistory; uniform vec3 uCam,uPrevCam; uniform vec2 uFwd,uPrevFwd,uResolution,uOutput,uJitter; uniform vec4 uView,uPrevView; uniform float uReset; layout(location=0) out vec4 oColor;
vec3 enc(vec3 c){ c=c/(1.+max(c.r,max(c.g,c.b))); return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0,-.5)),dot(c,vec3(-.25,.5,-.25))); }
vec3 dec(vec3 y){ vec3 c=vec3(y.x+y.y-y.z,y.x+y.z,y.x-y.y-y.z); c=max(c,0.); return c/max(1.-max(c.r,max(c.g,c.b)),.012); }
void main(){ vec2 uv=gl_FragCoord.xy/uOutput; vec2 cu=uv-vec2(uJitter.x,-uJitter.y)/uResolution; vec4 cur=texture(uCurrent,cu); vec2 tx=1./uResolution; float z=cur.a; vec3 a=vec3(0),b=vec3(0); 
  for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){ vec4 s=texture(uCurrent,cu+vec2(x,y)*tx); vec3 e=enc(s.rgb); a+=e; b+=e*e; z=min(z,s.a); } a/=9.; b=sqrt(max(b/9.-a*a,0.)); vec3 e=enc(cur.rgb);
  vec2 px=vec2(uv.x,1.-uv.y)*uView.xy,s=(px-vec2(uView.x*.5,uView.w))/uView.z; vec3 p=uCam+vec3(uFwd+vec2(-uFwd.y,uFwd.x)*s.x,-s.y)*z-uPrevCam; float d=dot(p.xy,uPrevFwd); vec2 pr=vec2(dot(p.xy,vec2(-uPrevFwd.y,uPrevFwd.x)),-p.z)/max(d,1e-3)*uPrevView.z+vec2(uPrevView.x*.5,uPrevView.w); pr/=uPrevView.xy; pr.y=1.-pr.y;
  float w=.08; if(uReset>.5||d<.01||any(lessThan(pr,vec2(0)))||any(greaterThan(pr,vec2(1)))) w=1.; vec3 h=enc(texture(uHistory,pr).rgb); h=clamp(h,a-b*1.25-.0015,a+b*1.25+.0015); w=min(1.,w+length((pr-uv)*uOutput)*.004); oColor=vec4(dec(mix(h,e,w)),z); }`;

  const BLOOM = `${HEAD}
uniform sampler2D uSource; uniform vec2 uTexel; uniform float uThreshold; in vec2 vUv; layout(location=0) out vec4 oColor;
void main(){ vec3 c=vec3(0); float w=0.; for(int x=-2;x<3;x++)for(int y=-2;y<3;y++){ float g=exp(-float(x*x+y*y)*.28); vec3 s=min(texture(uSource,vUv+vec2(x,y)*uTexel).rgb,vec3(24.)); float l=max(s.r,max(s.g,s.b)); s*=uThreshold>0.?smoothstep(uThreshold*.5,uThreshold*2.,l):1.; c+=s*g; w+=g; } oColor=vec4(c/w,1.); }`;

  const FINAL = `${HEAD}
uniform sampler2D uColor,uBloom0,uBloom1,uBloom2; uniform vec2 uOutput; uniform float uBrightness,uContrastGain,uTime,uGrain,uVignette; uniform vec3 uGrade; in vec2 vUv; layout(location=0) out vec4 oColor;
vec3 aces(vec3 x){ return sat((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14)); }
void main(){ vec2 t=1./uOutput; vec3 c=texture(uColor,vUv).rgb; vec3 s=(texture(uColor,vUv+vec2(t.x,0)).rgb+texture(uColor,vUv-vec2(t.x,0)).rgb+texture(uColor,vUv+vec2(0,t.y)).rgb+texture(uColor,vUv-vec2(0,t.y)).rgb)*.25; vec3 lo=min(c,s)*.8,hi=max(c,s)*1.25+.004; c=clamp(c+(c-s)*.35,lo,hi);
  c+=texture(uBloom0,vUv).rgb*.10+texture(uBloom1,vUv).rgb*.09+texture(uBloom2,vUv).rgb*.09; c*=1.18*uGrade; vec2 q=vUv-.5; c*=1.-dot(q,q)*uVignette; c=pow(aces(c),vec3(1./2.2)); c=(c-.5)*uContrastGain+.5; c*=uBrightness; c+=(h21(gl_FragCoord.xy+fract(uTime)*311.)-.5)*uGrain; oColor=vec4(c,1.); }`;

  /* Lampe, main et boîtier tenus : volume ancré à l'écran, indépendant du champ de vision. */
  const VIEWMODEL = `${HEAD}
uniform vec4 uLayout,uState; uniform vec3 uAmbient,uSignal; uniform vec2 uOutput,uWitness; uniform float uBrightness,uContrastGain,uTime; uniform sampler3D uNoise; layout(location=0) out vec4 oColor;
#define uS0 vec4(0)
#define uS1 vec4(0)
#define uPose vec4(0)
${SDF.replace(/uniform vec4 u(S0,uS1|Pose);.*\n/g, '')}
vec2 map(vec3 p){ vec3 q=p; q.x-=.06; float l=length(q.xy),an=atan(q.y,q.x);
  // Lanterne : réservoir serti, brûleur ajouré, verre galbé, cage, cheminée à évents, anse.
  float tank=sm(cyl(q-vec3(0,0,.355),.142,.038),cone(q,vec3(0,0,.385),vec3(0,0,.445),.115,.060),.035); tank=min(tank,length(vec2(l-.143,q.z-.322))-.009); tank=min(tank,length(vec2(l-.143,q.z-.390))-.006); tank=min(tank,cyl(q-vec3(-.085,.065,.418),.022,.016)); vec2 r=vec2(tank,2.);
  float burn=cone(q,vec3(0,0,.440),vec3(0,0,.485),.074,.062); burn=max(burn,-(length(vec2((abs(fract(an*12./(2.*PI))-.5))*.036,q.z-.463))-.007)); burn=min(burn,length(vec2(l-.098,q.z-.484))-.007); burn=min(burn,cyl((q-vec3(.115,.045,.452)).xzy,.020,.006)); burn=min(burn,cap(q,vec3(.05,.02,.452),vec3(.115,.045,.452),.005)); r=U(r,vec2(burn,2.));
  float gz=sat((q.z-.48)/.25); r=U(r,vec2(max(l-(.078+.030*sin(gz*PI)),abs(q.z-.605)-.122)*.85,20.));
  float cage=9.; { float k=round((an-.5)*2./PI)*PI*.5+.5; vec3 w=q; w.xy=mat2(cos(k),-sin(k),sin(k),cos(k))*w.xy; cage=min(cap(w,vec3(.100,0,.484),vec3(.124,0,.605),.0065),cap(w,vec3(.124,0,.605),vec3(.104,0,.735),.0065)); } cage=min(cage,length(vec2(l-.121,q.z-.605))-.0065); r=U(r,vec2(cage,2.));
  float chim=cone(q,vec3(0,0,.738),vec3(0,0,.785),.122,.082); chim=min(chim,cyl(q-vec3(0,0,.815),.068,.026)); chim=max(chim,-max(abs(fract(an*10./(2.*PI))-.5)*.043-.008,abs(q.z-.815)-.014)); chim=min(chim,cone(q,vec3(0,0,.848),vec3(0,0,.882),.094,.030)); chim=min(chim,length(vec2(l-.124,q.z-.733))-.007); r=U(r,vec2(chim,2.)); r=U(r,vec2(torY(q-vec3(0,0,.918),.043,.0085),2.));
  // Main : phalanges, articulations et paume fondues ensemble.
  float hd=ell(p-vec3(.150,-.015,.185),vec3(.080,.070,.130)); for(int i=0;i<4;i++){ float f=float(i),z=.292-f*.056,w=.030-.0022*abs(f-1.2),x=.004*f*f*.4; vec3 k0=vec3(.158,.040,z-.004),k1=vec3(.092,.094,z+.008),k2=vec3(.030,.088,z+.005),k3=vec3(-.016+x,.048,z); float g=sm(cone(p,k0,k1,w+.003,w),cone(p,k1,k2,w,w*.92),.010); g=sm(g,cone(p,k2,k3,w*.92,w*.76),.010); g=sm(g,length(p-k1-vec3(0,.006,0))-w*.93,.012); hd=sm(hd,g,.011); }
  float th=cone(p,vec3(.165,.015,.215),vec3(.128,.074,.305),.040,.031); th=sm(th,cone(p,vec3(.128,.074,.305),vec3(.070,.090,.352),.030,.022),.014); hd=sm(hd,th,.020); hd=sm(hd,cone(p,vec3(.165,-.022,.12),vec3(.215,-.04,.05),.066,.070),.05); r=U(r,vec2(hd,21.)); r=U(r,vec2(ell(p-vec3(.066,.108,.360),vec3(.016,.007,.013)),25.));
  r=U(r,vec2(cone(p,vec3(.07,.0,.33),vec3(.10,-.02,.12),.052,.056),3.));
  // Manche : plis, revers roulé et bouton.
  vec3 ax=normalize(vec3(.23,-.09,-.31)); float sl=cone(p,vec3(.205,-.035,.065),vec3(.42,-.12,-.22),.092,.130); float al=dot(p-vec3(.205,-.035,.065),ax); sl+=(sin(al*62.+sin(p.x*31.)*1.6)*.0045+sin(al*27.+p.y*20.)*.004)*smoothstep(.02,.10,al); r=U(r,vec2(sl*.85,22.)); vec3 cf=p-vec3(.205,-.035,.065); float ca=dot(cf,ax),cr=length(cf-ax*ca); r=U(r,vec2(max(abs(cr-.096)-.012,abs(ca-.014)-.026)*.85,22.)); r=U(r,vec2(length((cf-vec3(-.055,.082,-.020))*vec3(1,1.6,1))-.013,2.));
  // Boîtier de signal : cuir, ferrures, vis, cadran gradué. L'aiguille indique le mode du projecteur.
  vec3 b=p-vec3(-.245,0,.40); b.xz=rot(-.12)*b.xz; float bx=sbox(b,vec3(.123,.058,.163),.018); bx=max(bx,.0022-abs(b.y-.030)); r=U(r,vec2(bx,3.)); vec3 co=abs(b)-vec3(.112,.050,.152); r=U(r,vec2(max(sbox(b,vec3(.127,.063,.167),.018),.012-min(co.x,co.z)-.022),2.)); r=U(r,vec2(length(vec3(abs(b.x)-.108,b.y-.064,abs(b.z)-.148))-.0065,23.5)); r=U(r,vec2(sbox(b-vec3(0,.060,-.140),vec3(.020,.008,.016),.004),2.));
  vec3 k=b-vec3(0,.060,.045); r=U(r,vec2(max(length(k.xz)-.078,abs(k.y)-.006),5.)); r=U(r,vec2(length(vec2(length(k.xz)-.081,k.y-.003))-.009,2.)); float ka=round(atan(k.x,k.z)*6./PI)*PI/6.; vec2 kd=vec2(sin(ka),cos(ka)); r=U(r,vec2(cap(k,vec3(kd.x*.060,.006,kd.y*.060),vec3(kd.x*.068,.006,kd.y*.068),.0028),17.));
  float a=uState.z; vec2 nd=vec2(sin(a),cos(a)); r=U(r,vec2(cone(k,vec3(-nd.x*.014,.012,-nd.y*.014),vec3(nd.x*.056,.012,nd.y*.056),.0085,.0045),23.)); r=U(r,vec2(ell(k-vec3(0,.013,0),vec3(.012,.008,.012)),2.)); r=U(r,vec2(sbox(b-vec3(0,.062,-.095),vec3(.062,.006,.013),.004),23.)); r=U(r,vec2(cap(p,vec3(-.13,-.02,.30),vec3(.02,.0,.20),.016),3.));
  if(uWitness.x>.5) r=U(r,vec2(length(b-vec3(-.09,.064,.135))-.017,24.)); if(uWitness.y>.5) r=U(r,vec2(min(cap(b,vec3(.05,.066,.15),vec3(.075,.066,.115),.007),cap(b,vec3(.075,.066,.115),vec3(.10,.066,.15),.007)),24.)); return r; }
void main(){ vec2 s=(vec2(gl_FragCoord.x,uOutput.y-gl_FragCoord.y)-uLayout.xy)/uLayout.z; vec3 o=vec3(s.x,1.,-s.y),r=normalize(vec3(.0,-1.,-.22)); o.z+=.22; float t=0.; vec2 h; bool hit=false; float near_=9.; for(int i=0;i<80;i++){ h=map(o+r*t); near_=min(near_,h.x); if(h.x<.0012){ hit=true; break; } t+=h.x*.9; if(t>2.) break; } float px=1.4/uLayout.z; float glow=uState.x*exp(-length(vec2(s.x-.06,-s.y-.60))*7.); vec3 flame=vec3(1.,.55,.2);
  if(!hit){ float cover=1.-smoothstep(0.,px*1.6,near_); oColor=vec4(pow(sat(flame*glow*.55),vec3(.6))*uBrightness*.35,cover*.5); return; }
  vec3 p=o+r*t; vec2 k=vec2(1,-1)*.0016; vec3 n=normalize(k.xyy*map(p+k.xyy).x+k.yyx*map(p+k.yyx).x+k.yxy*map(p+k.yxy).x+k.xxx*map(p+k.xxx).x); vec4 nz=textureLod(uNoise,p*2.,0.),nf=textureLod(uNoise,p*6.,0.); float g=nz.r*.5+nf.g*.5,m=h.y; vec3 a=vec3(.3),e=vec3(0); float me=0.,ro=.7;
  // Pores, grain du cuir, tissage et coups sur le laiton.
  vec3 fine=textureLod(uNoise,p*17.,0.).gbr-.45; n=normalize(n+fine*(m>20.5&&m<21.5?.16:m>2.5&&m<3.5?.34:m<2.5?.07:m>21.5&&m<22.5?.30:0.)+(nf.xyz-.45)*(m<2.5?.10:0.));
  if(m<2.5){ a=mix(vec3(.55,.35,.14),vec3(.14,.20,.15),smoothstep(.5,.8,nf.g*.7+nz.a*.4)*.6); me=.9; ro=.3+.25*g; } else if(m<3.5){ a=vec3(.055,.045,.038)*(.7+.6*g); ro=.55; } else if(m<5.5){ a=vec3(.42,.36,.24); } else if(m<17.5){ a=vec3(.16,.085,.04); } else if(m<20.5){ float f=length((p-vec3(.06,0,.57))*vec3(2.6,2.6,1.)); a=vec3(.05,.06,.06); e=uState.x*(flame*1.5*exp(-f*7.)+vec3(3.,2.,.9)*smoothstep(.11,.03,f)+flame*.20); ro=.1; } else if(m<21.5){ a=vec3(.40,.215,.125)*(.75+.35*g); ro=.62; } else if(m<22.5){ a=vec3(.24,.20,.14)*(.6+.6*g)*(.85+.15*sin(dot(p,vec3(230.,0.,230.)))); ro=.95; } else if(m<23.2){ e=uSignal*1.1; } else if(m<23.8){ a=vec3(.62,.44,.20); me=.9; ro=.25; } else if(m>24.5){ a=vec3(.50,.33,.23); ro=.32; } else e=vec3(1.4,1.35,1.2);
  vec3 L=vec3(.06,.10,.60)-p; float d=length(L); L/=d; vec3 V=-r,c=a*uAmbient*(1.2+n.z*.5)+e; vec3 li=flame*uState.x*(m>19.5&&m<20.5?0.:1.)*.42/(d*d*7.+.12); vec3 H=normalize(L+V); c+=li*(a*(1.-me)*sat(dot(n,L)*.8+.2)+mix(vec3(.04),a,me)*pow(sat(dot(n,H)),mix(70.,8.,ro))*2.); vec3 K=normalize(vec3(-.4,.7,.6)); c+=(uAmbient*2.+vec3(.02,.022,.028))*(a*sat(dot(n,K))+mix(vec3(.04),a,me)*pow(sat(dot(n,normalize(K+V))),24.)); if(m>19.5&&m<20.5) c+=(uAmbient+.06)*pow(1.-sat(dot(n,V)),3.)*.6;
  // Peau : la flamme traverse les doigts, plus rouge là où ils sont minces.
  if(m>20.5&&m<21.5||m>24.5){ float depth=0.; for(int i=1;i<4;i++) depth+=max(0.,-map(p+L*(.004+.022*float(i))).x); c+=vec3(1.,.20,.06)*uState.x*exp(-depth*34.)*(1.-sat(dot(n,L))*.8)*.10/(d*d*7.+.12); }
  c+=flame*glow*.05; c=sat((c*1.45*(2.51*c*1.45+.03))/(c*1.45*(2.43*c*1.45+.59)+.14)); c=pow(c,vec3(1./2.2)); c=(c-.5)*uContrastGain+.5; oColor=vec4(c*uBrightness,1.); }`;

  return Object.freeze({ FULLSCREEN, OBJECT_VERTEX, GI, SCENE, WAVES, WATER, FOG, VOLUME, SPRAY_VERTEX, SPRAY, PANORAMA, NOISE, SURFACE, TEMPORAL, BLOOM, FINAL, VIEWMODEL, MAPS, family, families, objectShader });
});
