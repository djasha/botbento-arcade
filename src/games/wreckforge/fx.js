// Dust, fire, sparks and loose rubble. Purely cosmetic: nothing here feeds the score.
import * as T from "three";
import { HAZE, SUN, fbm } from "./assets.js";

const FLOOR = 32;
let atlasData = null;
// Four cloud puffs: packed normal in rg, density in b, erosion threshold in a.
export function cloudAtlas() {
  if (!atlasData) {
    const n = 256, size = n * 2, density = new Float32Array(size * size), data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const tile = (x >= n ? 1 : 0) + (y >= n ? 2 : 0), u = (x % n) / n, v = (y % n) / n, r = Math.hypot(u - .5, v - .5) * 2;
      const billow = 1 - Math.abs(fbm(u, v, 4, 20 + tile * 9, 6) * 2 - 1), soft = fbm(u, v, 4, 60 + tile * 9, 5);
      density[y * size + x] = Math.max(0, Math.min(1, Math.max(0, 1 - r * r) ** .8 * (.06 + billow * 1.3 + soft * .8) - .3));
    }
    for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
      const g = (a, b) => density[Math.max(0, Math.min(size - 1, b)) * size + Math.max(0, Math.min(size - 1, a))], tile = (x >= n ? 1 : 0) + (y >= n ? 2 : 0);
      const u = (x % n) / n, v = (y % n) / n, dx = (g(x - 3, y) - g(x + 3, y)) * 5.5 + (u - .5) * 1.7, dy = (g(x, y - 3) - g(x, y + 3)) * 5.5 + (v - .5) * 1.7, l = Math.hypot(dx, dy, 1);
      data[o] = 127 + 127 * dx / l; data[o + 1] = 127 + 127 * dy / l; data[o + 2] = 255 * g(x, y); data[o + 3] = 255 * fbm(u, v, 6, 90 + tile * 5, 4);
    }
    atlasData = { data, size };
  }
  return atlasData;
}
export function installCloudAtlas(data) { atlasData = data; }
function atlas() {
  cloudAtlas();
  const t = new T.DataTexture(atlasData.data, atlasData.size, atlasData.size);
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export function createEffects(root, shared, materials, low) {
  let seed = 99;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const spread = (a) => (rnd() - .5) * 2 * a;

  // ---- clouds ---------------------------------------------------------------
  const CLOUDS = low ? 220 : 900, clouds = [];
  const quad = new T.InstancedBufferGeometry();
  quad.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const spot = new T.InstancedBufferAttribute(new Float32Array(CLOUDS * 4), 4), look = new T.InstancedBufferAttribute(new Float32Array(CLOUDS * 4), 4), tone = new T.InstancedBufferAttribute(new Float32Array(CLOUDS * 4), 4);
  for (const [name, a] of [["aSpot", spot], ["aLook", look], ["aTone", tone]]) { a.setUsage(T.DynamicDrawUsage); quad.setAttribute(name, a); }
  const cloudMaterial = new T.ShaderMaterial({
    uniforms: { ...shared, uFocus: { value: new T.Vector3(0, 0, 99) }, uAtlas: { value: atlas() }, uSun: { value: SUN.clone() } },
    transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      attribute vec4 aSpot, aLook, aTone; varying vec2 vTile, vQuad; varying vec4 vLook, vTone; varying vec3 vWorld, vRight, vUp; varying float vSize;
      void main(){
        float c=cos(aLook.z), s=sin(aLook.z); vec2 q=position.xy; vQuad=q;
        float uneven=.3*sin(aLook.w*2.1+aTone.r*9.+floor(aTone.g*40.));
        q*=vec2(1.+uneven,1.-uneven);                      // No two puffs share an outline.
        vec2 r=vec2(q.x*c-q.y*s, q.x*s+q.y*c)*aSpot.w;
        vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        vRight=right*c+up*s; vUp=up*c-right*s;
        vWorld=aSpot.xyz+right*r.x+up*r.y;
        float t=floor(aLook.w+.5); vTile=(position.xy*.5+.5+vec2(mod(t,2.),floor(t/2.)))*.5;
        vLook=aLook; vTone=aTone; vSize=aSpot.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas; uniform vec3 uSun, uFocus; varying vec2 vTile, vQuad; varying vec4 vLook, vTone; varying vec3 vWorld, vRight, vUp; varying float vSize;
      ${HAZE}
      void main(){
        vec4 a=texture2D(uAtlas,vTile);
        // Dust starts torn and thins out; fire starts solid.
        float torn=step(vTone.a,.2), edge=(vLook.y*.75+.3*torn)*a.a+(cloudy(vQuad*mix(7.,3.6,torn)+vLook.w*9.+vTone.rg*31.)-.5)*mix(.16,.62,torn), den=smoothstep(edge, edge+mix(.3,.5,torn), a.b)*smoothstep(1.,.8,length(vQuad));
        vec3 ray=vWorld-cameraPosition; float far=length(ray); ray/=far;
        float alpha=den*vLook.x*smoothstep(-.1,1.3,vWorld.y)*smoothstep(3.+vSize*.7,9.+vSize*2.4,far);
        // Thin the dust along the line of sight to the rig so the driver can always see it.
        vec3 toRig=uFocus-cameraPosition; float reach=length(toRig), along=dot(ray,toRig/reach);
        alpha*=1.-.86*step(vTone.a,.2)*smoothstep(.93,.985,along)*smoothstep(reach+7.,reach,far);
        if(alpha<.004) discard;
        vec2 nn=a.rg*2.-1.; vec3 n=normalize(vRight*nn.x+vUp*nn.y-ray*sqrt(max(.05,1.-dot(nn,nn))));
        float wrap=clamp(dot(n,uSun)*.62+.38,0.,1.), back=pow(max(dot(ray,uGlow),0.),4.);
        vec3 light=vec3(3.0,1.86,1.02)*wrap*wrap*1.15+mix(vec3(.16,.17,.25),vec3(.34,.36,.48),n.y*.5+.5)+uWarm*back*(1.-den)*.8;
        vec3 col=vTone.rgb*light*.58*mix(1.1,.72,den*a.a);
        col=mix(col,hazeColor(ray),hazeAmount(far,vWorld.y));
        // Blackbody core: white-hot where dense and young, sooty at the rim.
        float heat=clamp(vTone.a*(a.b*1.35+a.a*.35)-.18,0.,1.6);
        float fold=.42+.95*smoothstep(.25,.85,a.b*.6+a.a*.5);   // Soot folds keep a fireball from going flat.
        vec3 fire=(vec3(3.5,.52,.035)*heat*heat*1.25+vec3(2.7,1.25,.32)*pow(heat,6.)*.30)*fold;
        gl_FragColor=vec4(col*alpha*(1.-min(1.,heat))+fire*alpha,alpha*(1.-.35*min(1.,heat)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const cloudMesh = new T.Mesh(quad, cloudMaterial);
  cloudMesh.frustumCulled = false; cloudMesh.renderOrder = 5;

  // kind: 0 dust, 1 fire, 2 smoke
  function puff(x, y, z, vx, vy, vz, size, grow, life, alpha, r, g, b, heat = 0, drag = 1.4, rise = 0) {
    if (clouds.length >= CLOUDS) {
      // Replace the most faded cloud rather than dropping new action.
      let old = 0;
      for (let i = 0; i < clouds.length; i += 3) if (clouds[i].age / clouds[i].life > clouds[old].age / clouds[old].life) old = i;
      clouds.splice(old, 1);
    }
    clouds.push({ x, y, z, vx, vy, vz, size, grow, life, alpha, r: r * (.93 + rnd() * .14), g: g * (.93 + rnd() * .14), b, heat, drag, rise, age: 0, rot: rnd() * 6.28, spin: spread(.35), tile: Math.floor(rnd() * 4), far: 0 });
  }
  const DUST = { concrete: [.62, .57, .5], brick: [.60, .40, .29], steel: [.46, .41, .36], earth: [.58, .46, .34], soot: [.075, .068, .066] };
  function dust(x, y, z, power, kind = "concrete", n = 1) {
    const [r, g, b] = DUST[kind];
    for (let i = 0; i < n; i++) {
      const s = power * (.7 + rnd() * .7);
      puff(x + spread(power * .5), Math.max(.4, y + spread(power * .3)), z + spread(power * .5), spread(power * 1.1), rnd() * power * .55, spread(power * 1.1), s, s * (.65 + rnd() * .5), 2.2 + rnd() * 2.6, .5 + rnd() * .3, r, g, b, 0, 1.5, .25);
    }
  }
  function fireball(x, y, z, r) {
    const n = Math.round((low ? 7 : 13) * (r > 6 ? 2.1 : 1));
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, e = rnd(), v = r * (1.1 + rnd() * 1.5), h = Math.sqrt(1 - e * e);
      puff(x + Math.cos(a) * h * r * .22, Math.max(.6, y + e * r * .2), z + Math.sin(a) * h * r * .22, Math.cos(a) * h * v, e * v * 1.1 + 1.5, Math.sin(a) * h * v, r * (.26 + rnd() * .22), r * .75, .55 + rnd() * .6 + r * .035, .95, .10, .085, .08, 1.25 + rnd() * .45, 3.4, 3.2);
    }
    for (let i = 0; i < n * .8; i++) puff(x + spread(r * .4), y + rnd() * r * .5, z + spread(r * .4), spread(r * .55), r * (.35 + rnd() * .5), spread(r * .55), r * (.35 + rnd() * .3), r * .5, 2 + rnd() * 2 + r * .16, .62, ...DUST.soot, .35, 1.2, 1.7);
  }

  // ---- sparks and embers ------------------------------------------------------
  const SPARKS = low ? 260 : 1300, sparks = [];
  const streak = new T.InstancedBufferGeometry();
  streak.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); streak.setIndex([0, 1, 2, 0, 2, 3]);
  const sPos = new T.InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4), sVel = new T.InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4);
  sPos.setUsage(T.DynamicDrawUsage); sVel.setUsage(T.DynamicDrawUsage); streak.setAttribute("aPos", sPos); streak.setAttribute("aVel", sVel);
  const sparkMesh = new T.Mesh(streak, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: "attribute vec4 aPos,aVel; varying float vHeat; varying vec2 vQ; void main(){ vec3 tail=aPos.xyz-aVel.xyz*.028; vec4 a=viewMatrix*vec4(aPos.xyz,1.), b=viewMatrix*vec4(tail,1.); vec2 d=a.xy-b.xy; d=length(d)>1e-4?normalize(d):vec2(0.,1.); vec4 p=mix(b,a,position.y); p.xy+=vec2(-d.y,d.x)*position.x*aPos.w+d*(position.y-.5)*aPos.w*2.; vHeat=aVel.w; vQ=position.xy; gl_Position=projectionMatrix*p; }",
    fragmentShader: "varying float vHeat; varying vec2 vQ; void main(){ float a=(1.-vQ.x*vQ.x)*smoothstep(0.,.5,vQ.y); gl_FragColor=vec4(mix(vec3(1.,.16,.02),vec3(1.,.72,.34),vHeat)*vHeat*7.*a,1.); }",
  }));
  sparkMesh.frustumCulled = false; sparkMesh.renderOrder = 6;
  function spark(x, y, z, n, speed, life = 1, size = .035, up = 1) {
    for (let i = 0; i < n * (low ? .4 : 1); i++) {
      if (sparks.length >= SPARKS) sparks.shift();
      const a = rnd() * 6.28, e = rnd() * 1.1 - .1, v = speed * (.3 + rnd());
      sparks.push({ x, y, z, vx: Math.cos(a) * v, vy: e * v * up + 1, vz: Math.sin(a) * v, life: life * (.4 + rnd() * .9), age: 0, size: size * (.6 + rnd()), g: 9 });
    }
  }
  function ember(x, y, z, n, r) {
    for (let i = 0; i < n * (low ? .3 : 1); i++) { if (sparks.length >= SPARKS) break; sparks.push({ x: x + spread(r), y: y + rnd() * r, z: z + spread(r), vx: spread(2.4), vy: 2 + rnd() * 5, vz: spread(2.4), life: 1.5 + rnd() * 3, age: 0, size: .03 + rnd() * .035, g: -.6 }); }
  }

  // ---- rubble chunks -----------------------------------------------------------
  const CHUNKS = low ? 90 : 520, kinds = {};
  const rock = (n) => {
    const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position, map = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
      if (!map.has(key)) map.set(key, .62 + rnd() * .52);
      const k = map.get(key); p.setXYZ(i, p.getX(i) * k * (1 + n * .12), p.getY(i) * k * .7, p.getZ(i) * k * .86);
    }
    g.computeVertexNormals();
    return dressed(g);
  };
  const dressed = (g) => {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal, uv = new Float32Array(p.count * 2), c = new Float32Array(p.count * 3).fill(1);
    for (let i = 0; i < p.count; i++) { const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i)); uv[i * 2] = x > y && x > z ? p.getZ(i) : p.getX(i); uv[i * 2 + 1] = y >= x && y >= z ? p.getZ(i) : p.getY(i); }
    q.setAttribute("uv", new T.BufferAttribute(uv, 2)); q.setAttribute("color", new T.BufferAttribute(c, 3));
    return q;
  };
  for (const [name, geometry, material, count] of [
    ["concrete", rock(0), materials.fracture, CHUNKS], ["slab", rock(2), materials.concrete, CHUNKS >> 1],
    ["brick", dressed(new T.BoxGeometry(1.7, .55, .8)), materials.brick, CHUNKS], ["masonry", rock(1), materials.brick, CHUNKS >> 1],
    ["steel", dressed(new T.BoxGeometry(.16, 2.6, .16)), materials.steel, CHUNKS >> 1], ["sheet", dressed(new T.BoxGeometry(1.6, .04, 1)), materials.sheet, CHUNKS >> 2],
  ]) {
    geometry.setAttribute("aShift", new T.InstancedBufferAttribute(Float32Array.from({ length: count * 2 }, rnd), 2));
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.count = 0; mesh.castShadow = !low; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.name = "Debris " + name;
    kinds[name] = { mesh, list: [], next: 0, count };
    root.add(mesh);
  }
  function chunk(kind, x, y, z, vx, vy, vz, size) {
    const k = kinds[kind], q = new T.Quaternion(spread(1), spread(1), spread(1), spread(1)).normalize();
    const c = { x, y, z, vx, vy, vz, size, sy: size * (.7 + rnd() * .6), q, ax: spread(9), ay: spread(9), az: spread(9), still: false, dirty: true, bounce: 0 };
    if (k.list.length < k.count) k.list.push(c); else { k.list[k.next] = c; k.next = (k.next + 1) % k.count; }
  }
  function scatter(set, x, y, z, vx, vy, vz, n, size, kick) {
    for (let i = 0; i < (low ? Math.ceil(n / 3) : n); i++) {
      const kind = set[Math.floor(rnd() * set.length)], s = size * (.35 + rnd() * rnd() * 1.5);
      chunk(kind, x + spread(1.5), Math.max(.2, y + spread(1)), z + spread(1.5), vx + spread(kick), vy + rnd() * kick, vz + spread(kick), kind === "brick" ? .11 + rnd() * .1 : kind === "steel" ? .4 + rnd() * .6 : s);
    }
  }

  // ---- lights for blasts --------------------------------------------------------
  const lamps = Array.from({ length: low ? 1 : 2 }, () => { const l = new T.PointLight(0xff8a3a, 0, 70, 1.6); root.add(l); return { l, power: 0, fade: 1 }; });
  function flash(x, y, z, power, fade = 5) {
    let pick = lamps[0];
    for (const l of lamps) if (l.power < pick.power) pick = l;
    pick.l.position.set(x, y, z); pick.power = power; pick.fade = fade;
  }
  root.add(cloudMesh, sparkMesh);

  const m = new T.Matrix4(), v = new T.Vector3(), s3 = new T.Vector3(), dq = new T.Quaternion();
  function update(dt, camera, ground) {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    let kept = 0;
    for (const c of clouds) {
      c.age += dt;
      if (c.age >= c.life || c.z > cz + 14) continue;
      const k = Math.exp(-c.drag * dt);
      c.vx *= k; c.vz *= k; c.vy = c.vy * k + c.rise * dt;
      c.x += (c.vx + .55) * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      c.size += c.grow * dt * (1.4 - c.age / c.life); c.rot += c.spin * dt; c.heat *= Math.exp(-dt * 2.1);
      if (c.y < c.size * .22) c.y = c.size * .22;
      c.far = (c.x - cx) ** 2 + (c.y - cy) ** 2 + (c.z - cz) ** 2;
      clouds[kept++] = c;
    }
    clouds.length = kept;
    clouds.sort((a, b) => b.far - a.far);
    clouds.forEach((c, i) => {
      const t = c.age / c.life, fade = Math.min(1, c.age * 9) * (1 - t) ** 1.25;
      spot.setXYZW(i, c.x, c.y, c.z, c.size); look.setXYZW(i, c.alpha * fade, t, c.rot, c.tile); tone.setXYZW(i, c.r, c.g, c.b, c.heat);
    });
    quad.instanceCount = kept; spot.needsUpdate = look.needsUpdate = tone.needsUpdate = true;

    kept = 0;
    for (const p of sparks) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < .05 && p.vy < 0) { p.y = .05; p.vy *= -.4; p.vx *= .6; p.vz *= .6; }
      const h = 1 - p.age / p.life;
      sPos.setXYZW(kept, p.x, p.y, p.z, p.size); sVel.setXYZW(kept, p.vx, p.vy, p.vz, h * (p.g < 0 ? .5 + .5 * Math.sin(p.age * 14 + p.x * 9) : 1));
      sparks[kept++] = p;
    }
    sparks.length = kept; streak.instanceCount = kept; sPos.needsUpdate = sVel.needsUpdate = true;

    for (const name in kinds) {
      const k = kinds[name];
      let changed = false;
      for (let i = 0; i < k.list.length; i++) {
        const c = k.list[i];
        if (c.z > cloudMaterial.uniforms.uFocus.value.z + 24) {
          const last = k.list.pop();
          if (last !== c) { k.list[i--] = last; last.dirty = true; }
          k.next = 0;
          continue;
        }
        if (!c.still) {
          c.vy -= 13 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
          if (Math.abs(c.x) > FLOOR) { c.x = Math.sign(c.x) * FLOOR; c.vx *= -.4; }
          dq.set(c.ax * dt * .5, c.ay * dt * .5, c.az * dt * .5, 1); c.q.premultiply(dq).normalize();
          const g = ground(c.x, c.z) + c.size * (name === "steel" ? .1 : .4);
          if (c.y < g) {
            c.y = g; c.bounce++;
            if (c.vy < -3 && c.size > .3 && rnd() < .25) dust(c.x, g, c.z, .7 + c.size, name === "brick" || name === "masonry" ? "brick" : "concrete");
            c.vy = c.vy < -1.2 ? -c.vy * .3 : 0; c.vx *= .66; c.vz *= .66; c.ax *= .6; c.ay *= .6; c.az *= .6;
            if (c.bounce > 9 || (c.bounce > 2 && c.vx * c.vx + c.vz * c.vz < .2)) { c.still = true; if (name === "steel") c.q.setFromAxisAngle(v.set(Math.cos(c.x * 9), 0, Math.sin(c.x * 9)), Math.PI / 2); }
          }
        } else if (!c.dirty) continue;
        c.dirty = !c.still; changed = true;
        k.mesh.setMatrixAt(i, m.compose(v.set(c.x, c.y, c.z), c.q, s3.set(c.size, c.sy, c.size)));
      }
      k.mesh.count = k.list.length;
      if (changed) k.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const l of lamps) { l.power *= Math.exp(-l.fade * dt); l.l.intensity = l.power < 1 ? 0 : l.power; }
  }
  // The plow throws loose chunks aside.
  function shove(x, z, speed) {
    for (const name in kinds) for (const c of kinds[name].list) {
      if (!c.still || Math.abs(c.z - z) > 1.6 || Math.abs(c.x - x) > 2.3) continue;
      const side = c.x >= x ? 1 : -1;
      c.still = false; c.bounce = 1; c.vx = side * (2.5 + rnd() * 3); c.vy = 1.5 + rnd() * 2; c.vz = -speed * (.4 + rnd() * .5); c.ax = spread(8); c.az = spread(8);
    }
  }
  function clear() { clouds.length = sparks.length = 0; seed = 99; for (const n in kinds) { kinds[n].list.length = 0; kinds[n].next = 0; kinds[n].mesh.count = 0; } for (const l of lamps) l.power = l.l.intensity = 0; }
  function dispose() { quad.dispose(); cloudMaterial.uniforms.uAtlas.value.dispose(); cloudMaterial.dispose(); streak.dispose(); sparkMesh.material.dispose(); for (const n in kinds) { kinds[n].mesh.dispose(); kinds[n].mesh.geometry.dispose(); } }
  return { focus: cloudMaterial.uniforms.uFocus.value, puff, dust, fireball, spark, ember, chunk, scatter, flash, update, shove, clear, dispose, rnd, spread, counts: () => [clouds.length, sparks.length] };
}
