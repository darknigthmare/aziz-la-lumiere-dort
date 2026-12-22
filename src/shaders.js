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
uniform vec3 uCam; uniform vec2 uFwd; uniform vec4 uView; uniform ivec2 uGrid; uniform sampler2D uMap,uRoof; uniform float uRoofOpen; uniform vec2 uJitter;
vec3 camRay(vec2 frag,vec2 res){ vec2 px=vec2(frag.x,res.y-frag.y)+uJitter; vec2 s=(px*uView.xy/res-vec2(uView.x*.5,uView.w))/uView.z; return vec3(uFwd+vec2(-uFwd.y,uFwd.x)*s.x,-s.y); }
bool wallAt(ivec2 c){ if(c.x<0||c.y<0||c.x>=uGrid.x||c.y>=uGrid.y) return true; return texelFetch(uMap,c,0).r>.5; }
vec2 roofAt(vec2 p){ return textureLod(uRoof,p/vec2(uGrid),0.).rg; }
float openAt(vec2 p){ return smoothstep(.485,.515,roofAt(p).r*uRoofOpen); }
struct Hit{ float t; int k; vec3 n; };
// k : 0 ciel, 1 mur, 2 sol, 3 plafond, 4 tranche de la voûte
Hit trace(vec3 o,vec3 d){
  Hit h; h.t=60.; h.k=1; h.n=vec3(0,0,1);
  float tf=d.z<-1e-5?-o.z/d.z:1e9, tc=d.z>1e-5?(WH-o.z)/d.z:1e9, tv=min(tf,tc);
  ivec2 c=ivec2(floor(o.xy)),s=ivec2(d.x>0.?1:-1,d.y>0.?1:-1); vec2 inv=1./(abs(d.xy)+1e-7);
  vec2 sd=vec2(d.x>0.?float(c.x)+1.-o.x:o.x-float(c.x), d.y>0.?float(c.y)+1.-o.y:o.y-float(c.y))*inv;
  for(int i=0;i<60;i++){ bool ax=sd.x<sd.y; float t=ax?sd.x:sd.y; if(t>=tv) break;
    if(ax){ c.x+=s.x; sd.x+=inv.x; } else { c.y+=s.y; sd.y+=inv.y; }
    if(wallAt(c)){ h.t=t; h.k=1; h.n=ax?vec3(-float(s.x),0,0):vec3(0,-float(s.y),0); return h; } }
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
`;

  /* Lumières directes, ombres d'objets et éclairage indirect mis en cache. */
  const LIGHT = `
uniform sampler2D uGi0,uGi1; uniform vec4 uLamp,uProj,uProjTint; uniform vec3 uAim,uLampPos,uProjPos; uniform float uFlash,uMoonT; uniform vec4 uOcc[10]; uniform int uOccN; uniform vec4 uGlow[8]; uniform vec3 uGlowColor[8]; uniform int uGlowN;
float cone(vec3 l,float inner,float outer){ return smoothstep(cos(outer),cos(inner),dot(-l,uAim)); }
vec3 lampAt(vec3 p,out vec3 l){ vec3 v=uLampPos-p; float d=length(v); l=v/max(d,1e-3); if(uLamp.x<=0.) return vec3(0); float c=cone(l,.10,.46); float ring=1.+.10*cos(acos(clamp(dot(-l,uAim),-1.,1.))*46.);
  return vec3(1.,.60,.27)*uLamp.x*(c*ring*2.5+.05)/(1.5+d*d*.42)*sat(1.15-d/7.6); }
vec3 projAt(vec3 p,out vec3 l){ vec3 v=uProjPos-p; float d=length(v); l=v/max(d,1e-3); if(uProj.x<=0.) return vec3(0); return uProjTint.rgb*uProj.x*cone(l,uProj.y*.55,uProj.y*1.12)/(1.5+d*d*.12)*sat(1.2-d/uProj.z); }
float moonAt(vec3 p){ if(uRoofOpen<=.5) return 0.; vec2 s=uMoonDir.xy/max(uMoonDir.z,.05); vec2 a=p.xy+s*(WH-p.z); float v=1.; if(p.z<WH) v=openAt(a); if(v<=0.) return 0.; v*=openAt(p.xy+s*(RZ-p.z)); if(v<=0.) return 0.;
  for(int i=1;i<5;i++) if(p.z<WH&&wallAt(ivec2(floor(mix(p.xy,a,float(i)/5.))))) return 0.; return v; }
float occlusion(vec3 p,vec3 L){ float s=1.; vec2 e=L.xy-p.xy; float ee=max(dot(e,e),1e-4);
  for(int i=0;i<uOccN;i++){ vec4 o=uOcc[i]; float k=dot(o.xy-p.xy,e)/ee; if(k<.03||k>.97) continue; float r=o.z*(1.+k*.6); float d=length(p.xy+e*k-o.xy); if(d>r*1.35) continue;
    float z=mix(p.z,L.z,k); s*=1.-(1.-smoothstep(r*.55,r*1.3,d))*(1.-smoothstep(o.w*.85,o.w*1.12,z)); } return s; }
vec3 giAt(vec3 p,vec3 n){ vec2 u=(p.xy+n.xy*.17)/vec2(uGrid); vec4 a=textureLod(uGi0,u,0.); vec3 e=a.rgb/max(a.a,.08); vec3 dir=textureLod(uGi1,u,0.).xyz/max(dot(a.rgb,vec3(.3,.55,.15)),1e-4); return e*max(.18,.8+dot(dir,n)*1.25); }
float ggx(float nh,float r){ float a=r*r; a*=a; float d=nh*nh*(a-1.)+1.; return a/(PI*d*d+1e-5); }
vec3 lit(vec3 alb,float rough,float metal,vec3 n,vec3 v,vec3 l,vec3 c){ float nl=sat(dot(n,l)); if(nl<=0.) return vec3(0); vec3 h=normalize(l+v); float nh=sat(dot(n,h)),vh=sat(dot(v,h)); vec3 f0=mix(vec3(.04),alb,metal);
  vec3 f=f0+(1.-f0)*pow(1.-vh,5.); float k=(rough+1.)*(rough+1.)*.125,nv=sat(dot(n,v))+.02; float g=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.); return c*nl*(alb*(1.-metal)*(1.-f)+f*min(ggx(nh,max(rough,.12))*g,24.)); }
vec3 direct(vec3 p,vec3 alb,float rough,float metal,vec3 n,vec3 v,bool shadow){
  vec3 l,c,o=vec3(0); c=lampAt(p,l); if(c.r>.002){ if(shadow) c*=occlusion(p,uLampPos); o+=lit(alb,rough,metal,n,v,l,c); }
  c=projAt(p,l); if(c.r>.002){ if(shadow) c*=mix(.35,1.,occlusion(p,uProjPos)); o+=lit(alb,rough,metal,n,v,l,c); }
  float m=moonAt(p+n*.01); if(m>0.) o+=lit(alb,rough,metal,n,v,uMoonDir,uMoonColor*m*uMoonT*.95);
  if(uBolt.x>.001&&m>0.) o+=alb*vec3(.6,.7,1.)*uBolt.x*m*2.;
  if(uFlash>0.){ vec3 q=uCam-p; float d=length(q); o+=lit(alb,rough,metal,n,v,q/d,vec3(1.,.95,.85)*uFlash*16./(1.+d*d*.5)); }
  for(int i=0;i<uGlowN;i++){ vec3 q=uGlow[i].xyz-p; float d2=dot(q,q); if(d2<uGlow[i].w) o+=alb*uGlowColor[i]*sat(dot(n,q)/sqrt(d2)*.7+.3)*sat(1.-d2/uGlow[i].w)/(d2*6.+.25); }
  return o; }
