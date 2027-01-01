// First-person weapon and hands: aiming, recoil springs, sway, sprint and wall
// poses, reloads with a travelling magazine, bolt and pump work, grenades, knife
// and climbing. Drawn after the world with its own camera so it never clips.
import * as THREE from "three";
import { BTN } from "./sim.js";
import { buildGun } from "./gunmodel.js";
import { createHands, facing, SHAPES } from "./hands.js";
import { lightRig } from "./world.js";
import { tintOf } from "./operators.js";
import { armMotion } from "./arm-motion.js";
import { armOf, isPistol } from "./arms.js";
import { CHAMBERS, LED, ordnance, paintedMaterial, roundModel } from "./ordnance.js";
import { KATANA, loadKatana } from "./katana-model.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
function armAngle(track, phase) {
  const t=clamp(phase)*32, i=Math.min(31, Math.floor(t));
  return (track[i]+(track[i+1]-track[i])*(t-i))*.001;
}
/** Critically damped: as quick as a spring gets without swinging past. Solved exactly, so 30 and 240 frames
 * a second feel alike. Numbers travel through fields, never as arguments: V8 boxes a double it hands to a call. */
const frame = { dt: .1 };
class Spring {
  constructor(k) { this.w = this.soft = Math.sqrt(k); this.x = this.v = this.to = .1; this.x = this.v = this.to = 0; }
  run() { const t = frame.dt, w = this.w, d = this.x - this.to, j = (this.v + w * d) * t, e = Math.exp(-w * t); this.x = this.to + (d + j) * e; this.v = (this.v - w * j) * e; }
}
// How far the gun may trail a turn of the head, how much of that is left down the sights, and the cant of a slide.
const TRAIL = .11, SIGHTED = .2, SLIDE_ROLL = .34, SLIDE_DROP = .026;
// The aim follows a critically damped step: off the hip at once, soft into the shoulder, exact at both ends.
const AIM = 4, AIM_END = 1 - (1 + AIM) * Math.exp(-AIM);
// The damping takes some of the first kick of a hip shot. This gives it back.
const PUNCH = 1.2;

// Where the middle of the katana's grip sits in the knife's own space, inside the closed fist.
const TSUKA = V(.004, .006, .045);
// The katana's kesa cut as [x, y, z, pitch, yaw, roll]: at guard, wound up over the shoulder, followed through.
const GUARD = [.215, -.130, -.42, .62, .30, -.62], WOUND = [.27, -.075, -.38, 1.12, -.42, -.30], THROUGH = [-.14, -.165, -.40, -.12, 1.22, -1.32];
// Ribbon samples behind a slash, and how much of the swing they remember.
const SMEAR = 24, MEMORY = .2;

function keyed(i, wind, cut, back) {
  const up = GUARD[i] + (WOUND[i] - GUARD[i]) * wind, down = up + (THROUGH[i] - up) * cut;
  return down + (GUARD[i] - down) * back;
}

/** The held pose at swing progress f, 0..1: wind up, cut across, come back to guard. */
function stroke(f, position, turn) {
  const wind = ease(f / .14), cut = ease((f - .14) / .24), back = ease((f - .55) / .45), lunge = Math.sin(Math.PI * cut) * (1 - back);
  position.set(keyed(0, wind, cut, back), keyed(1, wind, cut, back) + .05 * lunge, keyed(2, wind, cut, back) - .11 * lunge);
  turn.set(keyed(3, wind, cut, back), keyed(4, wind, cut, back), keyed(5, wind, cut, back));
}

