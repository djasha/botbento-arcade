import * as THREE from "three";
import { centre, LANE, randomStream } from "./course.js";
import { Parts } from "./geometry.js";

function feather() {
  const resolution = 64;
  const data = new Uint8Array(resolution * resolution * 4);
  for (let y = 0; y < resolution; y++)
    for (let x = 0; x < resolution; x++) {
      const t = Math.hypot(x - 31.5, y - 31.5) / 31.5;
      const a = Math.pow(Math.max(0, 1 - t * t), 3);
      data.set([255, 255, 255, Math.round(255 * a)], (y * resolution + x) * 4);
    }
  const map = new THREE.DataTexture(data, resolution, resolution);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function envelopes() {
  const p = new Parts();
  p.soft(0, 0, 0, 0.686, 0.451, 0.118, 0xc55a0e);
  p.soft(0, 0, 0.031, 0.636, 0.401, 0.088, 0xffb122);
  p.box(0, 0, 0.092, 0.532, 0.306, 0.052, 0xfff6ce);
  for (const side of [-1, 1]) {
    p.box(side * 0.133, 0.071, 0.126, 0.31, 0.031, 0.019, 0xbc5722, 0, 0, side * 0.555);
    for (let i = 0; i < 3; i++) {
      p.box(
        side * (0.412 + i * 0.039),
        -0.046 + 0.081 * i,
        0,
        0.193 + i * 0.066,
        0.061,
        0.069,
        0xffef9b,
        0,
        0,
        0.201 * side,
      );
    }
  }
  p.column(0, -0.013, 0.136, 0.063, 0.063, 0.061, 0xf04d24, 8, Math.PI / 2);
  const letter = p.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }), "Letter");
  return new THREE.InstancedMesh(letter.geometry, letter.material, 24);
}

function gulls() {
  const p = new Parts();
  for (const side of [-1, 1]) {
    p.bar([0, 0, 0], [side * 0.29, 0.178, 0], 0.079, 0.086, 0x442f42);
    p.bar([side * 0.29, 0.178, 0], [side * 0.677, 0.133, -0.033], 0.058, 0.06, 0x442f42);
  }
  const bird = p.mesh(new THREE.MeshBasicMaterial({ vertexColors: true }), "Gull");
  return new THREE.InstancedMesh(bird.geometry, bird.material, 13);
}

export function makeEffects(scene, run, rig, seed, reduced) {
  const random = randomStream(seed + 169);
  const dummy = new THREE.Object3D();
  const letters = envelopes();
  const birds = gulls();
  const gradient = feather();
  const auras = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2.3, 2.3),
    new THREE.MeshBasicMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.58,
      color: 0xffa137,
      map: gradient,
    }),
    24,
  );
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
      color: 0x110d2c,
      map: gradient,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  const contacts = [rig.BootL, rig.BootR].map((boot) => {
    const pad = new THREE.Mesh(shadow.geometry, shadow.material.clone());
    pad.rotation.x = -Math.PI / 2;
    pad.scale.set(0.592, 0.873, 1);
    scene.add(pad);
    return { boot, pad };
  });
  const glints = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: 0xffdf85 }),
    36,
  );
  const bursts = [];
  for (const item of [letters, auras, glints, birds]) {
    item.frustumCulled = false;
    item.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  scene.add(letters, auras, glints, birds, shadow);
  const flock = Array.from({ length: 13 }, (_, i) => ({
    x: 4.5 + 1.89 * i,
    y: 5.1 + random() * 3.76,
    z: 24 + random() * 26,
    shift: random() * 8,
  }));

  function onPickup(letter) {
    if (reduced) return;
    bursts.push({
      time: run.state.time,
      x: centre(letter.at) + letter.lane * LANE,
      y: letter.height,
      z: -letter.at,
    });
  }
  function draw(time) {
    const s = run.state;
    let n = 0;
    for (let i = s.letter; i < run.route.letters.length && n < 24; i++) {
      const l = run.route.letters[i];
      if (l.at - s.d > 81) break;
      const phase = i * 1.31 + time * 2.9;
      dummy.position.set(
        centre(l.at) + l.lane * LANE,
        l.height + (reduced ? 0 : 0.099 * Math.sin(phase)),
        -l.at,
      );
      dummy.rotation.set(0, 0.38 * Math.sin(0.76 * phase), 0.098 * Math.sin(phase));
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      letters.setMatrixAt(n, dummy.matrix);
      auras.setMatrixAt(n++, dummy.matrix);
    }
    letters.count = auras.count = n;
    letters.instanceMatrix.needsUpdate = auras.instanceMatrix.needsUpdate = true;
    n = 0;
    while (bursts.length && s.time - bursts[0].time > 0.52) bursts.shift();
    for (const burst of bursts) {
      const age = s.time - burst.time,
        life = 1 - age / 0.52;
      for (let i = 0; i < 9; i++) {
        const angle = i * 2.4;
        dummy.position.set(
          burst.x + Math.sin(angle) * age * 2.81,
          burst.y + age * (3.9 + (i % 3)) - age * age * 7.26,
          burst.z + Math.cos(angle) * age * 2.28,
        );
        dummy.scale.set(0.051 * life, 0.122 * life, 0.047 * life);
        dummy.rotation.set(0, angle, angle + age * 6.5);
        dummy.updateMatrix();
        glints.setMatrixAt(n++, dummy.matrix);
      }
    }
    glints.count = n;
    glints.instanceMatrix.needsUpdate = true;
    dummy.scale.setScalar(1);
    for (let i = 0; i < flock.length; i++) {
      const bird = flock[i];
      dummy.position.set(
        centre(s.d) + bird.x + Math.sin(0.33 * time + bird.shift) * 3.62,
        bird.y + 0.76 * Math.sin(0.45 * time + bird.shift),
        -s.d - bird.z,
      );
      dummy.rotation.set(0.23, Math.sin(bird.shift) * 0.46, 0.3 * Math.sin(time + bird.shift));
      dummy.updateMatrix();
      birds.setMatrixAt(i, dummy.matrix);
    }
    birds.instanceMatrix.needsUpdate = true;
    shadow.position.set(centre(s.d) + s.x - 0.113, 0.071, -s.d + 0.188);
    shadow.scale.set(1.69 + s.y * 0.24, 2.77 + s.y * 0.42, 1);
    shadow.material.opacity = 0.89 - 0.23 * s.y;
    const next = run.route.hazards[s.hazard];
    shadow.visible = !(next?.kind === "gap" && s.d >= next.at);
    for (const { boot, pad } of contacts) {
      boot.getWorldPosition(pad.position);
      pad.material.opacity = 0.86 * (1 - THREE.MathUtils.smoothstep(pad.position.y, 0.143, 0.671));
      pad.position.y = 0.068;
      pad.position.z -= 0.057;
      pad.visible = shadow.visible && pad.material.opacity > 0;
    }
  }
  return {
    draw,
    onPickup,
    reset() {
      bursts.length = 0;
    },
  };
}
