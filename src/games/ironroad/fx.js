// Dust, tyre smoke, sparks, nitro flame, skid marks, motes and stack plumes.
// Purely visual: Math.random never feeds back into the race.
import * as THREE from "three";
import { HAZE } from "./air.js";
import { BURNERS } from "./vehicle-mesh.js";

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

function createPuffs(root, air, max) {
  const g = quad(), place = new Float32Array(max * 4), look = new Float32Array(max * 4), tone = new Float32Array(max * 4);
  const a = new THREE.InstancedBufferAttribute(place, 4), b = new THREE.InstancedBufferAttribute(look, 4), c = new THREE.InstancedBufferAttribute(tone, 4);
  for (const [name, buffer] of [["aPlace", a], ["aLook", b], ["aTone", c]]) g.setAttribute(name, buffer.setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...air },
    vertexShader: /* glsl */ `attribute vec4 aPlace, aLook, aTone; varying vec2 vUv; varying vec4 vLook; varying vec3 vTone, vWorld; varying float vNear, vOff;
      void main(){ vUv = position.xy; vLook = aLook; vTone = aTone.rgb;
        float c = cos(aLook.y), s = sin(aLook.y); vec2 p = mat2(c, s, -s, c)*position.xy*aPlace.w;
        vec4 mv = viewMatrix*vec4(aPlace.xyz, 1.); vNear = smoothstep(.8, 3.6, -mv.z); mv.xy += p;
        // Height over the deck, so a puff thins out before the road can slice it.
        vOff = (aPlace.y + p.x*viewMatrix[1][0] + p.y*viewMatrix[1][1] - aTone.w)/min(.9, .15 + aPlace.w*.3);
        vWorld = aPlace.xyz; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec4 vLook; varying vec3 vTone, vWorld; varying float vNear, vOff; ${HAZE}
      void main(){ float r = length(vUv)*2.; if (r > 1.) discard;
        vec4 n = texture2D(uNoise, vUv*.42 + vLook.zw), f = texture2D(uNoise, vUv*1.1 - vLook.wz);
        float body = smoothstep(1., .12, r + (n.r-.5)*.95) * (.45 + .8*n.a) * (.7+.5*f.b);
        float alpha = clamp(body*vLook.x, 0., 1.)*vNear*smoothstep(0., 1., vOff);
        vec3 ray = vWorld - cameraPosition; float len = length(ray); ray /= len;
        float through = pow(max(dot(ray, uSun), 0.), 5.);
        float top = .72 + .5*clamp(vUv.y + (n.g-.5)*1.1 + .25, 0., 1.);
        vec3 col = vTone*(vec3(.62,.52,.44)*top + vec3(1.25,.74,.38)*(.30*top + through*1.5*(1.-alpha*.55)));
        gl_FragColor = vec4(mix(col, hazeLight(ray), hazeAmount(cameraPosition, ray, len)), alpha); }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  root.add(mesh);
  const live = [];
  return {
    clear() { live.length = 0; g.instanceCount = 0; },
    add(o) { if (live.length >= max) live.shift(); live.push({ age: 0, drag: 1.6, grow: 2.4, rise: .5, turn: Math.random() * 6.3, roll: (Math.random() - .5) * 1.2, su: Math.random(), sv: Math.random(), floor: o.y - .15, ...o }); },
    update(dt, camera) {
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i];
        q.age += dt;
        if (q.age >= q.life) { live.splice(i, 1); continue; }
        const k = Math.exp(-q.drag * dt);
        q.vx *= k; q.vy = q.vy * k + q.rise * dt; q.vz *= k;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        q.size += q.grow * dt; q.turn += q.roll * dt;
        q.depth = (q.x - camera.x) ** 2 + (q.y - camera.y) ** 2 + (q.z - camera.z) ** 2;
      }
      live.sort((m, n) => n.depth - m.depth);
      live.forEach((q, i) => {
        const t = q.age / q.life, fade = Math.min(1, t * 7) * (1 - t) ** 1.35;
        place.set([q.x, q.y, q.z, q.size], i * 4);
        look.set([q.alpha * fade, q.turn, q.su, q.sv], i * 4);
        tone.set(q.tone, i * 4);
        tone[i * 4 + 3] = q.floor;
      });
      g.instanceCount = live.length;
      a.needsUpdate = b.needsUpdate = c.needsUpdate = true;
    },
  };
}

function createSparks(root, max) {
  const g = quad(), head = new Float32Array(max * 4), tail = new Float32Array(max * 4);
  const a = new THREE.InstancedBufferAttribute(head, 4), b = new THREE.InstancedBufferAttribute(tail, 4);
  g.setAttribute("aHead", a.setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aTail", b.setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 aHead, aTail; varying float vHeat, vU; varying vec2 vP;
      void main(){ vec4 h = viewMatrix*vec4(aHead.xyz,1.), t = viewMatrix*vec4(aTail.xyz,1.); vec2 dir = h.xy/-h.z - t.xy/-t.z; float l = length(dir); dir = l > 1e-5 ? dir/l : vec2(0.,1.);
        vec4 p = mix(t, h, position.y+.5); p.xy += vec2(-dir.y, dir.x)*position.x*aHead.w*max(1., -p.z*.10); vHeat = aTail.w; vP = position.xy; vU = position.y+.5; gl_Position = projectionMatrix*p; }`,
    fragmentShader: "varying float vHeat, vU; varying vec2 vP; void main(){ float e = smoothstep(.5,.05,abs(vP.x))*smoothstep(0.,.6,vU); gl_FragColor = vec4(mix(vec3(1.,.16,.02), vec3(1.,.78,.42), vHeat)*e*vHeat*14., 1.); }",
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  root.add(mesh);
  const live = [];
  return {
    clear() { live.length = 0; g.instanceCount = 0; },
    add(o) { if (live.length >= max) live.shift(); live.push({ age: 0, floor: -1e4, ...o }); },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i];
        q.age += dt;
        if (q.age > q.life) { live.splice(i, 1); continue; }
        q.vy -= 16 * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
        if (q.y < q.floor) { q.y = q.floor; q.vy = Math.abs(q.vy) * .45; }
        const s = .022;
        head.set([q.x, q.y, q.z, .020], i * 4);
        tail.set([q.x - q.vx * s, q.y - q.vy * s, q.z - q.vz * s, 1 - q.age / q.life], i * 4);
      }
      live.forEach((q, i) => {
        const s = .022;
        head.set([q.x, q.y, q.z, .020], i * 4);
        tail.set([q.x - q.vx * s, q.y - q.vy * s, q.z - q.vz * s, 1 - q.age / q.life], i * 4);
      });
      g.instanceCount = live.length;
      a.needsUpdate = b.needsUpdate = true;
    },
  };
}

