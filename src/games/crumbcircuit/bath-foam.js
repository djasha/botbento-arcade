import * as T from "three";
import { SUDS, delta } from "./circuit.js";
import { turn } from "./craft.js";
import { randomSequence, hazeTexture } from "./surfaces.js";
import { ball } from "./toys-shape.js";

// Blend overlapping balls into one skin. Every vertex walks down the distance
// field of the whole cluster, so the creases between two bubbles are filleted
// and shaded by how deep they sit. Rubber ducks and foam share this.
export function melt(blobs, blend, n = 12, tone = null) {
  const at = new T.Vector3(),
    slope = new T.Vector3(),
    near = new T.Vector3();
  function field(p, skip = -1) {
    let d = 1e5;
    for (let i = 0; i < blobs.length; i++) {
      if (i === skip) continue;
      const { c, r } = blobs[i];
      const x = (p.x - c[0]) / r[0],
        y = (p.y - c[1]) / r[1],
        z = (p.z - c[2]) / r[2];
      const k0 = Math.hypot(x, y, z),
        k1 = Math.hypot(x / r[0], y / r[1], z / r[2]) || 1e-5;
      const e = (k0 * (k0 - 1)) / k1;
      if (e > d + blend) continue;
      near.set(x / r[0], y / r[1], z / r[2]).divideScalar(k1);
      // Polynomial smooth minimum, carrying the blended surface direction.
      const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (d - e)) / blend));
      if (d > 1e4) slope.copy(near);
      else slope.lerp(near, h);
      d = d > 1e4 ? e : d + (e - d) * h - blend * h * (1 - h);
    }
    return d;
  }
  const xyz = [],
    normal = [],
    rgb = [],
    index = [];
  const color = new T.Color();
  blobs.forEach((blob, which) => {
    const [a, b] = [blob.n ?? n, Math.max(5, Math.round((blob.n ?? n) * 0.66))];
    const skin = ball(1, a, b).scale(...blob.r).translate(...blob.c);
    const p = skin.attributes.position,
      first = xyz.length / 3,
      buried = [];
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i);
      buried.push(field(at, which) < -blend * 0.55);
      for (let j = 0; j < 3; j++) {
        const d = field(at);
        slope.normalize();
        at.addScaledVector(slope, -d);
      }
      field(at);
      slope.normalize();
      xyz.push(at.x, at.y, at.z);
      normal.push(slope.x, slope.y, slope.z);
      const n = slope.clone();
      const reach = Math.min(...blob.r) * 0.62;
      const open = Math.max(0, Math.min(1, field(at.addScaledVector(n, reach)) / reach));
      color.set(tone ? tone(xyz.slice(-3), open, which) : "#ffffff");
      rgb.push(color.r, color.g, color.b);
    }
    const faces = skin.index.array;
    for (let i = 0; i < faces.length; i += 3) {
      const [u, v, w] = [faces[i], faces[i + 1], faces[i + 2]];
      if (!(buried[u] && buried[v] && buried[w])) index.push(first + u, first + v, first + w);
    }
    skin.dispose();
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  geo.setIndex(index);
  return geo;
}

const shade = new T.Color("#78b9d8"),
  lit = new T.Color("#eef6fa"),
  blush = new T.Color("#ffd9e8"),
  mixed = new T.Color();
function foamTone([x, y, z], open) {
  mixed.copy(shade).lerp(lit, Math.min(1, 0.1 + 0.9 * open ** 1.15));
  return mixed.lerp(blush, 0.2 + 0.2 * Math.sin(x * 2.1 + z * 1.7 + y));
}

// Soft peaks: one unit across, half a unit high, ready to scale.
export function peaks(seed, count, tall, n) {
  const rng = randomSequence(seed * 977 + 13),
    blobs = [];
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count,
      a = i * 2.39996 + rng() * 0.7,
      out = Math.sqrt(u) * (0.86 + rng() * 0.14);
    const r = (0.27 - 0.13 * u) * (0.55 + 0.85 * rng() ** 1.5);
    const y = tall * (1 - u * u) * (0.72 + 0.3 * rng()) - r * 0.35;
    blobs.push({ c: [Math.cos(a) * out, y, Math.sin(a) * out], r: [r, r * (0.9 + rng() * 0.2), r] });
  }
  // A few heavy blobs fill the heart of the pile.
  for (let i = 0; i < 4; i++) {
    const a = (i * turn) / 4 + rng();
    blobs.push({ c: [Math.cos(a) * 0.35, tall * 0.25, Math.sin(a) * 0.35], r: [0.46, tall * 0.55, 0.46] });
  }
  return melt(blobs, 0.04, n, foamTone);
}

