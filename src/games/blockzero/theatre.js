// Everything a viewer sees of a match: map, operators, first-person gun, effects
// and the camera. The simulation runs in ticks; the theatre draws between them.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createCivilians } from "./civilians.js";
import { vehicleView } from "./vehicle-mesh.js";
import { createChase, Smooth } from "./chase.js";
import { SLIDE_TIME } from "./movement.js";
import { eyeOf, STAND, SLIDE, GRAVITY } from "./sim.js";
import { FRAG, MELEE, WEAPONS } from "./weapons.js";
import { createWorldView, lightRig } from "./world.js";
import { botLook } from "../../../worker/fps-protocol.js";
import { createOperators, LOOKS } from "./operators.js";
import { createViewmodel } from "./viewmodel.js";
import { createEffects } from "./effects.js";
import { createWeather } from "./weather.js";
import { createPost } from "./post.js";

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export { Smooth };
// Fields kept from the last tick, in this order. Timers that restart are not blended.
const X = 0, H = 1, Z = 2, VX = 3, VZ = 4, PITCH = 5, HEIGHT = 6, ADS = 7, SPRINT = 8, SPEED = 9, KP = 10, KY = 11, REACT = 12, RELOAD = 13, SWAP = 14, THROWING = 15, MELEED = 16, MANTLE = 17, SLID = 18, YAW = 19, FIELDS = 20;
const timer = (old, now, alpha) => now > old ? now : old + (now - old) * alpha, noFit = {};
/** What is drawn of a combatant. Every field exists from the start, as a number that can hold a fraction, so that writing it each frame allocates nothing. */
const figure = (id, look, team) => ({ id, look, team, fit: noFit, gun: "", camo: undefined, alive: false, grounded: false, crouch: false, chute: false, empty: false, shell: false, shield: 0, hp: 0,
  x: .1, y: .1, z: .1, vx: .1, vz: .1, pitch: .1, height: .1, ads: .1, sprint: .1, speed: .1, kp: .1, ky: .1, react: .1, reload: .1, swap: .1, throwing: .1, melee: .1, mantle: .1, slide: .1, yaw: .1, climb: .1, wall: 0, blocked: 0 });

/** Horizontal field of view at 16:9 to the vertical one three.js wants. */
export const verticalFov = (degrees, aspect) => {
  const t = Math.tan(degrees * Math.PI / 360);
  return Math.atan(Math.min(t * 9 / 16, t * 1.12 / Math.max(.4, aspect))) * 360 / Math.PI * (aspect < 1 ? 1.18 : 1);
};

// Four batches for the entire field. The lid's local origin is the rear
// hinge. Lines and fabric share one double-sided, self-lit canopy batch.
export function supplyView(scene,environment=null) {
  const steel=0x546777, carbon=0x101923, slate=0x2c3c4c, brass=0xec9820;
  const mint=[.04,3.8,1.75], gold=[3,1.45,.06], ice=[.18,3.3,5];
  const alloy=new THREE.MeshStandardMaterial({vertexColors:true,envMap:environment,metalness:.5,roughness:.42});
  const light=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  const parts=[], batches=[];
  function paint(g,color) {
    const c=Array.isArray(color)?new THREE.Color(...color):new THREE.Color(color);
    const a=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for (let i=0;i<a.count;i++) a.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute("color",a);
    parts.push(g);
  }
  function box(c,x,y,z,w,h,d,tilt=0) {
    paint(new THREE.BoxGeometry(w,h,d).rotateZ(tilt).translate(x,y,z),c);
  }
  function batch(material) {
    const mesh=new THREE.InstancedMesh(mergeGeometries(parts),material,3);
    for (const g of parts) g.dispose();
    parts.length=mesh.count=0;
    mesh.visible=mesh.frustumCulled=mesh.matrixAutoUpdate=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batches.push(mesh); scene.add(mesh);
    return mesh;
  }
  box(carbon,0,.47,0,1.98,.82,1.26);
  box(steel,0,.15,0,2.06,.08,1.34);
  box(slate,0,.82,0,2.05,.09,1.34);
  // Recessed side armour, tie-downs, vents and a central release catch.
  for (const s of [-1,1]) {
    box(slate,0,.47,s*.64,1.83,.49,.06);
    box(carbon,0,.53,s*.69,.5,.48,.08);
    box(steel,0,.74,s*.73,.41,.06,.06);
    box(brass,0,.32,s*.73,.38,.05,.05);
    box(slate,s*1,.48,0,.1,.48,.94);
    for (let i=0;i<5;i++) box(carbon,s*1.055,.32+i*.08,0,.03,.042,.58);
    for (const t of [-1,1]) {
      box(carbon,t*.91,.46,s*.57,.29,.9,.28);
      box(steel,t*.91,.46,s*.57,.2,.7,.305);
      box(brass,t*.91,.71,s*.57,.16,.16,.33);
      box(carbon,t*.49,.49,s*.67,.105,.64,.09);
      for (let i=0;i<3;i++) box(brass,t*(.58+i*.067),.55,s*.676,.032,.18,.024,-t*.44);
    }
    // Spare cells inside the open case.
    for (let i=-2;i<=2;i++) box(i?steel:brass,i*.32,.94,s*.31,.25,.13,.46);
  }
  const base=batch(alloy);
  for (const s of [-1,1]) {
    box(mint,0,.52,s*.74,.28,.075,.03);
    box(mint,0,.52,s*.74,.075,.28,.035);
    box(mint,s*1.04,.822,0,.04,.05,.96);
    box(gold,s*1.04,.155,0,.04,.045,.96);
    box(mint,0,.89,s*.565,1.65,.05,.055);
    for (const t of [-1,1]) {
      box(mint,t*.54,.823,s*.686,.49,.05,.04);
      box(gold,t*.54,.155,s*.686,.48,.04,.04);
      box(mint,t*.91,.47,s*.732,.044,.29,.03);
    }
  }
  const lamps=batch(light);
  box(carbon,0,.12,.66,2.09,.205,1.35);
  box(slate,0,.23,.66,1.88,.05,1.22);
  box(steel,0,.014,.66,1.78,.035,1.12);
  box(carbon,0,-.01,.66,1.55,.025,.91);
  for (const s of [-1,1]) {
    box(steel,s*.91,.15,.66,.25,.24,1.4);
    box(brass,s*.91,.16,.66,.135,.25,1.42);
    box(carbon,s*.49,.15,.66,.102,.25,1.4);
    box(brass,0,.27,.66+s*.14,.34,.02,.095);
    box(brass,s*.37,-.035,.66,.52,.02,.08);
  }
  box(brass,0,.27,.66,.095,.025,.46);
  const lid=batch(alloy);
  const span=TAU/16, up=new THREE.Vector3(0,1,0);
  for (let i=0;i<16;i++) {
    const a=i*span, color=i%4===0?0x0b4265:i%2?[.015,.77,1.24]:[.02,1.62,2.24];
    // Stitched radial panels with a vent at the crown and a luminous skirt.
    for (const [lo,hi,c] of [[.08,.22,ice],[.22,1.26,color],[1.26,1.38,0x0b395b],[1.38,1.45,ice]]) {
      paint(new THREE.SphereGeometry(1,4,5,a,span-.009,lo,hi-lo).scale(3.85,2.45,3.85).translate(0,5,0),c);
    }
    const foot=new THREE.Vector3(-Math.cos(a)*.92,1,Math.sin(a)*.62);
    const line=new THREE.Vector3(-Math.cos(a)*3.81,5.31,Math.sin(a)*3.81).sub(foot);
    const center=foot.addScaledVector(line,.5);
    paint(new THREE.CylinderGeometry(.016,.022,line.length(),4)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,line.normalize()))
      .translate(center.x,center.y,center.z),i%2?ice:0x143042);
  }
  const canopy=batch(light), body=new THREE.Matrix4(), hinge=new THREE.Matrix4(), turn=new THREE.Matrix4();
  function update(drops) {
    let chutes=0;
    for (let i=0;i<drops.length;i++) {
      const d=drops[i], falling=d.state==="falling";
      const sway=falling?Math.min(1,d.y-d.groundY)*Math.sin(d.age*2.45)*.052:0;
      body.makeRotationZ(sway).setPosition(d.x,d.y,d.z);
      base.setMatrixAt(i,body); lamps.setMatrixAt(i,body);
      const k=d.state==="claimed"?clamp(d.age/.48):0;
      hinge.makeTranslation(0,.89,-.66).multiply(turn.makeRotationX(-1.85*(1-(1-k)**3)));
      lid.setMatrixAt(i,hinge.premultiply(body));
      if (falling) canopy.setMatrixAt(chutes++,body);
    }
    for (let i=0;i<batches.length;i++) {
      const m=batches[i];
      m.count=m===canopy?chutes:drops.length;
      m.visible=!!m.count;
      if (m.visible) m.instanceMatrix.needsUpdate=true;
    }
  }
  return {update,dispose() {
    for (const m of batches) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); }
    alloy.dispose(); light.dispose();
  }};
}

