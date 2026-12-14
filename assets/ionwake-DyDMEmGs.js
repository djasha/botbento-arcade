import{$ as e,At as t,D as n,Dt as r,E as i,Et as a,G as o,Gt as s,Ht as c,Jt as l,Kt as u,Lt as d,O as f,Pt as p,Rt as m,S as h,St as g,W as _,Xt as v,_ as y,_t as b,at as x,bt as S,c as C,d as w,et as T,gt as E,h as D,k as O,kt as k,l as A,nt as ee,o as te,ot as j,p as M,qt as N,s as P,tt as F,v as I,w as L,x as ne,y as re,yt as ie,z as ae}from"./three.module-CCWGsFj5.js";import{F as oe,M as se,N as R,P as ce}from"./practice-BI5xwek4.js";var z=Math.PI,B=0xefe6d2,le=0xe0d3b8,V=1711911,H=3883854,ue=0xffffff,U=[[-3.2,.02,.015,.36],[-2.8,.13,.06,.37],[-2.1,.27,.12,.39],[-1.2,.4,.18,.42],[-.2,.47,.23,.45],[.8,.43,.22,.47],[1.6,.28,.16,.49],[2,.19,.13,.5]],W=[[-1.9,.03,.03,.34],[-1.5,.14,.11,.35],[-.6,.27,.21,.37],[.6,.31,.26,.4],[1.6,.3,.26,.42],[2.35,.27,.25,.42]],de=[[-1.75,.05,.03,.5],[-1.3,.2,.15,.54],[-.6,.27,.25,.57],[.1,.25,.23,.6],[.75,.09,.07,.62]],fe=1.9,pe=.42,me=2.3;function he(e,t){let n=Math.min(Math.max(t,0),1)*(e.length-1),r=Math.min(Math.floor(n),e.length-2),i=n-r,a=t=>e[Math.min(Math.max(t,0),e.length-1)],[o,s,c,l]=[a(r-1),a(r),a(r+1),a(r+2)];return s.map((e,t)=>.5*(2*s[t]+(c[t]-o[t])*i+(2*o[t]-5*s[t]+4*c[t]-l[t])*i*i+(3*s[t]-3*c[t]+l[t]-o[t])*i*i*i))}function G(e,{rings:t=22,segs:n=24,t0:r=0,t1:i=1,a0:a=0,a1:o=2*z,grow:s=0,belly:c=.6,e:l=2.6,caps:u=!1}={}){let d=o-a>=2*z-1e-6,f=d?n:n+1,p=[],m=[];for(let u=0;u<=t;u++){let[d,m,h,g]=he(e,r+(i-r)*u/t);for(let e=0;e<f;e++){let t=a+(o-a)*e/n,r=Math.cos(t),i=Math.sin(t),u=Math.sign(r)*Math.abs(r)**(2/l)*(m+s),f=Math.sign(i)*Math.abs(i)**(2/l)*(h+s)*(i<0?c:1);p.push(u,g+f,d)}}for(let e=0;e<t;e++)for(let t=0;t<n;t++){let n=e*f+t,r=e*f+(t+1)%f;m.push(n,r,n+f,r,r+f,n+f)}let h=new A;if(h.setAttribute(`position`,new L(p,3)),h.setIndex(m),h.computeVertexNormals(),!u||!d)return[h];let g=(e,t)=>{let n=e*f*3,r=[0,0,0];for(let e=0;e<f;e++)for(let t=0;t<3;t++)r[t]+=p[n+e*3+t]/f;let i=[];for(let e=0;e<f;e++){let a=(e+1)%f*3,o=[p[n+e*3],p[n+e*3+1],p[n+e*3+2]],s=[p[n+a],p[n+a+1],p[n+a+2]];i.push(...r,...t?s:o,...t?o:s)}let a=new A;return a.setAttribute(`position`,new L(i,3)),a.computeVertexNormals(),a};return[h,g(0,!0),g(t,!1)]}function ge(e,n,r){let i=new t(e.map(([e,t])=>new u(e,t)));return new h(i,{depth:n,steps:1,bevelEnabled:!0,bevelThickness:r,bevelSize:r,bevelSegments:1})}function K(e,t,n,r=.012){return ge(e,n-r*2,r).rotateX(z/2).translate(0,t-r,0)}function _e(e,t,n=.01){return ge(e,t-n*2,n).rotateY(-z/2).translate(t/2-n,0,0)}var ve=class{constructor(){this.data={}}add(e,t,{p:n=[0,0,0],r=[0,0,0],s:i=[1,1,1],color:a=ue,mirror:o=!1}={}){let s=new T().compose(new N(...n),new g().setFromEuler(new ne(...r)),new N(...i)),c=new T().makeScale(-1,1,1),l=this.data[e]??={pos:[],nor:[],col:[]},u=new M(a);for(let e of[].concat(t)){for(let t of o?[s,c.clone().multiply(s)]:[s]){let n=(e.index?e.toNonIndexed():e.clone()).applyMatrix4(t),r=n.getAttribute(`position`).array,i=n.getAttribute(`normal`).array,a=t.determinant()<0;for(let e=0;e<r.length;e+=9)for(let t of a?[0,2,1]:[0,1,2]){let n=e+t*3;l.pos.push(r[n],r[n+1],r[n+2]),l.nor.push(i[n],i[n+1],i[n+2]),l.col.push(u.r,u.g,u.b)}n.dispose()}e.dispose()}}};function ye(){return new ae([[.24,0],[.3,.18],[.4,.5],[.44,.62],[.44,.86],[.41,.9],[.36,.9],[.33,.6],[.22,.3],[.1,.28]].map(([e,t])=>new u(e,t)),32).rotateX(z/2)}var be=[[.02,1.56,1,1.62],[1,1.62,.96,.92],[.96,.92,0,.03],[0,.03,1.04,0],[1.38,1.6,2.4,1.56],[2.4,1.56,1.72,-.02],[1.66,.84,2.3,.8]];function xe(e=`#ff4827`){let t=new ve,r=fe;t.add(`ivory`,G(U,{rings:34,segs:28,caps:!0}),{color:B}),t.add(`accent`,G(U,{rings:6,segs:28,t1:.13,grow:.006})),t.add(`accent`,G(U,{rings:26,segs:6,t0:.13,t1:.96,a0:.6*z,a1:.93*z,grow:.006})),t.add(`accent`,G(U,{rings:10,segs:3,t0:.5,t1:.9,a0:.12*z,a1:.22*z,grow:.006}));for(let e of[.3,.52,.74])t.add(`dark`,G(U,{rings:1,segs:28,t0:e,t1:e+.004,grow:.004}),{color:V});t.add(`canopy`,G(de,{rings:18,segs:20,belly:1,e:2.2,caps:!0})),t.add(`dark`,G(de,{rings:1,segs:20,t0:.5,t1:.52,belly:1,e:2.2,grow:.008}),{color:V}),t.add(`ivory`,_e([[.5,.66],[1.95,.58],[1.95,.74],[.95,.9]],.06),{color:le}),t.add(`dark`,new P(.3,.08,2.4),{p:[0,.3,-.4],color:V});for(let e=0;e<5;e++)t.add(`dark`,new P(.2,.03,.045),{p:[.2,.655-e*.012,1+e*.13],r:[0,0,-.5],color:H,mirror:!0});t.add(`ivory`,G(W,{rings:24,segs:22,caps:!0}),{p:[r,0,0],color:B,mirror:!0}),t.add(`accent`,G(W,{rings:5,segs:22,t1:.16,grow:.005}),{p:[r,0,0],mirror:!0}),t.add(`accent`,G(W,{rings:16,segs:4,t0:.16,t1:.92,a0:-.12*z,a1:.2*z,grow:.005}),{p:[r,0,0],mirror:!0});for(let e of[.36,.7])t.add(`dark`,G(W,{rings:1,segs:22,t0:e,t1:e+.006,grow:.004}),{p:[r,0,0],color:V,mirror:!0});for(let e=0;e<8;e++)t.add(`dark`,new P(.34,.035,.05),{p:[r,.655,.35+e*.16],color:e%3?H:V,mirror:!0});t.add(`dark`,new P(.22,.1,2.3),{p:[r,.2,.4],color:V,mirror:!0}),t.add(`glow`,new P(.08,.02,1.9),{p:[r,.145,.4],mirror:!0}),t.add(`ivory`,K([[.3,-.9],[1.65,.1],[1.65,1.7],[.3,1.3]],.45,.07),{color:B,mirror:!0}),t.add(`dark`,K([[.35,-.84],[.54,-.66],[.54,1.24],[.35,1.22]],.455,.036,.004),{color:H,mirror:!0}),t.add(`dark`,K([[.35,1.27],[1.71,1.58],[1.65,1.73],[.35,1.42]],.461,.091,.006),{color:V,mirror:!0}),t.add(`accent`,K([[.52,1.32],[1.36,1.52],[1.31,1.56],[.53,1.38]],.466,.016,.003),{mirror:!0});for(let e=0;e<7;e++)t.add(`dark`,new P(.065,.014,.022),{p:[.5,.46,.12+e*.13],color:V,mirror:!0}),t.add(`metal`,new P(.028,.016,.022),{p:[1.51-e*.138,.46,1.46-e*.032],mirror:!0});t.add(`accent`,K([[.36,-.78],[1.6,.14],[1.6,.36],[.36,-.56]],.458,.012,.003),{mirror:!0}),t.add(`ivory`,K([[.15,-2.35],[.95,-1.75],[.95,-1.55],[.2,-1.9]],.4,.04,.01),{color:le,mirror:!0}),t.add(`ivory`,K([[2.08,.5],[2.39,1.3],[2.39,1.72],[2.08,1.6]],.42,.04,.01),{color:B,mirror:!0}),t.add(`accent`,K([[2.3,1.1],[2.4,1.32],[2.4,1.74],[2.3,1.7]],.426,.052,.004),{mirror:!0});let i={p:[r,.6,0],r:[0,0,-.2],mirror:!0};t.add(`ivory`,_e([[.7,0],[2.3,0],[2.85,.76],[2.45,.76]],.05),{...i,color:B}),t.add(`accent`,_e([[1.75,.45],[2.6,.45],[2.87,.78],[2.43,.78]],.066,.004),i);for(let e=0;e<3;e++)t.add(e===2?`ivory`:`dark`,K([[.25,1.55],[1.62,1.75],[1.62,2.1],[.25,1.9]],.34+e*.1,.025,.006),{color:e===2?le:H,mirror:!0}),t.add(`dark`,K([[.03,0],[.3,.1],[.3,.38],[.03,.3]],0,.02,.005),{p:[2,.8+e*.13,1.55+e*.32],r:[0,0,-.2],color:H,mirror:!0});let a=[[r,pe,me,1],[-1.9,pe,me,1],[0,.5,1.95,.5]],o=[];for(let[e,n,r,i]of a){let a=(t,a={})=>({p:[e,n,r+t*i],s:[i,i,i],...a});t.add(`metal`,ye(),a(0));for(let[e,n]of[[.2,.325],[.34,.37],[.48,.412]])t.add(`dark`,new c(n,.022,6,28),a(e,{color:H}));t.add(`accent`,new c(.452,.016,6,28),a(.74)),t.add(`glow`,new w(.31,24),a(.46)),t.add(`dark`,new c(.37,.039,7,32),a(.904,{color:V})),t.add(`glow`,new c(.35,.012,6,32),a(.925)),t.add(`dark`,new c(.26,.037,7,32),a(.713,{color:H})),t.add(`glow`,new c(.235,.02,6,32),a(.729));for(let a=0;a<12;a++){let o=a*z/6;t.add(`dark`,new P(.048,.028,.205),{p:[e+.434*i*Math.cos(o),n+.434*i*Math.sin(o),r+.61*i],r:[0,0,o],s:[i,i,i],color:a%3?H:V})}t.add(`dark`,new D(.1,.42,12).rotateX(z/2),a(.5,{color:V}));for(let a=0;a<6;a++)t.add(`dark`,new P(.012,.2,.2),{p:[e+Math.cos(a*z/3)*.22*i,n+Math.sin(a*z/3)*.22*i,r+.56*i],r:[0,0,a*z/3],s:[i,i,i],color:H});o.push([e,n,r+.9*i])}let s=.38;for(let[e,n,r,i]of be){let[a,o,c,l]=[.6+e*s,1.14-n*s,.6+r*s,1.14-i*s];t.add(`dark`,new P(Math.hypot(c-a,l-o)+.06,.008,.078),{p:[(a+c)/2,.453,(o+l)/2],r:[0,Math.atan2(o-l,c-a),0],color:V})}for(let e=0;e<3;e++)t.add(`accent`,new P(.52-e*.1,.008,.09),{p:[-.95-e*.05,.453,.55+e*.2],r:[0,-.55,0]});for(let e=0;e<5;e++)t.add(`dark`,new P(.03,.008,.16),{p:[-.6-e*.09,.453,1.22+e*.027],color:V});let l={ivory:new j({vertexColors:!0,roughness:.42,metalness:.05}),accent:new j({color:new M(e),vertexColors:!0,roughness:.38,metalness:.1}),dark:new j({vertexColors:!0,roughness:.55,metalness:.6}),metal:new j({color:0xa8b7c1,vertexColors:!0,roughness:.29,metalness:.88,side:2}),canopy:new x({color:662605,vertexColors:!0,roughness:.1,metalness:.55,clearcoat:1,clearcoatRoughness:.05,iridescence:1,iridescenceIOR:1.7,iridescenceThicknessMinimum:180,iridescenceThicknessMaximum:620}),glow:new j({color:401962,emissive:2350079,emissiveIntensity:1.35,vertexColors:!0,roughness:.4,toneMapped:!1})},u=new te;for(let e of Object.values(t.data))for(let t=0;t<e.pos.length;t+=3)u.expandByPoint(new N(e.pos[t],e.pos[t+1],e.pos[t+2]));let d=u.getCenter(new N),f=new n;f.name=`ionwake-saltskimmer`;for(let[e,n]of Object.entries(t.data)){for(let e=0;e<n.pos.length;e+=3)n.pos[e]-=d.x,n.pos[e+1]-=d.y,n.pos[e+2]-=d.z;let t=new A;t.setAttribute(`position`,new L(n.pos,3)),t.setAttribute(`normal`,new L(n.nor,3)),t.setAttribute(`color`,new L(n.col,3)),t.computeBoundingBox(),t.computeBoundingSphere();let r=new F(t,l[e]);r.name=`ionwake-${e}`,r.castShadow=r.receiveShadow=e!==`glow`,f.add(r)}let p=e=>Math.round(e*1e3)/1e3;return f.userData.exhaust=o.map(([e,t,n])=>[p(e-d.x),p(t-d.y),p(n-d.z)]),Object.defineProperty(f.userData,"materials",{value:l}),f.userData.size=u.getSize(new N).toArray().map(p),f}var Se=class e extends F{constructor(t,n={}){super(t),this.isReflector=!0,this.type=`Reflector`,this.forceUpdate=!1,this._reflectionCameras=new WeakMap;let r=this,i=n.color===void 0?new M(8355711):new M(n.color),a=n.textureWidth||512,o=n.textureHeight||512,c=n.clipBias||0,u=n.shader||e.ReflectorShader,d=n.multisample===void 0?4:n.multisample,p=new E,m=new N,h=new N,g=new N,_=new T,y=new N(0,0,-1),b=new l,x=new N,S=new N,C=new l,w=new T,D=new v(a,o,{samples:d,type:f}),O=new k({name:u.name===void 0?`unspecified`:u.name,uniforms:s.clone(u.uniforms),fragmentShader:u.fragmentShader,vertexShader:u.vertexShader});O.uniforms.tDiffuse.value=D.texture,O.uniforms.color.value=i,O.uniforms.textureMatrix.value=w,this.material=O,this.onBeforeRender=function(e,t,n){let i=this.getReflectionCamera(n);if(h.setFromMatrixPosition(r.matrixWorld),g.setFromMatrixPosition(n.matrixWorld),_.extractRotation(r.matrixWorld),m.set(0,0,1),m.applyMatrix4(_),x.subVectors(h,g),x.dot(m)>0&&this.forceUpdate===!1)return;x.reflect(m).negate(),x.add(h),_.extractRotation(n.matrixWorld),y.set(0,0,-1),y.applyMatrix4(_),y.add(g),S.subVectors(h,y),S.reflect(m).negate(),S.add(h),i.position.copy(x),i.up.set(0,1,0),i.up.applyMatrix4(_),i.up.reflect(m),i.lookAt(S),i.far=n.far,i.updateMatrixWorld(),i.projectionMatrix.copy(n.projectionMatrix),i.projectionMatrix.elements[8]*=-1,i.projectionMatrix.elements[12]*=-1,w.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),w.multiply(i.projectionMatrix),w.multiply(i.matrixWorldInverse),w.multiply(r.matrixWorld),p.setFromNormalAndCoplanarPoint(m,h),p.applyMatrix4(i.matrixWorldInverse),b.set(p.normal.x,p.normal.y,p.normal.z,p.constant);let a=i.projectionMatrix;i.isOrthographicCamera?(C.x=(Math.sign(b.x)+a.elements[8])/a.elements[0],C.y=(Math.sign(b.y)+a.elements[9])/a.elements[5],C.z=-n.far,C.w=1):(C.x=(Math.sign(b.x)+a.elements[8])/a.elements[0],C.y=(Math.sign(b.y)+a.elements[9])/a.elements[5],C.z=-1,C.w=(1+a.elements[10])/a.elements[14]),b.multiplyScalar(2/b.dot(C)),a.elements[2]=b.x,a.elements[6]=b.y,i.isOrthographicCamera?(a.elements[10]=b.z-c,a.elements[14]=b.w-1):(a.elements[10]=b.z+1-c,a.elements[14]=b.w),r.visible=!1;let o=e.getRenderTarget(),s=e.xr.enabled,l=e.shadowMap.autoUpdate;e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.setRenderTarget(D),e.state.buffers.depth.setMask(!0),e.autoClear===!1&&e.clear(),e.render(t,i),e.xr.enabled=s,e.shadowMap.autoUpdate=l,e.setRenderTarget(o);let u=n.viewport;u!==void 0&&e.state.viewport(u),r.visible=!0,this.forceUpdate=!1},this.getRenderTarget=function(){return D},this.dispose=function(){D.dispose(),r.material.dispose()},this.getReflectionCamera=function(e){let t=this._reflectionCameras.get(e);return t===void 0&&(t=e.clone(),this._reflectionCameras.set(e,t)),t}}};Se.ReflectorShader={name:`ReflectorShader`,uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null}},vertexShader:`
		uniform mat4 textureMatrix;
		varying vec4 vUv;

		#include <common>
		#include <logdepthbuf_pars_vertex>

		void main() {

			vUv = textureMatrix * vec4( position, 1.0 );

			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

			#include <logdepthbuf_vertex>

		}`,fragmentShader:`
		uniform vec3 color;
		uniform sampler2D tDiffuse;
		varying vec4 vUv;

		#include <logdepthbuf_pars_fragment>

		float blendOverlay( float base, float blend ) {

			return( base < 0.5 ? ( 2.0 * base * blend ) : ( 1.0 - 2.0 * ( 1.0 - base ) * ( 1.0 - blend ) ) );

		}

		vec3 blendOverlay( vec3 base, vec3 blend ) {

			return vec3( blendOverlay( base.r, blend.r ), blendOverlay( base.g, blend.g ), blendOverlay( base.b, blend.b ) );

		}

		void main() {

			#include <logdepthbuf_fragment>

			vec4 base = texture2DProj( tDiffuse, vUv );
			gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );

			#include <tonemapping_fragment>
			#include <colorspace_fragment>

		}`};function Ce(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0)/4294967296}var q=e=>84*Math.sin(.0041*e-.75)+30*Math.cos(.0075*e+.3)+13*Math.sin(.0091*e+1),J=e=>q(e+.5)-q(e-.5),we=`
uniform sampler2D field;
float n(vec2 p) {return texture2D(field,p/256.,-1.1).r;}
float fb(vec2 p){
  return n(p)*.52+n(p*2.05+21.)*.26+n(p*4.14+61.)*.14+n(p*8.37)*.08;
}
`;function Te(){let e=Ce(107),t=new Uint8Array(262144);for(let n=0;n<t.length;n++)t[n]=Math.floor(e()*256);let n=new I(t,256,256);return n.wrapS=n.wrapT=a,n.magFilter=_,n.minFilter=o,n.generateMipmaps=!0,n.needsUpdate=!0,n}var Ee=we+`
varying vec3 ray;
uniform float clock;
uniform vec3 sun;
void main(){
 vec3 r=normalize(ray);
 float h=max(0.,r.y);
 float glare=max(dot(sun,r),0.);
 vec3 sky=mix(vec3(1.46,.88,.40),vec3(.059,.345,.81),smoothstep(-.016,.29,pow(h,.72)));
 sky=mix(sky,vec3(.007,.036,.16),smoothstep(.06,.72,h));
 sky+=vec3(1.,.67,.31)*(.45*pow(glare,7.)+.8*pow(glare,70.)+1.45*pow(glare,540.));
 sky+=vec3(5.,3.8,2.8)*smoothstep(.99967,.99984,glare);
 vec3 center=normalize(vec3(.212,.212,-1.));
 vec3 u=normalize(cross(center,vec3(0,1,0)));
 vec3 v=cross(u,center);
 vec2 p=vec2(dot(r,u),dot(r,v))/.172;
 float radial=length(p);
 float air=smoothstep(.01,.19,h);
 if(dot(r,center)>.73){
   vec2 q=mat2(.929,-.37,.37,.929)*p;
   float arc=length(q*vec2(1.,5.4));
   float gap=smoothstep(1.31,1.34,arc)*(1.-smoothstep(2.05,2.085,arc));
   gap*=.27+.37*smoothstep(1.48,1.51,arc)+.12*sin(arc*190.)+.09*sin(arc*70.);
   gap*=1.-.8*smoothstep(1.71,1.715,arc)*(1.-smoothstep(1.76,1.77,arc));
   float disk=1.-smoothstep(.992,1.003,radial);
   float facing=sqrt(max(0.,1.-radial*radial));
   vec3 normal=normalize(vec3(p,facing));
   float diffuse=clamp(dot(normal,vec3(-.69,.62,.32))+.23,0.,1.);
   float cloud=fb(vec2(q.x*6.,q.y*31.+3.*facing))-.5;
   float lines=.5+.5*sin(19.*q.y+4.*facing+2.*cloud);
   vec3 gas=mix(vec3(.45,.118,.11),vec3(1.21,.76,.42),.4+.31*lines+cloud*.83);
   vec3 planet=mix(vec3(.025,.079,.20),gas,diffuse);
   planet+=vec3(.62,.85,1.)*pow(1.-facing,3.)*.62;
   sky=mix(sky,planet,disk*air*.96);
   sky+=vec3(.84,.87,.98)*exp(-abs(radial-1.)*40.)*air*.21;
   float visible=mix(1.,1.-disk,smoothstep(-.04,.04,q.y));
   sky=mix(sky,vec3(1.15,.87,.61),air*visible*gap);
 }
 // High cirrus and the broken bright caps of much lower clouds.
 vec2 uv=(r.xz/(h+.072))*vec2(2.3,4.6)+vec2(clock*.016,28.);
 float f=fb(uv)+.34*fb(uv*2.5);
 float deck=smoothstep(.72,.84,f)*smoothstep(.005,.098,h)*(1.-smoothstep(.22,.55,h));
 sky=mix(sky,mix(vec3(.64,.62,.69),vec3(1.35,1.24,.96),smoothstep(.73,1.,f)),deck*.76);
 sky=mix(sky,vec3(1.19,1.02,.79),1.-smoothstep(.0,.074,h));
 gl_FragColor=vec4(sky,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,De=we+`
