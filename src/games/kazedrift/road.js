import * as T from "three";
import { HALF, random } from "./course.js";
import { air, lamps, noise, shadowGlsl, v3 } from "./toon.js";

// The wet road. Puddles are real mirrors: the scene is drawn a second time from
// under the road and looked up at each wet spot, bent a little by wind and wheels.
const FROM = -60, WIDE = 5.05, COLS = 96, RINGS = 10;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Depth of standing water on a grid: one row per metre, 96 columns across. */
function rain(track) {
  const rng = random(track.seed + 5), rows = track.size - FROM, data = new Uint8Array(rows * COLS), deep = new Float32Array(rows * COLS);
  const pool = (d, x, length, width, lean) => {
    for (let r = Math.max(0, Math.floor(d - length - FROM)); r <= Math.min(rows - 1, Math.ceil(d + length - FROM)); r++) {
      const v = (r + FROM - d) / length, mid = x + lean * v + Math.sin(v * 3.1 + d) * 0.28;
      for (let c = 0; c < COLS; c++) {
        const u = (((c + 0.5) / COLS) * 2 - 1) * WIDE - mid, q = 1 - v * v - (u / width) ** 2;
        if (q > 0) { const k = r * COLS + c; deep[k] = Math.max(deep[k], Math.min(1, Math.sqrt(q) * 1.1)); }
      }
    }
  };
  // Long pools in the wheel ruts of the downhill lane, more on the inside of bends.
  for (let d = -52; d < track.size - 20; d += 7 + rng() * 9) {
    const bend = track.bend(d), big = rng();
    pool(d, -2.3 + (rng() - 0.5) * 2.6 + clamp(bend * 50, -1, 1), 4.5 + big * 7.5, 0.85 + big * 1.35, (rng() - 0.5) * 1.6);
    if (rng() < 0.62) pool(d + rng() * 8, 2.3 + (rng() - 0.5) * 2.8, 3.5 + rng() * 6, 0.7 + rng() * 1.1, (rng() - 0.5) * 1.4);
    if (rng() < 0.4) pool(d + rng() * 5, (rng() - 0.5) * 8, 1 + rng() * 2, 0.35 + rng() * 0.55, 0);
  }
  for (let d = 10; d < track.length; d += 54 + rng() * 40) pool(d, -0.9, 8 + rng() * 5, 3.3 + rng(), 0.6); // a sheet across the road
  for (let i = 0; i < data.length; i++) data[i] = Math.round(deep[i] * 255);
  return { data, rows };
}