import { setTextureTier, textureQuality, matchArt, carriedModel, familyOf, upgradeOperators } from "./assets.js";
export function createTheatre({ stage, world, art = null, pack = null, settings = {}, lighting, high = true, reducedMotion = false }) {
  const { scene, camera, renderer } = stage, { manifest, collision } = world, rig = lightRig(), live = Boolean(renderer?.getContext);
  const before = { fov: camera.fov, near: camera.near, far: camera.far, order: camera.rotation.order };
  // Nothing moves the scene itself. Left on, it would make every world matrix
  // below it, however still, be multiplied again on each frame.
  const loose = scene.matrixAutoUpdate; scene.updateMatrix(); scene.matrixAutoUpdate = false;
  camera.near = .05; camera.far = 900; camera.rotation.order = "YXZ";
  const tier = !high ? "low" : settings.graphics ?? "auto";
  setTextureTier(renderer, tier);
  const map = createWorldView({ scene, renderer, manifest, art, dummy: pack?.dummy, rig, high, tier, shadows: settings.shadows !== false });
  const ops = createOperators({ scene, pack, rig, camera, collision, capacity: 100, low: !high });
  const kit=pack && Object.create(pack);
  const hands = createViewmodel({ pack:kit, environment: map.environment, sunDir: map.sunDir, sunColor: manifest.sun.color });
  const fx = createEffects({ scene, rig, collision, sunDir: map.sunDir, high });
  let cargo;
  const fleet=vehicleView(scene,map.environment,fx,collision,manifest.id,art?.vehicles,art?.quadra,art?.bike,tier);
  textureQuality(renderer,scene,hands.scene,...Object.values(pack??{}),...Object.values(art??{}));
  const detail = live ? lighting?.detailLighting(scene,camera,map,settings.graphics==="ultra") : null;
  // Cascades already track moving casters. A baked sun needs a separate
  // operator layer so the initial frame can never imprint a frozen player.
  if (live && !detail?.cascades) map.trackOperators(ops.mesh, camera);
  const post = createPost({ renderer, lighting, camera, scenes: { world: scene, hands: hands.scene, handsCamera: hands.camera }, high, settings });
  camera.sunDir = map.sunDir; if (post) { post.uniforms.uExposure.value = .5 * manifest.exposure; stage.setDraw(post); }
  if (live) { renderer.shadowMap.enabled = settings.shadows !== false; renderer.shadowMap.autoUpdate = true; }

  let match = null, pov=-1, me = -1, clock = 0, looks = [], fits = new Map(), equipped = null, dirty = true;
  const actors = new Map(), list = [], sway = { yaw: 0, pitch: 0, x: 0, y: 0 };
  const eye = { x: 0, y: 0, z: 0, stair: 0, last: null, wasUp: false };
  const spring = { drop: new Smooth(17), dip: new Smooth(17), roll: new Smooth(16), lean: new Smooth(12), fov: new Smooth(15), kick: new Smooth(20), side: new Smooth(20), dead: new Smooth(5) };
  const v3 = new THREE.Vector3(), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
  let motion = settings.motion !== false && !reducedMotion ? 1 : 0;
  let weather = motion ? createWeather(scene, world, tier) : null;
  let civilians=null;
  function syncCivilians() {
    if (match?.br !== true || !high || !motion || settings.graphics==="low") {
      civilians?.dispose();
      civilians=null;
    } else civilians ??= createCivilians({scene,world,tier:settings.graphics});
  }
  const ear = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, indoor: 0 }, spot = { shade: 1, blocked: 0, wait: 0 };
  const from = new THREE.Vector3(); let seed = 0;
  let stopped = 0, quiet = true;
  let hurtGlow = 0, hurtYaw = 0, lowGlow = 0, lastHp = 100, mend = 0, boost = 0, grave = null, tilt = 1, stride = 0, practice = false;

  function actor(p) {
    let a = actors.get(p.id);
    if (!a) {
      const look = looks[p.id] ?? p.look ?? botLook(p.id);
      a = { p, prev: new Float64Array(FIELDS), pose: figure(p.id, look, p.team), build: null, chute: undefined };
      actors.set(p.id, a); list.push(a.pose);
    }
    a.p = p; return a;
  }
  function store(a) {
    const { p, prev: q } = a;
    q[X] = p.x; q[H] = p.y; q[Z] = p.z; q[VX] = p.vx; q[VZ] = p.vz; q[PITCH] = p.pitch; q[HEIGHT] = p.height; q[ADS] = p.ads; q[SPRINT] = p.sprint; q[SPEED] = p.speed; q[KP] = p.kp; q[KY] = p.ky; q[REACT] = p.react;
    q[RELOAD] = p.reload; q[SWAP] = p.swap; q[THROWING] = p.throwing; q[MELEED] = p.melee; q[MANTLE] = p.mantle; q[SLID] = p.slide; q[YAW] = p.yaw;
    if (p.fix) { q[X] += p.fix.x; q[H] += p.fix.y; q[Z] += p.fix.z; }
  }
  /** Call before every simulation tick. */
  function capture() { for (const p of match.list) store(actor(p)); park(); }
  // Hulls are drawn between two ticks as well, from copies that carry only what is seen of them.
  const chase = createChase(collision), hulls = [], parked = [];
  const PARTS = ["x", "y", "z", "pitch", "roll", "yaw"];
  function park() {
    const fleet = match.vehicles, n = fleet?.length ?? 0;
    hulls.length = parked.length = n;
    for (let i = 0; i < n; i++) { const v = fleet[i], q = parked[i] ??= new Float64Array(PARTS.length); for (let k = 0; k < PARTS.length; k++) q[k] = v[PARTS[k]]; }
  }
  function hull(i, alpha) {
    const v = match.vehicles[i], q = parked[i], o = hulls[i] ??= { id: v.id, air: v.air, style: v.style, hp: 0, maxHp: 1, padY: .1, team: null, seats: null, boost: false, speed: .1, x: .1, y: .1, z: .1, pitch: .1, roll: .1, yaw: .1 };
    // A hull that came back to its pad, or was corrected far away, is simply there.
    const k = !q || Math.hypot(v.x - q[0], v.y - q[1], v.z - q[2]) > 4 ? 1 : alpha;
    o.id = v.id; o.air = v.air; o.style = v.style; o.hp = v.hp; o.maxHp = v.maxHp; o.padY = v.padY; o.team = v.team; o.seats = v.seats; o.boost = v.boost; o.speed = v.speed;
    if (k === 1) { o.x = v.x; o.y = v.y; o.z = v.z; o.pitch = v.pitch; o.roll = v.roll; o.yaw = v.yaw; return o; }
    o.x = q[0] + (v.x - q[0]) * k; o.y = q[1] + (v.y - q[1]) * k; o.z = q[2] + (v.z - q[2]) * k;
    o.pitch = q[3] + (v.pitch - q[3]) * k; o.roll = q[4] + (v.roll - q[4]) * k; o.yaw = q[5] + wrap(v.yaw - q[5]) * k;
    return o;
  }
  function fitOf(id, build) { const key = id + JSON.stringify(build); let f = fits.get(key); if (!f) fits.set(key, f = { optic: build.optic, muzzle: build.muzzle, underbarrel: build.underbarrel, magazine: build.magazine }); return f; }
  function blend(a, alpha) {
    const p = a.p, o = a.pose, q = a.prev;
    o.x = q[X] + (p.x - q[X]) * alpha; o.y = q[H] + (p.y - q[H]) * alpha; o.z = q[Z] + (p.z - q[Z]) * alpha;
    o.vx = q[VX] + (p.vx - q[VX]) * alpha; o.vz = q[VZ] + (p.vz - q[VZ]) * alpha; o.pitch = q[PITCH] + (p.pitch - q[PITCH]) * alpha;
    o.height = q[HEIGHT] + (p.height - q[HEIGHT]) * alpha; o.ads = q[ADS] + (p.ads - q[ADS]) * alpha; o.sprint = q[SPRINT] + (p.sprint - q[SPRINT]) * alpha; o.speed = q[SPEED] + (p.speed - q[SPEED]) * alpha;
    o.kp = q[KP] + (p.kp - q[KP]) * alpha; o.ky = q[KY] + (p.ky - q[KY]) * alpha; o.react = q[REACT] + (p.react - q[REACT]) * alpha;
    // Online, a corrected position is approached instead of jumped to.
    if (p.fix) { o.x += p.fix.x * alpha; o.y += p.fix.y * alpha; o.z += p.fix.z * alpha; }
    o.reload = timer(q[RELOAD], p.reload, alpha); o.swap = timer(q[SWAP], p.swap, alpha); o.throwing = timer(q[THROWING], p.throwing, alpha);
    o.melee = timer(q[MELEED], p.melee, alpha); o.mantle = timer(q[MANTLE], p.mantle, alpha); o.slide = timer(q[SLID], p.slide, alpha);
    o.yaw = q[YAW] + wrap(p.yaw - q[YAW]) * alpha;
    const g = p.guns[p.gun];
    o.alive = p.alive && !p.ride; o.grounded = p.grounded; o.crouch = p.crouch; o.chute = p.chute; o.shield = p.shield; o.team = p.team; o.hp = p.hp; o.look = looks[p.id] ?? p.look ?? o.look;
    if (o.gun !== g.id || !o.fit || a.build !== g.stats.build) { o.gun = g.id; a.build = g.stats.build; o.fit = fitOf(g.id, g.stats.build); }
    o.camo = p.loadout?.camos?.[g.id]; o.empty = g.mag === 0; o.shell = Boolean(g.stats.shellReload);
    o.reload = p.reloading ? clamp(1 - o.reload / (p.reloadFor || 1), .001, 1) : 0;
    o.swap = p.swap > 0 ? clamp(o.swap / (p.knife ? .22 : g.stats.equip * .72)) : 0;
    o.throwing = o.throwing / FRAG.throwTime; o.melee = o.melee / MELEE.time; o.climb = p.mantle > 0 ? clamp(o.mantle / p.mantleFor, .001, 1) : 0; o.mantle = p.mantle > 0 ? Math.max(.001, 1 - o.climb) : 0;
    return o;
  }

  // The full crowd keeps its two multi-draw batches. Only the subject of a
  // close third-person camera gets the single-actor textured weapon path.
  let stream, subject, subjectId=-1, loadedStreet=pack?.street, loadedCyber=pack?.cyber, loadedVanguard=pack?.vanguard;
  const crowdFor=id=>subjectId>=0 && id===subjectId ? subject : ops;
  const fallen=[], single=[], visible=new THREE.Frustum(), clip=new THREE.Matrix4(), sphere=new THREE.Sphere(undefined,1.5);
  function refresh(key) {
    if (!key || key==="skins" || equipped?.guns.some(g=>g.id===key)) dirty=true;
    if (key==="skins") for (const gun of hands.guns.values()) gun.key=null;
  }
  function focus(p) {
    if (p && stream) stream.observe(p,looks[p.id]??p.look??actor(p).pose.look,true);
  }
  function observe(p,first,playing) {
    if (!stream) return;
    stream.frame(playing);
    if (!playing) {
      subjectId=-1;
      if (subject) subject.group.visible=false;
      return;
    }
    focus(p);
    let checkView=true;
    for (const a of actors.values()) {
      const o=a.pose;
      if (!o.alive || p===a.p) continue;
      const family=familyOf(o.look);
      if (pack[o.gun] && (!o.camo || o.camo==="factory" || pack.skins) && (!family || pack[family])) continue;
      if (checkView) {
        visible.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        checkView=false;
      }
      sphere.center.set(o.x,o.y+1,o.z);
      if (visible.intersectsSphere(sphere)) stream.observe(a.p,o.look);
    }
    // Includes packs resolved by a lobby preload or a previous match. Delay
    // the exchange to this frame boundary so simultaneous downloads coalesce.
    if (loadedStreet!==pack.street || loadedCyber!==pack.cyber || loadedVanguard!==pack.vanguard) {
      loadedStreet=pack.street; loadedCyber=pack.cyber; loadedVanguard=pack.vanguard;
      upgradeOperators(ops,createOperators({scene,pack,rig,camera,collision,capacity:100,low:!high}),fallen);
      subject?.dispose(); subject=null;
    }
    const show=!first && p?.alive && !p.ride && pack[p.guns[p.gun].id];
    subjectId=show?p.id:-1;
    if (show) {
      subject??=createOperators({scene,pack,rig,camera,collision,capacity:1,low:!high});
      subject.group.visible=true;
      subject.mesh.layers.mask=ops.mesh.layers.mask;
      single[0]=actor(p).pose;
    } else if (subject) subject.group.visible=false;
  }

  // First-person equipment follows the viewed combatant.
  function dress(p) {
    const look = actor(p).pose.look;
    let changed = dirty || equipped?.id !== p.id || equipped.look !== look || equipped.guns.length !== p.guns.length;
    for (let i = 0; !changed && i < p.guns.length; i++) {
      const g = p.guns[i], old = equipped.guns[i], build = g.stats.build;
      changed = old.id !== g.id || old.model !== pack?.[g.id] || old.camo !== p.loadout?.camos?.[g.id] ||
        old.build.optic !== build.optic || old.build.muzzle !== build.muzzle ||
        old.build.underbarrel !== build.underbarrel || old.build.magazine !== build.magazine;
    }
    if (!changed) return;
    dirty = false;
    const guns = p.guns.map(g => ({ id: g.id, model: pack?.[g.id], build: fitOf(g.id,g.stats.build), camo: p.loadout?.camos?.[g.id] }));
    equipped = { id: p.id, look, guns };
    for (const {id,model} of guns) {
      if (!model && pack?.lite && !kit[id]) {
        const lite=carriedModel(pack,id);
        if (lite) kit[id]=lite;
      } else if (model && Object.hasOwn(kit,id)) {
        delete kit[id];
        // Both sources are GLBs so the viewmodel's Boolean(model) cache
        // cannot distinguish the newly arrived one from the carried mesh.
        const cached=hands.guns.get(id);
        if (cached) cached.key=null;
      }
    }
    hands.equip(guns);
    for (const {id,model} of guns) if (!model && kit?.[id]) {
      const body=hands.guns.get(id).parts.body;
      if (body) body.material.vertexColors=true;
    }
    hands.wear(LOOKS[actor(p).pose.look]?.glove); hands.team(match.rules.teams ? 1 : p.team, !match.rules.teams);
  }

  /** Shows a match through the eyes of one combatant, or nobody (-1). */
  function attach(next, id = -1, people = []) {
    if (weather) weather.mesh.visible = false;
    if (next.br && !cargo) cargo=supplyView(scene,map.environment);
    stream?.dispose(); stream=pack?.operator ? matchArt(next,refresh) : null;
    fallen.length=0; subjectId=-1; subject?.clear();
    if (subject) subject.group.visible=false;
    match = next; pov=me = id; looks = people; actors.clear(); list.length = 0; ops.clear(); fx.clear(); grave = null; hurtGlow = lowGlow = mend = boost = 0; lastHp = 0; equipped = null; eye.last = null;
    syncCivilians();
    for (const p of match.list) store(actor(p)); map.heads(match.mannequins); for (const s of Object.values(spring)) s.set(0);
    hulls.length = parked.length = 0; park(); chase.release(); practice = match.ring?.warmup > 0;
  }
  function watch(id) { if (id === me) return; pov=me = id; eye.last = null; equipped = null; chase.release(); }

  // Events ----------------------------------------------------------------
  const near = (x, y, z) => (x - ear.x) ** 2 + (y - ear.y) ** 2 + (z - ear.z) ** 2;
  /** How close a round passes the viewer's head, for the snap of a near miss. */
  function passage(e, r) {
    const dx = ear.x - e.ox, dy = ear.y - e.oy, dz = ear.z - e.oz, t = dx * r.dx + dy * r.dy + dz * r.dz;
    if (t < 4 || t > Math.hypot(r.x - e.ox, r.y - e.oy, r.z - e.oz)) return null;
    const x = e.ox + r.dx * t, y = e.oy + r.dy * t, z = e.oz + r.dz * t; return near(x, y, z) < 2.6 ? { type: "whizz", x, y, z } : null;
  }
  function fired(e, extra) {
    const p = match.byId(e.id), own = e.id === pov, power = e.quiet ? .18 : 1; let from = null;
    if (own) { hands.fire(e.quiet); from = hands.point("muzzle", v3, camera); spring.kick.v += .10 * motion; }
    else { const crowd=crowdFor(e.id); crowd.fire(e.id); from = crowd.muzzle(e.id, v3); }
    if (!from) from = v3.set(e.ox, e.oy - .12, e.oz);
    const x = from.x, y = from.y, z = from.z, rail = e.weapon === "kestrel77" || e.weapon === "kestrel";
    fx.muzzle(x, y, z, power, own, rail);
    const launcher = WEAPONS[e.weapon]?.launcher; if (launcher) fx.launch(e.id, x, y, z);
    const foe = p && (match.rules.teams ? p.team !== match.byId(me)?.team : !own), far = near(x, y, z) > 1600; let marks = far ? 2 : 9, whizz = null;
    for (let i = 0; i < e.rays.length; i++) {
      const r = e.rays[i];
      fx.tracer(x,y,z,r.x,r.y,r.z,rail?"kestrel":e.quiet?"quiet":e.rays.length>1?"pellet":WEAPONS[e.weapon]?.class==="mk"?"heavy":"rifle");
      if (r.kind === "wall" && marks-- > 0) fx.impact(detail?.surface(r) ?? r, e.rays.length > 1 ? .7 : 1);
      if (foe && !own && !whizz) whizz = passage(e, r);
    }
    if (whizz) extra.push(whizz);
    if (launcher) return; // the empty case stays in the drum
    if (own) { right.set(1, 0, 0).applyQuaternion(camera.quaternion); const s = hands.point("eject", a3, camera), k = 2.3 + Math.random(); fx.shell(s.x, s.y, s.z, right.x * k + (p?.vx ?? 0), 1.5 + Math.random(), right.z * k + (p?.vz ?? 0), e.rays.length > 1, true); }
    else if (!far && e.weapon !== "melee") { const s = crowdFor(e.id).actors.get(e.id)?.eject; if (s) fx.shell(s.x, s.y, s.z, Math.random() - .5, 1.7, Math.random() - .5, e.rays.length > 1); }
  }
  function material(x, y, z) { const h = collision.raycast(x, y + .3, z, 0, -1, 0, .8); return h ? h.mat : 5; }
  /** The warmup is over. Its smoke, holes, bodies and pain stay behind, and so does the camera of whoever was driving. */
  function scrub() {
    fx.clear(); ops.clear(); fallen.length = 0; map.heads(match.mannequins);
    grave = null; hurtGlow = lowGlow = 0; eye.last = null; chase.release();
    for (const s of Object.values(spring)) s.set(0);
    for (const p of match.list) store(actor(p)); park();
  }
  // Consumed immediately by the sound pass, before the next simulation tick.
  const extra = [];
  function react(events) {
    extra.length = 0;
    for (const e of events) {
      const p = e.id != null ? match.byId(e.id) : null;
      civilians?.react(e);
      switch (e.type) {
        case "spawn": { const a = actor(p); store(a); if (e.id === me) { eye.last = null; grave = null; hurtGlow = 0; spring.dip.set(-.05*motion); } break; }
        case "fire": fired(e, extra); break;
        case "hit": {
          if (e.target === me) { // Only a heavy hit lights the edge of the view; the arcs cover the rest.
            const self = e.id === me, heavy = clamp((e.damage - 28) / 60); hurtGlow = Math.max(hurtGlow, e.damage >= 28 ? .5 + .5 * heavy : .10); hurtYaw = Math.atan2(-(e.fx - ear.x), -(e.fz - ear.z)); from.z = self ? 0 : 1; const side = self ? 0 : hurtYaw - ear.yaw; seed = (seed + 3.7) % 40; spring.kick.v += .5 * motion; spring.side.v += Math.sin(side) * .9 * motion; }
          else { const t = match.byId(e.target); crowdFor(e.target).hurt(e.target, e.x - e.fx, e.z - e.fz, e.zone); if (t && e.how !== "fall") fx.body(e.x, e.y, e.z, e.fx, e.fz, e.zone); }
          break;
        }
        case "kill": {
          const t = match.byId(e.target); if (!t) break; const a = actor(t), from = { x: e.fx ?? p?.x ?? t.x, z: e.fz ?? p?.z ?? t.z };
          if (e.target === me) { grave = { x: t.x, y: t.y, z: t.z, yaw: camera.rotation.y, pitch: camera.rotation.x, height: t.height, killer: e.self ? -1 : e.id, age: 0 }; spring.dead.set(0); if (!e.self) focus(p); }
          const fall = ops.fall({ ...blend(a, 1), vx: e.vx ?? t.vx ?? 0, vz: e.vz ?? t.vz ?? 0, head: e.head }, t.team, !match.rules.teams, from);
          fallen.push(fall); if (fallen.length>8) fallen.shift();
          fx.fall(fall.x + fall.vx*.24, fall.y, fall.z + fall.vz*.24);
          break;
        }
        case "mannequin": if (e.body) fx.body(e.x, e.y, e.z, ear.x, ear.z, "dummy"); else { fx.head(e); map.heads(match.mannequins); } break;
        case "slash": if (e.nx !== undefined) fx.impact({ ...e }, .6); break;
        case "supplyLanded": fx.dust(e.x,e.y,e.z,12,1.5); jolt(e,9); break;
        case "smoke": fx.smoke(e.x, e.y, e.z, e.duration ? e.duration * 1.04 : undefined); break;
        case "flash": fx.flashbang(e.x, e.y, e.z); jolt(e, 7); break;
        case "clink": fx.clink(e.x, e.y, e.z, e.nx, e.ny, e.nz, e.force); break;
        case "explode": fx.explode(e.x, e.y, e.z, e.kind === "vehicle" ? 2 : e.kind === "gl40" ? .84 : 1); jolt(e, e.kind === "gl40" ? 14 : 17); break;
        case "orbital": fx.explode(e.x, e.y, e.z, 2.1, true); jolt(e, 26); break;
        case "land":
          e.mat = material(p.x,p.y,p.z);
          if (e.id===me && motion) {
            // Convert vertical impact speed to fall distance in metres.
            const drop=e.force*e.force/(2*GRAVITY);
            spring.dip.v-=Math.min(4.4,.52+drop*1.08);
            hands.land(drop);
          }
          if (e.force>5) fx.dust(p.x,p.y,p.z,3,.34);
          break;
        case "jump": if (e.id === me) { spring.dip.v += .22 * motion; if (motion) hands.jump(); } break;
        case "slide": if (e.id === me) tilt = Math.abs(p.vx * right.x + p.vz * right.z) > 1.2 ? Math.sign(p.vx * right.x + p.vz * right.z) : -1; fx.dust(p.x, p.y, p.z, 5, .5); break;
        case "step": e.mat = material(e.x, e.y, e.z); if (e.loud > .9 && near(e.x, e.y, e.z) < 500 && e.mat === 5) fx.dust(e.x, e.y, e.z, 1, .22); break;
        case "mantle": if (e.id !== me) break; spring.dip.v += .3 * motion; break;
        
      }
    }
    // Every kind of match counts its warmup down in the ring, so this needs no event of its own.
    const warming = match.ring?.warmup > 0;
    if (practice && !warming) scrub();
    practice = warming;
    for (const p of match.list) parachute(p);
    civilians?.drain(extra);
    return extra;
  }
  // The chute is a state of the body, not an event, so that every kind of match shows and sounds the same.
  function parachute(p) {
    const a = actors.get(p.id), open = Boolean(p.chute); if (!a || a.chute === open) return;
    const first = a.chute === undefined; a.chute = open; if (first && !open || !p.alive) return;
    const landed = !open && !p.ride && p.y - collision.ground(p.x, p.y, p.z, .24, .3) < .35;
    if (landed) fx.dust(p.x, p.y, p.z, 5, .5);
    if (p.id === me) spring.dip.v += (open ? -1.1 : landed ? -.3 : .5) * motion;
    extra.push({ type: "chute", id: p.id, phase: open ? "open" : landed ? "land" : "cut", x: p.x, y: p.y, z: p.z });
  }
  function jolt(e, reach) { const d = Math.sqrt(near(e.x, e.y, e.z)); if (d < reach) { const k = 1 - d / reach; fx.jar(Math.min(1.15, k * 1.25)); spring.kick.v += k * 1.6 * motion; spring.side.v += (Math.random() - .5) * k * 3 * motion; } }

  // Camera ------------------------------------------------------------------
  function surroundings(p, o, dt) {
    if ((spot.wait -= dt) > 0) return; spot.wait = 1 / 30;
    const s = map.sunDir; spot.shade = collision.raycast(eye.x, eye.y, eye.z, s.x, s.y, s.z, 40) ? 0 : 1;
    // A wall right in front lowers the gun.
    const wall = collision.raycast(eye.x, eye.y - .1, eye.z, forward.x, forward.y * .5, forward.z, .85); spot.blocked = wall && !p.mantle ? clamp((.68 - wall.t) / .26) : 0;
  }
  function firstPerson(p, o, dt, look) {
    const s = p.guns[p.gun].stats, aim = o.ads * o.ads * (3 - 2 * o.ads);
    // Stairs and curbs move the body at once; the eye glides after it.
    if (eye.last === null || Math.hypot(o.x - eye.x, o.z - eye.z) > 3) { eye.stair = 0; eye.last = o.y; }
    const rise = o.y - eye.last; eye.last = o.y;
    if (p.grounded && eye.wasUp && Math.abs(rise) < .6) eye.stair = clamp(eye.stair - rise, -.5, .5);
    eye.wasUp = p.grounded; eye.stair *= Math.exp(-dt * 15);
    const slide = p.slide > 0 ? 1 : 0, run = clamp(o.speed / 7.9) * (p.grounded && !slide ? 1 : 0);
    stride += dt * o.speed * (p.grounded && !slide ? 1.28 : 0); const bob = motion * run * (1 - aim) * .55, roll = spring.roll.to((slide * tilt * (.04 + .058 * clamp(o.slide / SLIDE_TIME)) + (p.mantle > 0 ? .035 : 0)) * motion * (1 - aim * .6), dt);
    const strafe = (o.vx * Math.cos(look.yaw) - o.vz * Math.sin(look.yaw)) / 7.9, lean = spring.lean.to(-clamp(strafe*1.25,-1,1) * Math.PI/150 * motion * (1 - aim), dt);
    const dip = spring.dip.to(0, dt), kick = spring.kick.to(0, dt), side = spring.side.to(0, dt), shake = fx.shake * fx.shake * motion;
    eye.x = o.x; eye.z = o.z; eye.y = o.y + eyeOf(o.height) + eye.stair + dip;
    camera.position.set(eye.x + Math.cos(look.yaw) * Math.sin(stride) * .018 * bob, eye.y - Math.abs(Math.cos(stride)) * .030 * bob, eye.z - Math.sin(look.yaw) * Math.sin(stride) * .018 * bob);
    camera.rotation.set(clamp(look.pitch + o.kp + aim*motion*Math.sin(clock*1.9)*.0007 + kick * .05 + dip * .10 + Math.sin(clock * 47) * shake * .03, -1.54, 1.54), look.yaw + o.ky + side * .016 + Math.sin(clock * 39 + 2) * shake * .02, roll + lean + side * .022 + Math.sin(stride) * .0022 * bob + Math.sin(clock * 53) * shake * .03);
    // Speed opens the view, aiming closes it.
    const wide = verticalFov(settings.fov ?? 90, camera.aspect), burst = spring.fov.to((slide * (2.6 + 2.1 * clamp(o.slide / SLIDE_TIME)) + o.sprint * 2.8 * (o.speed > 6 ? 1 : 0) + (p.overclock > 0 ? 3 : 0)) * motion, dt);
    camera.fov = (wide + burst * (1 - aim)) * (1 - (1 - s.adsFov) * aim);
  }
  /** After a hit that ends it: step back from the body and find who did it. */
  function thirdPerson(dt) {
    const g = grave, k = spring.dead.to(1, dt); g.age += dt; const foe = g.killer >= 0 ? match.byId(g.killer) : null;
    // First the fall, then the shooter beyond it: the camera stays behind the body on the far side.
    if (foe?.alive && g.age > .75) g.yaw += wrap(Math.atan2(-(foe.x - g.x), -(foe.z - g.z)) - g.yaw) * (1 - Math.exp(-dt * 3.4));
    const lerp = THREE.MathUtils.lerp, bx = Math.sin(g.yaw), bz = Math.cos(g.yaw), away = lerp(1.5, 3.3, k), rise = lerp(eyeOf(g.height) + .2, 2.25, k) - 1.1, reach = Math.hypot(away, rise), h = collision.raycast(g.x, g.y + 1.1, g.z, bx * away / reach, rise / reach, bz * away / reach, reach + .3), back = Math.max(.3, h ? Math.min(reach, h.t - .3) : reach) / reach;
    const down = -Math.atan2(rise * back + .65, Math.max(.5, away * back)); g.pitch += ((g.age > .75 && foe?.alive ? down * .62 : down * .86) - g.pitch) * (1 - Math.exp(-dt * 7));
    camera.position.set(g.x + bx * away * back, g.y + 1.1 + rise * back, g.z + bz * away * back); camera.rotation.set(g.pitch, g.yaw, (1 - k) * .07 * Math.min(1, g.age * 5));
    eye.x = camera.position.x; eye.y = camera.position.y; eye.z = camera.position.z; eye.last = null; camera.fov = verticalFov(settings.fov ?? 90, camera.aspect) * .92;
  }
  const views = manifest.cameras.views?.length ? manifest.cameras.views : [manifest.cameras.menu]; let scenic = { at: 0, t: 0 };
  // Behind a standing figure only eye-level views look right.
  const street = views.filter(s => s[0][1] < 2.2);
  /** Slow drifting shots for menus. */
  function beauty(dt, fov = 46, still = false) {
    const shots = post?.overlay?.soft && street.length ? street : views; scenic.at %= shots.length;
    scenic.t += dt; if (scenic.t > 16 && !still) { scenic.t = 0; scenic.at = (scenic.at + 1) % shots.length; }
    const [from, to] = shots[scenic.at], k = still ? .5 : scenic.t / 16 - .5; a3.fromArray(from); b3.fromArray(to); v3.subVectors(b3, a3); right.set(-v3.z, 0, v3.x).normalize();
    camera.position.copy(a3).addScaledVector(right, k * 1.5 * (motion < 1 ? 0 : 1)).addScaledVector(v3.normalize(), k * .8); camera.lookAt(b3); camera.fov = verticalFov(fov * 1.55, camera.aspect); eye.last = null;
    eye.x = camera.position.x; eye.y = camera.position.y; eye.z = camera.position.z;
  }

  /** Operators near a wall tuck their gun; checked for a few of them per frame. */
  let turnOf = 0;
  function tuck() {
    for (let n = Math.min(3, match.list.length); n > 0; n--) {
      const p = match.list[turnOf++ % match.list.length], o = actor(p).pose; if (!p.alive || p.id === me) continue;
      const c = Math.cos(p.pitch), h = collision.raycast(p.x, p.y + p.height * .78, p.z, -Math.sin(p.yaw) * c, Math.sin(p.pitch), -Math.cos(p.yaw) * c, 1); o.wall = h ? clamp((.95 - h.t) / .45) : 0;
    }
  }
  const view = { motion: 0, knife: false, utility: undefined, gun: "bx14", ads: 0, sprint: 0, speed: 0, grounded: true, crouch: false, slide: 0, swap: 0, reload: 0, empty: false, shell: false, throwing: 0, melee: 0, mantle: 0, blocked: 0, lookX: 0, lookY: 0, strafe: 0, shade: 1, indoor: 0, visible: true, mag: 1, time: 0 };
  /** Draws one frame. alpha places it between two ticks; look overrides the viewed yaw and pitch. */
  // Off-screen operators are skipped unless their shadow can fall into view, and
  // distant poses are spread over frames. Every map's lowest walkable floor is 0.
  const opFrame = { camera, low: !high, cull: true, spread: true, sunDir: null, floor: -1, hidden: -1, ffa: false, view: undefined }, effectFrame = { list: null, strikes: null, drops: null };
  function render(dt, { alpha = 1, look = null, mode = "play", still = false, place = null, watched=null, active=true } = {}) {
    clock += dt; const p = watched ?? (me >= 0 ? match.byId(me) : null); for (let i = 0; i < match.list.length; i++) blend(actor(match.list[i]), alpha);
    const first = !place && mode === "play" && p?.alive, o = p ? actor(p).pose : null, angles = look ?? o; let scope = 0;
    pov=first?p.id:-1;
    const driver=first && p.ride && p.seat===0;
    const drawn=match.vehicles?.length ?? 0;
    hulls.length=drawn;
    let seat=driver?p.ride:null;
    for (let i=0;i<drawn;i++) { const v=hull(i,alpha); if (seat && v.id===seat.id) seat=v; }
    if (!driver) chase.release();
    if (driver) { chase.update(camera,seat,dt,motion,spring.fov); eye.last=null; } else if (place) place(camera, o); else if (first) firstPerson(p, o, dt, angles); else if (mode === "play" && grave) thirdPerson(dt); else beauty(dt, 46, still);

    cargo?.update(match.drops);
    effectFrame.drops=match.drops;
    fleet.update(hulls,first?p:null,dt,clock,chase.boom,list);
    // A long job may use this moment: nobody is playing, or the player is down, or nothing can hit them yet.
    stopped = dt > 0 ? 0 : stopped + 1; const own = me >= 0 ? match.byId(me) : null;
    quiet = stopped > 2 || mode !== "play" || match.finished || !own || (own.alive ? own.shield > .2 && !own.engaged : !grave || grave.age > .6);
    if (place || driver) { eye.x = camera.position.x; eye.y = camera.position.y; eye.z = camera.position.z; }
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); forward.set(0, 0, -1).applyQuaternion(camera.quaternion); right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    ear.x = eye.x; ear.y = eye.y; ear.z = eye.z; ear.yaw = Math.atan2(-forward.x, -forward.z); ear.pitch = Math.asin(clamp(forward.y, -1, 1)); ear.indoor = map.indoor(eye.x, eye.y, eye.z);
    const killer=!watched && !first && grave?.killer>=0 ? match.byId(grave.killer) : null;
    const playing = active && mode==="play" && (!match.finished || !!watched);
    weather?.update(clock, camera.position, playing, ear.indoor);
    observe(killer??watched??(first?p:null),first,playing);
    if (first && !driver) {
      dress(p); surroundings(p, o, dt); const s = p.guns[p.gun].stats, turn = 1 / Math.max(.004, dt), smooth = 1 - Math.exp(-dt * 30);
      sway.x += (clamp(wrap(angles.yaw - sway.yaw) * turn, -14, 14) * .016 - sway.x) * smooth; sway.y += (clamp((angles.pitch - sway.pitch) * turn, -14, 14) * .016 - sway.y) * smooth; sway.yaw = angles.yaw; sway.pitch = angles.pitch;
      scope = s.scoped ? clamp((o.ads - .82) / .18) : 0;
      view.motion = motion; view.knife = p.knife; view.utility = p.utility; view.gun = o.gun; view.ads = o.ads; view.sprint = o.reload > 0 ? 0 : o.sprint; view.speed = o.speed; view.grounded = p.grounded;
      view.crouch = p.crouch && !(p.slide > 0); view.slide = p.slide > 0 ? o.slide : 0; view.swap = o.swap; view.reload = o.reload; view.empty = p.reloading && o.empty; view.shell = o.shell; view.throwing = o.throwing; view.melee = o.melee; view.mantle = o.climb;
      view.blocked = spot.blocked; view.lookX = sway.x; view.lookY = sway.y; view.strafe = o.vx * right.x + o.vz * right.z; view.shade = spot.shade; view.indoor = ear.indoor; view.visible = true; view.mag = p.guns[p.gun].mag; view.time = clock;
      if (p.slide > 0 && Math.random() < dt * 34) fx.dust(p.x, p.y, p.z, 1, .42);
    } else view.visible = false;
    if (first || hands.scene.visible) hands.update(dt, view, camera);
    tuck(); const settle = 1 - Math.exp(-dt * 12); for (let i = 0; i < list.length; i++) { const o = list[i]; o.blocked += (o.wall - o.blocked) * settle; }
    opFrame.hidden = first ? p.id : -1; opFrame.ffa = !match.rules.teams; opFrame.view = p?.team;
    opFrame.sunDir = settings.shadows === false ? null : map.sunDir;
    if (subjectId>=0) {
      subject.update(single,dt,clock,opFrame);
      opFrame.hidden=subjectId;
    }
    ops.update(list, dt, clock, opFrame);
    civilians?.update(dt,camera,match.vehicles);
    effectFrame.list = match.frags; effectFrame.strikes = match.strikes;
    fx.update(dt, effectFrame);
    detail?.update();
    map.update(dt, camera, post?.height ?? renderer?.domElement?.clientHeight ?? 900, ops.mesh.visible || subjectId>=0 && subject.mesh.visible, motion);
    // The red leaves at once when health starts to come back.
    if (first) { mend = p.hp > lastHp + .001 ? .3 : Math.max(0, mend - dt); lastHp = p.hp; } else mend = 0;
    hurtGlow = Math.max(0, hurtGlow - dt * (mend > 0 ? 5 : 1.9)); const low = first ? clamp(1 - p.hp / 45) * (mend > 0 ? .35 : 1) : 0; lowGlow += (low - lowGlow) * (1 - Math.exp(-dt * (low < lowGlow ? 9 : 14)));
    { const side = hurtYaw - ear.yaw; from.x = -Math.sin(side); from.y = Math.cos(side) * .7; }
     boost += ((p?.overclock > 0 ? 1 : 0) - boost) * (1 - Math.exp(-dt * 6));
    if (post) { const u = post.uniforms; u.uHurt.value = first ? hurtGlow * .85 : 0; u.uFrom.value.copy(from); u.uSeed.value = seed; u.uLow.value = first ? lowGlow : 0; u.uScope.value = scope; u.uSpeed.value = first && motion === 1 ? clamp(spring.fov.x / 9) * (1 - scope) * (driver ? clamp(Math.abs(seat.speed) / 12) : 1) : 0; u.uDead.value = grave && mode === "play" && !p?.alive ? spring.dead.x * .75 : 0; u.uTime.value = clock; u.uBoost.value = boost; u.uAim.value = first ? o.ads : 0; }
  }

  return {
    world, map, ops, hands, fx, post, ear, renderer, attach, watch, capture, react, render, actors,
    get weather() { return weather; },
    outfit(p,look){looks[p.id]=look; p.look=look; equipped=null;},
    get match() { return match; }, get viewer() { return me; }, get pov(){return pov;}, get quiet() { return quiet; }, fleet, get mending() { return mend > 0; }, get scope() { return post?.uniforms.uScope.value ?? 0; }, get spin() { return stride; },
    /** Screen position of a world point in CSS pixels, or null when behind. */
    project(x, y, z, width, height, out) { v3.set(x, y, z).project(camera); if (v3.z > 1) return null; out.x = (v3.x * .5 + .5) * width; out.y = (.5 - v3.y * .5) * height; return out; },
    /** Compiles everything a match can show, without holding up the page. */
    async warm() {
      if (!live || !post) return;
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(post.target);
      const lit = fx.muzzleLight.visible;
      let jobs;
      try {
        // Three keys lit materials by the number of visible lights. Submit
        // the flash variant here so the first shot doesn't compile the map.
        fx.muzzleLight.visible = true;
        renderer.compile(scene, camera);
        fx.muzzleLight.visible = false;
        if (renderer.extensions.has("KHR_parallel_shader_compile")) {
          jobs = [renderer.compileAsync(scene, camera), renderer.compileAsync(hands.scene, hands.camera)];
        } else {
          renderer.compile(scene, camera);
          renderer.compile(hands.scene, hands.camera);
        }
      } finally {
        fx.muzzleLight.visible = lit;
        renderer.setRenderTarget(previous);
      }
      // The shell keeps drawing during loading. Submitting the first world
      // frame here would synchronously wait on every unfinished program.
      if (jobs) {
        post.warming = true;
        try {
          renderer.getContext().flush();
          await Promise.all(jobs);
        } finally { post.warming = false; }
      }
    },
    /** New guns or skins arrived, or the loadout changed. */
    refresh, focus, get civilians(){return civilians;},
    configure(next) {
      settings = Object.assign(settings, next);
      motion=settings.motion !== false && !reducedMotion ? 1 : 0;
      const tier = !high ? "low" : settings.graphics ?? "auto";
      fleet.setTier(tier);
      if (!motion || tier === "low") {
        weather?.dispose();
        weather = null;
      } else {
        weather ??= createWeather(scene, world, tier);
        weather?.setTier(tier);
      }
      map.setTier(settings.graphics ?? "auto");
      syncCivilians();
      post?.configure();
      if (live) {
        renderer.shadowMap.enabled = settings.shadows !== false;
        map.setShadows(settings.shadows !== false, settings.graphics === "ultra" ? 4096 : settings.graphics === "high" ? 2560 : 2048);
      }
    },
    scene(i) { scenic = { at: ((i % shots.length) + shots.length) % shots.length, t: 0 }; },
    dispose() {
      weather?.dispose(); civilians?.dispose(); stream?.dispose(); subject?.dispose();
      if (post) stage.setDraw(null);
      detail?.dispose(); cargo?.dispose(); fleet.dispose(); fx.dispose(); ops.dispose(); hands.dispose(); map.dispose();
      scene.matrixAutoUpdate = loose; camera.fov = before.fov; camera.near = before.near; camera.far = before.far;
      camera.rotation.order = before.order; delete camera.sunDir; camera.updateProjectionMatrix();
    },
  };
}
export { STAND, SLIDE, WEAPONS };
