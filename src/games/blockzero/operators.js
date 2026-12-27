// Operators. All combatants and fallen bodies use instanced, GPU-skinned
// meshes: poses are blended from clips on the CPU, aim and hands are solved with
// IK against the held gun, and bone matrices go to the shader in one texture.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fieldGear, materialTile } from "./field-gear.js";
import { patchMaterial } from "./world.js";
import { buildGun } from "./gunmodel.js";
import { CAMOS } from "./awards.js";
import { FRAG, GUNS } from "./weapons.js";
import { carriedLauncher } from "./ordnance.js";
import { armOf, isPistol } from "./arms.js";
import { STAND, CROUCH, SLIDE } from "./sim.js";

export const LOOKS = [
  { id: 0, name: "Vex", role: "Breacher", bio: "First through the door. Amber ballistic glass cuts the glare on the range." },
  { id: 1, name: "Kira", role: "Recon", bio: "Scans the flanks through twin night optics. Keeps a low profile under a field hood." },
  { id: 2, name: "Brig", role: "Vanguard", bio: "Anchors the crossing in a reinforced face shield and layered shoulder plates." },
  { id: 3, name: "Nova", role: "Skirmisher", bio: "Moves between cover with a light exoshell and a wraparound tactical display." },
  { id: 4, name: "Ash", role: "Marksman", bio: "Watches the long lane from under a desert hood. Carries spare rounds across the chest." },
  { id: 5, name: "Fang", role: "Skirmisher", bio: "Violet optics and a split urban print. Cuts through the alleys behind Spire Avenue." },
  { id: 6, name: "Crimson", role: "Breacher", bio: "Red hood, black nylon and a gold dial. First up the fire escape." },
  { id: 7, name: "Ace", role: "Recon", bio: "Tracks movement across the balconies. Keeps his shades tucked in at sunset." },
  // The cyber cast. accent colours the picker, glow drives the offline stand-in,
  // cloth and plate its two materials.
  { id: 8, name: "Zara", role: "Netrunner", bio: "Reads a building through its wiring. The collar traces light up when she is inside your network.", accent: "#2df4ff", glow: [.03, .90, 1], glove: 3, cloth: [.012, .013, .016], plate: [.03, .034, .04] },
  { id: 9, name: "Kade", role: "Neon Ronin", bio: "One blade, one mask, no crew. Blinks through the gap before the embers fade.", accent: "#ff8a1e", glow: [1, .25, .012], glove: 2, cloth: [.017, .019, .083], plate: [.022, .022, .026] },
  { id: 10, name: "Nyx", role: "Ghost Synth", bio: "White shell, no heartbeat on the scanners. Runs on stims and a magenta sightline.", accent: "#ff2fae", glow: [1, .028, .42], glove: 3, cloth: [.008, .009, .011], plate: [.72, .75, .78] },
  { id: 11, name: "Riot", role: "Cyber Enforcer", bio: "Tagged visor, hazard plates, heaviest vest on the block. Clears a room in clusters.", accent: "#ff6a10", glow: [1, .145, .005], glove: 3, cloth: [.015, .016, .017], plate: [.84, .40, .008] },
  { id: 12, name: "Tariq", role: "Cyber Sentinel", bio: "Keffiyeh over olive plate, amber glass over steady eyes. Holds the line he sets down.", accent: "#ffa21a", glow: [1, .36, .01], glove: 0, cloth: [.034, .037, .015], plate: [.83, .82, .78] },
  { id: 13, name: "Valk", role: "Exo Recon", bio: "Cold-weather exoshell with a thermal core. Spots a pulse through snow, smoke or steel.", accent: "#7fe9ff", glow: [.21, .81, 1], glove: 2, cloth: [.65, .71, .76], plate: [.006, .025, .19] },
];
/** Looks from here on use the cyber atlas, which also carries light. */
const CYBER = 8;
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

