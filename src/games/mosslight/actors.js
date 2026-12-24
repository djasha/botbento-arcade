// Gives the two sprites their weight: springs for squash and ears, a stride
// tied to ground speed, cloth that trails, and small glances at each other.
import * as THREE from "three";
import { contact, dress } from "./shaders.js";
import { bindSprite } from "./batches.js";
import { createSprite } from "./sprites.js";
import { MOON, PEARL, SUN } from "./effects.js";

const { sin, cos, min, max, abs, sqrt, PI } = Math;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v)), turn = (a, b) => { const d = (b - a) % (PI * 2); return d > PI ? d - PI * 2 : d < -PI ? d + PI * 2 : d; };

/** A strip of cloth hung from a moving point. Fixed step, so any frame rate looks alike. */
function cloth(root, material, hero) {
  const n = hero ? 9 : 10, width = hero ? .1 : .19, wave = hero ? 1.6 : 1;
  const seg = (hero ? .95 : 1.15) / (n - 1), geo = new THREE.BufferGeometry();
  const count = hero ? 2 : 1, buffer = () => new THREE.BufferAttribute(new Float32Array(count * n * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const pos = buffer(), nor = buffer(), col = [], idx = [];
  const a = new THREE.Color(hero ? "#a8fff0" : "#ff9a26"), b = new THREE.Color(hero ? "#18c4ac" : "#ff3d14"), c = new THREE.Color();
  for (let strip = 0; strip < count; strip++) for (let i = 0; i < n; i++) {
    c.copy(a).lerp(b, i / (n - 1)); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    const j = (strip * n + i) * 2;
    if (i) idx.push(j - 2, j - 1, j, j - 1, j + 1, j);
  }
  geo.setAttribute("position", pos); geo.setAttribute("normal", nor); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; root.add(mesh);
  // Lumi's two ribbons have independent springs but share a vertex buffer.
  return Array.from({ length: count }, (_, strip) => {
    const offset = strip * n * 2, p = Array.from({ length: n }, () => new THREE.Vector3()), old = p.map(v => v.clone());
    const d = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), t = new THREE.Vector3();
    let acc = 0, fresh = true;
    return {
      mesh, side: hero ? strip * 2 - 1 : 0, reset() { acc = 0; fresh = true; },
      update(dt, anchor, back, floor, time, lift) {
        if (fresh || p[0].distanceTo(anchor) > 3) { fresh = false; p.forEach((v, i) => { v.copy(anchor).addScaledVector(back, i * seg); v.y -= i * seg * .3; old[i].copy(v); }); }
        acc = min(.05, acc + dt);
        while (acc >= 1 / 120) {
          acc -= 1 / 120;
          for (let i = 1; i < n; i++) {
            const v = p[i], o = old[i], k = i / n;
            t.copy(v); v.addScaledVector(d.subVectors(v, o), .966); o.copy(t);
            v.y -= (7.5 - lift * 7) / 14400; v.addScaledVector(back, .00062 * (1 - k * .4));
            v.x += sin(time * 5.2 + i * .9) * .00051 * wave; v.y += cos(time * 4.4 + i * 1.1) * .00045 * wave;
          }
          for (let q = 0; q < 3; q++) {
            p[0].copy(anchor);
            for (let i = 1; i < n; i++) { d.subVectors(p[i], p[i - 1]); const l = d.length() || 1; p[i].addScaledVector(d, (seg - l) / l * (i === 1 ? 1 : .6)); if (i > 1) p[i - 1].addScaledVector(d, -(seg - l) / l * .3); if (p[i].y < floor + .05) p[i].y = floor + .05; }
          }
        }
        p[0].copy(anchor);
        for (let i = 0; i < n; i++) {
          d.subVectors(p[min(n - 1, i + 1)], p[max(0, i - 1)]).normalize(); up.set(0, 1, 0); side.crossVectors(d, up); if (side.lengthSq() < .01) side.set(1, 0, 0); side.normalize(); up.crossVectors(side, d).normalize();
          const k = i / (n - 1), w = width * (k < .85 ? .72 + .32 * k : 1 - .55 * ((k - .85) / .15) ** 2) / 2;
          t.copy(up).multiplyScalar(.8).addScaledVector(side, .6).normalize();
          pos.setXYZ(offset + i * 2, p[i].x - t.x * w, p[i].y - t.y * w, p[i].z - t.z * w); pos.setXYZ(offset + i * 2 + 1, p[i].x + t.x * w, p[i].y + t.y * w, p[i].z + t.z * w);
          d.cross(t); nor.setXYZ(offset + i * 2, d.x, d.y, d.z); nor.setXYZ(offset + i * 2 + 1, d.x, d.y, d.z);
        }
        pos.needsUpdate = nor.needsUpdate = true;
      },
    };
  });
}
const spring = (k, c) => ({ x: 0, v: 0, step(goal, dt) { const n = max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * k - this.v * c) * h; this.x += this.v * h; } return this.x; } });

