// Dust, spray, sparks, droplets, jets, ruts and motes. Pictures only: nothing
// here feeds back into the race, so Math.random is welcome.
import * as THREE from "three";
import { HAZE } from "./air.js";
import { sunAt } from "./land.js";

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 0;
  return g;
};
const stream = (g, name, max) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
function show(root, g, material, order) { const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.renderOrder = order; root.add(mesh); return mesh; }

// Soft billboards. `wet` turns a dust ball into bright, fast-falling spray.
function createClouds(root, air, max) {
  const g = quad(), place = stream(g, "aPlace", max), look = stream(g, "aLook", max), tone = stream(g, "aTone", max), live = [];
  show(root, g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air },
    vertexShader: /* glsl */ `attribute vec4 aPlace, aLook, aTone; varying vec2 vUv; varying vec4 vLook; varying vec3 vTone, vAt; varying float vNear, vOff;
      void main(){ vUv = position.xy; vLook = aLook; vTone = aTone.rgb; float c = cos(aLook.y), s = sin(aLook.y); vec2 p = mat2(c,s,-s,c)*position.xy*aPlace.w;
        vec4 mv = viewMatrix*vec4(aPlace.xyz, 1.); vNear = smoothstep(.7, 1.7+aPlace.w*.85, -mv.z); mv.xy += p;
        // Thin out near the ground, or the terrain would slice the sprite.
        vOff = (aPlace.y + p.x*viewMatrix[1][0] + p.y*viewMatrix[1][1] - aTone.w)/min(.9, .15+aPlace.w*.3); vAt = aPlace.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec4 vLook; varying vec3 vTone, vAt; varying float vNear, vOff; ${HAZE}
      void main(){ float r = length(vUv)*2.; if (r > 1.) discard; vec4 n = texture2D(uNoise, vUv*.42+vLook.zw), f = texture2D(uNoise, vUv*1.1-vLook.wz);
        float body = smoothstep(1., .12, r+(n.r-.5)*.95)*(.45+.8*n.a)*(.7+.5*f.b), alpha = clamp(body*vLook.x, 0., 1.)*vNear*smoothstep(0., 1., vOff); if (alpha < .004) discard;
        vec3 ray = normalize(vAt-cameraPosition); float through = pow(max(dot(ray, uSun), 0.), 5.), top = clamp(vUv.y+(n.g-.5)*1.1+.3, 0., 1.);
        // Backlit dust glows at its thin edges.
        vec3 c = vTone*(vec3(.52,.45,.42)*(.7+.4*top) + vec3(1.55,.92,.46)*(.42*top+through*1.9*(1.-alpha*.6))); gl_FragColor = vec4(airOver(c, vAt), alpha); }`,
  }), 6);
  return {
    clear() { live.length = 0; g.instanceCount = 0; },
    add(o) { if (live.length >= max) live.shift(); const lit = .34 + .66 * sunAt(o.x, o.y + .8, o.z); o.tone = o.tone.map(c => c * lit); live.push({ age: 0, drag: 1.6, grow: 2.4, rise: .5, turn: Math.random() * 6.3, roll: (Math.random() - .5) * 1.2, u: Math.random(), v: Math.random(), floor: o.y - .15, ...o }); },
    update(dt, eye) {
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i];
        if ((q.age += dt) >= q.life) { live.splice(i, 1); continue; }
        const k = Math.exp(-q.drag * dt);
        q.vx *= k; q.vy = q.vy * k + q.rise * dt; q.vz *= k;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt; q.turn += q.roll * dt;
        q.far = (q.x - eye.x) ** 2 + (q.y - eye.y) ** 2 + (q.z - eye.z) ** 2;
      }
      live.sort((a, b) => b.far - a.far);
      live.forEach((q, i) => {
        const t = q.age / q.life;
        place.setXYZW(i, q.x, q.y, q.z, q.size);
        look.setXYZW(i, q.alpha * Math.min(1, q.age * 22) * (1 - t) ** 1.35, q.turn, q.u, q.v);
        tone.setXYZW(i, ...q.tone, q.floor);
      });
      g.instanceCount = live.length;
      place.needsUpdate = look.needsUpdate = tone.needsUpdate = true;
    },
  };
}