export function createOperators({ scene, pack, rig, camera, collision, low = false, preview = false, capacity = 32, bodies = 8 }) {
  const moves = decodeMoves(pack?.moves), total = capacity + bodies, group = new THREE.Group(); group.name = "operators"; scene.add(group);
  const sources = [], batches = [];
  pack?.operator?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  const street = pack?.street?.getObjectByName("look5")?.material;
  pack?.street?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  const cyber = pack?.cyber?.getObjectByName("look8")?.material;
  pack?.cyber?.traverse(o => { if (o.isSkinnedMesh) sources.push(o); });
  if (!sources.length) sources.push({ geometry: blockOperator() }, ...LOOKS.slice(CYBER).map(look => ({ name: "look" + look.id, geometry: blockOperator(look) })));
  const map = sources[0].material, studio = capacity === 1, showroom = studio || preview;
  const gearPars = map ? "varying float vFinish; varying vec3 vRest;" : "";
  const data = new Float32Array((N*3+2)*4*total), texture = new THREE.DataTexture(data, N*3+2, total, THREE.RGBAFormat, THREE.FloatType), uniforms = { uBones: { value: texture } };
  const material = map ? new THREE.MeshStandardMaterial({ map: map.map, normalMap: map.normalMap, roughness: .76 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 });
  const portrait = Object.fromEntries(["uPortrait","uRelief","uRough","uHead","uHeadRelief","uHeadRough"].map(k=>[k,{value:null}]));
  portrait.uBlend = {value:0};
  const expression = { value: new THREE.Vector2() };
  if (map) {
    material.alphaToCoverage = !low;
    if (!low && typeof __SOLO_OPTICS__ === "undefined") uniforms.uFabric = { value: materialTile(material) };
  }
  // The fourth component of the per-instance tint selects the resident atlas.
  // The studio is short of texture units, so its one subject shares two slots.
  // Stream two detail charts only for the single active studio subject.
  const atlas = { uStreet: { value: street?.map ?? map?.map }, uStreetRelief: { value: street?.normalMap ?? map?.normalMap },
    uCyber: { value: cyber?.map ?? map?.map }, uCyberRelief: { value: cyber?.normalMap ?? map?.normalMap } };
  const sample = map ? /* glsl */`
    bool kit=vFinish>.5;
    bool urban=vTint.a>4.5, synth=vTint.a>${CYBER - .5};
    vec2 tile=fract(vMapUv*vec2(2.,synth?3.:2.));
    vec4 texel=urban?${studio ? "" : "synth?texture2D(uCyber,vMapUv,-.32):"}texture2D(uStreet,vMapUv,-.32):texture2D(map,vMapUv,-.32);
    vec3 surface=(urban?${studio ? "" : "synth?texture2D(uCyberRelief,vMapUv,-.22):"}texture2D(uStreetRelief,vMapUv,-.22):texture2D(normalMap,vMapUv,-.22)).rgb;
    float coverage=smoothstep(.075,.26,texel.a);
    if(!kit && texel.a<${low ? ".155" : ".078"})discard;
    ${studio ? `if(!kit && uBlend>0. && (urban || tile.y<.5)){
      vec2 uv=vec2(fract(tile.x*2.),tile.y*(urban?1.:2.));
      bool head=tile.x<.5;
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
    if(kit){
      texel=vec4(vDetail*vDetail,.5);
      surface=vec3(.5,.5,vFinish<1.5?.82:vFinish<2.5?.55:.32);
      coverage=1.;
      optic=float(abs(vFinish-4.)<.5);
      lamp=step(4.5,vFinish);
      skin=hair=eye=display=m=0.;
    }else{
      float ao=clamp(vDetail.r,0.,1.);
      texel.rgb*=mix(ao*(.25+.75*ao),1.,.54*max(eye,skin));
      // Reserve saturated colours for the lenses and the identification lights.
      float dye=dot(texel.rgb,vec3(.26,.63,.11));
      texel.rgb=mix(texel.rgb,vec3(dye),(.10+.21*float(urban))*(1.-max(eye,skin)));
      if(abs(vTint.a-12.)<.5){
        texel.rgb*=mix(vec3(.59,.54,.44),vec3(.08),lamp);
        lamp=0.;
      }
    }
    diffuseColor.rgb*=texel.rgb;
  ` : "diffuseColor.rgb*=vColor.rgb;float m=clamp(vColor.a,0.,1.)*step(vColor.a,1.5);";
  patchMaterial(material, rig, { key: "op" + Number(!!map) + Number(studio) + Number(low) + Number(showroom), team: sample + (showroom ? "diffuseColor.a=1.;" : "diffuseColor.a=1.;float shade=dot(diffuseColor.rgb,vec3(.333))*3.0;diffuseColor.rgb=mix(diffuseColor.rgb,vTint.rgb*shade,m*.98);") });
  material.userData.pars = gearPars + (map && !low ? "uniform sampler2D uFabric;" : "") + "varying vec4 vTint;varying vec4 vGlow;varying vec3 vDetail;uniform sampler2D uStreet,uStreetRelief" + (studio ? ";" : ",uCyber,uCyberRelief;") +
    (studio && map ? "uniform sampler2D uPortrait,uRelief,uRough,uHead,uHeadRelief,uHeadRough;uniform float uBlend;" : "");
  material.userData.after = shader => {
    skinShader(shader, uniforms);
    if (map) {
      Object.assign(shader.uniforms, atlas);
      if (studio) Object.assign(shader.uniforms, portrait);
      shader.uniforms.uExpression = expression;
      shader.vertexShader = gearPars + "attribute vec3 _detail;varying vec3 vDetail;uniform vec2 uExpression;\n" + shader.vertexShader.replace(
        "transformed=(skin*vec4(transformed,1.)).xyz;", `$&
        vDetail=_detail;
        vFinish=max(0.,skinIndex.w-32.);
        vRest=position;
        if(vFinish<.5){
          float lid=(_detail.g-.50196)*2.;
          transformed+=normalize(skin[1].xyz)*(-.011*lid*uExpression.x)
            +normalize(skin[2].xyz)*(.002*abs(lid)*uExpression.x)
            +normalize(skin[0].xyz)*(_detail.b*uExpression.y);
        }`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <roughnessmap_fragment>", `
          float roughnessFactor=mix(clamp(surface.b,.36,.91),.245,eye);
          roughnessFactor=mix(roughnessFactor,.145,optic);`)
        .replace("#include <metalnessmap_fragment>", `
          float metalnessFactor=mix(step(.46,texel.a)*(1.-smoothstep(.38,.51,surface.b))*.55,.68,optic);
          if(kit && abs(vFinish-3.)<.5)metalnessFactor=.67;`)
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a=coverage;");
    }
    if (!showroom) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
      #include <normal_fragment_maps>`).replace("#include <emissivemap_fragment>", `
      ${low ? "" : "#include <emissivemap_fragment>"}
      float range=smoothstep(3.,24.,vViewPosition.z);
      float edge=pow(max(grazing,0.),mix(7.,3.,range));
      totalEmissiveRadiance+=diffuseColor.rgb*.24+vec3(.14,.18,.19)*edge+vGlow.rgb*abs(vGlow.a)*(m*(.32+2.31*range)+edge*(.16+range*.81+.82*step(.01,vGlow.a)));`);
    if (map) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      vec2 xy=(surface.rg*2.-1.)*mix(.86,.53,skin);
      vec3 V=normalize(vViewPosition);
      vec3 baseNormal=normal;
      vec2 thread=kit?vRest.xy*440.:vMapUv*vec2(1840.,2110.);
      vec2 footprint=fwidth(thread);
      float detail=1.-smoothstep(.22,.79,max(footprint.x,footprint.y));
      float cloth=step(.42,texel.a)*smoothstep(.58,.77,surface.b);
      // In bind space the surface detail stays attached as the joints move.
      ${low ? "" : `if(vViewPosition.z<6.){
        vec2 q=vRest.xy+vec2(.49,-.73)*vRest.z;
        vec4 grain=texture2D(uFabric,q*8.);
        vec4 wear=texture2D(uFabric,q*2.05);
        float nearWeight=1.-smoothstep(2.,6.,vViewPosition.z);
        float textile=(1.-max(max(eye,skin),hair))*(1.-max(lamp,optic))*nearWeight;
        float scuff=wear.b*(1.-cloth)*textile;
        // Abrasion along the outer bevels and the tips of pressed folds.
        if(kit && vFinish<3.5){
          float lip=max(0.,1.-abs(vMapUv.y-.5)*16.);
          scuff+=lip*grain.b*.8*nearWeight;
        }
        xy+=(grain.rg-.5)*(.18+.19*cloth)*textile;
        diffuseColor.rgb*=1.+((grain.a-.5)*.48+(wear.a-.5)*.49)*textile;
        diffuseColor.rgb+=vec3(.103,.096,.083)*scuff;
        roughnessFactor=clamp(roughnessFactor+((grain.a-.5)*.34+(wear.a-.5)*.26)*textile+.21*scuff,.12,.98);
      }`}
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
      totalEmissiveRadiance+=display*diffuseColor.rgb*(urban?1.35:2.1);
      float fresnel=1.-abs(dot(baseNormal,V));
      totalEmissiveRadiance+=optic*diffuseColor.rgb*(.08+.52*fresnel);
      ${low ? "" : `if(kit && optic>.5 && vViewPosition.z<6.){
        // A curved lens reflecting the studio's strip lights, even on the
        // almost-flat glass of the twin objectives.
        vec2 lens=2.*vMapUv-1.;
        bool roundLens=abs(vTint.a-1.)<.5 || abs(vTint.a-12.)<.5;
        vec3 R=reflect(-V,normalize(baseNormal+vec3(lens*(roundLens?vec2(.37,.48):vec2(.14,.34)),0.)));
        float h=R.y+.085*R.x;
        float strip=1.-smoothstep(.0,.07,abs(h-.48));
        float pane=smoothstep(.01,.052,abs(fract(R.x*2.6)-.5));
        float top=smoothstep(.12,.76,h);
        vec3 film=mix(vec3(.021,.044,.067),vec3(.79,.87,.96),top*top);
        film+=strip*pane*vec3(.76,.81,.95)*smoothstep(.1,.75,-R.x);
        film+=vec3(.13,.088,.047)*exp(-33.*abs(h+.10));
        if(roundLens){
          float radius=length(lens+.075*R.xy);
          vec3 coat=vTint.a<2.?vec3(.17,.71,.65):vec3(.93,.49,.10);
          film*=.36+.64*coat;
          film+=coat*(.085*exp(-8.*abs(radius-.55))+.14*exp(-51.*abs(radius-.81)));
          film+=vec3(.92,.98,1.)*(1.-smoothstep(.0,.16,length(R.xy-vec2(-.34,.31))));
          film*=.22+.78*smoothstep(.11,.66,radius);
        }
        totalEmissiveRadiance+=film*(.62+fresnel)*(1.-smoothstep(2.,6.,vViewPosition.z));
      }`}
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
      totalEmissiveRadiance+=diffuseColor.rgb*${map ? "lamp*1.35" : "step(2.5,vColor.a)*2.2"};
      #include <lights_physical_fragment>`);
    if (!map) shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "");
  };
  // Multi-draw lets the three closest actors select a detailed body
  // independently, even when all players have the same appearance.
  let bodyVertices=0, bodyIndices=0;
  for (const source of sources) {
    const match = /^look(\d+)(_far)?/.exec(source.name);
    // Low matches never draw the near LOD. Keep their vertex buffers small.
    const geometry = match && map && source.skeleton && (!low || match[2]) && typeof __SOLO_OPTICS__ === "undefined"
      ? fieldGear(source,Number(match[1]),!!match[2],BIND) : source.geometry;
    const order = source.skeleton?.bones.map(b => B[b.name]) ?? BONES.map((_, i) => i);
    const inverse = source.skeleton?.boneInverses ?? BIND.map(([x,y,z]) => new THREE.Matrix4().makeTranslation(-x,-y,-z));
    batches[match ? Number(match[1])*2+Number(!!match[2]) : 0] = { geometry, order, inverse };
    bodyVertices += geometry.attributes.position.count; bodyIndices += geometry.index.count;
  }
  const mesh = new THREE.BatchedMesh(total,bodyVertices,bodyIndices,material);
  mesh.frustumCulled = mesh.perObjectFrustumCulled = mesh.sortObjects = false;
  mesh.castShadow = mesh.receiveShadow = true;
  if (map) mesh.renderOrder = 1;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ map: map?.map ?? null, alphaTest: map ? .2 : 0 });
  mesh.customDepthMaterial.onBeforeCompile = shader => {
    skinShader(shader,uniforms);
    if (map) shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", "if(skinIndex.w>32.)vTint.a=99.;\n#include <project_vertex>");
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
      ({ g, base } = carriedLauncher(pack?.lite?.getObjectByName("bx14")?.geometry)); if (!pack?.lite) for (const name of Object.keys(g.attributes)) if (!["position", "normal"].includes(name)) g.deleteAttribute(name);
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
    vertices += g.attributes.position.count; indices += g.index.count; held.set(id, { g, base });
  }
  const guns = new THREE.BatchedMesh(total * 7, vertices, indices, gunMaterial);
  guns.frustumCulled = guns.perObjectFrustumCulled = guns.sortObjects = false; guns.receiveShadow = true; group.add(guns,mesh);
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
  function place(id, matrix, camo, skin = null) {
    const h = held.get(id) ?? held.get(armOf(id).like); if (!h || gunCount >= total * 7) return;
    if (gunCount === allocated) { guns.addInstance(h.index); allocated++; }
    else {
      if (guns.getGeometryIdAt(gunCount) !== h.index) guns.setGeometryIdAt(gunCount, h.index);
      guns.setVisibleAt(gunCount, true);
    }
    const color = skin ?? finishes.get(camo) ?? white;
    if (colors[gunCount] !== color) { colors[gunCount] = color; guns.setColorAt(gunCount, color); }
    guns.setMatrixAt(gunCount++, local.multiplyMatrices(matrix, h.base)); guns.visible = true;
  }

  // Pose working set.
  const rot = Array.from({ length: N }, Q), world = Array.from({ length: N }, Q), pos = Array.from({ length: N }, V), bind = BIND.map(b => new THREE.Vector3(...b)), hips = V(), qa = Q(), qb = Q(), va = V(), vb = V(), vc = V(), vd = V(), ve = V(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), ma = new THREE.Matrix4(), mb = new THREE.Matrix4(), mw = new THREE.Matrix4(), gun = new THREE.Matrix4(), gunQ = Q(), gunP = V(), one = new THREE.Vector3(1, 1, 1);
  const sum = new Float32Array(N * 4), hip = [0, 0, 0];
  function begin() { sum.fill(0); hip[0] = hip[1] = hip[2] = 0; }
  // Live limbs are solved by IK. Only deaths need the complete authored pose.
  const trunk = moves && Array.from({length:N},(_,j)=>j).filter(j=>moves.order[j]<5);
  function mixClip(name, t, w, live = false) {
    const c = moves.clips[name], last = c.frames - 1; let f = c.loop ? (t / c.seconds % 1 + 1) % 1 * last : clamp(t / c.seconds, 0, 1) * last; const i = Math.min(last - 1, Math.floor(f)), k = f - i, d = c.data, a = i * moves.stride, b = a + moves.stride;
    for (let n = 0; n < (live ? 5 : N); n++) {
      const j = live ? trunk[n] : n, o = moves.order[j] * 4, p = a + j * 4, q = b + j * 4; let s = w / 32767; if (sum[o] * d[p] + sum[o + 1] * d[p + 1] + sum[o + 2] * d[p + 2] + sum[o + 3] * d[p + 3] < 0) s = -s;
      for (let e = 0; e < 4; e++) sum[o + e] += (d[p + e] + (d[q + e] - d[p + e]) * k) * s;
    }
    for (let e = 0; e < 3; e++) hip[e] += (d[a + N * 4 + e] + (d[b + N * 4 + e] - d[a + N * 4 + e]) * k) * w / 8192;
  }
  function end(n = N) { for (let j = 0; j < n; j++) rot[j].set(sum[j * 4], sum[j * 4 + 1], sum[j * 4 + 2], sum[j * 4 + 3]).normalize(); hips.fromArray(hip); }
  function gait(a) { // no clips: swing from the hips
    for (const q of rot) q.identity(); const s = Math.sin(a.phase * 6.283), k = clamp(a.speed / 6, 0, 1), low = a.low; hips.set(0, .917 - low * .36, -.05);
    for (const [side, sg] of [["l", 1], ["r", -1]]) { rot[B["thigh_" + side]].setFromAxisAngle(X, -low * 1.25 - s * sg * .75 * k); rot[B["calf_" + side]].setFromAxisAngle(X, low * 1.7 + Math.max(0, -Math.cos(a.phase * 6.283) * sg) * 1.1 * k); rot[B["foot_" + side]].setFromAxisAngle(X, -low * .45); }
  }
  function solve(n = N) { for (let i = 0; i < n; i++) { const p = PARENT[i]; if (p < 0) { world[i].copy(rot[i]); pos[i].copy(hips); } else { world[i].multiplyQuaternions(world[p], rot[i]); pos[i].copy(bind[i]).sub(bind[p]).applyQuaternion(world[p]).add(pos[p]); } } }
  const basis = (q, d, b) => { vd.copy(b).addScaledVector(d, -b.dot(d)).normalize(); ve.crossVectors(d, vd); ma.makeBasis(d, vd, ve); return q.setFromRotationMatrix(ma); }, armBase = { l: basis(Q(), X.clone(), Z.clone().negate()).invert(), r: basis(Q(), X.clone().negate(), Z.clone().negate()).invert() };
  const S = V(), W = V(), E = V(), D = V(), P = V();
  function reachArm(side, target, pole, handQ) {
    const u = B["upperarm_" + side], l = B["lowerarm_" + side], h = B["hand_" + side], a = .296, b = .281; S.copy(pos[u]); W.copy(target); D.subVectors(W, S); let len = D.length(); const max = (a + b) * .995; if (len > max) { W.copy(S).addScaledVector(D, max / len); len = max; } D.normalize();
    const cos = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1), sin = Math.sqrt(1 - cos * cos); P.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); E.copy(S).addScaledVector(D, cos * a).addScaledVector(P, sin * a);
    va.subVectors(E, S).normalize(); qa.multiplyQuaternions(basis(qb, va, P), armBase[side]); world[u].copy(qa); vb.subVectors(W, E).normalize(); qa.multiplyQuaternions(basis(qb, vb, P), armBase[side]); world[l].copy(qa);
    pos[l].copy(E); pos[h].copy(W); world[h].copy(handQ);
  }
  // Bind frames of the hands: fingers, palm.
  const raised = gripFrame([0,1,0],[0,0,-1]), ledge = gripFrame([0,0,1],[0,1,0]), hl = Q(), hr = Q();
  function write(row, root, { order, inverse }) { // root: entity matrix
    for (let i = 0; i < N; i++) { const b = order[i]; mw.compose(pos[b], world[b], one); mb.multiplyMatrices(root, mw).multiply(inverse[i]); const e = mb.elements, o = row*(N*12+8) + i*12; data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12]; data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13]; data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14]; }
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
      a.from = { ...a.w };
      a.fade.reset().play();
    }
    if (a.fade?.isRunning()) a.mixer.update(dt);
    return a.driver?.blend ?? 1;
  }
  const fresh = () => ({ phase: Math.random(), drive: 0, air: 0, hitX: 0, hitZ: 1, speed: 0, w: {}, rate: {}, low: 0, land: 0,
    planted: false, dx: 0, dz: 1, rush: 0, ads: 0, recoil: 0, lean: 0, turn: 0, yaw: null, muzzle: V(), eject: V(), flash: 0, seen: 0, hit: 0 });
  const cyclic = new Set(["run", "walk", "sprint", "back", "left", "right", "sneak"]);
  // Exact critically damped response. At 26 rad/s the 10-90% rise takes 129 ms.
  function spring(a, state, key, target, dt, omega = 26) {
    const d = (state[key] ?? 0) - target, v = a.rate[key] ?? 0, u = (v + omega*d)*dt, decay = Math.exp(-omega*dt);
    a.rate[key] = (v - omega*u)*decay;
    return state[key] = target + (d + u)*decay;
  }
  // Each call consumes the targets immediately. Only the interpolated
  // weights belong to an actor.
  const targets = {};
  function weigh(a, e, dt) {
    const sp = Math.hypot(e.vx, e.vz), s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = -(e.vx*s + e.vz*c), r = e.vx*c - e.vz*s;
    const move = clamp(sp/1.4,0,1), total = Math.abs(f) + Math.abs(r) || 1;
    const fw = Math.max(0,f)/total*move, mid = clamp((sp-2.6)/1.4,0,1), fast = clamp(sp-6.3,0,1);
    const t = targets;
    t.slide = t.air = t.crouch = t.sneak = t.idle = t.walk = t.run = t.sprint = t.back = t.left = t.right = 0;
    if (e.slide > 0) t.slide = 1;
    else if (!e.grounded) t.air = 1;
    else if (e.crouch) { t.crouch = 1-move; t.sneak = move; }
    else {
      t.idle = 1-move; t.walk = fw*(1-fast)*(1-mid); t.run = fw*(1-fast)*mid; t.sprint = fw*fast;
      t.back = Math.max(0,-f)/total*move; t.left = Math.max(0,-r)/total*move; t.right = Math.max(0,r)/total*move;
    }
    const state = e.slide > 0 ? "slide" : !e.grounded ? "air" : e.crouch ? "crouch" :
      sp < .4 ? "idle" : sp < 3.3 ? "walk" : sp < 6.8 ? "run" : "sprint";
    if (a.yaw === null) {
      a.state = state;
      a.forward = f; if (sp > .01) { a.dx = -r/sp; a.dz = f/sp; }
      a.speed = sp; for (const n in t) if (t[n]) a.w[n] = t[n]; a.ads = studio ? 0 : e.ads || 0; a.rush = e.sprint || 0;
      a.low = e.crouch && !e.slide ? 1 : 0; a.air = t.air || 0;
    }
    const blend = transition(a,state,dt);
    for (const n in t) if (t[n] > 0) a.w[n] ??= 0;
    for (const n in a.w) {
      if (blend < 1) {
        a.rate[n] = 0;
        a.w[n] = (a.from[n] || 0)*(1-blend) + (t[n] || 0)*blend;
      } else spring(a,a.w,n,t[n] || 0,dt);
      const w = a.w[n];
      if (w < .0001 && !t[n]) { delete a.w[n]; a.rate[n] = 0; }
    }
    const yaw = e.yaw - (a.yaw ?? e.yaw); a.yaw = e.yaw;
    a.turn = studio ? 0 : clamp(a.turn-Math.atan2(Math.sin(yaw),Math.cos(yaw)), -.84,.84)*Math.exp(-dt*(sp>.3?13:6));
    spring(a,a,"drive",clamp((f-(a.forward ?? f))*.056,-.14,.19),dt);
    spring(a,a,"forward",f,dt,18);
    spring(a,a,"speed",sp,dt);
    spring(a,a,"low",e.crouch && !e.slide ? 1 : 0,dt);
    spring(a,a,"ads",studio ? 0 : e.ads || 0,dt);
    spring(a,a,"rush",e.reload || e.slide > 0 ? 0 : e.sprint || 0,dt);
    spring(a,a,"lean",clamp(-r*.031,-.19,.19),dt);
    a.air = a.w.air || 0;
    a.hang = e.grounded ? (a.air ? a.hang : 0) : (a.hang || 0)+dt;
    if (sp > .01) {
      spring(a,a,"dx",-r/sp,dt,42); spring(a,a,"dz",f/sp,dt,42);
    }
    const side = Math.abs(a.dx), speed = Math.min(1,sp/8);
    a.stride = (1.46+speed*2.4)*(1-.21*side)*(1-.21*a.low);
    a.phase = (a.phase+dt*(sp/a.stride+(sp<.3 ? Math.abs(a.turn)*2.1 : 0)))%1;
    if (!a.planted && e.grounded && a.seen) a.land = 1;
    a.planted = e.grounded; a.land = Math.max(0,a.land-dt*4.1);
    a.recoil = Math.max(0,a.recoil-dt*8); a.flash = Math.max(0,a.flash-dt); a.hit = Math.max(0,a.hit-dt*5);
  }
  const legAxis = [V().subVectors(bind[11],bind[10]).normalize(), V().subVectors(bind[12],bind[11]).normalize()];
  function step(a, side, mantle, progress, slide) {
    const thigh = side > 0 ? 10 : 18, shin = thigh+1, foot = shin+1;
    const t = (a.phase+(side>0 ? 0 : .5))%1, walk = Math.min(1,a.speed/1.25), lateral = Math.abs(a.dx)*walk;
    // During stance, phase advances by distance / stride so the sole is
    // stationary in world space. Match that derivative on both ends of swing.
    const travel = (.64+.074*a.rush-.265*lateral-.14*a.low)*walk;
    const contact = travel/a.stride, swing = clamp((t-contact)/(1-contact),0,1);
    const wave = Math.sin(Math.PI*swing), lift = wave*wave;
    const follow = (1-contact)*a.stride*walk*(swing*(1-swing)**7-(1-swing)*swing**7);
    const stride = t < contact ? travel*.5-t*a.stride : travel*(ease(swing)-.5)-follow;
    const raise = Math.sin(Math.PI*clamp((progress-(side>0 ? .16 : .4))*1.9,0,1))*mantle;
    const running = Math.min(1,a.speed/5)*(1-lateral)*(1-a.low);
    const height = lift*(walk*(.09+running*(.157+.086*a.rush+.086*Math.cos(swing*Math.PI))-.045*a.low)+.13*Math.abs(a.turn));
    W.set(side*(.146-.052*walk+.039*a.low+.077*lateral),.098+height,-.056+side*(.084*(1-walk)+.113*lateral));
    if (studio) W.set(side*.193,.098,side*.205-.055);
    W.applyAxisAngle(Y,a.turn); W.x += a.dx*stride; W.z += a.dz*stride;
    if (a.air) {
      const hang = clamp(a.hang/.66,0,1), tuck = Math.sin(hang*Math.PI);
      W.lerp(va.set(side*.147, .105+(side>0 ? .31 : .195)*tuck,side>0 ? .22-.14*hang : -.36+.215*hang),a.air);
    }
    W.y += raise*.32; W.z += raise*.24;
    if (slide) W.lerp(side>0 ? va.set(.148,.106,.874) : va.set(-.297,.114,.31),slide);
    S.copy(pos[thigh]); D.subVectors(W,S); const len = Math.max(.01,D.length()); D.normalize();
    P.set(side*(.055+.34*a.low+.38*slide),.23+slide*1.75,1-slide*.82).applyAxisAngle(Y,a.turn).addScaledVector(D,-P.dot(D)).normalize();
    const along = clamp((.406**2-.433**2+len*len)/(2*len),0,.4059);
    E.copy(S).addScaledVector(D,along).addScaledVector(P,Math.sqrt(.406**2-along*along));
    world[thigh].setFromUnitVectors(legAxis[0],va.subVectors(E,S).normalize());
    world[shin].setFromUnitVectors(legAxis[1],va.subVectors(W,E).normalize());
    pos[shin].copy(E); pos[foot].copy(W);
    const roll = Math.min(height*4.18,lift*walk*(.32+.39*running+.21*a.rush+.51*running*Math.cos(swing*Math.PI)))*(1-slide)*(1-a.air);
    world[foot].setFromAxisAngle(Y,a.turn+side*(.082+.19*a.low)).multiply(qa.setFromAxisAngle(X,roll+a.air*(side>0 ? .12 : .78)*Math.max(0,1-a.hang)-slide*(side>0?1.25:.32)));
    pos[foot+1].subVectors(bind[foot+1],bind[foot]).applyQuaternion(world[foot]).add(W); world[foot+1].copy(world[foot]);
  }
  const magOffset = V(), L = V(), RT = V(), gripL = V(), gripR = V();
  let leftPose, rightPose;
  // The fitted gloves use the first-person grip frames. Keep hand placement
  // independent of the LOD and of quantization in the skinned body.
  function hands(dead, far, throwing, look) {
    if (!gloves.length) return;
    for (const b of [9,17]) {
      const pose = dead ? b === 9 ? "open" : "openR" : b === 9 ? leftPose : rightPose;
      place("glove_" + pose + (far ? "_far" : ""), ma.compose(pos[b],world[b],one).premultiply(root), null, swatch[LOOKS[look]?.glove ?? look & 3]);
      if (b===9 && !dead && throwing>RELEASE && throwing<.92) place("frag",ma);
    }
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
  function pose(e, a, dt, time) {
    weigh(a, e, dt); begin();
    if (moves) {
      for (const n in a.w) mixClip(n,cyclic.has(n) ? a.phase*moves.clips[n].seconds : time+e.id*.7,a.w[n],true);
      end(5);
    } else gait(a);
    const progress = clamp(e.mantle || 0,0,1), mantle = ease(Math.min(1,progress*4.5,(1-progress)*4.5));
    const react = clamp(e.react || 0,0,1)*(1-mantle), blocked = clamp(e.blocked || 0,0,1);
    const pitch = spring(a,a,"pitch",clamp(e.pitch || 0,-1.2,1.2),dt,44)*(1-blocked), slide = a.w.slide || 0;
    const dip = Math.sin(a.land*Math.PI), gaitWeight = Math.min(1,a.speed/5.6)*(1-slide)*(1-a.air);
    const beat = a.phase*Math.PI*2, twist = Math.cos(beat)*gaitWeight*(.115+.07*a.rush);
    const breath = (e.breath ?? Math.sin(time*2.65+e.id*2))*(1-gaitWeight)*(1-slide);
    const kick = a.recoil*a.recoil, flinch = a.hit*a.hit;
    const impact = flinch*(a.zone === "lower" ? .2 : a.zone === "head" ? 1 : 1.55);
    if (a.zone === "lower") {
      hips.y -= .078*flinch;
      hips.x -= .045*flinch*a.hitX;
    }
    const tilt = studio ? -.012 : .038+.063*gaitWeight+.039*a.low+a.drive*.34+a.rush*.051+dip*.067-kick*.038-impact*a.hitZ*.085;
    const bank = -a.lean*.34 + impact*a.hitX*.12;
    const hipYaw = a.turn+twist+a.dx*.25*gaitWeight, chestYaw = studio ? .17 : -.29+.12*a.rush-.075*a.ads;
    // Counter-rotate the upper spine as the pelvis follows a turn.
    rot[0].slerp(qa.identity(),.78+.22*slide);
    rot[0].premultiply(qb.setFromAxisAngle(Y,hipYaw)).premultiply(qb.setFromAxisAngle(X,-slide*.24));
    for (let b=1; b<=3; b++) {
      rot[b].slerp(qa.identity(),.78+.22*slide);
      rot[b].premultiply(qb.setFromAxisAngle(X,-pitch*.104+tilt*(1-slide)-.11*slide-react*.083+mantle*.11));
      rot[b].premultiply(qb.setFromAxisAngle(Z,bank+react*.048));
      rot[b].premultiply(qb.setFromAxisAngle(Y,(chestYaw-hipYaw-.67*twist)/3+impact*a.hitX*.093));
    }
    action("throw",1-e.throwing,.58); action("melee",1-e.melee,.66);
    action("reload",e.reload,.55); action("hit",1-a.hit,a.zone === "lower" ? .18 : .55); action("land",1-a.land,.31);
    solve(5);
    pos[10].subVectors(bind[10],bind[0]).applyQuaternion(world[0]).add(pos[0]);
    pos[18].subVectors(bind[18],bind[0]).applyQuaternion(world[0]).add(pos[0]);
    qa.setFromAxisAngle(X,-pitch*.82+mantle*.31-react*.16+.034-.038*a.ads); world[5].copy(world[4]).slerp(qa,.97);
    if (studio) {
      const t = e.studioTime ?? 0, glance = e.scan ?? Math.sin(t*.84);
      const blink = Math.abs((t + 1.43) % 4.31 - 2.15);
      expression.value.set(Math.max(0, 1 - blink * 8.6), .00068*Math.tanh(5*glance));
      world[5].premultiply(qb.setFromAxisAngle(Y,clamp(Math.sin(e.yaw)*(.7+.19*glance),-.42,.42)+.04*glance));
      world[5].multiply(qb.setFromAxisAngle(X,.023*Math.sin(t*1.32)));
    }
    const cheek = a.ads*(1-blocked)*(1-slide)*(1-mantle);
    if (a.zone === "head" && flinch) {
      world[5].premultiply(qb.setFromAxisAngle(X,-a.hitZ*flinch*.45));
      world[5].premultiply(qb.setFromAxisAngle(Z,a.hitX*flinch*.39));
    }
    world[5].multiply(qa.setFromAxisAngle(Z,.29*cheek)); solveHead();
    pos[5].y -= studio ? .020 : .035;
    pos[5].x -= .037*cheek; pos[5].z -= .063*cheek;
    pos[15].y += .063*cheek; pos[15].z += .041*cheek;
    const height = e.height ?? STAND+(CROUCH-STAND)*a.low+(SLIDE-STAND)*slide;
    const bob = -.033*gaitWeight*Math.cos((a.phase-.12)*Math.PI*4)+breath*.004;
    va.set(0,.12,.1).applyQuaternion(world[5]).add(pos[5]);
    vb.set(.016*Math.sin(beat)*gaitWeight+a.lean*.29,height-.17+bob-dip*.105-.034*gaitWeight,(studio ? .052 : .136)-slide*.34+.032*gaitWeight).sub(va);
    for (const b of [0,1,2,3,4,5,6,7,10,14,15,18]) pos[b].add(vb);
    // Keep the pelvis within leg reach, distributing any correction up the spine.
    const y = clamp(pos[0].y,.185,.910-.038*Math.min(1,a.speed/1.25)+bob-dip*.105-.034*gaitWeight);
    va.set(-pos[0].x+bank*.25-.022*Math.sin(beat)*gaitWeight,y*(1-slide)+.134*slide-pos[0].y,
      clamp(pos[0].z,-.178,.012)*(1-slide)+.013*slide-pos[0].z);
    pos[0].add(va); pos[10].add(va); pos[18].add(va);
    pos[1].addScaledVector(va,.76); pos[2].addScaledVector(va,.41);
    if (studio) {
      const shift = -.028 + .008*Math.sin(time*.69);
      pos[0].y -= .016;
      pos[0].z -= .008;
      for (const b of [10,18]) { pos[b].y -= .016; pos[b].z -= .008; }
      pos[1].y -= .010; pos[2].y -= .005;
      for (const b of [0,1,2,3,4,5,6,7,10,14,15,18]) pos[b].x += shift;
    }
    step(a,1,mantle,progress,slide); step(a,-1,mantle,progress,slide);

    // Weapon and grip sockets share a rigid frame. The stock seats against the
    // rear shoulder, while the opposite clavicle rolls forward under load.
    const arm = armOf(e.gun), pistol = isPistol(e.gun) && !arm.foregrip, up = a.rush*(1-a.ads), reload = e.reload || 0;
    const bull = arm.hold === "bullpup", ready = 1-a.ads;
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
    const sling = mantle*(1-a.ads)*clamp(1-a.recoil*3,0,1);
    if (solved) {
      const r = solved.right, l = (vertical || angled ? solved[under] : null) ?? solved.left;
      rightPose = sling > .25 ? "openR" : r.name;
      leftPose = mantle > .25 || slide*(1-a.ads) > .46 || react > .15 || e.throwing > .08 && e.throwing <= RELEASE ? "open" :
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
    for (const b of [7,15]) {
      const target = b===7 ? L : RT;
      va.subVectors(target,pos[b]);
      const distance = va.length();
      if (distance > .48) {
        const reach = Math.min(.064,(distance-.48)*.53);
        pos[b].addScaledVector(va,reach/distance);
        world[b-1].premultiply(qa.setFromAxisAngle(Y,(b===7 ? -1 : 1)*reach*4));
      } else if (distance < .19) pos[b].addScaledVector(va,-Math.min(.042,.19-distance)/Math.max(.001,distance));
    }
    for (const b of [7,15]) {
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
    if (slide) { const brace = slide*(1-a.ads); L.lerp(va.set(.338,.096,-.065),brace); hl.slerp(ledge,brace); }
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
  function solveHead() { pos[5].copy(bind[5]).sub(bind[4]).applyQuaternion(world[4]).add(pos[4]); for (const s of ["l", "r"]) { const c = B["clavicle_" + s]; world[c].copy(world[3]); pos[c].copy(bind[c]).sub(bind[3]).applyQuaternion(world[3]).add(pos[3]); const u = B["upperarm_" + s]; pos[u].copy(bind[u]).sub(bind[c]).applyQuaternion(world[c]).add(pos[c]); } }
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
    if (cheap) return;
    for (const e of entities) if (e.alive && e.id !== hidden) consider(e, actors.get(e.id)?.detailed);
    for (const c of corpses) consider(c, c.detailed);
  }
  function stamp(e, power) {
    const far = !nearest.includes(e);
    if (e.alive) actors.get(e.id).detailed = !far;
    else e.detailed = !far;
    const look = drawn(e.look ?? 0), batch = batches[look*2 + Number(far)] ?? batches[look*2];
    if (studio && cyber) {
      const from = look >= CYBER ? cyber : street ?? map;
      atlas.uStreet.value = from.map; atlas.uStreetRelief.value = from.normalMap;
    }
    if (bodySlots[count]!==batch.index) {
      if (bodySlots[count]<0) mesh.addInstance(batch.index); else mesh.setGeometryIdAt(count,batch.index);
      bodySlots[count] = batch.index;
    }
    mesh.setVisibleAt(count,true);
    const hostile = free || (viewer === undefined ? !(e.team & 1) : viewer !== e.team);
    const t = hostile ? ENEMY : TEAM[1];
    const offset = count*(N*12+8) + N*12;
    data.set(t.tint,offset); data[offset+3]=look; data.set(t.glow,offset+4);
    data[offset+7] = hostile ? -power : power;
    write(count++, root, batch); hands(!e.alive, far, e.throwing, look);
  }

  return {
    group, mesh, actors, portrait, feet: [pos[12],pos[20]],
    fire(id) { const a = actors.get(id); if (a) { a.recoil = 1; a.flash = .05; } },
    hurt(id, dx = 0, dz = 0, zone = "upper") {
      const a = actors.get(id); if (!a) return;
      const yaw = a.yaw || 0, mag = Math.hypot(dx,dz);
      a.zone = zone; a.hit = 1; a.hitX = mag ? (dx*Math.cos(yaw)-dz*Math.sin(yaw))/mag : 0;
      a.hitZ = mag ? (dx*Math.sin(yaw)+dz*Math.cos(yaw))/mag : 1;
    },
    muzzle(id, out) { const a = actors.get(id); return a?.seen ? out.copy(a.muzzle) : null; },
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
        pose(e,a,0,a.time);
        if (moves) { c.start = pos.map(v=>v.clone()); c.rotation = world.map(q=>q.clone()); }
        rootQ.setFromAxisAngle(Y,e.yaw+Math.PI);
        c.release = gunP.clone().applyQuaternion(rootQ); c.gy = e.y+c.release.y;
        c.held = gunQ.clone().premultiply(rootQ);
      }
      if (corpses.length >= bodies) corpses.shift(); corpses.push(c);
      return c;
    },
    clear() { corpses.length = 0; actors.clear(); },
    /** Camera defaults to the hidden player. Set low for the mobile LOD. */
    update(entities, dt, time, { hidden = -1, ffa = false, view, camera: cam = camera, low: lowQuality = low } = {}) {
      viewer = view; free = ffa; cheap = lowQuality; eye = cam?.position ?? entities.find(e => e.id === hidden);
      const previousBodies=count; selectDetail(entities,hidden);
      if (showcase) showcase.root.visible = false;
      const previous = gunCount; gunCount = count = 0;
      for (const e of entities) {
        let a = actors.get(e.id); if (!a) actors.set(e.id, a = fresh()); if (!e.alive) { if (a.yaw !== null) actors.set(e.id,fresh()); continue; } if (e.id === hidden) { a.seen = 0; weigh(a, e, dt); continue; } if (count >= capacity) break;
        a.time = time; pose(e, a, dt, time); rootQ.setFromAxisAngle(Y, e.yaw + Math.PI); root.compose(rootP.set(e.x, e.y, e.z), rootQ, one); stamp(e, e.shield > 0 ? .8 + Math.sin(time * 14) * .2 : 1);
        gun.premultiply(root);
        const camo = e.camo ?? e.loadout?.camos?.[e.gun], detailed = studio;
        if (detailed) showWeapon(e, camo);
        else if (magOffset.lengthSq()>0 && held.has(e.gun+"_mag")) {
          place(e.gun+"_empty",gun,camo);
          place(e.gun+"_mag",mb.makeTranslation(magOffset).premultiply(gun),camo);
        } else place(e.gun, gun, camo);
        const s = armOf(e.gun).sockets;
        if (!detailed && e.fit && pack?.lite) {
          if (e.fit.optic === "holo" || e.fit.optic === "reflex") place("holo", mb.makeTranslation(...s.optic).premultiply(gun));
          else if (e.fit.optic === "scope" && !s.native) place("scope", mb.makeTranslation(...s.optic).premultiply(gun));
          if (s.under && held.has(e.fit.underbarrel)) place(e.fit.underbarrel, mb.makeTranslation(...s.under).premultiply(gun));
          if (e.fit.muzzle === "suppressor") place("suppressor", mb.makeTranslation(...s.muzzle).premultiply(gun));
        }
        a.muzzle.set(...s.muzzle).applyMatrix4(gun); a.eject.set(...s.eject).applyMatrix4(gun); a.seen = 1;
      }
      for (let i = corpses.length - 1; i >= 0; i--) {
        const c = corpses[i]; c.age += dt; if (c.age > 9) { corpses.splice(i, 1); continue; }
        const k = Math.exp(-dt * 3); c.x += c.vx * (1-k)/3; c.z += c.vz * (1-k)/3; c.vx *= k; c.vz *= k; const sink = Math.max(0, c.age - 7.6) * .32; begin();
        // Follow the floor under the moving body, including a drop off a ledge.
        if (collision && (c.age < 2 || c.y > c.floor)) {
          const floor = collision.ground(c.x,c.y,c.z,.22,.04,false);
          if (Number.isFinite(floor)) c.floor = floor;
          c.vy -= 15*dt; c.y = Math.max(c.floor,c.y+c.vy*dt);
          if (c.y === c.floor) c.vy = 0;
        }
        if (moves) {
          // Skip the lead-in and finish each fall by the last grounded key at 1.1 s.
          const t = c.clip === "deathA" ? 1.44+c.age*2.9 : c.age*(c.clip === "deathB" ? 1.6 : 2.06);
          mixClip(c.clip, t, 1); end(); solve();
        } else { gait({ phase: 0, speed: 0, low: 0 }); solve(); }
        if (c.start && c.age < .14) {
          const blend = 1-ease(c.age/.14);
          for (let b=0;b<N;b++) { pos[b].lerp(c.start[b],blend); world[b].slerp(c.rotation[b],blend); }
        }
        rootQ.setFromAxisAngle(Y, c.yaw + Math.PI); root.compose(rootP.set(c.x, c.y - sink, c.z), rootQ, one); if (!moves) root.multiply(mb.makeRotationX(-Math.min(1.5, c.age * 4))).multiply(mb.makeTranslation(0, 0, 0)); stamp(c, Math.max(0, .5 - c.age * .5));
        c.gv -= 12*dt; c.gy = Math.max(c.floor+.035-sink,c.gy+c.gv*dt);
        const drop = ease(clamp(c.age/.54,0,1));
        gunP.set(c.x+(c.release?.x ?? 0)+Math.sin(c.spin)*.47*drop,c.gy,c.z+(c.release?.z ?? 0)+Math.cos(c.spin)*.47*drop);
        gunQ.setFromAxisAngle(Y,c.spin).multiply(qb.setFromAxisAngle(Z,Math.PI/2));
        if (c.held) gunQ.slerp(c.held,1-drop);
        place(c.gun,gun.compose(gunP,gunQ,one),c.camo);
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
