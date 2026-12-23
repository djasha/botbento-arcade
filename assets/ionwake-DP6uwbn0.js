import{$ as e,$n as t,An as n,Dr as r,Fn as i,Gr as a,Gt as o,Hr as s,In as c,Ir as l,Jn as u,Jr as d,Kn as f,Kr as p,Kt as m,Lr as h,Nr as g,Or as _,Q as v,Qn as y,Qt as b,Sr as x,Ut as S,Wt as C,Xr as w,Xt as T,Yn as E,_n as D,dn as O,dr as k,en as ee,et as te,gn as ne,gr as re,in as A,mr as ie,pn as j,pr as ae,qn as M,qr as N,rn as oe,sn as se,tt as ce,un as le,ur as ue,vn as de,wr as fe,yn as pe}from"./online-BmVixyw_.js";var P=Math.PI,F=0xefe6d2,I=0xe0d3b8,L=1711911,R=3883854,me=0xffffff,z=[[-3.2,.02,.015,.36],[-2.8,.13,.06,.37],[-2.1,.27,.12,.39],[-1.2,.4,.18,.42],[-.2,.47,.23,.45],[.8,.43,.22,.47],[1.6,.28,.16,.49],[2,.19,.13,.5]],B=[[-1.9,.03,.03,.34],[-1.5,.14,.11,.35],[-.6,.27,.21,.37],[.6,.31,.26,.4],[1.6,.3,.26,.42],[2.35,.27,.25,.42]],he=[[-1.75,.05,.03,.5],[-1.3,.2,.15,.54],[-.6,.27,.25,.57],[.1,.25,.23,.6],[.75,.09,.07,.62]],ge=1.9,_e=.42,ve=2.3;function ye(e,t){let n=Math.min(Math.max(t,0),1)*(e.length-1),r=Math.min(Math.floor(n),e.length-2),i=n-r,a=t=>e[Math.min(Math.max(t,0),e.length-1)],[o,s,c,l]=[a(r-1),a(r),a(r+1),a(r+2)];return s.map((e,t)=>.5*(2*s[t]+(c[t]-o[t])*i+(2*o[t]-5*s[t]+4*c[t]-l[t])*i*i+(3*s[t]-3*c[t]+l[t]-o[t])*i*i*i))}function V(e,{rings:t=22,segs:n=24,t0:r=0,t1:i=1,a0:a=0,a1:o=2*P,grow:s=0,belly:c=.6,e:l=2.6,caps:u=!1}={}){let d=o-a>=2*P-1e-6,f=d?n:n+1,p=[],h=[];for(let u=0;u<=t;u++){let[d,m,h,g]=ye(e,r+(i-r)*u/t);for(let e=0;e<f;e++){let t=a+(o-a)*e/n,r=Math.cos(t),i=Math.sin(t),u=Math.sign(r)*Math.abs(r)**(2/l)*(m+s),f=Math.sign(i)*Math.abs(i)**(2/l)*(h+s)*(i<0?c:1);p.push(u,g+f,d)}}for(let e=0;e<t;e++)for(let t=0;t<n;t++){let n=e*f+t,r=e*f+(t+1)%f;h.push(n,r,n+f,r,r+f,n+f)}let g=new m;if(g.setAttribute(`position`,new j(p,3)),g.setIndex(h),g.computeVertexNormals(),!u||!d)return[g];let _=(e,t)=>{let n=e*f*3,r=[0,0,0];for(let e=0;e<f;e++)for(let t=0;t<3;t++)r[t]+=p[n+e*3+t]/f;let i=[];for(let e=0;e<f;e++){let a=(e+1)%f*3,o=[p[n+e*3],p[n+e*3+1],p[n+e*3+2]],s=[p[n+a],p[n+a+1],p[n+a+2]];i.push(...r,...t?s:o,...t?o:s)}let a=new m;return a.setAttribute(`position`,new j(i,3)),a.computeVertexNormals(),a};return[g,_(0,!0),_(t,!1)]}function be(e,t,n){let r=new _(e.map(([e,t])=>new p(e,t)));return new O(r,{depth:t,steps:1,bevelEnabled:!0,bevelThickness:n,bevelSize:n,bevelSegments:1})}function H(e,t,n,r=.012){return be(e,n-r*2,r).rotateX(P/2).translate(0,t-r,0)}function U(e,t,n=.01){return be(e,t-n*2,n).rotateY(-P/2).translate(t/2-n,0,0)}var xe=class{constructor(){this.data={}}add(e,t,{p:n=[0,0,0],r=[0,0,0],s:i=[1,1,1],color:a=me,mirror:o=!1}={}){let s=new M().compose(new N(...n),new re().setFromEuler(new le(...r)),new N(...i)),c=new M().makeScale(-1,1,1),l=this.data[e]??={pos:[],nor:[],col:[]},u=new b(a);for(let e of[].concat(t)){for(let t of o?[s,c.clone().multiply(s)]:[s]){let n=(e.index?e.toNonIndexed():e.clone()).applyMatrix4(t),r=n.getAttribute(`position`).array,i=n.getAttribute(`normal`).array,a=t.determinant()<0;for(let e=0;e<r.length;e+=9)for(let t of a?[0,2,1]:[0,1,2]){let n=e+t*3;l.pos.push(r[n],r[n+1],r[n+2]),l.nor.push(i[n],i[n+1],i[n+2]),l.col.push(u.r,u.g,u.b)}n.dispose()}e.dispose()}}};function Se(){return new n([[.24,0],[.3,.18],[.4,.5],[.44,.62],[.44,.86],[.41,.9],[.36,.9],[.33,.6],[.22,.3],[.1,.28]].map(([e,t])=>new p(e,t)),32).rotateX(P/2)}var Ce=[[.02,1.56,1,1.62],[1,1.62,.96,.92],[.96,.92,0,.03],[0,.03,1.04,0],[1.38,1.6,2.4,1.56],[2.4,1.56,1.72,-.02],[1.66,.84,2.3,.8]];function we(e=`#ff4827`){let n=new xe,r=ge;n.add(`ivory`,V(z,{rings:34,segs:28,caps:!0}),{color:F}),n.add(`accent`,V(z,{rings:6,segs:28,t1:.13,grow:.006})),n.add(`accent`,V(z,{rings:26,segs:6,t0:.13,t1:.96,a0:.6*P,a1:.93*P,grow:.006})),n.add(`accent`,V(z,{rings:10,segs:3,t0:.5,t1:.9,a0:.12*P,a1:.22*P,grow:.006}));for(let e of[.3,.52,.74])n.add(`dark`,V(z,{rings:1,segs:28,t0:e,t1:e+.004,grow:.004}),{color:L});n.add(`canopy`,V(he,{rings:18,segs:20,belly:1,e:2.2,caps:!0})),n.add(`dark`,V(he,{rings:1,segs:20,t0:.5,t1:.52,belly:1,e:2.2,grow:.008}),{color:L}),n.add(`ivory`,U([[.5,.66],[1.95,.58],[1.95,.74],[.95,.9]],.06),{color:I}),n.add(`dark`,new C(.3,.08,2.4),{p:[0,.3,-.4],color:L});for(let e=0;e<5;e++)n.add(`dark`,new C(.2,.03,.045),{p:[.2,.655-e*.012,1+e*.13],r:[0,0,-.5],color:R,mirror:!0});n.add(`ivory`,V(B,{rings:24,segs:22,caps:!0}),{p:[r,0,0],color:F,mirror:!0}),n.add(`accent`,V(B,{rings:5,segs:22,t1:.16,grow:.005}),{p:[r,0,0],mirror:!0}),n.add(`accent`,V(B,{rings:16,segs:4,t0:.16,t1:.92,a0:-.12*P,a1:.2*P,grow:.005}),{p:[r,0,0],mirror:!0});for(let e of[.36,.7])n.add(`dark`,V(B,{rings:1,segs:22,t0:e,t1:e+.006,grow:.004}),{p:[r,0,0],color:L,mirror:!0});for(let e=0;e<8;e++)n.add(`dark`,new C(.34,.035,.05),{p:[r,.655,.35+e*.16],color:e%3?R:L,mirror:!0});n.add(`dark`,new C(.22,.1,2.3),{p:[r,.2,.4],color:L,mirror:!0}),n.add(`glow`,new C(.08,.02,1.9),{p:[r,.145,.4],mirror:!0}),n.add(`ivory`,H([[.3,-.9],[1.65,.1],[1.65,1.7],[.3,1.3]],.45,.07),{color:F,mirror:!0}),n.add(`dark`,H([[.35,-.84],[.54,-.66],[.54,1.24],[.35,1.22]],.455,.036,.004),{color:R,mirror:!0}),n.add(`dark`,H([[.35,1.27],[1.71,1.58],[1.65,1.73],[.35,1.42]],.461,.091,.006),{color:L,mirror:!0}),n.add(`accent`,H([[.52,1.32],[1.36,1.52],[1.31,1.56],[.53,1.38]],.466,.016,.003),{mirror:!0});for(let e=0;e<7;e++)n.add(`dark`,new C(.065,.014,.022),{p:[.5,.46,.12+e*.13],color:L,mirror:!0}),n.add(`metal`,new C(.028,.016,.022),{p:[1.51-e*.138,.46,1.46-e*.032],mirror:!0});n.add(`accent`,H([[.36,-.78],[1.6,.14],[1.6,.36],[.36,-.56]],.458,.012,.003),{mirror:!0}),n.add(`ivory`,H([[.15,-2.35],[.95,-1.75],[.95,-1.55],[.2,-1.9]],.4,.04,.01),{color:I,mirror:!0}),n.add(`ivory`,H([[2.08,.5],[2.39,1.3],[2.39,1.72],[2.08,1.6]],.42,.04,.01),{color:F,mirror:!0}),n.add(`accent`,H([[2.3,1.1],[2.4,1.32],[2.4,1.74],[2.3,1.7]],.426,.052,.004),{mirror:!0});let i={p:[r,.6,0],r:[0,0,-.2],mirror:!0};n.add(`ivory`,U([[.7,0],[2.3,0],[2.85,.76],[2.45,.76]],.05),{...i,color:F}),n.add(`accent`,U([[1.75,.45],[2.6,.45],[2.87,.78],[2.43,.78]],.066,.004),i);for(let e=0;e<3;e++)n.add(e===2?`ivory`:`dark`,H([[.25,1.55],[1.62,1.75],[1.62,2.1],[.25,1.9]],.34+e*.1,.025,.006),{color:e===2?I:R,mirror:!0}),n.add(`dark`,H([[.03,0],[.3,.1],[.3,.38],[.03,.3]],0,.02,.005),{p:[2,.8+e*.13,1.55+e*.32],r:[0,0,-.2],color:R,mirror:!0});let a=[[r,_e,ve,1],[-1.9,_e,ve,1],[0,.5,1.95,.5]],o=[];for(let[e,t,r,i]of a){let a=(n,a={})=>({p:[e,t,r+n*i],s:[i,i,i],...a});n.add(`metal`,Se(),a(0));for(let[e,t]of[[.2,.325],[.34,.37],[.48,.412]])n.add(`dark`,new s(t,.022,6,28),a(e,{color:R}));n.add(`accent`,new s(.452,.016,6,28),a(.74)),n.add(`glow`,new T(.31,24),a(.46)),n.add(`dark`,new s(.37,.039,7,32),a(.904,{color:L})),n.add(`glow`,new s(.35,.012,6,32),a(.925)),n.add(`dark`,new s(.26,.037,7,32),a(.713,{color:R})),n.add(`glow`,new s(.235,.02,6,32),a(.729));for(let a=0;a<12;a++){let o=a*P/6;n.add(`dark`,new C(.048,.028,.205),{p:[e+.434*i*Math.cos(o),t+.434*i*Math.sin(o),r+.61*i],r:[0,0,o],s:[i,i,i],color:a%3?R:L})}n.add(`dark`,new ee(.1,.42,12).rotateX(P/2),a(.5,{color:L}));for(let a=0;a<6;a++)n.add(`dark`,new C(.012,.2,.2),{p:[e+Math.cos(a*P/3)*.22*i,t+Math.sin(a*P/3)*.22*i,r+.56*i],r:[0,0,a*P/3],s:[i,i,i],color:R});o.push([e,t,r+.9*i])}let c=.38;for(let[e,t,r,i]of Ce){let[a,o,s,l]=[.6+e*c,1.14-t*c,.6+r*c,1.14-i*c];n.add(`dark`,new C(Math.hypot(s-a,l-o)+.06,.008,.078),{p:[(a+s)/2,.453,(o+l)/2],r:[0,Math.atan2(o-l,s-a),0],color:L})}for(let e=0;e<3;e++)n.add(`accent`,new C(.52-e*.1,.008,.09),{p:[-.95-e*.05,.453,.55+e*.2],r:[0,-.55,0]});for(let e=0;e<5;e++)n.add(`dark`,new C(.03,.008,.16),{p:[-.6-e*.09,.453,1.22+e*.027],color:L});let l={ivory:new t({vertexColors:!0,roughness:.42,metalness:.05}),accent:new t({color:new b(e),vertexColors:!0,roughness:.38,metalness:.1}),dark:new t({vertexColors:!0,roughness:.55,metalness:.6}),metal:new t({color:0xa8b7c1,vertexColors:!0,roughness:.29,metalness:.88,side:2}),canopy:new y({color:662605,vertexColors:!0,roughness:.1,metalness:.55,clearcoat:1,clearcoatRoughness:.05,iridescence:1,iridescenceIOR:1.7,iridescenceThicknessMinimum:180,iridescenceThicknessMaximum:620}),glow:new t({color:401962,emissive:2350079,emissiveIntensity:1.35,vertexColors:!0,roughness:.4,toneMapped:!1})},d=new S;for(let e of Object.values(n.data))for(let t=0;t<e.pos.length;t+=3)d.expandByPoint(new N(e.pos[t],e.pos[t+1],e.pos[t+2]));let f=d.getCenter(new N),p=new D;p.name=`ionwake-saltskimmer`;for(let[e,t]of Object.entries(n.data)){for(let e=0;e<t.pos.length;e+=3)t.pos[e]-=f.x,t.pos[e+1]-=f.y,t.pos[e+2]-=f.z;let n=new m;n.setAttribute(`position`,new j(t.pos,3)),n.setAttribute(`normal`,new j(t.nor,3)),n.setAttribute(`color`,new j(t.col,3)),n.computeBoundingBox(),n.computeBoundingSphere();let r=new u(n,l[e]);r.name=`ionwake-${e}`,r.castShadow=r.receiveShadow=e!==`glow`,p.add(r)}let h=e=>Math.round(e*1e3)/1e3;return p.userData.exhaust=o.map(([e,t,n])=>[h(e-f.x),h(t-f.y),h(n-f.z)]),Object.defineProperty(p.userData,"materials",{value:l}),p.userData.size=d.getSize(new N).toArray().map(h),p}var Te=class e extends u{constructor(t,n={}){super(t),this.isReflector=!0,this.type=`Reflector`,this.forceUpdate=!1,this._reflectionCameras=new WeakMap;let i=this,o=n.color===void 0?new b(8355711):new b(n.color),s=n.textureWidth||512,c=n.textureHeight||512,l=n.clipBias||0,u=n.shader||e.ReflectorShader,f=n.multisample===void 0?4:n.multisample,p=new ue,m=new N,h=new N,g=new N,_=new M,v=new N(0,0,-1),y=new d,x=new N,S=new N,C=new d,T=new M,E=new w(s,c,{samples:f,type:de}),D=new r({name:u.name===void 0?`unspecified`:u.name,uniforms:a.clone(u.uniforms),fragmentShader:u.fragmentShader,vertexShader:u.vertexShader});D.uniforms.tDiffuse.value=E.texture,D.uniforms.color.value=o,D.uniforms.textureMatrix.value=T,this.material=D,this.onBeforeRender=function(e,t,n){let r=this.getReflectionCamera(n);if(h.setFromMatrixPosition(i.matrixWorld),g.setFromMatrixPosition(n.matrixWorld),_.extractRotation(i.matrixWorld),m.set(0,0,1),m.applyMatrix4(_),x.subVectors(h,g),x.dot(m)>0&&this.forceUpdate===!1)return;x.reflect(m).negate(),x.add(h),_.extractRotation(n.matrixWorld),v.set(0,0,-1),v.applyMatrix4(_),v.add(g),S.subVectors(h,v),S.reflect(m).negate(),S.add(h),r.position.copy(x),r.up.set(0,1,0),r.up.applyMatrix4(_),r.up.reflect(m),r.lookAt(S),r.far=n.far,r.updateMatrixWorld(),r.projectionMatrix.copy(n.projectionMatrix),r.projectionMatrix.elements[8]*=-1,r.projectionMatrix.elements[12]*=-1,T.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),T.multiply(r.projectionMatrix),T.multiply(r.matrixWorldInverse),T.multiply(i.matrixWorld),p.setFromNormalAndCoplanarPoint(m,h),p.applyMatrix4(r.matrixWorldInverse),y.set(p.normal.x,p.normal.y,p.normal.z,p.constant);let a=r.projectionMatrix;r.isOrthographicCamera?(C.x=(Math.sign(y.x)+a.elements[8])/a.elements[0],C.y=(Math.sign(y.y)+a.elements[9])/a.elements[5],C.z=-n.far,C.w=1):(C.x=(Math.sign(y.x)+a.elements[8])/a.elements[0],C.y=(Math.sign(y.y)+a.elements[9])/a.elements[5],C.z=-1,C.w=(1+a.elements[10])/a.elements[14]),y.multiplyScalar(2/y.dot(C)),a.elements[2]=y.x,a.elements[6]=y.y,r.isOrthographicCamera?(a.elements[10]=y.z-l,a.elements[14]=y.w-1):(a.elements[10]=y.z+1-l,a.elements[14]=y.w),i.visible=!1;let o=e.getRenderTarget(),s=e.xr.enabled,c=e.shadowMap.autoUpdate;e.xr.enabled=!1,e.shadowMap.autoUpdate=!1,e.setRenderTarget(E),e.state.buffers.depth.setMask(!0),e.autoClear===!1&&e.clear(),e.render(t,r),e.xr.enabled=s,e.shadowMap.autoUpdate=c,e.setRenderTarget(o);let u=n.viewport;u!==void 0&&e.state.viewport(u),i.visible=!0,this.forceUpdate=!1},this.getRenderTarget=function(){return E},this.dispose=function(){E.dispose(),i.material.dispose()},this.getReflectionCamera=function(e){let t=this._reflectionCameras.get(e);return t===void 0&&(t=e.clone(),this._reflectionCameras.set(e,t)),t}}};Te.ReflectorShader={name:`ReflectorShader`,uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null}},vertexShader:`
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

		}`};function W(e){let t=e>>>0;return()=>(t=Math.imul(t,1664525)+0x3c6ef35f>>>0)/4294967296}var G=e=>84*Math.sin(.0041*e-.75)+30*Math.cos(.0075*e+.3)+13*Math.sin(.0091*e+1),K=e=>G(e+.5)-G(e-.5),Ee=`
uniform sampler2D field;
float n(vec2 p) {return texture2D(field,p/256.,-1.1).r;}
float fb(vec2 p){
  return n(p)*.52+n(p*2.05+21.)*.26+n(p*4.14+61.)*.14+n(p*8.37)*.08;
}
`;function De(){let e=W(107),t=new Uint8Array(262144);for(let n=0;n<t.length;n++)t[n]=Math.floor(e()*256);let n=new A(t,256,256);return n.wrapS=n.wrapT=x,n.magFilter=i,n.minFilter=c,n.generateMipmaps=!0,n.needsUpdate=!0,n}var Oe=Ee+`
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
}`,ke=Ee+`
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
}`,Ae=`
uniform mat4 textureMatrix;
varying vec3 pos;
varying vec4 mirrorUV;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);
 pos=p.xyz;
 mirrorUV=textureMatrix*vec4(position,1.);
 gl_Position=projectionMatrix*viewMatrix*p;
}`;function je(e,t){let n=t===`high`,i=De(),a={value:0},o=new N(-.61,.425,-.62).normalize(),s={sun:{value:o},field:{value:i},clock:a},c=new u(new g(1460,40,20),new r({depthWrite:!1,side:1,uniforms:s,vertexShader:`varying vec3 ray;void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,fragmentShader:Oe}));c.frustumCulled=!1,c.renderOrder=8,e.add(c);let l=Array.from({length:4},()=>new d),f={uniforms:{textureMatrix:{value:new M},tDiffuse:{value:null},color:{value:new b},mirrored:{value:+!!n},racers:{value:l},pulse:{value:0},...s},vertexShader:Ae,fragmentShader:ke},p=new k(3400,3400),m=n?new Te(p,{shader:f,textureWidth:640,textureHeight:384,multisample:0,clipBias:.001}):new u(p,new r(f)),h=m.material.uniforms;return h.field=s.field,h.clock=a,h.racers.value=l,m.rotation.x=-Math.PI*.5,m.renderOrder=4,e.add(m),{field:i,sun:o,update(e,t){a.value=t,m.position.z=-e.d;for(let t=0;t<4;t++){let n=t?e.rivals[t-1]:e;l[t].set(G(n.d)+n.x,-n.d,K(n.d),n.end?-1:!t&&e.boosting?1:0)}},dispose(){m.dispose?.()}}}var Me=`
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
}`;function Ne(e,t){let n=[],r=[],i=[];function a(a,o,s,c,l,u=0){let d=t?9:14,f=n.length/3,p=u===1?[0,.05,.17,.22,.4,.55,.65,.74,.8,.9,.93,1]:[0,.065,.18,.35,.48,.54,.64,.8,.84,.95,1],m=u===1?[1.24,1.1,.9,.81,.72,.57,.52,.56,.57,.595,.52,.32]:[1.29,1.04,.92,.82,.83,.77,.79,.68,.72,.7,.46],h=(e()-.5)*.5,g=(e()-.5)*.46,_=e()*6.28,v=Array.from({length:d},()=>.78+e()*.39),y=.76+e()*.39,b=e();for(let t=0;t<p.length;t++){let u=p[t],x=m[t]*(.94+.12*e());for(let p=0;p<d;p++){let m=_+p*6.283185/d,S=x*v[p]*(.925+e()*.15),C=u+.026*Math.sin(2*m+b*6.28)+.024*(e()-.5);if(n.push(a+s*(S*Math.cos(m)+u*g),C*(l+4)-4,-o+c*(S*Math.sin(m)+u*h)),r.push(y,b,.62+.38*u+(t===4||t===7?-.2:0)),t){let e=f+(t-1)*d+p,n=f+(t-1)*d+(p+1)%d;i.push(e,e+d,n,n,e+d,n+d)}}}let x=f+(p.length-1)*d;for(let e=1;e<d-1;e++)i.push(x,x+e+1,x+e)}function o(e){let t=new m;return t.setAttribute(`position`,new j(n,3)),t.setAttribute(`color`,new j(r,3)),t.setIndex(i),t.computeBoundingSphere(),new u(t,e)}return{rock:a,mesh:o}}function Pe(e,t,n){let i=n===`low`,a=new r({vertexColors:!0,uniforms:{field:{value:t.field},sun:{value:t.sun}},vertexShader:`varying vec3 point;varying vec3 shade;
  void main(){point=position;shade=color;gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);}`,fragmentShader:Me}),o=[];for(let t=-300;t<=6900;t+=300){let n=W(31e3+t),{rock:r,mesh:s}=Ne(n,i);for(let e of[-1,1]){for(let i=0;i<18;i++){let a=t+(i+n())*300/18,o=5+n()*9,s=34+8*Math.sin(a*.023)+n()*14;r(G(a)+e*(s+1.28*o),a,o,8+n()*6,1.4+n()**2*11)}for(let i=0;i<8;i++){let a=t+(i+n()*.7)*37.5,o=a>1820&&a<3950,s=a>4030,c=9+n()*20,l=14+n()*17,u=4+n()*(o?8:s?92:64),d=G(a)+e*(32+1.42*c+l*.36+u),f=12+n()**2*(o?145:s?64:99);r(d,a,c,l,f*(e>0&&a<520?.42:1),i%2),f>40&&r(d+e*6,a+14,8+n()*10,9+n()*7,f*(e>0&&a<520?.32:.74),1)}for(let i=0;i<5;i++){let a=t+(i+n())*60;r(G(a)+e*(149+n()*156),a,34+n()*46,35+n()*39,34+n()*(e>0&&a<650?37:127),i%2)}for(let i=0;i<5;i++){let a=t+(i+n())*60;r(G(a)+e*(390+n()*195),a,60+n()*77,60+n()*80,97+n()*185)}}if(t===0)for(let[e,t,n,i,a]of[[-68,92,23,24,85],[-92,147,22,25,128],[-103,170,46,25,66],[86,237,31,23,34],[76,266,16,19,46],[64,126,15,15,21],[-43,64,9,12,28],[-56,76,10,15,40]])r(G(t)+e,t,n,i,a,1);let c=s(a);c.renderOrder=1,e.add(c),o.push({part:c,start:t})}return e=>{for(let t of o)t.part.visible=t.start<e+(i?680:1050)&&t.start+425>e}}var q=Math.PI,J=q*2,Y=0xea5534,X=0xf2e4c9,Z=2635588,Fe=new C,Ie=new oe(1,1,1,9),Le=new b,Q=new M,$=new N,Re=new f,ze=new re;new N(0,1,0);function Be(){let e=[],t=[];function n(n,r,i,a,o,s,c,l,u=!1,d=0){let f=u?t:e;f.length||f.push([],[],[],[]);let[p,m,h,g]=f,_=p.length/3;Q.compose($.set(r,i,a),d?.isQuaternion?d:ze.setFromAxisAngle(new N(0,0,1),d),new N(o,s,c)),Re.getNormalMatrix(Q);let v=Le.set(l);for(let e=0;e<n.attributes.position.count;e++)$.fromBufferAttribute(n.attributes.position,e).applyMatrix4(Q),p.push($.x,$.y,$.z),$.fromBufferAttribute(n.attributes.normal,e).applyNormalMatrix(Re),m.push($.x,$.y,$.z),h.push(v.r,v.g,v.b);let y=n.index?.array;if(y)for(let e of y)g.push(_+e);else for(let e=0;e<n.attributes.position.count;e++)g.push(_+e)}function r(n,r){for(let[i,a]of[[e,r.shell],[t,r.light]]){if(!i.length)continue;let[e,t,r,o]=i,s=new m;s.setAttribute(`position`,new j(e,3)),s.setAttribute(`normal`,new j(t,3)),s.setAttribute(`color`,new j(r,3)),s.setIndex(o),n.add(new u(s,a))}}return{add:n,build:r,rect:(...e)=>n(Fe,...e),pole:(e,t,r,i,a,o,s)=>n(Ie,e,t,r,i,a,i,o,s),arc(e,t,r,i,a,o,c,l,u=!1,d=32){let f=new s(i,a,6,d,c);n(f,e,t,r,1,1,1,l,u,o),f.dispose()}}}function Ve(e,t,n){for(let r of[!1,!0]){let i=r?t.gold:t.blue,a=(r?n.gold:n.blue)+.72,o=r?0xffb523:2747135,s=r?0xb24c0c:27270;e.arc(i,1.32,0,a,.42,-.16,q+.32,s),e.arc(i,1.32,.37,a,.16,-.16,q+.32,o,!0),e.arc(i,1.32,.18,a+.42,.077,.28,2.58,X),r&&e.arc(i,1.32,.12,a+.71,.115,.7,1.74,o,!0);for(let t of[-1,1]){let n=i+t*a;e.pole(n,.45,0,.75,1.3,Z),e.pole(n,1.16,0,.58,.2,o,!0);for(let n=0;n<2;n++)e.rect(i+t*(a-.73-n*.4),1.5,.35,.14,.74,.08,o,!0,-t*.31)}e.rect(i,.065,0,2*a-.7,.065,.22,o,!0);for(let t=-1;t<=1;t++)e.rect(i+t*.59,1.32+a,.5,.38,.22,.1,Z)}}function He(e,t,n=0){e.arc(0,3,0,34,2,-.2,q+.4,Z,!1,54),e.arc(0,3,1.92,34,.29,-.1,q+.2,t?0xffca37:8841983,!0,54);for(let t=0;t<=24;t++){let n=q*t/24,r=Math.cos(n),i=Math.sin(n);e.rect(r*35,3+i*35,0,4.38,3.3,4,t%4==0?Y:X,!1,n),e.rect(r*36,3+i*36,2.07,2.18,2.45,.13,t%4==0?X:Z,!1,n),e.rect(r*32.47,3+i*32.47,1.65,.4,2.7,.28,0xffe7b4,!0,n),t%3==1&&e.rect(r*39,3+i*39,0,6.8,.29,.28,Z,!1,n)}for(let t of[-1,1])e.rect(t*32,4,1,5,9,6,Z),e.rect(t*31,5,4.1,1.3,5,.1,Y);if(t)for(let t=-15;t<=15;t++)for(let n=0;n<3;n++)e.rect(t*1.5,.065,n*1.5,1.5,.08,1.5,(t+n)%2?1582379:X)}function Ue(e,t,n,r,i,a){e.pole(t,n+a*.5,r,.105,a,Z),e.rect(t-i*1.7,n+a-4.6,r,3.12,9,.11,Y),e.rect(t-i*1.7,n+a-1,r+.12,3.12,1.25,.12,Z);for(let o=0;o<3;o++)for(let s of[-1,1])e.rect(t-i*1.7+s*.52,n+a-3.4-o*1.37,r+.12,1.32,.39,.14,X,!1,-s*.59);e.rect(t-i*1.7,n+a-8.1,r+.14,2.9,.27,.12,X),e.pole(t,n+a+.27,r,.17,.85,0xffd7a1,!0)}function We(e){e.pole(0,7,0,26,14,Z),e.pole(0,15,0,28,5,X),e.pole(0,18,0,27,1.4,8516863,!0);let t=new g(26,36,14,0,J,0,q/2);e.add(t,0,18.6,0,1,1,1,0xbbb9ac),t.dispose();for(let t=0;t<12;t++){let n=t*J/12;e.pole(Math.cos(n)*27,13,Math.sin(n)*27,1,28,t%2?X:Y)}e.pole(0,51,0,.46,15,Z),e.pole(0,58.7,0,.73,1.7,0xff482f,!0);for(let t=0;t<3;t++)e.arc(0,30,-3-t*4,37+t*3,1.26,0,J,t%2?Z:X,!1,48)}function Ge(e,t,n,r){let i=t*(n%2?38:31);e.pole(i,r*.5,0,.81,r,Z),e.pole(i,r*.7,0,1.25,r*.34,X),e.pole(i,r*.59,0,1.29,1.46,Y),e.rect(i,r,0,4,3,4,Z),e.rect(i,r+.45,2.1,2.9,.64,.14,0xfcbea4,!0),e.rect(i-t*4,r-1.3,0,9,.45,.58,X),e.rect(i-t*7.7,r-3.35,0,.19,3.97,.21,Z)}function Ke(e,n,r){let i={shell:new t({vertexColors:!0,roughness:.61,metalness:.24}),light:new E({vertexColors:!0,toneMapped:!1})},a=[];function o(t,n,r,o=!0){let s=Be();r(s);let c=new D;s.build(c,i),c.position.set(G(t)+n,0,-t),o&&(c.rotation.y=-Math.atan(K(t))),e.add(c),a.push({group:c,at:t,far:Math.abs(n)>55})}for(let e of ce)o(e.d,0,t=>Ve(t,e,n),!1);for(let t=-72;t<v+260;t+=288){let n=Be();for(let e=0;e<12;e++){let r=t+e*24;for(let t of[-1,1]){let i=G(r)+t*24.8;n.pole(i,.15,-r,.8,.75,Z),n.pole(i,.64,-r,.5,.29,t===-1?0xfe6946:0xc7fbff,!0),e%3==1&&(n.pole(i,1.52,-r,.105,1.7,Z),n.pole(i,2.45,-r,.17,.4,0xffe896,!0)),(e===4||e===10)&&Ue(n,i+t*4,0,-r,t,14+e%3*1.5)}}let r=new D;n.build(r,i),e.add(r),a.push({at:t+144,group:r,chunk:!0})}for(let e of[78,1935,3970,v])o(e,0,t=>He(t,e===v));for(let e=0;e<17;e++){let t=e%2?1:-1;o(150+e*356,0,n=>Ge(n,t,e,17+e*11%27))}for(let[e,t]of[[4130,-108],[4510,90],[5110,-87],[5630,95],[6090,-49]])o(e,t,We);return e=>{for(let{group:t,at:n,chunk:i,far:o}of a)t.visible=n-e>-(i?182:44)&&n-e<(o?1060:i?610:r===`high`?520:388)}}function qe(){let e=new Uint8Array(32768),t=new b;for(let n=0;n<64;n++)for(let r=0;r<128;r++){let i=r/128,a=n/64;a<.5?t.set(1346192).lerp(new b(0xacf0eb),a*1.3):t.set(0xffdbb2).lerp(new b(3706333),Math.min(1,(a-.5)*3.25));let o=.03+.035*Math.sin(43*i)+.026*Math.sin(97*i+.44);Math.abs(a-.5)<o&&t.set(0x9a4d33),t.convertLinearToSRGB();let s=4*(n*128+r);e[s]=t.r*255,e[s+1]=t.g*255,e[s+2]=t.b*255,e[s+3]=255}let n=new A(e,128,64);return n.mapping=303,n.colorSpace=fe,n.needsUpdate=!0,n}function Je(){let t=new Uint8Array(16384);for(let n=0;n<64;n++)for(let r=0;r<64;r++){let i=e(1-Math.hypot(r-31.5,n-31.5)/32,0,1);t.set([255,255,255,255*i*i],(n*64+r)*4)}let n=new A(t,64,64);return n.magFilter=i,n.needsUpdate=!0,n}function Ye(e,t){let n=[];for(let[i,a,o]of e.userData.exhaust){let s=new l(new h({map:t,transparent:!0,depthWrite:!1,blending:2,color:6348543,toneMapped:!1}));s.position.set(i,a,o+.12),s.renderOrder=14,e.add(s);let c=new u(new oe(.026,.3,1,12,1,!0).rotateX(Math.PI*.5).translate(0,0,.5),new r({uniforms:{boost:{value:0}},transparent:!0,depthWrite:!1,blending:2,side:2,vertexShader:`varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform float boost;varying vec2 at;
       void main(){float a=1.-at.y;vec3 color=mix(vec3(.01,.42,.94),vec3(.58,1.,1.),a*a);
       gl_FragColor=vec4(color,a*a*(.43+.38*boost));}`}));c.material.forceSinglePass=!0,c.position.set(i,a,o),c.renderOrder=12,e.add(c),n.push({lamp:s,jet:c,k:i===0?.5:1})}return(e,t,r)=>{for(let{lamp:i,jet:a,k:o}of n){let n=.91+.09*Math.sin(48*r+11*o),s=(t?1.3:.78)*n;i.scale.setScalar(o*2.25*s),i.material.opacity=t?.94:.72,a.material.uniforms.boost.value=+!!t,a.scale.set(o,o,o*s*(1.25+e*(t?.024:.009)))}}}function Xe(e,t){let n=t?74:210,r=W(3967),i=new Float32Array(n*3),a=new Float32Array(n*4);for(let e=0;e<a.length;e++)a[e]=r();let s=new m,c=new o(i,3);s.setAttribute(`position`,c);let l=new ae(s,new ie({size:.085,color:0xacfffa,transparent:!0,depthWrite:!1,opacity:.75,blending:2}));return l.frustumCulled=!1,l.renderOrder=10,e.add(l),(e,t,r)=>{if(l.visible=r,r){for(let r=0;r<n;r++){let n=r*4,o=(a[n]+t*(2.1+a[n+1]))%1,s=r%2?1:-1,c=o*9+1.27;i[3*r]=G(e.d-c)+e.x+s*(1.44+a[n+2]+c*.29)-e.vx*o*.055,i[3*r+1]=.03+Math.sin(o*2.76)*a[n+3]*1.42,i[3*r+2]=-e.d+c}c.needsUpdate=!0}}}function Ze({scene:t,camera:n,renderer:r,options:i,quality:a,reducedMotion:o,finish:s,sound:c}){let l=te({difficulty:i.difficulty,finish:s,sound:c}),u=l.state,d=a===`low`,f=qe(),p=[r.toneMapping,r.toneMappingExposure];r.toneMapping=4,r.toneMappingExposure=.82,t.environment=f,t.environmentIntensity=.55,t.fog=new ne(0xffe2c7,.0025);let m=je(t,a),h=new se(0xffe4b6,3);h.position.copy(m.sun).multiplyScalar(70);let g=new se(0xbde3ff,1.1);g.position.set(4,6,7),t.add(h,g,new pe(0xe1e9ff,7516842,1.33));let _=Pe(t,m,a),v=Ke(t,l.level,a),y=Xe(t,d),b=Je(),x=[i.accent,`#ffe135`,`#197cff`,`#373247`].map((e,n)=>{let r=we(e);return n&&(r.scale.setScalar(.91),r.userData.materials.ivory.color.set([0,4405577,0x9fbde3,0xff744d][n]),r.userData.materials.glow.emissive.set(n===2?4650995:0xff8134)),t.add(r),{craft:r,fire:Ye(r,b)}}),S=0,C=0,w=0,T=0,E=0;function D(){l.reset(),S=C=w=T=E=0}function O(t,r){let i=r===`ready`,a=r===`play`,s=S+=t,c=+!o,l=-Math.atan(K(u.d));i?E+=t:a&&(E=0);let f=i?Math.cos(E*.34)*1.5*c:0,p=1-Math.exp(-6.7*t);C+=(e(u.vx/27,-1,1)-C)*p,T+=(+!!u.boosting-T)*p,w+=(C*.068+(K(u.d+40)-K(u.d))*.27-w)*p;let h=1.34+.044*Math.sin(3.4*s),g=G(u.d)+u.x;for(let e=0;e<4;e++){let{craft:t,fire:n}=x[e],r=e?u.rivals[e-1]:u;if(t.visible=!e||!r.end&&r.d>u.d-9&&r.d<u.d+(d?190:365),!t.visible)continue;let i=e?.045*Math.sin(s*1.45+e):C;t.position.set(e?G(r.d)+r.x:g,h+.085*Math.sin(4*s+e*13),-r.d);let a=.017-.05*(e?0:T)+.01*Math.sin(s*3+e);t.rotation.set(a,-Math.atan(K(r.d))-i*.135,-i*.41-(K(r.d+36)-K(r.d))*.32,`YXZ`),n(r.speed,e?r.speed>110:u.boosting,s)}let b=e((1.2-n.aspect)*1.27,0,1);n.fov=54+17*b+(a?3:0)+T*c*9;let D=11.35+b*2.65+T*c*.94,O=30+9*T,k=c*e((u.bump-.32)*2.86,0,1)*.093;n.position.set(g+Math.sin(l)*D+f-C*.94,4.08+b*.25+k*Math.sin(s*74),-u.d+Math.cos(l)*D),n.lookAt(G(u.d+O)+u.x*.78+C*3.1,1.54+b,-u.d-O),n.rotateZ(c*w+k*.25*Math.sin(s*65)),n.near=.14,n.far=1670,n.updateProjectionMatrix(),m.update(u,s),_(u.d),v(u.d),y(u,s,!i)}return{reset:D,update:l.update,inspect:l.inspect,status:l.status,render:O,dispose(){r.toneMapping=p[0],r.toneMappingExposure=p[1],t.environment=null,f.dispose(),m.dispose()}}}export{we as createAsset,Ze as createGame};