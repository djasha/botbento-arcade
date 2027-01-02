import * as T from "three";
import { belt } from "./flora.js";
import { Clay, join } from "./shape.js";
import { air, noise } from "./toon.js";

// Everything that glows after dark: paper lanterns on their strings, the bloom
// around each lamp, and the headlights that feel their way through the sea mist.
export const AMBER = [1, 0.63, 0.28], ROSE = [1, 0.34, 0.25];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Profile of a paper lantern hung from y = 0: lacquered cap, ribbed barrel, lacquered foot.
const CAP = -0.078, FOOT = -0.505;
const profile = [[0.03, -0.03], [0.106, -0.032], [0.11, CAP], [0.118, CAP], [0.166, -0.128], [0.194, -0.205], [0.202, -0.29], [0.194, -0.378], [0.166, -0.455], [0.118, FOOT], [0.11, FOOT], [0.104, -0.55], [0.02, -0.552]];
const plain = [[0.1, -0.03], [0.11, CAP], [0.196, -0.2], [0.196, -0.385], [0.11, FOOT], [0.1, -0.55]];

const lanternVertex = /* glsl */`
uniform float uTime, uWind; varying vec3 vLocal, vWorld, vNormal; varying float vHue;
void main(){
  vec3 p = position; vLocal = position; vHue = instanceColor.r;
  float a = uTime * 1.5 + instanceColor.g * 6.283, gust = uWind * (.11 + .07 * sin(uTime * .37 + instanceMatrix[3].z * .05));
  p.xz -= p.y * gust * vec2(sin(a) + .6, .6 * cos(a * 1.27 + 1.));
  vec4 w = instanceMatrix * vec4(p, 1.); vWorld = w.xyz; vNormal = mat3(instanceMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const lanternFragment = /* glsl */`