// Streaks drawn along their own motion: hot sparks, or water flung at the sun.
function createStreaks(root, air, max, hot) {
  const g = quad(), head = stream(g, "aHead", max), tail = stream(g, "aTail", max), live = [], trail = hot ? .022 : .030, gravity = hot ? 16 : 12;
  show(root, g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: hot ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { ...air },
    vertexShader: `attribute vec4 aHead, aTail; varying float vHeat; varying vec2 vP; varying vec3 vAt;
      void main(){ vec4 h = viewMatrix*vec4(aHead.xyz,1.), t = viewMatrix*vec4(aTail.xyz,1.); vec2 dir = h.xy/-h.z-t.xy/-t.z; float l = length(dir); dir = l > 1e-5 ? dir/l : vec2(0.,1.);
        vec4 p = mix(t, h, position.y+.5); p.xy += vec2(-dir.y, dir.x)*position.x*aHead.w*max(1., -p.z*.09); vHeat = aTail.w; vP = position.xy; vAt = aHead.xyz; gl_Position = projectionMatrix*p; }`,
    fragmentShader: hot ? "varying float vHeat; varying vec2 vP; void main(){ float e = smoothstep(.5,.05,abs(vP.x))*smoothstep(-.5,.1,vP.y); gl_FragColor = vec4(mix(vec3(1.,.16,.02), vec3(1.,.78,.42), vHeat)*e*vHeat*14., 1.); }"
      : `varying float vHeat; varying vec2 vP; varying vec3 vAt; ${HAZE} void main(){ float e = smoothstep(.5,.1,abs(vP.x))*smoothstep(.5,.2,abs(vP.y)); vec3 ray = normalize(vAt-cameraPosition); float s = pow(max(dot(ray,uSun),0.),4.); gl_FragColor = vec4(vec3(.72,.68,.62)+vec3(2.6,1.7,.9)*s, e*min(1.,vHeat*2.)*(.5+.5*s)); }`,
  }), hot ? 8 : 7);
  return {
    clear() { live.length = 0; g.instanceCount = 0; },
    add(o) { if (live.length >= max) live.shift(); live.push({ age: 0, floor: -1e4, width: hot ? .020 : .034, ...o }); },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i];
        if ((q.age += dt) > q.life || (!hot && q.y < q.floor)) { live.splice(i, 1); continue; }
        q.vy -= gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (hot && q.y < q.floor) { q.y = q.floor; q.vy = Math.abs(q.vy) * .45; }
      }
      live.forEach((q, i) => { head.setXYZW(i, q.x, q.y, q.z, q.width); tail.setXYZW(i, q.x - q.vx * trail, q.y - q.vy * trail, q.z - q.vz * trail, 1 - q.age / q.life); });
      g.instanceCount = live.length;
      head.needsUpdate = tail.needsUpdate = true;
    },
  };
}

// Tracks cut into the sand behind each rear wheel, kept in a ring.
function createRuts(root, air, max) {
  const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage), deep = new THREE.BufferAttribute(new Float32Array(max * 4), 1).setUsage(THREE.DynamicDrawUsage), uv = new Float32Array(max * 8), index = [];
  for (let i = 0; i < max; i++) { const k = i * 4; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); uv.set([0, i * .4, 1, i * .4, 0, (i + 1) * .4, 1, (i + 1) * .4], i * 8); }
  g.setAttribute("position", pos); g.setAttribute("deep", deep); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
  show(root, g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, uniforms: { ...air },
    vertexShader: "attribute float deep; varying float vDeep; varying vec2 vUv; varying vec3 vAt; void main(){ vDeep = deep; vUv = uv; vAt = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }",
    fragmentShader: "varying float vDeep; varying vec2 vUv; varying vec3 vAt; uniform sampler2D uNoise; void main(){ if (vAt.y < .02) discard; float e = smoothstep(0.,.2,vUv.x)*smoothstep(1.,.8,vUv.x), bars = .62+.38*smoothstep(.35,.6,abs(fract(vUv.y*3.2+abs(vUv.x-.5)*1.1)-.5)*2.); gl_FragColor = vec4(vec3(.085,.040,.018), vDeep*e*bars*(.55+.7*texture2D(uNoise, vAt.xz*.7).b)); }",
  }), 1);
  const last = new Map();
  let n = 0;
  return {
    clear() { deep.array.fill(0); deep.needsUpdate = true; last.clear(); n = 0; },
    lift(key) { last.delete(key); },
    mark(key, l, r, strength) {
      const p = last.get(key);
      if (p) {
        const gap = (p[0] - l.x) ** 2 + (p[2] - l.z) ** 2;
        if (gap < .3) return;
        if (gap < 30) { const k = n++ % max; pos.array.set([p[0], p[1], p[2], p[3], p[4], p[5], l.x, l.y, l.z, r.x, r.y, r.z], k * 12); deep.array.set([p[6], p[6], strength, strength], k * 4); pos.needsUpdate = deep.needsUpdate = true; }
      }
      last.set(key, [l.x, l.y, l.z, r.x, r.y, r.z, strength]);
    },
  };
}