export function createActors({ root, U, fx, accent, reducedMotion }) {
  const shadow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), contact(), 2);
  const transform = new THREE.Matrix4(), power = new THREE.InstancedBufferAttribute(new Float32Array(2), 1);
  shadow.geometry.setAttribute("power", power);
  shadow.frustumCulled = false; shadow.renderOrder = 2; root.add(shadow);
  return [0, 1].map(hero => {
    const rig = createSprite(hero, accent), { nodes, materials } = rig, id = rig.id, N = name => nodes[id + name], glowColor = hero ? MOON : SUN;
    const skin = bindSprite(rig, U); root.add(skin);
    const body = new THREE.Group(); body.add(rig.root); root.add(body); body.name = id;
    const silk = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide, emissive: hero ? "#0a5f58" : "#a02c04", emissiveIntensity: .55 }); dress(silk, U, hero ? "#a5fff0" : "#ffd08a", .12);
    const cloths = cloth(root, silk, hero);
    const squash = spring(260, 15), lean = spring(90, 12), earL = spring(120, 7), earR = spring(105, 6.4), tilt = spring(80, 11), bob = spring(140, 12);
    let yaw = PI, phase = 0, gone = 0, blink = 0, stepSide = 0, mood = 0, cheer = 0;
    const anchor = new THREE.Vector3(), back = new THREE.Vector3(), right = new THREE.Vector3();
    const arms = [[N("ArmL"), -1], [N("ArmR"), 1]];
    const kick = { hop() { squash.v += 5.4; earL.v -= 9; earR.v -= 9; }, flutter() { squash.v += 4; earL.v -= 14; earR.v -= 14; }, land(f) { squash.v -= 3 + 7 * f; earL.v += 9 * f; earR.v += 10 * f; }, cast() { squash.v += 2.4; }, launch() { squash.v += 9; }, bump() { squash.v -= 5; tilt.v += 9; }, cheer() { cheer = 1; } };
    return {
      hero, rig, body, kick, get yaw() { return yaw; },
      reset() { for (const c of cloths) c.reset();
        for (const s of [squash, lean, earL, earR, tilt, bob]) s.x = s.v = 0;
        yaw = PI; phase = gone = blink = stepSide = mood = cheer = 0; },
      update(h, { time, dt, floor, mate, ready, link, face, joy, night = 0 }) {
        const speed = sqrt(h.vx * h.vx + h.vz * h.vz), run = clamp(speed / 6), air = h.grounded ? 0 : 1;
        cheer = max(0, cheer - dt * .7);
        const goal = ready || joy ? face : Math.atan2(h.fx, h.fz);
        const dyaw = turn(yaw, goal); yaw += dyaw * min(1, dt * (ready ? 4 : 14));
        gone += ((h.down ? 1 : 0) - gone) * min(1, dt * 12);
        const show = 1 - gone, q = clamp(squash.step(air ? clamp(h.vy * .009, -.08, .12) : 0, dt), -.42, .42);
        phase += speed * dt * 2.35;
        if (h.grounded && speed > 1 && Math.floor(phase / PI) !== stepSide) { stepSide = Math.floor(phase / PI); const s = stepSide % 2 ? 1 : -1; fx.ring(h.x + cos(yaw) * .14 * s, h.y, h.z - sin(yaw) * .14 * s, .5, glowColor, .75, .55); }
        const dance = joy ? abs(sin(time * 5 + hero * 1.2)) : 0, lift = dance * .22 + (reducedMotion ? 0 : sin(time * 1.9 + hero * 2) * .012);
        body.position.set(h.x, h.y + bob.step(h.grounded ? abs(sin(phase)) * .075 * run : 0, dt) + lift, h.z);
        body.rotation.set(0, yaw, 0); skin.visible = body.visible = show > .03;
        const fat = 1 / sqrt(1 + q); body.scale.set(fat * show, (1 + q) * show, fat * show);
        rig.root.rotation.set(lean.step(run * .17 * (h.grounded ? 1 : .6) - (h.casting ? .06 : 0) + (h.launched ? -.4 : 0), dt), 0, tilt.step(clamp(-dyaw * .5, -.3, .3) + sin(phase) * .06 * run + (h.dizzy ? sin(time * 18) * .2 : 0), dt));

        const cast = h.cast ?? 0, swing = sin(phase) * run, open = air && !h.launched ? (h.gliding ? 1 : .55) : 0;
        N("LegL").rotation.x = air ? .5 : swing * .95; N("LegR").rotation.x = air ? .15 - h.vy * .02 : -swing * .95;
        const wave = ready ? max(0, sin(time * .55 + hero * PI)) ** 4 : 0, up = max(cast, cheer, dance);
        for (const [arm, s] of arms) {
          const lead = s === (hero ? -1 : 1) ? 1 : .45, w = s === (hero ? 1 : -1) ? wave : 0;
          arm.rotation.set(-s * swing * .8 * (1 - up) - up * 1.7 * lead + sin(time * 2 + s) * .03, 0, s * (.12 + open * (1.05 + (h.gliding ? sin(time * 30) * .35 : 0)) + up * .35 + w * (2.1 + sin(time * 9) * .3)));
        }
        // Heads turn towards the friend when standing, up when singing.
        const dx = mate.x - h.x, dz = mate.z - h.z, near = dx * dx + dz * dz < 60 ? 1 : 0, glance = near * (1 - run) * clamp(turn(yaw, Math.atan2(dx, dz)), -.8, .8) * (.35 + .35 * sin(time * .6 + hero * 2));
        mood += (link - mood) * min(1, dt * 5);
        N("Head").rotation.set(-cast * .22 + run * .05 - open * .1 + sin(time * 1.7 + hero) * .015, glance + (ready ? sin(time * .45 + hero * 2) * .12 : 0), sin(time * .9 + hero * 3) * .035 + mood * sin(time * 4) * .07);
        blink -= dt; if (blink < -.12) blink = 1.6 + abs(sin(time * 7.7)) * 3.2;
        const shut = blink < 0 || mood > .6 && !h.vx || joy ? .12 : 1;
        N("EyeL").scale.y = N("EyeR").scale.y = shut; N("Mouth").scale.set(1 + (up + mood) * .3, 1 + (up + mood) * 1.1, 1);
        if (hero) {
          nodes.lumiHalo.rotation.y += dt * (.5 + cast * 3); nodes.lumiHalo.position.y = nodes.lumiHalo.userData.rest.y + sin(time * 2.1) * .03 + q * .2 + cast * .07; nodes.lumiHalo.scale.setScalar(1 + cast * .16);
          const flare = 1 + open * .16 + run * .05; nodes.lumiCloak.scale.set(flare, 1 - open * .06, flare); nodes.lumiCloak.rotation.set(run * .12, sin(phase) * .06 * run, 0);
        } else {
          const drag = clamp(-h.vy * .05, -.7, .8), flick = .35 * clamp((sin(time * .8) - .97) / .03);
          nodes.pipEarL.rotation.set(-run * .3 + earL.step(drag - run * .1, dt) * .7, 0, -.05 - earL.x * .5 + flick); nodes.pipEarR.rotation.set(-run * .3 + earR.step(drag - run * .1, dt) * .7, 0, .05 + earR.x * .5);
          nodes.pipTipL.scale.setScalar(1 + cast * .35 + sin(time * 5) * .04); nodes.pipTipR.scale.setScalar(1 + cast * .35 + sin(time * 5 + 1) * .04);
        }
        materials.glow.emissiveIntensity = 1.25 + cast * 2.6 + mood * 1.4 + sin(time * 3.1 + hero) * .12;
        materials.skin.emissiveIntensity = .13 + cast * .3 + mood * .18;

        rig.root.updateWorldMatrix(true, false);
        for (const c of cloths) {
          const s = c.side;
          back.set(-sin(yaw), 0, -cos(yaw)); anchor.set(s * .15, .69, hero ? -.17 : -.21);
          anchor.applyMatrix4(rig.root.matrixWorld);
          c.mesh.visible = show > .3;
          c.update(dt, anchor, back.addScaledVector(right.set(cos(yaw), 0, -sin(yaw)), s * .25), floor, time, clamp(run * .55 + cast * .5 + open * .4));
        }
        const height = max(0, h.y - floor), size = floor > -50 && show > .2 ? 1.35 / (1 + height * .22) : 0;
        shadow.setMatrixAt(hero, transform.makeScale(size, 1, size).setPosition(h.x, floor + .03, h.z));
        power.setX(hero, .72 / (1 + height * .7) * show);
        shadow.instanceMatrix.needsUpdate = power.needsUpdate = true;

        // The light each sprite carries, on the ground, in the air and in uniforms.
        const beat = (1 + cast * 1.5 + mood * .8) * (1 + .07 * sin(time * 3.1 + hero)), g = U.uGlow.value[hero], gc = U.uGlowColor.value[hero];
        g.set(h.x, h.y + .75, h.z, 5.2 + cast * 2.6); gc.setRGB(...glowColor).multiplyScalar((1.15 + night) * beat * show);
        fx.halo(h.x, h.y + .6, h.z, 1.05 + cast * .9, glowColor, (.17 + cast * .42) * show, hero * .4);
        if (cast > .5 && Math.random() < dt * 34) fx.spark(h.x, h.y + .2, h.z, { color: glowColor, speed: .5, up: 2.6, fall: -.6, life: .9, size: .15, ring: .7 });
        if (h.gliding && Math.random() < dt * 24) fx.spark(h.x, h.y + .2, h.z, { color: PEARL, speed: .6, up: .2, fall: 1, life: .6, size: .13, ring: .2 });
      },
    };
  });
}