uniform sampler2D tDiffuse;
uniform float clock;
uniform float mirrored;
uniform vec3 sun;
uniform vec4 racers[4];
uniform float pulse;
varying vec3 pos;
varying vec4 mirrorUV;
void main() {
 vec3 view = normalize(cameraPosition-pos);
 float d=distance(cameraPosition,pos);
 vec2 uv=pos.xz;
 vec2 flow=vec2(.52,.26)*clock;
 float rip=n(uv*vec2(.55,2.9)+flow)+.48*n(uv*vec2(1.95,7.8)-flow*1.85);
 float ridges=fb(uv*.081+flow*.024);
 vec2 wind=texture2D(field,uv*vec2(.037,.082)-flow*.014).gb-.5;
 vec2 slope=vec2(rip-.76,ridges-.48)*.058+wind*.035;
 vec3 norm=normalize(vec3(slope.x,1.,slope.y));
 float fres=pow(1.-max(0.,dot(view,norm)),3.7);
 float light=pow(max(dot(reflect(-view,norm),sun),.0),400.);
 vec3 base=mix(vec3(.002,.033,.077),vec3(.003,.36,.41),smoothstep(.23,.82,ridges));
 base+=vec3(.047,.094,.123)*smoothstep(.91,1.42,rip);
 vec2 tc=mirrorUV.xy/max(.01,mirrorUV.w);
 vec3 reflection=texture2D(tDiffuse,clamp(tc+slope*vec2(.26,.52),.001,.999)).rgb;
 vec3 fallback=mix(vec3(.115,.39,.46),vec3(1.08,.83,.58),fres);
 reflection=mix(fallback,reflection,mirrored);
 vec3 col=mix(base,reflection*vec3(.71,.91,.99),.095+.66*fres);
 col+=vec3(1.,.87,.59)*(light*2.8+smoothstep(.966,1.,wind.x+wind.y)*.75);
 for(int i=0;i<4;i++) {
    vec4 boat=racers[i];
    if(boat.w<0.)continue;
    vec2 q=uv-boat.xy; q.x+=boat.z*q.y;
    vec2 shadow=(q+vec2(-1.2,1.05))/vec2(2.1,3.35);
    col*=1.-.74*exp(-.55*dot(shadow,shadow));
    float a=q.y-1.8;
    float wake=abs(abs(q.x)-1.65-a*.21);
    float foam=1.-smoothstep(.1,max(.25,.42+.065*a),wake+wind.x*.44);
    float trail=step(0.,a)*exp(-max(a,0.)*.065);
    col+=vec3(.61,1.01,1.16)*trail*(foam*(.58+rip*.65)+.26*exp(-q.x*q.x*.23));
    float t=max(0.,q.y-2.75);
    col+=vec3(.012,.69,.94)*exp(-.96*t-.8*abs(q.y-t-2.75)-1.57*abs(abs(q.x)-1.83))*(1.+boat.w);
 }
 col=mix(col,vec3(.97,.88,.75),smoothstep(340.,1260.,d));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,Oe=`
uniform mat4 textureMatrix;
varying vec3 pos;
varying vec4 mirrorUV;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);
 pos=p.xyz;
 mirrorUV=textureMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*viewMatrix*p;
}`;function ke(e,t){let n=t===`high`,r=Te(),i={value:0},a=new N(-.61,.425,-.62).normalize(),o={sun:{value:a},field:{value:r},clock:i},s=new F(new p(1460,40,20),new k({depthWrite:!1,side:1,uniforms:o,vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,fragmentShader:Ee}));s.frustumCulled=!1,s.renderOrder=8,e.add(s);let c=Array.from({length:4},()=>new l),u={uniforms:{textureMatrix:{value:new T},tDiffuse:{value:null},color:{value:new M},mirrored:{value:+!!n},racers:{value:c},pulse:{value:0},...o},vertexShader:Oe,fragmentShader:De},d=new b(3400,3400),f=n?new Se(d,{shader:u,textureWidth:640,textureHeight:384,multisample:0,clipBias:.001}):new F(d,new k(u)),m=f.material.uniforms;return m.field=o.field,m.clock=i,m.racers.value=c,f.rotation.x=-Math.PI*.5,f.renderOrder=4,e.add(f),{field:r,sun:a,update(e,t){i.value=t,f.position.z=-e.d;for(let t=0;t<4;t++){let n=t?e.rivals[t-1]:e;c[t].set(q(n.d)+n.x,-n.d,J(n.d),n.end?-1:!t&&e.boosting?1:0)}},dispose(){f.dispose?.()}}}var Ae=`
uniform vec3 sun;
uniform sampler2D field;
varying vec3 point;
varying vec3 shade;
float noise2(vec2 p){return texture2D(field,p/256.,-.45).r;}
float fb(vec2 p){return noise2(p)*.48+noise2(p*2.27+12.)*.32+noise2(p*5.53+5.)*.2;}
void main(){
 vec3 n=normalize(cross(dFdx(point),dFdy(point)));
 vec2 uv=vec2(dot(point.xz,vec2(.65,.46)),point.y);
 float wind=fb(uv*.16);
 float p=uv.y+.83*wind+2.3*sin(uv.x*.029)+uv.x*.04;
 float strata=noise2(vec2(p*.74,shade.g*4.));
 float seams=smoothstep(.72,.79,noise2(vec2(4.,p*1.75)));
 float grit=fb(uv*vec2(3.,2.1));
 float fissure=fb(uv*vec2(1.4,.083)+wind);
 vec3 red=mix(vec3(.24,.026,.013),vec3(.83,.20,.059),.08+.92*strata);
 red=mix(red,vec3(.9,.38,.12),.38*smoothstep(.43,.62,sin(p*.29)+.22*wind));
 red*=shade.r*(.22+.43*grit+.64*fissure)*(1.-.43*seams);
 float ledge=smoothstep(.12,.76,n.y);
 red=mix(red,vec3(.9,.52,.31),ledge*.63);
 float damp=1.-smoothstep(.2,2.65,point.y+wind*.44);
 red=mix(red,vec3(.068,.047,.052),damp*.83);
 vec3 bounce=vec3(.29,.17,.13)*max(0.,-n.y)+vec3(.03,.19,.20)*exp(-.36*max(0.,point.y));
 float light=smoothstep(-.11,.81,dot(n,sun)+.12*(wind-.5));
 vec3 col=red*(vec3(.21,.27,.45)+light*vec3(1.63,1.34,.85)+bounce);
 col*=.86+.2*shade.b;
 float dist=distance(point,cameraPosition);
 vec3 haze=mix(vec3(.97,.62,.40),vec3(.40,.61,.84),smoothstep(.01,.4,(point.y-5.)/dist));
 col=mix(col,haze,1.-exp(-.000013*dist*dist*(.48+.29*shade.g)));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;function je(e,t){let n=[],r=[],i=[];function a(a,o,s,c,l,u=0){let d=t?9:14,f=n.length/3,p=u===1?[0,.05,.17,.22,.4,.55,.65,.74,.8,.9,.93,1]:[0,.065,.18,.35,.48,.54,.64,.8,.84,.95,1],m=u===1?[1.24,1.1,.9,.81,.72,.57,.52,.56,.57,.595,.52,.32]:[1.29,1.04,.92,.82,.83,.77,.79,.68,.72,.7,.46],h=(e()-.5)*.5,g=(e()-.5)*.46,_=e()*6.28,v=Array.from({length:d},()=>.78+e()*.39),y=.76+e()*.39,b=e();for(let t=0;t<p.length;t++){let u=p[t],x=m[t]*(.94+.12*e());for(let p=0;p<d;p++){let m=_+p*6.283185/d,S=x*v[p]*(.925+e()*.15),C=u+.026*Math.sin(2*m+b*6.28)+.024*(e()-.5);if(n.push(a+s*(S*Math.cos(m)+u*g),C*(l+4)-4,-o+c*(S*Math.sin(m)+u*h)),r.push(y,b,.62+.38*u+(t===4||t===7?-.2:0)),t){let e=f+(t-1)*d+p,n=f+(t-1)*d+(p+1)%d;i.push(e,e+d,n,n,e+d,n+d)}}}let x=f+(p.length-1)*d;for(let e=1;e<d-1;e++)i.push(x,x+e+1,x+e)}function o(e){let t=new A;return t.setAttribute(`position`,new L(n,3)),t.setAttribute(`color`,new L(r,3)),t.setIndex(i),t.computeBoundingSphere(),new F(t,e)}return{rock:a,mesh:o}}function Me(e,t,n){let r=n===`low`,i=new k({vertexColors:!0,uniforms:{field:{value:t.field},sun:{value:t.sun}},vertexShader:`varying vec3 point;varying vec3 shade;
  void main(){point=position;shade=color;gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,fragmentShader:Ae}),a=[];for(let t=-300;t<=6900;t+=300){let n=Ce(31e3+t),{rock:o,mesh:s}=je(n,r);for(let e of[-1,1]){for(let r=0;r<18;r++){let i=t+(r+n())*300/18,a=5+n()*9,s=34+8*Math.sin(i*.023)+n()*14;o(q(i)+e*(s+1.28*a),i,a,8+n()*6,1.4+n()**2*11)}for(let r=0;r<8;r++){let i=t+(r+n()*.7)*37.5,a=i>1820&&i<3950,s=i>4030,c=9+n()*20,l=14+n()*17,u=4+n()*(a?8:s?92:64),d=q(i)+e*(32+1.42*c+l*.36+u),f=12+n()**2*(a?145:s?64:99);o(d,i,c,l,f*(e>0&&i<520?.42:1),r%2),f>40&&o(d+e*6,i+14,8+n()*10,9+n()*7,f*(e>0&&i<520?.32:.74),1)}for(let r=0;r<5;r++){let i=t+(r+n())*60;o(q(i)+e*(149+n()*156),i,34+n()*46,35+n()*39,34+n()*(e>0&&i<650?37:127),r%2)}for(let r=0;r<5;r++){let i=t+(r+n())*60;o(q(i)+e*(390+n()*195),i,60+n()*77,60+n()*80,97+n()*185)}}if(t===0)for(let[e,t,n,r,i]of[[-68,92,23,24,85],[-92,147,22,25,128],[-103,170,46,25,66],[86,237,31,23,34],[76,266,16,19,46],[64,126,15,15,21],[-43,64,9,12,28],[-56,76,10,15,40]])o(q(t)+e,t,n,r,i,1);let c=s(i);c.renderOrder=1,e.add(c),a.push({part:c,start:t})}return e=>{for(let t of a)t.part.visible=t.start<e+(r?680:1050)&&t.start+425>e}}var Y=Math.PI,Ne=Y*2,X=0xea5534,Z=0xf2e4c9,Q=2635588,Pe=new P,Fe=new y(1,1,1,9),Ie=new M,Le=new T,$=new N,Re=new e,ze=new g;new N(0,1,0);function Be(){let e=[],t=[];function n(n,r,i,a,o,s,c,l,u=!1,d=0){let f=u?t:e;f.length||f.push([],[],[],[]);let[p,m,h,g]=f,_=p.length/3;Le.compose($.set(r,i,a),d?.isQuaternion?d:ze.setFromAxisAngle(new N(0,0,1),d),new N(o,s,c)),Re.getNormalMatrix(Le);let v=Ie.set(l);for(let e=0;e<n.attributes.position.count;e++)$.fromBufferAttribute(n.attributes.position,e).applyMatrix4(Le),p.push($.x,$.y,$.z),$.fromBufferAttribute(n.attributes.normal,e).applyNormalMatrix(Re),m.push($.x,$.y,$.z),h.push(v.r,v.g,v.b);let y=n.index?.array;if(y)for(let e of y)g.push(_+e);else for(let e=0;e<n.attributes.position.count;e++)g.push(_+e)}function r(n,r){for(let[i,a]of[[e,r.shell],[t,r.light]]){if(!i.length)continue;let[e,t,r,o]=i,s=new A;s.setAttribute(`position`,new L(e,3)),s.setAttribute(`normal`,new L(t,3)),s.setAttribute(`color`,new L(r,3)),s.setIndex(o),n.add(new F(s,a))}}return{add:n,build:r,rect:(...e)=>n(Pe,...e),pole:(e,t,r,i,a,o,s)=>n(Fe,e,t,r,i,a,i,o,s),arc(e,t,r,i,a,o,s,l,u=!1,d=32){let f=new c(i,a,6,d,s);n(f,e,t,r,1,1,1,l,u,o),f.dispose()}}}function Ve(e,t,n){for(let r of[!1,!0]){let i=r?t.gold:t.blue,a=(r?n.gold:n.blue)+.72,o=r?0xffb523:2747135,s=r?0xb24c0c:27270;e.arc(i,1.32,0,a,.42,-.16,Y+.32,s),e.arc(i,1.32,.37,a,.16,-.16,Y+.32,o,!0),e.arc(i,1.32,.18,a+.42,.077,.28,2.58,Z),r&&e.arc(i,1.32,.12,a+.71,.115,.7,1.74,o,!0);for(let t of[-1,1]){let n=i+t*a;e.pole(n,.45,0,.75,1.3,Q),e.pole(n,1.16,0,.58,.2,o,!0);for(let n=0;n<2;n++)e.rect(i+t*(a-.73-n*.4),1.5,.35,.14,.74,.08,o,!0,-t*.31)}e.rect(i,.065,0,2*a-.7,.065,.22,o,!0);for(let t=-1;t<=1;t++)e.rect(i+t*.59,1.32+a,.5,.38,.22,.1,Q)}}function He(e,t,n=0){e.arc(0,3,0,34,2,-.2,Y+.4,Q,!1,54),e.arc(0,3,1.92,34,.29,-.1,Y+.2,t?0xffca37:8841983,!0,54);for(let t=0;t<=24;t++){let n=Y*t/24,r=Math.cos(n),i=Math.sin(n);e.rect(r*35,3+i*35,0,4.38,3.3,4,t%4==0?X:Z,!1,n),e.rect(r*36,3+i*36,2.07,2.18,2.45,.13,t%4==0?Z:Q,!1,n),e.rect(r*32.47,3+i*32.47,1.65,.4,2.7,.28,0xffe7b4,!0,n),t%3==1&&e.rect(r*39,3+i*39,0,6.8,.29,.28,Q,!1,n)}for(let t of[-1,1])e.rect(t*32,4,1,5,9,6,Q),e.rect(t*31,5,4.1,1.3,5,.1,X);if(t)for(let t=-15;t<=15;t++)for(let n=0;n<3;n++)e.rect(t*1.5,.065,n*1.5,1.5,.08,1.5,(t+n)%2?1582379:Z)}function Ue(e,t,n,r,i,a){e.pole(t,n+a*.5,r,.105,a,Q),e.rect(t-i*1.7,n+a-4.6,r,3.12,9,.11,X),e.rect(t-i*1.7,n+a-1,r+.12,3.12,1.25,.12,Q);for(let o=0;o<3;o++)for(let s of[-1,1])e.rect(t-i*1.7+s*.52,n+a-3.4-o*1.37,r+.12,1.32,.39,.14,Z,!1,-s*.59);e.rect(t-i*1.7,n+a-8.1,r+.14,2.9,.27,.12,Z),e.pole(t,n+a+.27,r,.17,.85,0xffd7a1,!0)}function We(e){e.pole(0,7,0,26,14,Q),e.pole(0,15,0,28,5,Z),e.pole(0,18,0,27,1.4,8516863,!0);let t=new p(26,36,14,0,Ne,0,Y/2);e.add(t,0,18.6,0,1,1,1,0xbbb9ac),t.dispose();for(let t=0;t<12;t++){let n=t*Ne/12;e.pole(Math.cos(n)*27,13,Math.sin(n)*27,1,28,t%2?Z:X)}e.pole(0,51,0,.46,15,Q),e.pole(0,58.7,0,.73,1.7,0xff482f,!0);for(let t=0;t<3;t++)e.arc(0,30,-3-t*4,37+t*3,1.26,0,Ne,t%2?Q:Z,!1,48)}function Ge(e,t,n,r){let i=t*(n%2?38:31);e.pole(i,r*.5,0,.81,r,Q),e.pole(i,r*.7,0,1.25,r*.34,Z),e.pole(i,r*.59,0,1.29,1.46,X),e.rect(i,r,0,4,3,4,Q),e.rect(i,r+.45,2.1,2.9,.64,.14,0xfcbea4,!0),e.rect(i-t*4,r-1.3,0,9,.45,.58,Z),e.rect(i-t*7.7,r-3.35,0,.19,3.97,.21,Q)}function Ke(e,t,r){let i={shell:new j({vertexColors:!0,roughness:.61,metalness:.24}),light:new ee({vertexColors:!0,toneMapped:!1})},a=[];function o(t,r,o,s=!0){let c=Be();o(c);let l=new n;c.build(l,i),l.position.set(q(t)+r,0,-t),s&&(l.rotation.y=-Math.atan(J(t))),e.add(l),a.push({group:l,at:t,far:Math.abs(r)>55})}for(let e of oe)o(e.d,0,n=>Ve(n,e,t),!1);for(let t=-72;t<se+260;t+=288){let r=Be();for(let e=0;e<12;e++){let n=t+e*24;for(let t of[-1,1]){let i=q(n)+t*24.8;r.pole(i,.15,-n,.8,.75,Q),r.pole(i,.64,-n,.5,.29,t===-1?0xfe6946:0xc7fbff,!0),e%3==1&&(r.pole(i,1.52,-n,.105,1.7,Q),r.pole(i,2.45,-n,.17,.4,0xffe896,!0)),(e===4||e===10)&&Ue(r,i+t*4,0,-n,t,14+e%3*1.5)}}let o=new n;r.build(o,i),e.add(o),a.push({at:t+144,group:o,chunk:!0})}for(let e of[78,1935,3970,se])o(e,0,t=>He(t,e===se));for(let e=0;e<17;e++){let t=e%2?1:-1;o(150+e*356,0,n=>Ge(n,t,e,17+e*11%27))}for(let[e,t]of[[4130,-108],[4510,90],[5110,-87],[5630,95],[6090,-49]])o(e,t,We);return e=>{for(let{group:t,at:n,chunk:i,far:o}of a)t.visible=n-e>-(i?182:44)&&n-e<(o?1060:i?610:r===`high`?520:388)}}function qe(){let e=new Uint8Array(32768),t=new M;for(let n=0;n<64;n++)for(let r=0;r<128;r++){let i=r/128,a=n/64;a<.5?t.set(1346192).lerp(new M(0xacf0eb),a*1.3):t.set(0xffdbb2).lerp(new M(3706333),Math.min(1,(a-.5)*3.25));let o=.03+.035*Math.sin(43*i)+.026*Math.sin(97*i+.44);Math.abs(a-.5)<o&&t.set(0x9a4d33),t.convertLinearToSRGB();let s=4*(n*128+r);e[s]=t.r*255,e[s+1]=t.g*255,e[s+2]=t.b*255,e[s+3]=255}let n=new I(e,128,64);return n.mapping=303,n.colorSpace=r,n.needsUpdate=!0,n}function Je(){let e=new Uint8Array(16384);for(let t=0;t<64;t++)for(let n=0;n<64;n++){let r=R(1-Math.hypot(n-31.5,t-31.5)/32,0,1);e.set([255,255,255,255*r*r],(t*64+n)*4)}let t=new I(e,64,64);return t.magFilter=_,t.needsUpdate=!0,t}function Ye(e,t){let n=[];for(let[r,i,a]of e.userData.exhaust){let o=new d(new m({map:t,transparent:!0,depthWrite:!1,blending:2,color:6348543,toneMapped:!1}));o.position.set(r,i,a+.12),o.renderOrder=14,e.add(o);let s=new F(new y(.026,.3,1,12,1,!0).rotateX(Math.PI*.5).translate(0,0,.5),new k({uniforms:{boost:{value:0}},transparent:!0,depthWrite:!1,blending:2,side:2,vertexShader:`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float boost;varying vec2 at;
       void main(){float a=1.-at.y;vec3 color=mix(vec3(.01,.42,.94),vec3(.58,1.,1.),a*a);
       gl_FragColor=vec4(color,a*a*(.43+.38*boost));}`}));s.material.forceSinglePass=!0,s.position.set(r,i,a),s.renderOrder=12,e.add(s),n.push({lamp:o,jet:s,k:r===0?.5:1})}return(e,t,r)=>{for(let{lamp:i,jet:a,k:o}of n){let n=.91+.09*Math.sin(48*r+11*o),s=(t?1.3:.78)*n;i.scale.setScalar(o*2.25*s),i.material.opacity=t?.94:.72,a.material.uniforms.boost.value=+!!t,a.scale.set(o,o,o*s*(1.25+e*(t?.024:.009)))}}}function Xe(e,t){let n=t?74:210,r=Ce(3967),i=new Float32Array(n*3),a=new Float32Array(n*4);for(let e=0;e<a.length;e++)a[e]=r();let o=new A,s=new C(i,3);o.setAttribute(`position`,s);let c=new ie(o,new S({size:.085,color:0xacfffa,transparent:!0,depthWrite:!1,opacity:.75,blending:2}));return c.frustumCulled=!1,c.renderOrder=10,e.add(c),(e,t,r)=>{if(c.visible=r,r){for(let r=0;r<n;r++){let n=r*4,o=(a[n]+t*(2.1+a[n+1]))%1,s=r%2?1:-1,c=o*9+1.27;i[3*r]=q(e.d-c)+e.x+s*(1.44+a[n+2]+c*.29)-e.vx*o*.055,i[3*r+1]=.03+Math.sin(o*2.76)*a[n+3]*1.42,i[3*r+2]=-e.d+c}s.needsUpdate=!0}}}function Ze({scene:e,camera:t,renderer:n,options:r,quality:a,reducedMotion:o,finish:s,sound:c}){let l=ce({difficulty:r.difficulty,finish:s,sound:c}),u=l.state,d=a===`low`,f=qe(),p=[n.toneMapping,n.toneMappingExposure];n.toneMapping=4,n.toneMappingExposure=.82,e.environment=f,e.environmentIntensity=.55,e.fog=new i(0xffe2c7,.0025);let m=ke(e,a),h=new re(0xffe4b6,3);h.position.copy(m.sun).multiplyScalar(70);let g=new re(0xbde3ff,1.1);g.position.set(4,6,7),e.add(h,g,new O(0xe1e9ff,7516842,1.33));let _=Me(e,m,a),v=Ke(e,l.level,a),y=Xe(e,d),b=Je(),x=[r.accent,`#ffe135`,`#197cff`,`#373247`].map((t,n)=>{let r=xe(t);return n&&(r.scale.setScalar(.91),r.userData.materials.ivory.color.set([0,4405577,0x9fbde3,0xff744d][n]),r.userData.materials.glow.emissive.set(n===2?4650995:0xff8134)),e.add(r),{craft:r,fire:Ye(r,b)}}),S=0,C=0,w=0,T=0,E=0;function D(){l.reset(),S=C=w=T=E=0}function k(e,n){let r=n===`ready`,i=n===`play`,a=S+=e,s=+!o,c=-Math.atan(J(u.d));r?E+=e:i&&(E=0);let l=r?Math.cos(E*.34)*1.5*s:0,f=1-Math.exp(-6.7*e);C+=(R(u.vx/27,-1,1)-C)*f,T+=(+!!u.boosting-T)*f,w+=(C*.068+(J(u.d+40)-J(u.d))*.27-w)*f;let p=1.34+.044*Math.sin(3.4*a),h=q(u.d)+u.x;for(let e=0;e<4;e++){let{craft:t,fire:n}=x[e],r=e?u.rivals[e-1]:u;if(t.visible=!e||!r.end&&r.d>u.d-9&&r.d<u.d+(d?190:365),!t.visible)continue;let i=e?.045*Math.sin(a*1.45+e):C;t.position.set(e?q(r.d)+r.x:h,p+.085*Math.sin(4*a+e*13),-r.d);let o=.017-.05*(e?0:T)+.01*Math.sin(a*3+e);t.rotation.set(o,-Math.atan(J(r.d))-i*.135,-i*.41-(J(r.d+36)-J(r.d))*.32,`YXZ`),n(r.speed,e?r.speed>110:u.boosting,a)}let g=R((1.2-t.aspect)*1.27,0,1);t.fov=54+17*g+(i?3:0)+T*s*9;let b=11.35+g*2.65+T*s*.94,D=30+9*T,O=s*R((u.bump-.32)*2.86,0,1)*.093;t.position.set(h+Math.sin(c)*b+l-C*.94,4.08+g*.25+O*Math.sin(a*74),-u.d+Math.cos(c)*b),t.lookAt(q(u.d+D)+u.x*.78+C*3.1,1.54+g,-u.d-D),t.rotateZ(s*w+O*.25*Math.sin(a*65)),t.near=.14,t.far=1670,t.updateProjectionMatrix(),m.update(u,a),_(u.d),v(u.d),y(u,a,!r)}return{reset:D,update:l.update,inspect:l.inspect,status:l.status,render:k,dispose(){n.toneMapping=p[0],n.toneMappingExposure=p[1],e.environment=null,f.dispose(),m.dispose()}}}export{xe as createAsset,Ze as createGame};