// Tread left on the deck: two ring buffers of soft-edged quads.
function createSkids(root, air, max) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(max * 12), dark = new Float32Array(max * 4), across = new Float32Array(max * 4), index = [];
  for (let i = 0; i < max; i++) { const k = i * 4; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); across.set([0, 1, 0, 1], k); }
  const a = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), b = new THREE.BufferAttribute(dark, 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", a); g.setAttribute("dark", b); g.setAttribute("across", new THREE.BufferAttribute(across, 1)); g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { ...air }, side: THREE.DoubleSide,
    vertexShader: "attribute float dark, across; varying float vDark, vAcross; varying vec3 vW; void main(){ vDark=dark; vAcross=across; vW=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying float vDark, vAcross; varying vec3 vW; uniform sampler2D uNoise; void main(){ float e = smoothstep(0.,.16,vAcross)*smoothstep(1.,.84,vAcross); float ribs = .72+.28*step(.3,fract(vAcross*4.)); float n = texture2D(uNoise, vW.xz*.7).b; gl_FragColor = vec4(vec3(.012,.010,.009), vDark*e*ribs*(.45+.8*n)); }",
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  root.add(mesh);
  const last = [null, null];
  let n = 0;
  return {
    clear() { dark.fill(0); b.needsUpdate = true; last[0] = last[1] = null; n = 0; },
    lift(i) { last[i] = null; },
    mark(i, l, r, strength) {
      const prev = last[i];
      if (prev) {
        if ((prev[0] - l.x) ** 2 + (prev[2] - l.z) ** 2 < .16) return;
        const k = n % max;
        pos.set([prev[0], prev[1], prev[2], prev[3], prev[4], prev[5], l.x, l.y, l.z, r.x, r.y, r.z], k * 12);
        dark.set([prev[6], prev[6], strength, strength], k * 4);
        n++;
        a.needsUpdate = b.needsUpdate = true;
      }
      last[i] = [l.x, l.y, l.z, r.x, r.y, r.z, strength];
    },
  };
}

