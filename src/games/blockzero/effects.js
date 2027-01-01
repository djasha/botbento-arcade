// Combat effects from fixed pools: tracers, sparks, dust, directional mist,
// decals, brass, smoke, blasts and strike markers. Nothing is allocated in play.
import * as THREE from "three";
import { MAT } from "./collision.js";
import { LED, ordnance, paintedMaterial } from "./ordnance.js";
import { MELEE } from "./weapons.js";

const HUE = { [MAT.concrete]: [.62, .57, .50], [MAT.wood]: [.42, .26, .14], [MAT.metal]: [.5, .5, .5], [MAT.plaster]: [.74, .60, .50], [MAT.glass]: [.75, .9, .95], [MAT.dirt]: [.58, .42, .27], [MAT.fabric]: [.4, .42, .4] };
const rand = (a, b) => a + Math.random() * (b - a), V = () => new THREE.Vector3();

const NONE = Object.freeze([]);
// A pool that holds still is not sent to the GPU again: compare with what it already carries.
function put(mesh, i, matrix) {
  const a = mesh.instanceMatrix.array, e = matrix.elements, at = i * 16;
  for (let k = 0; k < 16; k++) if (a[at + k] !== Math.fround(e[k])) { mesh.setMatrixAt(i, matrix); mesh.instanceMatrix.needsUpdate = true; return; }
}
function paint(mesh, i, c) {
  const a = mesh.instanceColor.array, at = i * 3;
  if (a[at] === Math.fround(c.r) && a[at + 1] === Math.fround(c.g) && a[at + 2] === Math.fround(c.b)) return;
  mesh.setColorAt(i, c); mesh.instanceColor.needsUpdate = true;
}
// Three clears the list after each upload. Repeatedly emptying and pushing
// into the same JS array still allocates a new backing store each frame.
// Keep a reusable list for each possible length, including the empty one.
const MAX_RANGES = 8;
class PoolAttribute extends THREE.InstancedBufferAttribute {
  constructor(array, size) {
    super(array, size);
    this.records = Array.from({ length: MAX_RANGES }, () => ({ start: 0, count: 0 }));
    this.lists = Array.from({ length: MAX_RANGES + 1 }, (_, n) => this.records.slice(0, n));
    this.clearUpdateRanges();
  }
  clearUpdateRanges() { this.updateRanges = this.lists[0]; }
  addUpdateRange(start, count) {
    const n = this.updateRanges.length, record = this.records[n];
    record.start = start;
    record.count = count;
    // WebGLAttributes may have sorted and merged the previous batch in place.
    const list = this.lists[n + 1];
    for (let i = 0; i <= n; i++) list[i] = this.records[i];
    this.updateRanges = list;
  }
}

/** Slots [first, first + count) changed. Frames nobody draws add up to one full upload. */
export function touch(attributes, first, count) {
  for (let i = 0; i < attributes.length; i++) {
    const a = attributes[i], stride = a.stride ?? a.itemSize;
    a.needsUpdate = true;
    if (a.updateRanges.length === 1 && a.updateRanges[0].count === a.array.length) continue;
    if (a.updateRanges.length >= MAX_RANGES) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, a.array.length);
    } else a.addUpdateRange(first * stride, count * stride);
  }
}
/** Slots written one after another, wrapping at the end. Only what was written since the last frame goes to the GPU. */
function ring(attributes, size, first = 0) {
  let head = 0, fresh = 0;
  return {
    next() { const i = head; head = (head + 1) % size; if (fresh < size) fresh++; return first + i; },
    flush() {
      if (!fresh) return;
      const start = (head - fresh + size) % size, tail = Math.min(fresh, size - start);
      touch(attributes, first + start, tail); if (tail < fresh) touch(attributes, first, fresh - tail);
      fresh = 0;
    },
    rewind() { head = fresh = 0; },
  };
}

