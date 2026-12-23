// Spray, tyre smoke, sparks, exhaust flames, skid marks, slipstream and drizzle.
import * as THREE from "three";

const ROOM = 1100, SPARKS = 220, MARKS = 520;

export function createEffects({ scene, high }) {
  const root = new THREE.Group();
  scene.add(root);
  let spin = 7;
  const random = () => { spin = (spin * 16807) % 2147483647; return spin / 2147483647; };
  const front = mesh => { mesh.frustumCulled = false; mesh.layers.set(1); root.add(mesh); return mesh; };
  const buffer = (geo, name, n, size) => { const a = new THREE.BufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };

  // --- Vapour ---------------------------------------------------------------
  const count = high ? ROOM : 360, cloud = new THREE.BufferGeometry(), pos = buffer(cloud, "position", count, 3), info = buffer(cloud, "aInfo", count, 4), tint = buffer(cloud, "aTint", count, 4);
  const puffs = Array.from({ length: count }, () => ({ life: 0, max: 1 }));
  let next = 0;
  const vapour = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uScale: { value: 700 } },
    vertexShader: "attribute vec4 aInfo;attribute vec4 aTint;uniform float uScale;varying vec4 vI,vT;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;float l=max(-p.z,.2);gl_PointSize=min(uScale*.7,uScale*aInfo.x/l);vI=aInfo;vI.y*=smoothstep(.7,3.2,l);vT=aTint;}",
    fragmentShader: `varying vec4 vI,vT;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){vec2 p=gl_PointCoord-.5;float a=vI.z;p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;float r=length(p)*2.;
        float d=(1.-smoothstep(.15,1.,r))*(.45+.75*n(p*5.+vI.w*9.)*(.6+.8*n(p*13.+vI.w*4.)));
        // Fade out where the sprite meets the road, so it never cuts a hard line.
        float o=d*vI.y*smoothstep(.0,.34*vI.x+.05,vT.w+(.5-gl_PointCoord.y)*vI.x);if(o<.003)discard;gl_FragColor=vec4(vT.rgb*(.75+.4*(.5-gl_PointCoord.y)),o);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const vapourMesh = front(new THREE.Points(cloud, vapour));
  vapourMesh.renderOrder = 6;
  function puff(x, y, z, vx, vy, vz, size, grow, alpha, life, color) {
    const p = puffs[next];
    next = (next + 1) % count;
    Object.assign(p, { x, y, z, vx, vy, vz, size, grow, alpha, life, max: life, color, base: y - .16, turn: random() * 6.3, roll: (random() - .5) * 2, id: random() });
  }

  // --- Sparks ---------------------------------------------------------------
  const fly = new THREE.BufferGeometry(), sp = buffer(fly, "position", SPARKS * 2, 3), sc = buffer(fly, "color", SPARKS * 2, 3), sparks = Array.from({ length: SPARKS }, () => ({ life: 0 }));
  let nextSpark = 0;
  const sparkMesh = front(new THREE.LineSegments(fly, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  function spark(x, y, z, vx, vy, vz) { Object.assign(sparks[nextSpark], { x, y, z, vx, vy, vz, life: .35 + random() * .4, floor: y - .1 }); nextSpark = (nextSpark + 1) % SPARKS; }

  // --- Skid marks -----------------------------------------------------------
  const strip = new THREE.BufferGeometry(), mp = buffer(strip, "position", MARKS * 4, 3), ma = buffer(strip, "aFade", MARKS * 4, 1), mi = [];
  for (let i = 0; i < MARKS; i++) mi.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  strip.setIndex(mi);
  const skid = front(new THREE.Mesh(strip, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: "attribute float aFade;varying float vA;void main(){vA=aFade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying float vA;void main(){gl_FragColor=vec4(.004,.004,.005,vA*.62);}",
  })));
  skid.renderOrder = 2;
  let mark = 0;
  const trail = [null, null];
  const marks = Array.from({ length: 4 }, () => ({ point: new THREE.Vector3(), side: new THREE.Vector3(), strength: 0 }));

  // --- Exhaust flames -------------------------------------------------------
  const flames = new THREE.Group(), cone = new THREE.ConeGeometry(.088, 1, 16, 8, true).translate(0, .5, 0).rotateX(Math.PI / 2);
  const fire = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
    vertexShader: "varying vec3 vP;varying float vR;uniform float uTime;void main(){vP=position;vec3 p=position;p.xy*=1.+.35*sin(p.z*14.-uTime*52.)*p.z;vec4 m=modelViewMatrix*vec4(p,1.);vR=abs(dot(normalize(normalMatrix*vec3(position.xy,.02)),normalize(m.xyz)));gl_Position=projectionMatrix*m;}",
    fragmentShader: `varying vec3 vP;varying float vR;uniform float uTime,uPower;void main(){float z=clamp(vP.z,0.,1.);float dia=.55+.45*sin(z*30.-uTime*38.);
      vec3 c=mix(vec3(.30,.62,1.)*1.9,vec3(.05,.20,1.)*2.6,smoothstep(0.,.28,z));c=mix(c,vec3(1.,.30,.05)*2.4,smoothstep(.22,.75,z));
      gl_FragColor=vec4(c*pow(1.-z,1.4)*(.55+.45*dia)*uPower*(.25+1.1*smoothstep(0.,.55,vR)),1.);}`,
  });
  for (const x of [-.215, -.085, .085, .215]) for (const k of [1, .55]) { const m = new THREE.Mesh(cone, fire); m.position.set(x, .565, 2.31); m.scale.set(k, k, k); m.userData.k = k; flames.add(m); }
  const burst = new THREE.PointLight(0x5aa0ff, 0, 9, 1.8);
  burst.position.set(0, .6, 2.9);

  // --- Slipstream -----------------------------------------------------------
  const RIBS = 14, SEG = 26, air = new THREE.BufferGeometry(), ap = buffer(air, "position", RIBS * SEG * 2, 3), au = new Float32Array(RIBS * SEG * 4), ai = [];
  for (let r = 0; r < RIBS; r++) for (let i = 0; i < SEG; i++) {
    const v = (r * SEG + i) * 2;
    au.set([i / (SEG - 1), 0, i / (SEG - 1), 1], v * 2);
    if (i < SEG - 1) ai.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  air.setAttribute("uv", new THREE.BufferAttribute(au, 2));
  air.setIndex(ai);
  const wind = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
    vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec2 vUv;uniform float uTime,uPower;void main(){float e=sin(vUv.y*3.1416);float f=smoothstep(0.,.18,vUv.x)*smoothstep(1.,.55,vUv.x);float p=.35+.65*pow(.5+.5*sin(vUv.x*17.+uTime*21.),3.);gl_FragColor=vec4(vec3(.34,.74,1.)*e*f*p*uPower*.95,1.);}",
  });
  const airMesh = front(new THREE.Mesh(air, wind));

  // --- Drizzle --------------------------------------------------------------
  const drops = high ? 620 : 180, wet = new THREE.BufferGeometry(), wa = new Float32Array(drops * 6), wb = new Float32Array(drops * 2);
  for (let i = 0; i < drops; i++) { const x = random(), y = random(), z = random(); wa.set([x, y, z, x, y, z], i * 6); wb[i * 2 + 1] = 1; }
  wet.setAttribute("position", new THREE.BufferAttribute(wa, 3));
  wet.setAttribute("aEnd", new THREE.BufferAttribute(wb, 1));
  const drizzle = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uWind: { value: new THREE.Vector3() } },
    vertexShader: "attribute float aEnd;uniform float uTime;uniform vec3 uWind;varying float vA;void main(){vec3 box=vec3(26.,11.,26.);vec3 p=position*box;p.y-=uTime*8.5;p.xz+=vec2(.8,.3)*uTime;p=mod(p-cameraPosition,box)-box*.5+cameraPosition;p+=aEnd*(vec3(.02,.20,.01)+uWind*.014);float l=distance(p,cameraPosition);vA=smoothstep(1.2,4.,l)*smoothstep(13.,6.,l)*(1.-aEnd*.7);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
    fragmentShader: "varying float vA;uniform float uPower;void main(){gl_FragColor=vec4(vec3(.62,.70,.82)*vA*.085*uPower,1.);}",
  });
  front(new THREE.LineSegments(wet, drizzle));

  // --- Lamp flares ----------------------------------------------------------
  // Kept on the default layer so the wet road mirrors them too.
  const CARS = 8, lampGeo = new THREE.BufferGeometry(), lp = buffer(lampGeo, "position", CARS * 4, 3), lc = buffer(lampGeo, "color", CARS * 4, 3), ls = buffer(lampGeo, "aSize", CARS * 4, 1);
  const lampLook = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 700 } },
    vertexShader: "attribute vec3 color;attribute float aSize;uniform float uScale;varying vec3 vC;varying float vLow;void main(){vC=color;vLow=max(1.,aSize*.88);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_Position.z-=.0016*gl_Position.w;gl_PointSize=min(420.,uScale*aSize/max(-p.z,1.)+2.);}",
    // The lower half ends at road height, or the road would slice the sprite.
    fragmentShader: "varying vec3 vC;varying float vLow;void main(){vec2 p=gl_PointCoord*2.-1.;p.y*=p.y>0.?vLow:1.;float r=length(p);float a=pow(max(0.,1.-r),3.4)+.55*exp(-r*r*70.);a+=.20*exp(-abs(p.y)*46.)*pow(max(0.,1.-abs(p.x)),3.);gl_FragColor=vec4(vC*a*(1.-smoothstep(.85,1.,r)),1.);}",
  }), lampMesh = new THREE.Points(lampGeo, lampLook);
  lampMesh.frustumCulled = false; lampMesh.renderOrder = 7;
  root.add(lampMesh);
  const eye = new THREE.Vector3(), ahead = new THREE.Vector3();

  const up = new THREE.Vector3(0, 1, 0), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
  return {
    root, flames, burst, puff, spark, random,
    resize(h) { vapour.uniforms.uScale.value = lampLook.uniforms.uScale.value = h; },
    // Headlights and tail lights bloom only toward a camera inside their beam.
    lamps(i, matrix, camera, front, rear) {
      ahead.set(0, 0, -1).transformDirection(matrix);
      for (let k = 0; k < 4; k++) {
        const nose = k < 2, side = k % 2 ? 1 : -1;
        t1.set(side * (nose ? .70 : .74), nose ? .60 : .74, nose ? -1.98 : 2.33).applyMatrix4(matrix);
        eye.setFromMatrixPosition(camera.matrixWorld).sub(t1);
        const far = eye.length(), face = eye.multiplyScalar(1 / far).dot(ahead) * (nose ? 1 : -1), g = Math.max(0, face) ** 2.2 * (nose ? front * (.35 + .65 * Math.min(1, far / 26)) : rear), v = i * 4 + k;
        lp.setXYZ(v, t1.x, t1.y, t1.z);
        ls.setX(v, nose ? 2.7 : 1.5);
        if (nose) lc.setXYZ(v, 2.5 * g, 2.8 * g, 3.4 * g); else lc.setXYZ(v, 2.4 * g, .03 * g, .06 * g);
      }
      lp.needsUpdate = lc.needsUpdate = ls.needsUpdate = true;
    },
    // Lays one quad between successive wheel contacts. Null lifts the tyre.
    skid(i, point, side, strength) {
      const last = trail[i];
      if (!point) { trail[i] = null; return; }
      if (last && last.point.distanceToSquared(point) < .12) return;
      const now = last === marks[i] ? marks[i + 2] : marks[i];
      now.point.copy(point);
      now.side.copy(side);
      now.strength = strength;
      if (last && last.point.distanceToSquared(point) < 16) {
        const w = .145;
        [last, now].forEach((e, j) => [-1, 1].forEach((s, k) => {
          const q = mark * 4 + j * 2 + k;
          t1.copy(e.point).addScaledVector(e.side, s * w);
          mp.setXYZ(q, t1.x, t1.y + .022, t1.z); ma.setX(q, e.strength);
        }));
        mp.needsUpdate = ma.needsUpdate = true;
        mark = (mark + 1) % MARKS;
      }
      trail[i] = now;
    },
    slipstream(power, ahead, along, right) {
      airMesh.visible = power > .01;
      wind.uniforms.uPower.value = power;
      if (!airMesh.visible) return;
      for (let r = 0; r < RIBS; r++) {
        const a = Math.PI * (.04 + .92 * r / (RIBS - 1)), cx = Math.cos(a), cy = Math.sin(a);
        for (let i = 0; i < SEG; i++) {
          const u = i / (SEG - 1), z = -3 + u * 23, swell = 1 + .55 * Math.sin(Math.min(1, u * 1.6) * Math.PI * .5) + .10 * Math.sin(u * 9 + r * 2 + wind.uniforms.uTime.value * 5);
          const x = cx * 1.12 * swell, y = .28 + cy * 1.05 * swell;
          t1.copy(ahead).addScaledVector(along, -z).addScaledVector(right, x).addScaledVector(up, y);
          t2.copy(right).multiplyScalar(-cy).addScaledVector(up, cx).multiplyScalar(.022 + .03 * u);
          const v = (r * SEG + i) * 2;
          ap.setXYZ(v, t1.x - t2.x, t1.y - t2.y, t1.z - t2.z); ap.setXYZ(v + 1, t1.x + t2.x, t1.y + t2.y, t1.z + t2.z);
        }
      }
      ap.needsUpdate = true;
    },
    update(dt, { boost, tunnel, wind: air = null }) {
      fire.uniforms.uTime.value += dt; wind.uniforms.uTime.value += dt; drizzle.uniforms.uTime.value += dt;
      drizzle.uniforms.uPower.value = 1 - tunnel;
      if (air) drizzle.uniforms.uWind.value.copy(air);
      fire.uniforms.uPower.value = boost;
      flames.visible = boost > .02;
      flames.children.forEach((m, i) => { m.scale.z = m.userData.k * (.4 + 1.25 * boost) * (.8 + .35 * Math.sin(fire.uniforms.uTime.value * 47 + i * 1.9)); });
      burst.intensity = boost * 16;
      puffs.forEach((p, i) => {
        if (p.life <= 0) { info.setY(i, 0); return; }
        p.life -= dt;
        const t = 1 - Math.max(0, p.life) / p.max, drag = Math.exp(-dt * 2.6);
        p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + dt * .15;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.turn += p.roll * dt;
        pos.setXYZ(i, p.x, p.y, p.z);
        info.setXYZW(i, p.size + p.grow * Math.sqrt(t), p.alpha * Math.min(1, t * 9) * (1 - t) ** 1.4, p.turn, p.id);
        tint.setXYZW(i, ...p.color, p.y - p.base);
      });
      pos.needsUpdate = info.needsUpdate = tint.needsUpdate = true;
      sparks.forEach((s, i) => {
        if (s.life > 0) {
          s.life -= dt; s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
          if (s.y < s.floor) { s.y = s.floor; s.vy = Math.abs(s.vy) * .4; }
        }
        const k = s.life > 0 ? Math.min(1, s.life * 4) : 0, l = .024;
        sp.setXYZ(i * 2, s.x || 0, s.y || 0, s.z || 0); sp.setXYZ(i * 2 + 1, (s.x || 0) - (s.vx || 0) * l, (s.y || 0) - (s.vy || 0) * l, (s.z || 0) - (s.vz || 0) * l);
        sc.setXYZ(i * 2, 9 * k, 4.2 * k, 1.1 * k); sc.setXYZ(i * 2 + 1, 3 * k, .8 * k, .1 * k);
      });
      sp.needsUpdate = sc.needsUpdate = true;
      sparkMesh.visible = sparks.some(s => s.life > 0);
    },
    reset() {
      puffs.forEach(p => { p.life = 0; });
      sparks.forEach(s => { s.life = 0; });
      ma.array.fill(0); ma.needsUpdate = true;
      trail[0] = trail[1] = null;
    },
  };
}