${air}
uniform float uNight; varying vec3 vLocal, vWorld, vNormal; varying float vHue;
void main(){
  vec3 n = normalize(vNormal), v = normalize(cameraPosition - vWorld); float far = length(cameraPosition - vWorld);
  float facing = max(0., dot(n, v)), paper = step(vLocal.y, ${CAP.toFixed(3)}) * step(${FOOT.toFixed(3)}, vLocal.y), glow = smoothstep(.05, .3, uNight);
  // Bamboo ribs, and a wave in a ring painted on two sides.
  float rib = abs(fract((vLocal.y - ${FOOT.toFixed(3)}) * 23.4) - .5), fine = exp(-far * .05);
  float side = mod(atan(vLocal.x, vLocal.z) + 1.5708, 3.14159) - 1.5708; vec2 q = vec2(side * .19, vLocal.y + .292);
  float r = length(q), soft = .003 + far * .0006, crest = smoothstep(.009 + soft, .009, abs(r - .066));
  crest = max(crest, smoothstep(soft, 0., abs(q.y + .012 - .02 * sin(q.x * 62.)) - .009) * step(r, .062));
  crest = max(crest, smoothstep(soft, 0., length(q - vec2(.0, .031)) - .012));
  crest *= paper * smoothstep(.1, .45, facing) * smoothstep(38., 14., far);
  // By day it is paper in the sun. By night the candle is the light.
  vec3 day = mix(vec3(1., .95, .85), vec3(.95, .33, .26), vHue) * mix(uShade * 1.15, uLight, smoothstep(-.05, .12, dot(n, uSun)));
  float core = pow(facing, 1.35) * exp(-pow((vLocal.y + .315) * 4.6, 2.));
  vec3 edge = mix(vec3(.98, .47, .13), vec3(.80, .10, .09), vHue), warm = mix(vec3(1., .74, .30), vec3(1., .30, .17), vHue), hot = mix(vec3(1., .96, .72), vec3(1., .70, .42), vHue);
  vec3 lit = mix(edge, warm, smoothstep(.05, .5, core)); lit = mix(lit, hot, smoothstep(.45, .95, core));
  vec3 c = mix(day, lit, glow); c *= 1. - (.20 * smoothstep(.34, .48, rib) + .05) * fine;
  c = mix(c, mix(vec3(.62, .10, .10), vec3(.20, .05, .09), vHue) * mix(1., 1.15, glow), crest * .88);
  vec3 lacquer = vec3(.15, .11, .17) * (1. + .9 * smoothstep(.55, .9, facing)) + vec3(.35, .14, .05) * glow * .5;
  c = mix(lacquer, c, paper);
  gl_FragColor = vec4(mix(breathe(c, vWorld), c, glow * .6), 1.);
}`;

/** Paper lanterns and the bloom around every lamp, for as many views as the screen holds. */
export function createLanterns({ list, lamps, shared, mood, views = 1 }) {
  const full = new Clay(), lite = new Clay();
  full.loft(profile.map(([r, y]) => [0, y, 0, r]), { sides: 14, caps: false });
  lite.loft(plain.map(([r, y]) => [0, y, 0, r]), { sides: 7, caps: false });
  const { geometry, starts } = join([full, lite]), fine = { start: 0, count: starts[1] }, rough = { start: starts[1], count: starts[2] - starts[1] };
  const paper = new T.ShaderMaterial({ name: "paper lantern", side: T.DoubleSide, uniforms: { ...shared }, vertexShader: lanternVertex, fragmentShader: lanternFragment });
  const hung = belt(list.map(l => [l.d, l.x, l.y, l.z, l.yaw, l.size, l.size, [l.hue, (l.x * 0.37 + l.z * 0.11) % 1, l.size]]));
  const group = new T.Group(), meshes = [], night = mood.lamps > 0;
  group.name = "Lanterns";
  const open = (source, name, shape, range, material, length, layer = 0) => {
    const w = source.window(name, shape, range, material, length + 8);
    w.mesh.layers.set(layer);
    meshes.push(w.mesh);
    group.add(w.mesh);
    return w;
  };

  // Bloom is a soft disc that always faces the lens. Lanterns get a small one in their own colour.
  let bloom = null, disc = null, spots = null;
  if (night) {
    disc = new T.BufferGeometry();
    disc.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    disc.setIndex([0, 1, 2, 0, 2, 3]);
    bloom = new T.ShaderMaterial({
      name: "halo", transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uPower: { value: mood.lamps } },
      vertexShader: "varying vec2 vAt; varying vec3 vTint; varying float vFar; void main(){ vAt = position.xy; vTint = instanceColor; vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); vFar = -p.z; p.xy += position.xy * (1.9 * instanceMatrix[0].x + vFar * .013 * min(1., instanceMatrix[0].x * 1.6)); gl_Position = projectionMatrix * p; }",
      fragmentShader: "uniform float uPower; varying vec2 vAt; varying vec3 vTint; varying float vFar; void main(){ float r = length(vAt); if (r > 1.) discard; float g = exp(-r * r * 7.) * .55 + exp(-r * r * 60.) * .8 + .1 * smoothstep(1., 0., r) - .01; gl_FragColor = vec4(vTint * max(0., g) * uPower * exp(-vFar * .0035) * smoothstep(.6, 3., vFar), 1.); }",
    });
    spots = belt([
      ...lamps.filter(l => l.halo).map(l => [l.d, l.x, l.y, l.z, 0, l.halo, l.halo, mix(AMBER, ROSE, l.hue)]),
      ...list.map(l => [l.d, l.x, l.y - 0.29 * l.size, l.z, 0, 0.34 * l.size, 0.34 * l.size, mix(AMBER, ROSE, l.hue).map(v => v * 0.62)]),
    ]);
  }
  // Past BODY metres a lantern is a pixel of paper inside its own glow, so only the glow is drawn.
  const NEAR = 46, BODY = 340, FAR = 460, MIRROR = 130;
  const sets = Array.from({ length: views }, () => ({
    near: open(hung, "Lanterns", geometry, fine, paper, NEAR + 10, 1), away: open(hung, "Lanterns away", geometry, rough, paper, BODY - NEAR, 1), low: open(hung, "Lanterns mirrored", geometry, rough, paper, MIRROR + 10, 2),
    bloom: spots && open(spots, "Lamp halos", disc, { start: 0, count: 6 }, bloom, FAR + 10),
  }));
  for (const s of sets) if (s.bloom) s.bloom.mesh.renderOrder = 60;
  return {
    group,
    show(d, view = 0, back = false) {
      const at = Math.floor(d / 4) * 4;
      for (let i = 0; i < sets.length; i++) {
        const s = sets[i];
        if (i !== view) { s.near.mesh.visible = s.away.mesh.visible = s.low.mesh.visible = false; if (s.bloom) s.bloom.mesh.visible = false; continue; }
        s.near.show(back ? at - NEAR : at - 10, back ? at + 10 : at + NEAR);
        s.away.show(back ? at - BODY : at + NEAR, back ? at - NEAR : at + BODY);
        s.low.show(back ? at - MIRROR : at - 10, back ? at + 10 : at + MIRROR);
        s.bloom?.show(back ? at - FAR : at - 10, back ? at + 10 : at + FAR);
      }
    },
    dispose() { for (const m of meshes) { m.geometry.dispose(); m.dispose(); } geometry.dispose(); paper.dispose(); disc?.dispose(); bloom?.dispose(); },
  };
}

/** Two soft cones of light and the bloom on each lamp, one instance per vehicle. `lamps` is in the frame of a van, which drives towards -z. */
export function createBeams({ shared, lamps, count }) {
  const position = [], normal = [], kind = [], index = [], sides = 14, LONG = 11;
  for (const s of [-1, 1]) {
    const [x, y, z] = [s * lamps.head[0], lamps.head[1], lamps.head[2]], base = position.length / 3;
    for (const t of [0, 0.35, 1]) for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, r = 0.1 + t * 1.75, c = Math.cos(a), q = Math.sin(a);
      position.push(x + c * r + s * t * 0.35, y + q * r * 0.72 - t * 0.5, z - t * LONG);
      normal.push(c, q, 0.16); kind.push(0, t, s);
    }
    for (let k = 0; k < 2; k++) for (let i = 0; i < sides; i++) { const a = base + k * sides + i, b = base + k * sides + ((i + 1) % sides); index.push(a, b, a + sides, b, b + sides, a + sides); }
  }
  for (const [lamp, k] of [[lamps.head, 1], [lamps.tail, 2]]) for (const s of [-1, 1]) {
    const base = position.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { position.push(s * lamp[0], lamp[1], lamp[2]); normal.push(u, v, 0); kind.push(k, 0, s); }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("kind", new T.Float32BufferAttribute(kind, 3));
  geometry.setIndex(index);
  const material = new T.ShaderMaterial({
    name: "headlights", transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { uTime: shared.uTime, uNight: shared.uNight },
    vertexShader: /* glsl */`
      attribute vec3 kind; varying vec3 vKind, vWorld, vNormal; varying vec2 vAt; varying float vFar, vFace;
      void main(){
        vKind = kind; vAt = normal.xy; vec4 w = instanceMatrix * vec4(position, 1.); vWorld = w.xyz; vNormal = mat3(instanceMatrix) * normal;
        vec3 ahead = -normalize(instanceMatrix[2].xyz); vFace = dot(ahead, normalize(cameraPosition - w.xyz)) * (kind.x > 1.5 ? -1. : 1.);
        vec4 p = viewMatrix * w; vFar = -p.z;
        if (kind.x > .5) { p.xy += normal.xy * (kind.x > 1.5 ? .5 + vFar * .012 : .95 + vFar * .024); p.z += .12; }
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      ${noise}
      uniform float uTime, uNight; varying vec3 vKind, vWorld, vNormal; varying vec2 vAt; varying float vFar, vFace;
      void main(){
        vec3 c;
        if (vKind.x < .5) {
          // Mist is thickest through the middle of the cone, so its rim melts away.
          float through = abs(dot(normalize(vNormal), normalize(cameraPosition - vWorld))), t = vKind.y;
          float mist = .55 + .75 * vnoise(vWorld.xz * .7 + vWorld.y * .9 - uTime * vec2(.35, .2));
          c = vec3(1., .86, .56) * .36 * pow(through, 1.7) * pow(1. - t, 1.6) * smoothstep(0., .05, t) * mist * smoothstep(1., 5., vFar);
        } else {
          float r = length(vAt); if (r > 1.) discard;
          float face = smoothstep(.0, .5, vFace), ray = exp(-abs(vAt.y) * 26.) * exp(-abs(vAt.x) * 2.6);
          float g = exp(-r * r * 8.) * .5 + exp(-r * r * 70.) + .35 * ray; g *= smoothstep(1., .7, r) * face * exp(-vFar * .003);
          c = vKind.x > 1.5 ? vec3(1., .10, .11) * g * 1.15 : mix(vec3(1., .74, .36), vec3(1., .95, .80), smoothstep(.3, 1.1, g)) * g * 1.25;
        }
        gl_FragColor = vec4(c * uNight, 1.);
      }`,
  });
  const mesh = new T.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.name = "Headlights";
  mesh.frustumCulled = false;
  mesh.renderOrder = 61;
  mesh.count = 0;
  return { mesh, dispose() { geometry.dispose(); material.dispose(); mesh.dispose(); } };
}