/** The hot smear a slash leaves: a fixed ribbon between the blade's heel and tip, written only while it shows. */
function slashRibbon() {
  const geometry = new THREE.BufferGeometry(), points = new THREE.BufferAttribute(new Float32Array(SMEAR * 6), 3), uv = new Float32Array(SMEAR * 4), index = [];
  points.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < SMEAR; i++) { const age = i / (SMEAR - 1); uv.set([age, 0, age, 1], i * 4); if (i < SMEAR - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  geometry.setAttribute("position", points).setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geometry.setIndex(index);
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { fade: { value: 0 }, sweep: { value: 0 } },
    vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float fade,sweep;varying vec2 u;
      void main(){
        float young=1.-u.x,rim=smoothstep(.88,.97,u.y)*(1.-smoothstep(.985,1.,u.y));
        float streak=.62+.38*sin(u.y*53.+sin(u.x*9.-sweep*14.)*2.4)*sin(u.y*19.-u.x*7.);
        vec3 ember=vec3(3.4,.34,.03)*pow(u.y,3.)*young*young*streak+vec3(.7,.015,.01)*u.y*u.y*young;
        // The cutting tip leaves a white-hot thread inside an orange sheath, and it cools as it ages.
        float hotCore=smoothstep(.915,.95,u.y)*(1.-smoothstep(.968,.99,u.y))*smoothstep(.45,1.,young);
        vec3 sheath=mix(vec3(6.,.42,.05),vec3(9.,3.1,.42),young);
        gl_FragColor=vec4((ember+mix(sheath,vec3(11.,10.2,8.2),hotCore)*rim*young)*fade*smoothstep(0.,.05,u.x+.02),1.);
      }` });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = "slash trail"; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 8;
  return mesh;
}

// Brass in the air at once, how long one lives, and the seconds of smoke a hot barrel gives.
const CASES = 12, FLIGHT = .62, SMOKE = 1.8, HOT = 5;
// Guns with nothing to throw out: a rail has no cartridge and the GL-40 keeps its cases in the drum.
const CASELESS = new Set(["kestrel77", "gl40"]);
// When the action lets go of the case, in seconds after the shot. Matches the pump and bolt strokes below.
const RELEASE = { pump: .27, bolt: .47 };

/**
 * Spent cases, in the view's own scene so they stay sharp beside the gun. One instanced
 * draw and a fixed table of numbers: nothing is allocated after this returns.
 * They fly in world directions, so turning the view leaves them behind.
 */
export function shellCases() {
  // Rim, extractor groove, body, shoulder and neck, turned along Z.
  const profile = [[0, -.0165], [.0056, -.0165], [.0056, -.0148], [.0046, -.0142], [.0054, -.013], [.0051, .007], [.0036, .0105], [.0036, .0165], [.0029, .0165], [.0029, .011]];
  const geometry = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 12).rotateX(Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({ color: 0xd8a24c, metalness: .94, roughness: .26, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, CASES), matrices = mesh.instanceMatrix.array, e = new THREE.Euler(0, 0, 0, "YXZ");
  // Per case: age, position, velocity, pitch, yaw, their rates, size.
  const F = 12, table = new Float32Array(CASES * F);
  mesh.name = "spent cases"; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  let next = 0;
  const pool = {
    mesh,
    /** at and way are in the scene's space, metres and metres a second. turn is the gun's attitude there. */
    eject(at, way, turn, size) {
      const i = next * F; next = (next + 1) % CASES; e.setFromQuaternion(turn);
      table[i] = 0; table[i + 1] = at.x; table[i + 2] = at.y; table[i + 3] = at.z; table[i + 4] = way.x; table[i + 5] = way.y; table[i + 6] = way.z;
      table[i + 7] = e.x; table[i + 8] = e.y; table[i + 9] = 9 + Math.random() * 9; table[i + 10] = -16 - Math.random() * 12; table[i + 11] = size;
      mesh.visible = true;
    },
    // Runs every frame, so it only ever writes into the two typed arrays. The usual
    // Matrix4.compose would box a dozen numbers for each case.
    step(dt) {
      if (!mesh.visible) return;
      let live = false;
      for (let n = 0; n < CASES; n++) {
        const i = n * F, o = n * 16, age = table[i] + dt; if (table[i] >= FLIGHT) continue;
        table[i] = age;
        // The last tenth of a second shrinks it, for a view that followed it down.
        const k = age >= FLIGHT ? 0 : table[i + 11] * Math.min(1, (FLIGHT - age) * 10); if (k > 0) live = true;
        table[i + 5] -= 9.8 * dt;
        table[i + 1] += table[i + 4] * dt; table[i + 2] += table[i + 5] * dt; table[i + 3] += table[i + 6] * dt;
        table[i + 7] += table[i + 9] * dt; table[i + 8] += table[i + 10] * dt;
        const a = Math.cos(table[i + 7]), b = Math.sin(table[i + 7]), c = Math.cos(table[i + 8]), d = Math.sin(table[i + 8]);
        // Yaw after pitch, scaled: columns X, Y, Z and then where it is.
        matrices[o] = c * k; matrices[o + 2] = -d * k;
        matrices[o + 4] = d * b * k; matrices[o + 5] = a * k; matrices[o + 6] = c * b * k;
        matrices[o + 8] = d * a * k; matrices[o + 9] = -b * k; matrices[o + 10] = c * a * k;
        matrices[o + 12] = table[i + 1]; matrices[o + 13] = table[i + 2]; matrices[o + 14] = table[i + 3];
      }
      mesh.instanceMatrix.needsUpdate = true; mesh.visible = live;
    },
    clear() {
      for (let n = 0; n < CASES; n++) { table[n * F] = FLIGHT; for (let k = 0; k < 15; k++) matrices[n * 16 + k] = 0; matrices[n * 16 + 15] = 1; }
      mesh.instanceMatrix.needsUpdate = true; mesh.visible = false;
    },
    dispose() { mesh.dispose(); geometry.dispose(); material.dispose(); },
  };
  pool.clear();
  return pool;
}

/** Heat haze off the muzzle: one quad that hangs from its lower edge. heat is [0..1 through its life, strength]. */
function heatWisp() {
  const heat = { value: new THREE.Vector2(1, 0) }, geometry = new THREE.PlaneGeometry(.11, .24).translate(0, .114, 0);
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { heat }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform vec2 heat;varying vec2 u;
      void main(){
        float t=heat.x*1.8,y=u.y,x=(u.x-.5)*2.;
        x-=(.30*sin(y*5.2-t*3.1)+.12*sin(y*11.-t*5.3+1.7))*y;
        float wide=.10+.42*y,body=exp(-x*x/(wide*wide)),strand=.55+.45*sin(x/wide*3.4+y*7.-t*4.);
        float reach=min(1.,.25+t*1.5),top=1.-smoothstep(reach*.45,reach,y),foot=smoothstep(0.,.05,y);
        float a=body*strand*top*foot*heat.y*(1.-smoothstep(.75,1.,abs(u.x-.5)*2.));
        gl_FragColor=vec4(vec3(.66,.68,.71),a*.62);
      }` });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = "barrel heat"; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 7;
  return mesh;
}

