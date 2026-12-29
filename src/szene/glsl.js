// Alle Shader. LICHT ist die gemeinsame Beleuchtung: bis zu vier Kerzen, dazu blaues Abendlicht von links.

export const KERZEN = 4;

const KOPF = `#version 300 es
precision highp float; precision highp int;
`;

const RAUSCHEN = `
// Zufall aus den Bits der Zahl, nicht aus Kommarechnung: Die runden Handy-Chips verschieden, dann reißt das Muster an den Zellgrenzen.
float hash(vec2 p){ uvec2 q=floatBitsToUint(p)*uvec2(1597334677u,3812015801u); uint h=(q.x^q.y)*1597334677u; h^=h>>15; h*=2246822519u; h^=h>>13; return float(h>>8)/16777216.; }
float rausch(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*rausch(p); p=p*2.03+17.1; a*=.5; } return s; }
`;

const LICHT = `
uniform vec3 uOrt; uniform vec4 uKerze[${KERZEN}]; uniform float uZeit;
vec3 linear(vec3 c){ return c*c*(c*.305+.695)+c*.0125; }
vec3 entwickle(vec3 c){ // Tonwertkurve und Gamma
  c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
  return pow(clamp(c,0.,1.),vec3(.4545)); }
vec3 beleuchte(vec3 p, vec3 n, vec3 alb, float rau, float spek, float grund){
  vec3 v=normalize(uOrt-p);
  vec3 c=alb*(vec3(.30,.27,.27)*grund+vec3(.10,.15,.20)*max(dot(n,normalize(vec3(-.6,.7,-.35))),0.)*grund);
  float pot=2./(rau*rau*rau*rau+1e-3);
  for(int i=0;i<${KERZEN};i++){
    if(uKerze[i].w<=0.) continue;
    vec3 d=uKerze[i].xyz-p; float r2=dot(d,d); d*=inversesqrt(r2);
    float a=uKerze[i].w/(1.+r2*.055);
    float nl=max(dot(n,d)*.75+.25,0.);
    vec3 h=normalize(d+v);
    float s=pow(max(dot(n,h),0.),pot)*(pot+2.)*.04*spek;
    c+=a*vec3(1.,.66,.34)*(alb*nl+s*max(dot(n,d),0.)*2.);
  }
  return c; }
`;

const PROJEKTION = `
uniform mat3 uBlick; uniform vec3 uKam; uniform vec2 uFov;
vec4 projiziere(vec3 w){ vec3 d=w-uKam; vec3 k=vec3(dot(d,uBlick[0]),dot(d,uBlick[1]),dot(d,uBlick[2]));
  const float n=1.,f=300.; return vec4(k.x/uFov.x,k.y/uFov.y,(f+n)/(f-n)*k.z-2.*f*n/(f-n),k.z); }
`;

export const VOLLBILD_VS = KOPF + `out vec2 vS;
void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); vS=p; gl_Position=vec4(p,1.,1.); }`;

// ---------- Holz: einmal in eine Textur gebacken. Farbe in rgb, Höhe in a. 4 Bohlen, 8 Einheiten lang ----------
export const HOLZ_FS = KOPF + RAUSCHEN + `
in vec2 vS; out vec4 o;
void main(){
  vec2 q=(vS*.5+.5)*vec2(4.,8.);
  float brett=floor(q.x), u=fract(q.x)-.5, v=q.y, z=hash(vec2(brett,7.3));
  float s=z*91.;
  // Jahresringe: langgezogen und verworfen, an Ästen herumgelenkt
  float x=u*1.1+(fbm(vec2(v*.13+s,brett*3.1))-.5)*1.1+(fbm(vec2(u*2.2+s,v*.22))-.5)*.5+(rausch(vec2(u*9.+s,v*.7))-.5)*.035;
  float astDunkel=0.;
  for(int i=0;i<2;i++){
    vec2 a=vec2(hash(vec2(brett,float(i)+1.))-.5,hash(vec2(brett,float(i)+9.))*8.);
    if(hash(vec2(brett+3.,float(i)+5.))<.45) continue;
    vec2 d=(vec2(u,v)-a*vec2(.7,1.))*vec2(1.,.42); float l=length(d);
    x+=sign(d.x+.001)*.2*exp(-l*l*60.)*(1.-smoothstep(0.,.06,abs(d.x))*.3);
    x=mix(x,l*3.2,exp(-l*l*150.)); astDunkel+=exp(-l*l*900.);
  }
  float ringe=x*12.; float r=fract(ringe); float ring=smoothstep(0.,.75,r)*(1.-smoothstep(.86,1.,r));
  float stark=.55+.45*rausch(vec2(floor(ringe)*3.7,s));
  float faser=rausch(vec2(u*150.+s,v*3.5))*.6+rausch(vec2(u*320.,v*8.+s))*.4;
  float pore=smoothstep(.72,.95,rausch(vec2(u*230.+s,v*4.2+rausch(vec2(u*40.,s))*9.)))*(.3+.7*ring);
  vec3 hell=mix(vec3(.845,.655,.435),vec3(.785,.565,.345),z), dunkel=mix(vec3(.665,.445,.255),vec3(.60,.385,.21),z);
  vec3 c=mix(hell,dunkel,ring*stark*.62);
  c*=.90+.18*faser; c*=.88+.24*fbm(vec2(u*2.+s,v*.5));
  c=mix(c,vec3(.25,.125,.055),pore*.38+clamp(astDunkel,0.,1.)*.75);
  float rand=.5-abs(u); float fuge=1.-smoothstep(.004,.012,rand); float fase=1.-smoothstep(.0,.035,rand);
  c=mix(c,vec3(.10,.05,.028),fuge*.92); c*=1.-fase*.12;
  float h=.72-pore*.16-ring*.03+faser*.05-fase*.25-fuge*.4;
  o=vec4(c,clamp(h,0.,1.)); }`;

