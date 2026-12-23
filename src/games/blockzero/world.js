// Map renderer. Sky light, lamps and bounced sun are baked into one lightmap;
// the sun itself is a realtime light so weapons, operators and walls share one
// crisp shadow. Without art the same map is drawn from its colliders.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAT } from "./collision.js";

const lum = "dot(%,vec3(.2126,.7152,.0722))";
const TILED = new Set(["props", "foliage", "far", "paint", "glow", "glass"]);
const WEAR = new Set(["sand", "asphalt", "grass", "paving", "concrete", "stucco", "siding", "roof"]);

/** Shared uniforms so mode changes and flashes reach every map material. */
export function lightRig() { return { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashColor: { value: new THREE.Color(1, .72, .38) } }; }
const flashPars = "uniform vec4 uFlash;uniform vec3 uFlashColor;";
// One cheap point light for muzzle flashes and blasts, shared by all surfaces.
const flashLight = /* glsl */`
  if(uFlash.w>0.){vec3 fl=(viewMatrix*vec4(uFlash.xyz,1.)).xyz+vViewPosition;float fd=length(fl);
    reflectedLight.directDiffuse+=diffuseColor.rgb*uFlashColor*uFlash.w*max(dot(normal,fl/max(fd,.01))*.75+.25,0.)/(1.+fd*fd*.55);}`;

export function patchMaterial(m, rig, { key = "", baked = false, paint = false, glow = false, tint = false, team = false, wear = false, far = false } = {}) {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, rig, m.userData.uniforms ?? {});
    let f = shader.fragmentShader, v = shader.vertexShader;
    f = f.replace("#include <common>", "#include <common>\n" + flashPars + "uniform float uAmbient;" + (m.userData.pars ?? "") + (wear ? "varying vec3 vPlace;" : ""));
    if (wear) {
      v = v.replace("#include <common>", "#include <common>\nvarying vec3 vPlace;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlace=(modelMatrix*vec4(position,1.)).xyz;");
      // Break tiling with a broad sample of the same texture.
      f = f.replace("#include <color_fragment>", `#include <color_fragment>
        {vec2 q=abs(normalize(cross(dFdx(vPlace),dFdy(vPlace))).y)>.6?vPlace.xz:vPlace.xy+vPlace.zy;
        float a=${lum.replace("%", "texture2D(map,q*.043).rgb")},b=${lum.replace("%", "texture2D(map,q*.0117+.37).rgb")};
        diffuseColor.rgb*=.74+(a+b)*.5/max(.05,${lum.replace("%", "texture2D(map,vec2(.5),6.).rgb")})*.26;}`);
    }
    if (paint) {
      f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(mod(vColor.a,.5)*2.,.04,1.);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=step(.5,vColor.a);");
    }
    if (glow) f = f.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance=vColor.rgb*vColor.a*uGlow;diffuseColor.rgb=vec3(.02);").replace("#include <common>", "#include <common>\nuniform float uGlow;");
    if (team) f = f.replace("#include <map_fragment>", team);
    if (tint) f = f.replace("#include <map_fragment>", tint);
    if (baked) f = f.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "")
      .replace("irradiance += lightMapIrradiance;", "irradiance+=lightMapIrradiance+vec3(.16,.135,.11)*(1.-smoothstep(0.,1.2,lightMapIrradiance.g));").replace("radiance += iblRadiance;", `radiance+=iblRadiance*clamp(${lum.replace("%", "lightMapTexel.rgb")}*lightMapIntensity*.42,0.,1.);`));
    else f = f.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("getIBLIrradiance( geometryNormal );", "getIBLIrradiance( geometryNormal )*uAmbient;").replace("radiance += iblRadiance;", "radiance+=iblRadiance*uAmbient;"));
    f = f.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + flashLight);
    if (far) f = f.replace("#include <fog_fragment>", "gl_FragColor.rgb*=vec3(.74,.55,.44);float haze=1.-exp(-vFogDepth*.0021);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze*.7);");
    shader.fragmentShader = f; shader.vertexShader = v; m.userData.after?.(shader);
  };
  m.customProgramCacheKey = () => "bz" + key + [baked, paint, glow, Boolean(tint), Boolean(team), wear, far].map(Number).join("");
  return m;
}

