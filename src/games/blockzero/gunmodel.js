// Assembles one weapon with its attachments and camo. The first-person view, the
// Gunsmith preview and the exported model all use this builder.
import * as THREE from "three";
import { CAMOS } from "./awards.js";
import { armOf, isPistol } from "./arms.js";
import { patchMaterial } from "./world.js";

// Eye point of each optic above its mount, and where the lens sits.
const GLASS = { holo: { eye: [0, .036, -.016], lens: [0, .036, -.022], size: [.040, .036], round: 0 }, reflex: { eye: [0, .040, .046], lens: [0, .040, -.044], size: [.044, .044], round: 1 }, scope: { eye: [0, .0365, .08] } };
/** Box version of a gun with the same parts and pivots, for offline play. */
function blockParts(id) {
  const root = new THREE.Group(), arm = armOf(id), dark = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: .5, metalness: .5 }), coat = new THREE.MeshStandardMaterial({ color: arm.coat, roughness: .55 });
  for (const [part, boxes] of Object.entries(arm.blocks)) {
    const node = new THREE.Group(); node.name = part; node.position.fromArray(arm.pivot[part] ?? [0, 0, 0]); root.add(node);
    boxes.forEach(([x, y, z, w, h, d], i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), part === "body" && i !== 2 ? coat : dark); m.position.set(x, y, z); node.add(m); });
  }
  return root;
}
const reticle = /* glsl */`
  uniform float uKind,uOn;varying vec3 vEye;varying vec2 vPos;
  void main(){float r=length(vPos),edge=uKind>.5?smoothstep(1.,.96,r):smoothstep(1.,.97,max(abs(vPos.x),abs(vPos.y)));if(edge<=0.)discard;
    // Collimated: the mark follows the line of sight, not the glass.
    vec2 a=vEye.xy/-vEye.z*57.29578;float d=length(a),w=max(fwidth(d),.012);
    float dot0=smoothstep(.10+w,.10-w,d),ring=uKind>.5?0.:smoothstep(w*1.4+.035,.02,abs(d-1.12))*step(.12,min(abs(a.x),abs(a.y))+step(.9,d)*.12);
    float ticks=uKind>.5?smoothstep(w+.03,.0,abs(a.x))*step(a.y,-.35)*step(-1.5,a.y):0.;
    vec3 c=mix(vec3(1.,.12,.05),vec3(.25,1.,.55),uKind)*(dot0*9.+ring*4.5+ticks*3.)*uOn;
    gl_FragColor=vec4(c+vec3(.02,.05,.055),clamp(max(c.r,c.g),0.,1.)*edge+.10*edge);}`;

