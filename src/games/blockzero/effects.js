// Combat effects from fixed pools: tracers, sparks, dust, directional mist,
// decals, brass, smoke, blasts and strike markers. Nothing is allocated in play.
import * as THREE from "three";
import { MAT } from "./collision.js";

const HUE = { [MAT.concrete]: [.62, .57, .50], [MAT.wood]: [.42, .26, .14], [MAT.metal]: [.5, .5, .5], [MAT.plaster]: [.74, .60, .50], [MAT.glass]: [.75, .9, .95], [MAT.dirt]: [.58, .42, .27], [MAT.fabric]: [.4, .42, .4] };
const rand = (a, b) => a + Math.random() * (b - a), V = () => new THREE.Vector3();

export function createEffects({ scene, rig, collision, sunDir = null, high }) {
  const group = new THREE.Group(); group.name = "effects"; scene.add(group); const own = [];
  const keep = o => { own.push(o); return o; }, dynamic = (n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };

  // Particles: GPU-animated billboards, written once at birth. kind 0 spark streak, 1 soft puff, 2 ember, 3 ring.
  const N = high ? 1400 : 420, quad = new THREE.PlaneGeometry(1, 1), pg = keep(new THREE.InstancedBufferGeometry()); pg.index = quad.index; pg.setAttribute("position", quad.attributes.position); pg.setAttribute("uv", quad.attributes.uv);
  const from = dynamic(N, 4), vel = dynamic(N, 4), look = dynamic(N, 4), hue = dynamic(N, 4); for (const [k, a] of [["aFrom", from], ["aVel", vel], ["aLook", look], ["aHue", hue]]) pg.setAttribute(k, a); pg.instanceCount = N; from.array.fill(-99);
  const clock = { value: 0 }, light = { value: 1 };
  const pm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time: clock, light },
    vertexShader: /* glsl */`attribute vec4 aFrom,aVel,aLook,aHue;uniform float time;varying vec2 vUv;varying vec4 vHue;varying vec3 vLife;varying float vKind;
      void main(){float age=time-aFrom.w,life=aLook.x,k=age/life;vKind=aLook.z;if(k<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
        float drag=aVel.w,t=drag>0.?(1.-exp(-drag*age))/drag:age;float g=aLook.w;vec3 p=aFrom.xyz+aVel.xyz*t;p.y-=.5*g*age*age;
        vec4 v=viewMatrix*vec4(p,1.);float s=aLook.y;vec2 q=position.xy;vUv=uv;
        if(vKind<.5){vec3 w=(viewMatrix*vec4(aVel.xyz*exp(-drag*age)-vec3(0.,g*age,0.),0.)).xyz;float l=length(w.xy)+.001;vec2 d=w.xy/l;float len=clamp(l*.022,s*1.5,.5);v.xy+=d*q.y*len+vec2(-d.y,d.x)*q.x*s;}
        else{float grow=vKind<1.5?mix(.55,2.3,1.-pow(1.-k,3.)):vKind<2.5?1.-k*.6:mix(.1,1.,1.-pow(1.-k,3.));float a=aFrom.x*17.+age*.6;mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));v.xy+=r*q*s*grow;}
        vHue=aHue;vLife=vec3(k,fract(aFrom.x*31.7),-v.z);gl_Position=projectionMatrix*v;}`,
    fragmentShader: /* glsl */`uniform float light;varying vec2 vUv;varying vec4 vHue;varying vec3 vLife;varying float vKind;
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(12.9,78.2)),dot(i+vec2(1.,0.),vec2(12.9,78.2)),dot(i+vec2(0.,1.),vec2(12.9,78.2)),dot(i+1.,vec2(12.9,78.2))))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
      void main(){vec2 p=vUv*2.-1.;float r=length(p),k=vLife.x;
        if(vKind<.5){float a=(1.-smoothstep(.2,1.,abs(p.x)))*(1.-smoothstep(.3,1.,abs(p.y)));gl_FragColor=vec4(vHue.rgb*a*(1.-k*k),0.);}
        else if(vKind<1.5){float d=n(p*1.7+vLife.y*40.)*.6+n(p*4.+vLife.y*90.)*.4,a=smoothstep(1.,.15,r+d*.55)*vHue.a*(1.-k)*smoothstep(0.,.06,k)*smoothstep(.25,.9,vLife.z);gl_FragColor=vec4(vHue.rgb*light*(.72+.4*(vUv.y+d-.5))*a,a);}
        else if(vKind<2.5){float a=smoothstep(1.,0.,r);gl_FragColor=vec4(vHue.rgb*a*a*(1.-k),vHue.a*a*(1.-k));}
        else{float a=smoothstep(.10,.0,abs(r-.86))*(1.-k);gl_FragColor=vec4(vHue.rgb*a,a*.1);}}` }));
  const dots = new THREE.Mesh(pg, pm); dots.frustumCulled = false; dots.renderOrder = 6; group.add(dots); let head = 0, dirty = false;
  function spawn(kind, x, y, z, vx, vy, vz, life, size, r, g, b, a = 1, fall = 0, drag = 0) { const i = head; head = (head + 1) % N; from.setXYZW(i, x, y, z, clock.value); vel.setXYZW(i, vx, vy, vz, drag); look.setXYZW(i, life, size, kind, fall); hue.setXYZW(i, r, g, b, a); dirty = true; }

  // Tracers: camera-facing ribbons travelling along the shot.
  const T = high ? 128 : 64, tg = keep(new THREE.InstancedBufferGeometry()); tg.index = quad.index; tg.setAttribute("position", quad.attributes.position); const tA = dynamic(T, 4), tB = dynamic(T, 4), tC = dynamic(T, 4); tg.setAttribute("aA", tA); tg.setAttribute("aB", tB); tg.setAttribute("aC", tC); tg.instanceCount = T; tA.array.fill(-99); let shotHead = 0;
  // Each vertex carries distance along the actual muzzle-to-impact vector.
  // Two travelling lobes share one draw call and fade independently.
  const tm = keep(new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, fog:false,toneMapped:false,blending:THREE.AdditiveBlending,
    uniforms:{time:clock},
    vertexShader:`attribute vec4 aA,aB,aC; uniform float time;
      varying vec4 vRibbon;varying vec3 vStyle;
      void main(){
        float age=time-aA.w, len=length(aB.xyz-aA.xyz);
        float h=age*aB.w, life=aC.x;
        if(age<0.||age>life+len/aB.w||len<.001){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 d=(aB.xyz-aA.xyz)/len;
        float tip=min(len,h), t=position.y+.5;
        vec4 v=viewMatrix*vec4(aA.xyz+d*tip*t,1.);
        vec3 dir=mat3(viewMatrix)*d,axis=cross(dir,-v.xyz);
        vec3 side=axis/max(length(axis),.00001);
        v.xyz+=side*position.x*max(.026,-v.z*.0034)*aC.y;
        vRibbon=vec4(position.x*2.,(h-tip*t)/aB.w,t,life);
        vStyle=vec3(aC.zw,age);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`varying vec4 vRibbon;varying vec3 vStyle;
      void main(){
        float dt=vRibbon.y, fade=1.-smoothstep(0.,vRibbon.w,dt);
        float x=abs(vRibbon.x), tip=exp(-dt*85.);
        float width=.08+.32*tip+.18*vRibbon.z;
        float core=exp(-8.*x*x/(width*width))*tip;
        float halo=exp(-4.*x*x)*fade;
        float mist=exp(-7.*x*x)*fade*fade*(.76+.24*sin(30.*vRibbon.z+vStyle.z*11.));
        vec3 glow=vec3(9.,7.8,5.5)*core+vec3(2.8,.91,.14)*halo;
        vec3 vapor=vec3(.67,.73,.8)*mist*vStyle.y;
        gl_FragColor=vec4((glow*vStyle.x+vapor)*(1.-smoothstep(.82,1.,x)),1.);
      }`
  }));
  const profiles={
    rifle:[.075,1,.76,.08], heavy:[.34,1.7,1,.59],
    pellet:[.055,.78,.31,.06], quiet:[.09,.78,.044,.16],
  };
  const streaks = new THREE.Mesh(tg, tm); streaks.frustumCulled = false; streaks.renderOrder = 7; group.add(streaks);

  // Decals: bullet holes and scorch marks, drawn in one call.
  const D = high ? 160 : 64, dg = keep(new THREE.InstancedBufferGeometry());
  dg.index = quad.index; dg.setAttribute("position", quad.attributes.position); dg.setAttribute("uv", quad.attributes.uv);
  const dm4 = new THREE.InstancedInterleavedBuffer(new Float32Array(D * 16), 16, 1), dInfo = dynamic(D, 4);
  dm4.setUsage(THREE.DynamicDrawUsage);
  dg.setAttribute("aInfo", dInfo);
  for (let i = 0; i < 4; i++) dg.setAttribute("aM" + i, new THREE.InterleavedBufferAttribute(dm4, 4, i * 4));
  dg.instanceCount = 0;
  let markHead = 0, marks = 0, marksDirty = false, tracesDirty = false;
  // Decals multiply what is behind them (one half leaves it unchanged), so they sit
  // in sun and shade alike and need no fog.
  const dm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false, uniforms: { time: clock }, vertexShader: "attribute vec4 aM0,aM1,aM2,aM3,aInfo;varying vec2 u;varying vec4 i;void main(){u=uv*2.-1.;i=aInfo;gl_Position=projectionMatrix*viewMatrix*mat4(aM0,aM1,aM2,aM3)*vec4(position,1.);}",
    fragmentShader: /* glsl */`uniform float time;varying vec2 u;varying vec4 i;float h(float a){return fract(sin(a*91.7+i.y*47.)*4375.5);}
      void main(){float r=length(u),t=atan(u.y,u.x)*1.2732,s=mix(h(floor(t)),h(floor(t)+1.),smoothstep(0.,1.,fract(t)));float fade=1.-smoothstep(16.,22.,time-i.z);vec4 c;
        if(i.x>2.5){
          float fleck=h(floor(t*7.)+floor(r*21.)*15.);
          float blot=1.-smoothstep(.29,.7,r+s*.28+fleck*.08);
          c=vec4(.32,.023,.016,max(blot,.69*step(.88,fleck)*(1.-smoothstep(.6,1.,r))));}
        else if(i.x>1.5){float a=smoothstep(1.,.1,r+s*.35);c=vec4(vec3(.03),a*.9);}
        else{float metal=step(.5,i.x),hole=smoothstep(.27,.17,r+s*.05),lip=smoothstep(.40+s*.12,.26,r),chip=smoothstep(.72+s*.26,.34,r);
          float edge=mix(.44+.20*u.y,.74+.30*u.y,metal);c=vec4(mix(vec3(mix(.30,edge,lip)),vec3(.02),hole),max(hole,chip*mix(.62,.5,metal)+lip*.3));}
        c.a*=fade;if(c.a<.01)discard;gl_FragColor=vec4(mix(vec3(.5),c.rgb,min(1.,c.a)),1.);}` }));
  const holes = new THREE.Mesh(dg, dm); holes.frustumCulled = false; holes.renderOrder = 2; group.add(holes);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qz = new THREE.Quaternion(), n3 = V(), p3 = V(), s3 = V(), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0);
  function decal(kind, x, y, z, nx, ny, nz, size, shade = .5) { const i = markHead; markHead = (markHead + 1) % D; marks = Math.min(D, marks + 1); q.setFromUnitVectors(Z, n3.set(nx, ny, nz)).multiply(qz.setFromAxisAngle(Z, Math.random() * 6.28)); m4.compose(p3.set(x + nx * .006, y + ny * .006, z + nz * .006), q, s3.setScalar(size)).toArray(dm4.array, i * 16); dInfo.setXYZW(i, kind, Math.random(), clock.value, shade); marksDirty = true; dg.instanceCount = marks; }

  // Loose bodies: brass and mannequin heads.
  const brass = [], B = high ? 40 : 14, brassMesh = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(.0052, .0056, .034, 7).rotateX(Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: 0xc99a5e, metalness: .92, roughness: .34 })), B); brassMesh.count = 0; brassMesh.frustumCulled = false; group.add(brassMesh);
  const headMesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(.115, 14, 12).scale(.86, 1.12, 1)), keep(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: .5 })), 6), heads = []; headMesh.count = 0; headMesh.frustumCulled = false; group.add(headMesh);
  const euler = new THREE.Euler();
  function tumble(list, mesh, dt, max, floorPad) {
    let changed = false, n = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]; b.age += dt;
      if (b.age > max) { list.splice(i, 1); continue; }
      if (b.rest && b.slot === n) { n++; continue; }
      if (!b.rest) {
        b.vy -= 13 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.a += b.va * dt; b.b += b.vb * dt;
        if (b.floor === undefined) b.floor = Math.max(-5, collision.ground(b.x, b.y, b.z, .02, .02, false));
        else if (b.vy < 0 && b.y < b.floor + floorPad) {
          b.y = b.floor + floorPad; b.vy *= -.34; b.vx *= .6; b.vz *= .6; b.va *= .5; b.vb *= .5;
          if (Math.abs(b.vy) < .5) b.rest = true;
        }
      }
      changed = true; b.slot = n;
      mesh.setMatrixAt(n++, m4.compose(p3.set(b.x, b.y, b.z), q.setFromEuler(euler.set(b.a, b.b, 0)), s3.setScalar(b.size)));
    }
    mesh.count = n; mesh.visible = n > 0; if (changed) mesh.instanceMatrix.needsUpdate = true;
  }
  // Strike markers: a glowing ring with a beam.
  const ring = new THREE.Mesh(keep(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, .5, 0)), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { c: { value: new THREE.Color(3, .7, .25) } }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}", fragmentShader: "uniform vec3 c;varying vec2 u;void main(){gl_FragColor=vec4(c*pow(1.-u.y,3.)*.8,1.);}" })));
  const rings = new THREE.InstancedMesh(ring.geometry, ring.material, 8); rings.count = 0; rings.frustumCulled = false; group.add(rings);
  const frags = []; let flash = 0, shake = 0; const flashAt = V();
  const glare = (x, y, z, power, r = 1, g = .72, b = .38) => { flash = Math.max(flash, power); flashAt.set(x, y, z); rig.uFlashColor.value.setRGB(r, g, b); };

  const tint = [0,0,0];
  function impact(r, big = 1) {
    const { x, y, z, nx, ny, nz, mat } = r, lit = sunDir && collision.raycast(x + nx * .1, y + ny * .1, z + nz * .1, sunDir.x, sunDir.y, sunDir.z, 30) ? .38 : 1, base = HUE[mat] ?? HUE[0], c = tint, metal = mat === MAT.metal, hard = metal || mat === MAT.concrete;
    for (let i = 0; i < 3; i++) c[i] = base[i] * lit;
    decal(metal ? 1 : 0, x, y, z, nx, ny, nz, metal ? .055 : .085 * big, (c[0] + c[1] + c[2]) / 3 * .8);
    for (let i = 0; i < (metal ? 9 : hard ? 4 : 1); i++) spawn(0, x, y, z, nx * rand(1, 5) + rand(-2.4, 2.4), ny * rand(1, 5) + rand(-.6, 3), nz * rand(1, 5) + rand(-2.4, 2.4), rand(.12, .38), .010, 7, 3.6, 1.1, 0, 9, 1.4);
    for (let i = 0; i < 2; i++) spawn(1, x + nx * .04, y + ny * .04, z + nz * .04, nx * rand(.4, 1.6) + rand(-.3, .3), ny * rand(.4, 1.6) + rand(0, .6), nz * rand(.4, 1.6) + rand(-.3, .3), rand(.35, .8), rand(.13, .26) * big, ...c, .5, 0, 3);
    if (!metal) for (let i = 0; i < 3; i++) spawn(2, x, y, z, nx * rand(1, 3) + rand(-1, 1), ny * rand(1, 3) + rand(0, 2), nz * rand(1, 3) + rand(-1, 1), rand(.3, .6), rand(.012, .03), c[0] * .5, c[1] * .5, c[2] * .5, 1, 9);
  }
  return {
    group,
    tracer(ax,ay,az,bx,by,bz,kind="rifle") {
      const i=shotHead;shotHead=(shotHead+1)%T;
      tA.setXYZW(i,ax,ay,az,clock.value);
      tB.setXYZW(i,bx,by,bz,kind==="heavy"?540:360);
      tC.setXYZW(i,...(profiles[kind]??profiles.rifle));
      tracesDirty = true;
    },
    impact,
    fall(x, y, z) {
      const floor = collision.raycast(x,y+.35,z,0,-1,0,3);
      if (floor && floor.ny > .8) decal(3,x,y+.35-floor.t,z,floor.nx,floor.ny,floor.nz,.95);
    },
    body(x, y, z, fx, fz, zone) {
      const head = zone === "head", lower = zone === "lower", dummy = zone === "dummy";
      const l = Math.hypot(x-fx, z-fz) || 1, dx = (x-fx)/l, dz = (z-fz)/l;
      if (head || dummy) for (let i=0; i<8; i++)
        spawn(0,x,y,z,rand(-2,2)-dx,rand(.3,3),rand(-2,2)-dz,rand(.11,.29),.013,7,3.8,1,0,7,1);
      if (dummy) return;
      const size = head ? .62 : lower ? .19 : .36;
      for (let i=0; i<(head ? 13 : lower ? 2 : 6); i++) {
        const v = rand(.6,4);
        spawn(1,x,y,z,dx*v+rand(-.9,.9),rand(-.3,1.3),dz*v+rand(-.9,.9),
          rand(.23,.48),size*rand(.44,1),.54,.003,.012,.92,4,3);
      }
      for (let i=0; i<(head ? 8 : lower ? 2 : 4); i++) {
        const v = rand(1.3,4.3);
        spawn(2,x,y,z,dx*v+rand(-1,1),rand(.1,2),dz*v+rand(-1,1),rand(.18,.39),rand(.012,.036),.42,.002,.008,.95,10);
      }
      const wall = collision.raycast(x,y,z,dx,0,dz,3);
      if (wall) decal(3,x+dx*wall.t,y,z+dz*wall.t,wall.nx,wall.ny,wall.nz,size);
      const floor = collision.ground(x,y,z,.04,0,false);
      if (y-floor < 3) {
        decal(3,x,floor,z,0,1,0,size*1.25);
        const d = rand(.2,.54), px = x + dx*d, pz = z + dz*d;
        const ground = collision.raycast(px,y,pz,0,-1,0,3);
        if (ground && ground.ny > .8) decal(3,px,y-ground.t,pz,ground.nx,ground.ny,ground.nz,size*.55);
      }
    },
    smoke(x,y,z) {
      for (let i=0; i<32; i++) {
        const a = i*2.39996, v = rand(.3,2.9), c = rand(.23,.39);
        spawn(1,x,y+.18,z,Math.cos(a)*v,rand(.45,2.1),Math.sin(a)*v,rand(7,10),rand(2.4,4.8),c,c*1.04,c*1.09,1,0,1.1);
      }
    },
    muzzle(x, y, z, power, own) { glare(x, y, z, 5 * power); if (!own) { spawn(2, x, y, z, 0, 0, 0, .05, .34 * power, 9, 5, 1.8, 0); } for (let i = 0; i < (own ? 1 : 2); i++) spawn(1, x, y, z, rand(-.3, .3), rand(.2, .7), rand(-.3, .3), rand(.4, .9), .10, .62, .58, .54, own ? .10 : .22, 0, 2); },
    shell(x, y, z, vx, vy, vz, big, own) { if (brass.length >= B) brass.shift(); brass.push({ x, y, z, vx, vy, vz, a: rand(0, 6), b: rand(0, 6), va: rand(-20, 20), vb: rand(-20, 20), age: 0, size: (big ? 1.7 : 1) * (own ? .62 : 1), rest: false, floor: undefined }); },
    head(e) { const l = Math.hypot(e.x - e.fx, e.z - e.fz) || 1; if (heads.length >= 6) heads.shift(); heads.push({ x: e.x, y: e.y, z: e.z, vx: (e.x - e.fx) / l * 3.6 + rand(-1, 1), vy: rand(3.2, 5), vz: (e.z - e.fz) / l * 3.6 + rand(-1, 1), a: 0, b: 0, va: rand(-9, 9), vb: rand(-9, 9), age: 0, size: 1, rest: false, floor: undefined }); for (let i = 0; i < 22; i++) spawn(0, e.x, e.y - .1, e.z, rand(-3, 3), rand(1, 5), rand(-3, 3), rand(.2, .7), .013, 8, 5, 1.6, 0, 9, 1); glare(e.x, e.y, e.z, 4); },
    explode(x, y, z, size = 1, orbital = false) {
      glare(x, y + .6, z, 60 * size, 1, .62, .28); const f = collision.ground(x, y + .2, z, .05, .3, false); if (y - f < 1) decal(2, x, f, z, 0, 1, 0, 3.4 * size);
      spawn(2, x, y + .5, z, 0, 0, 0, .13, 5.5 * size, 14, 8, 3, 0); spawn(3, x, y + .35, z, 0, 0, 0, .38, 9 * size, 1.4, 1, .6);
      for (let i = 0; i < (high ? 16 : 7); i++) spawn(2, x + rand(-.3, .3), y + .3, z + rand(-.3, .3), rand(-4, 4) * size, rand(1, 6) * size, rand(-4, 4) * size, rand(.18, .42), rand(.7, 1.6) * size, 7, 2.6, .5, .25, 0, 4);
      for (let i = 0; i < (high ? 20 : 8); i++) spawn(1, x + rand(-.6, .6), y + rand(.1, .7), z + rand(-.6, .6), rand(-3.6, 3.6) * size, rand(.8, 4.2) * size, rand(-3.6, 3.6) * size, rand(1.1, 2.8), rand(1, 2) * size, .20, .17, .145, .75, -.5, 2.3);
      for (let i = 0; i < (high ? 46 : 16); i++) { const a = rand(0, 6.28), u = rand(.1, 1), v = rand(7, 19) * size; spawn(0, x, y + .2, z, Math.cos(a) * v * (1.1 - u), u * v * .7, Math.sin(a) * v * (1.1 - u), rand(.3, .9), .018, 9, 4.4, 1.2, 0, 11, 1.1); }
      if (orbital) for (let i = 0; i < 8; i++) spawn(2, x, y + i * 3, z, 0, 0, 0, .28, 3.4, 5, 8, 12, 0);
      shake = Math.max(shake, size * .9);
    },
    dust(x, y, z, n = 3, size = .4) { for (let i = 0; i < n; i++) spawn(1, x + rand(-.2, .2), y + .06, z + rand(-.2, .2), rand(-.9, .9), rand(.15, .6), rand(-.9, .9), rand(.5, 1.1), size * rand(.6, 1.2), .60, .48, .36, .30, 0, 2.6); },
    /** Screen shake from blasts near the viewer; decays by itself. */
    get shake() { return shake; },
    trails: frags,
    update(dt, { list = [], strikes = [], place } = {}) {
      if (marksDirty) { dm4.needsUpdate = dInfo.needsUpdate = true; marksDirty = false; }
      if (tracesDirty) { tA.needsUpdate = tB.needsUpdate = tC.needsUpdate = true; tracesDirty = false; }
      clock.value += dt; if (dirty) { from.needsUpdate = vel.needsUpdate = look.needsUpdate = hue.needsUpdate = true; dirty = false; }
      flash *= Math.exp(-dt * 22); if (flash < .02) flash = 0; rig.uFlash.value.set(flashAt.x, flashAt.y, flashAt.z, flash); shake = Math.max(0, shake - dt * 1.9);
      tumble(brass, brassMesh, dt, 4, .006); tumble(heads, headMesh, dt, 7, .1);
      for (const f of list) { q.setFromEuler(euler.set(f.spin * 5 + (f.rest ? 0 : clock.value * 9), f.spin, 0)); place?.("frag", m4.compose(p3.set(f.x, f.y, f.z), q, s3.setScalar(1.25))); if (!f.rest && Math.random() < dt * 40) spawn(1, f.x, f.y, f.z, 0, .2, 0, .5, .07, .7, .7, .7, .22); if (Math.sin(f.fuse * (30 - f.fuse * 8)) > .6) spawn(2, f.x, f.y + .05, f.z, 0, 0, 0, .06, .16, 7, .8, .3, 0); }
      rings.count = 0; for (const s of strikes) { if (rings.count >= 8) break; const k = Math.min(1, s.fuse / 2), y = Math.max(0, collision.ground(s.x, 9, s.z, .1, 0)); rings.setMatrixAt(rings.count++, m4.compose(p3.set(s.x, y + .02, s.z), q.setFromAxisAngle(Y, clock.value), s3.set(1.2 + k * 4, 3 + (1 - k) * 12, 1.2 + k * 4))); } rings.visible = rings.count > 0; if (rings.count) rings.instanceMatrix.needsUpdate = true;
    },
    clear() { from.array.fill(-99); tA.array.fill(-99); from.needsUpdate = tA.needsUpdate = true; brass.length = heads.length = 0; marks = markHead = 0; dg.instanceCount = 0; flash = shake = 0; },
    dispose() { own.forEach(o => o.dispose()); quad.dispose(); [brassMesh, headMesh, rings].forEach(m => m.dispose()); group.removeFromParent(); },
  };
}