`;

  /* Matériaux diffusés en flux : tableau A = albédo + hauteur, tableau B = normale, rugosité, métal. */
  const MATERIAL = `
uniform sampler2DArray uMatA,uMatB; uniform float uWet,uRain,uSand;
void frame(vec3 n,int k,out vec3 T,out vec3 B){ if(k==1){ T=vec3(-n.y,n.x,0); B=vec3(0,0,1); } else { T=vec3(1,0,0); B=vec3(0,1,0); } }
vec2 matUv(vec3 p,vec3 n,int k){ return k==1?vec2(dot(p.xy,vec2(-n.y,n.x))*.5,p.z/WH):p.xy*.5; }
float layerOf(vec3 p,vec3 n,int k){ if(k==2) return 2.; if(k==3) return 3.; if(k==4) return 1.; return h21(floor((p.xy-n.xy*.5)*.5)+n.xy*3.)>.45?0.:1.; }
vec3 albedoLod(vec3 p,vec3 n,int k,float lod){ if(k==4) return vec3(.23,.17,.12); vec3 a=textureLod(uMatA,vec3(matUv(p,n,k),layerOf(p,n,k)),lod).rgb; return a*a; }
// Réponse simplifiée pour les rebonds et les reflets.
vec3 bounce(vec3 o,vec3 d,float lod){ Hit h=trace(o,d); if(h.k==0) return skyColor(normalize(d),0.); vec3 p=o+d*h.t; vec3 a=albedoLod(p,h.n,h.k,lod); return direct(p,a,.9,0.,h.n,-normalize(d),false)+a*giAt(p,h.n); }
`;

  /* Cache d'irradiance : rayons stochastiques, rebonds infinis par réinjection, accumulation temporelle. */
  const GI = `${HEAD}${SKY}${WORLD}${LIGHT}${MATERIAL}
uniform int uRays; uniform float uFrame,uGiBlend; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec2 p=gl_FragCoord.xy/4.; if(wallAt(ivec2(floor(p)))){ o0=vec4(0); o1=vec4(0); return; }
  vec3 e=vec3(0),dir=vec3(0); float seed=h21(gl_FragCoord.xy+fract(uFrame*.618)*91.); 
  for(int i=0;i<uRays;i++){ float u=(float(i)+h11(seed*97.+float(i)))/float(uRays),a=2.*PI*(float(i)*.6180339+seed); float z=1.-2.*u,r=sqrt(max(0.,1.-z*z)); vec3 d=vec3(cos(a)*r,sin(a)*r,z);
    vec3 c=min(bounce(vec3(p,.55),d,5.),vec3(6.)); e+=c; dir+=d*dot(c,vec3(.3,.55,.15)); }
  e/=float(uRays); dir/=float(uRays); ivec2 q=ivec2(gl_FragCoord.xy); vec4 a0=texelFetch(uGi0,q,0),a1=texelFetch(uGi1,q,0); float b=a0.a<.5?1.:uGiBlend;
  o0=vec4(mix(a0.rgb,e,b),1.); o1=vec4(mix(a1.rgb,dir,b),1.); }`;

  const SCENE = `${HEAD}${SKY}${WORLD}${LIGHT}${MATERIAL}
uniform int uDetail; uniform vec2 uResolution; uniform float uContrast; layout(location=0) out vec4 oColor;
float ripple(vec2 p,float t){ float s=0.; for(int i=0;i<2;i++){ vec2 q=p*(5.+float(i)*2.3)+float(i)*7.; vec2 c=floor(q); vec2 r=h22(c+floor(t*1.6+h21(c))*17.); float a=fract(t*1.6+h21(c)); float d=length(fract(q)-.25-r*.5); s+=sin(38.*(d-a*.42))*smoothstep(.09,0.,abs(d-a*.42))*(1.-a); } return s; }
void main(){ vec3 d=camRay(gl_FragCoord.xy,uResolution); Hit h=trace(uCam,d); vec3 rd=normalize(d);
  if(h.k==0){ oColor=vec4(skyColor(rd,1.),200.); gl_FragDepth=1.; return; }
  vec3 p=uCam+d*h.t,n=h.n,T,B; frame(n,h.k,T,B);
  vec3 dx=vec3(-uFwd.y,uFwd.x,0)*(uView.x/uResolution.x)/uView.z,dy=vec3(0,0,uView.y/uResolution.y)/uView.z; float dn=dot(d,n);
  vec3 px=h.t*(dx-d*dot(dx,n)/dn),py=h.t*(dy-d*dot(dy,n)/dn);
  vec2 k=h.k==1?vec2(.5,1./WH):vec2(.5); vec2 uv=matUv(p,n,h.k),gx=vec2(dot(px,T),dot(px,B))*k,gy=vec2(dot(py,T),dot(py,B))*k; float layer=layerOf(p,n,h.k);
  // LOD du relief : parallaxe proche, puis normales, puis mipmaps.
  float relief=sat(1.-h.t/5.5); 
  if(uDetail>0&&relief>0.&&h.k!=4){ int N=uDetail>1?14:8; vec2 st=vec2(dot(rd,T),dot(rd,B))*k/max(.22,-dot(rd,n))*.035*relief/float(N); float z=1.,hh=0.; for(int i=0;i<N;i++){ hh=textureGrad(uMatA,vec3(uv,layer),gx,gy).a; if(hh>=z) break; uv+=st; z-=1./float(N); } }
  vec4 A=textureGrad(uMatA,vec3(uv,layer),gx,gy),M=textureGrad(uMatB,vec3(uv,layer),gx,gy); vec3 alb=A.rgb*A.rgb; float rough=M.z,metal=M.w; vec2 nt=(M.xy*2.-1.);
  if(h.k==4){ vec2 q=vec2((p.x-p.y)*.7,p.z*.8); vec4 r1=textureLod(uMatA,vec3(q*.9,2.),1.),r2=textureLod(uMatA,vec3(q*2.7+.3,2.),1.); alb=mix(r1.rgb*r1.rgb,r2.rgb*r2.rgb,.5)*(.55+.9*r2.a); rough=.95; metal=0.; nt=(textureLod(uMatB,vec3(q*.9,2.),1.).xy*2.-1.)*1.2; }
  float ao=mix(.45,1.,A.a); float E=roofAt(p.xy+n.xy*.1).g*smoothstep(.5,1.,uRoofOpen),spec=0.; float wet=0.;
  if(h.k==1){ ao*=mix(.45,1.,smoothstep(0.,.22,p.z))*mix(.6,1.,smoothstep(0.,.2,WH-p.z)); wet=uWet*E*smoothstep(.1,.9,p.z/WH+.35); }
  else if(h.k<4){ vec2 f=fract(p.xy); ivec2 c=ivec2(floor(p.xy)); float w=1.; if(wallAt(c+ivec2(1,0))) w*=1.-.55*exp(-(1.-f.x)*9.); if(wallAt(c-ivec2(1,0))) w*=1.-.55*exp(-f.x*9.); if(wallAt(c+ivec2(0,1))) w*=1.-.55*exp(-(1.-f.y)*9.); if(wallAt(c-ivec2(0,1))) w*=1.-.55*exp(-f.y*9.); ao*=w; }
  if(h.k==2){ // sable du plateau tombé par les brèches, puis flaques aux points bas
    float dune=textureLod(uMatA,vec3(p.xy*.13,2.),3.).a*.6+textureLod(uMatA,vec3(p.yx*.31,2.),2.).a*.4; float sand=smoothstep(.45,.75,E*(.55+uSand*.5)+dune*.55-A.a*.28); float gr=h21(floor(p.xy*170.));
    float wave=sin((p.x*.8+p.y*.6)*46.+dune*34.+h21(floor(p.xy*170.))*.6); alb=mix(alb,vec3(.42,.29,.165)*(.86+gr*.28),sand); rough=mix(rough,.95,sand); nt=mix(nt,vec2(.8,.6)*wave*.075,sand); metal*=1.-sand;
    wet=uWet*smoothstep(.12,.7,E); spec=smoothstep(.52,.34,A.a*.55+dune*.45)*wet*(1.-sand*.6);
    for(int i=0;i<uOccN;i++){ float q=length(p.xy-uOcc[i].xy)/uOcc[i].z; ao*=1.-.62*exp(-q*q*1.1); } }
  alb*=mix(1.,.48,wet*(1.-metal)); rough=mix(rough,.34,wet*.7); rough=mix(rough,.07,spec); nt*=1.-spec;
  if(spec>.02&&uRain>.05&&h.t<7.) nt+=vec2(ripple(p.xy,uTime),ripple(p.yx+3.,uTime))*.10*uRain*spec;
  vec3 N=normalize(T*nt.x+B*nt.y+n*sqrt(max(.05,1.-dot(nt,nt)))),v=-rd;
  vec3 c=direct(p+n*.004,alb,rough,metal,N,v,true); vec3 g=giAt(p,N); float fr=pow(1.-sat(dot(N,v)),5.); c+=alb*(g*ao+vec3(.010,.011,.014)*uContrast)*(1.-metal*.5)+g*mix(vec3(.04),alb,metal)*ao*(1.-rough)*.8;
  if(uDetail>0&&(spec>.05||(uDetail>1&&metal>.4&&rough<.5&&h.t<6.))){ vec3 r=reflect(rd,normalize(mix(n,N,.5))); if(dot(r,n)>.01) c+=bounce(p+n*.012,r,3.5)*mix(vec3(.02),alb,metal)*mix(1.,0.,rough)*(1.-fr)+(spec>.05?bounce(p+n*.012,r,3.)*spec*(.05+.9*fr):vec3(0)); }
  oColor=vec4(min(c,vec3(60.)),h.t); gl_FragDepth=sat(h.t/60.); }`;

  /* Diffusion volumétrique : poussière, brume, faisceaux et rayons de lune par les brèches. */
  const VOLUME = `${HEAD}${SKY}${WORLD}${LIGHT}