export function buildGun(pack, id, build, { camo = "factory", rig, envMapIntensity = 1 } = {}) {
  const arm = armOf(id), src = pack?.[id] ?? pack?.[arm.like], root = src ? src.clone(true) : blockParts(id), parts = {}, own = [], s = arm.sockets, kit = pack?.attachments;
  const paint = CAMOS.find(c => c.id === camo), swap = m => {
    const tint = m.map && paint?.tint, c = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, aoMap: m.aoMap, color: m.map ? 0xffffff : paint?.tint && m.color.getHex() !== 0x22262a ? new THREE.Color(...paint.tint) : m.color, roughness: m.map ? 1 : m.roughness, metalness: m.map ? 1 : m.metalness, envMapIntensity });
    c.userData.uniforms = { uCamo: { value: new THREE.Vector4(...(paint?.tint ?? [1, 1, 1]), tint ? 1 : 0) }, uGild: { value: paint?.metal ?? 0 } };
    if (rig) { c.userData.pars = "uniform vec4 uCamo;uniform float uGild;float coat;"; patchMaterial(c, rig, { key: m.map ? "gun" : "gunblock", tint: m.map ? "vec4 texel=texture2D(map,vMapUv);coat=clamp(texel.a*2.-1.,0.,1.)*uCamo.a;float shade=clamp(dot(texel.rgb,vec3(.3,.6,.1))*1.9,.35,1.5);diffuseColor.rgb*=mix(texel.rgb,uCamo.rgb*shade,coat*.92);diffuseColor.a=1.;" : false });
      if (m.map) c.userData.after = shader => { shader.fragmentShader = shader.fragmentShader.replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,1.,coat*uGild);roughnessFactor=mix(roughnessFactor,.24,coat*uGild);"); }; }
    own.push(c); return c;
  }, cache = new Map(), dress = o => o.traverse(m => { if (m.isMesh) { if (!cache.has(m.material)) cache.set(m.material, swap(m.material)); m.material = cache.get(m.material); m.frustumCulled = false; } });
  dress(root); for (const c of [...root.children, ...(root.children[0]?.children ?? [])]) if (["body", "bolt", "irons", "mag", "slide", "native"].includes(c.name)) parts[c.name] = c;
  const mount = (name, at, parent = root) => { const part = kit?.getObjectByName(name); if (!part) return null; const g = part.clone(true); g.position.fromArray(at); dress(g); parent.add(g); parts[name] = g; return g; };
  const optic = build.optic, scoped = optic === "scope", own_ = scoped && Boolean(s.native); let sight = [...s.iron], relief = .15, lens = null;
  if (parts.native) parts.native.visible = own_ || !kit && scoped;
  if (parts.irons) parts.irons.visible = optic === "iron";
  if (own_) { sight = [...s.native]; relief = .085; }
  else if (GLASS[optic]) {
    mount(optic, s.optic); const g = GLASS[optic]; sight = s.optic.map((v, i) => v + g.eye[i]); relief = scoped ? .085 : optic === "reflex" ? .15 : isPistol(id) ? .34 : .23;
    if (g.lens) {
      lens = new THREE.Mesh(g.round ? new THREE.CircleGeometry(g.size[0] / 2, 28) : new THREE.PlaneGeometry(...g.size), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uKind: { value: g.round }, uOn: { value: 1 }, uHalf: { value: new THREE.Vector2(...g.size).multiplyScalar(.5) }, uEye: { value: new THREE.Vector3(0, 0, .2) } },
        vertexShader: "uniform vec2 uHalf;uniform vec3 uEye;varying vec3 vEye;varying vec2 vPos;void main(){vPos=position.xy/uHalf;vEye=position-uEye;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: reticle }));
      lens.position.fromArray(s.optic.map((v, i) => v + g.lens[i])); lens.renderOrder = 5; lens.frustumCulled = false; root.add(lens); own.push(lens.material, lens.geometry);
    }
  } else relief = arm.relief ?? .15;
  const muzzle = [...s.muzzle];
  if (build.muzzle === "suppressor") { mount("suppressor", s.muzzle); muzzle[2] -= .134; } else if (build.muzzle === "compensator") { mount("compensator", s.muzzle); muzzle[2] -= .0585; }
  let left = [...s.left], grip = 0, beam = null;
  if (["foregrip", "angled"].includes(build.underbarrel)) { mount(build.underbarrel, s.under); left = [s.under[0], s.under[1] - (build.underbarrel === "foregrip" ? .055 : .03), s.under[2]]; grip = build.underbarrel === "foregrip" ? 1 : .35; }
  if (build.underbarrel === "laser") { mount("laser", s.laser); beam = [s.laser[0] + .01, s.laser[1] + .005, s.laser[2] - .04]; }
  if (parts.mag) { const b = new THREE.Box3(); parts.mag.updateWorldMatrix(true, true); b.setFromObject(parts.mag); parts.mag.userData.drop = b.min.y - parts.mag.getWorldPosition(new THREE.Vector3()).y; if (build.magazine === "extended") parts.mag.scale.y = 1.32; if (build.magazine === "fast") mount("fastmag", [0, parts.mag.userData.drop, arm.hold === "rifle" ? -.02 : 0], parts.mag); }
  const rest = Object.fromEntries(Object.entries(parts).map(([k, o]) => [k, o.position.clone()]));
  return { id, arm, build, root, parts, rest, sockets: s, sight, relief, muzzle, eject: s.eject, left, grip, beam, lens, scoped, dispose() { own.forEach(o => o.dispose()); root.removeFromParent(); } };
}
