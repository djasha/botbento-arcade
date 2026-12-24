// Assembles one weapon with its attachments and camo. The first-person view, the
// Gunsmith preview and the exported model all use this builder.
import * as THREE from "three";
import { finishMaps } from "./finishes.js";
import { CAMOS } from "./awards.js";
import { armOf, isPistol } from "./arms.js";
import { patchMaterial, lightRig } from "./world.js";
import { launcherModel, launcherExtra } from "./ordnance.js";

// Eye point of each optic above its mount, and where the lens sits.
const GLASS = { acog:{eye:[0,.04,.05],lens:[0,.04,-.046],size:[.038,.038],round:1}, holo: { eye: [0, .036, -.016], lens: [0, .036, -.022], size: [.040, .036], round: 0 }, reflex: { eye: [0, .040, .046], lens: [0, .040, -.044], size: [.044, .044], round: 1 }, scope: { eye: [0, .0365, .08] } };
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
  void main(){float r=length(vPos),edge=uKind>.5?1.-smoothstep(.96,1.,r):1.-smoothstep(.97,1.,max(abs(vPos.x),abs(vPos.y)));if(edge<=0.)discard;
    // Collimated: the mark follows the line of sight, not the glass.
    vec2 a=vEye.xy/-vEye.z*57.29578;float d=length(a),w=max(fwidth(d),.012);
    float size=uKind>.5?.17:.13,dot0=1.-smoothstep(size-w,size+w,d),halo=exp(-d*d*9.)*.35,ring=uKind>.5?0.:(1.-smoothstep(.02,w*1.4+.035,abs(d-1.12)))*step(.12,min(abs(a.x),abs(a.y))+step(.9,d)*.12);
    float ticks=uKind>.5?(1.-smoothstep(0.,w+.03,abs(a.x)))*step(a.y,-.35)*step(-1.5,a.y):0.;
    vec3 c=vec3(1.,.045,.03)*(dot0*7.+ring*4.+ticks*3.+halo)*uOn;
    gl_FragColor=vec4(c+vec3(.02,.05,.055),clamp(max(c.r,c.g),0.,1.)*edge+.10*edge);}`;

// Coordinates are in the assembled gun's rest pose, including the glTF
// quantization transform. Sliding parts keep their paint when they move.
const finishPars = /* glsl */`
  uniform vec4 uCamo;
  uniform float uGild;
  float coat;
  #ifdef PATTERN
    uniform sampler2D uSkins, uSurface;
    uniform float uScale, uFlight;
    varying vec3 vGun, vFlank;
    vec3 finishPBR;
    #ifdef NEON
      uniform sampler2D uNeon;
      uniform float uNeonPower;
      vec3 neon;
    #endif
  #endif`;
const finishMap = /* glsl */`
  vec4 basePaint = texture2D(map,vMapUv);
  coat = clamp(basePaint.a*2.-1.,0.,1.)*uCamo.a;
  float shade = clamp(dot(basePaint.rgb,vec3(.3,.6,.1))*1.8+.47,.48,1.18);
  vec3 ink = uCamo.rgb;
  #ifdef PATTERN
    vec3 p = vGun*uScale, n = abs(normalize(vFlank));
    float top = smoothstep(.28,.84,n.y);
    vec2 flank=vec2(p.z+p.x*n.z,.5-p.y), crown=vec2(p.z,.5+p.x);
    ink=mix(texture2D(uSkins,flank).rgb,texture2D(uSkins,crown).rgb,top);
    finishPBR=mix(texture2D(uSurface,flank).rgb,texture2D(uSurface,crown).rgb,top);
    float grazing = 1.-abs(dot(normalize(vViewPosition),normalize(vNormal)));
    ink = mix(ink,ink.brg,uFlight*smoothstep(.22,.95,grazing)*.83);
    float wear=smoothstep(.08,.38,length(fwidth(normalize(vFlank))))*.33+pow(grazing,5.)*.09;
    ink=mix(ink,vec3(.68,.65,.59),wear);
    finishPBR.b=mix(finishPBR.b,.91,wear);
    #ifdef NEON
      neon=mix(texture2D(uNeon,flank).rgb,texture2D(uNeon,crown).rgb,top)*uNeonPower*(1.-wear);
    #endif
  #endif
  diffuseColor.rgb *= mix(basePaint.rgb,ink*shade,coat*.96);
  diffuseColor.a = 1.;`;

