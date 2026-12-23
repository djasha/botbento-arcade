import{A as e,Ar as t,B as n,Bt as r,E as i,Fr as a,Hn as o,Ir as s,La as c,Lt as l,O as u,Pt as d,Qi as f,Rn as p,St as m,Tn as h,U as g,Wi as _,Wr as v,Xt as y,Yt as b,Z as x,ar as S,ba as C,ct as w,do as T,ft as E,io as D,ir as O,j as k,jr as ee,jt as te,mr as A,no as ne,or as re,pa as ie,pr as ae,qa as oe,qt as se,ra as ce,ro as j,rr as le,ta as M,ya as ue}from"./three-core-DYovrwfO.js";import{$ as de,Q as N,Z as P,et as fe}from"./online-B1T5ASZ3.js";var F=Math.PI,I=0xefe6d2,L=0xe0d3b8,R=1711911,z=3883854,pe=0xffffff,B=[[-3.2,.02,.015,.36],[-2.8,.13,.06,.37],[-2.1,.27,.12,.39],[-1.2,.4,.18,.42],[-.2,.47,.23,.45],[.8,.43,.22,.47],[1.6,.28,.16,.49],[2,.19,.13,.5]],V=[[-1.9,.03,.03,.34],[-1.5,.14,.11,.35],[-.6,.27,.21,.37],[.6,.31,.26,.4],[1.6,.3,.26,.42],[2.35,.27,.25,.42]],me=[[-1.75,.05,.03,.5],[-1.3,.2,.15,.54],[-.6,.27,.25,.57],[.1,.25,.23,.6],[.75,.09,.07,.62]],he=1.9,ge=.42,_e=2.3;function ve(e,t){let n=Math.min(Math.max(t,0),1)*(e.length-1),r=Math.min(Math.floor(n),e.length-2),i=n-r,a=t=>e[Math.min(Math.max(t,0),e.length-1)],[o,s,c,l]=[a(r-1),a(r),a(r+1),a(r+2)];return s.map((e,t)=>.5*(2*s[t]+(c[t]-o[t])*i+(2*o[t]-5*s[t]+4*c[t]-l[t])*i*i+(3*s[t]-3*c[t]+l[t]-o[t])*i*i*i))}function H(e,{rings:t=22,segs:n=24,t0:r=0,t1:i=1,a0:a=0,a1:o=2*F,grow:s=0,belly:c=.6,e:u=2.6,caps:d=!1}={}){let f=o-a>=2*F-1e-6,p=f?n:n+1,m=[],h=[];for(let l=0;l<=t;l++){let[d,f,h,g]=ve(e,r+(i-r)*l/t);for(let e=0;e<p;e++){let t=a+(o-a)*e/n,r=Math.cos(t),i=Math.sin(t),l=Math.sign(r)*Math.abs(r)**(2/u)*(f+s),p=Math.sign(i)*Math.abs(i)**(2/u)*(h+s)*(i<0?c:1);m.push(l,g+p,d)}}for(let e=0;e<t;e++)for(let t=0;t<n;t++){let n=e*p+t,r=e*p+(t+1)%p;h.push(n,r,n+p,r,r+p,n+p)}let g=new k;if(g.setAttribute(`position`,new l(m,3)),g.setIndex(h),g.computeVertexNormals(),!d||!f)return[g];let _=(e,t)=>{let n=e*p*3,r=[0,0,0];for(let e=0;e<p;e++)for(let t=0;t<3;t++)r[t]+=m[n+e*3+t]/p;let i=[];for(let e=0;e<p;e++){let a=(e+1)%p*3,o=[m[n+e*3],m[n+e*3+1],m[n+e*3+2]],s=[m[n+a],m[n+a+1],m[n+a+2]];i.push(...r,...t?s:o,...t?o:s)}let a=new k;return a.setAttribute(`position`,new l(i,3)),a.computeVertexNormals(),a};return[g,_(0,!0),_(t,!1)]}function ye(e,t,n){let r=new ce(e.map(([e,t])=>new ne(e,t)));return new d(r,{depth:t,steps:1,bevelEnabled:!0,bevelThickness:n,bevelSize:n,bevelSegments:1})}function U(e,t,n,r=.012){return ye(e,n-r*2,r).rotateX(F/2).translate(0,t-r,0)}function W(e,t,n=.01){return ye(e,t-n*2,n).rotateY(-F/2).translate(t/2-n,0,0)}var be=class{constructor(){this.data={}}add(e,t,{p:n=[0,0,0],r=[0,0,0],s:i=[1,1,1],color:a=pe,mirror:o=!1}={}){let s=new O().compose(new j(...n),new v().setFromEuler(new te(...r)),new j(...i)),c=new O().makeScale(-1,1,1),l=this.data[e]??={pos:[],nor:[],col:[]},u=new g(a);for(let e of[].concat(t)){for(let t of o?[s,c.clone().multiply(s)]:[s]){let n=(e.index?e.toNonIndexed():e.clone()).applyMatrix4(t),r=n.getAttribute(`position`).array,i=n.getAttribute(`normal`).array,a=t.determinant()<0;for(let e=0;e<r.length;e+=9)for(let t of a?[0,2,1]:[0,1,2]){let n=e+t*3;l.pos.push(r[n],r[n+1],r[n+2]),l.nor.push(i[n],i[n+1],i[n+2]),l.col.push(u.r,u.g,u.b)}n.dispose()}e.dispose()}}};function xe(){return new h([[.24,0],[.3,.18],[.4,.5],[.44,.62],[.44,.86],[.41,.9],[.36,.9],[.33,.6],[.22,.3],[.1,.28]].map(([e,t])=>new ne(e,t)),32).rotateX(F/2)}var Se=[[.02,1.56,1,1.62],[1,1.62,.96,.92],[.96,.92,0,.03],[0,.03,1.04,0],[1.38,1.6,2.4,1.56],[2.4,1.56,1.72,-.02],[1.66,.84,2.3,.8]];function Ce(e=`#ff4827`){let t=new be,r=he;t.add(`ivory`,H(B,{rings:34,segs:28,caps:!0}),{color:I}),t.add(`accent`,H(B,{rings:6,segs:28,t1:.13,grow:.006})),t.add(`accent`,H(B,{rings:26,segs:6,t0:.13,t1:.96,a0:.6*F,a1:.93*F,grow:.006})),t.add(`accent`,H(B,{rings:10,segs:3,t0:.5,t1:.9,a0:.12*F,a1:.22*F,grow:.006}));for(let e of[.3,.52,.74])t.add(`dark`,H(B,{rings:1,segs:28,t0:e,t1:e+.004,grow:.004}),{color:R});t.add(`canopy`,H(me,{rings:18,segs:20,belly:1,e:2.2,caps:!0})),t.add(`dark`,H(me,{rings:1,segs:20,t0:.5,t1:.52,belly:1,e:2.2,grow:.008}),{color:R}),t.add(`ivory`,W([[.5,.66],[1.95,.58],[1.95,.74],[.95,.9]],.06),{color:L}),t.add(`dark`,new u(.3,.08,2.4),{p:[0,.3,-.4],color:R});for(let e=0;e<5;e++)t.add(`dark`,new u(.2,.03,.045),{p:[.2,.655-e*.012,1+e*.13],r:[0,0,-.5],color:z,mirror:!0});t.add(`ivory`,H(V,{rings:24,segs:22,caps:!0}),{p:[r,0,0],color:I,mirror:!0}),t.add(`accent`,H(V,{rings:5,segs:22,t1:.16,grow:.005}),{p:[r,0,0],mirror:!0}),t.add(`accent`,H(V,{rings:16,segs:4,t0:.16,t1:.92,a0:-.12*F,a1:.2*F,grow:.005}),{p:[r,0,0],mirror:!0});for(let e of[.36,.7])t.add(`dark`,H(V,{rings:1,segs:22,t0:e,t1:e+.006,grow:.004}),{p:[r,0,0],color:R,mirror:!0});for(let e=0;e<8;e++)t.add(`dark`,new u(.34,.035,.05),{p:[r,.655,.35+e*.16],color:e%3?z:R,mirror:!0});t.add(`dark`,new u(.22,.1,2.3),{p:[r,.2,.4],color:R,mirror:!0}),t.add(`glow`,new u(.08,.02,1.9),{p:[r,.145,.4],mirror:!0}),t.add(`ivory`,U([[.3,-.9],[1.65,.1],[1.65,1.7],[.3,1.3]],.45,.07),{color:I,mirror:!0}),t.add(`dark`,U([[.35,-.84],[.54,-.66],[.54,1.24],[.35,1.22]],.455,.036,.004),{color:z,mirror:!0}),t.add(`dark`,U([[.35,1.27],[1.71,1.58],[1.65,1.73],[.35,1.42]],.461,.091,.006),{color:R,mirror:!0}),t.add(`accent`,U([[.52,1.32],[1.36,1.52],[1.31,1.56],[.53,1.38]],.466,.016,.003),{mirror:!0});for(let e=0;e<7;e++)t.add(`dark`,new u(.065,.014,.022),{p:[.5,.46,.12+e*.13],color:R,mirror:!0}),t.add(`metal`,new u(.028,.016,.022),{p:[1.51-e*.138,.46,1.46-e*.032],mirror:!0});t.add(`accent`,U([[.36,-.78],[1.6,.14],[1.6,.36],[.36,-.56]],.458,.012,.003),{mirror:!0}),t.add(`ivory`,U([[.15,-2.35],[.95,-1.75],[.95,-1.55],[.2,-1.9]],.4,.04,.01),{color:L,mirror:!0}),t.add(`ivory`,U([[2.08,.5],[2.39,1.3],[2.39,1.72],[2.08,1.6]],.42,.04,.01),{color:I,mirror:!0}),t.add(`accent`,U([[2.3,1.1],[2.4,1.32],[2.4,1.74],[2.3,1.7]],.426,.052,.004),{mirror:!0});let a={p:[r,.6,0],r:[0,0,-.2],mirror:!0};t.add(`ivory`,W([[.7,0],[2.3,0],[2.85,.76],[2.45,.76]],.05),{...a,color:I}),t.add(`accent`,W([[1.75,.45],[2.6,.45],[2.87,.78],[2.43,.78]],.066,.004),a);for(let e=0;e<3;e++)t.add(e===2?`ivory`:`dark`,U([[.25,1.55],[1.62,1.75],[1.62,2.1],[.25,1.9]],.34+e*.1,.025,.006),{color:e===2?L:z,mirror:!0}),t.add(`dark`,U([[.03,0],[.3,.1],[.3,.38],[.03,.3]],0,.02,.005),{p:[2,.8+e*.13,1.55+e*.32],r:[0,0,-.2],color:z,mirror:!0});let o=[[r,ge,_e,1],[-1.9,ge,_e,1],[0,.5,1.95,.5]],s=[];for(let[e,r,i,a]of o){let o=(t,n={})=>({p:[e,r,i+t*a],s:[a,a,a],...n});t.add(`metal`,xe(),o(0));for(let[e,n]of[[.2,.325],[.34,.37],[.48,.412]])t.add(`dark`,new c(n,.022,6,28),o(e,{color:z}));t.add(`accent`,new c(.452,.016,6,28),o(.74)),t.add(`glow`,new n(.31,24),o(.46)),t.add(`dark`,new c(.37,.039,7,32),o(.904,{color:R})),t.add(`glow`,new c(.35,.012,6,32),o(.925)),t.add(`dark`,new c(.26,.037,7,32),o(.713,{color:z})),t.add(`glow`,new c(.235,.02,6,32),o(.729));for(let n=0;n<12;n++){let o=n*F/6;t.add(`dark`,new u(.048,.028,.205),{p:[e+.434*a*Math.cos(o),r+.434*a*Math.sin(o),i+.61*a],r:[0,0,o],s:[a,a,a],color:n%3?z:R})}t.add(`dark`,new x(.1,.42,12).rotateX(F/2),o(.5,{color:R}));for(let n=0;n<6;n++)t.add(`dark`,new u(.012,.2,.2),{p:[e+Math.cos(n*F/3)*.22*a,r+Math.sin(n*F/3)*.22*a,i+.56*a],r:[0,0,n*F/3],s:[a,a,a],color:z});s.push([e,r,i+.9*a])}let d=.38;for(let[e,n,r,i]of Se){let[a,o,s,c]=[.6+e*d,1.14-n*d,.6+r*d,1.14-i*d];t.add(`dark`,new u(Math.hypot(s-a,c-o)+.06,.008,.078),{p:[(a+s)/2,.453,(o+c)/2],r:[0,Math.atan2(o-c,s-a),0],color:R})}for(let e=0;e<3;e++)t.add(`accent`,new u(.52-e*.1,.008,.09),{p:[-.95-e*.05,.453,.55+e*.2],r:[0,-.55,0]});for(let e=0;e<5;e++)t.add(`dark`,new u(.03,.008,.16),{p:[-.6-e*.09,.453,1.22+e*.027],color:R});let f={ivory:new A({vertexColors:!0,roughness:.42,metalness:.05}),accent:new A({color:new g(e),vertexColors:!0,roughness:.38,metalness:.1}),dark:new A({vertexColors:!0,roughness:.55,metalness:.6}),metal:new A({color:0xa8b7c1,vertexColors:!0,roughness:.29,metalness:.88,side:2}),canopy:new ae({color:662605,vertexColors:!0,roughness:.1,metalness:.55,clearcoat:1,clearcoatRoughness:.05,iridescence:1,iridescenceIOR:1.7,iridescenceThicknessMinimum:180,iridescenceThicknessMaximum:620}),glow:new A({color:401962,emissive:2350079,emissiveIntensity:1.35,vertexColors:!0,roughness:.4,toneMapped:!1})},p=new i;for(let e of Object.values(t.data))for(let t=0;t<e.pos.length;t+=3)p.expandByPoint(new j(e.pos[t],e.pos[t+1],e.pos[t+2]));let m=p.getCenter(new j),h=new se;h.name=`ionwake-saltskimmer`;for(let[e,n]of Object.entries(t.data)){for(let e=0;e<n.pos.length;e+=3)n.pos[e]-=m.x,n.pos[e+1]-=m.y,n.pos[e+2]-=m.z;let t=new k;t.setAttribute(`position`,new l(n.pos,3)),t.setAttribute(`normal`,new l(n.nor,3)),t.setAttribute(`color`,new l(n.col,3)),t.computeBoundingBox(),t.computeBoundingSphere();let r=new S(t,f[e]);r.name=`ionwake-${e}`,r.castShadow=r.receiveShadow=e!==`glow`,h.add(r)}let _=e=>Math.round(e*1e3)/1e3;return h.userData.exhaust=s.map(([e,t,n])=>[_(e-m.x),_(t-m.y),_(n-m.z)]),Object.defineProperty(h.userData,"materials",{value:f}),h.userData.size=p.getSize(new j).toArray().map(_),h}var we=class e extends S{constructor(n,r={}){super(n),this.isReflector=!0,this.type=`Reflector`,this.forceUpdate=!1,this._reflectionCameras=new WeakMap;let i=this,a=r.color===void 0?new g(8355711):new g(r.color),o=r.textureWidth||512,s=r.textureHeight||512,c=r.clipBias||0,l=r.shader||e.ReflectorShader,u=r.multisample===void 0?4:r.multisample,d=new t,f=new j,p=new j,m=new j,h=new O,_=new j(0,0,-1),v=new D,y=new j,x=new j,S=new D,C=new O,w=new T(o,s,{samples:u,type:b}),E=new M({name:l.name===void 0?`unspecified`:l.name,uniforms:oe.clone(l.uniforms),fragmentShader:l.fragmentShader,vertexShader:l.vertexShader});E.uniforms.tDiffuse.value=w.texture,E.uniforms.color.value=a,E.uniforms.textureMatrix.value=C,this.material=E,this.onBeforeRender=function(e,t,n){let r=this.getReflectionCamera(n);if(p.setFromMatrixPosition(i.matrixWorld),m.setFromMatrixPosition(n.matrixWorld),h.extractRotation(i.matrixWorld),f.set(0,0,1),f.applyMatrix4(h),y.subVectors(p,m),y.dot(f)>0&&this.forceUpdate===!1)return;y.reflect(f).negate(),y.add(p),h.extractRotation(n.matrixWorld),_.set(0,0,-1),_.applyMatrix4(h),_.add(m),x.subVectors(p,_),x.reflect(f).negate(),x.add(p),r.position.copy(y),r.up.set(0,1,0),r.up.applyMatrix4(h),r.up.reflect(f),r.lookAt(x),r.far=n.far,r.updateMatrixWorld(),r.projectionMatrix.copy(n.projectionMatrix),r.projectionMatrix.elements[8]*=-1,r.projectionMatrix.elements[12]*=-1,C.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),C.multiply(r.projectionMatrix),C.multiply(r.matrixWorldInverse),C.multiply(i.matrixWorld),d.setFromNormalAndCoplanarPoint(f,p),d.applyMatrix4(r.matrixWorldInverse),v.set(d.normal.x,d.normal.y,d.normal.z,d.constant);let a=r.projectionMatrix;r.isOrthographicCamera?(S.x=(Math.sign(v.x)+a.elements[8])/a.elements[0],S.y=(Math.sign(v.y)+a.elements[9])/a.elements[5],S.z=-n.far,S.w=1):(S.x=(Math.sign(v.x)+a.elements[8])/a.elements[0],S.y=(Math.sign(v.y)+a.elements[9])/a.elements[5],S.z=-1,S.w=(1+a.elements[10])/a.elements[14]),v.multiplyScalar(2/v.dot(S)),a.elements[2]=v.x,a.elements[6]=v.y,r.isOrthographicCamera?(a.elements[10]=v.z-c,a.elements[14]=v.w-1):(a.elements[10]=v.z+1-c,a.elements[14]=v.w),i.visible=!1;let o=e.getRenderTarget(),s=e.xr.enabled,l=e.shadowMap.autoUpdate;e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.setRenderTarget(w),e.state.buffers.depth.setMask(!0),e.autoClear===!1&&e.clear(),e.render(t,r),e.xr.enabled=s,e.shadowMap.autoUpdate=l,e.setRenderTarget(o);let u=n.viewport;u!==void 0&&e.state.viewport(u),i.visible=!0,this.forceUpdate=!1},this.getRenderTarget=function(){return w},this.dispose=function(){w.dispose(),i.material.dispose()},this.getReflectionCamera=function(e){let t=this._reflectionCameras.get(e);return t===void 0&&(t=e.clone(),this._reflectionCameras.set(e,t)),t}}};we.ReflectorShader={name:`ReflectorShader`,uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null}},vertexShader:`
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

		}`};function G(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0)/4294967296}var K=e=>84*Math.sin(.0041*e-.75)+30*Math.cos(.0075*e+.3)+13*Math.sin(.0091*e+1),q=e=>K(e+.5)-K(e-.5),Te=`
uniform sampler2D field;
float n(vec2 p) {return texture2D(field,p/256.,-1.1).r;}
float fb(vec2 p){
  return n(p)*.52+n(p*2.05+21.)*.26+n(p*4.14+61.)*.14+n(p*8.37)*.08;
}
`;function Ee(){let e=G(107),t=new Uint8Array(262144);for(let n=0;n<t.length;n++)t[n]=Math.floor(e()*256);let n=new E(t,256,256);return n.wrapS=n.wrapT=_,n.magFilter=p,n.minFilter=o,n.generateMipmaps=!0,n.needsUpdate=!0,n}var De=Te+`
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
}`,Oe=Te+`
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
}`,ke=`
uniform mat4 textureMatrix;
varying vec3 pos;
varying vec4 mirrorUV;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);
 pos=p.xyz;
 mirrorUV=textureMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*viewMatrix*p;
}`;function Ae(e,t){let n=t===`high`,r=Ee(),i={value:0},a=new j(-.61,.425,-.62).normalize(),o={sun:{value:a},field:{value:r},clock:i},s=new S(new ie(1460,40,20),new M({depthWrite:!1,side:1,uniforms:o,vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,fragmentShader:De}));s.frustumCulled=!1,s.renderOrder=8,e.add(s);let c=Array.from({length:4},()=>new D),l={uniforms:{textureMatrix:{value:new O},tDiffuse:{value:null},color:{value:new g},mirrored:{value:+!!n},racers:{value:c},pulse:{value:0},...o},vertexShader:ke,fragmentShader:Oe},u=new ee(3400,3400),d=n?new we(u,{shader:l,textureWidth:640,textureHeight:384,multisample:0,clipBias:.001}):new S(u,new M(l)),f=d.material.uniforms;return f.field=o.field,f.clock=i,f.racers.value=c,d.rotation.x=-Math.PI*.5,d.renderOrder=4,e.add(d),{field:r,sun:a,update(e,t){i.value=t,d.position.z=-e.d;for(let t=0;t<4;t++){let n=t?e.rivals[t-1]:e;c[t].set(K(n.d)+n.x,-n.d,q(n.d),n.end?-1:!t&&e.boosting?1:0)}},dispose(){d.dispose?.()}}}var je=`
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
}`;function Me(e,t){let n=[],r=[],i=[];function a(a,o,s,c,l,u=0){let d=t?9:14,f=n.length/3,p=u===1?[0,.05,.17,.22,.4,.55,.65,.74,.8,.9,.93,1]:[0,.065,.18,.35,.48,.54,.64,.8,.84,.95,1],m=u===1?[1.24,1.1,.9,.81,.72,.57,.52,.56,.57,.595,.52,.32]:[1.29,1.04,.92,.82,.83,.77,.79,.68,.72,.7,.46],h=(e()-.5)*.5,g=(e()-.5)*.46,_=e()*6.28,v=Array.from({length:d},()=>.78+e()*.39),y=.76+e()*.39,b=e();for(let t=0;t<p.length;t++){let u=p[t],x=m[t]*(.94+.12*e());for(let p=0;p<d;p++){let m=_+p*6.283185/d,S=x*v[p]*(.925+e()*.15),C=u+.026*Math.sin(2*m+b*6.28)+.024*(e()-.5);if(n.push(a+s*(S*Math.cos(m)+u*g),C*(l+4)-4,-o+c*(S*Math.sin(m)+u*h)),r.push(y,b,.62+.38*u+(t===4||t===7?-.2:0)),t){let e=f+(t-1)*d+p,n=f+(t-1)*d+(p+1)%d;i.push(e,e+d,n,n,e+d,n+d)}}}let x=f+(p.length-1)*d;for(let e=1;e<d-1;e++)i.push(x,x+e+1,x+e)}function o(e){let t=new k;return t.setAttribute(`position`,new l(n,3)),t.setAttribute(`color`,new l(r,3)),t.setIndex(i),t.computeBoundingSphere(),new S(t,e)}return{rock:a,mesh:o}}function Ne(e,t,n){let r=n===`low`,i=new M({vertexColors:!0,uniforms:{field:{value:t.field},sun:{value:t.sun}},vertexShader:`varying vec3 point;varying vec3 shade;
  void main(){point=position;shade=color;gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,fragmentShader:je}),a=[];for(let t=-300;t<=6900;t+=300){let n=G(31e3+t),{rock:o,mesh:s}=Me(n,r);for(let e of[-1,1]){for(let r=0;r<18;r++){let i=t+(r+n())*300/18,a=5+n()*9,s=34+8*Math.sin(i*.023)+n()*14;o(K(i)+e*(s+1.28*a),i,a,8+n()*6,1.4+n()**2*11)}for(let r=0;r<8;r++){let i=t+(r+n()*.7)*37.5,a=i>1820&&i<3950,s=i>4030,c=9+n()*20,l=14+n()*17,u=4+n()*(a?8:s?92:64),d=K(i)+e*(32+1.42*c+l*.36+u),f=12+n()**2*(a?145:s?64:99);o(d,i,c,l,f*(e>0&&i<520?.42:1),r%2),f>40&&o(d+e*6,i+14,8+n()*10,9+n()*7,f*(e>0&&i<520?.32:.74),1)}for(let r=0;r<5;r++){let i=t+(r+n())*60;o(K(i)+e*(149+n()*156),i,34+n()*46,35+n()*39,34+n()*(e>0&&i<650?37:127),r%2)}for(let r=0;r<5;r++){let i=t+(r+n())*60;o(K(i)+e*(390+n()*195),i,60+n()*77,60+n()*80,97+n()*185)}}if(t===0)for(let[e,t,n,r,i]of[[-68,92,23,24,85],[-92,147,22,25,128],[-103,170,46,25,66],[86,237,31,23,34],[76,266,16,19,46],[64,126,15,15,21],[-43,64,9,12,28],[-56,76,10,15,40]])o(K(t)+e,t,n,r,i,1);let c=s(i);c.renderOrder=1,e.add(c),a.push({part:c,start:t})}return e=>{for(let t of a)t.part.visible=t.start<e+(r?680:1050)&&t.start+425>e}}var J=Math.PI,Y=J*2,X=0xea5534,Z=0xf2e4c9,Q=2635588,Pe=new u,Fe=new w(1,1,1,9),Ie=new g,Le=new O,$=new j,Re=new le,ze=new v;new j(0,1,0);function Be(){let e=[],t=[];function n(n,r,i,a,o,s,c,l,u=!1,d=0){let f=u?t:e;f.length||f.push([],[],[],[]);let[p,m,h,g]=f,_=p.length/3;Le.compose($.set(r,i,a),d?.isQuaternion?d:ze.setFromAxisAngle(new j(0,0,1),d),new j(o,s,c)),Re.getNormalMatrix(Le);let v=Ie.set(l);for(let e=0;e<n.attributes.position.count;e++)$.fromBufferAttribute(n.attributes.position,e).applyMatrix4(Le),p.push($.x,$.y,$.z),$.fromBufferAttribute(n.attributes.normal,e).applyNormalMatrix(Re),m.push($.x,$.y,$.z),h.push(v.r,v.g,v.b);let y=n.index?.array;if(y)for(let e of y)g.push(_+e);else for(let e=0;e<n.attributes.position.count;e++)g.push(_+e)}function r(n,r){for(let[i,a]of[[e,r.shell],[t,r.light]]){if(!i.length)continue;let[e,t,r,o]=i,s=new k;s.setAttribute(`position`,new l(e,3)),s.setAttribute(`normal`,new l(t,3)),s.setAttribute(`color`,new l(r,3)),s.setIndex(o),n.add(new S(s,a))}}return{add:n,build:r,rect:(...e)=>n(Pe,...e),pole:(e,t,r,i,a,o,s)=>n(Fe,e,t,r,i,a,i,o,s),arc(e,t,r,i,a,o,s,l,u=!1,d=32){let f=new c(i,a,6,d,s);n(f,e,t,r,1,1,1,l,u,o),f.dispose()}}}function Ve(e,t,n){for(let r of[!1,!0]){let i=r?t.gold:t.blue,a=(r?n.gold:n.blue)+.72,o=r?0xffb523:2747135,s=r?0xb24c0c:27270;e.arc(i,1.32,0,a,.42,-.16,J+.32,s),e.arc(i,1.32,.37,a,.16,-.16,J+.32,o,!0),e.arc(i,1.32,.18,a+.42,.077,.28,2.58,Z),r&&e.arc(i,1.32,.12,a+.71,.115,.7,1.74,o,!0);for(let t of[-1,1]){let n=i+t*a;e.pole(n,.45,0,.75,1.3,Q),e.pole(n,1.16,0,.58,.2,o,!0);for(let n=0;n<2;n++)e.rect(i+t*(a-.73-n*.4),1.5,.35,.14,.74,.08,o,!0,-t*.31)}e.rect(i,.065,0,2*a-.7,.065,.22,o,!0);for(let t=-1;t<=1;t++)e.rect(i+t*.59,1.32+a,.5,.38,.22,.1,Q)}}function He(e,t,n=0){e.arc(0,3,0,34,2,-.2,J+.4,Q,!1,54),e.arc(0,3,1.92,34,.29,-.1,J+.2,t?0xffca37:8841983,!0,54);for(let t=0;t<=24;t++){let n=J*t/24,r=Math.cos(n),i=Math.sin(n);e.rect(r*35,3+i*35,0,4.38,3.3,4,t%4==0?X:Z,!1,n),e.rect(r*36,3+i*36,2.07,2.18,2.45,.13,t%4==0?Z:Q,!1,n),e.rect(r*32.47,3+i*32.47,1.65,.4,2.7,.28,0xffe7b4,!0,n),t%3==1&&e.rect(r*39,3+i*39,0,6.8,.29,.28,Q,!1,n)}for(let t of[-1,1])e.rect(t*32,4,1,5,9,6,Q),e.rect(t*31,5,4.1,1.3,5,.1,X);if(t)for(let t=-15;t<=15;t++)for(let n=0;n<3;n++)e.rect(t*1.5,.065,n*1.5,1.5,.08,1.5,(t+n)%2?1582379:Z)}function Ue(e,t,n,r,i,a){e.pole(t,n+a*.5,r,.105,a,Q),e.rect(t-i*1.7,n+a-4.6,r,3.12,9,.11,X),e.rect(t-i*1.7,n+a-1,r+.12,3.12,1.25,.12,Q);for(let o=0;o<3;o++)for(let s of[-1,1])e.rect(t-i*1.7+s*.52,n+a-3.4-o*1.37,r+.12,1.32,.39,.14,Z,!1,-s*.59);e.rect(t-i*1.7,n+a-8.1,r+.14,2.9,.27,.12,Z),e.pole(t,n+a+.27,r,.17,.85,0xffd7a1,!0)}function We(e){e.pole(0,7,0,26,14,Q),e.pole(0,15,0,28,5,Z),e.pole(0,18,0,27,1.4,8516863,!0);let t=new ie(26,36,14,0,Y,0,J/2);e.add(t,0,18.6,0,1,1,1,0xbbb9ac),t.dispose();for(let t=0;t<12;t++){let n=t*Y/12;e.pole(Math.cos(n)*27,13,Math.sin(n)*27,1,28,t%2?Z:X)}e.pole(0,51,0,.46,15,Q),e.pole(0,58.7,0,.73,1.7,0xff482f,!0);for(let t=0;t<3;t++)e.arc(0,30,-3-t*4,37+t*3,1.26,0,Y,t%2?Q:Z,!1,48)}function Ge(e,t,n,r){let i=t*(n%2?38:31);e.pole(i,r*.5,0,.81,r,Q),e.pole(i,r*.7,0,1.25,r*.34,Z),e.pole(i,r*.59,0,1.29,1.46,X),e.rect(i,r,0,4,3,4,Q),e.rect(i,r+.45,2.1,2.9,.64,.14,0xfcbea4,!0),e.rect(i-t*4,r-1.3,0,9,.45,.58,Z),e.rect(i-t*7.7,r-3.35,0,.19,3.97,.21,Q)}function Ke(e,t,n){let r={shell:new A({vertexColors:!0,roughness:.61,metalness:.24}),light:new re({vertexColors:!0,toneMapped:!1})},i=[];function a(t,n,a,o=!0){let s=Be();a(s);let c=new se;s.build(c,r),c.position.set(K(t)+n,0,-t),o&&(c.rotation.y=-Math.atan(q(t))),e.add(c),i.push({group:c,at:t,far:Math.abs(n)>55})}for(let e of fe)a(e.d,0,n=>Ve(n,e,t),!1);for(let t=-72;t<P+260;t+=288){let n=Be();for(let e=0;e<12;e++){let r=t+e*24;for(let t of[-1,1]){let i=K(r)+t*24.8;n.pole(i,.15,-r,.8,.75,Q),n.pole(i,.64,-r,.5,.29,t===-1?0xfe6946:0xc7fbff,!0),e%3==1&&(n.pole(i,1.52,-r,.105,1.7,Q),n.pole(i,2.45,-r,.17,.4,0xffe896,!0)),(e===4||e===10)&&Ue(n,i+t*4,0,-r,t,14+e%3*1.5)}}let a=new se;n.build(a,r),e.add(a),i.push({at:t+144,group:a,chunk:!0})}for(let e of[78,1935,3970,P])a(e,0,t=>He(t,e===P));for(let e=0;e<17;e++){let t=e%2?1:-1;a(150+e*356,0,n=>Ge(n,t,e,17+e*11%27))}for(let[e,t]of[[4130,-108],[4510,90],[5110,-87],[5630,95],[6090,-49]])a(e,t,We);return e=>{for(let{group:t,at:r,chunk:a,far:o}of i)t.visible=r-e>-(a?182:44)&&r-e<(o?1060:a?610:n===`high`?520:388)}}function qe(){let e=new Uint8Array(32768),t=new g;for(let n=0;n<64;n++)for(let r=0;r<128;r++){let i=r/128,a=n/64;a<.5?t.set(1346192).lerp(new g(0xacf0eb),a*1.3):t.set(0xffdbb2).lerp(new g(3706333),Math.min(1,(a-.5)*3.25));let o=.03+.035*Math.sin(43*i)+.026*Math.sin(97*i+.44);Math.abs(a-.5)<o&&t.set(0x9a4d33),t.convertLinearToSRGB();let s=4*(n*128+r);e[s]=t.r*255,e[s+1]=t.g*255,e[s+2]=t.b*255,e[s+3]=255}let n=new E(e,128,64);return n.mapping=303,n.colorSpace=f,n.needsUpdate=!0,n}function Je(){let e=new Uint8Array(16384);for(let t=0;t<64;t++)for(let n=0;n<64;n++){let r=N(1-Math.hypot(n-31.5,t-31.5)/32,0,1);e.set([255,255,255,255*r*r],(t*64+n)*4)}let t=new E(e,64,64);return t.magFilter=p,t.needsUpdate=!0,t}function Ye(e,t){let n=[];for(let[r,i,a]of e.userData.exhaust){let o=new ue(new C({map:t,transparent:!0,depthWrite:!1,blending:2,color:6348543,toneMapped:!1}));o.position.set(r,i,a+.12),o.renderOrder=14,e.add(o);let s=new S(new w(.026,.3,1,12,1,!0).rotateX(Math.PI*.5).translate(0,0,.5),new M({uniforms:{boost:{value:0}},transparent:!0,depthWrite:!1,blending:2,side:2,vertexShader:`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float boost;varying vec2 at;
       void main(){float a=1.-at.y;vec3 color=mix(vec3(.01,.42,.94),vec3(.58,1.,1.),a*a);
       gl_FragColor=vec4(color,a*a*(.43+.38*boost));}`}));s.material.forceSinglePass=!0,s.position.set(r,i,a),s.renderOrder=12,e.add(s),n.push({lamp:o,jet:s,k:r===0?.5:1})}return(e,t,r)=>{for(let{lamp:i,jet:a,k:o}of n){let n=.91+.09*Math.sin(48*r+11*o),s=(t?1.3:.78)*n;i.scale.setScalar(o*2.25*s),i.material.opacity=t?.94:.72,a.material.uniforms.boost.value=+!!t,a.scale.set(o,o,o*s*(1.25+e*(t?.024:.009)))}}}function Xe(t,n){let r=n?74:210,i=G(3967),o=new Float32Array(r*3),c=new Float32Array(r*4);for(let e=0;e<c.length;e++)c[e]=i();let l=new k,u=new e(o,3);l.setAttribute(`position`,u);let d=new a(l,new s({size:.085,color:0xacfffa,transparent:!0,depthWrite:!1,opacity:.75,blending:2}));return d.frustumCulled=!1,d.renderOrder=10,t.add(d),(e,t,n)=>{if(d.visible=n,n){for(let n=0;n<r;n++){let r=n*4,i=(c[r]+t*(2.1+c[r+1]))%1,a=n%2?1:-1,s=i*9+1.27;o[3*n]=K(e.d-s)+e.x+a*(1.44+c[r+2]+s*.29)-e.vx*i*.055,o[3*n+1]=.03+Math.sin(i*2.76)*c[r+3]*1.42,o[3*n+2]=-e.d+s}u.needsUpdate=!0}}}function Ze({scene:e,camera:t,renderer:n,options:i,quality:a,reducedMotion:o,finish:s,sound:c}){let l=de({difficulty:i.difficulty,finish:s,sound:c}),u=l.state,d=a===`low`,f=qe(),p=[n.toneMapping,n.toneMappingExposure];n.toneMapping=4,n.toneMappingExposure=.82,e.environment=f,e.environmentIntensity=.55,e.fog=new r(0xffe2c7,.0025);let h=Ae(e,a),g=new m(0xffe4b6,3);g.position.copy(h.sun).multiplyScalar(70);let _=new m(0xbde3ff,1.1);_.position.set(4,6,7),e.add(g,_,new y(0xe1e9ff,7516842,1.33));let v=Ne(e,h,a),b=Ke(e,l.level,a),x=Xe(e,d),S=Je(),C=[i.accent,`#ffe135`,`#197cff`,`#373247`].map((t,n)=>{let r=Ce(t);return n&&(r.scale.setScalar(.91),r.userData.materials.ivory.color.set([0,4405577,0x9fbde3,0xff744d][n]),r.userData.materials.glow.emissive.set(n===2?4650995:0xff8134)),e.add(r),{craft:r,fire:Ye(r,S)}}),w=0,T=0,E=0,D=0,O=0;function k(){l.reset(),w=T=E=D=O=0}function ee(e,n){let r=n===`ready`,i=n===`play`,a=w+=e,s=+!o,c=-Math.atan(q(u.d));r?O+=e:i&&(O=0);let l=r?Math.cos(O*.34)*1.5*s:0,f=1-Math.exp(-6.7*e);T+=(N(u.vx/27,-1,1)-T)*f,D+=(+!!u.boosting-D)*f,E+=(T*.068+(q(u.d+40)-q(u.d))*.27-E)*f;let p=1.34+.044*Math.sin(3.4*a),m=K(u.d)+u.x;for(let e=0;e<4;e++){let{craft:t,fire:n}=C[e],r=e?u.rivals[e-1]:u;if(t.visible=!e||!r.end&&r.d>u.d-9&&r.d<u.d+(d?190:365),!t.visible)continue;let i=e?.045*Math.sin(a*1.45+e):T;t.position.set(e?K(r.d)+r.x:m,p+.085*Math.sin(4*a+e*13),-r.d);let o=.017-.05*(e?0:D)+.01*Math.sin(a*3+e);t.rotation.set(o,-Math.atan(q(r.d))-i*.135,-i*.41-(q(r.d+36)-q(r.d))*.32,`YXZ`),n(r.speed,e?r.speed>110:u.boosting,a)}let g=N((1.2-t.aspect)*1.27,0,1);t.fov=54+17*g+(i?3:0)+D*s*9;let _=11.35+g*2.65+D*s*.94,y=30+9*D,S=s*N((u.bump-.32)*2.86,0,1)*.093;t.position.set(m+Math.sin(c)*_+l-T*.94,4.08+g*.25+S*Math.sin(a*74),-u.d+Math.cos(c)*_),t.lookAt(K(u.d+y)+u.x*.78+T*3.1,1.54+g,-u.d-y),t.rotateZ(s*E+S*.25*Math.sin(a*65)),t.near=.14,t.far=1670,t.updateProjectionMatrix(),h.update(u,a),v(u.d),b(u.d),x(u,a,!r)}return{reset:k,update:l.update,inspect:l.inspect,status:l.status,render:ee,dispose(){n.toneMapping=p[0],n.toneMappingExposure=p[1],e.environment=null,f.dispose(),h.dispose()}}}export{Ce as createAsset,Ze as createGame};