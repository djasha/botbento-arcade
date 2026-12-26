// Operators. All combatants and fallen bodies use instanced, GPU-skinned
// meshes: poses are blended from clips on the CPU, aim and hands are solved with
// IK against the held gun, and bone matrices go to the shader in one texture.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchMaterial } from "./world.js";
import { buildGun, carriedGun } from "./gunmodel.js";
import { CAMOS } from "./awards.js";
import { FRAG, GUNS } from "./weapons.js";
import { carriedLauncher } from "./ordnance.js";
import { armOf, isPistol } from "./arms.js";
import { STAND, CROUCH, SLIDE } from "./sim.js";

export const LOOKS = [
  { id: 0, glove: 0, name: "Vex", role: "Breacher", bio: "First through the door. Amber ballistic glass cuts the glare on the range." },
  { id: 1, glove: 1, name: "Kira", role: "Recon", bio: "Scans the flanks through twin night optics. Keeps a low profile under a field hood." },
  { id: 2, glove: 2, name: "Brig", role: "Vanguard", bio: "Anchors the crossing in a reinforced face shield and layered shoulder plates." },
  { id: 3, glove: 0, name: "Nova", role: "Skirmisher", bio: "Moves between cover with a light exoshell and a wraparound tactical display." },
  { id: 4, glove: 3, name: "Ash", role: "Marksman", bio: "Watches the long lane from under a desert hood. Carries spare rounds across the chest." },
  { id: 5, glove: 0, name: "Fang", role: "Skirmisher", bio: "Violet optics and a split urban print. Cuts through the alleys behind Spire Avenue." },
  { id: 6, glove: 0, name: "Crimson", role: "Breacher", bio: "Red hood, black nylon and a gold dial. First up the fire escape." },
  { id: 7, glove: 0, name: "Ace", role: "Recon", bio: "Tracks movement across the balconies. Keeps his shades tucked in at sunset." },
  // The cyber cast. accent colours the picker, glow drives the offline stand-in,
  // cloth and plate its two materials.
  { id: 8, name: "Zara", role: "Netrunner", bio: "Reads a building through its wiring. The collar traces light up when she is inside your network.", accent: "#2df4ff", glow: [.03, .90, 1], glove: 3, cloth: [.012, .013, .016], plate: [.03, .034, .04] },
  { id: 9, name: "Kade", role: "Neon Ronin", bio: "One blade, one mask, no crew. Blinks through the gap before the embers fade.", accent: "#ff8a1e", glow: [1, .25, .012], glove: 2, cloth: [.017, .019, .083], plate: [.022, .022, .026] },
  { id: 10, name: "Nyx", role: "Ghost Synth", bio: "White shell, no heartbeat on the scanners. Runs on stims and a magenta sightline.", accent: "#ff2fae", glow: [1, .028, .42], glove: 3, cloth: [.008, .009, .011], plate: [.72, .75, .78] },
  { id: 11, name: "Riot", role: "Cyber Enforcer", bio: "Tagged visor, hazard plates, heaviest vest on the block. Clears a room in clusters.", accent: "#ff6a10", glow: [1, .145, .005], glove: 3, cloth: [.015, .016, .017], plate: [.84, .40, .008] },
  { id: 12, name: "Tariq", role: "Cyber Sentinel", bio: "Keffiyeh over olive plate, amber glass over steady eyes. Holds the line he sets down.", accent: "#ffa21a", glow: [1, .36, .01], glove: 0, cloth: [.034, .037, .015], plate: [.83, .82, .78] },
  { id: 13, name: "Valk", role: "Exo Recon", bio: "Cold-weather exoshell with a thermal core. Spots a pulse through snow, smoke or steel.", accent: "#7fe9ff", glow: [.21, .81, 1], glove: 2, cloth: [.65, .71, .76], plate: [.006, .025, .19] },
  { id: 14, name: "Layla", role: "Recon Netrunner", bio: "Listens for a relay switching on. A cyan pulse in her earpiece tells the squad which stairwell to take.", accent: "#37efd2", glow: [.04,.94,.85], glove: 3, cloth: [.01,.06,.045], plate: [.04,.09,.08] },
  { id: 15, name: "Ghost", role: "Stealth Operator", bio: "Moves between pools of light with a soft step. Twin night optics pick out an exit before the breach.", accent: "#98efa4", glow: [.19,.87,.33], glove: 2, cloth: [.01,.012,.015], plate: [.025,.028,.03] },
  { id: 16, name: "Karim", role: "Heavy Breacher", bio: "Builds a safe crossing under fire. His sister stitched the Palestinian tatreez on his shoulder.", accent: "#edb65d", glow: [.95,.52,.12], glove: 0, cloth: [.11,.10,.05], plate: [.17,.15,.09] },
  { id: 17, name: "Sora", role: "Cyber Medic", bio: "An amber collar guides the wounded through smoke. Keeps an injector on the front of her trauma rig.", accent: "#ff845e", glow: [1,.36,.05], glove: 3, cloth: [.03,.04,.06], plate: [.3,.02,.03] },
  { id: 18, name: "Dante", role: "Assault Vanguard", bio: "A courier who traded his bike for a breach team. A trace of metal follows the scar on his cheek.", accent: "#ff955d", glow: [.95,.27,.08], glove: 2, cloth: [.13,.055,.027], plate: [.024,.02,.02] },
  { id: 19, name: "Maya", role: "Sniper Overwatch", bio: "Marks a route across the rooftops. Her rangefinder measures each gap before the squad moves.", accent: "#8acfff", glow: [.14,.57,1], glove: 3, cloth: [.055,.07,.085], plate: [.11,.14,.16] },
];
// Both six-person Rocketbox packs use a 4 × 3 atlas with alternate columns reserved.
const CYBER = 8, VANGUARD = 14;
export const TEAM = [{ name: "Alpha", tint: [1.0, .30, .13], glow: [1, .42, .10], css: "#ff7a3d" }, { name: "Bravo", tint: [.05, .52, .56], glow: [.10, .92, 1], css: "#2fd6e0" }];
const RELEASE = 1-FRAG.release/FRAG.throwTime;
const ENEMY = { tint: [1,.095,.065], glow: [1,.105,.065] };
const finishes = new Map(CAMOS.filter(c => c.tint).map(c => [c.id, new THREE.Color(...c.tint)])), white = new THREE.Color();
const FREE = [[1, .30, .13], [.05, .52, .56], [.92, .62, .10], [.36, .28, .78], [.20, .58, .22], [.82, .16, .40], [.62, .60, .56], [.12, .30, .72]];
export const tintOf = (team, ffa) => ffa ? { tint: FREE[team % FREE.length], glow: FREE[team % FREE.length].map(v => Math.min(1, v * 1.3 + .12)) } : TEAM[team & 1];
// Shared gun-space calibration. Local X follows the fingers, Z crosses the palm.
const gripFrame = (x, z) => {
  const f = new THREE.Vector3(...x).normalize(), u = new THREE.Vector3(...z).cross(f).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, u, f.clone().cross(u)));
};
const gripR = gripFrame([0,-.16,-1], [1,0,0]), under = gripFrame([.86,.10,-.5], [.12,1,.05]);
const pole = gripFrame([.02,.05,-1],[1,0,0]), cup = gripFrame([.55,.22,-.8],[.8,.35,.5]);
const GRIPS = {
  rifle: ["grip", [0,-.034,.003], "handguard", [0,-.028,0]],
  smg: ["grip", [0,-.036,0], "pump", [0,-.025,0]],
  pump: ["stock", [0,.017,.047], "pump", [0,-.026,0]],
  bolt: ["grip", [0,-.023,0], "pump", [0,-.017,0]],
  bullpup: ["grip", [0,-.014,.082], "handguard", [0,-.075,-.032]],
  pistol: ["sidearm", [0,-.054,-.004], "pistol2", [-.008,-.030,-.032]],
};
export function handSockets(arm, right, left, grip = 0, support = arm.sockets.left) {
  const family = arm.foregrip ? "smg" : arm.hold, spec = GRIPS[family] ?? GRIPS.rifle;
  right.fromArray(arm.sockets.grip ?? spec[1]); left.fromArray(support);
  if (!grip) { const d = spec[3]; left.x += d[0]; left.y += d[1]; left.z += d[2]; }
  else if (grip < .5) left.y -= .017;
  const pose = grip > .5 ? "vertical" : grip ? "pump" : spec[2];
  return { right: spec[0], left: pose, qr: gripR, ql: pose === "vertical" ? pole : pose === "pistol2" ? cup : under };
}

const BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", ...["l", "r"].flatMap(s => ["clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball"].map(b => b + "_" + s))];
const N = BONES.length, B = Object.fromEntries(BONES.map((b, i) => [b, i]));
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 0, 10, 11, 12, 3, 14, 15, 16, 0, 18, 19, 20];
const BIND = [[0, .917, -.05], [0, 1.017, -.024], [0, 1.14, -.009], [0, 1.282, -.013], [0, 1.452, -.051], [0, 1.568, .011], [.019, 1.425, .063], [.174, 1.446, -.065], [.47, 1.444, -.073], [.75, 1.439, -.068], [.089, .932, .001], [.089, .526, .019], [.089, .098, -.048], [.089, .015, .113], [-.019, 1.425, .063], [-.174, 1.446, -.065], [-.47, 1.444, -.073], [-.75, 1.439, -.068], [-.089, .932, .001], [-.089, .526, .019], [-.089, .098, -.048], [-.089, .015, .113]];
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = t => t * t * (3 - 2 * t);

// Blend weights and springs share two fixed number arrays per actor, so posing
// a hundred operators leaves nothing behind for the garbage collector.
const STANCES = ["slide","air","crouch","sneak","idle","walk","run","sprint","back","left","right"], WEIGHTS = STANCES.length;
const [SLIDING, AIRBORNE, CROUCHED, SNEAK, IDLE, WALK, RUN, SPRINT, BACK, LEFT, RIGHT] = STANCES.keys();
const DRIVE = 11, FORWARD = 12, SPEED = 13, LOW = 14, ADS = 15, RUSH = 16, LEAN = 17, DX = 18, DZ = 19, PITCH = 20, STATE = 21;
const CYCLIC = STANCES.map(n => ["run","walk","sprint","back","left","right","sneak"].includes(n));

// Everyone up to NEAR metres is posed on every frame, and up to CROWDED metres
// once a match has more than a couple of dozen people standing. Beyond that a
// solved pose lasts a 60th, then a 30th of a second, and its motion is carried on
// in between. The body itself still moves on every frame.
export const NEAR = 48, CROWDED = 32, CROWD = 24;
// Distances are judged by size on screen, so a scope brings its target back to full rate.
const LENS = Math.tan(58.7*Math.PI/360);
/** Seconds one solved pose may serve at a distance. 0 solves on every frame. */
export const poseGap = (distance, crowd = 0) => {
  const near = crowd > CROWD ? CROWDED : NEAR;
  return distance <= near ? 0 : 1/60 + Math.min(1, (distance/near - 1)*2)/60;
};

function decodeMoves(moves) {
  if (!moves) return null;
  const order = moves.bones.map(b => B[b]), clips = {};
  for (const [name, c] of Object.entries(moves.clips)) { const raw = atob(c.data), bytes = Uint8Array.from(raw, ch => ch.charCodeAt(0)); clips[name] = { ...c, data: new Int16Array(bytes.buffer) }; }
  return { order, clips, stride: N * 4 + 3 };
}

/** Stand-in soldier built from boxes with the same bones, for offline play and exports.
 *  Vertex alpha: 1 takes the team tint, 2 is a visor, 3 gives off light. */