const vertex = /* glsl */`
#include <common>
${shadowGlsl.vertexHead}
varying vec3 vWorld; varying vec2 vAt; varying vec4 vMirror; uniform mat4 uMirrorMatrix;
void main(){
  vec4 worldPosition = vec4(position, 1.); vWorld = position; vAt = uv; vMirror = uMirrorMatrix * worldPosition;
  vec3 transformedNormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
  #include <shadowmap_vertex>
}`;
const fragment = /* glsl */`
#include <common>
${air}
${shadowGlsl.fragmentHead}
${noise}
${lamps}
varying vec3 vWorld; varying vec2 vAt; varying vec4 vMirror;
uniform sampler2D uMirror, uRain; uniform vec3 uDry, uWet, uGrain, uYellow, uWhite; uniform vec4 uRings[${RINGS}]; uniform vec4 uBlobs[8];
uniform float uRows, uEnd, uBlur, uNight, uMirrorOn;
void main(){
  float side = vAt.x, d = vAt.y, span = abs(side);
  vec3 ray = vWorld - cameraPosition; float far = length(ray); ray /= far;
  float near = exp(-far * .03), mid = exp(-far * .011);
  // Water: a broad map broken up by the brush.
  float rough = (fbm(vAt * vec2(.9, .55) + 7.) - .47) * .62 + (vnoise(vAt * vec2(3.4, 2.2)) - .5) * .13;
  float water = texture2D(uRain, vec2(side / ${(WIDE * 2).toFixed(2)} + .5, (d - ${FROM.toFixed(1)} + .5) / uRows)).r;
  float level = water + rough * smoothstep(0., .25, water);
  float soft = .02 + far * .0011, pool = smoothstep(.5 - soft, .5 + soft, level), damp = smoothstep(.06, .44, level);

  // Dry asphalt: cool, flat, and flecked with stone.
  vec3 c = uDry * (1. + .09 * (smoothstep(.42, .6, fbm(vAt * vec2(.55, .16))) - .5));
  float fleck = vnoise(vAt * 74.) * .6 + vnoise(vAt * 151.) * .4, close = exp(-far * .11);
  c = mix(c, uGrain, smoothstep(.62, .72, fleck) * .6 * close); c *= 1. - .22 * smoothstep(.4, .3, fleck) * close;
  c *= 1. + .05 * (vnoise(vAt * vec2(13., 9.)) - .5) * near;
  float rut = exp(-pow((span - 1.45) * 2.6, 2.)) + exp(-pow((span - 3.15) * 2.6, 2.)); c *= 1. - .07 * rut;
  float crack = abs(vnoise(vAt * vec2(1.1, .5) + 20.) - .5); c *= 1. - .25 * smoothstep(.011, .003, crack) * step(.6, vnoise(vAt * .14)) * mid;
  // Paint, a little worn.
  float worn = smoothstep(.2, .34, vnoise(vAt * vec2(9., 5.)) + .18), edge = .008 + far * .0007;
  float centre = smoothstep(.085 + edge, .085 - edge, span), shoulder = smoothstep(.085 + edge, .085 - edge, abs(span - 4.32));
  float block = max(step(abs(d - 6.), .55), step(abs(d - uEnd), .9)) * step(span, 4.2);
  float chess = mod(floor(side / .55) + floor(d / .55), 2.);
  float paint = max(centre, shoulder) * mix(.72, 1., worn);
  c = mix(c, uYellow, centre * mix(.72, 1., worn)); c = mix(c, uWhite, shoulder * mix(.72, 1., worn));
  c = mix(c, mix(uWhite, vec3(.16, .18, .28), chess), block * .94);
  float gutter = smoothstep(4.62, 4.66, span); c = mix(c, uWhite * vec3(.8, .83, .9), gutter * .75);
  c = mix(c, c * uWet / uDry, damp * .82);

  // Shade and light.
  float sun = sunlight() * smoothstep(.02, .2, uSun.y + .1);
  float press = 0.;
  for (int i = 0; i < 8; i++) { vec4 b = uBlobs[i]; if (b.w > 0.) { vec2 o = vWorld.xz - b.xy; press = max(press, b.w * smoothstep(1., .25, length(o) / b.z)); } }
  vec3 lit = c * mix(uShade, uLight, sun) * (1. - .42 * press);
  #ifdef LAMPS
    vec3 glow = lamplight(vWorld, vec3(0., 1., 0.)); lit = lit * (1. - .5 * min(1., glow.r)) + (dot(c, vec3(.34)) * 1.5 + .06) * glow * (1. - .5 * press);
  #endif

  // The mirror, bent by breeze and by rings from the wheels.
  vec2 w = vWorld.xz, bendy = vec2(0.);
  float t = uTime;
  bendy += (vec2(vnoise(w * 1.7 + t * .9), vnoise(w * 1.7 - t * .8 + 31.)) - .5) * .9;
  bendy += (vec2(vnoise(w * 5.3 - t * 1.7), vnoise(w * 5.3 + t * 1.5 + 11.)) - .5) * .42;
  bendy *= .42 + .5 * vnoise(w * .13 + t * .12);
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 r = uRings[i]; if (r.w <= 0.) continue;
    vec2 o = w - r.xy; float q = length(o) + 1e-3, front = q - .12 - r.z * 1.9;
    bendy += o / q * sin(front * 17.) * exp(-front * front * 7.) * r.w * 2.6 * exp(-r.z * 1.7);
  }
  vec2 at = vMirror.xy / vMirror.w; float ease = 1. / (1. + far * .11);
  vec2 shift = vec2(bendy.x * .011, bendy.y * .026) * (.25 + ease);
  vec3 clear = texture2D(uMirror, at + shift).rgb;
  // Damp stone around the water still holds a smear of colour.
  vec2 smear = vec2(.004, .05) * (hash2(floor(gl_FragCoord.xy)) - .5);
  vec3 haze = textureLod(uMirror, at + shift * .5 + smear, uBlur).rgb;
  float graze = pow(1. - clamp(-ray.y, 0., 1.), 3.);
  vec3 under = c * mix(uShade, uLight, sun * .6 + .2) * .42;
  vec3 glassy = mix(under, clear, mix(.58, .97, graze)) + paint * .09 * uWhite;
  float sheen = damp * (1. - pool) * mix(.12, .6, graze) * uMirrorOn;
  vec3 wet = mix(lit, haze * .92, sheen * (1. - .55 * paint));
  c = mix(wet, glassy, pool * uMirrorOn);
  // A thin bright lip where the water ends.
  float lip = smoothstep(.5 - soft, .5 + soft * .4, level) * (1. - smoothstep(.52 + soft * .5, .545 + soft * 2., level));
  c = mix(c, mix(haze, vec3(1.), .55), lip * .5 * mid);
  gl_FragColor = vec4(breathe(c, vWorld), 1.);
}`;

