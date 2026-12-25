import * as T from "three";
import { clamp, lerp, randomStream, smooth } from "./flight.js";
import { PI } from "./mesh.js";

// Tileable value noise, made once at load. The same tile supplies the aurora,
// atmospheric bands, cloud highlights and the cloud sea below the gardens.
function cloudTile() {
  const n = 128, bytes = new Uint8Array(n * n);
  const rand = randomStream(731);
  const grids = [4, 8, 16, 32, 64].map(size => {
    const table = Float32Array.from({length: size * size}, rand);
    const at = (x, y) => table[(y % size) * size + (x % size)];
    return (u, v) => {
      const px = u * size, py = v * size;
      const x = Math.floor(px), y = Math.floor(py);
      const sx = smooth(px - x), sy = smooth(py - y);
      return lerp(lerp(at(x, y), at(x + 1, y), sx), lerp(at(x, y + 1), at(x + 1, y + 1), sx), sy);
    };
  });
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let noise = 0;
    for (let j = 0; j < grids.length; j++) noise += grids[j](x / n, y / n) * 0.53 ** j;
    bytes[y * n + x] = Math.round(255 * noise * .49);
  }
  const t = new T.DataTexture(bytes, n, n, T.RedFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const skyVertex = `
  varying vec3 vRay;
  void main() {
    vRay = position;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    gl_Position = clip.xyww;
  }`;

const skyFragment = `
  uniform float uDusk;
  uniform float uTime;
  uniform vec2 uOrb;
  uniform sampler2D uNoise;
  varying vec3 vRay;
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float stroke(float r, float x, float w) {
    return 1. - smoothstep(w * .55, w, abs(r - x));
  }
  void main(){
    vec3 ray = normalize(vRay);
    float h = ray.y;
    vec2 uv = ray.xy / max(.1, -ray.z);
    vec3 horizon = mix(vec3(1.,.765,.653), vec3(.811,.553,.85), uDusk);
    vec3 low = mix(vec3(.69,.565,.879), vec3(.314,.306,.666), uDusk);
    vec3 high = mix(vec3(.18,.353,.733), vec3(.078,.113,.376), uDusk);
    vec3 col = mix(low, horizon, smoothstep(-.29,.02,h));
    col = mix(col, low, smoothstep(.014,.23,h));
    col = mix(col, high, smoothstep(.11,.515,h));
    col += vec3(.02,.04,.047) * texture2D(uNoise, uv * 1.32).r;

    // A narrow oblique stream of starlight and rippling curtains of aurora.
    float wave = .254 + .078*sin(uv.x*3.+.3+uTime*.066) + .031*sin(uv.x*7.3 - uTime*.1);
    float folds = texture2D(uNoise, vec2(uv.x*2.25 - uv.y*.71 + uTime*.027,uv.y*.1)).r;
    float curtain = exp(-abs(uv.y-wave-folds*.034) * 17.) * (.33 + .81*folds);
    col += vec3(.033,.26,.183) * curtain * (.75 + .66*uDusk);
    col += vec3(.16,.061,.127) * exp(-abs(uv.y-wave-.043) * 8.);
    vec2 field = uv * 102.;
    float id = hash(floor(field));
    vec2 frag = abs(fract(field)-.5);
    float sparkle = smoothstep(.907,1.,id) * (1.-smoothstep(.007,.097,length(frag)));
    col += sparkle * (.72+.28*sin(uTime*2.+id*816.)) * smoothstep(.055,.2,h);

    // Painted planet, eclipsed limb and a finely split dust ring.
    vec2 p = (uv-vec2(uOrb.x,.168)) / uOrb.y;
    float r = length(p);
    vec2 rp = vec2(.951*p.x+.309*p.y, -.309*p.x+.951*p.y);
    float orbit = length(vec2(rp.x,rp.y*4.25));
    float ring = (.30*stroke(orbit,1.53,.19) + .63*stroke(orbit,1.37,.022)
      + .45*stroke(orbit,1.83,.02) + .27*stroke(orbit,1.62,.038));
    col += vec3(.16,.11,.047) * exp(-r*.83);
    float limb = 1.-smoothstep(.99,1.007,r);
    float light = dot(vec3(p,sqrt(max(0.,1.-r*r))),vec3(-.733,.563,.23));
    vec3 globe = mix(vec3(.593,.431,.795),vec3(1.,.88,.667),smoothstep(-.21,.515,light));
    float band = texture2D(uNoise, vec2(rp.x*.086,rp.y*1.62 + uTime*.002)).r;
    globe += vec3(.087,.055,.091) * (band-.44);
    globe = mix(globe, col,.11+.15*smoothstep(-.22,-.02,-light));
    col = mix(col, globe, limb);
    col += vec3(1.,.85,.59) * ring * (1.-limb*step(0.,rp.y));
    col += vec3(.52,.376,.183) * stroke(r,1.,.028)*smoothstep(-.34,.42,light);

    // Narrow peach cloud filaments near the horizon.
    float n = texture2D(uNoise, vec2(uv.x*.58+uTime*.004,uv.y*6.2)).r;
    float cloud = smoothstep(.53,.78,n) * (1.-smoothstep(.005,.158,abs(h-.033)));
    col = mix(col,vec3(1.,.9,.832),cloud*.69);
    float mie = pow(max(0.,dot(ray,normalize(vec3(2.,3.,-6.)))),9.);
    col += vec3(.23,.115,.04)*mie*exp(-abs(h)*4.)*(1.-.62*uDusk);
    col = (col-.5)*1.23+.46;
    gl_FragColor = vec4(pow(max(col,vec3(0.)),vec3(2.2)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const seaVertex = `
  varying vec3 vPos;
  void main() {
    vPos = (modelMatrix*vec4(position,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.);
  }`;

const seaFragment = `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uDusk;
  varying vec3 vPos;
  void main() {
    vec2 p = vPos.xz + uTime * vec2(.75,.28);
    float base = texture2D(uNoise,p*.0091).r;
    vec2 q = p*.024 + vec2(base*.285,0.);
    float tufts = texture2D(uNoise,q).r;
    float tuftShade = texture2D(uNoise,q+vec2(.013,-.03)).r;
    float fine = texture2D(uNoise,p*.061).r;
    float n = .67*base + .26*tufts + .07*fine;
    vec3 lo = mix(vec3(.399,.369,.739),vec3(.18,.19,.49),uDusk);
    vec3 hi = mix(vec3(1.,.851,.865),vec3(.928,.682,.892),uDusk);
    vec3 col = mix(lo,hi,smoothstep(.255,.682,n));
    col += vec3(.69,.53,.39) * max(0.,tufts-tuftShade);
    float fog = smoothstep(46.,153.,length(vPos-cameraPosition));
    col = mix(col, mix(vec3(.985,.743,.715),vec3(.755,.561,.816),uDusk),fog);
    vec3 view = normalize(vPos-cameraPosition);
    float forwardScatter = pow(max(0., dot(view,normalize(vec3(2.,.6,-6.)))),7.);
    col += vec3(.22,.104,.035) * forwardScatter * fog * (1.-.7*uDusk);
    col = (col-.5)*1.24+.43;
    gl_FragColor=vec4(pow(max(col,vec3(0.)),vec3(2.2)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Soft silhouettes are drawn from a union of ellipses using the gradient of
// their implied surface to light each puff. No image assets or DOM required.
function billowMap(noise) {
  const w = 192, h = 96;
  const out = new Uint8Array(w * h * 4);
  const lobes = [
    [.177,.355,.161,.18], [.285,.46,.134,.224], [.445,.543,.176,.355],
    [.565,.472,.187,.31], [.744,.446,.122,.207], [.848,.326,.14,.141],
    [.539,.293,.392,.22], [.371,.368,.082,.138], [.689,.302,.19,.169],
  ];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    const grain = noise[(y % 128) * 128 + x % 128] / 255;
    let coverage = -10, brightness = 0;
    for (const [cx, cy, rx, ry] of lobes) {
      const a = (u - cx) / rx, b = (v - cy) / ry;
      const mask = 1 - a * a - b * b + (grain - .48) * .24;
      coverage = Math.max(coverage, mask);
      const rim = clamp(1 - Math.abs(mask - .068) * 5, 0, 1);
      brightness = Math.max(brightness,
        clamp(.43 + b * .39 - a * .15 + rim * .22 + .06 * grain, 0, 1) * smooth(clamp(mask * 2.5, 0, 1)));
    }
    const alpha = smooth(clamp((coverage + .06) * 2.1, 0, 1)) * smooth(clamp((v - .08) * 2.7, 0, 1));
    const i = 4 * (x + y * w);
    out[i] = 118 + 137 * brightness;
    out[i + 1] = 116 + 113 * brightness;
    out[i + 2] = 218 + 35 * brightness;
    out[i + 3] = 245 * alpha;
  }
  const t = new T.DataTexture(out, w, h);
  t.colorSpace = T.SRGBColorSpace;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function sky(root, scene, high) {
  const noise = cloudTile();
  const uniforms = {
    uNoise: { value: noise },
    uDusk: { value: 0 },
    uTime: { value: 0 },
    uOrb: { value: new T.Vector2(.33, .12) },
  };
  const dome = new T.Mesh(new T.SphereGeometry(250, 24, 14), new T.ShaderMaterial({
    uniforms, vertexShader: skyVertex, fragmentShader: skyFragment,
    side: T.BackSide, depthWrite: false, fog: false,
  }));
  dome.name = "Rings at dusk";
  dome.renderOrder = -4;
  root.add(dome);
  const blanket = new T.Mesh(new T.PlaneGeometry(720, 720), new T.ShaderMaterial({
    uniforms, vertexShader: seaVertex, fragmentShader: seaFragment,
  }));
  blanket.name = "Cloud ocean";
  blanket.rotation.x = -PI / 2;
  blanket.renderOrder = -3;
  root.add(blanket);

  const rand = randomStream(403);
  const billows = new T.InstancedMesh(new T.PlaneGeometry(1,1), new T.MeshBasicMaterial({
    map: billowMap(noise.image.data), transparent: true, depthWrite: false, opacity: .94,
  }), high ? 68 : 44);
  // The painted alpha records optical depth. Light escapes on the thin
  // sunward shoulders of each lobe, leaving the lavender centres intact.
  billows.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      float thin = 4. * diffuseColor.a * (1. - diffuseColor.a);
      diffuseColor.rgb += vec3(.68,.36,.12)*thin*smoothstep(.25,.82,vMapUv.y+.22*vMapUv.x);
    `);
  };
  billows.name = "Cumulus";
  billows.frustumCulled = false;
  billows.renderOrder = -2;
  const puffs = [];
  const mark = new T.Object3D();
  for (let i = 0; i < billows.count; i++) {
    const horizon = i < billows.count * .26;
    const d = horizon ? 105 + rand() * 57 : 6 + rand() * 154;
    const x = horizon ? (rand() - .5) * 295 : (rand() < .5 ? -1 : 1) * (8 + rand() * 73);
    const y = horizon ? rand() * 8 - 8 : -16.8 + rand() * 4;
    const width = horizon ? 37 + rand() * 58 : 13 + rand() * 36;
    puffs.push({ x, y, d, width, horizon, aspect: .21 + rand() * .17 });
  }
  root.add(billows);
  const morning = new T.Color(0xf9b9bd), night = new T.Color(0xb896d8);
  const tint = new T.Color(0xc8acfe);
  const fog = new T.FogExp2(morning, high ? .0099 : .0109);
  scene.fog = fog;

  function update(camera, time, dusk) {
    const small = clamp((camera.aspect - .44) / 1.1, 0, 1);
    uniforms.uTime.value = time;
    uniforms.uDusk.value = dusk;
    uniforms.uOrb.value.set(lerp(.105, .375, small), lerp(.093, .121, small));
    dome.position.copy(camera.position);
    blanket.position.set(camera.position.x, -16.6, camera.position.z);
    fog.color.copy(morning).lerp(night, dusk);
    billows.material.color.set(0xffffff).lerp(tint, .65 * dusk);
    // Slow distant clouds, faster nearby clouds. Each reappears beyond fog.
    for (let i = 0; i < puffs.length; i++) {
      const puff = puffs[i];
      const d = puff.horizon ? puff.d : ((puff.d + camera.position.z * .81 + 1620) % 162) - 5;
      mark.position.set(puff.x + 1.9 * Math.sin(time * .085 + i), puff.y, camera.position.z - d);
      mark.scale.set(puff.width, puff.width * puff.aspect, 1);
      mark.rotation.y = -Math.sign(puff.x) * .19;
      mark.updateMatrix();
      billows.setMatrixAt(i, mark.matrix);
    }
    billows.instanceMatrix.needsUpdate = true;
  }
  return update;
}