export function blockOperator(look) {
  const parts = [], add = (bone, w, h, d, x, y, z, color, mask = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), n = g.attributes.position.count; g.deleteAttribute("uv");
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => i % 4 === 3 ? mask : color[i % 4]), 4));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(n * 4).map((_, i) => i % 4 ? 0 : B[bone]), 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => i % 4 ? 0 : 1), 4)); parts.push(g);
  };
  const { glow, name } = look ?? {}, cloth = look?.cloth ?? [.09, .10, .10], pants = [.16, .14, .11], dark = [.04, .042, .046], plate = [.5, .5, .5];
  add("pelvis", .30, .17, .21, 0, .95, -.03, pants); add("spine_01", .28, .14, .20, 0, 1.08, -.02, dark); add("spine_02", .32, .15, .22, 0, 1.2, -.01, dark); add("spine_03", .37, .22, .24, 0, 1.36, -.02, cloth); add("spine_03", .30, .26, .06, 0, 1.30, .12, plate, 1); add("spine_03", .26, .30, .10, 0, 1.30, -.17, dark);
  add("neck_01", .12, .10, .12, 0, 1.49, -.03, dark); add("head", .20, .24, .23, 0, 1.68, .0, dark); add("head", .23, .13, .26, 0, 1.755, -.01, plate, 1); add("head", .205, .075, .05, 0, 1.68, .105, glow ?? [1, 1, 1], glow ? 3 : 2);
  if (glow) {
    // One silhouette cue each, plus a lit chest and back.
    const kit = look.plate, bar = (bone, w, h, d, x, y, z) => add(bone, w, h, d, x, y, z, glow, 3);
    bar("spine_03", .11, .02, .02, .07, 1.36, .152); bar("spine_03", .02, .19, .02, 0, 1.30, -.222);
    if (name === "Zara") { add("spine_03", .27, .11, .21, 0, 1.52, -.03, kit); add("pelvis", .40, .42, .30, 0, .72, -.05, cloth); bar("pelvis", .41, .015, .31, 0, .52, -.05); }
    if (name === "Kade") { for (const k of [1, -1]) { add("upperarm_" + (k > 0 ? "l" : "r"), .20, .06, .21, k * .26, 1.525, -.068, kit); add("head", .02, .06, .03, k * .045, 1.625, .135, [.7, .62, .46]); } add("head", .21, .085, .06, 0, 1.60, .10, kit); add("spine_03", .05, .72, .05, .04, 1.30, -.25, kit); }
    if (name === "Nyx") { add("head", .235, .26, .25, 0, 1.70, -.015, kit); bar("head", .24, .035, .02, 0, 1.69, .118); add("spine_03", .32, .16, .05, 0, 1.36, .13, kit); }
    if (name === "Riot") { add("head", .27, .30, .22, 0, 1.70, -.03, cloth); add("spine_03", .42, .30, .10, 0, 1.29, .13, cloth); add("spine_03", .40, .035, .02, 0, 1.17, .185, kit); for (const k of [1, -1]) add("upperarm_" + (k > 0 ? "l" : "r"), .19, .08, .22, k * .24, 1.525, -.068, kit); }
    if (name === "Tariq") { add("head", .235, .20, .25, 0, 1.76, -.015, kit); add("neck_01", .30, .13, .28, 0, 1.51, -.01, kit); add("spine_03", .24, .24, .03, .02, 1.36, .165, kit); add("spine_03", .05, .24, .034, .02, 1.36, .166, [.01, .01, .012]); }
    if (name === "Valk") { add("head", .27, .30, .23, 0, 1.70, -.045, cloth); add("pelvis", .36, .17, .28, 0, .90, -.03, cloth); add("spine_03", .20, .18, .07, 0, 1.24, .16, kit); bar("spine_03", .13, .10, .02, 0, 1.24, .197); }
  }
  for (const [s, k] of [["l", 1], ["r", -1]]) {
    add("upperarm_" + s, .30, .115, .125, k * .32, 1.445, -.068, cloth); add("upperarm_" + s, .13, .05, .16, k * .23, 1.51, -.068, plate, 1); add("lowerarm_" + s, .27, .095, .10, k * .61, 1.442, -.07, cloth); add("hand_" + s, .17, .05, .09, k * .83, 1.436, -.05, dark);
    add("thigh_" + s, .15, .41, .17, k * .092, .73, .01, pants); add("calf_" + s, .12, .42, .13, k * .09, .32, -.02, pants); add("calf_" + s, .12, .12, .05, k * .09, .52, .07, plate, 1); add("foot_" + s, .10, .09, .26, k * .09, .046, .035, dark);
  }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}

const skinPars = /* glsl */`
attribute vec4 skinIndex,skinWeight;int aSlot;uniform highp sampler2D uBones;varying vec4 vTint;varying vec4 vGlow;
mat4 boneAt(float i){int x=int(i)*3,y=int(aSlot);vec4 a=texelFetch(uBones,ivec2(x,y),0),b=texelFetch(uBones,ivec2(x+1,y),0),c=texelFetch(uBones,ivec2(x+2,y),0);return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}`;
function skinShader(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\n" + skinPars)
    .replace("#include <skinbase_vertex>", `aSlot=int(getIndirectIndex(gl_DrawID));mat4 skin=boneAt(skinIndex.x)*skinWeight.x+boneAt(skinIndex.y)*skinWeight.y;vTint=texelFetch(uBones,ivec2(${N*3},aSlot),0);vGlow=texelFetch(uBones,ivec2(${N*3+1},aSlot),0);`)
    .replace("#include <skinnormal_vertex>", "objectNormal=mat3(skin)*objectNormal;").replace("#include <skinning_vertex>", "transformed=(skin*vec4(transformed,1.)).xyz;");
}

// Worn kit: cloth and leather fade unevenly, and boots and shins pick up the
// street. Value noise over the atlas, so it costs no texture. Skin stays clean.
const wearPars = /* glsl */`
float wearHash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float wearNoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float near=1.-smoothstep(.35,.9,max(fwidth(p.x),fwidth(p.y)));
  return mix(.5,mix(mix(wearHash(i),wearHash(i+vec2(1,0)),f.x),mix(wearHash(i+vec2(0,1)),wearHash(i+vec2(1,1)),f.x),f.y),near);
}`;
const wearShader = /* glsl */`
      {
        float blotch=wearNoise(vMapUv*58.), crumb=wearNoise(vMapUv*230.), worn=1.-max(skin,max(eye,optic));
        diffuseColor.rgb*=1.+worn*((blotch-.5)*.28+(crumb-.5)*.12);
        roughnessFactor=clamp(roughnessFactor+worn*(blotch-.5)*.2,.14,.96);
        float soil=worn*(1.-smoothstep(.03,.52,vStance+(blotch-.5)*.3))*smoothstep(.2,.75,.55*blotch+.45*crumb);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.17,.115),soil*.82);
        roughnessFactor=mix(roughnessFactor,.94,soil);
        metalnessFactor*=1.-soil;
      }`;

// The grazing rim follows the scene's own key light and the sky overhead, and
// boots, undersides and folds give up a little fill. Skin takes half of both.
const rimShader = (studio, faces) => /* glsl */`
      {
        float upward=(normal*mat3(viewMatrix)).y;
        float nook=mix(.62,1.,smoothstep(0.,.28,vStance))*mix(.74,1.,smoothstep(-.7,.25,upward));
        ${faces ? "nook=mix(nook,1.,.5*skin);" : ""}
        float graze=1.-abs(dot(nonPerturbedNormal,normalize(vViewPosition)));
        float brim=pow(graze,3.2)*smoothstep(.45,.9,graze);
        vec3 halo=vec3(.2,.38,.74)*mix(.3,1.,smoothstep(-.15,.75,upward));
        #if NUM_DIR_LIGHTS > 0
          vec3 key=directionalLights[0].color;
          float top=max(key.r,max(key.g,key.b));
          if(top>0.) halo+=key/top*min(top*.6,1.)*1.2*smoothstep(-.2,.7,dot(nonPerturbedNormal,directionalLights[0].direction));
        #endif
        totalEmissiveRadiance+=halo*brim*nook${faces ? "*(1.-.6*skin)" : ""};
        ${studio ? "" : "totalEmissiveRadiance-=diffuseColor.rgb*.24*(1.-nook);"}
        occlusion=nook;
      }`;

// The low-detail export merges the parts of each gun. Reconnect the UV
// seams once at load, then split out the islands in the magazine well.
// Bounds in mm, gun local (half width, upper limit, back and front limits).
const wells = {
  bx14: [13,64,-179,-86], koi9: [27,32,145,266], m9: [10,16,-24,42],
  vectors: [8,5,-27,16], sunbird: [15,57,-268,-104], magnum: [13,-8,-15,50],
  longbow: [12,76,-210,-82], scout: [13,45,-170,-76],
};
function magazineParts(id, geometry, base) {
  const arm = armOf(id);
  if (!arm.pivot.mag) return;
  const center = arm.sockets.mag[2]*1000;
  const [w,top,lo,hi] = wells[id] ?? [17,46,center-46,center+52];
  const { index, attributes: { position } } = geometry;
  const parent = new Uint32Array(position.count), unique = new Map(), pt = V();
  const outside = new Uint8Array(position.count);
  for (let i=0;i<position.count;i++) {
    pt.fromBufferAttribute(position,i).applyMatrix4(base).multiplyScalar(1000);
    const key = Math.round(pt.x*100)*1e11 + Math.round(pt.y*100)*1e6 + Math.round(pt.z*100);
    const j = unique.get(key) ?? i;
    parent[i] = j; unique.set(key,j);
    outside[i] = Math.abs(pt.x)>w || pt.y>top || pt.z<lo || pt.z>hi;
  }
  function find(i) {
    while (parent[i]!==i) { parent[i]=parent[parent[i]]; i=parent[i]; }
    return i;
  }
  for (let i=0;i<index.count;i+=3) {
    const root = find(index.getX(i));
    parent[find(index.getX(i+1))] = root;
    parent[find(index.getX(i+2))] = root;
  }
  const keep = new Uint8Array(position.count);
  for (let i=0;i<position.count;i++) if (outside[i]) keep[find(i)] = 1;
  const receiver=[], mag=[];
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
    // The Longbow's box is welded to the receiver at its upper edge.
    const separate = id === "longbow" ? !(outside[a] || outside[b] || outside[c]) : !keep[find(a)];
    (separate ? mag : receiver).push(a,b,c);
  }
  if (!mag.length || !receiver.length) return;
  return [receiver,mag].map(indices => {
    const g = new THREE.BufferGeometry().setIndex(indices);
    for (const [name,attr] of Object.entries(geometry.attributes)) g.setAttribute(name,attr);
    return g;
  });
}