// One jet: a white-hot throat, shock diamonds, then amber that tears apart.
const jet = () => new THREE.CylinderGeometry(1, 1, 1, 18, 18, true).translate(0, .5, 0).rotateX(Math.PI / 2);
export function createJets(body, air, at, geometry = jet()) {
  return at.map(([x, y, z], i) => {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...air, uPower: { value: 0 }, uPhase: { value: i * .37 } },
      vertexShader: `uniform float uTime, uPower, uPhase; uniform sampler2D uNoise; varying float vT; varying vec3 vN, vV; varying float vA;
        void main(){ float t = position.z, a = atan(position.y, position.x); vT = t; vA = a/6.2832; float n = texture2D(uNoise, vec2(a*.16+uPhase, t*.35-uTime*2.7)).r;
          float r = (.076+.055*sin(min(t*5.,3.1416)))*(1.-.86*smoothstep(.12,1.,t))*(1.+(n-.5)*1.7*t); vec3 p = vec3(normalize(position.xy)*r, t*(.35+2.2*uPower)*(.84+.32*n));
          p.xy += vec2(sin(uTime*33.+t*6.+uPhase*9.), cos(uTime*27.+t*5.))*.022*t; vec4 mv = modelViewMatrix*vec4(p, 1.); vV = normalize(-mv.xyz); vN = normalize(normalMatrix*vec3(position.xy, .15)); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uTime, uPower, uPhase; uniform sampler2D uNoise; varying float vT; varying vec3 vN, vV; varying float vA;
        void main(){ float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.3), n = texture2D(uNoise, vec2(vA*2.+uPhase, vT*.6-uTime*3.5)).g, diamond = .70+.75*pow(.5+.5*cos(vT*30.-uTime*2.), 5.)*(1.-vT);
          vec3 c = mix(vec3(1.35,1.10,.86)*9., vec3(2.3,.92,.16)*5., smoothstep(.02,.26,vT)); c = mix(c, vec3(1.9,.28,.02)*3.4, smoothstep(.26,.72,vT+(n-.5)*.35));
          gl_FragColor = vec4(c*rim*(1.-smoothstep(.55,1.,vT+(n-.5)*.45))*diamond*uPower, 1.); }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "Jet"; mesh.position.set(x, y, z - .06); mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.visible = false;
    body.add(mesh);
    return mesh;
  });
}

// Open fire for the braziers: crossed cards with rising noise.
export function createFires(root, air, list) {
  const g = quad(), at = new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4);
  g.setAttribute("aAt", at); g.instanceCount = list.length;
  const mesh = show(root, g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air },
    vertexShader: "attribute vec4 aAt; varying vec2 vUv; varying float vI; void main(){ vUv = position.xy; vI = float(gl_InstanceID); vec4 mv = viewMatrix*vec4(aAt.xyz+vec3(0.,aAt.w*.42,0.), 1.); mv.xy += position.xy*vec2(.8,1.25)*aAt.w; gl_Position = projectionMatrix*mv; }",
    fragmentShader: "varying vec2 vUv; varying float vI; uniform float uTime; uniform sampler2D uNoise; void main(){ float y = vUv.y+.5, n = texture2D(uNoise, vec2(vUv.x*.7+vI*.31, y*.45-uTime*.8)).r, m = texture2D(uNoise, vec2(vUv.x*1.9-vI*.2, y*.9-uTime*1.5)).g; float x = vUv.x+(n-.5)*.5*y, w = .30*sin(clamp(y*1.2+.12,0.,1.)*3.14)*(1.-y*.55)+.02; float a = smoothstep(w, w*.15, abs(x))*smoothstep(1., .25, y+m*.5)*smoothstep(0.,.08,y); gl_FragColor = vec4(mix(vec3(3.2,1.9,.75), vec3(2.6,.55,.06), smoothstep(.0,.7,y+abs(x)*2.))*a*2.4, 1.); }",
  }), 5);
  mesh.name = "Fire";
}

function createMotes(root, air, count) {
  const g = new THREE.BufferGeometry(), centre = { value: new THREE.Vector3() }, scale = { value: 900 };
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, Math.random), 3));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air, uCentre: centre, uScale: scale },
    vertexShader: `uniform vec3 uCentre; uniform float uTime, uScale; varying float vA; varying vec3 vRay;
      void main(){ vec3 box = vec3(32.,11.,40.), p = mod(position*box+vec3(uTime*1.6, sin(uTime*.4+position.x*40.)*.4, uTime*.6)-uCentre, box)-box*.5+uCentre; vec4 mv = viewMatrix*vec4(p, 1.); vRay = p-cameraPosition; float d = -mv.z;
        vA = smoothstep(1.2,3.,d)*smoothstep(21.,8.,d); gl_PointSize = clamp(uScale*(.005+.009*fract(position.x*91.))/max(d,.5), 1., 8.); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: "uniform vec3 uSun; varying float vA; varying vec3 vRay; void main(){ float r = length(gl_PointCoord-.5)*2., s = max(dot(normalize(vRay), uSun), 0.); gl_FragColor = vec4(vec3(1.,.64,.34)*(1.-smoothstep(.2,1.,r))*vA*(.04+.9*pow(s,5.)), 1.); }",
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 5;
  root.add(mesh);
  return { move(v, h) { centre.value.copy(v); scale.value = h; } };
}

export function createEffects(root, air, { high = true, calm = false } = {}) {
  const parts = { clouds: createClouds(root, air, calm ? 100 : high ? 560 : 200), sparks: createStreaks(root, air, high ? 220 : 110, true), drops: createStreaks(root, air, calm ? 80 : high ? 420 : 160, false), ruts: createRuts(root, air, high ? 1100 : 500) };
  return { ...parts, motes: createMotes(root, air, calm ? 50 : high ? 380 : 140), clear() { for (const p of Object.values(parts)) p.clear(); } };
}

// Without a live shadow map each car still throws its long evening shadow: the
// footprint swept along the ground away from the sun, cabin over deck.
export function createSweep() {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: { uCast: { value: new THREE.Vector3(0, 0, .6) } },
    vertexShader: "varying vec2 v; void main(){ v = position.xz; vec4 p = modelViewMatrix*vec4(position, 1.); p.xyz *= .985; gl_Position = projectionMatrix*p; }",
    fragmentShader: `varying vec2 v; uniform vec3 uCast;
      float box(vec2 p, vec2 b){ vec2 d = abs(p)-b; return length(max(d, 0.))+min(max(d.x, d.y), 0.); }
      void main(){ float a = 0.;
        for (int i = 0; i < 9; i++) { float k = float(i)/8., top = step(.55, k); float d = box(v-uCast.xy*k-vec2(0., .35*top), mix(vec2(1., 2.25), vec2(.74, 1.15), top)); a = max(a, 1.-smoothstep(-.10-.10*k, .06+.22*k, d)); }
        gl_FragColor = vec4(.045, .022, .016, a*uCast.z); }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 13).rotateX(-Math.PI / 2), material);
  mesh.name = "Swept shadow"; mesh.renderOrder = 1; mesh.frustumCulled = false; mesh.position.y = .05;
  return mesh;
}