// Packed microscopic bubbles, a cool glow through the thin edges and a hint of
// pearl. It stays one material for the icebergs, the carpets and the spray.
export function foamMaterial(instanced = false) {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, name: "Foam" });
  mat.customProgramCacheKey = () => "crumb-foam-" + instanced;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 sudsAt;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        sudsAt=${instanced ? "(instanceMatrix*vec4(transformed,1.)).xyz" : "transformed"};`,
      );
    shader.fragmentShader =
      `varying vec3 sudsAt;
      vec3 scatter(vec3 v){
        v=fract(v*vec3(.1031,.1130,.0973));v+=dot(v,v.yxz+33.33);return fract((v.xxy+v.yzz)*v.zyx);
      }
      // Nearest bubble of the eight around this point: offset and size.
      vec4 pack(vec3 p){
        vec3 cell=floor(p-.5);vec4 best=vec4(0.,0.,0.,9.);
        for(int i=0;i<8;i++){
          vec3 o=vec3(float(i&1),float((i>>1)&1),float(i>>2));
          vec3 h=scatter(cell+o);
          vec3 d=p-(cell+o+.28+.44*h);
          float l=dot(d,d)*(1.1-.35*h.x);
          if(l<best.w)best=vec4(d,l);
        }
        return best;
      }
      ` +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        float nearby=1.-smoothstep(5.,26.,length(vViewPosition));
        // Distant suds are only a few pixels tall. Spend the detail up close.
        if(nearby>.01){
          vec4 b=pack(sudsAt*3.1);
          vec3 bump=b.xyz*.78*nearby;
          if(nearby>.3)bump+=pack(sudsAt*8.3+4.).xyz*.42*nearby*nearby;
          normal=normalize(normal+(viewMatrix*vec4(bump,0.)).xyz);
          diffuseColor.rgb*=1.-vec3(.3,.2,.14)*smoothstep(.13,.42,b.w)*nearby;
        }`,
        )
        .replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
        float edgeOn=1.-abs(dot(normal,normalize(vViewPosition)));
        vec3 pearl=.5+.5*cos(6.283*(edgeOn*.9+sudsAt.y*.21+vec3(0.,.33,.67)));
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*(vec3(.03,.09,.13)+pearl*.2*edgeOn);
        reflectedLight.directDiffuse*=.7;`,
        );
  };
  return mat;
}

const BUBBLE_VERTEX = /* glsl */ `
attribute vec2 film;
varying vec3 vNormal2,vEye;
varying vec2 vFilm;
varying float vFar;
void main(){
  vFilm=film;
  vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
  vNormal2=normalize(normalMatrix*mat3(instanceMatrix)*normal);
  vEye=normalize(-p.xyz);
  vFar=-p.z;
  gl_Position=projectionMatrix*p;
}`;
const BUBBLE_FRAGMENT = /* glsl */ `
uniform float time;
varying vec3 vNormal2,vEye;
varying vec2 vFilm;
varying float vFar;
float pane(vec2 p,vec2 c,float s){
  p=(p-c)/s;
  vec2 q=abs(p)-vec2(.8,1.);
  float box=1.-smoothstep(-.12,.06,max(q.x,q.y));
  return box*smoothstep(.06,.16,abs(p.x))*smoothstep(.07,.17,abs(p.y));
}
void main(){
  vec3 n=normalize(vNormal2);
  float rim=1.-max(0.,dot(n,normalize(vEye)));
  // The film drains to the bottom and swirls slowly.
  float depth=.62+.3*n.y+.11*sin(n.x*5.+time*.7+vFilm.x*19.)+.08*sin(n.y*9.-time*.5+n.x*3.);
  vec3 sheen=.5+.5*cos(6.283*(depth*1.7+rim*1.25+vec3(.02,.36,.66)+vFilm.x));
  float shell=pow(rim,2.3);
  float window=pane(n.xy,vec2(-.36,.4),.25)+.42*pane(n.xy,vec2(.42,-.46),.17);
  vec3 colour=mix(vec3(.7,.95,1.),sheen*1.5,.8)*(.38+1.05*shell)+vec3(1.5,1.46,1.32)*window;
  float alpha=clamp(.055+.74*shell+.8*window+.16*rim*sheen.g,0.,1.);
  alpha*=vFilm.y*(1.-smoothstep(36.,62.,vFar))*smoothstep(.5,1.5,vFar);
  gl_FragColor=vec4(colour,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Two kinds share a draw: bubbles resting on the foam, and a loose flock that
// stays around the drivers. A car pops the ones it touches.
export function soapBubbles(scene, track, resting, high, still) {
  const loose = high ? 84 : 44,
    total = resting.length + loose;
  const geometry = ball(1, high ? 18 : 14, high ? 12 : 9);
  const film = new T.InstancedBufferAttribute(new Float32Array(total * 2), 2);
  geometry.setAttribute("film", film.setUsage(T.DynamicDrawUsage));
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: BUBBLE_VERTEX,
    fragmentShader: BUBBLE_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new T.InstancedMesh(geometry, material, total);
  mesh.name = "Soap bubbles";
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const rng = randomSequence(8117),
    o = new T.Object3D();
  const flock = Array.from({ length: loose }, (_, i) => {
    const wide = rng();
    return {
      home: rng() * REACH,
      x: (i % 2 ? 1 : -1) * (1.2 + 13 * wide),
      r: 0.14 + 0.5 * rng() ** 2.2 + 0.28 * wide,
      phase: rng() * 9,
      climb: 0.34 + rng() * 0.4,
      popped: -9,
      lap: 0,
    };
  });
  resting.forEach(({ x, y, z, r, tone }, i) => {
    o.position.set(x, y, z);
    o.scale.setScalar(r);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    film.setXY(i, tone, 0.92);
  });
  return (time, drivers, cars) => {
    material.uniforms.time.value = time;
    for (const [i, b] of flock.entries()) {
      // Keep each bubble in the world while its driver passes. It moves to the
      // far end of the window only after it is well behind them.
      const d0 = drivers[i % drivers.length];
      const lap = Math.floor((d0 - 8 - b.home) / REACH) + 1;
      if (lap !== b.lap) {
        b.lap = lap;
        b.popped = -9;
      }
      const d = b.home + lap * REACH;
      const age = still ? b.phase : time * b.climb + b.phase * 1.7;
      const rise = (age % 9) / 9;
      const p = track.sample(d, b.x + 0.7 * Math.sin(age * 1.3 + b.phase));
      o.position.set(p.x + 0.5 * Math.sin(age + i), p.y + 0.5 + rise * 8.6, p.z);
      const since = time - b.popped;
      if (since > 0.2 && since < 5) {
        o.scale.setScalar(0);
      } else {
        if (since > 5)
          for (const { car } of cars)
            if (car.visible && car.position.distanceToSquared(o.position) < (b.r + 0.95) ** 2) b.popped = time;
        const burst = Math.max(0, time - b.popped) / 0.2;
        const grow = Math.min(1, rise * 9, (1 - rise) * 14);
        o.scale.setScalar(Math.max(0, b.r * grow * (burst < 1 ? 1 + 0.55 * burst : 1)));
        film.setXY(resting.length + i, b.phase / 9, burst < 1 ? 1 - burst : 1);
      }
      o.updateMatrix();
      mesh.setMatrixAt(resting.length + i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = film.needsUpdate = true;
  };
}
const REACH = 62;

// Foam carpets laid across the road. Tyres carve a lane that slowly fills in,
// and throw the loose suds up behind the car.
export function carpets(scene, track, high) {
  const rng = randomSequence(4421),
    per = high ? 176 : 96,
    flying = high ? 130 : 60;
  const beds = track.suds.map(({ d, x }) => {
    const list = [];
    for (let i = 0; i < per; i++) {
      // Ragged edges, densest down the middle.
      const a = rng() * turn,
        q = Math.sqrt(rng());
      const u = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62 * q,
        v = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.72 * q;
      const p = track.sample(d + v * SUDS.run * 0.53, x + u * (SUDS.halfWidth + 0.14));
      const r = (0.24 + 0.27 * rng()) * (1.18 - 0.5 * q);
      list.push({ p, r, squash: 0, turn: rng() * 6, sink: 0.34 + 0.2 * rng() });
    }
    return { list, at: track.sample(d, x) };
  });
  const geometry = melt(
    [
      { c: [0, 0.05, 0], r: [0.86, 0.72, 0.86] },
      { c: [0.58, 0, 0.28], r: [0.56, 0.5, 0.56] },
      { c: [-0.44, 0.02, 0.5], r: [0.58, 0.52, 0.58] },
      { c: [-0.16, 0, -0.62], r: [0.56, 0.48, 0.56] },
    ],
    0.16,
    high ? 8 : 6,
    foamTone,
  );
  const material = foamMaterial(true);
  function pile(count, name) {
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    return mesh;
  }
  const spray = pile(flying, "Flying suds");
  spray.frustumCulled = false;
  // A soft white film under the peaks hides the road between them.
  const wet = new T.Mesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: hazeTexture(),
      color: "#eefaff",
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  for (const { d, x } of track.suds) {
    const film = wet.clone(),
      p = track.sample(d, x);
    film.position.set(p.x, p.y + 0.03, p.z);
    film.rotation.set(Math.atan(p.slope), p.yaw, 0, "YXZ");
    film.scale.set(SUDS.halfWidth * 3.1, 1, SUDS.run * 1.5);
    film.renderOrder = 1;
    scene.add(film);
  }
  const o = new T.Object3D();
  const bits = Array.from({ length: flying }, () => ({ p: new T.Vector3(), v: new T.Vector3(), life: 0, r: 0 }));
  let next = 0,
    last = 0,
    beat = 0;
  function lay(mesh, list, i) {
    const { p, r, squash, turn: yaw, sink } = list[i];
    o.position.set(p.x, p.y + r * sink * (1 - squash) - 0.02, p.z);
    o.rotation.set(0, yaw, 0);
    o.scale.set(r * (1 + squash * 0.25), r * (1 - squash * 0.9), r * (1 + squash * 0.25));
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  for (const bed of beds) {
    bed.mesh = pile(per, "Foam carpet");
    bed.list.forEach((_, i) => lay(bed.mesh, bed.list, i));
    bed.mesh.computeBoundingSphere();
  }
  o.scale.setScalar(0);
  o.updateMatrix();
  for (let i = 0; i < flying; i++) spray.setMatrixAt(i, o.matrix);
  return (time, cars, racers) => {
    const dt = Math.max(0, Math.min(0.05, time - last));
    last = time;
    if (!dt) return;
    beat++;
    const inside = cars.map(({ car }, slot) => {
      const c = racers[slot];
      return c && c.air < 0.3 && track.slick(c.distance, c.x) ? car.position : null;
    });
    for (const { list, mesh, at: middle } of beds) {
      const here = inside.filter((at) => at && Math.hypot(at.x - middle.x, at.z - middle.z) < SUDS.run);
      let moved = false;
      for (const [i, f] of list.entries()) {
        if (!here.length && f.squash <= 0) continue;
        let press = 0;
        for (const at of here) {
          const gap = Math.hypot(at.x - f.p.x, at.z - f.p.z);
          if (gap < 1.34) press = Math.max(press, 1 - Math.max(0, gap - 0.72) / 0.62);
        }
        const before = f.squash;
        f.squash = Math.max(press, f.squash - dt * 0.42);
        if (before === f.squash) continue;
        lay(mesh, list, i);
        moved = true;
      }
      if (moved) mesh.instanceMatrix.needsUpdate = true;
    }
    let thrown = false;
    for (const [slot, at] of inside.entries()) {
      if (!at || racers[slot].speed < 7 || beat % 2) continue;
      for (const s of [-1, 1]) {
        const bit = bits[next++ % flying],
          wild = Math.sin(next * 12.9898) * 43758.5453,
          q = wild - Math.floor(wild);
        bit.p.set(0.62 * s, 0.24, 0.5).applyQuaternion(cars[slot].car.quaternion).add(at);
        bit.v
          .set(s * (1.6 + 3.4 * q), 2.4 + 3.3 * (1 - q), -racers[slot].speed * 0.34)
          .applyQuaternion(cars[slot].car.quaternion);
        bit.life = 0.7 + 0.3 * q;
        bit.r = 0.05 + 0.11 * q * q;
      }
    }
    for (const [i, bit] of bits.entries()) {
      if (bit.life <= 0) continue;
      bit.life -= dt;
      bit.v.y -= 7.4 * dt;
      bit.v.multiplyScalar(1 - 1.1 * dt);
      bit.p.addScaledVector(bit.v, dt);
      o.position.copy(bit.p);
      o.rotation.set(bit.life * 5, i, bit.life * 3);
      o.scale.setScalar(Math.max(0, bit.r * Math.min(1, bit.life * 3.4)));
      o.updateMatrix();
      spray.setMatrixAt(i, o.matrix);
      thrown = true;
    }
    spray.visible = thrown;
    if (thrown) spray.instanceMatrix.needsUpdate = true;
  };
}

// A giant bubble wand over the road. The film bends, opens around each car and
// closes again behind it.
export function soapFilm(radius) {
  const hits = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 9, 0));
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, hits: { value: hits }, radius: { value: radius } },
    vertexShader: /* glsl */ `
    varying vec2 at;varying vec3 vEye,vFace;varying float vFar;
    void main(){at=position.xy;vec4 p=modelViewMatrix*vec4(position,1.);
      vEye=normalize(-p.xyz);vFace=normalize(normalMatrix*normal);vFar=-p.z;gl_Position=projectionMatrix*p;}`,
    fragmentShader: /* glsl */ `
    uniform float time,radius;uniform vec4 hits[4];
    varying vec2 at;varying vec3 vEye,vFace;varying float vFar;
    void main(){
      vec2 p=at;float open=1.,rip=0.;
      for(int i=0;i<4;i++){
        float age=hits[i].z;
        if(age>2.6)continue;
        vec2 o=at-hits[i].xy;
        float l=length(o);
        float wave=sin(l*3.1-age*15.)*exp(-age*1.7)*exp(-l*.22);
        rip+=wave;p+=normalize(o+.001)*wave*.5;
        float hole=2.5*smoothstep(0.,.07,age)*(1.-smoothstep(.16,.9,age));
        open*=smoothstep(hole-.25,hole+.12,l+.001);
      }
      float r=length(at)/radius;
      vec2 q=p*.34;
      q+=.55*vec2(sin(q.y*2.1+time*.42),cos(q.x*1.9-time*.37));
      q+=.3*vec2(sin(q.y*4.3-time*.6+1.4),cos(q.x*3.9+time*.5));
      float thick=.72-p.y*.055+.24*sin(q.x*1.7+q.y*1.3)+rip*.2;
      vec3 sheen=.5+.5*cos(6.283*(thick*1.9+vec3(.0,.34,.68)));
      float slant=1.-abs(dot(normalize(vEye),normalize(vFace)));
      float glare=pow(max(0.,sin(q.x*1.15-q.y*.9+time*.13)),9.);
      float a=(.1+.17*slant+.2*smoothstep(.62,1.,r)+.2*glare+.22*abs(rip))*open;
      a*=smoothstep(1.5,9.,vFar)*(1.-smoothstep(74.,105.,vFar));
      gl_FragColor=vec4(sheen*1.12+vec3(.6)*glare+.25*abs(rip),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(new T.CircleGeometry(radius, 56), material);
  mesh.name = "Soap film";
  mesh.renderOrder = 3;
  let next = 0;
  return {
    mesh,
    pass(x, y) {
      hits[next++ % 4].set(x, y, 0, 0);
    },
    step(dt, time) {
      material.uniforms.time.value = time;
      for (const h of hits) h.z = Math.min(9, h.z + dt);
    },
  };
}

// Did this car just cross a line on the lap?
export function crossed(track, from, to, d) {
  const a = delta(from - d, track.length),
    b = delta(to - d, track.length);
  return a < 0 && b >= 0 && b - a < 6;
}