export function createOperators({ scene, pack, rig, camera, collision, low = false, capacity = 32, bodies = 8 }) {
  const moves = decodeMoves(pack?.moves), total = capacity + bodies, group = new THREE.Group(); group.name = "operators"; scene.add(group);
  const sources = [], batches = [];
  pack?.operator?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  const street = pack?.street?.getObjectByName("look5")?.material;
  pack?.street?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  const cyber = pack?.cyber?.getObjectByName("look8")?.material;
  pack?.cyber?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  const vanguard = pack?.vanguard?.getObjectByName("look14")?.material;
  pack?.vanguard?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  if (!sources.length) sources.push({ geometry: blockOperator() }, ...LOOKS.slice(CYBER).map(look => ({ name: "look" + look.id, geometry: blockOperator(look) })));
  const map = sources[0].material, studio = capacity === 1;
  const data = new Float32Array((N*3+2)*4*total), texture = new THREE.DataTexture(data, N*3+2, total, THREE.RGBAFormat, THREE.FloatType), uniforms = { uBones: { value: texture } };
  const material = map ? new THREE.MeshStandardMaterial({ map: map.map, normalMap: map.normalMap, roughness: .76 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 });
  const portrait = Object.fromEntries(["uPortrait","uRelief","uRough","uHead","uHeadRelief","uHeadRough"].map(k=>[k,{value:null}]));
  portrait.uBlend = {value:0};
  portrait.uSplit = {value:false};
  const expression = { value: new THREE.Vector2() };
  if (map) {
    material.alphaToCoverage = !low;
  }
  // A single subject binds its mesh's own resident pair in seat(), before
  // the first draw. Only a crowd needs all four atlases in one draw call.
  const atlas = studio ? {} : { uStreet: { value: street?.map ?? map?.map }, uStreetRelief: { value: street?.normalMap ?? map?.normalMap },
    uCyber: { value: cyber?.map ?? map?.map }, uCyberRelief: { value: cyber?.normalMap ?? map?.normalMap },
    uVanguard: { value: vanguard?.map ?? map?.map }, uVanguardRelief: { value: vanguard?.normalMap ?? map?.normalMap } };
  const sample = map ? /* glsl */`
    bool urban=vTint.a>4.5, synth=vTint.a>${CYBER - .5};
    vec2 tile=fract(vMapUv*vec2(2.,synth?3.:2.));
    ${studio ? `
    vec4 texel=texture2D(map,vMapUv,-.32);
    vec3 surface=texture2D(normalMap,vMapUv,-.22).rgb;` : `
    bool vanguard=vTint.a>${VANGUARD - .5};
    vec4 texel=vanguard?texture2D(uVanguard,vMapUv,-.32):synth?texture2D(uCyber,vMapUv,-.32):urban?texture2D(uStreet,vMapUv,-.32):texture2D(map,vMapUv,-.32);
    vec3 surface=(vanguard?texture2D(uVanguardRelief,vMapUv,-.22):synth?texture2D(uCyberRelief,vMapUv,-.22):urban?texture2D(uStreetRelief,vMapUv,-.22):texture2D(normalMap,vMapUv,-.22)).rgb;`}
    float coverage=smoothstep(.075,.26,texel.a);
    if(texel.a<${low ? ".155" : ".078"})discard;
    ${studio ? `if(uBlend>0. && (urban || tile.y<.5)){
      // Rocketbox UVs address one combined chart. Field and street
      // outfits have separate head and body charts on the compact tier.
      bool split=!synth && uSplit;
      vec2 uv=vec2(synth || split ? fract(tile.x*2.) : tile.x,tile.y*(urban?1.:2.));
      bool head=split && tile.x<.5;
      vec3 hd=head?texture2D(uHead,uv,-.22).rgb:texture2D(uPortrait,uv,-.22).rgb;
      vec2 relief=head?texture2D(uHeadRelief,uv,-.18).rg:texture2D(uRelief,uv,-.18).rg;
      float rough=head?texture2D(uHeadRough,uv).r:texture2D(uRough,uv).r;
      texel.rgb=mix(texel.rgb,hd,uBlend);
      surface=mix(surface,vec3(relief,rough),uBlend);
    }` : ""}
    vec2 cell=tile*8.;
    float finish=!urban && max(cell.x,cell.y)<4. ? floor(cell.x)+4.*floor(cell.y) : -1.;
    // Cyber charts mark smoked glass in alpha and light with roughness near zero.
    float optic=synth?1.-smoothstep(.03,.07,abs(texel.a-.627)):float(finish==3. || finish==12.);
    float lamp=synth?1.-smoothstep(.08,.25,surface.b):0.;
    float display=synth?0.:urban?float(tile.x>.5625 && tile.x<.625 && tile.y>.9375):float(finish==4. || finish==15.);
    float eye=vDetail.b;
    float skin=(1.-smoothstep(.015,.049,abs(texel.a-.353)))*(1.-eye);
    float hair=(1.-smoothstep(.305,.347,texel.a))+smoothstep(.378,.405,texel.a)*(1.-smoothstep(.42,.465,texel.a));
    float m=synth?smoothstep(.72,.82,texel.a):clamp((texel.a-.51)*2.05,0.,1.);
    diffuseColor.rgb*=texel.rgb*mix(vDetail.r,1.,.54*max(eye,skin));
  ` : "diffuseColor.rgb*=vColor.rgb;float m=clamp(vColor.a,0.,1.)*step(vColor.a,1.5);";
  patchMaterial(material, rig, { team: sample + (studio ? "diffuseColor.a=1.;" : "diffuseColor.a=1.;float shade=dot(diffuseColor.rgb,vec3(.333))*3.0;diffuseColor.rgb=mix(diffuseColor.rgb,vTint.rgb*shade,m*.98);") });
  // These three switches fully specify the operator patches. Keep the atlas
  // sampling GLSL out of the program key and let Three key the texture slots.
  const program = "bzop30c" + Number(!!map) + Number(studio) + Number(low);
  material.customProgramCacheKey = () => program;
  material.userData.pars = "varying vec4 vTint;varying vec4 vGlow;varying vec3 vDetail;varying float vStance;" + (map ? wearPars : "") + (studio ? "" : "uniform sampler2D uStreet,uStreetRelief,uCyber,uCyberRelief,uVanguard,uVanguardRelief;") +
    (studio && map ? "uniform sampler2D uPortrait,uRelief,uRough,uHead,uHeadRelief,uHeadRough;uniform float uBlend;uniform bool uSplit;" : "");
  material.userData.after = shader => {
    skinShader(shader, uniforms);
    // Height above the soles in metres, from the bind pose. The streamed bodies
    // are quantised from -1 at the sole to 1 at the crown.
    shader.vertexShader = "varying float vStance;\n" + shader.vertexShader.replace("transformed=(skin*vec4(transformed,1.)).xyz;", `$&vStance=${map ? "position.y*.9+.9" : "position.y"};`);
    if (map) {
      Object.assign(shader.uniforms, atlas);
      if (studio) Object.assign(shader.uniforms, portrait);
      shader.uniforms.uExpression = expression;
      shader.vertexShader = "attribute vec3 _detail;varying vec3 vDetail;uniform vec2 uExpression;\n" + shader.vertexShader.replace(
        "transformed=(skin*vec4(transformed,1.)).xyz;", `$&
        vDetail=_detail;
        float lid=(_detail.g-.50196)*2.;
        transformed+=normalize(skin[1].xyz)*(-.011*lid*uExpression.x)
          +normalize(skin[2].xyz)*(.002*abs(lid)*uExpression.x)
          +normalize(skin[0].xyz)*(_detail.b*uExpression.y);`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <roughnessmap_fragment>", `
          float roughnessFactor=mix(clamp(surface.b,.36,.91),.245,eye);
          roughnessFactor=mix(roughnessFactor,.145,optic);`)
        .replace("#include <metalnessmap_fragment>", `
          float metalnessFactor=mix(step(.46,texel.a)*(1.-smoothstep(.38,.51,surface.b))*.55,.76,optic);`)
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a=coverage;");
    }
    if (!studio) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
      #include <normal_fragment_maps>`).replace("#include <emissivemap_fragment>", `
      float range=smoothstep(3.,24.,vViewPosition.z);
      float edge=pow(max(grazing,0.),mix(7.,3.,range));
      totalEmissiveRadiance+=diffuseColor.rgb*.24+vec3(.09,.12,.13)*edge+vGlow.rgb*abs(vGlow.a)*(m*(.32+2.31*range)+edge*(.16+range*.81+.82*step(.01,vGlow.a)));`);
    if (map) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      vec2 xy=(surface.rg*2.-1.)*mix(.86,.53,skin);
      vec3 V=normalize(vViewPosition);
      vec3 baseNormal=normal;
      vec2 thread=vMapUv*vec2(1840.,2110.);
      vec2 footprint=fwidth(thread);
      float detail=1.-smoothstep(.22,.79,max(footprint.x,footprint.y));
      float cloth=step(.42,texel.a)*smoothstep(.58,.77,surface.b);
      if(detail>.001){
        vec2 weave=sin(6.28318*vec2(thread.x+.28*thread.y,thread.y-.19*thread.x));
        xy+=.14*detail*cloth*weave;
        diffuseColor.rgb*=1.+weave.x*weave.y*detail*cloth*.14;
        roughnessFactor+=detail*cloth*weave.y*.058;
      }
      // Band-limit a small, irregular pore pattern in face UV space.
      vec2 pores=vMapUv*5200.;
      float fine=skin*(1.-smoothstep(.22,.87,length(fwidth(pores))));
      if(fine>.001){
        vec2 jitter=sin(pores.yx*2.47+sin(pores*1.78));
        vec2 relief=sin(pores*6.283+jitter*2.4);
        xy+=fine*.066*relief;
        roughnessFactor+=fine*.048*jitter.x;
        diffuseColor.rgb*=1.+fine*.05*relief.x*relief.y;
      }
      normal=normalize(tbn*vec3(xy,sqrt(max(.01,1.-dot(xy,xy)))));
    `).replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=display*diffuseColor.rgb*(urban?(vTint.a>5.5?2.:6.):3.6);
      float fresnel=1.-abs(dot(baseNormal,V));
      totalEmissiveRadiance+=optic*diffuseColor.rgb*(.16+.75*fresnel);
      #if NUM_DIR_LIGHTS > 0
        vec3 L=directionalLights[0].direction;
        vec3 H=normalize(V+L);
        float nl=dot(baseNormal,L);
        float wrap=max(0.,.34+nl)/1.34-max(nl,0.);
        float thin=pow(1.-abs(dot(baseNormal,V)),3.)*max(-nl,0.);
        totalEmissiveRadiance+=skin*diffuseColor.rgb*vec3(1.,.46,.28)*(wrap*.56+thin*.38);
        // Broad primary reflection and a narrower offset sheen along locks.
        vec3 up=viewMatrix[1].xyz;
        vec3 strand=normalize(up-baseNormal*dot(baseNormal,up)+baseNormal*.12);
        float th=dot(strand,H);
        float sheen=.028*exp(-35.*th*th)+.016*exp(-119.*(th-.21)*(th-.21));
        totalEmissiveRadiance+=hair*sheen*max(0.,nl)*vec3(.92,.79,.68);
      #endif`);
    // Light stays lit at any range and in shadow, in the match as in the studio.
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_fragment>", `
      totalEmissiveRadiance+=diffuseColor.rgb*${map ? "lamp*3.4" : "step(2.5,vColor.a)*2.2"};
      float occlusion=1.;${map ? wearShader : ""}${rimShader(studio, !!map)}
      #include <lights_physical_fragment>`).replace("#include <aomap_fragment>", `#include <aomap_fragment>
      reflectedLight.indirectDiffuse*=occlusion; reflectedLight.indirectSpecular*=occlusion;
      reflectedLight.directDiffuse*=mix(1.,occlusion,.5); reflectedLight.directSpecular*=mix(1.,occlusion,.5);`);
    if (!map) shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "");
  };
  // Multi-draw lets the three closest actors select a detailed body
  // independently, even when all players have the same appearance.
  let bodyVertices=0, bodyIndices=0;
  for (const source of sources) {
    const match = /^look(\d+)(_far)?/.exec(source.name);
    const geometry = source.geometry;
    // Street decimation pushed one vertex per top-row LOD into the row below.
    if (source.name === "look5_far" || source.name === "look6_far") {
      const uv = geometry.attributes.uv;
      for (let i=0; i<uv.count; i++) if (uv.getY(i)>=.5) uv.setY(i,.4995);
    }
    const order = source.skeleton?.bones.map(b => B[b.name]) ?? BONES.map((_, i) => i);
    const inverse = source.skeleton?.boneInverses ?? BIND.map(([x,y,z]) => new THREE.Matrix4().makeTranslation(-x,-y,-z));
    const aligned = inverse.every(({ elements: m }) => m[1]===0 && m[2]===0 && m[4]===0 && m[6]===0 && m[8]===0 && m[9]===0);
    batches[match ? Number(match[1])*2+Number(!!match[2]) : 0] = { geometry, order, inverse, aligned, material: source.material };
    bodyVertices += geometry.attributes.position.count; bodyIndices += geometry.index.count;
  }
  const mesh = new THREE.BatchedMesh(total,bodyVertices,bodyIndices,material);
  mesh.frustumCulled = mesh.perObjectFrustumCulled = mesh.sortObjects = false;
  // Rows of the palette already hold world positions.
  mesh.matrixAutoUpdate = false;
  mesh.castShadow = mesh.receiveShadow = true;
  if (map) mesh.renderOrder = 1;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ map: map?.map ?? null, alphaTest: map ? .2 : 0 });
  mesh.customDepthMaterial.onBeforeCompile = shader => {
    skinShader(shader,uniforms);
    // Only the field operators have cut-out cards. The other atlases are solid.
    if (map) shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vTint;")
      .replace("#include <alphatest_fragment>", "if(vTint.a>4.5)diffuseColor.a=1.;\n#include <alphatest_fragment>");
  };
  mesh.customDepthMaterial.customProgramCacheKey = () => "bzdepth";
  batches.forEach(batch => { batch.index = mesh.addGeometry(batch.geometry); });
  // A look whose pack has not arrived borrows a field operator, with its atlas.
  const drawn = look => batches[look*2] ? look : batches[look%5*2] ? look%5 : 0;
  const bodySlots = new Int16Array(total).fill(-1);
  // Guns and attachments share a multi-draw batch, including dropped items.
  const held = new Map(), local = new THREE.Matrix4();
  // The four glove skins are quadrants of one atlas. Equipment has UV zero.
  // A hand instance carries its tile in the unused red multiplier.
  const field = pack?.operator?.getObjectByName("glove_open")?.material;
  const swatch = LOOKS.map(({ id }) => new THREE.Color(1 + id, 1, 1));
  const gloveMap = field && `if(vMapUv.x>0.){
    float tile=floor(vColor.r-.5);
    vec2 quadrant=vec2(mod(tile,2.),floor(tile*.5));
    diffuseColor.rgb*=texture2D(map,.5*(vMapUv+quadrant)).rgb;
    diffuseColor.r/=vColor.r;
  }`;
  const gunMaterial = pack?.lite ? patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, map: field?.map ?? null, normalMap: field?.normalMap ?? null }), rig, { key: field ? "field" : "lite", paint: true, team: gloveMap }) : new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .5, metalness: .4 });
  if (field && pack?.lite) {
    gunMaterial.userData.pars = "uniform sampler2D gloveArm;";
    gunMaterial.userData.uniforms = { gloveArm: { value: field.roughnessMap } };
    gunMaterial.userData.after = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
        if(vMapUv.x>0.){
          vec3 arm=texture2D(gloveArm,vMapUv).rgb;
          diffuseColor.rgb*=arm.r;
          roughnessFactor=max(.48,arm.g);
          vec2 grain=vMapUv*490.;
          float fade=1.-smoothstep(.25,.76,length(fwidth(grain)));
          diffuseColor.rgb*=1.+fade*.092*sin(grain.x*6.28)*sin(grain.y*6.28);
          metalnessFactor=arm.b;
          #include <normal_fragment_maps>
        }`);
    };
  }
  let vertices = 0, indices = 0; const made = [];
  const gloves = [];
  pack?.operator?.traverse(o => { if (o.isMesh && o.name.startsWith("glove_")) gloves.push(o.name); });
  for (const id of [...GUNS, ...gloves, "frag", "knife", "foregrip", "angled", "holo", "scope", "suppressor"]) {
    const src = (id.startsWith("glove_") ? pack.operator : pack?.lite)?.getObjectByName(id); let g, base = new THREE.Matrix4();
    if (src) { g = src.geometry; src.updateMatrixWorld(true); base.copy(src.matrixWorld); }
    else if (armOf(id).built && GUNS.includes(id)) {
      // Same vertex layout as the streamed guns, so it joins their one draw call.
      const like = pack?.lite?.getObjectByName("bx14")?.geometry;
      ({ g, base } = carriedGun(id, like) ?? carriedLauncher(like)); if (!pack?.lite) for (const name of Object.keys(g.attributes)) if (!["position", "normal"].includes(name)) g.deleteAttribute(name);
      made.push(g);
    } else {
      if (pack?.lite || ["foregrip", "angled", "holo", "scope", "suppressor", "knife"].includes(id)) continue;
      const long = id === "frag" ? .07 : isPistol(id) ? .24 : .74;
      g = new THREE.BoxGeometry(.045, .07, long).translate(0, .05, -long * .28); g.deleteAttribute("uv");
    }
    if (field && !id.startsWith("glove_")) {
      // Geometry views share the immutable weapon buffers with the other scenes.
      const view = new THREE.BufferGeometry().setIndex(g.index);
      for (const [name, attr] of Object.entries(g.attributes)) view.setAttribute(name, attr);
      g = view.setAttribute("uv", new THREE.BufferAttribute(new Uint16Array(g.attributes.position.count * 2), 2, true));
    }
    const split = pack?.lite && GUNS.includes(id) && magazineParts(id,g,base);
    if (split) {
      // Keep the intact mesh for normal play and for dropped weapons.
      held.set(id+"_empty",{g:split[0],base});
      held.set(id+"_mag",{g:split[1],base});
      vertices += 2*g.attributes.position.count;
      indices += g.index.count;
    }
    vertices += g.attributes.position.count; indices += g.index.count; held.set(id, { g, base, parts: split && [held.get(id+"_empty"), held.get(id+"_mag")] });
  }
  const guns = new THREE.BatchedMesh(total * 7, vertices, indices, gunMaterial);
  guns.frustumCulled = guns.perObjectFrustumCulled = guns.sortObjects = guns.matrixAutoUpdate = false; guns.receiveShadow = true; group.add(guns,mesh);
  for (const h of held.values()) h.index = guns.addGeometry(h.g);
  let gunCount = 0, allocated = 0, showcase, showcaseKey;
  const colors = [];
  // Gunsmith has one actor and already owns the full textured weapon.
  // Keep the multi-draw path for the entire match, including close encounters.
  function showWeapon(e, camo) {
    const key = showcaseKey, model = pack?.[e.gun], skins = pack?.skins;
    if (!key || e.gun !== key.gun || key.model !== model || key.skins !== skins || key.camo !== camo ||
        key.optic !== e.fit?.optic || key.underbarrel !== e.fit?.underbarrel ||
        key.muzzle !== e.fit?.muzzle || key.magazine !== e.fit?.magazine) {
      showcase?.dispose(); showcaseKey = {gun:e.gun, model, skins, camo, ...e.fit};
      showcase = buildGun(pack, e.gun, e.fit ?? {}, { camo, rig });
      showcase.root.matrixAutoUpdate = false; group.add(showcase.root);
    }
    const mag = showcase.parts.mag;
    if (mag) {
      mag.userData.seated ??= mag.position.clone();
      mag.position.copy(mag.userData.seated).add(magOffset);
    }
    showcase.root.visible = true;
    showcase.root.matrix.copy(gun); showcase.root.matrixWorldNeedsUpdate = true;
  }
  function place(id, matrix, camo, skin = null) { put(held.get(id) ?? held.get(armOf(id).like), matrix, camo, skin); }
  function put(h, matrix, camo, skin = null) {
    if (!h) return;
    local.multiplyMatrices(matrix, h.base);
    const color = skin ?? finishes.get(camo) ?? white;
    if (tape) recordItem(tape, h, color);
    draw(h, color);
  }
  function draw(h, color) {
    if (gunCount >= total * 7) return;
    if (gunCount === allocated) { guns.addInstance(h.index); allocated++; }
    else {
      if (guns.getGeometryIdAt(gunCount) !== h.index) guns.setGeometryIdAt(gunCount, h.index);
      guns.setVisibleAt(gunCount, true);
    }
    if (colors[gunCount] !== color) { colors[gunCount] = color; guns.setColorAt(gunCount, color); }
    guns.setMatrixAt(gunCount++, local); guns.visible = true;
  }

  // Pose working set.
  const rot = Array.from({ length: N }, Q), world = Array.from({ length: N }, Q), pos = Array.from({ length: N }, V), bind = BIND.map(b => new THREE.Vector3(...b)), hips = V(), qa = Q(), qb = Q(), va = V(), vb = V(), vc = V(), vd = V(), ve = V(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), ma = new THREE.Matrix4(), mb = new THREE.Matrix4(), mw = new THREE.Matrix4(), gun = new THREE.Matrix4(), gunQ = Q(), gunP = V(), one = new THREE.Vector3(1, 1, 1);
  const sum = new Float32Array(N * 4), hip = [0, 0, 0];
  function begin() { sum.fill(0); hip[0] = hip[1] = hip[2] = 0; }
  // Live limbs are solved by IK. Only deaths need the complete authored pose.
  const trunk = moves && Array.from({length:N},(_,j)=>j).filter(j=>moves.order[j]<5);
  function mixClip(c, t, w, live = false) {
    const last = c.frames - 1; let f = c.loop ? (t / c.seconds % 1 + 1) % 1 * last : clamp(t / c.seconds, 0, 1) * last; const i = Math.min(last - 1, Math.floor(f)), k = f - i, d = c.data, a = i * moves.stride, b = a + moves.stride;
    for (let n = 0; n < (live ? 5 : N); n++) {
      const j = live ? trunk[n] : n, o = moves.order[j] * 4, p = a + j * 4, q = b + j * 4; let s = w / 32767; if (sum[o] * d[p] + sum[o + 1] * d[p + 1] + sum[o + 2] * d[p + 2] + sum[o + 3] * d[p + 3] < 0) s = -s;
      for (let e = 0; e < 4; e++) sum[o + e] += (d[p + e] + (d[q + e] - d[p + e]) * k) * s;
    }
    for (let e = 0; e < 3; e++) hip[e] += (d[a + N * 4 + e] + (d[b + N * 4 + e] - d[a + N * 4 + e]) * k) * w / 8192;
  }
  function end(n = N) { for (let j = 0; j < n; j++) rot[j].set(sum[j * 4], sum[j * 4 + 1], sum[j * 4 + 2], sum[j * 4 + 3]).normalize(); hips.fromArray(hip); }
  const legs = [[10,1],[18,-1]];
  function gait(phase, speed, low) { // no clips: swing from the hips
    for (const q of rot) q.identity(); const s = Math.sin(phase * 6.283), k = clamp(speed / 6, 0, 1); hips.set(0, .917 - low * .36, -.05);
    for (const [thigh, sg] of legs) { rot[thigh].setFromAxisAngle(X, -low * 1.25 - s * sg * .75 * k); rot[thigh+1].setFromAxisAngle(X, low * 1.7 + Math.max(0, -Math.cos(phase * 6.283) * sg) * 1.1 * k); rot[thigh+2].setFromAxisAngle(X, -low * .45); }
  }
  function solve(n = N) { for (let i = 0; i < n; i++) { const p = PARENT[i]; if (p < 0) { world[i].copy(rot[i]); pos[i].copy(hips); } else { world[i].multiplyQuaternions(world[p], rot[i]); pos[i].copy(bind[i]).sub(bind[p]).applyQuaternion(world[p]).add(pos[p]); } } }
  const basis = (q, d, b) => { vd.copy(b).addScaledVector(d, -b.dot(d)).normalize(); ve.crossVectors(d, vd); ma.makeBasis(d, vd, ve); return q.setFromRotationMatrix(ma); }, armBase = { l: basis(Q(), X.clone(), Z.clone().negate()).invert(), r: basis(Q(), X.clone().negate(), Z.clone().negate()).invert() };
  const S = V(), W = V(), E = V(), D = V(), P = V();
  function reachArm(side, target, pole, handQ) {
    const u = side === "l" ? 7 : 15, l = u + 1, h = u + 2, a = .296, b = .281; S.copy(pos[u]); W.copy(target); D.subVectors(W, S); let len = D.length(); const max = (a + b) * .995; if (len > max) { W.copy(S).addScaledVector(D, max / len); len = max; } D.normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1), sin = Math.sqrt(1 - cos * cos); P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); E.copy(S).addScaledVector(D, cos * a).addScaledVector(P, sin * a);
    va.subVectors(E, S).normalize(); qa.multiplyQuaternions(basis(qb, va, P), armBase[side]); world[u].copy(qa); vb.subVectors(W, E).normalize(); qa.multiplyQuaternions(basis(qb, vb, P), armBase[side]); world[l].copy(qa);
    pos[l].copy(E); pos[h].copy(W); world[h].copy(handQ);
  }
  // Bind frames of the hands: fingers, palm.
  const raised = gripFrame([0,1,0],[0,0,-1]), ledge = gripFrame([0,0,1],[0,1,0]), hl = Q(), hr = Q();
  /** One bone palette row: root x pose x inverse bind, as three rows of an affine matrix. */
  function write(row, root, { order, inverse, aligned }) { // root: entity matrix
    const r = root.elements, r0 = r[0], r1 = r[1], r2 = r[2], r4 = r[4], r5 = r[5], r6 = r[6], r8 = r[8], r9 = r[9], r10 = r[10], r12 = r[12], r13 = r[13], r14 = r[14];
    const upright = aligned && r1===0 && r4===0 && r5===1 && r6===0 && r9===0;
    for (let i = 0, o = row*ROW; i < N; i++, o += 12) {
      const b = order[i], p = pos[b], q = world[b], x = q.x, y = q.y, z = q.z, w = q.w, m = inverse[i].elements;
      const a0 = 1 - 2*(y*y + z*z), a1 = 2*(x*y + z*w), a2 = 2*(x*z - y*w), b0 = 2*(x*y - z*w), b1 = 1 - 2*(x*x + z*z), b2 = 2*(y*z + x*w), c0 = 2*(x*z + y*w), c1 = 2*(y*z - x*w), c2 = 1 - 2*(x*x + y*y);
      // All shipped bind frames are axis-aligned. For a yaw-only root we
      // can omit zero terms without regrouping the remaining products.
      if (upright) {
        const ax=a0*m[0], az=a2*m[0], bx=b0*m[5], bz=b2*m[5], cx=c0*m[10], cz=c2*m[10];
        const px=a0*m[12]+b0*m[13]+c0*m[14]+p.x, pz=a2*m[12]+b2*m[13]+c2*m[14]+p.z;
        data[o]=r0*ax+r8*az+0; data[o+1]=r0*bx+r8*bz+0; data[o+2]=r0*cx+r8*cz+0; data[o+3]=r0*px+r8*pz+r12;
        data[o+4]=a1*m[0]+0; data[o+5]=b1*m[5]+0; data[o+6]=c1*m[10]+0; data[o+7]=a1*m[12]+b1*m[13]+c1*m[14]+p.y+r13;
        data[o+8]=r2*ax+r10*az+0; data[o+9]=r2*bx+r10*bz+0; data[o+10]=r2*cx+r10*cz+0; data[o+11]=r2*px+r10*pz+r14;
        continue;
      }
      for (let j = 0; j < 4; j++) {
        const k = j*4, u = m[k], v = m[k + 1], t = m[k + 2], last = j === 3;
        let px = a0*u + b0*v + c0*t, py = a1*u + b1*v + c1*t, pz = a2*u + b2*v + c2*t;
        if (last) { px += p.x; py += p.y; pz += p.z; }
        data[o + j] = r0*px + r4*py + r8*pz + (last ? r12 : 0);
        data[o + 4 + j] = r1*px + r5*py + r9*pz + (last ? r13 : 0);
        data[o + 8 + j] = r2*px + r6*py + r10*pz + (last ? r14 : 0);
      }
    }
  }

  // A tape holds one solved pose relative to the body, and how fast every bone
  // and held item was moving. Playing it back costs a fraction of solving, and
  // follows the body's own position and heading exactly.
  const ITEMS = 8, ROW = N*12 + 8;
  const newTape = () => ({ ready: false, fresh: true, batch: null, gun: "", fit: null, camo: null, moment: 0, blocked: 0, gap: 0, span: 0, items: 0, held: Array(ITEMS).fill(null), color: Array(ITEMS).fill(null),
    bones: new Float32Array(N*12), boneRate: new Float32Array(N*12), frames: new Float32Array(ITEMS*12), frameRate: new Float32Array(ITEMS*12) });
  let tape = null, span = 0, cosine = 1, sine = 0;
  /** Takes the body's position and heading out of one affine matrix. `down` and `across` step through its rows and columns. */
  function record(from, o, down, across, to, rate, i) {
    let far = 0;
    for (let j = 0; j < 4; j++, i++, o += across) {
      let x = from[o], y = from[o + down], z = from[o + 2*down];
      if (j === 3) { x -= rootP.x; y -= rootP.y; z -= rootP.z; }
      const lx = cosine*x - sine*z, lz = sine*x + cosine*z;
      if (span > 0) {
        const dx = lx - to[i], dy = y - to[i + 4], dz = lz - to[i + 8];
        rate[i] = dx/span; rate[i + 4] = dy/span; rate[i + 8] = dz/span; far = Math.max(far, Math.abs(dx), Math.abs(dy), Math.abs(dz));
      } else rate[i] = rate[i + 4] = rate[i + 8] = 0;
      to[i] = lx; to[i + 4] = y; to[i + 8] = lz;
    }
    return far > .35;
  }
  function recordItem(t, h, color) {
    const n = t.items; if (n >= ITEMS) return;
    // Another item in this place has nothing in common with the last one's motion.
    const keep = span; if (t.held[n] !== h) span = 0;
    if (record(local.elements, 0, 1, 4, t.frames, t.frameRate, n*12)) t.frameRate.fill(0, n*12, n*12 + 12);
    span = keep; t.held[n] = h; t.color[n] = color; t.items++;
  }
  function recordBones(t, row, batch) {
    // A changed body has other bind frames.
    const keep = span; if (t.batch !== batch) span = 0;
    let jump = false; for (let i = 0; i < N; i++) jump = record(data, row*ROW + i*12, 4, 1, t.bones, t.boneRate, i*12) || jump;
    if (jump) t.boneRate.fill(0);
    span = keep; t.batch = batch;
  }
  function replay(t, row, since) {
    const { bones, boneRate, frames, frameRate } = t, x = rootP.x, y = rootP.y, z = rootP.z;
    for (let i = 0, o = row*ROW; i < N*12; i += 12, o += 12) for (let j = 0; j < 4; j++) {
      const k = i + j, a = bones[k] + boneRate[k]*since, b = bones[k + 4] + boneRate[k + 4]*since, c = bones[k + 8] + boneRate[k + 8]*since, last = j === 3;
      data[o + j] = cosine*a + sine*c + (last ? x : 0); data[o + 4 + j] = b + (last ? y : 0); data[o + 8 + j] = cosine*c - sine*a + (last ? z : 0);
    }
    const e = local.elements; e[3] = e[7] = e[11] = 0; e[15] = 1;
    for (let n = 0; n < t.items; n++) {
      for (let j = 0; j < 4; j++) {
        const k = n*12 + j, a = frames[k] + frameRate[k]*since, b = frames[k + 4] + frameRate[k + 4]*since, c = frames[k + 8] + frameRate[k + 8]*since, last = j === 3;
        e[j*4] = cosine*a + sine*c + (last ? x : 0); e[j*4 + 1] = b + (last ? y : 0); e[j*4 + 2] = cosine*c - sine*a + (last ? z : 0);
      }
      draw(t.held[n], t.color[n]);
    }
  }

  const actors = new Map(), corpses = [], root = new THREE.Matrix4(), rootQ = Q(), rootP = V();
  // Only animate the blend envelopes in Three. The shared bone palette below
  // samples locomotion at distance-matched times and still solves foot and hand IK.
  const crossfade = new THREE.AnimationClip("stance", .14, [
    new THREE.NumberKeyframeTrack(".blend", [0, .14], [0, 1], THREE.InterpolateSmooth),
  ]);
  function transition(a, state, dt) {
    if (a.state !== state) {
      if (!a.driver) {
        a.driver = new THREE.Object3D();
        a.driver.blend = 1;
        a.mixer = new THREE.AnimationMixer(a.driver);
        a.fade = a.mixer.clipAction(crossfade).setLoop(THREE.LoopOnce,1);
        a.fade.clampWhenFinished = true;
      }
      a.state = state;
      for (let n = 0; n < WEIGHTS; n++) a.from[n] = a.v[n];
      a.fade.reset().play();
    }
    if (a.fade?.isRunning()) a.mixer.update(dt);
    return a.driver?.blend ?? 1;
  }
  const fresh = tape => ({ phase: Math.random(), v: new Float64Array(STATE), rate: new Float64Array(STATE), from: new Float64Array(WEIGHTS), state: "", driver: null, mixer: null, fade: null,
    born: false, planted: false, hang: 0, land: 0, turn: 0, yaw: 0, stride: 1, recoil: 0, flash: 0, hit: 0, hitX: 0, hitZ: 1, zone: "",
    muzzle: V(), eject: V(), seen: 0, detailed: false, time: 0, who: null, debt: 0, stale: false, tape });
  // Exact critically damped response. At 26 rad/s the 10-90% rise takes 129 ms.
  function spring(a, i, target, dt, decay, omega = 26) {
    const d = a.v[i] - target, v = a.rate[i], u = (v + omega*d)*dt;
    a.rate[i] = (v - omega*u)*decay;
    a.v[i] = target + (d + u)*decay;
  }
  // Each call consumes the targets immediately. Only the interpolated
  // weights belong to an actor.
  const targets = new Float64Array(WEIGHTS);
  /** Phase follows the distance walked on every frame, solved or not, so the feet never drift. */
  function walkOn(a, sp, dt) { a.phase = (a.phase+dt*(sp/a.stride+(sp<.3 ? Math.abs(a.turn)*2.1 : 0)))%1; }
  /** `tick` is the part of `dt` whose steps have not been counted yet. */
  function weigh(a, e, dt, tick = dt) {
    const sp = Math.hypot(e.vx, e.vz), s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = -(e.vx*s + e.vz*c), r = e.vx*c - e.vz*s;
    const move = clamp(sp/1.4,0,1), total = Math.abs(f) + Math.abs(r) || 1;
    const fw = Math.max(0,f)/total*move, mid = clamp((sp-2.6)/1.4,0,1), fast = clamp(sp-6.3,0,1);
    const t = targets, v = a.v;
    t.fill(0);
    if (e.slide > 0) t[SLIDING] = 1;
    else if (!e.grounded) t[AIRBORNE] = 1;
    else if (e.crouch) { t[CROUCHED] = 1-move; t[SNEAK] = move; }
    else {
      t[IDLE] = 1-move; t[WALK] = fw*(1-fast)*(1-mid); t[RUN] = fw*(1-fast)*mid; t[SPRINT] = fw*fast;
      t[BACK] = Math.max(0,-f)/total*move; t[LEFT] = Math.max(0,-r)/total*move; t[RIGHT] = Math.max(0,r)/total*move;
    }
    const state = e.slide > 0 ? "slide" : !e.grounded ? "air" : e.crouch ? "crouch" :
      sp < .4 ? "idle" : sp < 3.3 ? "walk" : sp < 6.8 ? "run" : "sprint";
    if (!a.born) {
      a.born = true; a.yaw = e.yaw; a.state = state;
      v[DZ] = 1; if (sp > .01) { v[DX] = -r/sp; v[DZ] = f/sp; }
      v.set(t); v[FORWARD] = f; v[SPEED] = sp; v[ADS] = studio ? 0 : e.ads || 0; v[RUSH] = e.sprint || 0;
      v[LOW] = e.crouch && !e.slide ? 1 : 0;
    }
    const blend = transition(a,state,dt), decay = Math.exp(-26*dt);
    for (let n = 0; n < WEIGHTS; n++) {
      if (blend < 1) {
        a.rate[n] = 0;
        v[n] = a.from[n]*(1-blend) + t[n]*blend;
      } else if (v[n] || t[n]) spring(a,n,t[n],dt,decay);
      if (v[n] < .0001 && !t[n]) v[n] = a.rate[n] = 0;
    }
    const yaw = e.yaw - a.yaw; a.yaw = e.yaw;
    a.turn = studio ? 0 : clamp(a.turn-Math.atan2(Math.sin(yaw),Math.cos(yaw)), -.84,.84)*Math.exp(-dt*(sp>.3?13:6));
    spring(a,DRIVE,clamp((f-v[FORWARD])*.056,-.14,.19),dt,decay);
    spring(a,FORWARD,f,dt,Math.exp(-18*dt),18);
    spring(a,SPEED,sp,dt,decay);
    spring(a,LOW,e.crouch && !e.slide ? 1 : 0,dt,decay);
    spring(a,ADS,studio ? 0 : e.ads || 0,dt,decay);
    spring(a,RUSH,e.reload || e.slide > 0 ? 0 : e.sprint || 0,dt,decay);
    spring(a,LEAN,clamp(-r*.031,-.19,.19),dt,decay);
    spring(a,PITCH,clamp(e.pitch || 0,-1.2,1.2),dt,Math.exp(-44*dt),44);
    a.hang = e.grounded ? (v[AIRBORNE] ? a.hang : 0) : a.hang+dt;
    if (sp > .01) {
      const direction = Math.exp(-42*dt);
      spring(a,DX,-r/sp,dt,direction,42); spring(a,DZ,f/sp,dt,direction,42);
    }
    const side = Math.abs(v[DX]), speed = Math.min(1,sp/8);
    a.stride = (1.46+speed*2.4)*(1-.21*side)*(1-.21*v[LOW]);
    walkOn(a, sp, tick);
    if (!a.planted && e.grounded && a.seen) a.land = 1;
    a.planted = e.grounded; a.land = Math.max(0,a.land-dt*4.1);
    a.recoil = Math.max(0,a.recoil-dt*8); a.flash = Math.max(0,a.flash-dt); a.hit = Math.max(0,a.hit-dt*5);
  }
  const legAxis = [V().subVectors(bind[11],bind[10]).normalize(), V().subVectors(bind[12],bind[11]).normalize()];
  const legTurn = Q(), spineX = Q(), spineY = Q(), spineZ = Q();
  function step(a, side, mantle, progress, slide) {
    const thigh = side > 0 ? 10 : 18, shin = thigh+1, foot = shin+1;
    const t = (a.phase+(side>0 ? 0 : .5))%1, walk = Math.min(1,a.v[SPEED]/1.25), lateral = Math.abs(a.v[DX])*walk;
    // During stance, phase advances by distance / stride so the sole is
    // stationary in world space. Match that derivative on both ends of swing.
    const travel = (.64+.074*a.v[RUSH]-.265*lateral-.14*a.v[LOW])*walk;
    const contact = travel/a.stride, swing = clamp((t-contact)/(1-contact),0,1);
    const wave = Math.sin(Math.PI*swing), lift = wave*wave;
    const follow = (1-contact)*a.stride*walk*(swing*(1-swing)**7-(1-swing)*swing**7);
    const stride = t < contact ? travel*.5-t*a.stride : travel*(ease(swing)-.5)-follow;
    const raise = Math.sin(Math.PI*clamp((progress-(side>0 ? .16 : .4))*1.9,0,1))*mantle;
    const running = Math.min(1,a.v[SPEED]/5)*(1-lateral)*(1-a.v[LOW]);
    const height = lift*(walk*(.09+running*(.157+.086*a.v[RUSH]+.086*Math.cos(swing*Math.PI))-.045*a.v[LOW])+.13*Math.abs(a.turn));
    W.set(side*(.146-.052*walk+.039*a.v[LOW]+.077*lateral),.098+height,-.056+side*(.084*(1-walk)+.113*lateral));
    if (studio) W.set(side*.193,.098,side*.205-.055);
    W.applyQuaternion(legTurn); W.x += a.v[DX]*stride; W.z += a.v[DZ]*stride;
    if (a.v[AIRBORNE]) {
      const hang = clamp(a.hang/.66,0,1), tuck = Math.sin(hang*Math.PI);
      W.lerp(va.set(side*.147, .105+(side>0 ? .31 : .195)*tuck,side>0 ? .22-.14*hang : -.36+.215*hang),a.v[AIRBORNE]);
    }
    W.y += raise*.32; W.z += raise*.24;
    if (slide) W.lerp(side>0 ? va.set(.148,.106,.874) : va.set(-.297,.114,.31),slide);
    S.copy(pos[thigh]); D.subVectors(W,S); const len = Math.max(.01,D.length()); D.normalize();
    P.set(side*(.055+.34*a.v[LOW]+.38*slide),.23+slide*1.75,1-slide*.82).applyQuaternion(legTurn).addScaledVector(D,-P.dot(D)).normalize();
    const along = clamp((.406**2-.433**2+len*len)/(2*len),0,.4059);
    E.copy(S).addScaledVector(D,along).addScaledVector(P,Math.sqrt(.406**2-along*along));
    world[thigh].setFromUnitVectors(legAxis[0],va.subVectors(E,S).normalize());
    world[shin].setFromUnitVectors(legAxis[1],va.subVectors(W,E).normalize());
    pos[shin].copy(E); pos[foot].copy(W);
    const roll = Math.min(height*4.18,lift*walk*(.32+.39*running+.21*a.v[RUSH]+.51*running*Math.cos(swing*Math.PI)))*(1-slide)*(1-a.v[AIRBORNE]);
    world[foot].setFromAxisAngle(Y,a.turn+side*(.082+.19*a.v[LOW])).multiply(qa.setFromAxisAngle(X,roll+a.v[AIRBORNE]*(side>0 ? .12 : .78)*Math.max(0,1-a.hang)-slide*(side>0?1.25:.32)));
    pos[foot+1].subVectors(bind[foot+1],bind[foot]).applyQuaternion(world[foot]).add(W); world[foot+1].copy(world[foot]);
  }
  const SHOULDERS = [7,15], HANDS = [9,17], UPPER = [0,1,2,3,4,5,6,7,10,14,15,18], stances = moves && STANCES.map(n => moves.clips[n]);
  const magOffset = V(), L = V(), RT = V(), gripL = V(), gripR = V();
  let leftPose, rightPose;
  // The fitted gloves use the first-person grip frames. Keep hand placement
  // independent of the LOD and of quantization in the skinned body.
  function hands(dead, far, throwing, look) {
    if (!gloves.length) return;
    for (const b of HANDS) {
      const pose = dead ? b === 9 ? "open" : "openR" : b === 9 ? leftPose : rightPose;
      put(glove(pose, far), ma.compose(pos[b],world[b],one).premultiply(root), null, swatch[LOOKS[look]?.glove ?? 0]);
      if (b===9 && !dead && throwing>RELEASE && throwing<.92) place("frag",ma);
    }
  }
  const fitted = [new Map(), new Map()];
  function glove(pose, far) {
    const found = fitted[Number(far)]; let h = found.get(pose);
    if (h === undefined) found.set(pose, h = held.get("glove_" + pose + (far ? "_far" : "")) ?? null);
    return h;
  }
  // Add only the change from the first key, so the authored action does
  // not replace locomotion or pull a wrist off its socket.
  function action(name, phase, weight) {
    const clip = moves?.clips[name]; if (!clip || !(phase > 0 && phase < 1)) return;
    const t = phase*(clip.frames-1), frame = Math.floor(t), mix = t-frame, d = clip.data;
    for (let j=1;j<=3;j++) {
      const i = trunk[j]*4, p = i+frame*moves.stride, q = p+moves.stride;
      qa.set(d[p]+(d[q]-d[p])*mix, d[p+1]+(d[q+1]-d[p+1])*mix,
        d[p+2]+(d[q+2]-d[p+2])*mix,d[p+3]+(d[q+3]-d[p+3])*mix).normalize();
      qb.fromArray(d,i).normalize().invert();
      rot[moves.order[trunk[j]]].multiply(qa.multiply(qb).slerp(qb.identity(),1-weight*Math.sin(phase*Math.PI)));
    }
  }
  let count = 0;
  function pose(e, a, dt, time, tick = dt) {
    weigh(a, e, dt, tick); begin();
    if (moves) {
      for (let n = 0; n < WEIGHTS; n++) if (a.v[n]) { const clip = stances[n]; mixClip(clip,CYCLIC[n] ? a.phase*clip.seconds : time+e.id*.7,a.v[n],true); }
      end(5);
    } else gait(a.phase, a.v[SPEED], a.v[LOW]);
    const progress = clamp(e.mantle || 0,0,1), mantle = ease(Math.min(1,progress*4.5,(1-progress)*4.5));
    const react = clamp(e.react || 0,0,1)*(1-mantle), blocked = clamp(e.blocked || 0,0,1);
    const pitch = a.v[PITCH]*(1-blocked), slide = a.v[SLIDING];
    const dip = Math.sin(a.land*Math.PI), gaitWeight = Math.min(1,a.v[SPEED]/5.6)*(1-slide)*(1-a.v[AIRBORNE]);
    const beat = a.phase*Math.PI*2, twist = Math.cos(beat)*gaitWeight*(.115+.07*a.v[RUSH]);
    const breath = (e.breath ?? Math.sin(time*2.65+e.id*2))*(1-gaitWeight)*(1-slide);
    const kick = a.recoil*a.recoil, flinch = a.hit*a.hit;
    const impact = flinch*(a.zone === "lower" ? .2 : a.zone === "head" ? 1 : 1.55);
    if (a.zone === "lower") {
      hips.y -= .078*flinch;
      hips.x -= .045*flinch*a.hitX;
    }
    const tilt = studio ? -.012 : .038+.063*gaitWeight+.039*a.v[LOW]+a.v[DRIVE]*.34+a.v[RUSH]*.051+dip*.067-kick*.038-impact*a.hitZ*.085;
    const bank = -a.v[LEAN]*.34 + impact*a.hitX*.12;
    const hipYaw = a.turn+twist+a.v[DX]*.25*gaitWeight, chestYaw = studio ? .17 : -.29+.12*a.v[RUSH]-.075*a.v[ADS];
    // Counter-rotate the upper spine as the pelvis follows a turn.
    rot[0].slerp(qa.identity(),.78+.22*slide);
    rot[0].premultiply(qb.setFromAxisAngle(Y,hipYaw)).premultiply(qb.setFromAxisAngle(X,-slide*.24));
    spineX.setFromAxisAngle(X,-pitch*.104+tilt*(1-slide)-.11*slide-react*.083+mantle*.11);
    spineZ.setFromAxisAngle(Z,bank+react*.048);
    spineY.setFromAxisAngle(Y,(chestYaw-hipYaw-.67*twist)/3+impact*a.hitX*.093);
    for (let b=1; b<=3; b++) rot[b].slerp(qa,.78+.22*slide).premultiply(spineX).premultiply(spineZ).premultiply(spineY);
    action("throw",1-e.throwing,.58); action("melee",1-e.melee,.66);
    action("reload",e.reload,.55); action("hit",1-a.hit,a.zone === "lower" ? .18 : .55); action("land",1-a.land,.31);
    solve(5);
    pos[10].subVectors(bind[10],bind[0]).applyQuaternion(world[0]).add(pos[0]);
    pos[18].subVectors(bind[18],bind[0]).applyQuaternion(world[0]).add(pos[0]);
    qa.setFromAxisAngle(X,-pitch*.82+mantle*.31-react*.16+.034-.038*a.v[ADS]); world[5].copy(world[4]).slerp(qa,.97);
    if (studio) {
      const t = e.studioTime ?? 0, glance = e.scan ?? Math.sin(t*.84);
      const blink = Math.abs((t + 1.43) % 4.31 - 2.15);
      expression.value.set(Math.max(0, 1 - blink * 8.6), .00068*Math.tanh(5*glance));
      world[5].premultiply(qb.setFromAxisAngle(Y,clamp(Math.sin(e.yaw)*(.7+.19*glance),-.42,.42)+.04*glance));
      world[5].multiply(qb.setFromAxisAngle(X,.023*Math.sin(t*1.32)));
    }
    const cheek = a.v[ADS]*(1-blocked)*(1-slide)*(1-mantle);
    if (a.zone === "head" && flinch) {
      world[5].premultiply(qb.setFromAxisAngle(X,-a.hitZ*flinch*.45));
      world[5].premultiply(qb.setFromAxisAngle(Z,a.hitX*flinch*.39));
    }
    world[5].multiply(qa.setFromAxisAngle(Z,.29*cheek)); solveHead();
    pos[5].y -= studio ? .020 : .035;
    pos[5].x -= .037*cheek; pos[5].z -= .063*cheek;
    pos[15].y += .063*cheek; pos[15].z += .041*cheek;
    const height = e.height ?? STAND+(CROUCH-STAND)*a.v[LOW]+(SLIDE-STAND)*slide;
    const bob = -.033*gaitWeight*Math.cos((a.phase-.12)*Math.PI*4)+breath*.004;
    va.set(0,.12,.1).applyQuaternion(world[5]).add(pos[5]);
    vb.set(.016*Math.sin(beat)*gaitWeight+a.v[LEAN]*.29,height-.17+bob-dip*.105-.034*gaitWeight,(studio ? .052 : .136)-slide*.34+.032*gaitWeight).sub(va);
    for (const b of UPPER) pos[b].add(vb);
    // Keep the pelvis within leg reach, distributing any correction up the spine.
    const y = clamp(pos[0].y,.185,.910-.038*Math.min(1,a.v[SPEED]/1.25)+bob-dip*.105-.034*gaitWeight);
    va.set(-pos[0].x+bank*.25-.022*Math.sin(beat)*gaitWeight,y*(1-slide)+.134*slide-pos[0].y,
      clamp(pos[0].z,-.178,.012)*(1-slide)+.013*slide-pos[0].z);
    pos[0].add(va); pos[10].add(va); pos[18].add(va);
    pos[1].addScaledVector(va,.76); pos[2].addScaledVector(va,.41);
    if (studio) {
      const shift = -.028 + .008*Math.sin(time*.69);
      pos[0].y -= .016;
      pos[0].z -= .008;
      for (const [b] of legs) { pos[b].y -= .016; pos[b].z -= .008; }
      pos[1].y -= .010; pos[2].y -= .005;
      for (const b of UPPER) pos[b].x += shift;
    }
    legTurn.setFromAxisAngle(Y,a.turn);
    step(a,1,mantle,progress,slide); step(a,-1,mantle,progress,slide);

    // Weapon and grip sockets share a rigid frame. The stock seats against the
    // rear shoulder, while the opposite clavicle rolls forward under load.
    const arm = armOf(e.gun), pistol = isPistol(e.gun) && !arm.foregrip, up = a.v[RUSH]*(1-a.v[ADS]), reload = e.reload || 0;
    const bull = arm.hold === "bullpup", ready = 1-a.v[ADS];
    const sway = Math.sin(beat)*gaitWeight*ready;
    const optic = e.fit?.optic, sockets = arm.sockets;
    const sight = optic === "scope" ? sockets.native?.[1] ?? sockets.optic[1]+.0365 :
      optic === "holo" ? sockets.optic[1]+.036 : optic === "reflex" ? sockets.optic[1]+.040 : sockets.iron[1];
    gunP.set(-.031-.036*cheek-ready*.079+sway*.028,
      -sight-ready*(pistol ? .204 : .146)+breath*.004,
      (pistol ? .52 : bull ? .35 : .264)-kick*.049).applyQuaternion(qa.setFromAxisAngle(X,-pitch));
    gunP.add(pos[5]); gunP.y += .12-.014*cheek+kick*.018+slide*.052; gunP.x -= impact*a.hitX*.075; gunP.z += slide*.118;
    gunQ.setFromAxisAngle(X,-pitch-kick*.106+ready*.135+sway*.034);
    let roll = -.076*ready, yawG = .05*ready;
    if (up > .001) {
      const m = pistol ? .5 : 1;
      gunQ.multiply(qb.setFromAxisAngle(X,up*.53*m)); yawG += up*.77*m; roll -= up*.21;
      gunP.lerp(va.set(-.15+sway*.048,.02+sway*.036,.32).add(pos[3]),up*.93);
    }
    if (reload) {
      const k = Math.sin(reload*Math.PI);
      roll -= k*.74; yawG += k*.24; gunQ.multiply(qb.setFromAxisAngle(X,-k*.47));
      gunP.y += .025*k; gunP.x -= .066*k; gunP.z -= .056*k;
    }
    if (e.melee > 0) {
      const k = Math.sin(clamp(e.melee,0,1)*Math.PI);
      gunP.z += k*.14; gunP.y += k*.09; yawG += k*.63;
    }
    gunQ.premultiply(qb.setFromAxisAngle(Y,yawG)).multiply(qb.setFromAxisAngle(Z,roll)).multiply(qb.setFromAxisAngle(Y,Math.PI));
    if (blocked) {
      const tuck = 1-(1-blocked)**4;
      gunP.lerp(va.set(-.235,pos[3].y-.056,.17),tuck);
      gunQ.setFromAxisAngle(X,(-pitch+up*.53)*(1-tuck)-1.62*tuck).multiply(qb.setFromAxisAngle(Y,Math.PI));
    }
    if (studio) {
      gunP.set(pistol ? -.056 : -.018, -.062 + breath*.004, pistol ? .328 : bull ? .345 : .282).add(pos[3]);
      gunQ.setFromAxisAngle(Y, pistol ? .64 : 1.12)
        .multiply(qb.setFromAxisAngle(X,.28 + breath*.007)).multiply(qb.setFromAxisAngle(Y,Math.PI));
    }
    gun.compose(gunP,gunQ,one);
    const under = e.fit?.underbarrel, vertical = under === "foregrip", angled = under === "angled";
    const solved = pack?.moves?.grips?.[e.gun] ?? pack?.moves?.grips?.bx14;
    const sling = mantle*(1-a.v[ADS])*clamp(1-a.recoil*3,0,1);
    if (solved) {
      const r = solved.right, l = (vertical || angled ? solved[under] : null) ?? solved.left;
      rightPose = sling > .25 ? "openR" : r.name;
      leftPose = mantle > .25 || slide*(1-a.v[ADS]) > .46 || react > .15 || e.throwing > .08 && e.throwing <= RELEASE ? "open" :
        e.throwing > RELEASE || reload > .1 && reload < .89 ? "fist" : l.name;
      hr.fromArray(r.q).normalize().premultiply(gunQ); hl.fromArray(l.q).normalize().premultiply(gunQ);
      RT.fromArray(r.p).multiplyScalar(.001).applyMatrix4(gun);
      L.fromArray(l.p).multiplyScalar(.001).applyMatrix4(gun);
    } else {
      rightPose = "bx14_right"; leftPose = "bx14_left";
      const grips = handSockets(arm,gripR,gripL,vertical ? 1 : angled ? .35 : 0,vertical || angled ? arm.sockets.under : arm.sockets.left);
      if (vertical || angled) gripL.y -= vertical ? .055 : .03;
      hr.multiplyQuaternions(gunQ,grips.qr); hl.multiplyQuaternions(gunQ,grips.ql);
      RT.set(-.098,.004,0).applyQuaternion(hr).add(gripR.applyMatrix4(gun));
      L.set(-.098,.004,0).applyQuaternion(hl).add(gripL.applyMatrix4(gun));
    }
    // Keep a minimum elbow opening when a long stock pitches down.
    // Move the entire weapon assembly so both socket transforms remain exact.
    va.subVectors(RT,pos[15]);
    const clearance = va.length();
    if (clearance < .158) {
      va.multiplyScalar(.158/Math.max(.001,clearance)-1);
      RT.add(va); L.add(va); gunP.add(va); gun.setPosition(gunP);
    }
    for (const b of SHOULDERS) {
      const target = b===7 ? L : RT;
      va.subVectors(target,pos[b]);
      const distance = va.length();
      if (distance > .48) {
        const reach = Math.min(.064,(distance-.48)*.53);
        pos[b].addScaledVector(va,reach/distance);
        world[b-1].premultiply(qa.setFromAxisAngle(Y,(b===7 ? -1 : 1)*reach*4));
      } else if (distance < .19) pos[b].addScaledVector(va,-Math.min(.042,.19-distance)/Math.max(.001,distance));
    }
    for (const b of SHOULDERS) {
      va.subVectors(pos[b],b===7 ? L : RT);
      const d = va.lengthSq();
      if (d <= .568**2) continue;
      va.multiplyScalar(1-.568/Math.sqrt(d));
      L.add(va); RT.add(va); gunP.add(va); gun.setPosition(gunP);
    }
    magOffset.set(0,0,0);
    if (reload > 0 && reload < 1) {
      const t = reload, grip = ease(clamp(Math.min(t,1-t)*5,0,1));
      const grasp = pack?.moves?.grips?.bx14?.foregrip;
      hl.slerp(qa.multiplyQuaternions(gunQ,grasp ? qb.fromArray(grasp.q).normalize() : pole),grip);
      const mag = vb.fromArray(arm.sockets.mag).add(vc.set(-.046,-.012,.064)).applyMatrix4(gun);
      // A steep pitch can take the well beyond the support arm. Bring
      // the gun in for the exchange before solving the magazine trajectory.
      va.subVectors(pos[7],mag);
      const d = va.length();
      if (d>.557) {
        va.multiplyScalar((1-.557/d)*grip);
        RT.add(va); L.add(va); mag.add(va); gunP.add(va); gun.setPosition(gunP);
      }
      if (t<.24) L.lerp(mag,ease(t/.24));
      else if (t<.73) {
        // Extract straight down before bringing the magazine to the belt.
        const out = Math.sin((t-.24)*Math.PI/.49)**2;
        const belt = va.set(.227,-.255,.253).add(pos[3]);
        L.copy(mag).addScaledVector(vc.set(0,-.176,0).applyQuaternion(gunQ),ease(Math.min(1,out*3)));
        L.lerp(belt,ease(clamp((out-.18)/.82,0,1)));
        L.sub(pos[7]).clampLength(.128,.568).add(pos[7]);
        if (arm.pivot.mag) magOffset.subVectors(L,mag).applyQuaternion(qa.copy(gunQ).invert());
      } else L.lerp(mag,ease((1-t)/.27));
    }
    if (e.throwing > 0) {
      const t = clamp(1-e.throwing,0,1), arc = ease(clamp((t-.28)/.46,0,1)), weight = Math.sin(t*Math.PI);
      va.set(.35,.24,-.16).lerp(vb.set(.09,.22,.54),arc).add(pos[3]); va.y += .19*Math.sin(arc*Math.PI);
      L.lerp(va,weight); hl.slerp(raised,weight);
    }
    if (slide) { const brace = slide*(1-a.v[ADS]); L.lerp(va.set(.338,.096,-.065),brace); hl.slerp(ledge,brace); }
    if (react) { L.lerp(va.set(.27,pos[5].y+.006,.235),react); hl.slerp(raised,react); }
    if (mantle) {
      const pull = ease(clamp((progress-.16)*1.5,0,1)), y = pos[5].y+.24-pull*.66, z = .43-pull*.28;
      L.lerp(va.set(.236,y,z),mantle); RT.lerp(va.set(-.236,y,z),sling);
      hl.slerp(ledge,mantle);
      hr.slerp(ledge,sling);
      gunP.lerp(va.set(.145,-.064,-.39).applyQuaternion(world[3]).add(pos[3]),sling);
      gunQ.slerp(qa.copy(world[3]).multiply(qb.setFromAxisAngle(Z,.52)).multiply(qb.setFromAxisAngle(X,1.57)),sling);
      gun.compose(gunP,gunQ,one);
    }
    if (!gloves.length) hr.multiply(qa.setFromAxisAngle(Y,Math.PI));
    reachArm("r",RT,vc.set(-.61,-1,-.36),hr); reachArm("l",L,vc.set(.54,-1,-.24-blocked*.5),hl);
  }
  function solveHead() { pos[5].copy(bind[5]).sub(bind[4]).applyQuaternion(world[4]).add(pos[4]); for (const u of SHOULDERS) { const c = u - 1; world[c].copy(world[3]); pos[c].copy(bind[c]).sub(bind[3]).applyQuaternion(world[3]).add(pos[3]); pos[u].copy(bind[u]).sub(bind[c]).applyQuaternion(world[c]).add(pos[c]); } }
  let viewer, eye, cheap, free;
  const nearest = [null,null,null], distance = new Float64Array(3);
  function consider(e, detailed) {
    let d = eye ? (eye.x-e.x)**2 + (eye.y-e.y)**2 + (eye.z-e.z)**2 : 0;
    // A small overlap prevents flicker at 15 m and at a tie for third.
    if (detailed) d *= .88;
    if (d >= distance[2]) return;
    let j = 2;
    while (j && d < distance[j-1]) {
      distance[j] = distance[j-1]; nearest[j] = nearest[j-1]; j--;
    }
    nearest[j] = e; distance[j] = d;
  }
  function selectDetail(entities, hidden) {
    nearest.fill(null); distance.fill(15*15);
    let crowd=0;
    if (!cheap || spread) for (const e of entities) if (e.alive && e.id !== hidden) {
      crowd++;
      if (!cheap) consider(e, actors.get(e.id)?.detailed);
    }
    if (!cheap) for (const c of corpses) consider(c, c.detailed);
    return crowd;
  }
  /** Takes the next body slot and its colours. Returns the mesh it draws. */
  function seat(e, power, actor=e) {
    const far = !nearest.includes(e);
    actor.detailed = !far;
    const look = drawn(e.look ?? 0), batch = batches[look*2 + Number(far)] ?? batches[look*2];
    if (studio && batch.material) {
      material.map = batch.material.map;
      material.normalMap = batch.material.normalMap;
    }
    if (bodySlots[count]!==batch.index) {
      if (bodySlots[count]<0) mesh.addInstance(batch.index); else mesh.setGeometryIdAt(count,batch.index);
      bodySlots[count] = batch.index;
    }
    mesh.setVisibleAt(count,true);
    const hostile = free || (viewer === undefined ? !(e.team & 1) : viewer !== e.team);
    const t = hostile ? ENEMY : TEAM[1];
    const offset = count*ROW + N*12;
    data[offset]=t.tint[0]; data[offset+1]=t.tint[1]; data[offset+2]=t.tint[2]; data[offset+3]=look;
    data[offset+4]=t.glow[0]; data[offset+5]=t.glow[1]; data[offset+6]=t.glow[2];
    data[offset+7] = hostile ? -power : power;
    seated.far = far; seated.look = look; count++;
    return batch;
  }
  const seated = { far: false, look: 0 };
  function stamp(e, batch) {
    write(count - 1, root, batch);
    if (tape) recordBones(tape, count - 1, batch);
    hands(!e.alive, seated.far, e.throwing, seated.look);
  }
  function stand(x, y, z, yaw) {
    cosine = Math.cos(yaw + Math.PI); sine = Math.sin(yaw + Math.PI);
    rootQ.setFromAxisAngle(Y, yaw + Math.PI); root.compose(rootP.set(x, y, z), rootQ, one);
  }

  // Anyone outside the picture is neither posed nor drawn. The test covers the
  // held weapon, and the way their shadow falls until it meets the lowest floor.
  const clip = new THREE.Matrix4(), frustum = new THREE.Frustum();
  let cull = false, spread = false, sun = null, lowest = 0, lens = 1;
  function inView(x, y, z, radius) {
    const reach = sun ? clamp((y + 2.5 - lowest)/Math.max(.15, sun.y), 0, 160) : 0;
    // The four side planes meet at the lens, so they also reject what is behind it.
    for (let i = 0; i < 4; i++) {
      const { normal: n, constant } = frustum.planes[i], d = n.x*x + n.y*y + n.z*z + constant;
      if (d < -radius && d - reach*(sun ? n.x*sun.x + n.y*sun.y + n.z*sun.z : 0) < -radius) return false;
    }
    return true;
  }
  /** Solves the pose and everything in the hands. The palette row is written by the caller. */
  function sockets(e, a) {
    gun.premultiply(root);
    const s = armOf(e.gun).sockets;
    a.muzzle.fromArray(s.muzzle).applyMatrix4(gun); a.eject.fromArray(s.eject).applyMatrix4(gun);
    a.stale = false; a.seen = 1;
    return s;
  }
  function attach(id, socket) { place(id, mb.makeTranslation(socket[0], socket[1], socket[2]).premultiply(gun)); }
  /** Brings the muzzle and ejection port of someone unseen, or between two solved poses, up to date. */
  function catchUp(a) {
    if (!a?.stale) return;
    const e = a.who, elapsed = a.time;
    pose(e, a, 0, elapsed); stand(e.x, e.y, e.z, e.yaw); sockets(e, a);
  }
  // Whatever starts or ends at once is shown at once, and short, sweeping moves are never spread out.
  const moment = e => (e.grounded ? 1 : 0) | (e.crouch ? 2 : 0) | (e.slide > 0 ? 4 : 0) | (e.reload > 0 ? 8 : 0);
  const sweeping = e => e.mantle > 0 || e.throwing > 0 || e.melee > 0;
  function operator(e, a, dt, time, crowd) {
    a.who = e;
    if (cull && !inView(e.x, e.y + .95, e.z, 1.75)) {
      a.debt += dt; a.stale = true; a.time = time;
      if (a.tape) a.tape.ready = false;
      // Springs and stride go on at a low rate far away, and at full rate up close so nobody peeks in mid-blend.
      const close = (eye.x-e.x)**2 + (eye.y-e.y)**2 + (eye.z-e.z)**2 <= CROWDED*CROWDED;
      if (!a.born || close || a.debt >= .1) { weigh(a, e, a.debt, dt); a.debt = 0; a.seen = 1; }
      else walkOn(a, Math.hypot(e.vx, e.vz), dt);
      return;
    }
    const camo = e.camo ?? e.loadout?.camos?.[e.gun];
    const gap = spread && !sweeping(e) ? poseGap(Math.sqrt((eye.x-e.x)**2 + (eye.y-e.y)**2 + (eye.z-e.z)**2)*lens, crowd) : 0;
    const now = moment(e), batch = seat(e, e.shield > 0 ? .8 + Math.sin(time * 14) * .2 : 1, a);
    stand(e.x, e.y, e.z, e.yaw);
    let t = null;
    if (gap) {
      t = a.tape ??= newTape();
      // The nearest whole number of frames, so that a 30 Hz pose holds for exactly two frames at 60 Hz.
      if (t.ready && t.batch === batch && t.gun === e.gun && t.fit === e.fit && t.camo === camo && t.moment === now && Math.abs((e.blocked || 0) - t.blocked) < .04 && a.debt + dt*1.5 < t.gap) {
        a.debt += dt; a.time = time; a.stale = true; walkOn(a, Math.hypot(e.vx, e.vz), dt);
        // Motion is never carried on for longer than it was measured over.
        replay(t, count - 1, Math.min(a.debt, t.span)); return;
      }
    } else if (a.tape) a.tape.ready = false;
    const since = a.debt + dt; a.debt = 0; a.time = time;
    if (t) {
      span = t.ready && t.gun === e.gun && t.moment === now ? since : 0; t.span = span;
      // It takes two poses to know the motion. The first gap then differs from
      // actor to actor, which spreads the work over the frames.
      t.gap = !span ? 0 : t.fresh ? gap*(.25 + .75*(e.id*.618034%1)) : gap; t.fresh = !span;
      t.items = 0; tape = t;
      t.ready = true; t.gun = e.gun; t.fit = e.fit; t.camo = camo; t.moment = now; t.blocked = e.blocked || 0;
    }
    pose(e, a, since, time, dt); stamp(e, batch);
    const s = sockets(e, a);
    if (studio) showWeapon(e, camo);
    else {
      const parts = magOffset.lengthSq()>0 && held.get(e.gun)?.parts;
      if (parts) { put(parts[0],gun,camo); put(parts[1],mb.makeTranslation(magOffset).premultiply(gun),camo); }
      else place(e.gun, gun, camo);
      if (e.fit && pack?.lite) {
        const { optic, underbarrel, muzzle } = e.fit;
        if (optic === "holo" || optic === "reflex") attach("holo", s.optic);
        else if (optic === "scope" && !s.native) attach("scope", s.optic);
        if (s.under && held.has(underbarrel)) attach(underbarrel, s.under);
        if (muzzle === "suppressor") attach("suppressor", s.muzzle);
      }
    }
    tape = null;
  }
  function corpse(c, dt) {
    const k = Math.exp(-dt * 3); c.x += c.vx * (1-k)/3; c.z += c.vz * (1-k)/3; c.vx *= k; c.vz *= k; const sink = Math.max(0, c.age - 7.6) * .32;
    // Follow the floor under the moving body, including a drop off a ledge.
    if (collision && (c.age < 2 || c.y > c.floor)) {
      const floor = collision.ground(c.x,c.y,c.z,.22,.04,false);
      if (Number.isFinite(floor)) c.floor = floor;
      c.vy -= 15*dt; c.y = Math.max(c.floor,c.y+c.vy*dt);
      if (c.y === c.floor) c.vy = 0;
    }
    c.gv -= 12*dt; c.gy = Math.max(c.floor+.035-sink,c.gy+c.gv*dt);
    if (cull && !inView(c.x, c.y + .7, c.z, 2.6)) return;
    const batch = seat(c, Math.max(0, .5 - c.age * .5));
    stand(c.x, c.y - sink, c.z, c.yaw);
    // Skip the lead-in and finish each fall by the last grounded key at 1.1 s.
    const fall = moves?.clips[c.clip], t = c.clip === "deathA" ? 1.44+c.age*2.9 : c.age*(c.clip === "deathB" ? 1.6 : 2.06);
    // Once the fall has played out, the same pose serves until the body is gone.
    const settled = moves && c.age >= .14 && t >= fall.seconds;
    if (settled && c.tape?.batch === batch) replay(c.tape, count - 1, 0);
    else {
      if (moves) { begin(); mixClip(fall, t, 1); end(); solve(); }
      else { gait(0, 0, 0); solve(); root.multiply(mb.makeRotationX(-Math.min(1.5, c.age * 4))); }
      if (c.start && c.age < .14) {
        const blend = 1-ease(c.age/.14);
        for (let b=0;b<N;b++) { pos[b].lerp(c.start[b],blend); world[b].slerp(c.rotation[b],blend); }
      }
      if (settled) { tape = c.tape ??= newTape(); tape.items = 0; span = 0; }
      stamp(c, batch); tape = null;
    }
    const drop = ease(clamp(c.age/.54,0,1));
    gunP.set(c.x+(c.release?.x ?? 0)+Math.sin(c.spin)*.47*drop,c.gy,c.z+(c.release?.z ?? 0)+Math.cos(c.spin)*.47*drop);
    gunQ.setFromAxisAngle(Y,c.spin).multiply(qb.setFromAxisAngle(Z,Math.PI/2));
    if (c.held) gunQ.slerp(c.held,1-drop);
    place(c.gun,gun.compose(gunP,gunQ,one),c.camo);
  }

  return {
    group, mesh, actors, portrait, feet: [pos[12],pos[20]],
    fire(id) { const a = actors.get(id); if (a) { a.recoil = 1; a.flash = .05; if (a.tape) a.tape.gap = 0; } },
    hurt(id, dx = 0, dz = 0, zone = "upper") {
      const a = actors.get(id); if (!a) return;
      const yaw = a.yaw || 0, mag = Math.hypot(dx,dz);
      if (a.tape) a.tape.gap = 0;
      a.zone = zone; a.hit = 1; a.hitX = mag ? (dx*Math.cos(yaw)-dz*Math.sin(yaw))/mag : 0;
      a.hitZ = mag ? (dx*Math.sin(yaw)+dz*Math.cos(yaw))/mag : 1;
    },
    muzzle(id, out) { const a = actors.get(id); if (!a?.seen) return null; catchUp(a); return out.copy(a.muzzle); },
    /** Leaves a body where someone died. */
    fall(e, team, ffa, from) {
      const dx = e.x - from.x, dz = e.z - from.z;
      const kick = (e.head ? 2.6 : 1.9)/(Math.hypot(dx,dz) || 1);
      let vx = e.vx*.35 + dx*kick, vz = e.vz*.35 + dz*kick;
      // With drag 3/s the total travel is speed/3. Stop the root short of walls.
      const speed = Math.hypot(vx,vz);
      const wall = speed && collision?.raycast(e.x,e.y+.56,e.z,vx/speed,0,vz/speed,speed/3+.18);
      if (wall) {
        const limit = clamp((wall.t-.18)*3/speed,0,1);
        vx *= limit; vz *= limit;
      }
      const c = { look: e.look, id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw, team, ffa, age: 0, clip: ["deathA", "deathB", "deathC"][Math.floor(Math.random() * 3)], gun: e.gun, camo: e.camo ?? e.loadout?.camos?.[e.gun], vx, vz, gy: e.y + 1.1, gv: 1.2, spin: Math.random() * 3, floor: e.y, vy: 0 };
      const a = actors.get(e.id);
      if (a?.seen) {
        c.detailed = a.detailed;
        pose(e,a,a.debt,a.time,0); a.debt = 0;
        if (moves) { c.start = pos.map(v=>v.clone()); c.rotation = world.map(q=>q.clone()); }
        rootQ.setFromAxisAngle(Y,e.yaw+Math.PI);
        c.release = gunP.clone().applyQuaternion(rootQ); c.gy = e.y+c.release.y;
        c.held = gunQ.clone().premultiply(rootQ);
      }
      if (corpses.length >= bodies) corpses.shift(); corpses.push(c);
      return c;
    },
    clear() { corpses.length = 0; actors.clear(); },
    /**
     * Camera defaults to the hidden player. Set low for the mobile LOD. `cull` skips whoever is outside
     * the camera's view and `spread` spaces out the poses of distant operators; both need current camera matrices.
     * `sunDir` points at the light that casts operator shadows, or is null when there are none, and `floor` is the
     * lowest walkable height.
     */
    update(entities, dt, time, { hidden = -1, ffa = false, view, camera: cam = camera, low: lowQuality = low, cull: culling = false, spread: spreading = false, sunDir = null, floor = 0 } = {}) {
      const posed = Boolean(cam?.projectionMatrix);
      cull = culling && posed; spread = spreading && posed && Boolean(moves); sun = sunDir; lowest = floor;
      if (cull || spread) {
        group.matrixAutoUpdate = false; // a match never moves its crowd as a whole
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        lens = Math.min(1, 1/(cam.projectionMatrix.elements[5]*LENS));
      }
      viewer = view; free = ffa; cheap = lowQuality; eye = cam?.position;
      if (!eye) for (const e of entities) if (e.id===hidden) { eye=e; break; }
      const previousBodies=count, crowd=selectDetail(entities,hidden);
      if (showcase) showcase.root.visible = false;
      const previous = gunCount; gunCount = count = 0;
      for (let i = 0; i < entities.length; i++) {
        const e = entities[i]; let a = actors.get(e.id); if (!a) actors.set(e.id, a = fresh(null));
        if (!e.alive) { if (a.born) { if (a.tape) a.tape.ready = false; actors.set(e.id, fresh(a.tape)); } continue; }
        if (e.id === hidden) { a.seen = 0; a.stale = false; weigh(a, e, dt + a.debt, dt); a.debt = 0; continue; }
        if (count >= capacity) break;
        operator(e, a, dt, time, crowd);
      }
      for (let i = corpses.length - 1; i >= 0; i--) {
        const c = corpses[i]; c.age += dt; if (c.age > 9) { corpses.splice(i, 1); continue; }
        corpse(c, dt);
      }
      for (let i=count;i<previousBodies;i++) mesh.setVisibleAt(i,false);
      mesh.visible=count>0;
      if (count) texture.needsUpdate = true;
      guns.visible = gunCount > 0;
      for (let i = gunCount; i < previous; i++) guns.setVisibleAt(i, false);
    },
    dispose() {
      showcase?.dispose(); texture.dispose(); gunMaterial.dispose(); guns.dispose();
      mesh.customDepthMaterial.dispose(); mesh.material.dispose(); mesh.dispose();
      if (!map) for (const source of sources) source.geometry.dispose();
      made.forEach(g => g.dispose());
      if (!pack?.lite) for (const [id,h] of held) if (!id.startsWith("glove_")) h.g.dispose();
      group.removeFromParent();
    },
  };
}