export function createRoad({ track, shared, mood, samples = 4 }) {
  const across = [-HALF - 0.45, -4, -2.6, -1.2, 0, 1.2, 2.6, 4, HALF + 0.45], position = [], uv = [], index = [], s = {};
  let rows = 0;
  for (let d = FROM + 2; d < track.size - 42; d += 2, rows++) for (const o of across) { track.sample(d, o, s); position.push(s.x, s.y, s.z); uv.push(o, d); }
  const n = across.length;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < n - 1; c++) { const a = r * n + c, b = a + n; index.push(a, a + 1, b, a + 1, b + 1, b); }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);

  const water = rain(track), map = new T.DataTexture(water.data, COLS, water.rows, T.RedFormat);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  const target = new T.WebGLRenderTarget(8, 8, { minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, samples });
  target.texture.name = "mirror under the road";
  const r = mood.road, rings = Array.from({ length: RINGS }, () => new T.Vector4(0, 0, 9, 0)), blobs = Array.from({ length: 8 }, () => new T.Vector4(0, 0, 1, 0));
  const material = new T.ShaderMaterial({
    name: "wet road", lights: true, defines: mood.lamps ? { LAMPS: "" } : {}, vertexShader: vertex, fragmentShader: fragment,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.lights), ...shared, uMirror: { value: target.texture }, uMirrorMatrix: { value: new T.Matrix4() }, uRain: { value: map }, uRows: { value: water.rows },
      uEnd: { value: track.length }, uBlur: { value: 3.4 }, uMirrorOn: { value: 1 }, uRings: { value: rings }, uBlobs: { value: blobs },
      uDry: { value: v3(r.dry) }, uWet: { value: v3(r.wet) }, uGrain: { value: v3(r.grain) }, uYellow: { value: v3(r.yellow) }, uWhite: { value: v3(r.white) },
    },
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Wet road";
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.layers.set(1);
  mesh.renderOrder = 10;

  const under = new T.PerspectiveCamera(), plane = new T.Plane(), normal = new T.Vector3(), point = new T.Vector3(), eye = new T.Vector3(), turn = new T.Matrix4(), look = new T.Vector3(), clip = new T.Vector4(), view = new T.Vector3(), aim = new T.Vector3(), q = new T.Vector4(), matrix = material.uniforms.uMirrorMatrix.value;
  const half = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), c = {};
  let ring = 0;
  /** Draw the world from under the road, as seen around `d` metres. */
  function mirror(renderer, scene, camera, d) {
    track.sample(d + 7, 0, c);
    const g = (track.grade(d + 2) + track.grade(d + 12) + track.grade(d + 26)) / 3, l = Math.hypot(g, 1);
    normal.set((c.sin * g) / l, 1 / l, (-c.cos * g) / l);
    point.set(c.x, c.y, c.z);
    eye.setFromMatrixPosition(camera.matrixWorld);
    view.subVectors(point, eye);
    if (view.dot(normal) > -0.05) return false;
    view.reflect(normal).negate().add(point);
    turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(turn).add(eye);
    aim.subVectors(point, look).reflect(normal).negate().add(point);
    under.position.copy(view);
    under.up.set(0, 1, 0).applyMatrix4(turn).reflect(normal);
    under.lookAt(aim);
    under.near = camera.near; under.far = camera.far;
    under.updateMatrixWorld();
    under.projectionMatrix.copy(camera.projectionMatrix);
    // See a little past the edges of the picture: ripples and the bend of the road reach out there.
    { const e = under.projectionMatrix.elements; e[0] *= 0.94; e[8] *= 0.94; e[5] *= 0.86; e[9] *= 0.86; }
    matrix.copy(half).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
    // Cut away whatever lies below the road. Slightly deeper, since the road bends away from the plane.
    point.addScaledVector(normal, -0.1);
    plane.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(under.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = under.projectionMatrix.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
    const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, auto = renderer.autoClear;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, under);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
    renderer.shadowMap.autoUpdate = shadows;
    return true;
  }
  return {
    mesh, uniforms: material.uniforms, target, rings, blobs, mirror, under,
    /** Match the mirror to the view it serves. */
    size(w, h) { w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h)); if (target.width !== w || target.height !== h) target.setSize(w, h); },
    /** How deep the water is here, 0 on dry road and up to 1. */
    depth(d, x) {
      const row = Math.round(d - FROM), col = Math.floor(((x / WIDE) * 0.5 + 0.5) * COLS);
      return row < 0 || row >= water.rows || col < 0 || col >= COLS ? 0 : clamp((water.data[row * COLS + col] / 255 - 0.42) / 0.5, 0, 1);
    },
    drop(x, z, strength) { rings[ring].set(x, z, 0, strength); ring = (ring + 1) % RINGS; },
    step(dt) { for (const v of rings) if (v.w > 0) { v.z += dt; if (v.z > 2.2) v.w = 0; } },
    dispose() { geometry.dispose(); material.dispose(); map.dispose(); target.dispose(); },
  };
}
