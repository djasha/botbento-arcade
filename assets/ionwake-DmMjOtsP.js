import{$ as e,An as t,Bn as n,En as r,Gt as i,Hn as a,It as o,Jt as s,Kt as c,Ln as l,Lt as u,Pn as d,Q as f,Qt as p,Rn as m,Sn as h,Zt as g,at as _,bt as v,c as y,cn as b,d as x,dn as S,dt as C,et as w,fn as T,gt as E,jt as D,kn as O,l as k,ln as ee,lt as te,mn as ne,mt as re,pt as ie,qt as A,rt as ae,st as oe,tt as j,u as se,ut as M,vn as ce,vt as le,xn as N,xt as ue,yn as de,yt as P,zn as F}from"./rival-C9SGOEIg.js";var I=Math.PI,L=0xefe6d2,R=0xe0d3b8,z=1711911,B=3883854,fe=0xffffff,V=[[-3.2,.02,.015,.36],[-2.8,.13,.06,.37],[-2.1,.27,.12,.39],[-1.2,.4,.18,.42],[-.2,.47,.23,.45],[.8,.43,.22,.47],[1.6,.28,.16,.49],[2,.19,.13,.5]],H=[[-1.9,.03,.03,.34],[-1.5,.14,.11,.35],[-.6,.27,.21,.37],[.6,.31,.26,.4],[1.6,.3,.26,.42],[2.35,.27,.25,.42]],pe=[[-1.75,.05,.03,.5],[-1.3,.2,.15,.54],[-.6,.27,.25,.57],[.1,.25,.23,.6],[.75,.09,.07,.62]],me=1.9,he=.42,ge=2.3;function _e(e,t){let n=Math.min(Math.max(t,0),1)*(e.length-1),r=Math.min(Math.floor(n),e.length-2),i=n-r,a=t=>e[Math.min(Math.max(t,0),e.length-1)],[o,s,c,l]=[a(r-1),a(r),a(r+1),a(r+2)];return s.map((e,t)=>.5*(2*s[t]+(c[t]-o[t])*i+(2*o[t]-5*s[t]+4*c[t]-l[t])*i*i+(3*s[t]-3*c[t]+l[t]-o[t])*i*i*i))}function U(e,{rings:t=22,segs:n=24,t0:r=0,t1:i=1,a0:a=0,a1:o=2*I,grow:s=0,belly:c=.6,e:l=2.6,caps:u=!1}={}){let d=o-a>=2*I-1e-6,f=d?n:n+1,p=[],m=[];for(let u=0;u<=t;u++){let[d,m,h,g]=_e(e,r+(i-r)*u/t);for(let e=0;e<f;e++){let t=a+(o-a)*e/n,r=Math.cos(t),i=Math.sin(t),u=Math.sign(r)*Math.abs(r)**(2/l)*(m+s),f=Math.sign(i)*Math.abs(i)**(2/l)*(h+s)*(i<0?c:1);p.push(u,g+f,d)}}for(let e=0;e<t;e++)for(let t=0;t<n;t++){let n=e*f+t,r=e*f+(t+1)%f;m.push(n,r,n+f,r,r+f,n+f)}let h=new j;if(h.setAttribute(`position`,new E(p,3)),h.setIndex(m),h.computeVertexNormals(),!u||!d)return[h];let g=(e,t)=>{let n=e*f*3,r=[0,0,0];for(let e=0;e<f;e++)for(let t=0;t<3;t++)r[t]+=p[n+e*3+t]/f;let i=[];for(let e=0;e<f;e++){let a=(e+1)%f*3,o=[p[n+e*3],p[n+e*3+1],p[n+e*3+2]],s=[p[n+a],p[n+a+1],p[n+a+2]];i.push(...r,...t?s:o,...t?o:s)}let a=new j;return a.setAttribute(`position`,new E(i,3)),a.computeVertexNormals(),a};return[h,g(0,!0),g(t,!1)]}function ve(e,t,n){let r=new h(e.map(([e,t])=>new m(e,t)));return new re(r,{depth:t,steps:1,bevelEnabled:!0,bevelThickness:n,bevelSize:n,bevelSegments:1})}function W(e,t,n,r=.012){return ve(e,n-r*2,r).rotateX(I/2).translate(0,t-r,0)}function G(e,t,n=.01){return ve(e,t-n*2,n).rotateY(-I/2).translate(t/2-n,0,0)}var ye=class{constructor(){this.data={}}add(e,t,{p:n=[0,0,0],r=[0,0,0],s:i=[1,1,1],color:a=fe,mirror:o=!1}={}){let s=new c().compose(new F(...n),new ne().setFromEuler(new ie(...r)),new F(...i)),l=new c().makeScale(-1,1,1),u=this.data[e]??={pos:[],nor:[],col:[]},d=new _(a);for(let e of[].concat(t)){for(let t of o?[s,l.clone().multiply(s)]:[s]){let n=(e.index?e.toNonIndexed():e.clone()).applyMatrix4(t),r=n.getAttribute(`position`).array,i=n.getAttribute(`normal`).array,a=t.determinant()<0;for(let e=0;e<r.length;e+=9)for(let t of a?[0,2,1]:[0,1,2]){let n=e+t*3;u.pos.push(r[n],r[n+1],r[n+2]),u.nor.push(i[n],i[n+1],i[n+2]),u.col.push(d.r,d.g,d.b)}n.dispose()}e.dispose()}}};function be(){return new D([[.24,0],[.3,.18],[.4,.5],[.44,.62],[.44,.86],[.41,.9],[.36,.9],[.33,.6],[.22,.3],[.1,.28]].map(([e,t])=>new m(e,t)),32).rotateX(I/2)}var xe=[[.02,1.56,1,1.62],[1,1.62,.96,.92],[.96,.92,0,.03],[0,.03,1.04,0],[1.38,1.6,2.4,1.56],[2.4,1.56,1.72,-.02],[1.66,.84,2.3,.8]];function Se(t=`#ff4827`){let n=new ye,r=me;n.add(`ivory`,U(V,{rings:34,segs:28,caps:!0}),{color:L}),n.add(`accent`,U(V,{rings:6,segs:28,t1:.13,grow:.006})),n.add(`accent`,U(V,{rings:26,segs:6,t0:.13,t1:.96,a0:.6*I,a1:.93*I,grow:.006})),n.add(`accent`,U(V,{rings:10,segs:3,t0:.5,t1:.9,a0:.12*I,a1:.22*I,grow:.006}));for(let e of[.3,.52,.74])n.add(`dark`,U(V,{rings:1,segs:28,t0:e,t1:e+.004,grow:.004}),{color:z});n.add(`canopy`,U(pe,{rings:18,segs:20,belly:1,e:2.2,caps:!0})),n.add(`dark`,U(pe,{rings:1,segs:20,t0:.5,t1:.52,belly:1,e:2.2,grow:.008}),{color:z}),n.add(`ivory`,G([[.5,.66],[1.95,.58],[1.95,.74],[.95,.9]],.06),{color:R}),n.add(`dark`,new e(.3,.08,2.4),{p:[0,.3,-.4],color:z});for(let t=0;t<5;t++)n.add(`dark`,new e(.2,.03,.045),{p:[.2,.655-t*.012,1+t*.13],r:[0,0,-.5],color:B,mirror:!0});n.add(`ivory`,U(H,{rings:24,segs:22,caps:!0}),{p:[r,0,0],color:L,mirror:!0}),n.add(`accent`,U(H,{rings:5,segs:22,t1:.16,grow:.005}),{p:[r,0,0],mirror:!0}),n.add(`accent`,U(H,{rings:16,segs:4,t0:.16,t1:.92,a0:-.12*I,a1:.2*I,grow:.005}),{p:[r,0,0],mirror:!0});for(let e of[.36,.7])n.add(`dark`,U(H,{rings:1,segs:22,t0:e,t1:e+.006,grow:.004}),{p:[r,0,0],color:z,mirror:!0});for(let t=0;t<8;t++)n.add(`dark`,new e(.34,.035,.05),{p:[r,.655,.35+t*.16],color:t%3?B:z,mirror:!0});n.add(`dark`,new e(.22,.1,2.3),{p:[r,.2,.4],color:z,mirror:!0}),n.add(`glow`,new e(.08,.02,1.9),{p:[r,.145,.4],mirror:!0}),n.add(`ivory`,W([[.3,-.9],[1.65,.1],[1.65,1.7],[.3,1.3]],.45,.07),{color:L,mirror:!0}),n.add(`dark`,W([[.35,-.84],[.54,-.66],[.54,1.24],[.35,1.22]],.455,.036,.004),{color:B,mirror:!0}),n.add(`dark`,W([[.35,1.27],[1.71,1.58],[1.65,1.73],[.35,1.42]],.461,.091,.006),{color:z,mirror:!0}),n.add(`accent`,W([[.52,1.32],[1.36,1.52],[1.31,1.56],[.53,1.38]],.466,.016,.003),{mirror:!0});for(let t=0;t<7;t++)n.add(`dark`,new e(.065,.014,.022),{p:[.5,.46,.12+t*.13],color:z,mirror:!0}),n.add(`metal`,new e(.028,.016,.022),{p:[1.51-t*.138,.46,1.46-t*.032],mirror:!0});n.add(`accent`,W([[.36,-.78],[1.6,.14],[1.6,.36],[.36,-.56]],.458,.012,.003),{mirror:!0}),n.add(`ivory`,W([[.15,-2.35],[.95,-1.75],[.95,-1.55],[.2,-1.9]],.4,.04,.01),{color:R,mirror:!0}),n.add(`ivory`,W([[2.08,.5],[2.39,1.3],[2.39,1.72],[2.08,1.6]],.42,.04,.01),{color:L,mirror:!0}),n.add(`accent`,W([[2.3,1.1],[2.4,1.32],[2.4,1.74],[2.3,1.7]],.426,.052,.004),{mirror:!0});let i={p:[r,.6,0],r:[0,0,-.2],mirror:!0};n.add(`ivory`,G([[.7,0],[2.3,0],[2.85,.76],[2.45,.76]],.05),{...i,color:L}),n.add(`accent`,G([[1.75,.45],[2.6,.45],[2.87,.78],[2.43,.78]],.066,.004),i);for(let e=0;e<3;e++)n.add(e===2?`ivory`:`dark`,W([[.25,1.55],[1.62,1.75],[1.62,2.1],[.25,1.9]],.34+e*.1,.025,.006),{color:e===2?R:B,mirror:!0}),n.add(`dark`,W([[.03,0],[.3,.1],[.3,.38],[.03,.3]],0,.02,.005),{p:[2,.8+e*.13,1.55+e*.32],r:[0,0,-.2],color:B,mirror:!0});let a=[[r,he,ge,1],[-1.9,he,ge,1],[0,.5,1.95,.5]],o=[];for(let[t,r,i,s]of a){let a=(e,n={})=>({p:[t,r,i+e*s],s:[s,s,s],...n});n.add(`metal`,be(),a(0));for(let[e,t]of[[.2,.325],[.34,.37],[.48,.412]])n.add(`dark`,new d(t,.022,6,28),a(e,{color:B}));n.add(`accent`,new d(.452,.016,6,28),a(.74)),n.add(`glow`,new ae(.31,24),a(.46)),n.add(`dark`,new d(.37,.039,7,32),a(.904,{color:z})),n.add(`glow`,new d(.35,.012,6,32),a(.925)),n.add(`dark`,new d(.26,.037,7,32),a(.713,{color:B})),n.add(`glow`,new d(.235,.02,6,32),a(.729));for(let a=0;a<12;a++){let o=a*I/6;n.add(`dark`,new e(.048,.028,.205),{p:[t+.434*s*Math.cos(o),r+.434*s*Math.sin(o),i+.61*s],r:[0,0,o],s:[s,s,s],color:a%3?B:z})}n.add(`dark`,new oe(.1,.42,12).rotateX(I/2),a(.5,{color:z}));for(let a=0;a<6;a++)n.add(`dark`,new e(.012,.2,.2),{p:[t+Math.cos(a*I/3)*.22*s,r+Math.sin(a*I/3)*.22*s,i+.56*s],r:[0,0,a*I/3],s:[s,s,s],color:B});o.push([t,r,i+.9*s])}let s=.38;for(let[t,r,i,a]of xe){let[o,c,l,u]=[.6+t*s,1.14-r*s,.6+i*s,1.14-a*s];n.add(`dark`,new e(Math.hypot(l-o,u-c)+.06,.008,.078),{p:[(o+l)/2,.453,(c+u)/2],r:[0,Math.atan2(c-u,l-o),0],color:z})}for(let t=0;t<3;t++)n.add(`accent`,new e(.52-t*.1,.008,.09),{p:[-.95-t*.05,.453,.55+t*.2],r:[0,-.55,0]});for(let t=0;t<5;t++)n.add(`dark`,new e(.03,.008,.16),{p:[-.6-t*.09,.453,1.22+t*.027],color:z});let c={ivory:new p({vertexColors:!0,roughness:.42,metalness:.05}),accent:new p({color:new _(t),vertexColors:!0,roughness:.38,metalness:.1}),dark:new p({vertexColors:!0,roughness:.55,metalness:.6}),metal:new p({color:0xa8b7c1,vertexColors:!0,roughness:.29,metalness:.88,side:2}),canopy:new g({color:662605,vertexColors:!0,roughness:.1,metalness:.55,clearcoat:1,clearcoatRoughness:.05,iridescence:1,iridescenceIOR:1.7,iridescenceThicknessMinimum:180,iridescenceThicknessMaximum:620}),glow:new p({color:401962,emissive:2350079,emissiveIntensity:1.35,vertexColors:!0,roughness:.4,toneMapped:!1})},l=new f;for(let e of Object.values(n.data))for(let t=0;t<e.pos.length;t+=3)l.expandByPoint(new F(e.pos[t],e.pos[t+1],e.pos[t+2]));let u=l.getCenter(new F),m=new P;m.name=`ionwake-saltskimmer`;for(let[e,t]of Object.entries(n.data)){for(let e=0;e<t.pos.length;e+=3)t.pos[e]-=u.x,t.pos[e+1]-=u.y,t.pos[e+2]-=u.z;let n=new j;n.setAttribute(`position`,new E(t.pos,3)),n.setAttribute(`normal`,new E(t.nor,3)),n.setAttribute(`color`,new E(t.col,3)),n.computeBoundingBox(),n.computeBoundingSphere();let r=new A(n,c[e]);r.name=`ionwake-${e}`,r.castShadow=r.receiveShadow=e!==`glow`,m.add(r)}let h=e=>Math.round(e*1e3)/1e3;return m.userData.exhaust=o.map(([e,t,n])=>[h(e-u.x),h(t-u.y),h(n-u.z)]),Object.defineProperty(m.userData,"materials",{value:c}),m.userData.size=l.getSize(new F).toArray().map(h),m}var Ce=class e extends A{constructor(t,r={}){super(t),this.isReflector=!0,this.type=`Reflector`,this.forceUpdate=!1,this._reflectionCameras=new WeakMap;let i=this,o=r.color===void 0?new _(8355711):new _(r.color),s=r.textureWidth||512,u=r.textureHeight||512,d=r.clipBias||0,f=r.shader||e.ReflectorShader,p=r.multisample===void 0?4:r.multisample,m=new b,h=new F,g=new F,y=new F,x=new c,S=new F(0,0,-1),C=new n,w=new F,T=new F,E=new n,D=new c,O=new a(s,u,{samples:p,type:v}),k=new N({name:f.name===void 0?`unspecified`:f.name,uniforms:l.clone(f.uniforms),fragmentShader:f.fragmentShader,vertexShader:f.vertexShader});k.uniforms.tDiffuse.value=O.texture,k.uniforms.color.value=o,k.uniforms.textureMatrix.value=D,this.material=k,this.onBeforeRender=function(e,t,n){let r=this.getReflectionCamera(n);if(g.setFromMatrixPosition(i.matrixWorld),y.setFromMatrixPosition(n.matrixWorld),x.extractRotation(i.matrixWorld),h.set(0,0,1),h.applyMatrix4(x),w.subVectors(g,y),w.dot(h)>0&&this.forceUpdate===!1)return;w.reflect(h).negate(),w.add(g),x.extractRotation(n.matrixWorld),S.set(0,0,-1),S.applyMatrix4(x),S.add(y),T.subVectors(g,S),T.reflect(h).negate(),T.add(g),r.position.copy(w),r.up.set(0,1,0),r.up.applyMatrix4(x),r.up.reflect(h),r.lookAt(T),r.far=n.far,r.updateMatrixWorld(),r.projectionMatrix.copy(n.projectionMatrix),r.projectionMatrix.elements[8]*=-1,r.projectionMatrix.elements[12]*=-1,D.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),D.multiply(r.projectionMatrix),D.multiply(r.matrixWorldInverse),D.multiply(i.matrixWorld),m.setFromNormalAndCoplanarPoint(h,g),m.applyMatrix4(r.matrixWorldInverse),C.set(m.normal.x,m.normal.y,m.normal.z,m.constant);let a=r.projectionMatrix;r.isOrthographicCamera?(E.x=(Math.sign(C.x)+a.elements[8])/a.elements[0],E.y=(Math.sign(C.y)+a.elements[9])/a.elements[5],E.z=-n.far,E.w=1):(E.x=(Math.sign(C.x)+a.elements[8])/a.elements[0],E.y=(Math.sign(C.y)+a.elements[9])/a.elements[5],E.z=-1,E.w=(1+a.elements[10])/a.elements[14]),C.multiplyScalar(2/C.dot(E)),a.elements[2]=C.x,a.elements[6]=C.y,r.isOrthographicCamera?(a.elements[10]=C.z-d,a.elements[14]=C.w-1):(a.elements[10]=C.z+1-d,a.elements[14]=C.w),i.visible=!1;let o=e.getRenderTarget(),s=e.xr.enabled,c=e.shadowMap.autoUpdate;e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.setRenderTarget(O),e.state.buffers.depth.setMask(!0),e.autoClear===!1&&e.clear(),e.render(t,r),e.xr.enabled=s,e.shadowMap.autoUpdate=c,e.setRenderTarget(o);let l=n.viewport;l!==void 0&&e.state.viewport(l),i.visible=!0,this.forceUpdate=!1},this.getRenderTarget=function(){return O},this.dispose=function(){O.dispose(),i.material.dispose()},this.getReflectionCamera=function(e){let t=this._reflectionCameras.get(e);return t===void 0&&(t=e.clone(),this._reflectionCameras.set(e,t)),t}}};Ce.ReflectorShader={name:`ReflectorShader`,uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null}},vertexShader:`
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

		}`};function K(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0)/4294967296}var q=e=>84*Math.sin(.0041*e-.75)+30*Math.cos(.0075*e+.3)+13*Math.sin(.0091*e+1),J=e=>q(e+.5)-q(e-.5),we=`
uniform sampler2D field;
float n(vec2 p) {return texture2D(field,p/256.,-1.1).r;}
float fb(vec2 p){
  return n(p)*.52+n(p*2.05+21.)*.26+n(p*4.14+61.)*.14+n(p*8.37)*.08;
}
`;function Te(){let e=K(107),t=new Uint8Array(262144);for(let n=0;n<t.length;n++)t[n]=Math.floor(e()*256);let n=new M(t,256,256);return n.wrapS=n.wrapT=ce,n.magFilter=o,n.minFilter=u,n.generateMipmaps=!0,n.needsUpdate=!0,n}var Ee=we+`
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
}`;function ke(e,t){let i=t===`high`,a=Te(),o={value:0},s=new F(-.61,.425,-.62).normalize(),l={sun:{value:s},field:{value:a},clock:o},u=new A(new r(1460,40,20),new N({depthWrite:!1,side:1,uniforms:l,vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,fragmentShader:Ee}));u.frustumCulled=!1,u.renderOrder=8,e.add(u);let d=Array.from({length:4},()=>new n),f={uniforms:{textureMatrix:{value:new c},tDiffuse:{value:null},color:{value:new _},mirrored:{value:+!!i},racers:{value:d},pulse:{value:0},...l},vertexShader:Oe,fragmentShader:De},p=new ee(3400,3400),m=i?new Ce(p,{shader:f,textureWidth:640,textureHeight:384,multisample:0,clipBias:.001}):new A(p,new N(f)),h=m.material.uniforms;return h.field=l.field,h.clock=o,h.racers.value=d,m.rotation.x=-Math.PI*.5,m.renderOrder=4,e.add(m),{field:a,sun:s,update(e,t){o.value=t,m.position.z=-e.d;for(let t=0;t<4;t++){let n=t?e.rivals[t-1]:e;d[t].set(q(n.d)+n.x,-n.d,J(n.d),n.end?-1:!t&&e.boosting?1:0)}},dispose(){m.dispose?.()}}}var Ae=`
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
}`;function je(e,t){let n=[],r=[],i=[];function a(a,o,s,c,l,u=0){let d=t?9:14,f=n.length/3,p=u===1?[0,.05,.17,.22,.4,.55,.65,.74,.8,.9,.93,1]:[0,.065,.18,.35,.48,.54,.64,.8,.84,.95,1],m=u===1?[1.24,1.1,.9,.81,.72,.57,.52,.56,.57,.595,.52,.32]:[1.29,1.04,.92,.82,.83,.77,.79,.68,.72,.7,.46],h=(e()-.5)*.5,g=(e()-.5)*.46,_=e()*6.28,v=Array.from({length:d},()=>.78+e()*.39),y=.76+e()*.39,b=e();for(let t=0;t<p.length;t++){let u=p[t],x=m[t]*(.94+.12*e());for(let p=0;p<d;p++){let m=_+p*6.283185/d,S=x*v[p]*(.925+e()*.15),C=u+.026*Math.sin(2*m+b*6.28)+.024*(e()-.5);if(n.push(a+s*(S*Math.cos(m)+u*g),C*(l+4)-4,-o+c*(S*Math.sin(m)+u*h)),r.push(y,b,.62+.38*u+(t===4||t===7?-.2:0)),t){let e=f+(t-1)*d+p,n=f+(t-1)*d+(p+1)%d;i.push(e,e+d,n,n,e+d,n+d)}}}let x=f+(p.length-1)*d;for(let e=1;e<d-1;e++)i.push(x,x+e+1,x+e)}function o(e){let t=new j;return t.setAttribute(`position`,new E(n,3)),t.setAttribute(`color`,new E(r,3)),t.setIndex(i),t.computeBoundingSphere(),new A(t,e)}return{rock:a,mesh:o}}function Me(e,t,n){let r=n===`low`,i=new N({vertexColors:!0,uniforms:{field:{value:t.field},sun:{value:t.sun}},vertexShader:`varying vec3 point;varying vec3 shade;
  void main(){point=position;shade=color;gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,fragmentShader:Ae}),a=[];for(let t=-300;t<=6900;t+=300){let n=K(31e3+t),{rock:o,mesh:s}=je(n,r);for(let e of[-1,1]){for(let r=0;r<18;r++){let i=t+(r+n())*300/18,a=5+n()*9,s=34+8*Math.sin(i*.023)+n()*14;o(q(i)+e*(s+1.28*a),i,a,8+n()*6,1.4+n()**2*11)}for(let r=0;r<8;r++){let i=t+(r+n()*.7)*37.5,a=i>1820&&i<3950,s=i>4030,c=9+n()*20,l=14+n()*17,u=4+n()*(a?8:s?92:64),d=q(i)+e*(32+1.42*c+l*.36+u),f=12+n()**2*(a?145:s?64:99);o(d,i,c,l,f*(e>0&&i<520?.42:1),r%2),f>40&&o(d+e*6,i+14,8+n()*10,9+n()*7,f*(e>0&&i<520?.32:.74),1)}for(let r=0;r<5;r++){let i=t+(r+n())*60;o(q(i)+e*(149+n()*156),i,34+n()*46,35+n()*39,34+n()*(e>0&&i<650?37:127),r%2)}for(let r=0;r<5;r++){let i=t+(r+n())*60;o(q(i)+e*(390+n()*195),i,60+n()*77,60+n()*80,97+n()*185)}}if(t===0)for(let[e,t,n,r,i]of[[-68,92,23,24,85],[-92,147,22,25,128],[-103,170,46,25,66],[86,237,31,23,34],[76,266,16,19,46],[64,126,15,15,21],[-43,64,9,12,28],[-56,76,10,15,40]])o(q(t)+e,t,n,r,i,1);let c=s(i);c.renderOrder=1,e.add(c),a.push({part:c,start:t})}return e=>{for(let t of a)t.part.visible=t.start<e+(r?680:1050)&&t.start+425>e}}var Y=Math.PI,Ne=Y*2,X=0xea5534,Z=0xf2e4c9,Q=2635588,Pe=new e,Fe=new te(1,1,1,9),Ie=new _,Le=new c,$=new F,Re=new i,ze=new ne;new F(0,1,0);function Be(){let e=[],t=[];function n(n,r,i,a,o,s,c,l,u=!1,d=0){let f=u?t:e;f.length||f.push([],[],[],[]);let[p,m,h,g]=f,_=p.length/3;Le.compose($.set(r,i,a),d?.isQuaternion?d:ze.setFromAxisAngle(new F(0,0,1),d),new F(o,s,c)),Re.getNormalMatrix(Le);let v=Ie.set(l);for(let e=0;e<n.attributes.position.count;e++)$.fromBufferAttribute(n.attributes.position,e).applyMatrix4(Le),p.push($.x,$.y,$.z),$.fromBufferAttribute(n.attributes.normal,e).applyNormalMatrix(Re),m.push($.x,$.y,$.z),h.push(v.r,v.g,v.b);let y=n.index?.array;if(y)for(let e of y)g.push(_+e);else for(let e=0;e<n.attributes.position.count;e++)g.push(_+e)}function r(n,r){for(let[i,a]of[[e,r.shell],[t,r.light]]){if(!i.length)continue;let[e,t,r,o]=i,s=new j;s.setAttribute(`position`,new E(e,3)),s.setAttribute(`normal`,new E(t,3)),s.setAttribute(`color`,new E(r,3)),s.setIndex(o),n.add(new A(s,a))}}return{add:n,build:r,rect:(...e)=>n(Pe,...e),pole:(e,t,r,i,a,o,s)=>n(Fe,e,t,r,i,a,i,o,s),arc(e,t,r,i,a,o,s,c,l=!1,u=32){let f=new d(i,a,6,u,s);n(f,e,t,r,1,1,1,c,l,o),f.dispose()}}}function Ve(e,t,n){for(let r of[!1,!0]){let i=r?t.gold:t.blue,a=(r?n.gold:n.blue)+.72,o=r?0xffb523:2747135,s=r?0xb24c0c:27270;e.arc(i,1.32,0,a,.42,-.16,Y+.32,s),e.arc(i,1.32,.37,a,.16,-.16,Y+.32,o,!0),e.arc(i,1.32,.18,a+.42,.077,.28,2.58,Z),r&&e.arc(i,1.32,.12,a+.71,.115,.7,1.74,o,!0);for(let t of[-1,1]){let n=i+t*a;e.pole(n,.45,0,.75,1.3,Q),e.pole(n,1.16,0,.58,.2,o,!0);for(let n=0;n<2;n++)e.rect(i+t*(a-.73-n*.4),1.5,.35,.14,.74,.08,o,!0,-t*.31)}e.rect(i,.065,0,2*a-.7,.065,.22,o,!0);for(let t=-1;t<=1;t++)e.rect(i+t*.59,1.32+a,.5,.38,.22,.1,Q)}}function He(e,t,n=0){e.arc(0,3,0,34,2,-.2,Y+.4,Q,!1,54),e.arc(0,3,1.92,34,.29,-.1,Y+.2,t?0xffca37:8841983,!0,54);for(let t=0;t<=24;t++){let n=Y*t/24,r=Math.cos(n),i=Math.sin(n);e.rect(r*35,3+i*35,0,4.38,3.3,4,t%4==0?X:Z,!1,n),e.rect(r*36,3+i*36,2.07,2.18,2.45,.13,t%4==0?Z:Q,!1,n),e.rect(r*32.47,3+i*32.47,1.65,.4,2.7,.28,0xffe7b4,!0,n),t%3==1&&e.rect(r*39,3+i*39,0,6.8,.29,.28,Q,!1,n)}for(let t of[-1,1])e.rect(t*32,4,1,5,9,6,Q),e.rect(t*31,5,4.1,1.3,5,.1,X);if(t)for(let t=-15;t<=15;t++)for(let n=0;n<3;n++)e.rect(t*1.5,.065,n*1.5,1.5,.08,1.5,(t+n)%2?1582379:Z)}function Ue(e,t,n,r,i,a){e.pole(t,n+a*.5,r,.105,a,Q),e.rect(t-i*1.7,n+a-4.6,r,3.12,9,.11,X),e.rect(t-i*1.7,n+a-1,r+.12,3.12,1.25,.12,Q);for(let o=0;o<3;o++)for(let s of[-1,1])e.rect(t-i*1.7+s*.52,n+a-3.4-o*1.37,r+.12,1.32,.39,.14,Z,!1,-s*.59);e.rect(t-i*1.7,n+a-8.1,r+.14,2.9,.27,.12,Z),e.pole(t,n+a+.27,r,.17,.85,0xffd7a1,!0)}function We(e){e.pole(0,7,0,26,14,Q),e.pole(0,15,0,28,5,Z),e.pole(0,18,0,27,1.4,8516863,!0);let t=new r(26,36,14,0,Ne,0,Y/2);e.add(t,0,18.6,0,1,1,1,0xbbb9ac),t.dispose();for(let t=0;t<12;t++){let n=t*Ne/12;e.pole(Math.cos(n)*27,13,Math.sin(n)*27,1,28,t%2?Z:X)}e.pole(0,51,0,.46,15,Q),e.pole(0,58.7,0,.73,1.7,0xff482f,!0);for(let t=0;t<3;t++)e.arc(0,30,-3-t*4,37+t*3,1.26,0,Ne,t%2?Q:Z,!1,48)}function Ge(e,t,n,r){let i=t*(n%2?38:31);e.pole(i,r*.5,0,.81,r,Q),e.pole(i,r*.7,0,1.25,r*.34,Z),e.pole(i,r*.59,0,1.29,1.46,X),e.rect(i,r,0,4,3,4,Q),e.rect(i,r+.45,2.1,2.9,.64,.14,0xfcbea4,!0),e.rect(i-t*4,r-1.3,0,9,.45,.58,Z),e.rect(i-t*7.7,r-3.35,0,.19,3.97,.21,Q)}function Ke(e,t,n){let r={shell:new p({vertexColors:!0,roughness:.61,metalness:.24}),light:new s({vertexColors:!0,toneMapped:!1})},i=[];function a(t,n,a,o=!0){let s=Be();a(s);let c=new P;s.build(c,r),c.position.set(q(t)+n,0,-t),o&&(c.rotation.y=-Math.atan(J(t))),e.add(c),i.push({group:c,at:t,far:Math.abs(n)>55})}for(let e of x)a(e.d,0,n=>Ve(n,e,t),!1);for(let t=-72;t<y+260;t+=288){let n=Be();for(let e=0;e<12;e++){let r=t+e*24;for(let t of[-1,1]){let i=q(r)+t*24.8;n.pole(i,.15,-r,.8,.75,Q),n.pole(i,.64,-r,.5,.29,t===-1?0xfe6946:0xc7fbff,!0),e%3==1&&(n.pole(i,1.52,-r,.105,1.7,Q),n.pole(i,2.45,-r,.17,.4,0xffe896,!0)),(e===4||e===10)&&Ue(n,i+t*4,0,-r,t,14+e%3*1.5)}}let a=new P;n.build(a,r),e.add(a),i.push({at:t+144,group:a,chunk:!0})}for(let e of[78,1935,3970,y])a(e,0,t=>He(t,e===y));for(let e=0;e<17;e++){let t=e%2?1:-1;a(150+e*356,0,n=>Ge(n,t,e,17+e*11%27))}for(let[e,t]of[[4130,-108],[4510,90],[5110,-87],[5630,95],[6090,-49]])a(e,t,We);return e=>{for(let{group:t,at:r,chunk:a,far:o}of i)t.visible=r-e>-(a?182:44)&&r-e<(o?1060:a?610:n===`high`?520:388)}}function qe(){let e=new Uint8Array(32768),t=new _;for(let n=0;n<64;n++)for(let r=0;r<128;r++){let i=r/128,a=n/64;a<.5?t.set(1346192).lerp(new _(0xacf0eb),a*1.3):t.set(0xffdbb2).lerp(new _(3706333),Math.min(1,(a-.5)*3.25));let o=.03+.035*Math.sin(43*i)+.026*Math.sin(97*i+.44);Math.abs(a-.5)<o&&t.set(0x9a4d33),t.convertLinearToSRGB();let s=4*(n*128+r);e[s]=t.r*255,e[s+1]=t.g*255,e[s+2]=t.b*255,e[s+3]=255}let n=new M(e,128,64);return n.mapping=303,n.colorSpace=de,n.needsUpdate=!0,n}function Je(){let e=new Uint8Array(16384);for(let t=0;t<64;t++)for(let n=0;n<64;n++){let r=k(1-Math.hypot(n-31.5,t-31.5)/32,0,1);e.set([255,255,255,255*r*r],(t*64+n)*4)}let t=new M(e,64,64);return t.magFilter=o,t.needsUpdate=!0,t}function Ye(e,n){let r=[];for(let[i,a,o]of e.userData.exhaust){let s=new O(new t({map:n,transparent:!0,depthWrite:!1,blending:2,color:6348543,toneMapped:!1}));s.position.set(i,a,o+.12),s.renderOrder=14,e.add(s);let c=new A(new te(.026,.3,1,12,1,!0).rotateX(Math.PI*.5).translate(0,0,.5),new N({uniforms:{boost:{value:0}},transparent:!0,depthWrite:!1,blending:2,side:2,vertexShader:`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float boost;varying vec2 at;
       void main(){float a=1.-at.y;vec3 color=mix(vec3(.01,.42,.94),vec3(.58,1.,1.),a*a);
       gl_FragColor=vec4(color,a*a*(.43+.38*boost));}`}));c.material.forceSinglePass=!0,c.position.set(i,a,o),c.renderOrder=12,e.add(c),r.push({lamp:s,jet:c,k:i===0?.5:1})}return(e,t,n)=>{for(let{lamp:i,jet:a,k:o}of r){let r=.91+.09*Math.sin(48*n+11*o),s=(t?1.3:.78)*r;i.scale.setScalar(o*2.25*s),i.material.opacity=t?.94:.72,a.material.uniforms.boost.value=+!!t,a.scale.set(o,o,o*s*(1.25+e*(t?.024:.009)))}}}function Xe(e,t){let n=t?74:210,r=K(3967),i=new Float32Array(n*3),a=new Float32Array(n*4);for(let e=0;e<a.length;e++)a[e]=r();let o=new j,s=new w(i,3);o.setAttribute(`position`,s);let c=new S(o,new T({size:.085,color:0xacfffa,transparent:!0,depthWrite:!1,opacity:.75,blending:2}));return c.frustumCulled=!1,c.renderOrder=10,e.add(c),(e,t,r)=>{if(c.visible=r,r){for(let r=0;r<n;r++){let n=r*4,o=(a[n]+t*(2.1+a[n+1]))%1,s=r%2?1:-1,c=o*9+1.27;i[3*r]=q(e.d-c)+e.x+s*(1.44+a[n+2]+c*.29)-e.vx*o*.055,i[3*r+1]=.03+Math.sin(o*2.76)*a[n+3]*1.42,i[3*r+2]=-e.d+c}s.needsUpdate=!0}}}function Ze({scene:e,camera:t,renderer:n,options:r,quality:i,reducedMotion:a,finish:o,sound:s}){let c=se({difficulty:r.difficulty,finish:o,sound:s}),l=c.state,u=i===`low`,d=qe(),f=[n.toneMapping,n.toneMappingExposure];n.toneMapping=4,n.toneMappingExposure=.82,e.environment=d,e.environmentIntensity=.55,e.fog=new le(0xffe2c7,.0025);let p=ke(e,i),m=new C(0xffe4b6,3);m.position.copy(p.sun).multiplyScalar(70);let h=new C(0xbde3ff,1.1);h.position.set(4,6,7),e.add(m,h,new ue(0xe1e9ff,7516842,1.33));let g=Me(e,p,i),_=Ke(e,c.level,i),v=Xe(e,u),y=Je(),b=[r.accent,`#ffe135`,`#197cff`,`#373247`].map((t,n)=>{let r=Se(t);return n&&(r.scale.setScalar(.91),r.userData.materials.ivory.color.set([0,4405577,0x9fbde3,0xff744d][n]),r.userData.materials.glow.emissive.set(n===2?4650995:0xff8134)),e.add(r),{craft:r,fire:Ye(r,y)}}),x=0,S=0,w=0,T=0,E=0;function D(){c.reset(),x=S=w=T=E=0}function O(e,n){let r=n===`ready`,i=n===`play`,o=x+=e,s=+!a,c=-Math.atan(J(l.d));r?E+=e:i&&(E=0);let d=r?Math.cos(E*.34)*1.5*s:0,f=1-Math.exp(-6.7*e);S+=(k(l.vx/27,-1,1)-S)*f,T+=(+!!l.boosting-T)*f,w+=(S*.068+(J(l.d+40)-J(l.d))*.27-w)*f;let m=1.34+.044*Math.sin(3.4*o),h=q(l.d)+l.x;for(let e=0;e<4;e++){let{craft:t,fire:n}=b[e],r=e?l.rivals[e-1]:l;if(t.visible=!e||!r.end&&r.d>l.d-9&&r.d<l.d+(u?190:365),!t.visible)continue;let i=e?.045*Math.sin(o*1.45+e):S;t.position.set(e?q(r.d)+r.x:h,m+.085*Math.sin(4*o+e*13),-r.d);let a=.017-.05*(e?0:T)+.01*Math.sin(o*3+e);t.rotation.set(a,-Math.atan(J(r.d))-i*.135,-i*.41-(J(r.d+36)-J(r.d))*.32,`YXZ`),n(r.speed,e?r.speed>110:l.boosting,o)}let y=k((1.2-t.aspect)*1.27,0,1);t.fov=54+17*y+(i?3:0)+T*s*9;let C=11.35+y*2.65+T*s*.94,D=30+9*T,O=s*k((l.bump-.32)*2.86,0,1)*.093;t.position.set(h+Math.sin(c)*C+d-S*.94,4.08+y*.25+O*Math.sin(o*74),-l.d+Math.cos(c)*C),t.lookAt(q(l.d+D)+l.x*.78+S*3.1,1.54+y,-l.d-D),t.rotateZ(s*w+O*.25*Math.sin(o*65)),t.near=.14,t.far=1670,t.updateProjectionMatrix(),p.update(l,o),g(l.d),_(l.d),v(l,o,!r)}return{reset:D,update:c.update,inspect:c.inspect,status:c.status,render:O,dispose(){n.toneMapping=f[0],n.toneMappingExposure=f[1],e.environment=null,d.dispose(),p.dispose()}}}export{Se as createAsset,Ze as createGame};