export function buildGun(pack, id, build, { camo = "factory", rig, envMapIntensity = 1 } = {}) {
  const arm = armOf(id), src = pack?.[id] ?? (arm.built ? launcherModel() : null), root = src ? src.clone(true) : blockParts(id), parts = {}, own = [], s = arm.sockets, kit = pack?.attachments;
  const paint = CAMOS.find(c => c.id === camo), pattern = finishMaps(paint,pack?.skins?.image);
  if (pattern) own.push(pattern);
  if (!src) {
    const mats=new Set();
    root.traverse(node=>{if(node.isMesh) {own.push(node.geometry);mats.add(node.material);}});
    own.push(...mats);
  }
  const swap = (m, mesh) => {
    const plain = m.userData.bare || m.color.getHex() === 0x22262a, tint = m.map && paint?.tint, c = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap, aoMap: m.aoMap, color: m.map ? 0xffffff : paint?.tint && !plain ? new THREE.Color(...paint.tint) : m.color, roughness: m.map ? 1 : m.roughness, metalness: m.map ? 1 : m.metalness, envMapIntensity });
    c.userData.uniforms = { uCamo: { value: new THREE.Vector4(...(paint?.tint ?? [1, 1, 1]), tint ? 1 : 0) }, uGild: { value: paint?.metal ?? 0 } };
    if (pattern && !m.map && !plain) {
      c.color.set(0xffffff);c.map=pattern.ink;
      c.metalnessMap=c.roughnessMap=c.bumpMap=pattern.pbr;
      c.metalness=c.roughness=1;c.bumpScale=.00021;
      if (pattern.glow) {c.emissiveMap=pattern.glow;c.emissive.set(0xffffff);c.emissiveIntensity=paint.glow;}
    }
    if (pattern && m.map) {
      c.defines.PATTERN = 1;
      mesh.updateWorldMatrix(true, false);
      Object.assign(c.userData.uniforms, {
        uBind: { value: mesh.matrixWorld.clone() }, uSkins: { value: pattern.ink },uSurface:{value:pattern.pbr},
        uFlight: { value: paint.flight ?? 0 },
        uScale: { value: paint.scale ?? 3.8 },
      });
      if (pattern.glow) {
        c.defines.NEON = 1;
        Object.assign(c.userData.uniforms, { uNeon: { value: pattern.glow }, uNeonPower: { value: paint.glow } });
      }
    }
    if (rig || tint) {
      c.userData.pars = finishPars;
      patchMaterial(c, rig ?? lightRig(), { key: pattern ? "pattern" : m.map ? "gun" : "gunblock", tint: m.map ? finishMap : false });
      if (m.map) c.userData.after = shader => {
        if (pattern) shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nuniform mat4 uBind;varying vec3 vGun,vFlank;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGun=(uBind*vec4(position,1.)).xyz;vFlank=mat3(uBind)*normal;");
        if (pattern) shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
          vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition);
          vec3 rx=cross(sy,normal), ry=cross(normal,sx);
          float det=dot(sx,rx);
          vec3 grad=(rx*dFdx(finishPBR.r)+ry*dFdy(finishPBR.r))*sign(det);
          normal=normalize(normal-clamp(.00022*coat/max(abs(det),1.e-10),0.,1.e5)*grad);
        `);
        if (pattern?.glow) shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\ntotalEmissiveRadiance+=neon*coat;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
          #ifdef PATTERN
            metalnessFactor=mix(metalnessFactor,finishPBR.b,coat);
            roughnessFactor=mix(roughnessFactor,finishPBR.g,coat);
          #else
          metalnessFactor=mix(metalnessFactor,.08+.92*uGild,coat);
          roughnessFactor=mix(roughnessFactor,.26,coat*uGild);
          #endif
          `);
      };
    }
    own.push(c); return c;
  }, cache = new Map(), dress = o => o.traverse(m => {
    if (!m.isMesh) return;
    const key = pattern ? m : m.material;
    if (!cache.has(key)) cache.set(key, swap(m.material, m));
    m.material = cache.get(key); m.frustumCulled = false;
  });
  dress(root);
  for (const c of [...root.children, ...(root.children[0]?.children ?? [])]) if (["body", "bolt", "irons", "mag", "slide", "native", "drum", "barrel"].includes(c.name)) parts[c.name] = c;
  // Socket-space geometry also works when the streamed accessory pack is unavailable.
  function accessory(name) {
    const g=new THREE.Group();
    function add(geo,x,y,z,color=0x202a31) {
      const mat=new THREE.MeshStandardMaterial({color,metalness:.62,roughness:.38});
      const mesh=new THREE.Mesh(geo,mat); mesh.position.set(x,y,z);g.add(mesh);own.push(geo,mat);return mesh;
    }
    const box=(x,y,z,w,h,d,c)=>add(new THREE.BoxGeometry(w,h,d),x,y,z,c);
    if (name==="irons") {
      box(0,-.011,0,.024,.008,.014);
      for (const side of [-1,1]) box(.009*side,-.005,0,.005,.012,.009);
    } else if(name==="tube") {
      add(new THREE.CylinderGeometry(.012,.012,.134,14).rotateX(Math.PI/2),0,0,.064);
      add(new THREE.CylinderGeometry(.013,.013,.014,14).rotateX(Math.PI/2),0,0,0,0xb99d6a);
    } else if(name==="carrier") {
      box(0,0,0,.012,.042,.102);
      for (let i=-2;i<=2;i++) {
        add(new THREE.CylinderGeometry(.009,.009,.051,12),-.009,0,i*.02,0x9e2619);
        add(new THREE.CylinderGeometry(.0095,.0095,.009,12),-.009,.023,i*.02,0xcb994b);
      }
    } else if (GLASS[name]) {
      const [,,z]=GLASS[name].eye, y=GLASS[name].eye[1];
      box(0,.01,0,.034,.02,.056);
      const len=name==="scope"?.17:name==="acog"?.097:name==="reflex"?.078:.018;
      const radius=name==="scope"?.026:.021;
      add(new THREE.CylinderGeometry(radius,radius+.003,len,20,1,true).rotateX(Math.PI/2),0,y,0);
      for (const end of [-1,1]) add(new THREE.TorusGeometry(radius,.003,6,24),0,y,end*len/2,0x58626b);
      if (name==="acog" || name==="scope") {
        box(.018,y+.012,z*.3,.018,.018,.019);
        box(0,y+radius+.005,0,.005,.005,.049,0xf26837);
      }
    } else if (["suppressor","brake","compensator"].includes(name)) {
      const len=name==="suppressor"?.134:.059;
      add(new THREE.CylinderGeometry(.018,.016,len,16).rotateX(Math.PI/2),0,0,-len/2);
      if (name!=="suppressor") for(let i=1;i<=3;i++) box(0,0,-i*.015,name==="brake"?.048:.038,.031,.009,0x59616b);
    } else if(name==="laser") {
      box(0,0,0,.027,.022,.072);box(.01,.005,-.038,.008,.008,.005,0xfe2424);
    } else if(name==="fastmag") {
      add(new THREE.TorusGeometry(.024,.006,6,16),0,-.01,0,0xc39661).rotation.y=Math.PI/2;
    } else {
      const angled=name==="angled";
      box(0,angled?-.029:-.048,0,.029,angled?.07:.1,.036).rotation.x=angled?-.65:0;
    }
    return g;
  }
  const mount = (name, at, parent = root) => { const made = arm.built && launcherExtra(name), part = !made && kit?.getObjectByName(name); const g = made || (part?part.clone(true):accessory(name)); if (made) made.traverse(m => { if (m.isMesh) { m.frustumCulled = false; own.push(m.geometry); } }); g.position.fromArray(at); parent.add(g); if(part) dress(g); parts[name] = g; return g; };
  const optic = build.optic, scoped = optic === "scope", own_ = scoped && Boolean(s.native); let sight = [...s.iron], relief = .15, lens = null;
  if (parts.native) parts.native.visible = own_ || !kit && scoped;
  if (parts.irons) parts.irons.visible = optic === "iron";
  else if (optic==="iron") mount("irons",s.iron);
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
  if (build.muzzle==="brake") { mount("brake",s.muzzle); muzzle[2]-=.059; } else if (build.muzzle === "suppressor") { mount("suppressor", s.muzzle); muzzle[2] -= .134; } else if (build.muzzle === "compensator") { mount("compensator", s.muzzle); muzzle[2] -= .0585; } else if (build.muzzle === "heavy") { mount("heavy", s.muzzle); muzzle[2] -= .062; }
  let left = [...s.left], grip = 0, beam = null;
  if (["foregrip", "angled"].includes(build.underbarrel)) { mount(build.underbarrel, s.under); left = [s.under[0], s.under[1] - (build.underbarrel === "foregrip" ? .055 : .03), s.under[2]]; grip = build.underbarrel === "foregrip" ? 1 : .35; }
  if (build.underbarrel === "laser") { mount("laser", s.laser); beam = [s.laser[0] + .01, s.laser[1] + .005, s.laser[2] - .04]; }
  if (parts.mag) {
    const mag = parts.mag;
    mag.updateWorldMatrix(true, true);
    mag.userData.drop = new THREE.Box3().setFromObject(mag).min.y - mag.getWorldPosition(new THREE.Vector3()).y;
    if (build.magazine === "extended") mag.scale.y *= 1.32;
    if (build.magazine === "fast") {
      const [lift, forward, tilt] = arm.floorplate ?? [.002, 0, 0];
      const loop = mount("fastmag", [0, mag.userData.drop + lift, s.mag[2] - mag.position.z - forward], mag);
      if (loop) loop.rotation.x = tilt;
    }
  }
  if (!parts.mag && build.magazine==="extended") mount("tube",[0,s.muzzle[1]-.032,s.muzzle[2]+.014]);
  if (!parts.mag && build.magazine==="fast") mount("carrier",arm.built ? [-.024, .087, .182] : [-.029,s.muzzle[1]-.016,s.eject[2]]);
  const rest = Object.fromEntries(Object.entries(parts).map(([k, o]) => [k, o.position.clone()]));
  return { id, arm, build, root, parts, rest, sockets: s, sight, relief, muzzle, eject: s.eject, left, grip, beam, lens, scoped, dispose() { own.forEach(o => o.dispose()); root.removeFromParent(); } };
}