export function createEffects({ scene, rig, collision, sunDir = null, high }) {
  const group = new THREE.Group(); group.name = "effects"; scene.add(group); const own = [];
  const keep = o => { own.push(o); return o; }, dynamic = (n, size) => { const a = new PoolAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };

  // Particles: GPU-animated billboards, written once at birth. kind 0 spark streak, 1 soft puff, 1.25 flare
  // smoke (a puff rewritten every frame, so its seed rides in the drag slot as -seed), 2 glow or ember,
  // 3 ring facing the camera, 4 fireball, 5 ring along the ground, 6 star, 7 lasting cloud, 8 hot steel and
  // 9 ricochet: spark streaks that cool as they fall and bounce once off the floor height carried in their
  // alpha. Clouds keep the last slots to themselves, so a firefight cannot cut a smoke screen short.
  // A still glow, ring or star near the ground takes its height above it as -drag and fades out before
  // the floor would slice the card.
  const M = high ? 1400 : 420, C = high ? 260 : 104, plume=24, billows=18, N = M + C + 3*plume, quad = new THREE.PlaneGeometry(1, 1), pg = keep(new THREE.InstancedBufferGeometry()); pg.index = quad.index; pg.setAttribute("position", quad.attributes.position); pg.setAttribute("uv", quad.attributes.uv);
  const from = dynamic(N, 4), vel = dynamic(N, 4), look = dynamic(N, 4), hue = dynamic(N, 4); for (const [k, a] of [["aFrom", from], ["aVel", vel], ["aLook", look], ["aHue", hue]]) pg.setAttribute(k, a); pg.instanceCount = N; from.array.fill(-99);
  const clock = { value: 0, dotsEnd: 0, shotsEnd: 0, trailsEnd: 0, marksEnd: 0 }, light = { value: 1 };
  const pm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time: clock, light },
    vertexShader: /* glsl */`attribute vec4 aFrom,aVel,aLook,aHue;uniform float time;varying vec2 vUv;varying vec4 vHue;varying vec3 vLife;varying float vKind,vAbove;
      void main(){vAbove=10.;float age=time-aFrom.w,life=aLook.x;vKind=aLook.z;if(age<0.||age>=life){gl_Position=vec4(2.,2.,2.,1.);return;}
        float k=age/life,drag=aVel.w,t=drag>0.?(1.-exp(-drag*age))/drag:age;float g=aLook.w;vec3 p=aFrom.xyz+aVel.xyz*t;p.y-=.5*g*age*age;
        float up=1.;bool hotSteel=vKind>7.5&&vKind<9.5;if(hotSteel&&p.y<aHue.a){p.y=aHue.a+(aHue.a-p.y)*.4;up=-.4;}
        vec4 v=viewMatrix*vec4(p,1.);float s=aLook.y;vec2 q=position.xy;vUv=uv;
        float seed=vKind>1.1&&vKind<1.4?-aVel.w:aFrom.x;
        if(vKind<.5||hotSteel){vec3 way=aVel.xyz*exp(-drag*age)-vec3(0.,g*age,0.);way.y*=up;vec3 w=(viewMatrix*vec4(way,0.)).xyz;float l=length(w.xy)+.001;vec2 d=w.xy/l;float len=clamp(l*.022,s*1.5,.5);v.xy+=d*q.y*len+vec2(-d.y,d.x)*q.x*s;}
        else if(vKind>4.5&&vKind<5.5){vUv=uv;p.xz+=position.xy*s*mix(.08,1.,1.-pow(1.-k,3.));v=viewMatrix*vec4(p,1.);}
        else{float out3=1.-pow(1.-k,3.),grow=vKind<1.5?mix(.55,2.3,out3):vKind<2.5?1.-k*.6:vKind<3.5?mix(.1,1.,out3):vKind<4.5?mix(.35,1.5,out3):vKind<6.5?mix(.7,1.,out3):mix(.30,1.,1.-pow(1.-min(1.,k*4.5),2.6))+.16*k;float a=vKind>5.5&&vKind<6.5?fract(aFrom.x*7.3)*.5:seed*17.+age*(vKind>6.5?.07:.6);mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));vec2 o=r*q*s*grow;v.xy+=o;
          if(aVel.w<0.&&!(vKind>1.1&&vKind<1.4))vAbove=dot(o,vec2(viewMatrix[1].x,viewMatrix[1].y))-aVel.w;
          // Fire, glows and puffs slide along the view ray towards the eye: the same picture, but the ground and walls no longer slice the card.
          if(vKind<4.5&&!(vKind>2.5&&vKind<3.5))v.xyz*=1.-min(s*grow*.4,1.1)/max(-v.z,2.4);}
        vHue=aHue;vLife=vec3(k,fract(seed*31.7),-v.z);gl_Position=projectionMatrix*v;}`,
    fragmentShader: /* glsl */`uniform float light;varying vec2 vUv;varying vec4 vHue;varying vec3 vLife;varying float vKind,vAbove;
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(12.9,78.2)),dot(i+vec2(1.,0.),vec2(12.9,78.2)),dot(i+vec2(0.,1.),vec2(12.9,78.2)),dot(i+1.,vec2(12.9,78.2))))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
      void main(){vec2 p=vUv*2.-1.;float r=length(p),k=vLife.x;
        if(vKind<.5){float a=(1.-smoothstep(.2,1.,abs(p.x)))*(1.-smoothstep(.3,1.,abs(p.y)));gl_FragColor=vec4(vHue.rgb*a*(1.-k*k),0.);}
        // Struck metal leaves white and cools through orange as it falls. A ricochet also leads with a white-hot tip.
        else if(vKind>7.5&&vKind<9.5){float a=(1.-smoothstep(.15,1.,abs(p.x)))*(1.-smoothstep(.45,1.,abs(p.y)));vec3 c=mix(vHue.rgb,vHue.rgb*vec3(.55,.22,.06),smoothstep(.1,.75,k));
          if(vKind>8.5)c+=vec3(max(c.r,max(c.g,c.b)))*smoothstep(-.1,.7,p.y)*(1.-smoothstep(.1,.6,k))*.7;
          gl_FragColor=vec4(c*a*(1.-k*k*k),0.);}
        else if(vKind<1.5){float d=n(p*1.7+vLife.y*40.+k*.35)*.6+n(p*4.+vLife.y*90.-k*.6)*.4,a=(1.-smoothstep(.15,1.,r+d*.55))*vHue.a*(1.-k)*smoothstep(0.,.06,k)*smoothstep(.25,.9,vLife.z);float shade=vKind>1.1?.34+1.5*d*d+.28*vUv.y:.72+.4*(vUv.y+d-.5);gl_FragColor=vec4(vHue.rgb*light*shade*a,a);}
        // A hot core: the heart of a glow burns towards white, its corona keeps the colour.
        else if(vKind<2.5){float a=1.-smoothstep(0.,1.,r);vec3 c=mix(vHue.rgb,vec3(max(vHue.r,max(vHue.g,vHue.b))),a*a*a*a*a*.65);gl_FragColor=vec4(c*a*a*(1.-k),vHue.a*a*(1.-k));}
        else if(vKind<3.5){float a=(1.-smoothstep(0.,.07,abs(r-.88)))*(1.-k);gl_FragColor=vec4(vHue.rgb*a,a*.1);}
        // Fire cools from a blinding white heart through amber and deep red to rolling soot at its ragged edge.
        else if(vKind<4.5){float d=n(p*2.1+vLife.y*50.+k*.8)*.6+n(p*5.3+vLife.y*70.-k*1.6)*.4,body=1.-smoothstep(.35,1.,r+d*.62),heat=clamp(1.25-k*1.55-r*.45+(d-.5)*.9,0.,1.);
          vec3 c=mix(vec3(.055,.045,.04)*light,vec3(.55,.075,.018),smoothstep(.04,.16,heat));c=mix(c,vec3(3.,.72,.085),smoothstep(.16,.42,heat));c=mix(c,vec3(9.,4.,.8),smoothstep(.42,.74,heat));c=mix(c,vec3(18.,15.,10.5),smoothstep(.78,1.,heat));
          c+=vec3(11.,9.5,7.)*max(0.,1.-r*1.8)*max(0.,1.-k*4.5);
          float a=body*(1.-smoothstep(.55,1.,k));gl_FragColor=vec4(c*vHue.rgb*a,a*vHue.a);}
        else if(vKind<5.5){float w=.05+.16*k,a=(1.-smoothstep(0.,w,abs(r-.84)))*(1.-k)*(1.-k*.4);gl_FragColor=vec4(vHue.rgb*a,a*vHue.a);}
        else if(vKind<6.5){float x=abs(p.x),y=abs(p.y),e=(1.-k),ray=pow(max(0.,1.-x*y*46.),4.)*max(0.,1.-max(x,y)),dg=pow(max(0.,1.-abs(x*x-y*y)*30.),4.)*max(0.,1.-r*1.7),a=(ray+dg*.7+pow(max(0.,1.-r),4.)*2.)*e*e;gl_FragColor=vec4(vHue.rgb*a,0.);}
        // Thick from the first second to the last two, then it thins out softly.
        else{float d=n(p*1.5+vLife.y*40.+k*.5)*.6+n(p*3.9+vLife.y*90.-k*.7)*.4,a=(1.-smoothstep(.28,1.,r+d*.42))*vHue.a*smoothstep(0.,.03,k)*(1.-smoothstep(.70,1.,k))*smoothstep(.15,.7,vLife.z);gl_FragColor=vec4(vHue.rgb*light*(.66+.52*(vUv.y+d-.5))*a,a);}
        gl_FragColor*=smoothstep(0.,.9,vAbove);}` }));
  const dots = new THREE.Mesh(pg, pm); dots.frustumCulled = false; dots.renderOrder = 6; group.add(dots);
  // Each pool is drawn only until its last member has faded.
  const grains = [from, vel, look, hue], sparks = ring(grains, M), clouds = ring(grains, C, M);
  // V8 stops inlining in a function as large as a strike, and then boxes every fraction that crosses a
  // call. So a strike stores its numbers here and hands over only the kind: place 0-2, velocity 3-5,
  // life 6, size 7, colour 8-10, alpha or floor 11, fall 12, drag 13. Slots 14-17 are spare draws.
  const P = new Float64Array(18);
  /** `rand(a, b)` into a slot: nothing comes back to be boxed. Pass only literals. */
  function roll(slot, a, b) { P[slot] = a + Math.random() * (b - a); }
  function emit(kind) {
    const i = (kind === 7 ? clouds : sparks).next(), at = i * 4, end = clock.value + P[6];
    if (end > clock.dotsEnd) clock.dotsEnd = end;
    const F = from.array, W = vel.array, O = look.array, H = hue.array;
    F[at] = P[0]; F[at+1] = P[1]; F[at+2] = P[2]; F[at+3] = clock.value;
    W[at] = P[3]; W[at+1] = P[4]; W[at+2] = P[5]; W[at+3] = P[13];
    O[at] = P[6]; O[at+1] = P[7]; O[at+2] = kind; O[at+3] = P[12];
    H[at] = P[8]; H[at+1] = P[9]; H[at+2] = P[10]; H[at+3] = P[11];
    return i;
  }
  function spawn(kind, x, y, z, vx, vy, vz, life, size, r, g, b, a = 1, fall = 0, drag = 0) {
    P[0] = x; P[1] = y; P[2] = z; P[3] = vx; P[4] = vy; P[5] = vz; P[6] = life; P[7] = size;
    P[8] = r; P[9] = g; P[10] = b; P[11] = a; P[12] = fall; P[13] = drag;
    return emit(kind);
  }
  /** Holds a particle back: the shader skips it until its birth time. */
  function hold(i, delay) { from.array[i * 4 + 3] += delay; clock.dotsEnd = Math.max(clock.dotsEnd, from.array[i * 4 + 3] + look.array[i * 4]); }

  // Tracers: camera-facing ribbons travelling along the shot.
  const T = high ? 128 : 64, tg = keep(new THREE.InstancedBufferGeometry()); tg.index = quad.index; tg.setAttribute("position", quad.attributes.position); const tA = dynamic(T, 4), tB = dynamic(T, 4), tC = dynamic(T, 4); tg.setAttribute("aA", tA); tg.setAttribute("aB", tB); tg.setAttribute("aC", tC); tg.instanceCount = T; tA.array.fill(-99); const shots = ring([tA, tB, tC], T);
  // Each vertex carries distance along the actual muzzle-to-impact vector.
  // Two travelling lobes share one draw call and fade independently. The
  // sign of the vapour weight selects the rail palette without another pool.
  const tm = keep(new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, fog:false,toneMapped:false,blending:THREE.AdditiveBlending,
    uniforms:{time:clock},
    vertexShader:`attribute vec4 aA,aB,aC; uniform float time;
      varying vec4 vRibbon;varying vec3 vStyle;
      void main(){
        float age=time-aA.w, len=length(aB.xyz-aA.xyz);
        float h=age*aB.w, life=aC.x;
        if(age<0.||len<.001||aB.w<=0.||age>life+len/aB.w){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 d=(aB.xyz-aA.xyz)/len;
        float tip=min(len,h), t=position.y+.5;
        vec4 v=viewMatrix*vec4(aA.xyz+d*tip*t,1.);
        vec3 dir=mat3(viewMatrix)*d,axis=cross(dir,-v.xyz);
        vec3 side=axis/max(length(axis),.00001);
        v.xyz+=side*position.x*max(.032,-v.z*.0052)*aC.y;
        vRibbon=vec4(position.x*2.,(h-tip*t)/aB.w,t,life);
        vStyle=vec3(aC.zw,age);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`varying vec4 vRibbon;varying vec3 vStyle;
      void main(){
        float dt=vRibbon.y, fade=1.-smoothstep(0.,vRibbon.w,dt);
        float x=abs(vRibbon.x), rail=step(vStyle.y,0.), tip=exp(-max(0.,dt)*92.);
        float width=.12+.17*tip+.09*rail;
        float core=exp(-x*x/(width*width))*fade*(.32+.68*tip);
        float halo=exp(-5.*x*x)*fade*fade;
        float mist=exp(-2.*x*x)*fade*(.76+.24*sin(30.*vRibbon.z+vStyle.z*11.));
        vec3 hot=mix(vec3(14.,8.4,2.4),vec3(8.,16.,19.),rail);
        vec3 aura=mix(vec3(3.8,1.08,.08),vec3(.025,2.55,5.),rail);
        vec3 vapor=mix(vec3(.67,.73,.8),vec3(.03,.64,1.),rail)*mist*abs(vStyle.y);
        gl_FragColor=vec4(((hot*core+aura*halo)*vStyle.x+vapor)*(1.-smoothstep(.76,1.,x)),1.);
      }`
  }));
  const profiles={
    rifle:[.075,1,.76,.08], heavy:[.34,1.7,1,.59],
    kestrel:[.17,1.55,1,-.77],
    pellet:[.055,.78,.31,.06], quiet:[.09,.78,.044,.16],
  };
  const streaks = new THREE.Mesh(tg, tm); streaks.frustumCulled = false; streaks.renderOrder = 7; group.add(streaks);
  streaks.name = "Tracers";

  // Flight trails: short camera-facing ribbon pieces laid end to end behind anything
  // thrown or launched. Written once and faded on the GPU.
  const L = high ? 512 : 192, lg = keep(new THREE.InstancedBufferGeometry()); lg.index = quad.index; lg.setAttribute("position", quad.attributes.position);
  const lA = dynamic(L+3, 4), lB = dynamic(L+3, 4), lC = dynamic(L+3, 4); lg.setAttribute("aA", lA); lg.setAttribute("aB", lB); lg.setAttribute("aC", lC); lg.instanceCount = L; lA.array.fill(-99); const ribbon = [lA, lB, lC], trails = ring(ribbon, L);
  const lm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, blending: THREE.AdditiveBlending, uniforms: { time: clock },
    vertexShader: `attribute vec4 aA,aB,aC;uniform float time;varying vec3 vC;varying vec2 vR;
      void main(){float age=time-aA.w;if(age<0.||age>=aB.w){gl_Position=vec4(2.,2.,2.,1.);return;}
        float t=position.y+.5,k=age/aB.w;vec3 d=aB.xyz-aA.xyz;vec4 v=viewMatrix*vec4(aA.xyz+d*(t*1.04-.02),1.);vec3 dir=mat3(viewMatrix)*d,axis=cross(dir,-v.xyz);
        v.xyz+=axis/max(length(axis),.00001)*position.x*max(aC.w*(1.-k*.72),-v.z*.0022);vC=aC.rgb;vR=vec2(position.x*2.,k);gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying vec3 vC;varying vec2 vR;void main(){float x=vR.x*vR.x,f=(1.-vR.y)*(1.-vR.y);gl_FragColor=vec4((vC*exp(-3.*x)+vec3(dot(vC,vec3(.4)))*exp(-26.*x)*(1.-vR.y*.6))*f*(1.-smoothstep(.7,1.,abs(vR.x))),1.);}` }));
  const wakes = new THREE.Mesh(lg, lm); wakes.name = "Trails"; wakes.frustumCulled = false; wakes.renderOrder = 7; group.add(wakes);
  function wake(ax, ay, az, bx, by, bz, life, width, c, power) { const i = trails.next(); clock.trailsEnd = Math.max(clock.trailsEnd, clock.value + life); lA.setXYZW(i, ax, ay, az, clock.value); lB.setXYZW(i, bx, by, bz, life); lC.setXYZW(i, c[0] * power, c[1] * power, c[2] * power, width); }

  // Grenades and rounds in the air: one instanced mesh per kind, one for all beacons.
  const LIVE = 16, casing = keep(paintedMaterial()), air = {}, lamp = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(.0075, 10, 8)), keep(new THREE.MeshBasicMaterial({ toneMapped: false })), LIVE * 2);
  for (const kind of ["frag", "flash", "smoke", "gl40"]) { const m = air[kind] = new THREE.InstancedMesh(ordnance(kind).geometry, casing, LIVE); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = high; group.add(m); }
  lamp.setColorAt(0, new THREE.Color()); lamp.count = 0; lamp.visible = lamp.frustumCulled = false; group.add(lamp);
  const flights = new WeakMap(), muzzles = new Map(), forward = V(), glow = new THREE.Color();
  /** Draws everything in flight, with its beacon and the ribbon behind it. */
  function ordnanceInFlight(list, dt) {
    if (!list.length && !lamp.visible) return;
    for (const kind in air) air[kind].count = 0; lamp.count = 0;
    for (const f of list) {
      const kind = f.kind === "gl40" ? "gl40" : f.utility === "flash" || f.utility === "smoke" ? f.utility : "frag", mesh = air[kind]; if (mesh.count >= LIVE || f.rest && kind === "gl40") continue;
      let s = flights.get(f); if (!s) { const m = muzzles.get(f.owner), own = kind === "gl40" && m && clock.value - m.at < .25; flights.set(f, s = { x: f.x, y: f.y, z: f.z, ox: own ? m.x - f.x : 0, oy: own ? m.y - f.y : 0, oz: own ? m.z - f.z : 0, turn: rand(0, 6), beat: 0 }); if (own) { s.x = m.x; s.y = m.y; s.z = m.z; } }
      // A round leaves the visible barrel and settles onto its true path.
      const settle = Math.exp(-dt * 9); s.ox *= settle; s.oy *= settle; s.oz *= settle; const x = f.x + s.ox, y = f.y + s.oy, z = f.z + s.oz, speed = Math.hypot(f.vx, f.vy, f.vz);
      if (kind === "gl40") { s.turn += dt * 22; q.setFromUnitVectors(Z, forward.set(-f.vx, -f.vy, -f.vz).normalize()).multiply(qz.setFromAxisAngle(Z, s.turn)); }
      else { if (!f.rest) s.turn += dt * Math.min(11, speed * 1.1); q.setFromEuler(euler.set(f.rest ? 1.42 : s.turn, s.turn * .37, f.rest ? 0 : s.turn * .6)); }
      put(mesh, mesh.count++, m4.compose(p3.set(x, y, z), q, s3.setScalar(kind === "gl40" ? 1.15 : 1.25)));
      // The beacon beats faster as the fuse runs down.
      const left = Math.max(0, f.fuse); s.beat += dt * (kind === "gl40" ? 9 : 2.4 + 9 * Math.max(0, 1 - left / 2.6) ** 2); const on = kind === "gl40" || s.beat % 1 < .52, c = kind === "smoke" && Math.floor(s.beat) % 2 ? LED.smokeAlt : LED[kind];
      forward.set(0, kind === "gl40" ? 0 : ordnance(kind).lamp * 1.25, kind === "gl40" ? .06 : 0).applyQuaternion(q); const lx = x + forward.x, ly = y + forward.y, lz = z + forward.z;
      put(lamp, lamp.count, m4.makeTranslation(lx, ly, lz)); paint(lamp, lamp.count++, glow.setRGB(c[0], c[1], c[2]).multiplyScalar(on ? 1.2 : .05));
      if (on) spawn(2, lx, ly, lz, 0, 0, 0, .045, kind === "gl40" ? .30 : .24, c[0] * .42, c[1] * .42, c[2] * .42, 0);
      const moved = Math.hypot(x - s.x, y - s.y, z - s.z);
      if (moved > .05 && moved < 9) {
        wake(s.x, s.y, s.z, x, y, z, kind === "gl40" ? .34 : .42, kind === "gl40" ? .085 : .050, c, kind === "gl40" ? .30 : .16);
        if (kind === "gl40") { wake(s.x, s.y, s.z, x, y, z, .20, .040, LED.smokeAlt, .8); if (high || Math.random() < .4) spawn(1, x, y, z, rand(-.2, .2), rand(0, .3), rand(-.2, .2), rand(.5, .9), .10, .62, .62, .64, .20, 0, 2); }
        s.x = x; s.y = y; s.z = z;
      } else if (moved >= 9) { s.x = x; s.y = y; s.z = z; }
    }
    for (const kind in air) air[kind].visible = air[kind].count > 0;
    lamp.visible = lamp.count > 0;
  }

  // Decals: bullet holes and scorch marks, drawn in one call.
  const D = high ? 160 : 64, dg = keep(new THREE.InstancedBufferGeometry());
  dg.index = quad.index; dg.setAttribute("position", quad.attributes.position); dg.setAttribute("uv", quad.attributes.uv);
  const dm4 = new THREE.InstancedInterleavedBuffer(new Float32Array(D * 16), 16, 1), dInfo = dynamic(D, 4);
  dm4.setUsage(THREE.DynamicDrawUsage);
  dg.setAttribute("aInfo", dInfo);
  for (let i = 0; i < 4; i++) dg.setAttribute("aM" + i, new THREE.InterleavedBufferAttribute(dm4, 4, i * 4));
  dg.instanceCount = 0;
  const holesRing = ring([dm4, dInfo], D); let marks = 0;
  // Decals multiply what is behind them (one half leaves it unchanged), so they sit
  // in sun and shade alike and need no fog.
  const dm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false, uniforms: { time: clock }, vertexShader: "attribute vec4 aM0,aM1,aM2,aM3,aInfo;varying vec2 u;varying vec4 i;void main(){u=uv*2.-1.;i=aInfo;gl_Position=projectionMatrix*viewMatrix*mat4(aM0,aM1,aM2,aM3)*vec4(position,1.);}",
    fragmentShader: /* glsl */`uniform float time;varying vec2 u;varying vec4 i;float h(float a){return fract(sin(a*91.7+i.y*47.)*4375.5);}
      void main(){float r=length(u),t=atan(u.y,u.x)*1.2732,s=mix(h(floor(t)),h(floor(t)+1.),smoothstep(0.,1.,fract(t)));float fade=1.-smoothstep(16.,22.,time-i.z);vec4 c;
        if(i.x>2.5){
          float fleck=h(floor(t*7.)+floor(r*21.)*15.);
          float blot=1.-smoothstep(.29,.7,r+s*.28+fleck*.08);
          c=vec4(.32,.023,.016,max(blot,.69*step(.88,fleck)*(1.-smoothstep(.6,1.,r))));}
        else if(i.x>1.5){float a=1.-smoothstep(.1,1.,r+s*.35);c=vec4(vec3(.03),a*.9);}
        else{float metal=step(.5,i.x),stone=step(.1,i.x)*(1.-metal),hole=1.-smoothstep(.17,.27,r+s*.05),lip=1.-smoothstep(.26,.40+s*.12,r),chip=1.-smoothstep(.34,.72+s*.26,r);
          float edge=mix(.44+(.20+.18*stone)*u.y,.74+.30*u.y,metal);c=vec4(mix(vec3(mix(.30-.1*stone,edge,lip)),vec3(.02),hole),max(hole,chip*mix(.62+.24*stone,.5,metal)+lip*.3));
          // Stone breaks out in a ragged crater with hairline cracks; punched metal cools from orange.
          float ray=t*.875+s*.5+(h(floor(r*7.))-.5)*.26,crack=stone*step(.5,h(floor(ray)+5.))*(1.-smoothstep(.006,max(.008,.04*(1.1-r)),abs(fract(ray)-.5)*r))*smoothstep(.2,.3,r)*(1.-smoothstep(.5,1.,r+h(floor(ray))*.35));
          c=mix(c,vec4(vec3(.07),.92),crack);
          c.rgb=mix(c.rgb,vec3(1.,.6,.22),metal*lip*(1.-hole)*(1.-smoothstep(0.,.9,time-i.z)));}
        c.a*=fade;if(c.a<.01)discard;gl_FragColor=vec4(mix(vec3(.5),c.rgb,min(1.,c.a)),1.);}` }));
  const holes = new THREE.Mesh(dg, dm); holes.frustumCulled = false; holes.renderOrder = 2; group.add(holes);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qz = new THREE.Quaternion(), n3 = V(), p3 = V(), s3 = V(), Z = new THREE.Vector3(0, 0, 1);
  const mark = new Float64Array(2); // size, shade
  function decal(kind, x, y, z, nx, ny, nz) {
    const i = holesRing.next(), at = i * 4, info = dInfo.array;
    marks = Math.min(D, marks + 1); clock.marksEnd = clock.value + 22;
    q.setFromUnitVectors(Z, n3.set(nx, ny, nz)).multiply(qz.setFromAxisAngle(Z, Math.random() * 6.28));
    p3.set(x + nx * .006, y + ny * .006, z + nz * .006); s3.x = s3.y = s3.z = mark[0];
    m4.compose(p3, q, s3).toArray(dm4.array, i * 16);
    info[at] = kind; info[at+1] = Math.random(); info[at+2] = clock.value; info[at+3] = mark[1]; dg.instanceCount = marks;
  }

  // Loose bodies: brass and mannequin heads.
  const brass = [], B = high ? 40 : 14, brassMesh = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(.0052, .0056, .034, 7).rotateX(Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: 0xc99a5e, metalness: .92, roughness: .34 })), B); brassMesh.count = 0; brassMesh.visible = brassMesh.frustumCulled = false; group.add(brassMesh);
  const headMesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(.115, 14, 12).scale(.86, 1.12, 1)), keep(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: .5 })), 6), heads = []; headMesh.count = 0; headMesh.visible = headMesh.frustumCulled = false; group.add(headMesh);
  const euler = new THREE.Euler();
  // Bodies that have gone are used again.
  const spare = [];
  function drop(list, i) { const b = list[i]; for (; i < list.length - 1; i++) list[i] = list[i + 1]; list.length--; spare.push(b); }
  function toss(list, max, x, y, z, vx, vy, vz, a, b, va, vb, size) {
    if (list.length >= max) drop(list, 0);
    const o = spare.pop() ?? { slot: -1 };
    o.x = x; o.y = y; o.z = z; o.vx = vx; o.vy = vy; o.vz = vz; o.a = a; o.b = b; o.va = va; o.vb = vb; o.age = 0; o.size = size; o.rest = o.landed = false; o.floor = 0; o.slot = -1;
    list.push(o);
  }
  function tumble(list, mesh, dt, max, floorPad) {
    if (!list.length) { mesh.count = 0; mesh.visible = false; return; }
    let changed = false, n = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]; b.age += dt;
      if (b.age > max) { drop(list, i); continue; }
      if (b.rest && b.slot === n) { n++; continue; }
      if (!b.rest) {
        b.vy -= 13 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        b.a += b.va * dt; b.b += b.vb * dt;
        if (!b.landed) { b.landed = true; b.floor = Math.max(-5, collision.ground(b.x, b.y, b.z, .02, .02, false)); }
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
  // One instanced surface for both phases. Before impact the bottom rows
  // form a disc and the top row rises into the beam. Afterwards the same
  // vertices describe a hemisphere with a bright, grazing-angle rim.
  const phase=dynamic(16,1), shells=Array.from({length:8},()=>({age:1})); let nextShell=0, overclock=false;
  const surface=keep(new THREE.CylinderGeometry(1,1,1,56,16,true));
  surface.setAttribute("phase",phase);
  const rings=new THREE.InstancedMesh(surface,keep(new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false,
    vertexShader:`attribute float phase;varying vec3 v;
      void main(){
        float t=uv.y,a=t*1.571;
        vec3 n=vec3(position.x*cos(a),sin(a),position.z*cos(a));
        float h=step(.99,t),r=.085+5.52*max(0.,1.-t*1.067);
        vec3 p=phase>0.?n*(1.-pow(1.-phase,3.))*7.:vec3(position.x*r,h*90.,position.z*r);
        vec4 q=modelViewMatrix*instanceMatrix*vec4(p,1.);
        v=vec3(phase,r,phase>0.?abs(dot(mat3(viewMatrix)*n,normalize(q.xyz))):h);
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`varying vec3 v;
      void main(){
        float t=v.x,r=v.y;
        vec3 c;
        if(t>0.){
          float f=max(0.,1.-v.z);
          c=(vec3(.04,.65,1.)*(.18+3.*pow(f,4.))+vec3(7.,3.,.4)*pow(f,18.))*(1.-t);
          c+=vec3(11.,14.,16.)*(.12+f*f)*max(0.,1.-t*3.5)*max(0.,1.-t*3.5);
        }else{
          float d=abs(fract(r*.41-t*1.5)-.5);
          c=v.z>0.?vec3(10.,2.4,.62):vec3(3.,.32,.06)*(.05+exp(-r*2.)+1.-smoothstep(.004,.035,d)+step(5.5,r));
        }
        gl_FragColor=vec4(c,1.);
      }`
  })),16);
  rings.name="Orbital"; rings.count=0; rings.visible=rings.frustumCulled=false; group.add(rings);
  function strike(x,y,z,t) {
    if (phase.array[rings.count]!==Math.fround(t)) { phase.setX(rings.count,t); phase.needsUpdate=true; }
    put(rings,rings.count++,m4.makeTranslation(x,y+.045,z));
  }
  // Swept wings, sensor pod and a raised V-tail in one draw.
  const wing=keep(new THREE.BufferGeometry()), centre=V(), hull=[], lights=[];
  for (const s of [-1,1]) {
    const tip=[3*s,.2,.42], nose=[0,0,-2], pod=[0,-.32,-.8], tail=[0,0,1.9], side=[.34*s,0,-.88];
    hull.push(...nose,...pod,...side, ...side,...pod,...tail,
      0,0,-1.24,...tip,2.88*s,.2,.82, 0,0,-1.24,2.88*s,.2,.82,0,0,.06,
      0,0,.86,1.04*s,.7,2.04,...tail);
    for (const v of [2,1,.35,.4,.22,.9,1,3,.6,.55,.32,.18,.8,2,.5]) lights.push(.03*v,v,1.6*v);
  }
  wing.setAttribute("position",new THREE.Float32BufferAttribute(hull,3));
  wing.setAttribute("color",new THREE.Float32BufferAttribute(lights,3));
  const drone=new THREE.Mesh(wing,keep(new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false})));
  drone.name="UAV"; drone.visible=false; group.add(drone);
  function orbit() {
    const a=clock.value*.56;
    drone.position.set(Math.cos(a)*32,0,-Math.sin(a)*32).add(centre);
    drone.rotation.set(0,a,-.25);
    drone.updateMatrix();
  }
  let shake = 0; const flashAt = new THREE.Vector4(0,0,0,0);
  const glare = (x, y, z, power, r = 1, g = .72, b = .38) => { flashAt.set(x, y, z, Math.max(flashAt.w, power)); rig.uFlashColor.value.setRGB(r, g, b); };

  /** A heated blade on metal or armour: a white contact flash and sparks that skip off the floor. */
  function thermal(x, y, z, nx, ny, nz) {
    const floor = collision.ground?.(x, y, z, .02, .02, false) ?? y - 1.2, low = Math.max(floor, y - 3) + .012;
    for (let i = 0, n = high ? 30 : 12; i < n; i++) {
      const hot = i < n / 3, v = hot ? rand(3.5, 6.5) : rand(1.2, 4.5);
      spawn(8, x + nx * .03, y + ny * .03, z + nz * .03, nx * v + rand(-2.6, 2.6), ny * v + rand(-.8, 3.4), nz * v + rand(-2.6, 2.6), rand(.24, .62), hot ? .014 : .009, hot ? 16 : 11, hot ? 10 : 4.6, hot ? 4.5 : .9, low, 14, 1.5);
    }
    spawn(6, x + nx * .05, y + ny * .05, z + nz * .05, 0, 0, 0, .12, .62, 12, 7, 2.6, 0); spawn(2, x + nx * .04, y + ny * .04, z + nz * .04, 0, 0, 0, .09, .34, 10, 4, .9, 0);
    glare(x + nx * .2, y + ny * .2, z + nz * .2, 5, 1, .5, .16);
  }

  const tint = [0,0,0];
  // Steady fire lands strikes every few frames, so they fill the scratch in place. The order of the
  // random draws is that of the visual: change it and every strike looks different.
  function impact(r, big = 1) {
    const { x, y, z, nx, ny, nz, mat } = r, lit = sunDir && collision.raycast(x + nx * .1, y + ny * .1, z + nz * .1, sunDir.x, sunDir.y, sunDir.z, 30) ? .38 : 1, base = HUE[mat] ?? HUE[0], c = tint, metal = mat === MAT.metal, stone = mat === MAT.concrete || mat === MAT.plaster;
    for (let i = 0; i < 3; i++) c[i] = base[i] * lit;
    mark[0] = metal ? .055 : (stone ? .15 : .085) * big; mark[1] = (c[0] + c[1] + c[2]) / 3 * .8;
    decal(metal ? 1 : stone ? .25 : 0, x, y, z, nx, ny, nz);
    if (metal) {
      // A ricochet: white-gold streaks that arc, fall and cool to orange off a blinding contact point.
      for (let i = 0, n = high ? 14 : 7; i < n; i++) {
        roll(14, 1.8, 6.5); const v = P[14], long = i < 3;
        P[0] = x + nx * .02; P[1] = y + ny * .02; P[2] = z + nz * .02;
        roll(3, -2.8, 2.8); roll(4, -.4, 3.2); roll(5, -2.8, 2.8); P[3] += nx * v; P[4] += ny * v; P[5] += nz * v;
        if (long) roll(6, .42, .68); else roll(6, .16, .42); P[7] = long ? .014 : .008;
        P[8] = 17; P[9] = 12; P[10] = 4.8; P[11] = -1e4; P[12] = 12; P[13] = 1.3; emit(9);
      }
      // The glint, then the star over it. Both stand still.
      P[0] = x + nx * .05; P[1] = y + ny * .05; P[2] = z + nz * .05; P[3] = P[4] = P[5] = P[11] = P[12] = P[13] = 0;
      P[6] = .07; P[7] = .24 * big; P[8] = 18; P[9] = 13; P[10] = 6; emit(2);
      P[6] = .08; P[7] = .42 * big; P[8] = 9; P[9] = 6; P[10] = 2.6; emit(6);
    } else for (let i = 0; i < (stone ? 3 : 1); i++) {
      P[0] = x; P[1] = y; P[2] = z;
      roll(14, 1, 5); roll(3, -2.4, 2.4); roll(15, 1, 5); roll(4, -.6, 3); roll(16, 1, 5); roll(5, -2.4, 2.4);
      P[3] += nx * P[14]; P[4] += ny * P[15]; P[5] += nz * P[16];
      roll(6, .10, .26); P[7] = .007; P[8] = 8; P[9] = 4.4; P[10] = 1.4; P[11] = -1e4; P[12] = 11; P[13] = 1.4; emit(9);
    }
    for (let i = 0; i < 2; i++) {
      P[0] = x + nx * .04; P[1] = y + ny * .04; P[2] = z + nz * .04;
      roll(14, .4, 1.6); roll(3, -.3, .3); roll(15, .4, 1.6); roll(4, 0, .6); roll(16, .4, 1.6); roll(5, -.3, .3);
      P[3] += nx * P[14]; P[4] += ny * P[15]; P[5] += nz * P[16];
      roll(6, .35, .8); roll(7, .13, .26); P[7] *= big; P[8] = c[0]; P[9] = c[1]; P[10] = c[2]; P[11] = metal ? .3 : .5; P[12] = 0; P[13] = 3; emit(1);
    }
    if (stone) {
      // A hard, dense jet straight off the face, a ragged skirt that runs along it, then grit that drops.
      for (let i = 1; i <= (high ? 3 : 2); i++) {
        P[0] = x + nx * .05; P[1] = y + ny * .05; P[2] = z + nz * .05;
        P[3] = nx * i * 1.5; P[4] = ny * i * 1.5 + .15; P[5] = nz * i * 1.5;
        roll(6, .22, .4); P[7] = (.26 - i * .045) * big; P[8] = c[0] * 1.3; P[9] = c[1] * 1.3; P[10] = c[2] * 1.3; P[11] = .8; P[12] = 0; P[13] = 7; emit(1);
      }
      // Two directions that lie in the face.
      const level = Math.abs(ny) < .9, len = level ? Math.sqrt(nx * nx + nz * nz) : 1, ux = level ? nz / len : 1, uz = level ? -nx / len : 0, vx = ny * uz, vy = nz * ux - nx * uz, vz = -ny * ux;
      roll(17, 0, 6.28);
      for (let i = 0, n = high ? 7 : 3; i < n; i++) {
        roll(14, -.35, .35); roll(15, .8, 2.6);
        const a = P[17] + i * 6.283 / n + P[14], v = P[15], p = Math.cos(a) * v, q = Math.sin(a) * v;
        P[0] = x + nx * .06; P[1] = y + ny * .06; P[2] = z + nz * .06;
        P[3] = ux * p + vx * q + nx * .5; P[4] = vy * q + ny * .5; P[5] = uz * p + vz * q + nz * .5;
        roll(6, .34, .7); roll(7, .1, .17); P[7] *= big; P[8] = c[0] * 1.2; P[9] = c[1] * 1.2; P[10] = c[2] * 1.2; P[11] = .58; P[12] = .8; P[13] = 8; emit(1);
        if (high || i < 2) {
          P[0] = x + nx * .03; P[1] = y + ny * .03; P[2] = z + nz * .03;
          P[3] = (ux * p + vx * q) * 1.5 + nx * 2; P[4] = vy * q * 1.5 + ny * 2 + 1; P[5] = (uz * p + vz * q) * 1.5 + nz * 2;
          roll(6, .12, .26); P[7] = .006; P[8] = c[0] * 1.6; P[9] = c[1] * 1.5; P[10] = c[2] * 1.3; P[11] = 0; P[12] = 12; P[13] = 2; emit(0);
        }
      }
      for (let i = 0; i < (high ? 6 : 2); i++) {
        P[0] = x + nx * .03; P[1] = y + ny * .03; P[2] = z + nz * .03;
        roll(14, 1, 4); roll(3, -1.4, 1.4); roll(15, 1, 4); roll(4, 0, 2.4); roll(16, 1, 4); roll(5, -1.4, 1.4);
        P[3] += nx * P[14]; P[4] += ny * P[15]; P[5] += nz * P[16];
        roll(6, .4, .8); roll(7, .022, .042); P[8] = c[0] * .3; P[9] = c[1] * .3; P[10] = c[2] * .3; P[11] = 1; P[12] = 12; P[13] = .4; emit(2);
      }
    }
    if (!metal) for (let i = 0; i < 3; i++) {
      P[0] = x; P[1] = y; P[2] = z;
      roll(14, 1, 3); roll(3, -1, 1); roll(15, 1, 3); roll(4, 0, 2); roll(16, 1, 3); roll(5, -1, 1);
      P[3] += nx * P[14]; P[4] += ny * P[15]; P[5] += nz * P[16];
      roll(6, .3, .6); roll(7, .012, .03); P[8] = c[0] * .5; P[9] = c[1] * .5; P[10] = c[2] * .5; P[11] = 1; P[12] = 9; P[13] = 0; emit(2);
    }
    // Only a blade reports a wall strike as a slash.
    if (r.type === "slash") thermal(x, y, z, nx, ny, nz);
  }
  // Reuse the depth-tested trail pass. Each pin lasts exactly one render,
  // so replacing or clearing a waypoint never leaves a beam behind.
  const pinLight = { move:[.08,1.8,.86], vehicle:[.12,1.35,2.3], danger:[2.7,.05,.12] };
  // Reserved particle and trail slots disappear together on the claim
  // frame, even when the frame time changes or the game pauses.
  function signals(drops) {
    let slot=M+C, beam=L;
    if (!drops?.length) { pg.instanceCount=slot; lg.instanceCount=beam; return false; }
    for (let i=0;i<drops.length;i++) {
      const d=drops[i];
      if (d.state!=="ready") continue;
      const {x,y,z}=d, t=clock.value, pulse=.85+.15*Math.sin(t*7);
      lA.setXYZW(beam,x,y+1.15,z,t);
      lB.setXYZW(beam,x,y+14,z,1);
      lC.setXYZW(beam,.014*pulse,1.74*pulse,.99*pulse,.115);
      beam++;
      // Smoke first, so the burning tip and its spatter draw over it. These write the pool's arrays
      // directly: a call this large leaves setXYZW out of line, and every fraction it passed would box.
      const F=from.array, W=vel.array, O=look.array, H=hue.array;
      for (let j=0;j<billows;j++,slot++) {
        const k=(t*.28+j/billows)%1, rise=Math.sqrt(k), o=slot*4;
        const a=4.8*k+j*2.4+t, drift=k*(.75+.46*Math.sin(k*8+t));
        F[o]=x+Math.cos(a)*drift; F[o+1]=y+1.3+12.8*k; F[o+2]=z+Math.sin(a)*drift; F[o+3]=t-(.1+.88*k);
        W[o]=0; W[o+1]=0; W[o+2]=0; W[o+3]=-(.05+j*.618%1);
        O[o]=1; O[o+1]=(j&1?.86:1.14)+k*2.1; O[o+2]=1.25; O[o+3]=0;
        // Lit from below by the flare: incandescent teal at the root, cooling to dim smoke aloft.
        H[o]=.16-.11*rise; H[o+1]=3.1-2.35*rise; H[o+2]=2.1-1.25*rise; H[o+3]=.92;
      }
      // The tip: a soft star, then the white-hot core over it.
      const flicker=1+.16*Math.sin(t*31+i)+.1*Math.sin(t*47);
      for (let j=0;j<2;j++,slot++) {
        const o=slot*4, core=j===1;
        F[o]=x; F[o+1]=y+(core?1.28:1.26); F[o+2]=z; F[o+3]=t;
        W[o]=0; W[o+1]=0; W[o+2]=0; W[o+3]=0;
        O[o]=1; O[o+1]=core?.6*flicker:2.5*pulse; O[o+2]=core?2:6; O[o+3]=0;
        H[o]=core?6*flicker:.5; H[o+1]=core?24*flicker:5.5; H[o+2]=core?19*flicker:3.8; H[o+3]=0;
      }
      // Molten magnesium spits off the tip. Each slot draws a new direction every cycle.
      for (let j=billows+2;j<plume;j++,slot++) {
        const turn=t*1.5+j*.29, age=(turn%1)*.66, a=j*1.7+Math.floor(turn)*2.4, o=slot*4;
        F[o]=x; F[o+1]=y+1.3; F[o+2]=z; F[o+3]=t-age;
        W[o]=Math.cos(a)*2.9; W[o+1]=3+j%2; W[o+2]=Math.sin(a)*2.9; W[o+3]=.4;
        O[o]=.66; O[o+1]=.048; O[o+2]=9; O[o+3]=11;
        H[o]=9; H[o+1]=18; H[o+2]=13; H[o+3]=y+.04;
      }
    }
    pg.instanceCount=slot; lg.instanceCount=beam;
    if (beam===L) return false;
    touch(grains,M+C,slot-M-C); touch(ribbon,L,beam-L);
    return true;
  }
  let pins;
  // One short-range, shadowless light adds specular kick on wet surfaces.
  // Its lifetime is independent of the longer blast and hit glows in the rig.
  const muzzleLight = keep(new THREE.PointLight(0xffb463, 0, 7, 2)), duration = .055;
  const pulse = { remaining: 0, peak: 0 };
  const amber = new THREE.Color(0xffb463), cyan = new THREE.Color(0x64edff);
  const warmGlow = new THREE.Color(1, .72, .38), coolGlow = new THREE.Color(.25, .9, 1);
  // Emit directly into the fixed slots. The longer-lived smoke always
  // outlasts the glint and sparks, so it alone extends the particle timer.
  const spray = new Float32Array(256);
  for (let i = 0; i < spray.length; i++) spray[i] = Math.random();
  function sprayAt(x, y, z, own) {
    for (let j = 0; j < (own ? 1 : 2); j++) {
      const i = sparks.next(), k = (i & 63) * 4, life = .4 + .5 * spray[k+3];
      clock.dotsEnd = Math.max(clock.dotsEnd, clock.value + life);
      const at = i * 4;
      from.array[at] = x; from.array[at+1] = y; from.array[at+2] = z; from.array[at+3] = clock.value;
      vel.array[at] = .6 * spray[k] - .3; vel.array[at+1] = .2 + .5 * spray[k+1];
      vel.array[at+2] = .6 * spray[k+2] - .3; vel.array[at+3] = 2;
      look.array[at] = life; look.array[at+1] = .1; look.array[at+2] = 1; look.array[at+3] = 0;
      hue.setXYZW(i, .62, .58, .54, own ? .10 : .22);
    }
  }
  function glintAt(x, y, z, power, cool) {
    const i = sparks.next();
    from.setXYZW(i, x, y, z, clock.value);
    vel.setXYZW(i, 0, 0, 0, 0);
    look.setXYZW(i, .05, .34 * power, 2, 0);
    hue.setXYZW(i, cool ? 2 : 9, cool ? 8 : 5, cool ? 12 : 1.8, 0);
  }
  // The first round out of a flash leaves a wisp along its own line: x, y, z, then 1 own, 0 other, -1 spent.
  const breath = new Float64Array([0, 0, 0, -1]);
  function wispAt(bx, by, bz) {
    const ax = breath[0], ay = breath[1], az = breath[2], own = breath[3] === 1;
    breath[3] = -1;
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.sqrt(dx*dx + dy*dy + dz*dz);
    if (!(l > .5)) return;
    for (let j = 0; j < 2; j++) {
      const i = sparks.next(), at = i * 4, k = (i & 63) * 4, life = .24 + .18 * spray[k] + .14 * j, speed = (j ? 1.5 : 4.2) / l;
      clock.dotsEnd = Math.max(clock.dotsEnd, clock.value + life);
      from.array[at] = ax + dx / l * .06; from.array[at+1] = ay + dy / l * .06; from.array[at+2] = az + dz / l * .06; from.array[at+3] = clock.value;
      vel.array[at] = dx * speed; vel.array[at+1] = dy * speed + .12 * j; vel.array[at+2] = dz * speed; vel.array[at+3] = 5;
      look.array[at] = life; look.array[at+1] = j ? .075 : .05; look.array[at+2] = 1; look.array[at+3] = -.35;
      hue.setXYZW(i, .72, .70, .68, own ? .15 : .28);
    }
  }
  function arcAt(x, y, z) {
    for (let j = 0; j < 5; j++) {
      const i = sparks.next(), k = (i & 63) * 4;
      from.setXYZW(i, x, y, z, clock.value);
      vel.setXYZW(i, 4 * spray[k] - 2, 3 * spray[k+1], 4 * spray[k+2] - 2, 0);
      look.setXYZW(i, .14, .012, 0, 9);
      hue.setXYZW(i, .6, 6, 9, 0);
    }
  }
  muzzleLight.name = "Muzzle flash";
  muzzleLight.visible = false;
  // The shaders and instance matrices place everything, and the drone composes its own matrix when
  // it moves. The muzzle light, added after, keeps three's own update.
  group.matrixAutoUpdate = false; for (const o of group.children) o.matrixAutoUpdate = false;
  group.add(muzzleLight);
  return {
    group, muzzleLight,
    pins(list) { pins = list; },
    support(active,p) {
      overclock=p.alive && p.overclock>0;
      if (active && !drone.visible) { centre.set(p.x,p.y+20,p.z); orbit(); }
      drone.visible=active;
    },
    tracer(ax,ay,az,bx,by,bz,kind="rifle") {
      const i=shots.next(), p=profiles[kind]??profiles.rifle, speed=kind==="kestrel"?1120:kind==="heavy"?780:640;
      tA.setXYZW(i,ax,ay,az,clock.value);
      tB.setXYZW(i,bx,by,bz,speed);
      tC.setXYZW(i,p[0],p[1],p[2],p[3]);
      const dx=bx-ax, dy=by-ay, dz=bz-az;
      clock.shotsEnd=Math.max(clock.shotsEnd,clock.value+p[0]+Math.sqrt(dx*dx+dy*dy+dz*dz)/speed);
      if (breath[3]>=0 && ax===breath[0] && ay===breath[1] && az===breath[2] && kind!=="quiet") wispAt(bx,by,bz);
    },
    impact,
    engine(x,y,z) {
      // Clear the helicopter's engine cowling before the plume disperses.
      spawn(1,x,y,z,rand(-.9,.9),3.1,.38,2,1.45,.027,.034,.043,.96);
      spawn(0,x,y,z,rand(-3,3),rand(4,6),rand(-3,3),.58,.034,9,2.8,.42,0,9);
    },
    fall(x, y, z) {
      const floor = collision.raycast(x,y+.35,z,0,-1,0,3);
      if (floor && floor.ny > .8) { mark[0]=.95; mark[1]=.5; decal(3,x,y+.35-floor.t,z,floor.nx,floor.ny,floor.nz); }
    },
    body(x, y, z, fx, fz, zone) {
      const head = zone === "head", lower = zone === "lower", dummy = zone === "dummy";
      const l = Math.hypot(x-fx, z-fz) || 1, dx = (x-fx)/l, dz = (z-fz)/l;
      // A blade lands on the chest from within its reach; a close headshot rings the helmet.
      if (l <= (head ? 8 : lower ? 0 : MELEE.range + .1)) thermal(x-dx*.25, y, z-dz*.25, -dx, .25, -dz);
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
      mark[1]=.5;
      if (wall) { mark[0]=size; decal(3,x+dx*wall.t,y,z+dz*wall.t,wall.nx,wall.ny,wall.nz); }
      const floor = collision.ground(x,y,z,.04,0,false);
      if (y-floor < 3) {
        mark[0]=size*1.25; decal(3,x,floor,z,0,1,0);
        const d = rand(.2,.54), px = x + dx*d, pz = z + dz*d;
        const ground = collision.raycast(px,y,pz,0,-1,0,3);
        if (ground && ground.ny > .8) { mark[0]=size*.55; decal(3,px,y-ground.t,pz,ground.nx,ground.ny,ground.nz); }
      }
    },
    /** A screen you cannot see through: a low skirt, a dense heart and a rolling crown. */
    smoke(x, y, z, seconds = 8.4) {
      const n = high ? 64 : 26;
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996, ring = Math.sqrt((i + .5) / n), tier = i % 3, c = rand(.36, .56), v = (tier === 2 ? 1.6 : 3.3) * ring;
        spawn(7, x + Math.cos(a) * ring * .5, y + .25 + tier * .55, z + Math.sin(a) * ring * .5, Math.cos(a) * v, tier * rand(.42, .85), Math.sin(a) * v, seconds * rand(.90, 1.04), rand(3.1, 4.5) * (tier === 2 ? 1.12 : 1), c, c * 1.03, c * 1.07, .96, 0, 1.25);
      }
      for (let i = 0; i < (high ? 14 : 6); i++) { const a = rand(0, 6.28), v = rand(3, 7); spawn(1, x, y + .12, z, Math.cos(a) * v, rand(.4, 2), Math.sin(a) * v, rand(.5, 1), rand(.4, .8), .62, .66, .66, .55, 0, 3); }
    },
    /** Star burst, a white-cyan shock ring and a spray of magnesium. */
    flashbang(x, y, z) {
      glare(x, y + .3, z, 95, .78, .93, 1);
      spawn(6, x, y + .25, z, 0, 0, 0, .30, 8.5, 9, 13, 17, 0); spawn(2, x, y + .25, z, 0, 0, 0, .10, 4.6, 22, 26, 30, 0);
      spawn(3, x, y + .25, z, 0, 0, 0, .34, 9.5, 2.2, 4.4, 5.2); spawn(5, x, y + .10, z, 0, 0, 0, .46, 6.2, 1.8, 4.2, 5.4, .05);
      for (let i = 0; i < (high ? 54 : 20); i++) { const a = rand(0, 6.28), u = rand(-.25, 1), v = rand(9, 24), w = Math.sqrt(1 - u * u); spawn(0, x, y + .15, z, Math.cos(a) * w * v, u * v, Math.sin(a) * w * v, rand(.12, .42), .016, 7, 10, 13, 0, 7, 3.2); }
      for (let i = 0; i < (high ? 12 : 5); i++) spawn(1, x + rand(-.2, .2), y + rand(.1, .5), z + rand(-.2, .2), rand(-2.4, 2.4), rand(.4, 1.8), rand(-2.4, 2.4), rand(.7, 1.6), rand(.5, 1.0), .74, .78, .82, .42, -.2, 2.6);
      const f = collision.ground(x, y + .2, z, .05, .3, false); if (y - f < .8) { mark[0] = 1.1; mark[1] = .5; decal(2, x, f, z, 0, 1, 0); }
    },
    /** Metal on stone: a pinch of sparks off the surface it hit. */
    clink(x, y, z, nx = 0, ny = 1, nz = 0, force = .5) {
      const n = Math.round((high ? 10 : 5) * (.35 + force)); for (let i = 0; i < n; i++) spawn(0, x, y, z, nx * rand(.6, 3.4) + rand(-2.2, 2.2), ny * rand(.6, 3.4) + rand(-.4, 1.8), nz * rand(.6, 3.4) + rand(-2.2, 2.2), rand(.10, .32), .009, 8, 5, 2, 0, 9, 1.4);
      spawn(2, x, y, z, 0, 0, 0, .05, .16 + .14 * force, 6, 4, 2, 0); if (force > .4) spawn(1, x, y, z, nx * .4, ny * .4 + .1, nz * .4, .45, .14, .55, .5, .45, .22, 0, 2);
    },
    /** Remembers where a round really left the barrel, so it is drawn from there. */
    launch(owner, x, y, z) { let m = muzzles.get(owner); if (!m) muzzles.set(owner, m = {}); m.x = x; m.y = y; m.z = z; m.at = clock.value; },
    muzzle(x, y, z, power, own, rail = false) {
      const cool = rail || own && overclock;
      muzzleLight.position.set(x, y, z);
      muzzleLight.color.copy(cool ? cyan : amber);
      muzzleLight.intensity = pulse.peak = power * (cool ? 29 : 23);
      pulse.remaining = duration;
      muzzleLight.visible = true;
      flashAt.set(x, y, z, Math.max(flashAt.w, power * (cool ? 7 : 5)));
      rig.uFlashColor.value.copy(cool ? coolGlow : warmGlow);
      if (cool) arcAt(x, y, z);
      if (!own) glintAt(x, y, z, power, cool);
      sprayAt(x, y, z, own);
      breath[0] = x; breath[1] = y; breath[2] = z; breath[3] = own ? 1 : 0;
    },
    shell(x, y, z, vx, vy, vz, big, own) { toss(brass, B, x, y, z, vx, vy, vz, rand(0, 6), rand(0, 6), rand(-20, 20), rand(-20, 20), (big ? 1.7 : 1) * (own ? .62 : 1)); },
    head(e) { const l = Math.hypot(e.x - e.fx, e.z - e.fz) || 1; toss(heads, 6, e.x, e.y, e.z, (e.x - e.fx) / l * 3.6 + rand(-1, 1), rand(3.2, 5), (e.z - e.fz) / l * 3.6 + rand(-1, 1), 0, 0, rand(-9, 9), rand(-9, 9), 1); for (let i = 0; i < 22; i++) spawn(0, e.x, e.y - .1, e.z, rand(-3, 3), rand(1, 5), rand(-3, 3), rand(.2, .7), .013, 8, 5, 1.6, 0, 9, 1); glare(e.x, e.y, e.z, 4); },
    explode(x, y, z, size = 1, orbital = false) {
      glare(x, y + .6, z, 78 * size, 1, .62, .28); const f = collision.ground(x, y + .2, z, .05, .3, false), low = y - f < 1; if (low) { mark[0] = 3.4 * size; mark[1] = .5; decal(2, x, f, z, 0, 1, 0); }
      // Soot first, so the fire burns in front of it.
      for (let i = 0; i < (high ? 24 : 9); i++) spawn(1, x + rand(-.6, .6) * size, y + rand(.2, 1) * size, z + rand(-.6, .6) * size, rand(-2.6, 2.6) * size, rand(1.4, 4.8) * size, rand(-2.6, 2.6) * size, rand(1.6, 3.8), rand(1, 1.9) * size, .105, .092, .084, .80, -.75, 1.7);
      // The fireball swells, curls upward and burns out into soot.
      for (let i = 0; i < (high ? 18 : 8); i++) { const a = i * 2.39996, r = rand(.1, .75); spawn(4, x + Math.cos(a) * r * .5 * size, y + rand(.15, .8) * size, z + Math.sin(a) * r * .5 * size, Math.cos(a) * r * 5.4 * size, rand(1.1, 5) * size, Math.sin(a) * r * 5.4 * size, rand(.38, .82), rand(1.5, 2.5) * size, 1, 1, 1, .88, -1.4, 3.6); }
      // Then the dark column rolls up out of the top of the fire as it cools.
      for (let i = 0, n = high ? 14 : 5; i < n; i++) { const u = i / n; hold(spawn(1, x + rand(-.7, .7) * size, y + (1.5 + u * 1.5) * size, z + rand(-.7, .7) * size, rand(-.8, .8) * size, (2.6 + u * 4) * size, rand(-.8, .8) * size, rand(1.8, 3.4), rand(1.35, 2.1) * size, .045, .039, .036, .94, -.55, 1.15), .02 + u * .17); }
      // The hot core goes over the fire: a blinding white flash inside an amber corona, then a glint.
      // Each knows its height over the ground, if there is ground close under the blast.
      const above = low ? f - y : -1e3;
      spawn(2, x, y + .55, z, 0, 0, 0, .17, 4.6 * size, 64, 56, 42, 0, 0, Math.min(0, above - .55)); spawn(2, x, y + .7, z, 0, 0, 0, .32, 7.2 * size, 11, 5, 1.1, 0, 0, Math.min(0, above - .7)); spawn(6, x, y + .5, z, 0, 0, 0, .18, 7.5 * size, 14, 9, 3.6, 0, 0, Math.min(0, above - .5));
      // A shock front along the ground and through the air.
      spawn(3, x, y + .35, z, 0, 0, 0, .3, 10.5 * size, 1.5, 1.05, .6, 1, 0, Math.min(0, above - .35)); if (low) spawn(5, x, f + .07, z, 0, 0, 0, .52, 7.2 * size, 2.2, 1.3, .52, .12);
      if (low) for (let i = 0; i < (high ? 14 : 5); i++) { const a = i * 2.39996; spawn(1, x, f + .15, z, Math.cos(a) * rand(4, 8) * size, rand(.2, .9), Math.sin(a) * rand(4, 8) * size, rand(.7, 1.5), rand(.7, 1.3) * size, .46, .37, .28, .46, 0, 3); }
      const floor = low ? f + .02 : -1e4;
      for (let i = 0; i < (high ? 62 : 20); i++) { const a = rand(0, 6.28), u = rand(.1, 1), v = rand(8, 24) * size; spawn(9, x, y + .2, z, Math.cos(a) * v * (1.1 - u), u * v * .7, Math.sin(a) * v * (1.1 - u), rand(.35, 1.25), rand(.014, .024), 15, 8, 2.2, floor, 12, 1.2); }
      for (let i = 0; i < (high ? 18 : 6); i++) { const a = rand(0, 6.28), v = rand(3, 9) * size; spawn(2, x, y + .2, z, Math.cos(a) * v, rand(3, 9) * size, Math.sin(a) * v, rand(.7, 1.4), rand(.04, .10), .06, .05, .045, 1, 15, .5); }
      // Embers ride the heat up and drift back down, still glowing.
      for (let i = 0; i < (high ? 26 : 9); i++) { const a = rand(0, 6.28), v = rand(1.2, 6) * size; spawn(2, x, y + .5, z, Math.cos(a) * v, rand(2.5, 8) * size, Math.sin(a) * v, rand(.9, 2.1), rand(.06, .13), 13, rand(3.4, 5.6), .6, 0, 5.5, 1.3); }
      if (orbital) {
        const shell=shells[nextShell++%shells.length];
        shell.x=x; shell.y=y; shell.z=z; shell.age=0;
        spawn(5,x,y+.1,z,0,0,0,.76,20,1,5,8);
        spawn(2,x,y+1.6,z,0,0,0,.18,11,34,52,66,0);
        for (let i=0;i<(high?76:32);i++) {
          const a=i*2.4,v=rand(2,14);
          spawn(0,x,y+.3,z,v*Math.cos(a),rand(12,38),v*Math.sin(a),rand(.5,1.2),.036,4,10,16,0,20,1.5);
        }
      }
    },
    dust(x, y, z, n = 3, size = .4) { for (let i = 0; i < n; i++) spawn(1, x + rand(-.2, .2), y + .06, z + rand(-.2, .2), rand(-.9, .9), rand(.15, .6), rand(-.9, .9), rand(.5, 1.1), size * rand(.6, 1.2), .60, .48, .36, .30, 0, 2.6); },
    /** Screen shake from blasts near the viewer; decays by itself. */
    jar(power) { shake = Math.max(shake, power); },
    get shake() { return shake; },
    update(dt, { list = NONE, strikes = NONE, drops } = NONE) {
      clock.value += dt;
      if (pulse.remaining > 0) {
        pulse.remaining = Math.max(0, pulse.remaining - dt);
        const k = pulse.remaining / duration;
        muzzleLight.intensity = pulse.peak * k * k;
        muzzleLight.visible = pulse.remaining > 0;
      }
      const signalled = signals(drops);
      flashAt.w *= Math.exp(-dt * 22); if (flashAt.w < .02) flashAt.w = 0; rig.uFlash.value.copy(flashAt); shake = Math.max(0, shake - dt * 1.9);
      tumble(brass, brassMesh, dt, 4, .006); tumble(heads, headMesh, dt, 7, .1);
      if (pins && dt>0) for (const p of pins) {
        wake(p.x,p.y,p.z,p.x,p.y+2.2,p.z,dt,.09,pinLight[p.kind],p.alpha*(.48+.08*Math.sin(clock.value*6)));
      }
      rings.count=0;
      for (let i=0;i<strikes.length;i++) {
        const s=strikes[i];
        if (rings.count>=8) break;
        if (s.fuse>1.1 || s.fuse<=0) continue;
        const y=Math.max(0,collision.ground(s.x,9,s.z,.1,0));
        strike(s.x,y,s.z,-s.fuse/1.1);
        if (dt>0) wake(s.x,y,s.z,s.x,y+90,s.z,Math.max(.001,dt),1.1,LED.frag,.24);
      }
      for (let i=0;i<shells.length;i++) {
        const s=shells[i];
        if (s.age>=1) continue;
        s.age+=dt/.78;
        if (s.age<1) strike(s.x,s.y,s.z,Math.max(.001,s.age));
      }
      rings.visible=rings.count>0;
      if (drone.visible && dt>0) {
        orbit();
        const {x,y,z}=drone.position;
        spawn(2,x,y-.25,z,0,0,0,.13,2,.05,1.6,2,0);
      }
      ordnanceInFlight(list, dt);
      sparks.flush(); clouds.flush(); shots.flush(); trails.flush(); holesRing.flush();
      // Nothing alive means nothing to upload and nothing to draw.
      const t = clock.value;
      dots.visible = signalled || t <= clock.dotsEnd; streaks.visible = t <= clock.shotsEnd; wakes.visible = signalled || t <= clock.trailsEnd; holes.visible = marks > 0 && t <= clock.marksEnd;
    },
    clear() {
      pulse.remaining = muzzleLight.intensity = 0;
      muzzleLight.visible = false;
      pins=null; overclock=drone.visible=rings.visible=false; rings.count=0;
      for (const s of shells) s.age=1;
      from.array.fill(-99); tA.array.fill(-99); lA.array.fill(-99); for (const a of [from, tA, lA]) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); a.needsUpdate = true; }
      for (const r of [sparks, clouds, shots, trails, holesRing]) r.rewind(); clock.dotsEnd = clock.shotsEnd = clock.trailsEnd = clock.marksEnd = 0;
      dots.visible = streaks.visible = wakes.visible = holes.visible = false;
      muzzles.clear(); brass.length = heads.length = 0; marks = 0; dg.instanceCount = 0; flashAt.w = shake = 0; },
    dispose() { own.forEach(o => o.dispose()); quad.dispose(); [brassMesh, headMesh, rings, lamp, ...Object.values(air)].forEach(m => m.dispose()); group.removeFromParent(); },
  };
}