export function createViewmodel({ pack, environment, sunDir, sunColor, katana = loadKatana }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1.6, .008, 6), root = new THREE.Group(), rig = lightRig(); scene.add(root); scene.environment = environment ?? null;
  const sun = new THREE.DirectionalLight(new THREE.Color(...sunColor), 3.4); sun.position.copy(sunDir); scene.add(sun, sun.target); const fill = new THREE.DirectionalLight(0xfff1de, 2.1), rim = new THREE.DirectionalLight(0xffd9ae, 1.1); scene.add(fill, fill.target, rim, rim.target);
  // This camera is composited after world shadows. Do not bind an
  // uninitialised depth texture to the weapon shader.
  if (!environment) scene.add(new THREE.HemisphereLight(0xbfd6ff, 0xb08a60, 1.4));
  const own = [], hands = createHands({ pack, rig, root }), { left, right } = hands;
  function tool(name, length, axis, turn, offset=0) {
    const part = pack?.gear?.getObjectByName(name);
    if (!part) return null;
    pack.gear.updateMatrixWorld(true);
    const shape = part.geometry.clone(), pos = shape.attributes.position;
    const vertices = new THREE.Float32BufferAttribute(new Float32Array(pos.count*3),3);
    for(let i=0;i<pos.count;i++) vertices.setXYZ(i,pos.getX(i),pos.getY(i),pos.getZ(i));
    shape.setAttribute("position",vertices).applyMatrix4(part.matrixWorld);
    shape.computeBoundingBox();
    const s=length/shape.boundingBox.getSize(V())[axis];
    shape.center().scale(s,s,s);
    if (axis==="x") shape.rotateY(turn);
    else if (axis==="z") shape.rotateX(turn);
    shape.translate(0,0,offset);
    own.push(shape);
    return new THREE.Mesh(shape,part.material);
  }
  // Procedural grenades stand in for the streamed ones, and every kind carries a live beacon.
  const casing = paintedMaterial(), lens = new THREE.SphereGeometry(.0036, 10, 8); own.push(casing, lens);
  const live = (kind, model) => {
    const node = new THREE.Group(), { geometry, lamp } = ordnance(kind), m = model ?? new THREE.Mesh(geometry, casing); node.add(m);
    let y = lamp; if (model) { node.updateMatrixWorld(true); y = new THREE.Box3().setFromObject(model).max.y; }
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(...LED[kind]), toneMapped: false }), led = new THREE.Mesh(lens, glow); led.position.y = y; node.add(led); own.push(glow);
    node.userData.blink = t => glow.color.setRGB(...(kind === "smoke" && Math.floor(t * 3) % 2 ? LED.smokeAlt : LED[kind])).multiplyScalar(Math.sin(t * 19) > -.2 ? 1 : .06); return node;
  };
  const stun = live("flash", tool("flashbang",.149,"y",0)), smoke = live("smoke", tool("smoke_grenade",.151,"z",-Math.PI/2)), grenade = live("frag");
  const round40 = roundModel(); round40.traverse(m => { if (m.isMesh) own.push(m.geometry); });
  const knife = tool("combat_knife",.282,"x",Math.PI/2,-.072) ?? pack?.attachments?.getObjectByName("knife")?.clone(true) ?? new THREE.Mesh(new THREE.BoxGeometry(.006, .03, .26).translate(0, 0, -.05), new THREE.MeshStandardMaterial({ color: 0xaab2b6, metalness: .9, roughness: .3 }));
  const shell = new THREE.Group(); for (const [r, len, z, look] of [[.0092, .046, -.008, { color: 0xb5392b, roughness: .55 }], [.0098, .014, .022, { color: 0xc79a4a, roughness: .3, metalness: .9 }]]) { const g = new THREE.CylinderGeometry(r, r, len, 18).rotateX(Math.PI / 2).translate(0, 0, z), mat = new THREE.MeshStandardMaterial(look); own.push(g, mat); shell.add(new THREE.Mesh(g, mat)); }
  for (const o of [grenade, stun, smoke, knife, shell, round40]) { o.visible = false; o.traverse(m => { m.frustumCulled = false; }); root.add(o); }
  // The Thermal Katana streams in behind the knife. The knife stays the offline
  // fallback, and its transform still carries every melee pose.
  let steel = null, disposed = false;
  const trail = slashRibbon(); own.push(trail.geometry, trail.material); root.add(trail);
  Promise.resolve().then(katana).then(model => {
    if (!model) return;
    if (disposed) return model.userData.dispose();
    steel = model; steel.visible = false; root.add(steel);
  }).catch(() => { /* a lost file leaves the knife in the hand */ });
  // Muzzle flash: crossed star cards that share one additive material.
  const flame = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { a: { value: 0 }, s: { value: 0 } }, vertexShader: "varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform float a,s;varying vec2 u;void main(){float r=length(u),t=atan(u.y,u.x),star=pow(abs(cos(t*3.+s)),7.)*.75+pow(abs(cos(t*2.+s*2.7)),14.)*.5;float f=1.-smoothstep(0.,1.,r/(.22+star*.78));gl_FragColor=vec4(mix(vec3(3.2,1.1,.28),vec3(9.,7.,4.2),smoothstep(.5,1.,f))*f*a,1.);}" });
  const flash = new THREE.Group(), card = new THREE.PlaneGeometry(.26, .26); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(card, flame); if (i) { m.rotation.y = Math.PI / 2; m.rotation.order = "YXZ"; m.scale.set(1.5, .55, 1); m.position.z = -.08; if (i === 2) m.rotation.x = Math.PI / 2; } m.frustumCulled = false; flash.add(m); } flash.visible = false; root.add(flash);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.0009, .0016, 5, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, -2.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 2.4, .7), transparent: true, opacity: .20, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); beam.visible = false; beam.frustumCulled = false; root.add(beam);

  const cases = shellCases(), wisp = heatWisp(); own.push(cases, wisp.geometry, wisp.material); scene.add(cases.mesh); root.add(wisp);

  // Weapons ------------------------------------------------------------------
  const guns = new Map(); let gun = null, held = null;
  function equip(list) { // [{id, build, camo}]
    for (const { id, build, camo } of list) {
      const key = JSON.stringify([build, camo, Boolean(pack?.[id])]), old = guns.get(id);
      if (old?.key === key) continue;
      old?.dispose();
      const g = buildGun(pack, id, build, { camo, rig });
      g.stock = new THREE.Box3().setFromObject(g.root).max.z;
      g.key = key; g.rounds = Array.from({ length: g.parts.drum ? CHAMBERS : 0 }, (_, i) => g.parts.drum.getObjectByName("round" + i)); g.root.visible = false; root.add(g.root); guns.set(id, g);
      if (held === id) { gun = null; held = null; }
    }
    for (const [id, g] of guns) if (!list.some(l => l.id === id)) { g.dispose(); guns.delete(id); }
  }
  const back = new Spring(350), climb = new Spring(290), roll = new Spring(245), side = new Spring(120), swayX = new Spring(150), swayY = new Spring(150), dip = new Spring(150), lean = new Spring(80), seat = new Spring(900), slip = new Spring(170), recoil = [back, climb, roll, side];
  const s = { step: 0, blocked: 0, shot: 9, seed: 0, sprint: 0, slide: 0, tilt: 0, crouch: 0, shade: 1, dead: 0, ads: 0, load: 0, low: 0, lock: 0, drum: 0, turn: 0, fed: 0, knife: false, stow: 0, cant: 0, burst: 0, smoke: 0, spent: 0 };
  // R holds pitch, yaw and roll as plain numbers until they are final; see turned().
  const P = V(), R = V(), wrung = new Float64Array(4), solved = { right: null, none: null, foregrip: null, angled: null }, q = new THREE.Quaternion(), gp = V(), gq = new THREE.Quaternion(), hip = V(), aim = V(), a = V(), b = V(), c = V(), inv = new THREE.Quaternion(), Z = V(0, 0, 1), tl = V(), shift = V(), fling = V(), worldQ = new THREE.Quaternion(), elbow = V(), away = { p: V(), q: new THREE.Quaternion(), a: SHAPES.open }, taps = new Map(), turn = new THREE.Quaternion(), muzzleW = V(), ejectW = V();
  // Free-hand poses in view space, given by where the palm goes.
  const REACH = { throw: facing([.12, .97, -.2], [.86, 0, -.5]), stab: facing([.62, -.30, -.52], [.54, .60, .29]), ledgeL: facing([.12, .25, -1], [.15, -1, -.2]), ledgeR: facing([.12, -.25, 1], [-.15, -1, -.2]), tap: facing([.12, .06, -1], [1, 0, .15]) };
  const hover = (q0, a0, x, y, z, side = 1) => { away.q.copy(q0); away.a = a0; away.p.set(-.085 * side, 0, -.02).applyQuaternion(q0).add(a.set(x, y, z)); return away; };
  /** The left hand flat on the receiver, thumb on the bolt catch. */
  function tap(id, bolt) { let o = taps.get(id); if (!o) taps.set(id, o = { p: V(-.040, -.020, .088).add(bolt), q: REACH.tap, a: SHAPES.tap }); return o; }
  const guard = facing([.58,.23,-1],[.8,.5,.2]);
  // Mirror the solved left grip across X, preserving the blade's forward (-Z) axis.
  const grip = hands.tools.knife, wrist = {p:grip.p.clone(),q:grip.q.clone(),a:grip.a};
  wrist.p.x *= -1; wrist.q.y *= -1; wrist.q.z *= -1;
  let inspectLeft=0;
  const interrupt=BTN.fire|BTN.ads|BTN.sprint|BTN.reload|BTN.frag|BTN.melee;
  const KNOB = V(.055, -.032, 0);
  const past = V(), lean2 = new THREE.Euler(0, 0, 0, "YXZ"), lag = new THREE.Quaternion(), drift = V();

  /** Writes the ribbon from where the blade was over the last stretch of the swing. */
  function smear(f, position) {
    const fade = ease((f - .15) / .09) * (1 - ease((f - .42) / .22));
    trail.visible = fade > .001; if (!trail.visible) return;
    // Sway and bob move the whole arc with the blade.
    stroke(f, past, lean2); drift.copy(position).sub(past);
    const tail = Math.max(.12, f - MEMORY), points = trail.geometry.attributes.position;
    for (let i = 0; i < SMEAR; i++) {
      stroke(f + (tail - f) * i / (SMEAR - 1), past, lean2); lag.setFromEuler(lean2); past.add(drift);
      // The knife's frame is mirrored across X for the right hand.
      for (let j = 0; j < 2; j++) { c.set(-TSUKA.x, TSUKA.y + .004, TSUKA.z + (j ? KATANA.tip : KATANA.heel)).applyQuaternion(lag).add(past); points.setXYZ(i * 2 + j, c.x, c.y, c.z); }
    }
    points.needsUpdate = true;
    trail.material.uniforms.fade.value = fade; trail.material.uniforms.sweep.value = f;
  }

  /** Replaces the knife pose with the katana's: guard, slash, draw and inspection. */
  function brandish(dt, view, f, portrait, bob, lift, sx, sy) {
    const draw = view.knife ? ease(view.swap) : 1 - ease(f / .09), stow = view.knife ? 0 : ease((f - .8) / .2);
    stroke(f, P, R);
    P.x += bob + sx * .16 - .05 * portrait; P.y += lift * .8 - .26 * draw - .34 * stow; P.z += .05 * draw;
    R.x -= sy + .95 * draw + .5 * stow; R.y += .3 * s.sprint - sx; R.z += .55 * draw - .2 * s.sprint + .3 * s.tilt + bob * 2;
    if (!inspectLeft) return 0;
    inspectLeft = inspectLeft > dt + 1e-8 ? inspectLeft - dt : 0;
    // Bring it across the view flat to the eye, then roll the heated edge round.
    const t = 2.6 - inspectLeft, up = bump(t, 0, .5, 2.08, 2.6), over = ease((t - 1) / .8);
    P.lerp(a.set(.19 - .1 * portrait, -.088 + .012 * Math.sin(t * 2.4), -.43 - .12 * portrait), up);
    R.x += (.20 + .8 * portrait + .08 * over - R.x) * up;
    R.y += (1.22 - .75 * portrait - .12 * over - R.y) * up;
    R.z += (.22 - 1.32 * over - R.z) * up;
    return up;
  }

  /** Yaw, then pitch, then roll, like every rotation in this view. */
  function turned(out) {
    const a = Math.cos(R.x / 2), b = Math.cos(R.y / 2), c = Math.cos(R.z / 2), d = Math.sin(R.x / 2), e = Math.sin(R.y / 2), f = Math.sin(R.z / 2);
    wrung[0] = d * b * c + a * e * f; wrung[1] = a * e * c - d * b * f; wrung[2] = a * b * f - d * e * c; wrung[3] = a * b * c + d * e * f;
    return out.fromArray(wrung);
  }
  // Three steps of every frame on their own. They take objects only, so a number is never boxed on the way in.
  function illuminate(view, world) {
    // The gun stays readable in shade: a soft key from behind the shoulder and a warm edge.
    sun.intensity = .2 + 3.4 * s.shade;
    sun.target.position.set(.02, -.12, -.42).applyQuaternion(root.quaternion);
    sun.position.copy(world.sunDir).multiplyScalar(1.5).add(sun.target.position);
    fill.position.set(-.7, .9, 1).applyQuaternion(root.quaternion);
    rim.position.set(.9, .5, -.5).applyQuaternion(root.quaternion);
    fill.intensity = 1.5 + .6 * (1 - view.indoor);
    rim.color.r = 1;
    rim.color.g = .85 + .05 * s.shade;
    rim.color.b = .68 + .08 * s.shade;
    rim.intensity = 1.1 + .4 * s.shade;
    scene.environmentIntensity = (.58 + .32 * (1 - view.indoor)) * (.78 + .22 * s.shade);
  }
  /** Puts the gun at P and R. Sighted it turns around the optic, so the sight never leaves the middle. */
  function mount() {
    const { lock } = s;
    gp.copy(P); turned(gq);
    if (lock) {
      a.fromArray(gun.sight).applyQuaternion(gq);
      gp.x += (-a.x - gp.x) * lock; gp.y += (-a.y - gp.y) * lock;
    }
    gun.root.position.copy(gp); gun.root.quaternion.copy(gq);
    if (gun.lens) gun.lens.material.uniforms.uEye.value.copy(gp).negate().applyQuaternion(inv.copy(gq).invert()).sub(gun.lens.position);
  }
  /** Where the muzzle and the port are, in the view and in the world's directions. Leaves the muzzle in a. */
  function openings() {
    at(a, gun.muzzle); flash.position.copy(a); flash.quaternion.copy(gq);
    muzzleW.copy(a).applyQuaternion(root.quaternion); ejectW.copy(at(b, gun.eject)).applyQuaternion(root.quaternion);
    const glare = rig.uFlash.value; glare.x = muzzleW.x; glare.y = muzzleW.y; glare.z = muzzleW.z;
  }
  /** Muzzle, flash, brass, smoke and laser. */
  function discharge(view, arm, id, pistol) {
    openings();
    // Brass leaves when the action opens. A scoped view has no gun to throw it from.
    if (s.spent && s.shot >= (RELEASE[arm.action] ?? 0)) {
      if (!(gun.scoped && view.ads > .93)) {
        worldQ.copy(root.quaternion).multiply(gq);
        for (; s.spent; s.spent--) {
          // Sighted, the port is a hand from the eye: the case goes forward and stays small.
          fling.x = 1.15 + Math.random() * .5; fling.y = 1.12 + Math.random() * .4; fling.z = .12 + Math.random() * .22 - .75 * s.ads; fling.applyQuaternion(root.quaternion);
          cases.eject(ejectW, fling, worldQ, (arm.action === "pump" || id === "gale12" ? 1.7 : pistol ? .72 : 1) * (1 - .3 * s.ads));
        }
      }
      s.spent = 0;
    }
    if (s.smoke > 0 && s.shot > .1 && !(view.ads > .2 || view.reload > 0 || view.swap > 0)) {
      const age = 1 - s.smoke / SMOKE, heat = wisp.material.uniforms.heat.value;
      wisp.visible = true; wisp.position.copy(a); heat.x = age; heat.y = ease(age / .12) * (1 - ease((age - .35) / .65)) * (1 - view.ads * 5);
    }
    const life = s.shot < .045 && !s.quiet ? 1 - s.shot / .045 : 0; flash.visible = life > 0; if (life) { flame.uniforms.a.value = life; flame.uniforms.s.value = s.seed; flash.scale.setScalar(arm.flash * (.8 + life * .35)); }
    rig.uFlash.value.w = life * 7;
    beam.visible = Boolean(gun.beam) && s.low < .3 && view.swap < .4; if (beam.visible) { beam.position.copy(at(a, gun.beam)); beam.quaternion.copy(gq); }
    gun.root.visible = !view.knife && !(gun.scoped && view.ads > .93); hands.show(view.knife || gun.root.visible);
  }
  const at = (out, p) => out.fromArray(p).applyQuaternion(gq).add(gp);
  const reach = (o, w, by) => left.flex(-22 * 4 * w * (1 - w)).mix(o, w, by);
  /** The solved grips of the gun in hand, looked up once per gun: the lookup builds a name. */
  const gripOf = (arm, id, key) => solved[key] ??= hands.grip(arm, id, key);

  return {
    scene, camera, rig, root, equip, guns, wear: hands.wear,
    get gun() { return gun; },
    /** The mounted katana, or null while the knife is in use. */
    get katana() { return steel; },
    team(team, ffa) { hands.team(tintOf(team, ffa).tint); },
    get inspecting() { return inspectLeft>0; },
    inspect(p,cmd) {
      if (!p?.alive || p.knife && !steel || p.ride || p.firing || p.reloading || p.ads || p.sprint || p.swap ||
          p.throwing || p.melee || p.mantle || cmd.slot>=0 || (cmd.buttons & interrupt)) inspectLeft=0;
      else if (cmd.inspect && !inspectLeft) inspectLeft=2.6;
    },
    fire(quiet) { inspectLeft=0; if (!gun) return;
      // Shots a third of a second apart keep heating the barrel. Slow guns never get there.
      s.burst = s.shot < .32 ? s.burst + 1 : 1; if (s.burst >= HOT && gun.id !== "kestrel77") s.smoke = SMOKE;
      if (!CASELESS.has(gun.id)) s.spent++;
      s.cant = 0; const k = gun.arm.kick, j = s.ads * .45, punch = PUNCH + (1 - PUNCH) * s.ads; back.v += k[0] * 34 * (1 - j) * punch; climb.v += k[1] * 26 * (1 - j * 1.35) * punch; s.seed = Math.random() * 6.28; roll.v += (Math.random() - .5) * k[2] * 3.2 * punch; side.v += (Math.random() - .5) * .22 * punch; s.shot = 0; s.quiet = quiet; if (gun.parts.drum) s.turn++; },
    land(drop) { dip.v -= Math.min(1.9, Math.sqrt(drop)*.76)*PUNCH; },
    jump() { dip.v += .35*PUNCH; },
    /**
     * World positions of the muzzle and of spent brass, projected into the world camera's field of view.
     * The case that leaves the port is drawn here. The world's own, which lands on the floor,
     * takes over past the right edge of the frame, so one shot never shows two.
     */
    point(which, out, world) { out.copy(which === "eject" ? ejectW : muzzleW).applyQuaternion(inv.copy(root.quaternion).invert()); if (which === "eject") out.x += .3 + Math.max(0, -out.z) * world.aspect * .6; const k = Math.tan(world.fov * Math.PI / 360) / Math.tan(camera.fov * Math.PI / 360); out.x *= k; out.y *= k; return out.applyQuaternion(root.quaternion).add(world.position); },
    /** v: {gun, ads, sprint, speed, grounded, crouch, slide, swap, reload, empty, shell, throwing, melee, mantle, blocked, lookX, lookY, shade, indoor, visible, mag, wait} */
    update(dt, view, world) {
      const blade = Boolean(view.knife);
      if (!view.visible || view.gun!==held || blade !== s.knife || blade && !steel || view.ads || view.reload || view.sprint || view.swap) inspectLeft=0;
      s.knife = blade;
      trail.visible = false; if (steel) steel.visible = false;
      const id = view.gun; if (held !== id) { if (gun) gun.root.visible = false; gun = guns.get(id) ?? null; held = id; for (const key in solved) solved[key] = null; s.shot = 9; s.spent = s.burst = s.smoke = 0; }
      scene.visible = Boolean(gun) && view.visible; if (!scene.visible) { if (cases.mesh.visible) cases.clear(); s.spent = s.smoke = 0; wisp.visible = false; return; }
      frame.dt = dt; if (cases.mesh.visible) cases.step(dt); wisp.visible = false; s.smoke = Math.max(0, s.smoke - (s.shot > .1 ? dt : 0));
      // Everything down to the hands runs on every frame, so it writes plain fields and allocates nothing.
      gun.root.visible = true; camera.quaternion.copy(world.quaternion); root.quaternion.copy(world.quaternion);
      // Motion off means a still weapon: no sway, no breath, no bob and no cant. Only the shot itself moves it.
      const motion = view.motion === undefined ? 1 : +view.motion, free = 1 - (s.ads = (1 - (1 + AIM * view.ads) * Math.exp(-AIM * view.ads)) / AIM_END), ads = s.ads;
      s.sprint += ((view.reload > 0 ? 0 : view.sprint) - s.sprint) * (1 - Math.exp(-dt * (view.reload > 0 ? 26 : 13)));
      s.crouch += ((view.crouch ? 1 : 0) - s.crouch) * (1 - Math.exp(-dt * 10));
      s.blocked += (view.blocked - s.blocked) * (1 - Math.exp(-dt * 14));
      s.shade += (view.shade - s.shade) * (1 - Math.exp(-dt * 9));
      s.low += ((view.throwing > 0 ? 1 : view.mantle > 0 ? (1 - view.ads) * Math.min(1, Math.max(0, (s.shot - .08) * 7)) : 0) - s.low) * (1 - Math.exp(-dt * 22));
      // A slide rolls the gun over and lets it drop, then snaps it upright. It leaves faster than it came.
      slip.to = view.slide > 0 ? 1 : 0; slip.w = view.slide > 0 ? 15 : 21; slip.run();
      if (!slip.to && Math.abs(slip.x) < 2e-4) slip.x = slip.v = 0;
      s.slide = Math.min(1, Math.max(0, slip.x)); s.tilt = s.slide * motion;
      const arm = armOf(id), pistol = isPistol(id) ? 1 : 0; s.shot += dt;
      // The sprint carry. It swings up with some weight and is gone within a few frames of wanting to shoot.
      const carry = view.sprint > .15 && s.shot > .22 && !(view.ads > 0 || view.reload > 0 || view.melee > 0 || view.throwing > 0 || view.mantle > 0 || view.slide > 0);
      s.cant += ((carry ? view.sprint : 0) - s.cant) * (1 - Math.exp(-dt * (carry ? 9.5 : 42))); if (s.cant < .0005) s.cant = 0;
      const sp = (view.knife ? s.sprint : s.cant) * free; s.load += ((view.reload > 0 && view.shell ? 1 : 0) - s.load) * (1 - Math.exp(-dt * 13));
      // Keep the receiver and the throwing hand in a portrait viewport. The
      // sighted camera and its eye relief stay identical on every screen.
      const portrait = Math.min(1, Math.max(0, (1 - world.aspect) / .55)), fov = 56 + 18 * portrait * free - 14 * ads * (gun.scoped ? .4 : 1);
      if (camera.fov !== fov || camera.aspect !== world.aspect) { camera.fov = fov; camera.aspect = world.aspect; camera.updateProjectionMatrix(); }
      illuminate(view, world);
      // Sighted, the recoil springs are stiffer still: the sights are back before the next round.
      for (let i = 0; i < recoil.length; i++) { const r = recoil[i]; r.to = 0; r.w = r.soft * Math.sqrt(1 + .7 * ads); r.run(); }
      // Walk cycle, breathing and drag behind the view.
      s.step += dt * (view.grounded && view.slide <= 0 ? Math.min(view.speed, 9) : 0) * (view.sprint > .5 ? 1.36 : 1.7);
      const w = motion * Math.min(1, Math.max(0, view.speed / 5.6)) * (view.grounded ? 1 : .2) * (1 - s.slide), steady = 1 - ads * .86, t = view.time;
      const bx = Math.sin(s.step) * .0105 * w * steady, by = (Math.sin(s.step * 2) - .68) * .0068 * w * steady + Math.sin(t * 1.3) * .0016 * motion * (1 - w * .6) * (1 - ads * .55);
      // The gun has mass: it trails a turn of the head and then catches up. A flick runs into a soft limit
      // rather than a stop, and the shoulder takes four fifths of it once the sights are up.
      const flickX = view.lookX * 2.6 * motion, flickY = view.lookY * 2.6 * motion, hush = 1 - ads * (1 - SIGHTED);
      swayX.to = flickX / (1 + Math.abs(flickX) / TRAIL); swayX.run(); swayY.to = flickY / (1 + Math.abs(flickY) / TRAIL); swayY.run();
      const sx = swayX.x * hush, sy = swayY.x * hush;
      seat.to = ads; seat.run(); dip.to = view.grounded ? 0 : .012; dip.run(); lean.to = Math.min(.06, Math.max(-.06, view.strafe * .05)); lean.run();
      const rb = back.x, rc = climb.x, rr = roll.x, rs = side.x, settle = motion * (seat.x - ads), dp = motion * dip.x, ln = motion * lean.x * (1 - ads * .8);
      // With the katana mounted, a quick melee draws it into the right hand too.
      const quick = Boolean(steel) && !view.knife && view.melee > 0;
      if ((view.knife || quick) && !view.throwing && !view.mantle) {
        gun.root.visible = flash.visible = beam.visible = grenade.visible = shell.visible = round40.visible = false;
        smoke.visible=stun.visible=false;
        rig.uFlash.value.w=0;
        hands.show(true); knife.visible=true;
        const draw=ease(view.swap), f=view.melee>0?1-view.melee:0;
        const wind=bump(f,0,.12,.14,.32), cut=bump(f,.14,.43,.51,1), reach=Math.sin(Math.PI*cut);
        const bob=bx*(1+1.6*sp), lift=by*(1+sp)+dp-sy*.14-.012*s.crouch;
        P.set(.19+bob+sx*.18+.06*wind-.36*cut-.04*s.tilt,
          -.145+lift-.23*draw+.105*wind+.072*reach-.045*cut-.02*sp-SLIDE_DROP*s.tilt,
          -.38+.09*draw-.16*reach-.04*cut+.028*motion*Math.cos(s.step)*sp);
        R.set(.35-sy-.93*draw+.38*wind-.56*cut,
          .57-sx+.23*sp-.55*wind+.68*reach-.32*cut,
          -.32-ln+.42*s.tilt+.24*draw-.48*wind+1.25*cut+bob*3);
        let shown = 0;
        if (steel) { shown = brandish(dt, view, f, portrait, bob, lift, sx, sy); if (quick) s.stow = 1; }
        right.set(wrist).carry(P,turned(q));
        right.write(elbow.set(.31-.18*cut,-.43,.14));
        right.bear(knife,grip);
        if (steel) {
          knife.visible = false; steel.visible = true; steel.userData.pulse(view.time, motion);
          steel.quaternion.copy(knife.quaternion); steel.scale.copy(knife.scale);
          steel.position.copy(TSUKA).multiply(knife.scale).applyQuaternion(knife.quaternion).add(knife.position);
          if (f && !inspectLeft) smear(f, P);
        }
        left.set(hover(guard,SHAPES.open,-.2-bob+sx*.13-.08*shown,-.16+lift-.09*draw-.12*cut-.2*shown,
          -.44-.03*sp+.06*cut)).flex(13+sp*7);
        left.write(elbow.set(-.32,-.42,.13));
        return;
      }
      hip.fromArray(arm.hip);
      hip.x *= 1 - .47 * portrait;
      aim.x = -gun.sight[0]; aim.y = -gun.sight[1]; aim.z = -gun.sight[2] - gun.relief; P.x = hip.x + (aim.x - hip.x) * ads; P.y = hip.y + (aim.y - hip.y) * ads; P.z = hip.z + (aim.z - hip.z) * ads;
      const arc = 4 * ads * free;
      P.y += .009 * arc; P.z += .015 * arc;
      R.x = rc * .85 - sy * .5; R.y = -sx * .7; R.z = rr * .35 - ln + sx * .3 + .048 * arc;
      P.x += bx + sx * .10 + rs * .10 * free; P.y += by + dp * free - sy * .07 - rc * .02 * free - s.crouch * .006 * free; P.z += rb * (.75 + .25 * free) + Math.cos(s.step * 2) * .002 * w;
      // The stock beds into the shoulder a moment after the sight arrives. Along the
      // bore and around it only, so the reticle never leaves the middle.
      P.z += .05 * settle; R.z += .16 * settle;
      // Poses that take the gun off target.
      // Sprinting: a high ready across the chest, muzzle up and inboard, the sights rolled
      // towards the face. Weight drops on each footfall and rolls from hip to hip.
      if (sp > .001) {
        const beat = motion * Math.sin(s.step), fall = motion * Math.abs(Math.cos(s.step)), nod = motion * Math.cos(s.step * 2);
        P.x += ((pistol ? -.035 : -.055) * (1 - .4 * portrait) + .017 * beat) * sp; P.y += ((pistol ? -.022 : -.052) - .017 * fall) * sp; P.z += ((pistol ? .03 : -.05) + .008 * nod) * sp;
        R.x += ((pistol ? .62 : .46) + .035 * nod) * sp; R.y += ((pistol ? .34 : .58) + .05 * beat) * sp; R.z += ((pistol ? .22 : .40) + .07 * beat) * sp;
      }
      if (s.tilt) { const k = s.tilt * free; P.x -= .03 * k; P.y -= SLIDE_DROP * k; R.z += SLIDE_ROLL * k; R.y += .10 * k; }
      // Against a wall the gun drops to a low ready. Aiming or firing brings it back up.
      const wall = s.blocked * free * Math.min(1, Math.max(0, (s.shot - .25) * 4)); if (wall > .001) { P.y -= .055 * wall; P.x -= .02 * wall; R.x -= (pistol ? .30 : .26) * wall; R.y += .38 * wall; R.z += .14 * wall; }
      // The gun comes back up after a katana slash.
      if (s.stow > .001) { s.stow *= Math.exp(-dt * 13); P.y -= .22 * s.stow; R.x -= .6 * s.stow; R.z += .3 * s.stow; }
      const swap = Math.min(1, Math.max(0, view.swap)); if (swap > 0) { const k = ease(swap); const arc = Math.sin(swap*Math.PI); P.y -= .26 * k; P.x += .03 * k + .042 * arc; P.z += .065 * arc; R.y -= .24 * arc; R.x -= .85 * k; R.z += .42 * k; }
      // Retain a firing grip while sighted. Only the free hand reaches the ledge.
      const low = s.low * (view.throwing > 0 ? 1 : free * Math.min(1, Math.max(0, (s.shot - .04) * 8)));
      P.y -= .34 * low; R.x -= .75 * low; P.z += .06 * low;
      const mel = view.melee > 0 ? 1 - view.melee : 0; if (mel) { const k = bump(mel, 0, .16, .62, 1); P.x += .07 * k; P.y -= .10 * k; P.z += .06 * k; R.y -= .35 * k; R.z -= .5 * k; }
      // Reload: k runs 0..1. The left hand takes the magazine out, fetches a new one and seats it.
      const k = view.reload, mag = gun.parts.mag, bolt = gun.parts.bolt, slide = gun.parts.slide; let off = 0, handMag = 0, handBolt = 0, pump = 0;
      for (const n in gun.rest) if (n !== "native") gun.parts[n].position.copy(gun.rest[n]);
      if (bolt) bolt.rotation.set(0, 0, 0);
      if (s.load > .001) { P.y += .012 * s.load; R.z += .42 * s.load; R.x += .18 * s.load + (view.shell ? bump(k, .42, .54, .58, .8) * .035 : 0); P.x -= .03 * s.load; }
      if (k > 0 && !view.shell) {
        const out = bump(k, .02, .16, .78, .97), late = view.empty ? bump(k, .74, .82, .88, .95) : 0; P.y += (.03 - .015 * late) * out; P.x -= .035 * out; P.z += .02 * out; P.z -= .13 * late; P.x += .02 * late; R.x += (.30 - .16 * late) * out; R.z += (pistol ? .32 : -.38) * out; R.y += (pistol ? .12 : .20) * out; R.x += Math.sin(clamp((k - .60) / .08) * Math.PI) * .07; P.y += Math.sin(clamp((k - .60) / .08) * Math.PI) * .008;
        off = ease((k - .20) / .16) * (1 - ease((k - .48) / .15)); handMag = bump(k, .07, .18, view.empty ? .68 : .74, view.empty ? .78 : .92); handBolt = late;
        if (mag) { mag.position.y += .006 * bump(k,.608,.636,.65,.695) - off * .30; mag.position.x -= off * .05; mag.position.z += off * .06; mag.visible = off < .97; }
        const pull = view.empty ? bump(k, .80, .855, .87, .90) : 0; if (bolt && arm.action !== "bolt") bolt.position.z += pull * .055; if (slide) slide.position.z += view.empty && k < .84 ? .028 : 0;
        if (arm.action === "bolt" && bolt) { const z = view.empty ? bump(k, .72, .80, .86, .93) : 0; bolt.rotation.z = z * 1.0; bolt.position.z += ease((z - .4) / .6) * .075; handBolt = 0; }
      } else if (mag) mag.visible = true;
      if (!(k > 0) && slide) slide.position.z += view.mag === 0 ? .028 : Math.max(0, .03 - s.shot * .5);
      if (!(k > 0) && bolt && arm.action === "auto") bolt.position.z += Math.max(0, .035 - s.shot * .75);
      if (arm.action === "pump" && bolt && s.shot < .72 && !(k > 0)) { pump = bump(s.shot, .20, .33, .38, .52); bolt.position.z += pump * .085; R.x += pump * .06; R.z -= pump * .05; P.y -= pump * .008; }
      let work = 0; if (arm.action === "bolt" && bolt && s.shot < 1.1 && !(k > 0) && view.mag > 0) { work = bump(s.shot, .28, .42, .78, .94); const pull = bump(s.shot, .42, .54, .58, .72); bolt.rotation.z = work * 1.0; bolt.position.z += pull * .075; R.z += work * .16 * (1 - ads * .4); P.y -= work * .010; }

      const drum = gun.parts.drum;
      if (drum) {
        // The drum swings out of the frame to be fed, and turns to the next chamber
        // after every shot and every round. The chambers show what is really left.
        const feeding = s.load > .5 && view.shell; let top;
        if (feeding) s.fed += (view.mag + ease((k - .60) / .16) * (k > .02 ? 1 : 0) - s.fed) * (1 - Math.exp(-dt * 26));
        s.drum += (s.turn - s.drum) * (1 - Math.exp(-dt * (s.shot < .16 ? 0 : 15)));
        if (s.shot > 5 && s.turn > 900) { s.turn -= 900; s.drum -= 900; }
        drum.position.x -= .062 * s.load; drum.position.y -= .026 * s.load;
        const angle = -(s.drum + s.fed) * Math.PI * 2 / CHAMBERS; if (drum.rotation.z !== angle) drum.rotation.z = angle; top = s.turn + Math.round(s.fed);
        const count = Math.max(0, view.mag) + (feeding && k > .55 ? 1 : 0);
        for (let i = 0; i < CHAMBERS; i++) { const r = gun.rounds[i]; if (r) r.visible = (((feeding ? top - 1 - i : i - top) % CHAMBERS) + CHAMBERS) % CHAMBERS < count; }
      }
      // The source clips drive wrist roll and lift. Apply the offsets
      // before solving both hands so the fingers stay on the weapon.
      if (k > 0) {
        const clip = armMotion[arm.action === "bolt" ? "sniper" : arm.action === "pump" || drum ? "shotgun" : pistol ? "pistol" : "smg"];
        const support = armAngle(clip[0], k), wrist = armAngle(clip[1], k);
        R.z += .16*wrist - .079*support;
        R.x += .11*wrist;
        P.y += .018*support;
        P.z += .032*wrist;
      }
      // Lift at the grip, roll across the receiver, then ease back to low ready.
      // Both hands follow this transform through their normal grip solver.
      if (inspectLeft) {
        inspectLeft=inspectLeft>dt+1e-8?inspectLeft-dt:0;
        const t=2.6-inspectLeft, lift=bump(t,0,.48,2.08,2.6), roll=ease((t-.82)/.88);
        R.y+=lift*(1.25-.68*roll)*(1-.56*portrait);
        R.x+=lift*(.23-.13*roll+.16*portrait);
        R.z+=lift*(.45+.055*Math.sin(t*4)-1.22*roll);
        // Fit the muzzle and stock between the side planes, backing up only
        // when a lateral shift alone cannot frame both ends.
        turned(q);
        a.fromArray(gun.muzzle).applyQuaternion(q);
        b.set(0,.05+.04*roll,gun.stock).applyQuaternion(q);
        const f=.92/camera.projectionMatrix.elements[0], depth=(pistol?.31:.49)+portrait*.09+.09*roll;
        const lo=.025-a.x-f*(depth-a.z), hi=f*(depth-b.z)-b.x-.06;
        const x=lo>hi?(lo+hi)/2:clamp((.078-.105*roll)*(1-portrait*.6),lo,hi);
        P.lerp(a.set(x,(pistol?-.02:arm.hold==="bullpup"?-.04:-.10)+by+.045*roll,-depth-Math.max(0,lo-hi)/(2*f)),lift);
      }
      // Rotate around the optic at eye relief. Camera recoil still moves the
      // aim point, but sway, breathing and hand springs cannot displace it.
      const near = (k || swap || mel || view.throwing || view.mantle) ? 0 : Math.min(1, Math.max(0, (ads - .55) / .45)), lock = near * near * (3 - 2 * near);
      R.x *= 1 - lock; R.y *= 1 - lock;
      s.lock = lock; mount();
      // Hands start on their solved grips, in gun space.
      const rail = gun.build.underbarrel, support = rail === "foregrip" || rail === "angled" ? rail : "none", busy = Math.min(1, Math.max(0, sp, wall, low, k > 0 ? bump(k, 0, .08, .92, 1) : 0, s.load));
      b.copy(right.set(gripOf(arm, id, "right")).p).add(hip);
      right.trigger(-Math.round(15 * busy) | 0, -Math.round(24 * busy) | 0); if (s.shot < .09) right.trigger(1.5, 9 * (1 - s.shot / .09));
      const lift = arm.action === "bolt" ? work || (k > .7 && view.empty ? bump(k, .70, .78, .88, .97) : 0) : 0;
      if (lift) { shift.copy(KNOB).applyQuaternion(bolt.quaternion).sub(KNOB).add(bolt.position).sub(gun.rest.bolt); right.flex(-26 * 4 * lift * (1 - lift)).mix(hands.grip(arm, id, "bolt"), lift, shift); right.q.premultiply(turn.setFromAxisAngle(Z, bolt.rotation.z * .45 * lift)); }
      right.carry(gp, gq); c.copy(right.p).sub(b);
      elbow.x = (pistol ? .23 : .30) + c.x * .42; elbow.y = (pistol ? -.38 : -.46) + c.y * .42 + .05 * sp - .22 * ads * pistol; elbow.z = (pistol ? .38 : .22) + c.z * .42; const elbowR = tl.copy(elbow);
      b.copy(left.set(gripOf(arm, id, support)).p).add(hip); if (pump) left.p.z += pump * .085;
      if (handMag > .001 && mag) reach(hands.grip(arm, id, "mag"), handMag, shift.copy(mag.position).sub(gun.rest.mag));
      if (handBolt > .001) { const o = slide ?? bolt; if (o) reach(slide ? hands.grip(arm, id, "rack") : tap(id, gun.rest.bolt), handBolt, shift.copy(o.position).sub(gun.rest[slide ? "slide" : "bolt"])); }
      stun.visible = smoke.visible = grenade.visible = knife.visible = shell.visible = round40.visible = false;
      const frag = view.utility === "flash" ? stun : view.utility === "smoke" ? smoke : grenade, loose = gun.parts.drum ? round40 : shell;
      if (view.throwing > 0) frag.userData.blink(view.time);
      // Shells come up from the belt one at a time and are thumbed into the tube.
      if (s.load > .001) { const up = view.shell ? ease(k / .40) * (1 - ease((k - .68) / .30)) : 0, push = bump(k, .42, .54, .60, .72); left.mix(hands.tools.shell, s.load, gun.parts.drum ? shift.set(-.075, .030 - .20 * (1 - up) + .006 * push, .010 + .04 * (1 - up) - .055 * push) : shift.set(0, .006 - .20 * (1 - up) + .012 * push, -.075 + .05 * (1 - up) - .03 * push)); loose.visible = view.shell && k > .02 && k < .56; }
      left.carry(gp, gq); let raise = 0;
      // Off-hand work that leaves the gun: frag, knife and ledges.
      if (view.throwing > 0) {
        const f = 1 - view.throwing, wind = ease(f / .34), go = ease((f - .42) / .16), rest = ease((f - .66) / .34), gone = ease((f - .44) / .08);
        const x = -.24 + .06 * wind + .16 * go + .115 * portrait * (1 - go);
        const y = -.36 + (.29 + .043 * portrait * (1 - go)) * wind + .053 * Math.sin(go*Math.PI) - .5 * rest;
        left.mix(hover(REACH.throw, hands.tools.frag.a, x, y, -.50 + .06 * wind - .24 * go), ease(f * 9) * (1 - ease((f - .86) / .14))).fingers(SHAPES.open, gone);
        frag.visible = f < .48; raise = .14;
      }
      else if (mel && !view.knife) { const f = mel, x = ease((f - .08) / .22), out = ease((f - .5) / .5); left.mix(hover(REACH.stab, hands.tools.knife.a, -.27 + .40 * x, -.12 + .08 * Math.sin(Math.PI*x) - .03*x - .32 * out, -.42 - .14 * Math.sin(clamp(f / .55) * Math.PI)), ease(f * 12) * (1 - ease((f - .84) / .16))); left.q.premultiply(turn.setFromAxisAngle(Z, .55 - x * .95)); knife.visible = f < .86; raise = .10; }
      else if (view.mantle > 0) {
        const f = clamp(1 - view.mantle), down = ease((f - .1) / .75), hold = ease(clamp(Math.min(f, 1 - f) * 9));
        left.mix(hover(REACH.ledgeL, SHAPES.ledge, -.19, .02 - .34 * down, -.44 + .1 * down), hold); right.mix(hover(REACH.ledgeR, SHAPES.ledge, .19, .02 - .34 * down, -.44 + .1 * down, -1), hold * low);
      }
      elbow.copy(left.p).sub(b).multiplyScalar(.36); elbow.x -= pistol ? .25 : .30; elbow.y += (pistol ? -.40 : -.50) + raise - .22 * ads * pistol; elbow.z += pistol ? .34 : .18; left.write(elbow); right.write(elbowR);
      if (frag.visible) left.bear(frag, hands.tools.frag); if (knife.visible) left.bear(knife, hands.tools.knife); if (loose.visible) left.bear(loose, hands.tools.shell);
      discharge(view, arm, id, pistol);
    },
    dispose() { disposed = true; steel?.userData.dispose(); steel = null; guns.forEach(g => g.dispose()); hands.dispose(); own.forEach(m => m.dispose()); card.dispose(); flame.dispose(); beam.geometry.dispose(); beam.material.dispose(); },
  };
}