export function createFlame(air, small = false) {
  const g = new THREE.CylinderGeometry(1, .72, 1, 18, 14, true).translate(0, .5, 0).rotateX(Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { ...air, uPower: { value: 0 }, uShift: { value: Math.random() } },
    vertexShader: `uniform float uTime, uPower; uniform sampler2D uNoise; varying float vT; varying vec3 vN, vV; varying vec2 vA;
      void main(){ float t = position.z; vT = t; float a = atan(position.y, position.x); vA = vec2(a/6.2832, t);
        float n = texture2D(uNoise, vec2(a*.16, t*.35 - uTime*2.6)).r;
        float r = mix(.125, .014, smoothstep(.0,1.,t))*(1.+.9*sin(min(t*7.,3.14))*.35)*(1.+(n-.5)*1.5*t);
        vec3 p = vec3(normalize(position.xy)*r, t*mix(.4, ${small ? "0.7" : "3.1"}, uPower)*(.88+.24*n));
        p.x += sin(uTime*31.+t*5.)*.02*t; vec4 mv = modelViewMatrix*vec4(p,1.); vV = normalize(-mv.xyz); vN = normalize(normalMatrix*vec3(position.xy, .1)); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime, uPower; uniform sampler2D uNoise; varying float vT; varying vec3 vN, vV; varying vec2 vA;
      void main(){ float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.4); float n = texture2D(uNoise, vec2(vA.x*2., vT*.6 - uTime*3.4)).g;
        float shock = .72+.5*pow(.5+.5*cos(vT*34. - uTime*3.), 4.)*(1.-vT);
        vec3 blue = vec3(.06,.24,1.5)*3.4, amber = vec3(2.1,.40,.035)*4.2, core = vec3(1.35,1.15,1.7)*7.;
        vec3 c = mix(core, blue, smoothstep(.0,.16,vT)); c = mix(c, amber, smoothstep(.16,.46,vT+(n-.5)*.35));
        float a = rim*(1.-smoothstep(.55,1.,vT+(n-.5)*.4))*shock*uPower; gl_FragColor = vec4(c*a, 1.); }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.visible = false;
  return mesh;
}
export function addBurners(body, air) {
  return BURNERS.map(([x, y, z]) => { const f = createFlame(air); f.position.set(x, y, z - .10); body.add(f); return f; });
}

function createMotes(root, air, count) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = Math.random();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const centre = { value: new THREE.Vector3() }, scale = { value: 900 };
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air, uCentre: centre, uScale: scale },
    vertexShader: `uniform vec3 uCentre; uniform float uTime, uScale; varying float vA; varying vec3 vRay;
      void main(){ vec3 box = vec3(30.,11.,38.); vec3 drift = vec3(uTime*.9, sin(uTime*.4+position.x*40.)*.4, uTime*.5);
        vec3 p = mod(position*box + drift - uCentre, box) - box*.5 + uCentre; vec4 mv = viewMatrix*vec4(p,1.);
        vRay = p - cameraPosition; float d = -mv.z; vA = smoothstep(1.2,3.,d)*smoothstep(20.,8.,d); gl_PointSize = clamp(uScale*(.006+.010*fract(position.x*91.))/max(d,.5), 1., 9.); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: "uniform vec3 uSun; varying float vA; varying vec3 vRay; void main(){ float r = length(gl_PointCoord-.5)*2.; float s = max(dot(normalize(vRay),uSun),0.); gl_FragColor = vec4(vec3(1.,.66,.36)*(1.-smoothstep(.2,1.,r))*vA*(.05+.9*pow(s,5.)), 1.); }",
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  root.add(mesh);
  return { move(v, h) { centre.value.copy(v); scale.value = h; } };
}

// Smoke columns and gas flares over the refinery, animated in the shader.
function createStacks(root, air, { plumes = [], flares = [] } = {}) {
  if (plumes.length) {
    const g = quad(), n = 13, at = [], seed = [];
    for (const p of plumes) for (let i = 0; i < n; i++) { at.push(p.x, p.y, p.z); seed.push(i / n, Math.random()); }
    g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(seed), 2));
    g.instanceCount = plumes.length * n;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...air },
      vertexShader: `attribute vec3 aAt; attribute vec2 aSeed; uniform float uTime; varying vec2 vUv; varying float vT, vS; varying vec3 vWorld;
        void main(){ float t = fract(aSeed.x + uTime*.022); vT = t; vS = aSeed.y; vUv = position.xy; vec3 p = aAt + vec3(150.*t*t + 24.*t, 74.*sqrt(t), 46.*t); vWorld = p; vec4 mv = viewMatrix*vec4(p,1.);
          float a = aSeed.y*6.28 + t; mv.xy += mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*(10. + 86.*t); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vUv; varying float vT, vS; varying vec3 vWorld; ${HAZE}
        void main(){ float r = length(vUv)*2.; vec4 n = texture2D(uNoise, vUv*.5+vS), f = texture2D(uNoise, vUv*1.3-vS); float a = smoothstep(1.,.15,r+(n.r-.5)*1.0)*(.4+.8*n.a)*(.6+.6*f.g)*smoothstep(0.,.05,vT)*(1.-vT)*.55;
          vec3 ray = vWorld-cameraPosition; float len = length(ray); ray /= len; vec3 c = mix(vec3(.10,.075,.06), vec3(.62,.36,.19), clamp(vUv.y+n.g*.8,0.,1.)*.6+.6*pow(max(dot(ray,uSun),0.),6.));
          gl_FragColor = vec4(mix(c, hazeLight(ray), hazeAmount(cameraPosition, ray, len)*.9), a); }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 1;
    root.add(mesh);
  }
  if (flares.length) {
    const g = quad();
    g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(flares.flatMap(p => [p.x, p.y, p.z])), 3));
    g.instanceCount = flares.length;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air },
      vertexShader: "attribute vec3 aAt; varying vec2 vUv; varying float vI; void main(){ vUv = position.xy; vI = float(gl_InstanceID); vec4 mv = viewMatrix*vec4(aAt+vec3(3.,7.,0.),1.); mv.xy += position.xy*vec2(20.,34.); gl_Position = projectionMatrix*mv; }",
      fragmentShader: "varying vec2 vUv; varying float vI; uniform float uTime; uniform sampler2D uNoise; void main(){ float n = texture2D(uNoise, vec2(vUv.x*.6+vI*.3, vUv.y*.5-uTime*.75)).r; vec2 p = vUv; p.x += (n-.5)*.34*(p.y+.5) - .10*(p.y+.5); float y = p.y+.5; float w = .13*sin(clamp(y*1.15,0.,1.)*3.14)+.02; float a = smoothstep(w,w*.1,abs(p.x))*smoothstep(1.,.35,y+n*.3)*smoothstep(0.,.05,y); gl_FragColor = vec4(mix(vec3(2.6,1.5,.6),vec3(2.2,.5,.08),y)*a*3., 1.); }",
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 4;
    root.add(mesh);
  }
}

export function createEffects(root, air, { high = true, calm = false, stacks } = {}) {
  const puffs = createPuffs(root, air, calm ? 90 : high ? 380 : 170), sparks = createSparks(root, high ? 220 : 110), skids = createSkids(root, air, 900);
  const motes = createMotes(root, air, calm ? 60 : high ? 420 : 160);
  createStacks(root, air, stacks);
  return { puffs, sparks, skids, motes, clear() { puffs.clear(); sparks.clear(); skids.clear(); } };
}