// ---------- Tisch und Zimmer dahinter ----------
export const TISCH_FS = KOPF + RAUSCHEN + LICHT + `
in vec2 vS; out vec4 o;
uniform mat3 uBlick; uniform vec3 uKam; uniform vec2 uFov; uniform sampler2D uHolz; uniform float uKante; uniform vec4 uFuss[${KERZEN}];
vec3 zimmer(vec3 r){
  float hoch=r.y/-r.z, quer=r.x/-r.z;
  vec3 c=mix(vec3(.0075,.0125,.016),vec3(.0022,.0055,.0085),smoothstep(-.4,-.15,hoch));
  c+=vec3(.020,.0075,.002)*exp(-dot(vec2(quer*1.6,(hoch+.36)*2.4),vec2(quer*1.6,(hoch+.36)*2.4))*16.);
  // Lichterkette, stark unscharf
  for(int i=0;i<15;i++){
    float t=float(i)/14.*2.-1., z=hash(vec2(float(i),3.7));
    vec2 m=vec2(t*.33+.02*(z-.5),-.205-.040*abs(sin(t*4.7))+.014*(hash(vec2(z,2.))-.5));
    float rad=.0085+.0065*z, l=length(vec2(quer,hoch)-m);
    float scheibe=1.-smoothstep(rad*.82,rad,l); float ringe=smoothstep(rad*.55,rad*.95,l)*.5+.5;
    float an=.55+.45*sin(uZeit*(.5+z)+z*40.);
    c+=mix(vec3(1.,.52,.18),vec3(1.,.72,.4),z)*scheibe*ringe*(.05+.16*an*z);
  }
  return c; }
void main(){
  vec3 r=normalize(uBlick[0]*vS.x*uFov.x+uBlick[1]*vS.y*uFov.y+uBlick[2]);
  vec3 c; float t=-uKam.y/r.y; vec3 p=uKam+r*t;
  if(r.y>=-1e-3||p.z<uKante){ // hinter der Tischkante
    vec3 k=uKam+r*((uKante-uKam.z)/r.z);
    c=zimmer(r);
    o=vec4(entwickle(c),1.); return; }
  vec2 uv=p.xz/vec2(10.4,20.8); const vec2 e=vec2(1./1024.,1./2048.);
  vec4 h=texture(uHolz,uv);
  float hx=texture(uHolz,uv+vec2(e.x*1.5,0.)).a-h.a, hz=texture(uHolz,uv+vec2(0.,e.y*1.5)).a-h.a;
  float nah=smoothstep(70.,25.,t);
  vec3 n=normalize(vec3(-hx*1.1*nah,1.,-hz*1.1*nah));
  float kante=1.-smoothstep(0.,.35,p.z-uKante); n=normalize(n+vec3(0.,0.,-kante*.9));
  float schatten=1.;
  for(int i=0;i<${KERZEN};i++){ if(uFuss[i].w<=0.) continue; float l=length(p.xz-uFuss[i].xz)/uFuss[i].w; schatten*=1.-.62*(1.-smoothstep(.75,1.75,l)); }
  c=beleuchte(p,n,linear(h.rgb),.42-.1*h.a,.30*h.a,.62*schatten)*mix(schatten,1.,.35);
  float rand=dot(vS,vS); c*=1.-.20*rand;
  o=vec4(entwickle(c)+(hash(gl_FragCoord.xy+fract(uZeit))-.5)/200.,1.); }`;

