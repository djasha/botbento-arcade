// Assembles one weapon with its attachments and camo. The first-person view, the
// Gunsmith preview and the exported model all use this builder.
import * as THREE from "three";
import { CAMOS } from "./weapons.js";
import { SOCKET } from "./operators.js";
import { patchMaterial } from "./world.js";

// Eye point of each optic above its mount, and where the lens sits.
const GLASS = { holo: { eye: [0, .036, -.016], lens: [0, .036, -.022], size: [.040, .036], round: 0 }, reflex: { eye: [0, .040, .046], lens: [0, .040, -.044], size: [.044, .044], round: 1 }, scope: { eye: [0, .0365, .08] } };
const BLOCKS = {
  bx14: { body: [[0, .075, .02, .05, .075, .24], [0, .075, -.27, .044, .05, .3], [0, .0745, -.5, .016, .016, .22], [0, .05, .17, .036, .07, .14], [0, -.03, .01, .03, .1, .042]], mag: [[0, -.075, 0, .022, .16, .062]], bolt: [[0, 0, -.06, .03, .012, .1]], irons: [[0, .118, -.006, .01, .03, .01]] },
  koi9: { body: [[0, .09, .12, .056, .12, .44], [0, .11, -.16, .022, .022, .11], [0, -.03, .01, .03, .12, .05]], mag: [[0, -.06, 0, .036, .16, .08]], bolt: [[-.03, 0, 0, .02, .01, .03]], irons: [[0, .205, .127, .02, .03, .01], [0, .205, -.12, .008, .03, .01]] },
  breach12: { body: [[0, .07, 0, .04, .07, .22], [0, .085, -.42, .022, .022, .66], [0, .01, .2, .034, .08, .2]], bolt: [[0, .013, 0, .036, .042, .2]], irons: [[0, .112, -.74, .008, .02, .008]] },
  longbow: { body: [[0, .08, .05, .044, .09, .5], [0, .097, -.55, .02, .02, .5], [0, -.02, .01, .03, .09, .044]], mag: [[0, -.03, 0, .02, .08, .12]], bolt: [[.04, 0, 0, .05, .012, .012]], native: [[0, .1852, -.08, .044, .044, .34]], irons: [] },
  m9: { body: [[0, 0, -.05, .026, .03, .16], [0, -.05, .015, .03, .1, .046]], slide: [[0, .024, -.06, .028, .03, .16]], mag: [[0, -.02, .02, .02, .1, .036]] },
  vectors: { body: [[0, .06, -.02, .036, .07, .24], [0, .053, -.16, .018, .018, .05], [0, -.04, 0, .03, .11, .044]], mag: [[0, -.11, 0, .014, .15, .034]], bolt: [[0, 0, 0, .012, .01, .018]], irons: [[0, .098, .087, .016, .018, .008], [0, .098, -.118, .008, .018, .008]] },
};
const PIVOT = { bx14: { bolt: [0, .097, .008], mag: [0, .055, -.132] }, koi9: { bolt: [0, .123, .012], mag: [0, .008, .218] }, breach12: { bolt: [0, .045, -.32] }, longbow: { bolt: [0, .084, -.082], mag: [0, .061, -.146] }, m9: { mag: [0, -.032, -.012] }, vectors: { bolt: [0, .092, -.058], mag: [0, -.001, -.006] } };
const COAT = { bx14: 0xb08a5a, koi9: 0xd8d2c4, breach12: 0x7a4526, longbow: 0x5d726c, m9: 0x8b877c, vectors: 0x17807f };