function skyDome(map, sunDir, manifest) {
  const u = { map: { value: map }, sun: { value: sunDir }, haze: { value: new THREE.Color(...manifest.haze.color) }, on: { value: map ? 1 : 0 }, top: { value: new THREE.Color(...(manifest.sky?.top ?? [.14, .30, .62])) }, disc: { value: 1 } };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: u,
    vertexShader: "varying vec3 d;void main(){d=normalize((modelMatrix*vec4(position,0.)).xyz);vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(d*10.,1.);gl_Position=p.xyww;}",
    fragmentShader: /* glsl */`uniform sampler2D map;uniform vec3 sun,haze,top;uniform float on,disc;varying vec3 d;
      void main(){vec3 n=normalize(d);float h=n.y;vec3 c;
        if(on>.5){float v=(asin(clamp(n.y,-1.,1.))/3.14159265+.5-.44)/.56;vec2 uv=vec2(atan(n.z,n.x)/6.2831853+.5,clamp(v,.004,.998));
          c=textureGrad(map,uv,vec2(.0004,0.),vec2(0.,.0008)).rgb;float m=dot(c,vec3(.333));c=c/max(.18,1.28-.55*m)*1.15;c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.22);}
        else{c=mix(vec3(.95,.72,.50),top*1.5,pow(clamp(h*1.5+.05,0.,1.),.55));}
        float s=max(dot(n,sun),0.);
        c+=vec3(1.,.72,.42)*(pow(s,900.)*2.2+pow(s,48.)*.42+pow(s,7.)*.20)*disc+vec3(9.,6.8,4.4)*smoothstep(.99975,.99992,s)*disc;
        c=mix(c,haze*1.25,smoothstep(.17,-.03,h)*.66);
        if(h<0.)c=mix(c,vec3(.50,.36,.23),smoothstep(0.,-.12,h));
        gl_FragColor=vec4(c,1.);}` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.name = "sky"; return mesh;
}

const PALETTE = { [MAT.concrete]: 0xb8ad9c, [MAT.wood]: 0x9a6a42, [MAT.metal]: 0xd99a2b, [MAT.plaster]: 0xc65a42, [MAT.glass]: 0x9fd6dc, [MAT.dirt]: 0xb98c5e, [MAT.fabric]: 0x4f6a72 };
/** Clean block version of any map, straight from its colliders. */
export function blockGeometry(manifest) {
  const parts = [], c = new THREE.Color(), teal = new THREE.Color(0x2f9a96), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [cx, cy, cz, hx, hy, hz, yaw, kind, mat] of manifest.colliders) {
    if (mat === MAT.clip) continue;
    let g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
    if (kind === 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) < 0 && p.getY(i) > 0) p.setY(i, -hy); g.computeVertexNormals(); }
    g.applyMatrix4(m4.compose(new THREE.Vector3(cx, cy, cz), q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)));
    c.setHex(PALETTE[mat] ?? 0xaaaaaa); if (mat === MAT.plaster && cx > 0) c.copy(teal);
    const p = g.attributes.position, n = g.attributes.normal, color = new Float32Array(p.count * 3), grain = .94 + Math.abs(Math.sin(cx * 12.9 + cz * 7.7)) * .1;
    for (let i = 0; i < p.count; i++) { const k = grain * (.72 + .28 * Math.min(1, Math.max(0, p.getY(i)) / 2.2)) * (n.getY(i) > .5 ? 1.05 : 1); color.set([c.r * k, c.g * k, c.b * k], i * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(color, 3)); g.deleteAttribute("uv"); parts.push(g);
  }
  const ground = new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2).translate(0, -.03, 0); ground.deleteAttribute("uv");
  ground.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ground.attributes.position.count * 3).map((_, i) => [.52, .37, .23][i % 3]), 3)); parts.push(ground);
  const out = mergeGeometries(parts); parts.forEach(p => p.dispose()); return out;
}

/** Position-only copy of every solid surface: one draw call in the shadow pass. */
function shadowProxy(meshes) {
  const parts = [];
  for (const m of meshes) {
    const p = m.geometry.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(out, 3)); g.setIndex(m.geometry.index.clone()); parts.push(g);
  }
  const merged = mergeGeometries(parts), mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  mesh.castShadow = true; mesh.name = "shadow"; mesh.frustumCulled = false; mesh.onBeforeRender = () => {}; mesh.layers.set(0); return mesh;
}