// ---------- Karten, Schatten und Lichthöfe: ein einziger Aufruf mit vielen Exemplaren ----------
//  art 0 Karte, 1 Schatten, 2 Lichthof (Rechteck), 3 Lichtpunkt
export const KARTE_VS = KOPF + PROJEKTION + `
layout(location=0) in vec2 aP;
layout(location=1) in vec4 iOrt; layout(location=2) in vec4 iDreh; layout(location=3) in vec4 iArt; layout(location=4) in vec4 iFarbe;
uniform float uKH; // Kartenhöhe
out vec2 vL; out vec3 vW; out vec3 vN; flat out vec4 vArt; flat out vec4 vFarbe;
vec3 dreh(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){
  int art=int(iArt.x+.5); vec2 halb=vec2(.5,uKH*.5); vec3 l; vec3 n=vec3(0,0,1);
  if(art==0){ l=vec3(aP*2.*halb,0.); float b=iFarbe.w; l.z=b*(l.x*l.x-.08); n=normalize(vec3(-2.*b*l.x,0.,1.)); }
  else if(art==1){ l=vec3(aP*2.*(halb+iArt.z*1.6),0.); }
  else if(art==2){ halb=vec2(iFarbe.w,uKH*.5); l=vec3(aP*2.*(halb+iArt.z*2.),0.); }
  else l=vec3(aP,0.);
  vL=l.xy; vec3 w=iOrt.xyz+dreh(iDreh,l*iOrt.w); vW=w; vN=dreh(iDreh,n); vArt=iArt; vFarbe=iFarbe;
  gl_Position=projiziere(w); }`;

export const KARTE_FS = KOPF + LICHT + `
in vec2 vL; in vec3 vW; in vec3 vN; flat in vec4 vArt; flat in vec4 vFarbe; out vec4 o;
uniform sampler2D uKarten; uniform float uKH;
float kasten(vec2 p, vec2 h, float r){ vec2 q=abs(p)-h+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  int art=int(vArt.x+.5); vec2 halb=vec2(.5,uKH*.5);
  if(art==1){ float d=kasten(vL,halb,.09); float a=1.-smoothstep(-vArt.z,vArt.z*1.5,d); o=vec4(0.,0.,0.,a*a*vArt.w); return; }
  if(art==2){ float d=kasten(vL,vec2(vFarbe.w,uKH*.5),.09); float a=exp(-max(d,0.)*max(d,0.)/(vArt.z*vArt.z)*1.6)*(1.-smoothstep(vArt.z*1.4,vArt.z*2.,d)); o=vec4(vFarbe.rgb*a*vArt.w,a*vArt.w*.25); return; }
  if(art==3){ float d=length(vL)*2.; float a=max(0.,1.-d); a=a*a*a*3.+smoothstep(.22,.1,d); o=vec4(vFarbe.rgb*a*vArt.w,0.); return; }
  float d=kasten(vL,halb,.075), w=fwidth(d);
  float a=1.-smoothstep(-w,w*.3,d); if(a<.004) discard;
  vec3 v=normalize(uOrt-vW), n=normalize(vN); bool vorn=dot(n,v)>0.; if(!vorn) n=-n;
  float k=vorn?vArt.y:54.;
  vec2 uv=vec2(vorn?vL.x:-vL.x,-vL.y)/(2.*halb)+.5; uv=clamp(uv,.006,.994);
  vec2 zelle=vec2(mod(k,8.),floor(k/8.));
  vec3 alb=linear(texture(uKarten,(zelle+uv)/vec2(8.,7.),-.6).rgb);
  // feine Kante: oben hell, unten im Schatten, dann wirkt das Papier dick
  float rand=1.-smoothstep(.0,.016+w,-d);
  alb*=1.-rand*(.16+.28*smoothstep(-.2,.7,-vL.y/uKH));
  vec3 c=beleuchte(vW,n,alb*vec3(1.05,1.,.93),.55,.16,2.1)*vArt.z;
  c+=vFarbe.rgb*(1.-smoothstep(.0,.075,-d))*1.1+vFarbe.rgb*.035;
  o=vec4(entwickle(c)*a*vArt.w,a*vArt.w); }`;