/** Box version of a gun with the same parts and pivots, for offline play. */
function blockParts(id) {
  const root = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: .5, metalness: .5 }), coat = new THREE.MeshStandardMaterial({ color: COAT[id], roughness: .55 });
  for (const [part, boxes] of Object.entries(BLOCKS[id])) {
    const node = new THREE.Group(); node.name = part; node.position.fromArray(PIVOT[id]?.[part] ?? [0, 0, 0]); root.add(node);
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
  const src = pack?.[id], root = src ? src.clone(true) : blockParts(id), parts = {}, own = [], s = SOCKET[id], kit = pack?.attachments;
  const paint = CAMOS.find(c => c.id === camo), swap = m => {
    const tint = m.map && paint?.tint, c = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, aoMap: m.aoMap, color: m.map ? 0xffffff : paint?.tint && m.color.getHex() !== 0x22262a ? new THREE.Color(...paint.tint) : m.color, roughness: m.map ? 1 : m.roughness, metalness: m.map ? 1 : m.metalness, envMapIntensity });
    c.userData.uniforms = { uCamo: { value: new THREE.Vector4(...(paint?.tint ?? [1, 1, 1]), tint ? 1 : 0) }, uGild: { value: paint?.metal ?? 0 } };
    if (rig) { c.userData.pars = "uniform vec4 uCamo;uniform float uGild;float coat;"; patchMaterial(c, rig, { key: m.map ? "gun" : "gunblock", tint: m.map ? "vec4 texel=texture2D(map,vMapUv);coat=clamp(texel.a*2.-1.,0.,1.)*uCamo.a;float shade=clamp(dot(texel.rgb,vec3(.3,.6,.1))*1.9,.35,1.5);diffuseColor.rgb*=mix(texel.rgb,uCamo.rgb*shade,coat*.92);diffuseColor.a=1.;" : false });
      if (m.map) c.userData.after = shader => { shader.fragmentShader = shader.fragmentShader.replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,1.,coat*uGild);roughnessFactor=mix(roughnessFactor,.24,coat*uGild);"); }; }
    own.push(c); return c;
  }, cache = new Map(), dress = o => o.traverse(m => { if (m.isMesh) { if (!cache.has(m.material)) cache.set(m.material, swap(m.material)); m.material = cache.get(m.material); m.frustumCulled = false; } });
  dress(root); for (const c of [...root.children, ...(root.children[0]?.children ?? [])]) if (["body", "bolt", "irons", "mag", "slide", "native"].includes(c.name)) parts[c.name] = c;
  const mount = (name, at, parent = root) => { const part = kit?.getObjectByName(name); if (!part) return null; const g = part.clone(true); g.position.fromArray(at); dress(g); parent.add(g); parts[name] = g; return g; };
  const optic = build.optic, scoped = optic === "scope", own_ = scoped && id === "longbow"; let sight = [...s.iron], relief = .15, lens = null;
  if (parts.native) parts.native.visible = own_ || !kit && scoped;
  if (parts.irons) parts.irons.visible = optic === "iron";
  if (own_) { sight = [...s.native]; relief = .085; }
  else if (GLASS[optic]) {
    mount(optic, s.optic); const g = GLASS[optic]; sight = s.optic.map((v, i) => v + g.eye[i]); relief = scoped ? .085 : optic === "reflex" ? .15 : id === "m9" || id === "vectors" ? .34 : .23;
    if (g.lens) {
      lens = new THREE.Mesh(g.round ? new THREE.CircleGeometry(g.size[0] / 2, 28) : new THREE.PlaneGeometry(...g.size), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uKind: { value: g.round }, uOn: { value: 1 }, uHalf: { value: new THREE.Vector2(...g.size).multiplyScalar(.5) }, uEye: { value: new THREE.Vector3(0, 0, .2) } },
        vertexShader: "uniform vec2 uHalf;uniform vec3 uEye;varying vec3 vEye;varying vec2 vPos;void main(){vPos=position.xy/uHalf;vEye=position-uEye;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: reticle }));
      lens.position.fromArray(s.optic.map((v, i) => v + g.lens[i])); lens.renderOrder = 5; lens.frustumCulled = false; root.add(lens); own.push(lens.material, lens.geometry);
    }
  } else relief = { m9: .44, vectors: .30, breach12: .20 }[id] ?? .15;
  if (optic === "iron" && id === "breach12") sight[1] += .009;
  const muzzle = [...s.muzzle];
  if (build.muzzle === "suppressor") { mount("suppressor", s.muzzle); muzzle[2] -= .134; } else if (build.muzzle === "compensator") { mount("compensator", s.muzzle); muzzle[2] -= .0585; }
  let left = [...s.left], grip = 0, beam = null;
  if (["foregrip", "angled"].includes(build.underbarrel)) { mount(build.underbarrel, s.under); left = [s.under[0], s.under[1] - (build.underbarrel === "foregrip" ? .055 : .03), s.under[2]]; grip = build.underbarrel === "foregrip" ? 1 : .35; }
  if (build.underbarrel === "laser") { mount("laser", s.laser); beam = [s.laser[0] + .01, s.laser[1] + .005, s.laser[2] - .04]; }
  if (parts.mag) { const b = new THREE.Box3(); parts.mag.updateWorldMatrix(true, true); b.setFromObject(parts.mag); parts.mag.userData.drop = b.min.y - parts.mag.getWorldPosition(new THREE.Vector3()).y; if (build.magazine === "extended") parts.mag.scale.y = 1.32; if (build.magazine === "fast") mount("fastmag", [0, parts.mag.userData.drop, id === "bx14" ? -.02 : 0], parts.mag); }
  const rest = Object.fromEntries(Object.entries(parts).map(([k, o]) => [k, o.position.clone()]));
  return { id, build, root, parts, rest, sockets: s, sight, relief, muzzle, eject: s.eject, left, grip, beam, lens, scoped, dispose() { own.forEach(o => o.dispose()); root.removeFromParent(); } };
}
