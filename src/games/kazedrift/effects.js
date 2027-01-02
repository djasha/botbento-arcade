import * as T from "three";
import { random } from "./course.js";
import { noise, v3 } from "./toon.js";

// Water, sparks, confetti, petals, fireflies, the lines of the wind and the lines of speed. One draw each.
const quad = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
export const DROP = 0, MIST = 1, SPARK = 2, DUST = 3, STAR = 4, PAPER = 5;

/** Flying bits with a short life. One pool, no allocation once it is built. */
export function createSpray(shared, mood, size = 420) {
  const at = new Float32Array(size * 4), go = new Float32Array(size * 4), look = new Float32Array(size * 2);
  const live = new Float32Array(size), fall = new Float32Array(size), span = new Float32Array(size), floor = new Float32Array(size);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(quad, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new T.InstancedBufferAttribute(new Float32Array(size * 4), 4), G = new T.InstancedBufferAttribute(new Float32Array(size * 4), 4), L = new T.InstancedBufferAttribute(new Float32Array(size * 2), 2);
  for (const a of [A, G, L]) a.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("at", A); geometry.setAttribute("go", G); geometry.setAttribute("look", L);
  geometry.instanceCount = 0;
  const night = mood.night > 0.9;
  const material = new T.ShaderMaterial({
    name: "spray", transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation,
    uniforms: { uTime: shared.uTime, uLight: shared.uLight, uShade: shared.uShade, uWater: { value: v3(night ? "#a9c4ff" : mood.disc === 1 ? "#ffeed6" : "#eefaff") }, uDeep: { value: v3(night ? "#5a78c8" : mood.disc === 1 ? "#e9bcb4" : "#8cc4ee") }, uDirt: { value: v3(mood.road.grain) } },
    vertexShader: /* glsl */`
      attribute vec4 at, go; attribute vec2 look; varying vec2 vAt; varying vec2 vLook; varying float vSeed, vNear;
      void main(){
        vAt = position.xy; vLook = look; vSeed = go.w;
        vec4 p = viewMatrix * vec4(at.xyz, 1.); vec3 v = mat3(viewMatrix) * go.xyz; vec2 q = position.xy;
        float speed = length(v.xy); vec2 dir = speed > .01 ? v.xy / speed : vec2(0., 1.);
        if (look.x < 2.5) { float s = look.x < .5 ? 1. + min(3., speed * .16) : look.x < 1.5 ? 1.25 + min(1.3, speed * .13) : 1.5 + speed * .62; p.xy += (dir * q.y * s + vec2(-dir.y, dir.x) * q.x) * at.w; }
        else {
          float a = look.x < 3.5 ? go.w * 6.28 + look.y * 1.4 : look.x < 4.5 ? .25 * sin(go.w * 40.) : go.w * 6.28 + look.y * (6. + go.w * 9.);
          if (look.x > 4.5) q.x *= .12 + .6 * abs(cos(look.y * 19. + go.w * 20.)); // paper turns over as it falls
          p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * q * at.w;
        }
        vNear = smoothstep(.5, 2.6, -p.z); // nothing splashes over the lens
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      ${noise}
      uniform vec3 uWater, uDeep, uDirt, uLight; varying vec2 vAt; varying vec2 vLook; varying float vSeed, vNear;
      void main(){
        float r = length(vAt), age = vLook.y; vec3 c; float a;
        if (vLook.x > 4.5) {
          float k = floor(vSeed * 5.); c = k < 1. ? vec3(1., .82, .24) : k < 2. ? vec3(1., .42, .46) : k < 3. ? vec3(.36, .86, .84) : k < 4. ? vec3(.98, .97, .92) : vec3(.55, .62, 1.);
          a = smoothstep(1., .8, age) * vNear; gl_FragColor = vec4(c * (.72 + .28 * abs(sin(age * 23. + vSeed * 20.))) * a, a); return;
        }
        if (r > 1.) discard;
        if (vLook.x > 3.5) {
          // A glint with four points: hot in the middle, gold at the tips.
          float ray = max(exp(-abs(vAt.x) * 22.) * (1. - abs(vAt.y)), exp(-abs(vAt.y) * 22.) * (1. - abs(vAt.x))), k = (ray + exp(-r * r * 26.)) * sin(min(1., age * 4. + .25) * 1.57) * (1. - age * age) * vNear;
          gl_FragColor = vec4(mix(vec3(1., .56, .14), vec3(1., .97, .80), smoothstep(.3, 1., k)) * k * 1.5, k * .15); return;
        }
        if (vLook.x < .5) { float s = smoothstep(.55, .9, length(vAt - vec2(-.2, .25))); c = mix(vec3(1.), mix(uWater, uDeep, .7), s * .85); a = smoothstep(1., .8, r) * smoothstep(1., .75, age) * vNear; gl_FragColor = vec4(c * a, a); }
        else if (vLook.x < 1.5) {
          // Torn sheets of water: streaks that fray into fingers and beads as they thin.
          float n = vnoise(vec2(vAt.x * 4.6, vAt.y * 1.5) + vSeed * 50.) * .58 + vnoise(vec2(vAt.x * 10., vAt.y * 4.2 - age * 2.) + vSeed * 90.) * .42;
          float body = (1. - r * r) * .78 - age * .42 + (n - .58) * 1.5; a = smoothstep(.02, .09, body); if (a < .02) discard;
          c = mix(uDeep, uWater, smoothstep(.08, .3, body)); c = mix(c, vec3(1.), smoothstep(.36, .44, body) * .85); a *= .86 * (1. - age * age) * vNear; gl_FragColor = vec4(c * a, a);
        } else if (vLook.x < 2.5) { float k = pow(1. - r, 1.6) * (1. - age); gl_FragColor = vec4(mix(vec3(1., .48, .12), vec3(1., .95, .72), k) * k * 1.9, k * .2); }
        else { float n = vnoise(vAt * 2. + vSeed * 40.); a = smoothstep(.05, .2, 1. - r - age * .6 + (n - .5) * .7) * .5 * (1. - age); c = uDirt * uLight * 1.12; gl_FragColor = vec4(c * a, a); }
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Water and sparks";
  mesh.frustumCulled = false;
  mesh.renderOrder = 70;
  let next = 0, seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return {
    mesh, rnd,
    add(kind, x, y, z, vx, vy, vz, width, life, ground) {
      const i = next; next = (next + 1) % size;
      const a = i * 4;
      at[a] = x; at[a + 1] = y; at[a + 2] = z; at[a + 3] = width;
      go[a] = vx; go[a + 1] = vy; go[a + 2] = vz; go[a + 3] = rnd();
      look[i * 2] = kind; live[i] = life; span[i] = life; floor[i] = ground;
      fall[i] = kind === DROP ? 9.8 : kind === MIST ? 5.4 : kind === SPARK ? 7 : kind === STAR ? 2.4 : kind === PAPER ? 2.1 : -0.5;
    },
    step(dt) {
      let n = 0;
      const a = A.array, g = G.array, l = L.array;
      for (let i = 0; i < size; i++) {
        if (live[i] <= 0) continue;
        live[i] -= dt;
        const k = i * 4, kind = look[i * 2], drag = kind === MIST ? 1 - dt * 2.2 : kind === DUST ? 1 - dt * 2.6 : kind === PAPER ? 1 - dt * 1.9 : 1 - dt * 0.4;
        go[k] *= drag; go[k + 2] *= drag; go[k + 1] -= fall[i] * dt;
        at[k] += go[k] * dt; at[k + 1] += go[k + 1] * dt; at[k + 2] += go[k + 2] * dt;
        if (at[k + 1] < floor[i]) { if (kind === PAPER) { at[k + 1] = floor[i] + 0.01; go[k] = go[k + 1] = go[k + 2] = 0; } else if (kind === SPARK) { at[k + 1] = floor[i]; go[k + 1] *= -0.35; } else if (kind === DROP) live[i] = 0; }
        if (live[i] <= 0) continue;
        const age = 1 - live[i] / span[i], w = at[k + 3] * (kind === MIST ? 0.55 + age * 1.5 : kind === DUST ? 0.6 + age * 1.9 : 1), o = n * 4;
        a[o] = at[k]; a[o + 1] = at[k + 1]; a[o + 2] = at[k + 2]; a[o + 3] = w;
        g[o] = go[k]; g[o + 1] = go[k + 1]; g[o + 2] = go[k + 2]; g[o + 3] = go[k + 3];
        l[n * 2] = kind; l[n * 2 + 1] = age; n++;
      }
      geometry.instanceCount = n;
      mesh.visible = n > 0;
      if (n) A.needsUpdate = G.needsUpdate = L.needsUpdate = true;
    },
    clear() { live.fill(0); geometry.instanceCount = 0; mesh.visible = false; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

/** Petals by day and dusk, fireflies at night. They live in a box around the lens. */
export function createDrift(shared, mood, count = 150) {
  const rng = random(9), geometry = new T.InstancedBufferGeometry(), seeds = new Float32Array(count * 4).map(() => rng());
  geometry.setAttribute("position", new T.Float32BufferAttribute(quad, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("seed", new T.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const glow = mood.night > 0.9;
  const material = new T.ShaderMaterial({
    name: "petals", transparent: true, depthWrite: false, side: T.DoubleSide, blending: glow ? T.AdditiveBlending : T.NormalBlending, defines: glow ? { GLOW: "" } : {},
    uniforms: { uTime: shared.uTime, uTint: { value: v3(mood.petals) }, uLight: shared.uLight, uGround: { value: 0 }, uWind: shared.uWind },
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uTime, uGround, uWind; varying vec2 vAt; varying float vFade, vFlip, vEmber;
      void main(){
        vEmber = step(.72, seed.w) * .8; // a few are sparks from the lanterns
        vAt = position.xy; vec3 box = vec3(30., 9., 46.);
        #ifdef GLOW
          vec3 w = seed.xyz * box + vec3(sin(uTime * .5 + seed.w * 40.) * 1.4, sin(uTime * .8 + seed.x * 30.) * .6, cos(uTime * .42 + seed.y * 30.) * 1.4);
          box.y = 4.4;
        #else
          vec3 w = seed.xyz * box + vec3(uTime * (1.1 + seed.w) * uWind * 2. + sin(uTime * 1.3 + seed.x * 20.) * .7, -uTime * (.5 + .4 * seed.w), uTime * (1.5 + seed.x) * uWind * 1.6);
        #endif
        vec3 middle = vec3(cameraPosition.x, uGround + box.y * .5, cameraPosition.z);
        vec3 p = mod(w - middle + box * .5, box) - box * .5 + middle; p.y += .15;
        vec4 q = viewMatrix * vec4(p, 1.); float far = -q.z; vFade = smoothstep(1.2, 3.4, far) * smoothstep(23., 15., far);
        #ifdef GLOW
          vFlip = .25 + .75 * smoothstep(-.3, .6, sin(uTime * (1.2 + seed.w) + seed.z * 40.)); q.xy += position.xy * .19;
        #else
          float a = uTime * (1.4 + seed.w * 2.) + seed.x * 30., t = uTime * (2. + seed.y * 2.) + seed.z * 30.; vFlip = .8 + .2 * sin(t);
          vec2 o = position.xy * vec2(.045, .062) * (.7 + seed.w * .6); o.x *= .25 + .75 * abs(cos(t)); q.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * o;
        #endif
        gl_Position = projectionMatrix * q;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTint, uLight; varying vec2 vAt; varying float vFade, vFlip, vEmber;
      void main(){
        #ifdef GLOW
          float r = length(vAt); float g = exp(-r * r * 9.) * .5 + exp(-r * r * 90.); gl_FragColor = vec4(mix(uTint, vec3(1., .52, .22), vEmber) * g * vFade * vFlip * step(r, 1.), 1.);
        #else
          float y = vAt.y * .5 + .5, w = sqrt(y) * (1.15 - y) * 1.9; if (abs(vAt.x) > w || (y > .9 && abs(vAt.x) < (y - .9) * 3.)) discard;
          gl_FragColor = vec4(uTint * uLight * vFlip, vFade);
        #endif
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = glow ? "Fireflies" : "Petals";
  mesh.frustumCulled = false;
  mesh.renderOrder = 65;
  mesh.layers.set(1);
  return { mesh, uniforms: material.uniforms, dispose() { geometry.dispose(); material.dispose(); } };
}

/** Long brush lines that rush past at speed, and two ribbons while the Tailwind blows. */
export function createWind(shared, mood, count = 34) {
  const rng = random(23), geometry = new T.InstancedBufferGeometry(), seeds = new Float32Array(count * 4).map(() => rng());
  const strip = [], index = [], n = 30;
  for (let i = 0; i <= n; i++) strip.push(-1, i / n, 0, 1, i / n, 0);
  for (let i = 0; i < n; i++) { const a = i * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  geometry.setAttribute("position", new T.Float32BufferAttribute(strip, 3));
  geometry.setIndex(index);
  geometry.setAttribute("seed", new T.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const material = new T.ShaderMaterial({
    name: "wind", transparent: true, depthWrite: false, side: T.DoubleSide,
    uniforms: { uTime: shared.uTime, uRun: { value: 0 }, uSpeed: { value: 0 }, uBoost: { value: 0 }, uHome: { value: new T.Vector3() }, uAlong: { value: new T.Vector3(0, 0, -1) }, uAcross: { value: new T.Vector3(1, 0, 0) }, uTint: { value: v3(mood.night > 0.9 ? "#cfe0ff" : "#ffffff") }, uTail: { value: v3(mood.disc === 1 ? "#fff0b0" : "#9ff5ff") } },
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uRun, uSpeed, uBoost, uTime; uniform vec3 uHome, uAlong, uAcross; varying float vA, vTail; varying vec2 vAt;
      void main(){
        vec3 up = cross(uAcross, uAlong); bool tail = seed.x < .2; vAt = position.xy;
        float u = position.y, a = seed.y * 6.283, t; vec3 p; float wide;
        if (tail) {
          // Ribbons curl around the rider and stream away.
          t = fract(seed.z + uRun * .045); float back = -1.4 + t * 2. - u * (2.6 + seed.w * 2.), twist = a + back * .95 + uTime * 2.; float r = .5 + .3 * seed.w + .1 * u;
          p = uHome + uAlong * back + (uAcross * cos(twist) + up * sin(twist)) * r + up * .85; wide = .03 * sin(u * 3.1416); vA = uBoost * .9 * sin(t * 3.1416); vTail = 1.;
        } else {
          t = fract(seed.z + uRun * .021); float r = 1.9 + seed.w * 3.6, back = 16. - t * 26. - u * (1.5 + uSpeed * 3.4); p = uHome + uAlong * back + (uAcross * cos(a) * 1.35 + up * abs(sin(a))) * r + up * .35;
          p += (uAcross * sin(back * .3 + a) + up * cos(back * .26 + a)) * .1; wide = .011 * sin(u * 3.1416); vA = smoothstep(.45, 1., uSpeed) * mix(.5, .2, smoothstep(.45, .95, abs(sin(a)))) * sin(t * 3.1416); vTail = 0.;
        }
        vA *= smoothstep(.7, 3., length(p - cameraPosition)); vec3 side = normalize(cross(uAlong, p - cameraPosition)); gl_Position = projectionMatrix * viewMatrix * vec4(p + side * position.x * wide, 1.);
      }`,
    fragmentShader: "uniform vec3 uTint, uTail; varying float vA, vTail; varying vec2 vAt; void main(){ float a = vA * (1. - abs(vAt.x) * .5); if (a < .01) discard; gl_FragColor = vec4(mix(uTint, uTail, vTail * .6), a); }",
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Wind";
  mesh.frustumCulled = false;
  mesh.renderOrder = 72;
  mesh.layers.set(1);
  return { mesh, uniforms: material.uniforms, dispose() { geometry.dispose(); material.dispose(); } };
}

/**
 * Speed lines, drawn the way a manga page does: thin wedges that point at the vanishing
 * point and jump to new places about a dozen times a second. They keep to the rim of the
 * picture, so the road and the skater stay clear.
 */
export function createRush(shared, mood, count = 84) {
  const rng = random(61), geometry = new T.BufferGeometry(), position = [], seed = [];
  for (let i = 0; i < count; i++) {
    const a = ((i + (rng() - 0.5) * 0.7) / count) * Math.PI * 2, r = rng(), w = rng();
    for (const [side, out] of [[-1, 1], [1, 1], [0, 0]]) { position.push(side, out, 0); seed.push(a, r, w); }
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("seed", new T.Float32BufferAttribute(seed, 3));
  const material = new T.ShaderMaterial({
    name: "speed lines", transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide,
    uniforms: { uTime: shared.uTime, uLevel: { value: 0 }, uBoost: { value: 0 }, uTint: { value: v3(mood.night > 0.9 ? "#dbe7ff" : mood.disc === 1 ? "#fff4dc" : "#ffffff") }, uWarm: { value: v3(mood.disc === 1 ? "#ffe08a" : "#9ff2ff") } },
    vertexShader: /* glsl */`
      attribute vec3 seed; uniform float uTime, uLevel, uBoost; varying float vA, vTint; varying vec2 vAt;
      float hash(float n){ return fract(sin(n * 91.345) * 47453.5453); }
      void main(){
        float beat = floor(uTime * 13. + seed.y * 2.), h = hash(seed.x * 3.1 + beat), k = hash(seed.z * 17. + beat * 1.7);
        float a = seed.x + (h - .5) * .09, inner = mix(.98, .70 - .08 * uBoost, k * k), wide = mix(.004, .017, seed.z) * (.7 + .5 * uBoost), r = mix(inner, 1.62, position.y);
        vAt = vec2(position.x, position.y); vTint = step(.6, seed.y); vA = step(h, .22 + .5 * uLevel) * uLevel * mix(.55, 1., k);
        vec2 p = vec2(cos(a), sin(a)) * r + vec2(-sin(a), cos(a)) * position.x * wide * r; p.y += .06;
        gl_Position = vec4(p, 0., 1.);
      }`,
    fragmentShader: "uniform vec3 uTint, uWarm; uniform float uBoost; varying float vA, vTint; varying vec2 vAt; void main(){ float a = vA * smoothstep(0., .5, vAt.y) * smoothstep(1., .55, abs(vAt.x) / max(.05, vAt.y)) * .72; if (a < .01) discard; gl_FragColor = vec4(mix(uTint, uWarm, vTint * uBoost * .8), a); }",
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Speed lines";
  mesh.frustumCulled = false;
  mesh.renderOrder = 90;
  mesh.visible = false;
  mesh.layers.set(1);
  return { mesh, uniforms: material.uniforms, dispose() { geometry.dispose(); material.dispose(); } };
}