// ---------- Drehkörper: Kerzen, Gläser, Becher ----------
//  stoff 0 Wachs, 1 Metall, 2 Glas, 3 Keramik, 4 Flüssigkeit
export const KOERPER_VS = KOPF + PROJEKTION + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform vec4 uOrtS; uniform float uHoehe;
out vec3 vW; out vec3 vN; out float vY;
void main(){ vec3 w=uOrtS.xyz+aP*uOrtS.w; vW=w; vN=aN; vY=aP.y/uHoehe; gl_Position=projiziere(w); }`;
export const KOERPER_FS = KOPF + RAUSCHEN + LICHT + `
in vec3 vW; in vec3 vN; in float vY; out vec4 o;
uniform int uStoff; uniform vec3 uFarbe; uniform vec4 uFlamme; // Ort und Helligkeit der eigenen Flamme
void main(){
  vec3 v=normalize(uOrt-vW), n=normalize(vN); if(dot(n,v)<0.) n=-n;
  float f=pow(1.-max(dot(n,v),0.),3.); vec3 d=uFlamme.xyz-vW; float nah=1./(1.+dot(d,d)*2.2); vec3 c; float a=1.;
  vec3 alb=linear(uFarbe);
  if(uStoff==0){ c=beleuchte(vW,n,alb,.5,.2,1.)*.55+alb*vec3(1.,.55,.22)*nah*uFlamme.w*1.25; }
  else if(uStoff==1){ c=beleuchte(vW,n,alb*.13,.3,.5,.8)+alb*f*.3+alb*vec3(1.,.7,.4)*.12*(.5+.5*sin(length(vW.xz-uFlamme.xz)*34.))*nah; }
  else if(uStoff==2){ float strei=.75+.25*sin(atan(n.z,n.x)*14.);
    c=alb*nah*uFlamme.w*1.5*strei+vec3(1.,.7,.4)*f*.5; float s=pow(max(dot(reflect(-normalize(vec3(-.6,.7,-.35)),n),v),0.),40.); c+=vec3(.5,.65,.8)*s*.6;
    a=clamp(.38+f*.5+vY*.05,0.,1.); }
  else if(uStoff==3){ c=beleuchte(vW,n,alb,.22,.9,1.)+vec3(.12,.17,.22)*f*.6; }
  else { c=beleuchte(vW,n,alb,.12,1.6,1.)+vec3(.1,.13,.16)*f; }
  o=vec4(entwickle(c)*a,a); }`;

// ---------- Flamme, Schein und Dampf ----------
export const FLAMME_VS = KOPF + PROJEKTION + `
uniform vec4 uOrtS; uniform vec2 uForm; out vec2 vL; // Breite, Höhe
void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1); vL=p*2.-1.;
  vec3 hoch=normalize(mix(vec3(0,1,0),uBlick[1],.35));
  gl_Position=projiziere(uOrtS.xyz+uBlick[0]*(p.x-.5)*uForm.x*uOrtS.w+hoch*(p.y-uForm.y*0.)*uForm.y*uOrtS.w); }`;
export const FLAMME_FS = KOPF + RAUSCHEN + `
in vec2 vL; out vec4 o; uniform float uZeit; uniform float uSaat; uniform float uStark; uniform int uArt;
void main(){
  if(uArt==1){ float l=length(vL); float a=max(0.,1.-l); o=vec4(vec3(1.,.55,.2)*a*a*a*.42*uStark,0.); return; }
  if(uArt==2){ vec2 p=vL; float h=p.y*.5+.5; p.x+=(fbm(vec2(h*2.-uZeit*.35,uSaat))-.5)*1.2*h;
    float a=exp(-p.x*p.x*14.)*smoothstep(0.,.2,h)*(1.-smoothstep(.35,1.,h))*fbm(vec2(p.x*2.,h*3.-uZeit*.5)); o=vec4(vec3(.8,.85,.9)*a*.28,a*.1); return; }
  float h=vL.y*.5+.5; vec2 p=vL;
  p.x+=((rausch(vec2(uZeit*2.3,uSaat))-.5)*.5+(rausch(vec2(h*3.-uZeit*4.,uSaat*2.))-.5)*.35)*h*h*1.1;
  float hoehe=.80+.14*rausch(vec2(uZeit*3.1,uSaat+4.));
  float y=h/hoehe; float b=.40*pow(max(y,0.),.38)*pow(max(1.-y,0.),.78)*1.75;
  float d=abs(p.x)/max(b,1e-3); float a=(1.-smoothstep(.55,1.,d))*step(y,1.);
  float kern=(1.-smoothstep(.0,.75,d))*smoothstep(.12,.4,y)*(1.-smoothstep(.55,1.,y));
  vec3 c=mix(vec3(1.,.42,.08),vec3(1.,.80,.36),smoothstep(1.,.3,d)); c=mix(c,vec3(1.,.96,.8),kern);
  c=mix(vec3(.16,.3,.85)*.6,c,smoothstep(.02,.26,y)); float docht=(1.-smoothstep(.02,.07,abs(vL.x)))*(1.-smoothstep(.08,.16,h));
  c*=1.-docht*.8; o=vec4(c*a*uStark,a*.55); }`;