uniform sampler2D uScene; uniform sampler3D uNoise; uniform vec2 uResolution,uWindDir; uniform int uSteps,uDetail; uniform float uFrame,uFogDensity,uRain,uParticles,uWind; layout(location=0) out vec4 oColor;
float hg(float c,float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.25; }
void main(){ vec4 s=texelFetch(uScene,ivec2(gl_FragCoord.xy),0); vec3 d=camRay(gl_FragCoord.xy,uResolution),rd=normalize(d); float len=length(d),end=min(s.a,13.); 
  if(s.a>100.) end=min((RZ-uCam.z)/max(d.z,.02),13.);
  float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*mod(uFrame,64.),vec2(.06711056,.00583715)))); vec3 acc=vec3(0); float T=1.,prev=0.; float mp=hg(dot(rd,uMoonDir),.55)+.12;
  for(int i=0;i<uSteps;i++){ float f=(float(i)+ign)/float(uSteps); float t=end*f*mix(f,1.,.35); float ds=(end*(float(i)+1.)/float(uSteps)*mix((float(i)+1.)/float(uSteps),1.,.35)-prev)*len; prev=end*(float(i)+1.)/float(uSteps)*mix((float(i)+1.)/float(uSteps),1.,.35);
    vec3 p=uCam+d*t; float E=p.z<WH?roofAt(p.xy).g*smoothstep(.5,1.,uRoofOpen):1.; vec3 w=vec3(p.xy*.35-uWindDir*uTime*(.02+uWind*.05),p.z*.5+uTime*.008); float nz=textureLod(uNoise,w,0.).b*.65+textureLod(uNoise,w*2.7,0.).g*.35;
    float den=(uFogDensity*(.35+1.3*nz*nz*2.)*(1.+1.4*exp(-p.z*4.))+uDust*E*(.10+.35*nz)+.012); vec3 l,q=vec3(0);
    vec3 a=lampAt(p,l); if(uDetail>1&&a.r>.01) a*=occlusion(p,uLampPos); q+=a*.10; q+=projAt(p,l)*.11; float m=moonAt(p); if(m>0.) q+=(uMoonColor*uMoonT*mp*1.0+vec3(.6,.7,1.)*uBolt.x*.5)*m;
    q+=giAt(vec3(p.xy,.5),vec3(0))*.35; q+=vec3(1.,.95,.85)*uFlash*.6/(1.+t*t); q*=mix(vec3(1.),vec3(1.,.72,.45),sat(uDust*E)); float e=exp(-den*ds); acc+=T*q*(1.-e)*1.25; T*=e; }
  vec3 c=s.rgb*T+acc;
  // Particules ancrées au monde : pluie sous les brèches, sable poussé par le vent, poussière dans les faisceaux.
  if(uParticles>0.){ float hl=length(d.xy); for(int i=0;i<6;i++){ float r=.85*pow(1.45,float(i)),t=r/hl; if(t>s.a&&s.a<100.) break; vec3 p=uCam+d*t; if(p.z<0.||p.z>RZ) continue; float az=atan(d.y,d.x); vec3 li; 
      vec3 L=lampAt(p,li)*.35+projAt(p,li)*.3+giAt(vec3(p.xy,.5),vec3(0))*1.2+uMoonColor*moonAt(p)*uMoonT+vec3(.012,.014,.018);
      if(uRain>.02){ vec2 lean=uWindDir*(WH-p.z)*.18*uWind; if(openAt(p.xy-lean)>.5){ float u=az*r*46.+p.z*uWind*1.2; float cid=floor(u),rn=h11(cid+float(i)*71.); float y=p.z*(1.1+rn*.5)+uTime*(5.+rn*2.)+rn*9.; float seg=fract(y),on=step(h21(vec2(cid,floor(y))),uRain*.62);
          c+=L*on*smoothstep(.11,.02,abs(fract(u)-.5-(rn-.5)*.6))*smoothstep(0.,.2,seg)*smoothstep(.5,.2,seg)*.26*uParticles; } }
      float E=roofAt(p.xy).g*uRoofOpen; if(uDust*E>.08){ vec2 g=vec2(az*r*22.-uTime*uWind*(9.+float(i)),p.z*95.+sin(uTime*2.+az*5.)*1.2); vec2 id=floor(g); float on=step(h21(id+float(i)*13.),uDust*E*.24); vec2 f=fract(g)-.5-(h22(id+3.)-.5)*.6; c+=L*vec3(1.,.75,.48)*on*smoothstep(.42,.05,length(f*vec2(1.,1.6)))*.28*uParticles; }
      vec3 m=p*(16./r)+vec3(uWindDir*uTime*.12,-uTime*.05); vec3 id=floor(m),rn=h33(id+float(i)*31.); float on=step(.93,rn.x); vec3 f=fract(m)-.5-(rn-.5)*.5; c+=lampAt(p,li)*on*smoothstep(.055,.0,length(f))*.8*uParticles; } }
  oColor=vec4(c,s.a); }`;

  /* Panorama : diffusion crépusculaire + nuages volumétriques auto-ombrés, calculé par tuiles. */
  const PANORAMA = `${HEAD}
