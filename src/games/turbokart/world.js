import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hook, inject } from "../../pbr-craft.js";
import { checkpointLights } from "./finish.js";
import { hasArtPack } from "./karts.js";

export function place(node, pose) {
  node.position.copy(pose.p);
  node.rotation.set(pose.pitch, pose.yaw, pose.bank, "YXZ");
  return node;
}

// Keep decoded images across the preview / race transition. Each world owns
// its own textures, so disposing the preview cannot invalidate the new race.
const images = new Map();
let preparing;
export function prepareTrackArt() {
  if (!hasArtPack()) return;
  const loader = new T.ImageLoader();
  const names = ["sky", ...["pier", "road", "sand", "basalt"].flatMap((id) => [id, id + "-n"])];
  return (preparing ??= Promise.all(names.map(async (name) => {
    try {
      const image = await loader.loadAsync("./turbokart/" + name + ".webp");
      await image.decode?.();
      images.set(name, image);
    } catch {
      // Missing track art still has the same solid colours as the offline game.
    }
  })).then(() => images.size === names.length));
}

function texture(name, normal = false) {
  if (!hasArtPack()) return null;
  const image = images.get(name);
  // Synchronous previews may precede prepare(). An empty sampler renders
  // black until the fetch finishes and creates a mid-race upload.
  if (!image) return null;
  const map = new T.Texture(image);
  map.needsUpdate = true;
  if (!normal) map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

function surface(name, night = false, grain) {
  const map = texture(name);
  if (name === "road") {
    const asphalt = new T.MeshStandardMaterial({
      color: map ? 0xffffff : 0x697588,
      map,
      normalMap: texture("road-n", true),
      normalScale: new T.Vector2(0.92, 0.92),
      roughness: 0.69,
      side: T.DoubleSide,
    });
    // The existing photograph encodes the same grain in each colour channel.
    // Reuse its linear luminance for exposed aggregate and rough tar.
    if (map) asphalt.onBeforeCompile = (shader) => {
      shader.uniforms.lantern = { value: night ? 1 : 0 };
      shader.fragmentShader = "uniform float lantern;\n" + shader.fragmentShader
        .replace("#include <map_fragment>", `
          float stone = texture2D(map, vMapUv).r;
          diffuseColor.rgb = vec3(.048,.061,.085) + stone * vec3(1.25,1.36,1.52);
        `)
        .replace("#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(.83 - stone * 3.2, .36, .84);
        `)
        .replace("#include <opaque_fragment>", `
          float glancing = 1. - saturate(dot(normal, normalize(vViewPosition)));
          float sheen = glancing * glancing * (1. - roughnessFactor);
          vec2 road = vMapUv * 6.;
          float edge = smoothstep(2., 8., abs(road.x - 9.45));
          // A lantern every 14 metres, alternating shoulders.
          float side = sign(9.45 - road.x);
          float pool = .5 + .5 * side * cos(road.y * .2244);
          outgoingLight += sheen * (vec3(.12,.16,.24) +
            lantern * vec3(.61,.19,.06) * (.08 + edge * pool * pool));
          #include <opaque_fragment>
        `);
    };
    if (grain) {
      // Keep the photographed tar online and press the same wet wheel paths
      // into both versions. Bends and banking preclude a single mirror plane.
      hook(asphalt, "wheel paths", shader => {
        let f = inject(shader.fragmentShader, "#include <roughnessmap_fragment>", `
          float film = smoothstep(.38,.77,.24*sin(vCraftUv.y*3.)+.19*cos(vCraftUv.x*4.)
            +.57*cos(vCraftUv.x*12.+.55*sin(vCraftUv.y))+.26*(gDetail.b-.8));
        `);
        f = inject(f, "#include <metalnessmap_fragment>", "roughnessFactor=mix(roughnessFactor,.18,film);");
        shader.fragmentShader = inject(f, "#include <opaque_fragment>", `
          float gloss=1.-saturate(dot(normal,normalize(vViewPosition)));
          outgoingLight+=vec3(.24,.33,.49)*gloss*gloss*film;`, true);
      });
      grain(asphalt, "asphalt", { scale: 1.3, bump: map ? .18 : .43, cavity: .54, rough: .5 });
    }
    return asphalt;
  }
  if (grain && name === "pier") return grain(new T.MeshStandardMaterial({
    map, color: map ? 0xffffff : 0xe7ae73, normalMap: texture("pier-n", true),
    roughness: .49, side: T.DoubleSide,
  }), "wood", { scale: 2.2, bump: .38, cavity: .61 });
  return new T.MeshPhongMaterial({
    map,
    color: map ? 0xffffff : { pier: 0xe7ae73, basalt: 0x543342, sand: 0xffdf8a }[name],
    normalMap: texture(name + "-n", true),
    normalScale: new T.Vector2(0.42, 0.42),
    specular: 0x18182b,
    shininess: 14,
    side: T.DoubleSide,
  });
}

function painted(background, labels, width = 128) {
  if (typeof document === "undefined") return new T.MeshBasicMaterial({ color: background });
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  c.width = width;
  c.height = 128 * labels.length;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, c.height);
  ctx.lineWidth = 8;
  ctx.font = "italic 1000 92px sans-serif";
  ctx.textAlign = "center";
  for (const [text, foreground] of labels) {
    ctx.strokeStyle = ctx.fillStyle = foreground;
    ctx.strokeRect(5, 5, width - 10, 118);
    ctx.fillText(text, width / 2, 96, width - 50);
    ctx.translate(0, 128);
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map });
}

function ribbon(
  root,
  track,
  start,
  end,
  left,
  right,
  height,
  material,
  repeat = 8,
  steps = Math.ceil((end - start) / 1.6),
) {
  const pos = [],
    uv = [],
    ix = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      d = start + t * (end - start);
    for (const x of [left, right]) {
      const p = track.pose(d, x, typeof height === "function" ? height(t, x) : height).p;
      pos.push(...p.toArray());
      uv.push((x - left) / repeat, d / repeat);
    }
    const n = i * 2;
    if (i < steps) ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, material);
  root.add(mesh);
  return mesh;
}

function atmosphere(root, index) {
  const sky = new T.Mesh(
    new T.SphereGeometry(540, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { panorama: { value: texture("sky") }, theme: { value: index } },
      vertexShader: `varying vec3 v;
    void main(){
      v=position;
      gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
    }`,
      fragmentShader: `varying vec3 v; uniform sampler2D panorama; uniform float theme;
    void main(){
      vec3 n=normalize(v);
      vec2 uv=vec2(atan(n.z,n.x)*.159155+.5,asin(n.y)*.31831+.5);
      vec3 hdr=texture2D(panorama,uv).rgb;
      float h=smoothstep(-.05,.52,n.y);
      vec3 sky=mix(vec3(.69,.96,1.),vec3(.012,.37,1.),h);
      sky+=max(vec3(0.),hdr-.11)*1.55;
      if(theme>.5)sky=mix(vec3(.95,.29,.44),vec3(.026,.022,.21),h)+hdr*.28;
      if(theme>1.5)sky=mix(vec3(1.,.47,.085),vec3(.38,.042,.18),h)+hdr*.45;
      // Compress two banks of the panorama towards the horizon. The lower
      // bank picks up the last warm light through the distance haze.
      float low=texture2D(panorama,vec2(uv.x+.31,.56+.65*n.y)).r;
      float bank=smoothstep(.04,.29,low)*(1.-smoothstep(.04,.32,n.y));
      float high=smoothstep(.075,.37,hdr.r);
      vec3 cloud=theme<.5?vec3(1.,.89,.74):theme<1.5?vec3(1.,.49,.38):vec3(1.,.72,.36);
      sky=mix(sky,cloud,.53*bank+.28*high);
      float sun=max(0.,dot(n,normalize(vec3(.34,.24,-1.))));
      sky+=vec3(1.,.8,.43)*(pow(sun,45.)*.6+smoothstep(.996,.997,sun)*3.);
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  );
  // Draw the distant layers last so depth rejects covered sky and water.
  sky.frustumCulled = false;
  sky.renderOrder = 3;
  root.add(sky);
  const sea = new T.Mesh(
    new T.PlaneGeometry(1150, 1150),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 }, theme: { value: index } },
      vertexShader: `varying vec3 p;
    void main(){p=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying vec3 p;uniform float theme,time;
    void main(){
      vec2 a=p.xz;float w=sin(a.y*1.55+sin(a.x*.84+time)+time)+sin(a.x*.51+a.y*2.8-time);
      vec3 c=mix(vec3(.005,.48,.64),vec3(.015,.93,.81),w*.23+.5);
      c+=smoothstep(1.68,2.,w)*.78;
      if(theme>.5)c=vec3(.64,.35,.68)+w*.055;
      if(theme>1.5)c=mix(vec3(1.,.072,.006),vec3(1.,.77,.041),smoothstep(.35,1.6,w));
      c=mix(c,vec3(.97,.76,.76),smoothstep(65.,310.,distance(cameraPosition,p)));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  );
  sea.renderOrder = 2;
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = index === 1 ? -22 : -2;
  root.add(sea);
  return (t) => {
    sea.material.uniforms.time.value = t;
  };
}

// A closed leaf with a raised midrib, notched edges and a drooping tip.
// Both sides are visible from the road and from above the launch ramps.
function palmLeaf(far = false) {
  const xyz = [], ix = [];
  const widths = far ? [0, 0.55, 0.62, 0.44, 0] : [0, 0.36, 0.57, 0.62, 0.44, 0.64, 0.55, 0.32, 0.46, 0.34, 0];
  for (let i = 0; i < widths.length; i++) {
    const t = i / (widths.length - 1), w = widths[i];
    const x = 4 * t, y = t * (2.6 - 3.65 * t);
    xyz.push(x, y + w * 0.36, 0, x, y, w, x, y + w * 0.09, 0, x, y, -w);
    if (!i) continue;
    for (let j = 0; j < 4; j++) {
      const a = 4 * (i - 1) + j, b = 4 * (i - 1) + (j + 1) % 4;
      if (i > 1) ix.push(a, b, a + 4);
      if (w) ix.push(b, b + 4, a + 4);
    }
  }
  const leaf = new T.BufferGeometry();
  leaf.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  leaf.setIndex(ix);
  leaf.computeVertexNormals();
  return leaf;
}

function blossom() {
  const g = new T.SphereGeometry(0.5, 14, 9);
  const p = g.attributes.position;
  // Keep the sphere's continuous normals across the seam and poles. A
  // shallow scallop breaks the silhouette without creasing the shading.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = 1 + 0.045 * Math.sin(5 * Math.atan2(z, x) + 3 * y) * (1 - 4 * y * y);
    p.setXYZ(i, x * r, y, z * r);
  }
  return g;
}

// Bake the fixed sun and hemisphere into compact vertex colours. One
// multi-draw keeps independent frustum tests for the sections in each view.
function scenery(root, groups, sun, hemi, lava) {
  const dir = sun.position.clone().normalize(),
    normal = new T.Matrix3(),
    v = new T.Vector3(),
    light = new T.Color(),
    toLamp = new T.Vector3();
  const byte = (c) => Math.round(Math.min(1, c) * 255);
  let vertices = 0, indices = 0;
  for (const group of groups.values()) {
    group.vertices = group.indices = 0;
    for (const { g } of group.instances) {
      group.vertices += g.attributes.position.count;
      group.indices += g.index?.count ?? g.attributes.position.count;
    }
    vertices += group.vertices;
    indices += group.indices;
  }
  const batch = new T.BatchedMesh(groups.size, vertices, indices, new T.MeshBasicMaterial({ vertexColors: true }));
  batch.sortObjects = batch.frustumCulled = false;
  for (const group of groups.values()) {
    const xyz = new Float32Array(group.vertices * 3),
      rgb = new Uint8Array(group.vertices * 3),
      ix = new Uint32Array(group.indices);
    let offset = 0, next = 0;
    for (const { g, transform, color, glow, lamp, thin } of group.instances) {
      const base = offset / 3;
      normal.getNormalMatrix(transform);
      for (let i = 0; i < g.attributes.position.count; i++) {
        v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(transform);
        v.toArray(xyz, offset);
        if (lamp) toLamp.subVectors(lamp, v);
        if (glow) light.copy(color);
        else {
          v.fromBufferAttribute(g.attributes.normal, i).applyNormalMatrix(normal);
          const direct = Math.max(0, dir.dot(v)) * sun.intensity;
          light.copy(hemi.groundColor).lerp(hemi.color, v.y * 0.5 + 0.5).multiplyScalar(hemi.intensity);
          light.r += sun.color.r * direct;
          light.g += sun.color.g * direct;
          light.b += sun.color.b * direct;
          light.multiply(color).multiplyScalar(1 / Math.PI);
          // Transmitted sunlight through thin palms and cherry petals.
          if (thin) {
            const through = Math.max(0,-dir.dot(v)) * .62;
            light.r += through * Math.sqrt(color.r);
            light.g += through * Math.sqrt(color.g) * .82;
            light.b += through * Math.sqrt(color.b) * .35;
          }
          // Warm edge on the side facing the nearest hanging lantern.
          if (lamp) {
            const rim = Math.max(0, toLamp.normalize().dot(v)) ** 2;
            light.r += 0.39 * rim + 0.045;
            light.g += 0.12 * rim;
            light.b += 0.042 * rim + 0.035;
          }
          // Bake reflected magma into the undersides of the basalt and piers.
          if (lava) {
            const heat = Math.max(0, 1 - Math.max(0, xyz[offset + 1] + 1.8) * 0.39);
            light.r += heat * 0.96;
            light.g += heat * 0.14;
          }
        }
        if (thin && glow) {
          // The checkers turn as a single section about their hoist.
          v.fromBufferAttribute(g.attributes.normal,i).applyNormalMatrix(normal);
          const back = Math.max(0,-dir.dot(v))*.38;
          light.r += back;
          light.g += back*.58;
          light.b += back*.15;
        }
        rgb[offset++] = byte(light.r);
        rgb[offset++] = byte(light.g);
        rgb[offset++] = byte(light.b);
      }
      const count = g.index?.count ?? g.attributes.position.count;
      for (let i = 0; i < count; i++) ix[next++] = base + (g.index ? g.index.array[i] : i);
    }
    const section = new T.BufferGeometry();
    section.setAttribute("position", new T.BufferAttribute(xyz, 3));
    section.setAttribute("color", new T.BufferAttribute(rgb, 3, true));
    section.setIndex(new T.BufferAttribute(ix, 1));
    group.id = batch.addInstance(batch.addGeometry(section));
    group.instances.length = 0;
    section.dispose();
  }
  root.add(batch);
  return batch;
}

export function world(scene, track, high, grain) {
  const { index, length, pose } = track,
    night = index === 1,
    lava = index === 2;
  const root = new T.Group();
  scene.add(root);
  scene.fog = new T.Fog([0xffebd5, 0xffadbd, 0xffab75][index], 29, high ? 218 : 155);
  const sky = atmosphere(root, index);
  const sun = new T.DirectionalLight(lava ? 0xffc184 : 0xfff1da, night ? 1.45 : 2.04);
  sun.position.set(-42, 64, -36);
  const hemi = new T.HemisphereLight(night ? 0xffe0ff : 0xfffeff, night ? 0x7e5df9 : 0xbc99bb, night ? 1.65 : 1.84);
  const sunlight = sun.position.clone();
  sun.castShadow = high;
  sun.shadow.mapSize.set(768,768);
  sun.shadow.radius = 2;
  sun.shadow.normalBias = .037;
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, far: 140 });
  sun.shadow.camera.updateProjectionMatrix();
  root.add(sun, sun.target, hemi);

  // Group repeated scenery in bounded chunks so each eye culls independently.
  const geometry = {
    bloom: night && blossom(),
    leaf: !index && palmLeaf(),
    box: new T.BoxGeometry(),
    ball: new T.SphereGeometry(0.5, 8, 5),
    pole: new T.CylinderGeometry(0.5, 0.5, 1, 7),
    cone: new T.ConeGeometry(0.5, 1, 8),
    rock: new T.DodecahedronGeometry(0.5),
    peak: new T.CylinderGeometry(0.3, 0.5, 1, 7),
  };
  const groups = new Map();
  const hub = new T.Object3D(),
    obj = new T.Object3D();
  const sectionLength = 38;
  const bulbs = [];
  let bucket = 0, lamp;
  function here(d, x = 0, h = 0, flat = false) {
    bucket = Math.floor(((d + length) % length) / sectionLength);
    place(hub, pose(d, x, h));
    if (flat) hub.rotation.set(0, hub.rotation.y, 0);
    hub.updateMatrix();
  }
  function put(type, color, x, y, z, w, h, d, rz = 0, rx = 0, ry = 0, glow = false) {
    if (!groups.has(bucket)) groups.set(bucket, { instances: [] });
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(rx, ry, rz, "YXZ");
    obj.updateMatrix();
    const transform = new T.Matrix4().multiplyMatrices(hub.matrix, obj.matrix);
    if (glow && type === "ball" && color === cream) bulbs.push(transform);
    groups.get(bucket).instances.push({
      g: geometry[type],
      lamp: type === "bloom" ? lamp : null,
      transform, thin: type === "leaf" || type === "bloom" || bucket.isObject3D,
      color: new T.Color(color),
      glow,
    });
  }
  const ink = 0x232445,
    gold = 0xffba12,
    cream = 0xfff6d7,
    red = 0xf22c48;
  const accent = night ? 0xff387f : lava ? 0xff6928 : 0x00aaba;
  const rainbow = [0xff4962, 0xff9220, 0xffef21, 0x53f789, 0x29dcff, 0x8465ff, 0xff59c4];
  const plank = surface("pier", night, grain),
    road = surface(lava ? "basalt" : "road", night, grain);
  const sand = !index ? surface("sand") : null;
  for (let i = 0; i < 12; i++) {
    const a = (length * i) / 12,
      b = (length * (i + 1)) / 12;
    const timber = !index && (i < 3 || i === 7 || i === 11);
    ribbon(root, track, a, b, -9.45, 9.45, 0, timber ? plank : road, timber ? 9 : 6);
    if (!index && !timber && i !== 6) ribbon(root, track, a, b, -19, 19, -0.63, sand, 9);
  }
  const count = Math.ceil(length / 3.15),
    span = length / count;
  for (let i = 0; i < count; i++) {
    const d = (i + 0.5) * span;
    here(d);
    for (const s of [-1, 1]) {
      const tone = i % 2 ? cream : night ? 0x18dfff : 0xff2445;
      put("box", tone, 8.54 * s, 0.055, 0, 0.99, 0.16, span * 1.05, 0, 0, 0, true);
      put("box", ink, 9.34 * s, 0.15, 0, 0.46, 1.26, span * 1.35);
      put("box", i % 4 < 2 ? accent : cream, 9.34 * s, 0.75, 0, 0.52, 0.33, span * 1.34, 0, 0, 0, night || lava);
      put("box", cream, 7.91 * s, 0.034, 0, 0.12, 0.045, span * 1.14);
      if (i % 3 === 0) put("box", cream, 3.64 * s, 0.035, 0, 0.13, 0.048, 2.25);
      if (i % 4 === 0) put("pole", ink, s * 8.81, -7, 0, 0.64, 13.9, 0.64);
    }
    put("box", ink, 0, -0.63, 0, 18.8, 0.7, span * 1.5);
  }
  here(0);
  for (let n = 0; n < 24; n++)
    for (let j = 0; j < 3; j++)
      put("box", (n + j) % 2 ? cream : ink, (n - 11.5) * 0.694, 0.05, j * 0.69, 0.7, 0.06, 0.7);
  for (let i = 0; i < 8; i++) {
    here(-3 - 4.8 * (i >> 1), i % 2 ? 2.1 : -2.1);
    put("box", cream, 0, 0.045, -1.7, 3.12, 0.054, 0.16);
    for (const s of [-1, 1]) put("box", cream, s * 1.48, 0.045, -1.35, 0.16, 0.054, 0.76);
  }

  // Double-sided start gantry with a moving checker pennant on either side.
  const flags = [], arches = [];
  const signs = painted("#241f48", [["TURBO BENTO", "#fff9ce"], ["»  BOOST  »", "#ffd22a"]], 1024);
  function gantry(d, finish) {
    here(d);
    const tint = finish ? accent : gold;
    // Leave clearance for the airborne pack on the volcano finish straight.
    const lift = d === 0 ? (lava ? 7 : 3) : d === -25 ? 0.65 : 0;
    arches.push({ d, lift });
    if (lift) for (const side of [-1, 1]) put("box", ink, 9 * side, lift / 2, 0, 1.45, lift, 1.57);
    hub.translateY(lift);
    hub.updateMatrix();
    for (const s of [-1, 1]) {
      put("box", ink, 9 * s, 3.67, 0, 1.45, 7.6, 1.57);
      put("box", tint, 9 * s, 4.3, 0, 1.69, 6.86, 1.71);
      put("box", cream, 9 * s, 3.85, 0, 1.79, 0.55, 1.8);
      put("box", tint, 7.98 * s, 6.07, 0, 1.7, 4.25, 1.58, -s * 0.77);
      for (let j = 0; j < 5; j++) put("ball", cream, 8.9 * s, 1.6 + j * 0.92, 0.93, 0.36, 0.36, 0.21, 0, 0, 0, true);
      put("pole", ink, 9 * s, 8.42, 0, 0.12, 4.2, 0.12);
      if (!finish) continue;
      // One moving section of the scenery batch per checker flag.
      const banner = place(new T.Object3D(), pose(d, s * 9, 10.45 + lift));
      const saved = bucket;
      bucket = banner;
      hub.matrix.identity();
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 3; j++)
          put("box", (i + j) % 2 ? ink : cream, s * (i + 0.5) * 0.47, -(j + 0.5) * 0.47, 0,
            0.475, 0.475, 0.07, 0, 0, 0, true);
      flags.push(banner);
      bucket = saved;
      hub.updateMatrix();
    }
    put("box", tint, 0, 7.26, 0, 19.68, 2.16, 1.86);
    put("box", ink, 0, 6.16, 0, 16.1, 0.28, 1.5);
    for (let j = -6; j <= 6; j++) put("ball", cream, j, 6.06, 0.86, 0.27, 0.27, 0.27, 0, 0, 0, true);
    for (const s of [-1, 1]) {
      const sign = new T.Mesh(new T.PlaneGeometry(14, 1.76), signs);
      const uv = sign.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + (finish ? 1 : 0)) * 0.5);
      place(sign, pose(d));
      sign.translateY(7.26 + lift);
      sign.translateZ(s * 0.942);
      if (s < 0) sign.rotateY(Math.PI);
      root.add(sign);
    }
  }
  gantry(0, true);
  gantry(-25, true);
  for (const [i, pad] of track.pads.entries()) {
    if (i % 2 === 0) gantry(pad.d, false);
    here(pad.d, pad.x);
    for (let j = 0; j < 7; j++)
      put(
        "box",
        night ? rainbow[j] : j % 2 ? 0xff9621 : gold,
        0,
        0.081,
        (j - 3) * 0.87,
        4.95,
        0.072,
        0.9,
        0,
        0,
        0,
        true,
      );
    for (let j = -1; j <= 1; j++)
      for (const s of [-1, 1]) put("box", cream, s * 0.92, 0.14, j * 1.73, 2.22, 0.07, 0.43, 0, 0, -s * 0.5, true);
  }
  for (const r of track.ramps) {
    const half = r.big ? 8 : 3.45;
    ribbon(root, track, r.d - 6, r.d, r.x - half, r.x + half, (t) => 0.065 + t * 1.05, plank, 5, 6);
    here(r.d - 3, r.x, 0.63);
    for (const i of [-1, 1]) put("box", gold, i * (half - 0.1), 0, 0, 0.28, 0.2, 6.2, 0, 0.175, 0, true);
    for (let j = -2; j <= 2; j++)
      put("box", accent, 0, 0.09 - 0.175 * j, j, half * 1.62, 0.085, 0.46, 0, 0.175, 0, true);
  }

  function palm(s) {
    const lean = s * 0.19;
    for (let j = 0; j < 6; j++)
      put(
        "peak",
        j % 2 ? 0xa65735 : 0xc67544,
        lean * j,
        j * 1.15 - 0.34,
        0,
        0.98 - j * 0.056,
        1.43,
        0.98 - j * 0.056,
        -lean,
      );
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4;
      put("leaf", [0x10a869, 0x87d932, 0x40c950][j % 3], lean * 5, 5.92, 0,
        j % 2 ? 0.87 : 1, 1, 1, j % 2 ? 0.48 : -0.09, 0.17 * s, a);
      if (j < 3) put("ball", 0x8f452e, lean * 5 + 0.48 * Math.cos(a), 5.52, 0.48 * Math.sin(a), 0.65, 0.74, 0.65);
    }
  }
  function cherry(s, i) {
    lamp = new T.Vector3(-s * 2.5, 4.67, 0).applyMatrix4(hub.matrix);
    put("peak", 0x71375f, 0, 1.21, 4.6, 1.04, 5.5, 1.04, -0.19 * s);
    const plum = i % 3 === 1;
    for (let j = 0; j < 6; j++) {
      const a = j * Math.PI / 3 + i * 1.7, upper = j % 2;
      const r = upper ? 1.55 : 2.08;
      const color = upper ? (plum ? 0xe483fa : 0xff97cb) : (plum ? 0xab4bc2 : 0xf44791);
      put("bloom", color, 0.42 * s + r * Math.cos(a), 4.05 + upper * 1.28 + 0.28 * Math.sin(a),
        4.6 + r * Math.sin(a), 4.3, 3.15, 4.05, 0.15 * Math.cos(a), 0, a);
    }
    put("bloom", plum ? 0xffb3ec : 0xffc4c9, s * 0.65, 6.29, 4.7, 4.7, 3, 4.35, -0.1 * s);
  }
  function lantern(x, h, z) {
    put("pole", ink, x, h + 0.64, z, 0.055, 1.4, 0.055);
    put("ball", 0xff4e38, x, h, z, 0.97, 1.38, 0.97, 0, 0, 0, true);
    for (let j = -1; j <= 1; j++)
      put("pole", gold, x, h + j * 0.42, z, j ? 0.81 : 1, 0.104, j ? 0.81 : 1, 0, 0, 0, true);
    put("box", red, x, h - 0.88, z, 0.14, 0.53, 0.14);
  }
  for (let i = 0; i < length / 14; i++) {
    const s = i % 2 ? 1 : -1;
    here(i * 14, 12.3 * s, 0, true);
    if (!index) {
      put("rock", 0xffdf98, 0, -2.34, 0, 9, 4.8, 11);
      palm(s);
      if (i % 3 === 1) {
        put("pole", cream, 0, 0.9, 2.9, 0.14, 3.4, 0.14);
        put("cone", i % 2 ? red : accent, 0, 2.44, 2.9, 4, 1.38, 4);
        put("cone", cream, 0, 2.87, 2.9, 1.73, 0.74, 1.73);
      }
    } else if (night) {
      put("pole", ink, 0, 2.25, 0, 0.54, 7.5, 0.54);
      put("box", red, -s * 1.43, 5.88, 0, 4.12, 0.26, 0.44);
      lantern(-s * 2.5, 4.67, 0);
      cherry(s, i);
      if (i % 3 === 0) {
        put("box", ink, s * 3, 1, 0, 5, 7, 9);
        put("box", 0xff1f71, s * 3, 4, 0, 7, 0.37, 10, 0, 0, 0, true);
        for (let j = -2; j < 3; j++) lantern(s * 0.38, 2.62, j * 1.64);
      }
    } else {
      put("rock", 0x372443, 0, -2, 0, 10, 6.5, 12);
      for (let j = 0; j < 4; j++) {
        const h = 3 + ((i * j + 3) % 7),
          x = (j - 1.5) * 1.34;
        put("peak", j % 2 ? 0xaa49f9 : 0x5834cb, x, h * 0.29, j, 2, h, 2, -x * 0.17);
        put("cone", 0xf590ff, x * 1.5, h * 0.79, j, 1.42, 2.36, 1.42, -x * 0.17, 0, 0, true);
      }
    }
    if (i % 3 === 0) {
      const d = i * 14;
      // Suspend from level crossbars. Applying the road bank to an overhead
      // strand drops the inside lanterns several metres on Skyway. Keep the
      // entire airborne arc clear, including the strand after the finish.
      const at = length - d <= 42 ? -25 : d;
      here(at, 0, 0, true);
      let clearance = night ? 16 : 14;
      for (const ramp of track.ramps) {
        const ahead = (length + at - ramp.d) % length;
        if (ahead < (ramp.big ? 102 : 68)) clearance = Math.max(clearance, ramp.big ? 22 : 18);
      }
      for (const arch of arches) {
        const delta = Math.abs(at - arch.d);
        if (Math.min(delta, Math.abs(length - delta)) < 30)
          clearance = Math.max(clearance, 12 + arch.lift);
      }
      for (let j = -4; j <= 4; j++) {
        const h = clearance + j * j * 0.083;
        put("box", ink, j * 2.42, h, 0, 2.57, 0.054, 0.06, j * 0.068);
        if (night) lantern(j * 2.42, h - 0.8, 0);
        else put("cone", rainbow[(j + 5 + i) % 7], j * 2.42, h - 0.49, 0, 1.02, 1.14, 1.02, Math.PI);
      }
    }
  }
  if (!index)
    for (const d of [-12, 36, 340, 609]) {
      here(d, (d === -12 ? -1 : 1) * 14);
      for (let j = 0; j < 3; j++) {
        const x = (d === -12 ? -1 : 1) * j * 1.48;
        put("box", accent, x, j * 0.94, 0, 1.65, 1.42, 17.5);
        for (let i = -7; i <= 7; i++) {
          put("ball", rainbow[(i + 8 + j * 3) % 7], x, j * 0.94 + 1.18, i, 0.87, 1.07, 0.87);
          put("ball", cream, x, j * 0.94 + 1.76, i, 0.72, 0.7, 0.72);
        }
      }
      put("box", red, 0, 5.39, 0, 7, 0.36, 18);
      for (const z of [-8, 8]) put("pole", cream, 0, 2.24, z, 0.24, 6.4, 0.24);
    }
  if (track.cave) {
    const [a, b] = track.cave;
    for (let d = a; d < b; d += 3) {
      here(d);
      put("rock", 0x312342, 10, 2, 0, 3.21, 11, 7);
      put("rock", 0x2b213f, 7, 6.9, 0, 11, 4.7, 7);
      put("box", 0xf987ff, 4, 4.96, 0, 0.36, 0.38, 3.21, 0, 0, 0, true);
      put("box", gold, 3, 0.094, 0, 0.23, 0.11, 2, 0, 0, 0, true);
      for (const s of [-1, 1]) put("box", 0x78ffdc, 5.8 + s, 0.12, 0, 2.4, 0.08, 0.48, 0, 0, -s * 0.52, true);
    }
  }

  // Islands on the horizon and the caldera inside the circuit.
  bucket = -1;
  for (let i = 0; i < 28; i++) {
    const a = (i * Math.PI) / 14,
      h = 15 + ((i * 13) % 42);
    hub.position.set(99 + 246 * Math.cos(a), -3, 245 * Math.sin(a));
    hub.rotation.set(0, a, 0);
    hub.updateMatrix();
    if (!night) {
      put("rock", lava ? 0x633558 : 0x257c83, 0, 0, 0, 69, h * 1.85, 69);
      put("rock", lava ? 0xb44244 : 0x67b84d, 0, h * 0.62, 0, 53, h * 0.75, 53);
    }
  }
  if (lava) {
    hub.position.set(121, 0, -69);
    hub.updateMatrix();
    put("peak", 0x412346, 0, 15, 0, 68, 49, 68);
    put("peak", 0xff5420, 0, 39, 0, 43, 7, 43, 0, 0, 0, true);
    for (let j = 0; j < 8; j++) put("rock", 0x9a4957, j * 3, 48 + j * 4, 0, 19 + j, 14, 20);
  }
  // All road ribbons, ramps and sign faces with the same material can
  // share a draw. Their combined geometry is only a few hundred vertices.
  const ribbons = new Map();
  for (const mesh of root.children) {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.material.isShaderMaterial) continue;
    if (!ribbons.has(mesh.material)) ribbons.set(mesh.material, []);
    ribbons.get(mesh.material).push(mesh);
  }
  for (const [material, meshes] of ribbons) {
    const parts = meshes.map((m) => {
      m.updateMatrix();
      root.remove(m);
      return m.geometry.applyMatrix4(m.matrix);
    });
    // Let the karts and prelit scenery reject hidden normal-mapped pixels.
    const merged = new T.Mesh(mergeGeometries(parts), material);
    merged.receiveShadow = high && (material === road || material === plank);
    if (material !== signs) merged.renderOrder = 1;
    root.add(merged);
    for (const part of parts) part.dispose();
  }
  // Distant crowns and spectators only span a handful of pixels. Bake
  // simpler alternatives in the same multi-draw, leaving the road furniture
  // shared. Both eyes can choose independently without swapping GPU buffers.
  const detail = [];
  if (!lava) {
    const distant = new Map([
      [geometry.ball, new T.SphereGeometry(0.5, 5, 3)],
      [geometry.pole, new T.CylinderGeometry(0.5, 0.5, 1, 4)],
      [geometry.peak, new T.CylinderGeometry(0.3, 0.5, 1, 4)],
      [night ? geometry.bloom : geometry.leaf, night ? geometry.ball : palmLeaf(true)],
    ]);
    for (const [id, group] of groups) {
      if (typeof id !== "number" || id < 0) continue;
      const near = { instances: [] }, far = { instances: [] };
      const shared = [];
      for (const part of group.instances) {
        const g = distant.get(part.g);
        if (g) {
          near.instances.push(part);
          far.instances.push({ ...part, g });
        } else shared.push(part);
      }
      group.instances = shared;
      if (near.instances.length) detail.push({ center: pose((id + 0.5) * sectionLength).p, near, far });
    }
    for (const { near, far } of detail) {
      groups.set(near, near);
      groups.set(far, far);
    }
  }
  checkpointLights(root, bulbs);
  const landscape = scenery(root, groups, sun, hemi, lava);
  for (const { far } of detail) landscape.setVisibleAt(far.id, false);
  for (const f of flags) f.userData.section = groups.get(f).id;

  const cube = new T.BoxGeometry(1.55, 1.55, 1.55),
    mystery = painted("#008de7", [["?", "#ffffbb"]]);
  const halo = new T.MeshBasicMaterial({
    color: 0x00faff,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const shellBox = new T.BoxGeometry(1.76, 1.76, 1.76);
  // The pickup and its transparent shell share transforms across both views.
  const pickups = new T.InstancedMesh(cube, mystery, track.boxes.length);
  // Fixed ember origins precede the moving boxes in the same additive draw.
  // Animate them on the GPU so neither view needs a particle update loop.
  const sparks = lava ? Math.ceil(length / (high ? 1.6 : 3.2)) : 0;
  const glows = new T.InstancedMesh(shellBox, halo, track.boxes.length + sparks);
  const clock = { value: 0 };
  if (!sparks) glows.instanceMatrix = pickups.instanceMatrix;
  else {
    const origin = new T.Matrix4();
    for (let i = 0; i < sparks; i++) {
      const side = i % 2 ? 1 : -1;
      const { p } = pose(i * length / sparks, side * (10.2 + (i * 0.618034 % 1) * 11));
      origin.makeTranslation(p.x, -1.8, p.z);
      glows.setMatrixAt(i, origin);
    }
    halo.customProgramCacheKey = () => "embers-" + sparks;
    halo.onBeforeCompile = (shader) => {
      shader.uniforms.clock = clock;
      shader.vertexShader = "uniform float clock; varying vec3 ember;\n" + shader.vertexShader
        .replace("#include <project_vertex>", `
          ember = vec3(0.);
          #include <project_vertex>
          if (gl_InstanceID < ${sparks}) {
            float seed = float(gl_InstanceID);
            float age = fract(seed * .381966 + clock * (.18 + .13 * fract(seed * .73)));
            float hot = 4. * age * (1. - age);
            vec3 p = instanceMatrix[3].xyz;
            p.y += age * (7. + 12. * fract(seed * .47));
            p.xz += vec2(sin(seed + age * 6.), cos(seed + age * 4.)) * 1.35;
            mvPosition = viewMatrix * vec4(p, 1.);
            // Flatten the cube to its front face and paint a soft corona.
            mvPosition.xy += position.xy * vec2(.32,.45) * hot;
            gl_Position = projectionMatrix * mvPosition;
            ember = vec3(position.xy, .01 + hot);
          }
        `);
      shader.fragmentShader = "varying vec3 ember;\n" + shader.fragmentShader
        .replace("#include <opaque_fragment>", `
          if (ember.z > 0.) {
            float r = dot(ember.xy, ember.xy);
            float core = 1. - smoothstep(.01, .09, r);
            outgoingLight = mix(vec3(1.,.08,.008), vec3(1.,.78,.16), core);
            diffuseColor.a = ember.z * (core + .47 * max(0., 1. - r * 1.5));
          }
          #include <opaque_fragment>
        `);
    };
  }
  pickups.frustumCulled = glows.frustumCulled = false;
  root.add(pickups, glows);
  const boxes = track.boxes.map(b => {
    const m = place(new T.Object3D(), pose(b.d, b.x, 1.42));
    m.userData.base = m.position.y;
    return m;
  });
  // Hazards share two instanced shapes, dumplings with their faces and puddles.
  const MOST = 40,
    hazardPose = { p: new T.Vector3() },
    hazard = new T.Object3D();
  function tinted(g, hex, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1) {
    const c = new T.Color(hex),
      n = g.attributes.position.count,
      rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
    g.deleteAttribute("uv");
    return g.setAttribute("color", new T.BufferAttribute(rgb, 3)).scale(w, h, d).translate(x, y, z);
  }
  const face = [tinted(new T.SphereGeometry(0.68, 16, 11), 0xfff0dc, 0, 0, 0, 1, 0.92, 1)];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    face.push(tinted(new T.SphereGeometry(0.2, 7, 5), 0xffd9b0, Math.cos(a) * 0.27, 0.53, Math.sin(a) * 0.27));
  }
  for (const front of [-1, 1])
    for (const side of [-1, 1]) {
      face.push(tinted(new T.SphereGeometry(0.075, 8, 6), ink, 0.22 * side, 0.02, 0.64 * front, 1, 1.6, 0.8));
      face.push(tinted(new T.SphereGeometry(0.1, 8, 6), 0xff618e, 0.38 * side, -0.12, 0.555 * front, 1, 0.55, 0.7));
    }
  const oil = [
    [0, 0, 1.36, 0x241030],
    [0.8, 0.5, 0.66, 0x241030],
    [-0.9, -0.42, 0.6, 0x241030],
    [0.3, -0.35, 0.42, 0x7a4cc4],
    [-0.42, 0.34, 0.26, 0xc29bff],
  ].map(([x, z, r, hex], i) => tinted(new T.CylinderGeometry(1, 1, 1, 18), hex, x, 0.03 + i * 0.012, z, r, 0.04, r));
  function troop(shapes, material) {
    const mesh = new T.InstancedMesh(mergeGeometries(shapes), material, MOST);
    for (const g of shapes) g.dispose();
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    root.add(mesh);
    return mesh;
  }
  const dumplings = troop(face, new T.MeshPhongMaterial({ vertexColors: true, emissive: 0x4a2018, shininess: 40 }));
  const puddles = troop(oil, new T.MeshPhongMaterial({ vertexColors: true, shininess: 120, specular: 0x9a86c8 }));
  return {
    root,
    selectDetail(camera) {
      if (high) {
        sun.target.position.copy(camera.position);
        sun.position.copy(camera.position).add(sunlight);
        sun.updateMatrixWorld();
        sun.target.updateMatrixWorld();
      }
      for (const section of detail) {
        const far = section.center.distanceToSquared(camera.position) > 80 * 80;
        if (far === section.distant) continue;
        section.distant = far;
        landscape.setVisibleAt(section.near.id, !far);
        landscape.setVisibleAt(section.far.id, far);
      }
    },
    animate(t, s, alpha = 1) {
      sky(t);
      clock.value = t;
      for (const f of flags) {
        f.rotation.z = Math.sin(t * 4) * 0.12;
        f.updateMatrix();
        landscape.setMatrixAt(f.userData.section, f.matrix);
      }
      let count = 0;
      for (let i = 0; i < boxes.length; i++) {
        // A taken box pops back in over its last few ticks.
        const wait = s.boxes[i] - s.tick - alpha;
        if (wait > 9) continue;
        const m = boxes[i];
        m.rotation.y = t * 1.7 + i;
        m.rotation.z = 0.32;
        m.position.y = m.userData.base + 0.2 * Math.sin(t * 3 + i);
        m.scale.setScalar(wait > 0 ? 1 - wait / 9 : 1);
        m.updateMatrix();
        if (sparks) glows.setMatrixAt(sparks + count, m.matrix);
        pickups.setMatrixAt(count++, m.matrix);
      }
      pickups.count = count;
      glows.count = sparks + count;
      if (sparks) {
        glows.instanceMatrix.addUpdateRange(sparks * 16, count * 16);
        glows.instanceMatrix.needsUpdate = true;
      }
      pickups.instanceMatrix.needsUpdate = true;
      let balls = 0,
        spills = 0;
      for (let i = 0; i < s.hazards.length; i++) {
        const h = s.hazards[i],
          set = h.shell ? dumplings : puddles;
        if ((h.shell ? balls : spills) === MOST) continue;
        const d = T.MathUtils.lerp(h.prevD, h.d, alpha),
          x = T.MathUtils.lerp(h.prevX, h.x, alpha),
          hop = h.shell ? Math.abs(Math.sin(t * 12 + i)) : 0;
        place(hazard, pose(d, x, h.shell ? 0.7 + hop * 0.51 : 0.1, hazardPose));
        // Dumplings squash on the bounce. Puddles spread when they land.
        const age = h.shell ? 1 : Math.min(1, (630 - h.ttl + alpha) / 14);
        if (h.shell) hazard.scale.set(1.09 - hop * 0.13, 0.86 + hop * 0.2, 1.09 - hop * 0.13);
        else hazard.scale.set(age, 1, age);
        if (h.shell) hazard.rotation.x += Math.sin(t * 9 + i) * 0.22;
        hazard.updateMatrix();
        set.setMatrixAt(h.shell ? balls++ : spills++, hazard.matrix);
      }
      dumplings.count = balls;
      puddles.count = spills;
      if (balls) dumplings.instanceMatrix.needsUpdate = true;
      if (spills) puddles.instanceMatrix.needsUpdate = true;
    },
  };
}