export function createWorldView({ scene, renderer, manifest, art, dummy, rig, high, shadows = true }) {
  const group = new THREE.Group(); group.name = "map"; scene.add(group);
  const live = Boolean(renderer?.getContext), sunDir = new THREE.Vector3(...manifest.sun.dir).normalize(), owned = [];
  const [[x0, , z0], [x1, y1, z1]] = manifest.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, reach = Math.hypot(x1 - x0, z1 - z0) / 2 + 2;
  const sun = new THREE.DirectionalLight(new THREE.Color(...manifest.sun.color), manifest.sun.intensity);
  sun.position.set(cx, 0, cz).addScaledVector(sunDir, 70); sun.target.position.set(cx, 0, cz); group.add(sun, sun.target);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach * .72, bottom: -reach * .72, near: 8, far: 130 }); sun.shadow.camera.updateProjectionMatrix();
  sun.castShadow = shadows; sun.shadow.mapSize.setScalar(high ? 4096 : 2048); sun.shadow.bias = -.00035; sun.shadow.normalBias = .022; sun.shadow.radius = 1.6;
  scene.fog = new THREE.FogExp2(new THREE.Color(...manifest.haze.color), manifest.haze.density);
  const dome = skyDome(art?.sky ?? null, sunDir, manifest); group.add(dome);

  const glow = { value: 9 };
  if (art) {
    const root = art.scene; root.updateMatrixWorld(true); const solid = [], leaf = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, name = m.name, baked = Boolean(art.light) && o.geometry.attributes.uv1 !== undefined;
      o.frustumCulled = false; o.matrixAutoUpdate = false; o.receiveShadow = name !== "far" && name !== "glow";
      if (!m.userData.ready) {
        m.userData.ready = true;
        if (manifest.uvScale === 32 && !TILED.has(name)) for (const t of [m.map, m.normalMap]) if (t) { t.repeat.set(32, 32); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = high ? 8 : 2; t.needsUpdate = true; }
        if (m.map && TILED.has(name)) m.map.anisotropy = 4;
        if (m.normalMap) m.normalScale.setScalar(name === "sand" || name === "asphalt" ? 1.1 : .8);
        if (name === "glass") { Object.assign(m, { transparent: true, opacity: .16, depthWrite: false, roughness: .04, metalness: .1, envMapIntensity: 1.6 }); m.color.setHex(0x9fd0d6); }
        if (name === "foliage") { m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; }
        if (name === "glow") m.userData.uniforms = { uGlow: glow };
        if (baked) { m.lightMap = art.light; m.lightMapIntensity = Math.PI * manifest.light.scale; m.aoMapIntensity = .6; }
        patchMaterial(m, rig, { key: name, baked, paint: name === "paint", glow: name === "glow", wear: WEAR.has(name) && Boolean(m.map), far: name === "far" });
      }
      if (name === "foliage") leaf.push(o); else if (!["far", "glass", "glow"].includes(name)) solid.push(o);
    });
    group.add(root);
    if (shadows) { const proxy = shadowProxy(solid); group.add(proxy); owned.push(proxy); if (high) leaf.forEach(o => { o.castShadow = true; }); }
  } else {
    const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 }), rig, { key: "block" }), mesh = new THREE.Mesh(blockGeometry(manifest), m);
    mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); owned.push(mesh);
    const mesa = new THREE.InstancedMesh(new THREE.CylinderGeometry(.62, 1, 1, 9).translate(0, .5, 0), patchMaterial(new THREE.MeshStandardMaterial({ color: 0xb5714a, roughness: 1, flatShading: true }), rig, { key: "mesa" }), 18), m4 = new THREE.Matrix4();
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, d = 210 + Math.abs(Math.sin(i * 7.3)) * 170, s = 26 + Math.abs(Math.sin(i * 3.1)) * 46; mesa.setMatrixAt(i, m4.makeScale(s, 14 + Math.abs(Math.cos(i * 5.7)) * 40, s).setPosition(Math.cos(a) * d, -3, Math.sin(a) * d)); }
    mesa.frustumCulled = false; group.add(mesa); owned.push(mesa);
  }

  // Image-based light from the same sky.
  let environment = null;
  if (live) {
    const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), d = dome.clone(); d.material = dome.material.clone(); d.material.uniforms.disc.value = .35; d.material.uniforms.map.value = art?.sky ?? null; s.add(d);
    environment = pm.fromScene(s, .02, .1, 20); d.material.dispose(); pm.dispose(); scene.environment = environment.texture; scene.environmentIntensity = 1;
  } else scene.add(new THREE.HemisphereLight(0xbfd6ff, 0xb08a60, 2));

  // Population counter on the neon sign.
  let sign = null, shown = -1;
  if (manifest.sign && typeof document !== "undefined") {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128; const ctx = c.getContext("2d"), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const { p, yaw = 0, size: [w, h] } = manifest.sign, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, color: new THREE.Color(5, 5, 5) }));
    mesh.position.set(p[0], p[1], p[2] + .02); mesh.rotation.y = yaw; group.add(mesh); owned.push(mesh);
    sign = n => { if (n === shown) return; shown = n; ctx.clearRect(0, 0, 256, 128); ctx.font = "700 112px 'Arial Narrow', Impact, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; const text = String(n).padStart(2, "0"); ctx.shadowColor = "#ff8a1e"; ctx.shadowBlur = 22; ctx.fillStyle = "#ffb545"; ctx.fillText(text, 128, 68); ctx.shadowBlur = 0; ctx.fillStyle = "#fff0cf"; ctx.globalAlpha = .55; ctx.fillText(text, 128, 68); ctx.globalAlpha = 1; t.needsUpdate = true; };
  }

  // Test mannequins.
  const spots = manifest.mannequins, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), gone = new THREE.Matrix4().makeScale(0, 0, 0), at = new THREE.Vector3();
  const bodies = [], coats = [0xd9593f, 0x2f9d98, 0xe3a43a, 0xdad3c4, 0x4d6b8a, 0xb8463f];
  if (spots.length) {
    const find = name => { const m = dummy?.getObjectByName(name); if (!m) return null; const g = m.geometry.clone(); if (g.attributes.position.normalized) { const p = g.attributes.position, o = new Float32Array(p.count * 3), v = new THREE.Vector3(); m.updateWorldMatrix(true, false); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(o, i * 3); g.setAttribute("position", new THREE.BufferAttribute(o, 3)); } return g; };
    const headY = 1.55, bodyG = find("dummy_body") ?? new THREE.CapsuleGeometry(.19, 1.1, 4, 10).translate(0, .78, 0), headG = find("dummy_head") ?? new THREE.SphereGeometry(.13, 12, 10).translate(0, .11, 0), painted = Boolean(dummy);
    if (painted) headG.computeBoundingBox();
    const lift = painted && headG.boundingBox.min.y > .8 ? 0 : headY;
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: painted, roughness: .5 }), rig, { key: "dummy", paint: painted });
    for (const g of [bodyG, headG]) { const mesh = new THREE.InstancedMesh(g, mat, spots.length); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh); bodies.push(mesh); owned.push(mesh); }
    spots.forEach(([x, y, z, yaw], i) => { q.setFromAxisAngle(up, yaw * Math.PI / 180 + Math.PI); bodies[0].setMatrixAt(i, m4.compose(at.set(x, y, z), q, one)); bodies[1].setMatrixAt(i, m4.compose(at.set(x, y + lift, z), q, one)); bodies[0].setColorAt(i, new THREE.Color(coats[i % coats.length]).lerp(new THREE.Color(0xffffff), .25)); bodies[1].setColorAt(i, new THREE.Color(0xffffff)); });
  }
  const headState = spots.map(() => true);

  // Drifting dust near the viewer.
  let dust = null;
  if (live) {
    const n = high ? 260 : 90, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random() * 14 - 7;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    dust = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, px: { value: 1 } },
      vertexShader: "uniform float time,px;uniform vec3 eye;varying float a;void main(){vec3 p=position+vec3(time*.32,sin(time*.4+position.x*3.)*.3,time*.11);p=mod(p-eye+7.,14.)-7.;float r=length(p);vec4 v=viewMatrix*vec4(p+eye,1.);gl_Position=projectionMatrix*v;a=smoothstep(7.,3.,r)*smoothstep(.3,1.2,r);gl_PointSize=px*(1.2+fract(position.y*9.)*1.6)*3.2/max(.5,-v.z);}",
      fragmentShader: "varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.5,1.12,.74),a*.34*smoothstep(.5,.12,d));}" }));
    dust.frustumCulled = false; group.add(dust); owned.push(dust);
  }
  let time = 0;
  return {
    group, sun, sunDir, environment: environment?.texture ?? null, glow, bodies,
    heads(list) { list.forEach((m, i) => { if (m.head === headState[i] || !bodies[1]) return; headState[i] = m.head; bodies[1].setMatrixAt(i, m.head ? m4.compose(at.set(m.x, m.y + 1.55, m.z), q.setFromAxisAngle(up, m.yaw + Math.PI), one) : gone); bodies[1].instanceMatrix.needsUpdate = true; }); },
    population(n) { sign?.(n); },
    /** 0 in the open, up to 1 deep inside a building. */
    indoor(x, y, z) { let k = 0; for (const [a, b, c, d, e, f] of manifest.indoor) if (x > a && x < d && y > b && y < e && z > c && z < f) k = Math.max(k, Math.min(1, Math.min(x - a, d - x, z - c, f - z) / 1.6)); return k; },
    zone(x, z) { return manifest.zones.find(([, a, b, c, d]) => x >= a && x <= b && z >= c && z <= d)?.[0] ?? ""; },
    update(dt, camera, height) { time += dt; if (dust) { const u = dust.material.uniforms; u.time.value = time; u.eye.value.copy(camera.position); u.px.value = (height ?? 900) / 900 * 2.2; } glow.value = 9 * (1 + (Math.sin(time * 41) > .985 ? -.3 : 0) + Math.sin(time * 7) * .015); },
    setShadows(on, size = 4096) { sun.castShadow = on; if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.setScalar(size); sun.shadow.map?.dispose(); sun.shadow.map = null; } },
    dispose() { environment?.dispose(); for (const o of owned) { o.geometry.dispose(); o.material.dispose?.(); o.dispose?.(); } dome.geometry.dispose(); dome.material.dispose(); sun.shadow.dispose(); group.removeFromParent(); if (scene.environment === environment?.texture) scene.environment = null; },
  };
}