uniform sampler3D uNoise; uniform vec2 uPanoSize,uWindDir; uniform vec3 uMoonDir,uSunDir,uMoonColor; uniform float uCloudTime,uCover,uDensity,uDust,uWind; uniform int uSteps; layout(location=0) out vec4 oColor;
float remap(float x,float a,float b){ return sat((x-a)/(b-a)); }
vec3 air(vec3 d){ float h=pow(1.-sat(d.z),5.),day=smoothstep(-.34,.02,uSunDir.z),c=dot(d,uSunDir),low=pow(1.-sat(d.z),3.); vec3 n=mix(vec3(.0022,.0046,.0125),vec3(.009,.0145,.026),h);
  vec3 dawn=mix(vec3(.05,.09,.19),mix(vec3(.30,.20,.22),vec3(1.05,.42,.13),sat(c*.6+.4)),low)*(.45+.75*sat(c*.5+.5)); n=mix(n,dawn,day*day); n+=vec3(1.3,.5,.14)*day*day*pow(sat(c),10.)*low; return mix(n,vec3(.036,.021,.0105)*(1.+day*5.),uDust*(.35+.6*h)); }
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
uniform vec4 uS0,uS1; // orientation, cible (-1 : cachée), terminé, actif · progression, désaligné, ouvert, temps
vec2 U(vec2 a,vec2 b){ return a.x<b.x?a:b; }
float sbox(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float cyl(vec3 p,float r,float h){ vec2 d=vec2(length(p.xy)-r,abs(p.z)-h); return min(max(d.x,d.y),0.)+length(max(d,0.)); }
float cylY(vec3 p,float r,float h){ return cyl(p.xzy,r,h); }
float cap(vec3 p,vec3 a,vec3 b,float r){ vec3 q=p-a,e=b-a; return length(q-e*sat(dot(q,e)/dot(e,e)))-r; }
float cone(vec3 p,vec3 a,vec3 b,float ra,float rb){ vec3 q=p-a,e=b-a; float k=sat(dot(q,e)/dot(e,e)); return (length(q-e*k)-mix(ra,rb,k))*.85; }
float ell(vec3 p,vec3 r){ float k=length(p/r); return (k-1.)*min(r.x,min(r.y,r.z)); }
float torY(vec3 p,float R,float r){ return length(vec2(length(p.xz)-R,p.y))-r; }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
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
    seal: `vec2 r=base(p,.42,.30); r=U(r,vec2(taper(p,.07,.42,vec2(.13,.07),vec2(.115,.06),.01),1.)); vec3 q=p-vec3(0,.01,.475); vec2 a=abs(q.xz); float oct=max(max(a.x,a.y),(a.x+a.y)*.7071)-.155; r=U(r,vec2(max(oct,abs(q.y)-.05)*.95,3.)); r=U(r,vec2(max(abs(oct+.012)-.009,abs(q.y)-.06),2.)); float ang=atan(q.x,q.z)/(2.*PI)+.5; r=U(r,vec2(torY(q-vec3(0,.052,0),.092,.011),uS0.z>.5?9.:ang<uS1.x?11.:4.)); r=U(r,vec2(ell(q-vec3(0,.05,0),vec3(.036,.02,.036)),4.)); for(int i=0;i<4;i++){ q.xz*=rot(PI*.25); r=U(r,vec2(sbox(q-vec3(0,.05,0),vec3(.006,.006,.074),.002),2.)); } return r;`,
    mirror: `vec2 r=base(p,.48,.32); r=U(r,vec2(cone(p,vec3(0,0,.08),vec3(0,0,.31),.05,.028),2.)); r=U(r,vec2(length(p-vec3(0,0,.17))-.055,2.)); return U(r,mirrorDisc(p,.55,vec2(.19,.25)));`,
    finalMirror: `vec2 r=base(p,.70,.36); vec3 q=vec3(abs(p.x)-.285,p.yz); r=U(r,vec2(taper(q,.07,.92,vec2(.045,.06),vec2(.035,.045),.008),1.)); r=U(r,vec2(taper(q,.92,1.0,vec2(.042,.05),vec2(.004,.004),.002),2.)); r=U(r,vec2(cone(p,vec3(0,0,.08),vec3(0,0,.36),.06,.035),2.)); r=U(r,vec2(max(max(abs(p.x)*.7+(p.z-1.04),.95-p.z),abs(p.y)-.03)*.8,4.)); return U(r,mirrorDisc(p,.66,vec2(.235,.29)));`,
    echo: `vec2 r=base(p,.58,.32); for(int i=-1;i<2;i++){ float H=i==0?.55:.40; vec3 q=p-vec3(float(i)*.18,0,0); float o=cyl(q-vec3(0,0,H*.5+.03),.062,H*.5-.03); o=max(o,-cyl(q-vec3(0,0,H),.044,.16)); r=U(r,vec2(o,1.)); r=U(r,vec2(length(vec2(length(q.xy)-.060,q.z-H))-.013,2.)); r=U(r,vec2(length(vec2(length(q.xy)-.064,q.z-.19))-.010,uS0.z>.5?9.:4.)); r=U(r,vec2(cyl(q-vec3(0,0,H-.15),.044,.004),uS0.w>.5?4.:3.)); } return r;`,
    memory: `vec2 r=base(p,.46,.30); float s=max(max(abs(p.x)-.17,abs(p.y)-.06),max(p.z-.53,-p.z+.07)); s=min(s,max(cylY(p-vec3(0,0,.50),.17,.06),-p.z+.5)); float niche=max(ell(p-vec3(0,.07,.43),vec3(.125,.07,.19)),-p.y); r=U(r,vec2(max(s,-niche)*.9,1.)); float m=uS0.z>.5?9.:uS0.w>.5?4.:5.; r=U(r,vec2(ell(p-vec3(0,.025,.485),vec3(.056,.045,.070)),m)); r=U(r,vec2(ell(p-vec3(0,.01,.33),vec3(.095,.045,.085)),m)); r=U(r,vec2(torY((p-vec3(0,.064,.43))*vec3(1.,1.,.68),.128,.008),4.)); return r;`,
    pylon: `vec2 r=base(p,.42,.42); float o=taper(p,.07,.88,vec2(.125),vec2(.078),.006); r=U(r,vec2(o,1.)); r=U(r,vec2(taper(p,.88,1.02,vec2(.078),vec2(.004),.003),2.)); vec3 q=p; if(abs(q.x)>abs(q.y)) q.xy=q.yx; q.y=abs(q.y); for(int i=0;i<3;i++){ float z=.32+float(i)*.19,w=mix(.125,.078,(z-.07)/.81); float c=min(cap(q,vec3(-.06,w,z),vec3(0,w-.004,z+.035),.008),cap(q,vec3(.06,w,z),vec3(0,w-.004,z+.035),.008)); r=U(r,vec2(c,uS0.z>.5?9.:4.)); } return r;`,
    bell: `float R=mix(.165,.10,smoothstep(.06,.24,p.z))*sqrt(max(.0,1.-pow(sat((p.z-.20)/.215),3.))); float o=max(length(p.xy)-R,max(.06-p.z,p.z-.41))*.7; o=max(o,-(max(length(p.xy)-R+.016,p.z-.38))*.7); vec2 r=vec2(o,2.); r=U(r,vec2(length(vec2(length(p.xy)-.166,p.z-.072))-.013,2.)); r=U(r,vec2(length(vec2(length(p.xy)-.107,p.z-.25))-.007,4.)); r=U(r,vec2(torY(p-vec3(0,0,.435),.03,.010),2.)); r=U(r,vec2(length(p-vec3(0,0,.055))-.03,2.)); r=U(r,vec2(sbox(p-vec3(0,0,.012),vec3(.18,.18,.012),.004),1.)); return U(r,marks(p,.185,.03));`,
    portal: `vec3 q=vec3(abs(p.x)-.37,p.yz); float o=taper(q,0.,1.0,vec2(.085,.13),vec2(.065,.11),.012); vec2 r=vec2(o,1.); r=U(r,vec2(sbox(p-vec3(0,0,1.0),vec3(.44,.13,.06),.01),1.)); r=U(r,vec2(sbox(p-vec3(0,0,1.085),vec3(.47,.16,.022),.012),1.)); vec3 w=p-vec3(0,.14,1.0); r=U(r,vec2(length(w)-.032,4.)); r=U(r,vec2(ell(vec3(abs(w.x)-.14,w.yz),vec3(.11,.012,.026)),2.));
      if(uS1.z>.5){ r=U(r,vec2(sbox(p-vec3(0,-.10,.48),vec3(.30,.01,.47),.0),12.)); r=U(r,vec2(sbox(vec3(abs(p.x)-.285,p.y-.10,p.z-.47),vec3(.008,.012,.46),.004),4.)); vec3 a=p-vec3(0,.03,.17); r=U(r,vec2(max(max(abs(a.x)+a.z-.05,-a.z-.03),abs(a.y)-.012)*.7,4.)); r=U(r,vec2(sbox(a-vec3(0,0,-.05),vec3(.022,.012,.03),.003),4.)); }
      else { r=U(r,vec2(sbox(p-vec3(0,-.01,.47),vec3(.30,.045,.47),.004),3.)); for(int i=0;i<3;i++) r=U(r,vec2(sbox(p-vec3(0,.045,.32+float(i)*.18),vec3(.30,.018,.018),.006),2.)); vec3 a=p-vec3(0,.07,.50); r=U(r,vec2(max((abs(a.x)+abs(a.z))*.7071-.06,abs(a.y)-.018)*.9,4.)); } return r;`,
    inscription: `vec2 r=base(p,.60,.28); float s=taper(p,.07,.47,vec2(.26,.05),vec2(.225,.035),.012); float y=.05-(p.z-.07)*.0375; for(int i=0;i<4;i++){ float z=.40-float(i)*.075; float n=floor((p.x+.2)/.05); float c=sbox(vec3(mod(p.x+.2,.05)-.025,p.y-y,p.z-z),vec3(.008+.009*h21(vec2(n,float(i)+3.)),.014,.010+.010*h21(vec2(n+7.,float(i)))),.002); if(abs(p.x)<.19) s=max(s,-c); } r=U(r,vec2(s*.9,1.)); r=U(r,vec2(sbox(p-vec3(0,.012,.475),vec3(.225,.036,.010),.004),4.)); return r;`,
    archive: `vec3 q=vec3(abs(p.x),p.y,p.z-.14); q.xy=rot(-.32)*q.xy; vec2 r=vec2(sbox(q-vec3(.066,0,0),vec3(.066,.006,.125),.003),5.); r=U(r,vec2(sbox(q-vec3(.068,-.010,0),vec3(.071,.004,.132),.003),7.)); r=U(r,vec2(cap(p,vec3(0,-.006,.012),vec3(0,-.006,.268),.009),4.)); return r;`,
    oil: `vec2 r=vec2(sbox(p-vec3(0,0,.115),vec3(.075,.052,.10),.022),13.); r=U(r,vec2(cone(p,vec3(0,0,.20),vec3(0,0,.245),.05,.022),13.)); r=U(r,vec2(cyl(p-vec3(0,0,.268),.024,.018),2.)); vec3 q=p-vec3(.085,0,.165); r=U(r,vec2(torY(q*vec3(1.4,1.,1.),.048,.008),2.)); r=U(r,vec2(sbox(p-vec3(0,.052,.11),vec3(.048,.004,.045),.004),5.)); r=U(r,vec2(ell(p-vec3(0,.056,.108),vec3(.014,.006,.024)),4.)); return r;`,
    flash: `vec3 q=p-vec3(0,0,.055); q.yz=rot(.35)*q.yz; float s=sbox(q,vec3(.13,.014,.046),.006); for(int i=-1;i<2;i++) s=max(s,-cap(q,vec3(float(i)*.06-.012,.018,-.03),vec3(float(i)*.06+.012,.018,.03),.006)); vec2 r=vec2(s,14.); return U(r,vec2(sbox(q-vec3(.112,.012,.028),vec3(.014,.006,.012),.002),4.));`,
    ushabti: `float R=.13*smoothstep(-.1,.16,p.z)*(1.-.42*smoothstep(.45,.70,p.z)); vec3 q=p; float b=(length(vec2(q.x,q.y*1.35))-R)*.75; b=max(b,max(-p.z,p.z-.68)); vec2 r=vec2(b,1.); r=U(r,vec2(sbox(p-vec3(0,.02,.02),vec3(.12,.12,.02),.006),1.)); r=U(r,vec2(ell(p-vec3(0,.015,.715),vec3(.072,.075,.092)),15.)); vec3 h=vec3(abs(p.x)-.085,p.y+.01,p.z-.66); r=U(r,vec2(sbox(h,vec3(.028,.05,.105),.02),2.)); r=U(r,vec2(ell(p-vec3(0,-.02,.765),vec3(.092,.082,.066)),2.)); r=U(r,vec2(min(cap(p,vec3(-.10,.075,.47),vec3(.06,.105,.53),.022),cap(p,vec3(.10,.075,.47),vec3(-.06,.105,.53),.022)),1.)); r=U(r,vec2(cap(p,vec3(0,.082,.655),vec3(0,.088,.60),.012),4.)); r=U(r,vec2(length(vec3(abs(p.x)-.028,p.y-.080,p.z-.725))-.0075,8.)); return r;`,
    scarabs: `vec2 r=vec2(9.,7.); for(int i=0;i<7;i++){ float f=float(i),a=f*2.4+uS1.w*(.5+.2*mod(f,3.)),d=.035+.018*f; vec3 q=p-vec3(cos(a)*d*1.15,sin(a)*d,.022+max(0.,sin(uS1.w*2.+f*3.))*.05*mod(f,2.)); float hd=a+1.57; q.xy=rot(-hd)*q.xy; float s=.75+.35*h11(f+2.); q/=s; float b=ell(q-vec3(0,0,.008),vec3(.042,.029,.023)); b=max(b,.0015-abs(q.y)); b=min(b,ell(q-vec3(.040,0,.004),vec3(.017,.020,.014))); vec3 l=vec3(q.x,abs(q.y),q.z); for(int j=-1;j<2;j++){ float w=sin(uS1.w*22.+float(j)*2.+f)*.006; b=min(b,cap(l,vec3(float(j)*.018,.018,.004),vec3(float(j)*.032+w,.052,-.016),.0032)); } r=U(r,vec2(b*s*.8,16.)); r=U(r,vec2((length(vec3(q.x-.052,abs(q.y)-.008,q.z-.008))-.0035)*s,8.)); } return r;`,
    jackal: `float g=uS1.w*7.; vec2 r=vec2(ell(p-vec3(0,-.10,.27),vec3(.085,.19,.085)),7.); r=U(r,vec2(ell(p-vec3(0,.03,.285),vec3(.082,.10,.098)),7.)); r=U(r,vec2(cone(p,vec3(0,.07,.32),vec3(0,.14,.415),.055,.04),7.)); r=U(r,vec2(ell(p-vec3(0,.155,.425),vec3(.044,.056,.042)),7.)); r=U(r,vec2(cone(p,vec3(0,.18,.415),vec3(0,.275,.395),.028,.014),7.)); vec3 e=vec3(abs(p.x),p.yz); r=U(r,vec2(cone(e,vec3(.026,.135,.45),vec3(.046,.115,.545),.020,.003),7.)); for(int i=0;i<2;i++){ float y=i==0?.06:-.22,w=sin(g+float(i)*1.6)*.05*sign(p.x); r=U(r,vec2(min(cone(e,vec3(.055,y,.25),vec3(.058,y+w*.5,.12),.034,.018),cone(e,vec3(.058,y+w*.5,.12),vec3(.058,y+w+.012,.012),.018,.013)),7.)); } r=U(r,vec2(cone(p,vec3(0,-.27,.28),vec3(sin(g*.4)*.04,-.36,.10),.024,.012),7.)); r=U(r,vec2(torY((p-vec3(0,.085,.345)).xzy*vec3(1,1,1),.052,.010),2.)); r=U(r,vec2(length(vec3(abs(p.x)-.024,p.y-.198,p.z-.437))-.0075,8.)); return r;`,
    scribe: `float a=atan(p.y,p.x),R=mix(.175,.075,smoothstep(.0,.62,p.z)); float f=sin(a*9.+p.z*3.)*.010*(1.-smoothstep(.3,.65,p.z)); float b=(length(vec2(p.x,p.y*1.2))-R-f)*.7; b=max(b,max(-p.z,p.z-.63)); vec2 r=vec2(b,17.); vec3 q=vec3(abs(p.x),p.yz); r=U(r,vec2(ell(p-vec3(0,0,.60),vec3(.115,.06,.045)),17.)); r=U(r,vec2(cone(p,vec3(0,0,.62),vec3(0,.005,.69),.034,.03),15.)); r=U(r,vec2(ell(p-vec3(0,.012,.745),vec3(.056,.060,.080)),15.)); r=U(r,vec2(min(cone(q,vec3(.11,0,.59),vec3(.125,.05,.44),.030,.024),cone(q,vec3(.125,.05,.44),vec3(.05,.125,.42),.024,.014)),17.)); r=U(r,vec2(sbox(p-vec3(0,.135,.42),vec3(.085,.006,.055),.003),5.)); r=U(r,vec2(min(cap(p,vec3(-.09,.135,.475),vec3(.09,.135,.475),.012),cap(p,vec3(-.09,.135,.365),vec3(.09,.135,.365),.012)),5.)); r=U(r,vec2(length(vec3(abs(p.x)-.024,p.y-.066,p.z-.757))-.0048,8.)); return r;`,
    veiled: `float a=atan(p.y,p.x),t=uS1.w,z=p.z; float R=mix(.215,.082,smoothstep(.02,.58,z)); float f=(sin(a*11.+sin(z*7.+t)*1.4)*.016+sin(a*5.-t*.8)*.012)*(1.-smoothstep(.35,.66,z)); vec3 q=p-vec3(sin(t*.9+z*4.)*.012,0,.02+.014*sin(t*1.3)); float b=(length(q.xy)-R-f)*.55; b=max(b,max(.02+.025*sin(a*7.+t)-q.z,q.z-.60)); vec2 r=vec2(b,18.); r=U(r,vec2(ell(q-vec3(0,.0,.665),vec3(.096,.094,.118)),18.)); r=U(r,vec2(cone(vec3(abs(q.x),q.yz),vec3(.07,.02,.50),vec3(.10,.12,.36),.035,.05),18.)); r=U(r,vec2(length(vec3(abs(p.x)-.032,q.y-.088,q.z-.672))-.0085,8.)); return r;`,
    pharaoh: `float z=p.z; vec2 r=vec2(taper(p,0.,.44,vec2(.15,.10),vec2(.095,.07),.03),17.); r=U(r,vec2(max(max(abs(p.x)-.055+(.4-z)*.02,abs(p.y-.085+(z)*.05)-.022),abs(z-.27)-.17)*.8,2.)); r=U(r,vec2(taper(p,.42,.70,vec2(.095,.065),vec2(.165,.085),.04),15.)); r=U(r,vec2(ell(p-vec3(0,.0,.695),vec3(.185,.095,.038)),2.)); r=U(r,vec2(max(abs(length(vec2(p.x,(p.y)*1.4))-.105)-.02,abs(z-.45)-.022)*.8,2.)); vec3 q=vec3(abs(p.x),p.yz); r=U(r,vec2(min(cone(q,vec3(.175,0,.68),vec3(.185,.05,.52),.036,.028),cone(q,vec3(.185,.05,.52),vec3(.05,.125,.56),.028,.02)),15.)); r=U(r,vec2(cap(q,vec3(.05,.13,.50),vec3(.13,.12,.78),.010),4.)); r=U(r,vec2(ell(p-vec3(0,.02,.805),vec3(.062,.070,.082)),15.)); r=U(r,vec2(ell(p-vec3(0,-.02,.835),vec3(.105,.085,.085)),19.)); r=U(r,vec2(taper(vec3(q.x-.088,q.y,q.z),.66,.86,vec2(.030,.035),vec2(.036,.045),.012),19.)); r=U(r,vec2(cone(p,vec3(0,.075,.745),vec3(0,.082,.665),.013,.017),2.)); r=U(r,vec2(cone(p,vec3(0,-.01,.89),vec3(0,-.02,1.03),.055,.030),2.)); r=U(r,vec2(length(p-vec3(0,-.02,1.03))-.034,4.)); r=U(r,vec2(cone(p,vec3(0,.078,.86),vec3(0,.095,.915),.012,.018),4.)); r=U(r,vec2(length(vec3(abs(p.x)-.025,p.y-.084,p.z-.815))-.0085,8.)); return r;`
  };
  const FAMILY = Object.freeze({ door: 'portal', exit: 'portal' });
  const family = type => FAMILY[type] || (Object.hasOwn(MAPS, type) ? type : 'inscription');

  const objectShader = type => `${HEAD}${SKY}${WORLD}${LIGHT}${MATERIAL}
uniform sampler3D uNoise; uniform vec2 uResolution; uniform vec4 uObject; uniform vec3 uAccent; uniform float uHeight,uRadius,uYaw,uLegible,uEye; uniform int uObjectSteps,uDetail; layout(location=0) out vec4 oColor;
${SDF}
vec2 map(vec3 p){ ${MAPS[type]} }
void main(){ vec3 d=camRay(gl_FragCoord.xy,uResolution); float len=length(d); vec3 rd=d/len; float cy=cos(uYaw),sy=sin(uYaw); vec3 X=vec3(sy,-cy,0),Y=vec3(cy,sy,0),Z=vec3(0,0,1); // X = droite vue par le joueur : l'aiguille des miroirs en dépend
  vec3 q=uCam-uObject.xyz; vec3 o=vec3(dot(q,X),dot(q,Y),q.z),r=vec3(dot(rd,X),dot(rd,Y),rd.z); vec3 c=vec3(0,0,uHeight*.5); float b=dot(o-c,r),e=dot(o-c,o-c)-uRadius*uRadius,disc=b*b-e; if(disc<0.) discard; disc=sqrt(disc); float t=max(.02,-b-disc),end=-b+disc; vec2 h; bool hit=false; float eps=max(.0006,t*.0006);
  for(int i=0;i<uObjectSteps;i++){ h=map(o+r*t); if(h.x<eps){ hit=true; break; } t+=h.x*.92; if(t>end) break; } if(!hit) discard;
  vec3 lp=o+r*t; float m=h.y; vec2 k=vec2(1,-1); float ep=max(.0012,t*.0009); vec3 n=normalize(k.xyy*map(lp+k.xyy*ep).x+k.yyx*map(lp+k.yyx*ep).x+k.yxy*map(lp+k.yxy*ep).x+k.xxx*map(lp+k.xxx*ep).x);
  float ao=1.; if(uDetail>0){ ao=0.; for(int i=1;i<4;i++){ float s=.022*float(i); ao+=(s-map(lp+n*s).x)/pow(1.8,float(i)); } ao=sat(1.-ao*9.); }
  vec4 nz=textureLod(uNoise,lp*2.3+uObject.xyx*.37,0.),nf=textureLod(uNoise,lp*7.,0.); float g=nz.r*.5+nf.g*.5; vec3 alb=vec3(.23,.175,.115)*(.5+.95*g),em=vec3(0); float ro=.85,me=0.; n=normalize(n+(nf.xyz-.45)*(m>5.5&&m<6.5?.012:.24));
  if(m<1.5){ alb*=mix(.55,1.,smoothstep(.15,.4,nz.g+.12)); } else if(m<2.5){ alb=mix(vec3(.60,.37,.13),vec3(.16,.28,.21),smoothstep(.55,.78,nz.a*.6+nf.g*.5)*.75); me=.9; ro=.30+.3*g; } else if(m<3.5){ alb=vec3(.075,.058,.042)*(.7+.6*g); ro=.6; }
  else if(m<4.5){ alb=uAccent*.22; em=uAccent*(uS0.w>.5?1.5:.42); ro=.5; } else if(m<5.5){ alb=vec3(.60,.50,.33)*(.7+.5*g); if(lp.z>.02&&fract(lp.z*28.)<.32&&nz.g>.32) alb*=.5; ro=.9; } else if(m<6.5){ alb=vec3(.80,.70,.52); me=1.; ro=.07+.16*smoothstep(.45,.8,g); }
  else if(m<7.5){ alb=vec3(.040,.030,.026)*(.6+g); ro=.5; } else if(m<8.5){ em=uEye>.5?vec3(3.2,3.0,2.2):vec3(2.0,.50,.05); } else if(m<9.5){ alb=vec3(.3,.6,.4); em=vec3(.32,1.15,.60); } else if(m<10.5){ alb=vec3(.5,.2,.1); em=vec3(1.1,.36,.16); } else if(m<11.5){ em=vec3(2.3,1.8,.85); } else if(m<12.5){ alb=vec3(.002); em=uAccent*.05*smoothstep(.0,.9,1.-lp.z); }
  else if(m<13.5){ alb=vec3(.42,.17,.045)*(.6+.8*g); me=.55; ro=.38; } else if(m<14.5){ alb=vec3(.62,.67,.70)*(.8+.3*g); me=.9; ro=.33; } else if(m<15.5){ alb=vec3(.20,.155,.105)*(.35+1.1*g)*mix(.45,1.,smoothstep(.2,.42,nz.g)); ro=.6; } else if(m<16.5){ alb=mix(vec3(.03,.12,.13),vec3(.10,.05,.14),n.x*.5+.5); me=.8; ro=.24; } else if(m<17.5){ alb=vec3(.062,.045,.034)*(.4+1.1*g); ro=.92; } 
  else if(m>19.5){ alb=vec3(.45,.38,.25); em=uAccent*.45+vec3(.16,.13,.08); ro=.5; }
  else if(m<18.5){ alb=vec3(.27,.265,.25)*(.35+.9*g)*mix(.35,1.,smoothstep(.04,.45,lp.z)); ro=.95; em=vec3(.10,.11,.13)*pow(1.-sat(dot(n,-r)),2.5); } else { float s=step(.5,fract(lp.z*17.+abs(lp.x)*3.)); alb=mix(vec3(.62,.40,.12),vec3(.03,.07,.22),s); me=.7*(1.-s); ro=.35; }
  vec3 N=X*n.x+Y*n.y+Z*n.z,wp=uCam+rd*t; vec3 v=-rd; vec3 col=direct(wp+N*.01,alb,ro,me,N,v,false)+alb*(giAt(wp,N)+uLegible*.022)*ao*(1.-me*.4)+em;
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
${SDF.replace(/uniform vec4 uS0,uS1;.*\n/, '')}
vec2 map(vec3 p){ vec3 q=p; q.x-=.06; vec2 r=vec2(cyl(q-vec3(0,0,.36),.145,.045),2.); r=U(r,vec2(cone(q,vec3(0,0,.40),vec3(0,0,.47),.12,.075),2.)); r=U(r,vec2(max(length(q.xy)-.105,abs(q.z-.60)-.13),20.)); float cage=9.; for(int i=0;i<4;i++){ float a=float(i)*PI*.5+.5; cage=min(cage,cap(q,vec3(cos(a)*.115,sin(a)*.115,.46),vec3(cos(a)*.115,sin(a)*.115,.75),.009)); } cage=min(cage,length(vec2(length(q.xy)-.115,q.z-.60))-.008); r=U(r,vec2(cage,2.)); r=U(r,vec2(cone(q,vec3(0,0,.74),vec3(0,0,.84),.135,.045),2.)); r=U(r,vec2(cyl(q-vec3(0,0,.865),.05,.025),2.)); r=U(r,vec2(torY(q-vec3(0,0,.915),.045,.010),2.));
  r=U(r,vec2(cone(p,vec3(.07,.0,.33),vec3(.10,-.02,.12),.055,.06),3.)); for(int i=0;i<4;i++){ float z=.29-float(i)*.058; r=U(r,vec2(min(cap(p,vec3(-.015,.05,z),vec3(.07,.095,z+.008),.031),cap(p,vec3(.07,.095,z+.008),vec3(.15,.045,z),.030)),21.)); } r=U(r,vec2(cap(p,vec3(.16,.02,.16),vec3(.085,.085,.335),.036),21.)); r=U(r,vec2(ell(p-vec3(.15,-.02,.17),vec3(.085,.075,.14)),21.)); r=U(r,vec2(cone(p,vec3(.19,-.03,.09),vec3(.42,-.12,-.22),.085,.13),22.)); r=U(r,vec2(cone(p,vec3(.185,-.03,.10),vec3(.215,-.04,.06),.098,.102),17.));
  vec3 b=p-vec3(-.245,0,.40); b.xz=rot(-.12)*b.xz; r=U(r,vec2(sbox(b,vec3(.125,.06,.165),.018),3.)); r=U(r,vec2(max(abs(sbox(b,vec3(.128,.064,.168),.018))-.004,.045-abs(b.y)),2.)); vec3 k=b-vec3(0,.062,.045); r=U(r,vec2(max(length(k.xz)-.078,abs(k.y)-.006),5.)); r=U(r,vec2(length(vec2(length(k.xz)-.080,k.y))-.009,2.)); float a=uState.z; r=U(r,vec2(cap(k,vec3(0,.012,0),vec3(sin(a)*.056,.012,cos(a)*.056),.007),23.)); r=U(r,vec2(sbox(b-vec3(0,.062,-.095),vec3(.062,.006,.013),.004),23.)); r=U(r,vec2(cap(p,vec3(-.13,-.02,.30),vec3(.02,.0,.20),.016),3.)); if(uWitness.x>.5) r=U(r,vec2(length(b-vec3(-.09,.064,.135))-.017,24.)); if(uWitness.y>.5) r=U(r,vec2(min(cap(b,vec3(.05,.066,.15),vec3(.075,.066,.115),.007),cap(b,vec3(.075,.066,.115),vec3(.10,.066,.15),.007)),24.)); return r; }
void main(){ vec2 s=(vec2(gl_FragCoord.x,uOutput.y-gl_FragCoord.y)-uLayout.xy)/uLayout.z; vec3 o=vec3(s.x,1.,-s.y),r=normalize(vec3(.0,-1.,-.22)); o.z+=.22; float t=0.; vec2 h; bool hit=false; float near_=9.; for(int i=0;i<64;i++){ h=map(o+r*t); near_=min(near_,h.x); if(h.x<.0012){ hit=true; break; } t+=h.x*.9; if(t>2.) break; } float px=1.4/uLayout.z; float glow=uState.x*exp(-length(vec2(s.x-.06,-s.y-.60))*7.); vec3 flame=vec3(1.,.55,.2);
  if(!hit){ float cover=1.-smoothstep(0.,px*1.6,near_); oColor=vec4(pow(sat(flame*glow*.55),vec3(.6))*uBrightness*.35,cover*.5); return; }
  vec3 p=o+r*t; vec2 k=vec2(1,-1)*.0016; vec3 n=normalize(k.xyy*map(p+k.xyy).x+k.yyx*map(p+k.yyx).x+k.yxy*map(p+k.yxy).x+k.xxx*map(p+k.xxx).x); vec4 nz=textureLod(uNoise,p*2.,0.),nf=textureLod(uNoise,p*6.,0.); float g=nz.r*.5+nf.g*.5,m=h.y; vec3 a=vec3(.3),e=vec3(0); float me=0.,ro=.7;
  if(m<2.5){ a=mix(vec3(.55,.35,.14),vec3(.14,.20,.15),smoothstep(.5,.8,nf.g*.7+nz.a*.4)*.6); me=.9; ro=.3+.25*g; } else if(m<3.5){ a=vec3(.055,.045,.038)*(.7+.6*g); ro=.55; } else if(m<5.5){ a=vec3(.42,.36,.24); } else if(m<17.5){ a=vec3(.16,.085,.04); } else if(m<20.5){ float f=length((p-vec3(.06,0,.57))*vec3(2.6,2.6,1.)); a=vec3(.05,.06,.06); e=uState.x*(flame*1.5*exp(-f*7.)+vec3(3.,2.,.9)*smoothstep(.11,.03,f)+flame*.20); ro=.1; } else if(m<21.5){ a=vec3(.40,.215,.125)*(.75+.35*g); ro=.62; } else if(m<22.5){ a=vec3(.24,.20,.14)*(.6+.6*g)*(.85+.15*sin(dot(p,vec3(230.,0.,230.)))); ro=.95; } else if(m<23.5){ e=uSignal*1.1; } else e=vec3(1.4,1.35,1.2);
  vec3 L=vec3(.06,.10,.60)-p; float d=length(L); L/=d; vec3 V=-r,c=a*uAmbient*(1.2+n.z*.5)+e; vec3 li=flame*uState.x*(m>19.5&&m<20.5?0.:1.)*.42/(d*d*7.+.12); vec3 H=normalize(L+V); c+=li*(a*(1.-me)*sat(dot(n,L)*.8+.2)+mix(vec3(.04),a,me)*pow(sat(dot(n,H)),mix(70.,8.,ro))*2.); vec3 K=normalize(vec3(-.4,.7,.6)); c+=(uAmbient*2.+vec3(.02,.022,.028))*(a*sat(dot(n,K))+mix(vec3(.04),a,me)*pow(sat(dot(n,normalize(K+V))),24.)); if(m>19.5&&m<20.5) c+=(uAmbient+.06)*pow(1.-sat(dot(n,V)),3.)*.6;
  c+=flame*glow*.05; c=sat((c*1.45*(2.51*c*1.45+.03))/(c*1.45*(2.43*c*1.45+.59)+.14)); c=pow(c,vec3(1./2.2)); c=(c-.5)*uContrastGain+.5; oColor=vec4(c*uBrightness,1.); }`;

  return Object.freeze({ FULLSCREEN, OBJECT_VERTEX, GI, SCENE, VOLUME, PANORAMA, NOISE, SURFACE, TEMPORAL, BLOOM, FINAL, VIEWMODEL, MAPS, family, objectShader });
});
