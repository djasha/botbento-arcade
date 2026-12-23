// First-person weapon and hands: aiming, recoil springs, sway, sprint and wall
// poses, reloads with a travelling magazine, bolt and pump work, grenades, knife
// and climbing. Drawn after the world with its own camera so it never clips.
import * as THREE from "three";
import { buildGun } from "./gunmodel.js";
import { lightRig, patchMaterial } from "./world.js";
import { tintOf } from "./operators.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));
// Hip pose of the firing hand, and how each gun kicks.
const HIP = { bx14: [.115, -.158, -.30], koi9: [.115, -.19, -.40], breach12: [.12, -.15, -.29], longbow: [.125, -.17, -.30], m9: [.10, -.125, -.40], vectors: [.105, -.15, -.38] };
const KICK = { bx14: [.026, .030, .5], koi9: [.016, .020, .6], breach12: [.085, .17, .5], longbow: [.10, .15, .35], m9: [.030, .11, .5], vectors: [.018, .035, .7] };
const PISTOL = { m9: 1, vectors: 1 };
class Spring { constructor(k, c) { this.k = k; this.c = c; this.x = this.v = 0; } step(to, dt) { const n = Math.max(1, Math.ceil(dt / .008)); dt /= n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.k - this.v * this.c) * dt; this.x += this.v * dt; } return this.x; } }

export function createViewmodel({ pack, environment, sunDir, sunColor, high }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(56, 1.6, .008, 6), root = new THREE.Group(), rig = lightRig(); scene.add(root); scene.environment = environment ?? null;
  const sun = new THREE.DirectionalLight(new THREE.Color(...sunColor), 3.4); sun.position.copy(sunDir); scene.add(sun, sun.target); const fill = new THREE.DirectionalLight(0x9fc4ff, .35); scene.add(fill, fill.target);
  if (!environment) scene.add(new THREE.HemisphereLight(0xbfd6ff, 0xb08a60, 1.4));
  // Hands ---------------------------------------------------------------
  const tint = { value: new THREE.Vector3(.05, .52, .56) }, own = [], sleeve = o => o.traverse(m => {
    if (!m.isMesh || m.material.userData.sleeve) return; const a = m.material, c = new THREE.MeshStandardMaterial({ map: a.map, normalMap: a.normalMap, roughnessMap: a.roughnessMap, metalnessMap: a.metalnessMap, aoMap: a.aoMap, color: a.map ? 0xffffff : a.color, roughness: a.map ? 1 : .8, metalness: a.map ? 1 : 0 });
    c.userData.sleeve = true; c.userData.uniforms = { uTeam: tint }; c.userData.pars = "uniform vec3 uTeam;"; patchMaterial(c, rig, { key: "hands" + (a.map ? 1 : 0), team: a.map ? "vec4 texel=texture2D(map,vMapUv);float m=clamp(texel.a*2.-1.,0.,1.);diffuseColor.rgb*=texel.rgb;diffuseColor.rgb=mix(diffuseColor.rgb,uTeam*dot(diffuseColor.rgb,vec3(.333))*2.6,m*.86);diffuseColor.a=1.;" : false }); m.material = c; m.frustumCulled = false; own.push(c);
  });
  const stub = (w, h, d, x) => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, 0, 0), new THREE.MeshStandardMaterial({ color: 0x1b1f22, roughness: .8 })); g.add(m); return g; };
  const limbs = {}; for (const side of ["l", "r"]) for (const part of ["hand", "fore"]) limbs[part + side] = null;
  // The glove ends in a straight cuff that would poke out beside a bent wrist: gather it.
  function trim(g) {
    g.position.set(0, 0, 0); g.updateWorldMatrix(false, true);
    g.traverse(m => { if (!m.isMesh) return; const p = m.geometry.attributes.position, out = new Float32Array(p.count * 3), v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.x < -.118) v.set(-.118 + (v.x + .118) * .12, v.y * .55, v.z * .55); v.toArray(out, i * 3); } m.geometry = m.geometry.clone(); m.geometry.setAttribute("position", new THREE.BufferAttribute(out, 3)); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); own.push(m.geometry); });
    return g;
  }
  function wear(look = 0) {
    for (const side of ["l", "r"]) for (const part of ["hand", "fore"]) {
      const name = `${part}_${side}`, src = pack?.hands?.getObjectByName(look ? `${name}_${look}` : name) ?? pack?.hands?.getObjectByName(name), g = src ? part === "hand" ? trim(src.clone(true)) : src.clone(true) : part === "hand" ? stub(.15, .085, .06, -.04) : stub(.32, .085, .085, -.16);
      limbs[part + side]?.removeFromParent(); g.position.set(0, 0, 0); g.traverse(m => { if (m.isMesh) m.material.userData.sleeve = false; }); sleeve(g); limbs[part + side] = g; root.add(g);
    }
  }
  wear(0);
  const frag = pack?.attachments?.getObjectByName("frag")?.clone(true) ?? new THREE.Mesh(new THREE.SphereGeometry(.032, 12, 10), new THREE.MeshStandardMaterial({ color: 0x4c5a50 })), knife = pack?.attachments?.getObjectByName("knife")?.clone(true) ?? new THREE.Mesh(new THREE.BoxGeometry(.006, .03, .26).translate(0, 0, -.05), new THREE.MeshStandardMaterial({ color: 0xaab2b6, metalness: .9, roughness: .3 }));
  for (const o of [frag, knife]) { o.visible = false; o.traverse(m => { m.frustumCulled = false; }); root.add(o); }
  // Muzzle flash: crossed star cards that share one additive material.
  const flame = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { a: { value: 0 }, s: { value: 0 } }, vertexShader: "varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform float a,s;varying vec2 u;void main(){float r=length(u),t=atan(u.y,u.x),star=pow(abs(cos(t*3.+s)),7.)*.75+pow(abs(cos(t*2.+s*2.7)),14.)*.5;float f=smoothstep(1.,.0,r/(.22+star*.78));gl_FragColor=vec4(mix(vec3(3.2,1.1,.28),vec3(9.,7.,4.2),smoothstep(.5,1.,f))*f*a,1.);}" });
  const flash = new THREE.Group(), card = new THREE.PlaneGeometry(.26, .26); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(card, flame); if (i) { m.rotation.y = Math.PI / 2; m.rotation.order = "YXZ"; m.scale.set(1.5, .55, 1); m.position.z = -.08; if (i === 2) m.rotation.x = Math.PI / 2; } m.frustumCulled = false; flash.add(m); } flash.visible = false; root.add(flash);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.0009, .0016, 5, 5, 1, true).rotateX(Math.PI / 2).translate(0, 0, -2.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 2.4, .7), transparent: true, opacity: .20, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); beam.visible = false; beam.frustumCulled = false; root.add(beam);

  // Weapons ------------------------------------------------------------------
  const guns = new Map(); let gun = null, held = null;
  function equip(list) { // [{id, build, camo}]
    for (const { id, build, camo } of list) { const key = JSON.stringify([build, camo, Boolean(pack?.[id])]), old = guns.get(id); if (old?.key === key) continue; old?.dispose(); const g = buildGun(pack, id, build, { camo, rig }); g.key = key; g.root.visible = false; root.add(g.root); guns.set(id, g); if (held === id) { gun = null; held = null; } }
    for (const [id, g] of guns) if (!list.some(l => l.id === id)) { g.dispose(); guns.delete(id); }
  }
  const back = new Spring(260, 24), climb = new Spring(210, 19), roll = new Spring(190, 17), side = new Spring(120, 15), swayX = new Spring(90, 13), swayY = new Spring(90, 13), dip = new Spring(150, 15), lean = new Spring(80, 14);
  const s = { step: 0, blocked: 0, shot: 9, seed: 0, sprint: 0, slide: 0, crouch: 0, shade: 1, dead: 0, ads: 0, shells: 0, low: 0 };
  const P = V(), R = new THREE.Euler(0, 0, 0, "YXZ"), q = new THREE.Quaternion(), gp = V(), gq = new THREE.Quaternion(), hip = V(), aim = V(), a = V(), b = V(), c = V(), m4 = new THREE.Matrix4(), inv = new THREE.Quaternion(), X = V(1, 0, 0), wl = V(), wr = V(), ql = new THREE.Quaternion(), qr = new THREE.Quaternion(), qt = new THREE.Quaternion(), tl = V(), FX = V(), FY = V(), FZ = V(), muzzleW = V(), ejectW = V();
  const basis = (out, x, z) => { FX.copy(x).normalize(); FZ.copy(z).addScaledVector(FX, -z.dot(FX)).normalize(); FY.crossVectors(FZ, FX); return out.setFromRotationMatrix(m4.makeBasis(FX, FY, FZ)); };
  // Wrist from grip centre, then the forearm runs from the wrist to the elbow.
  function place(side, at, rot, elbow) { const hand = limbs["hand" + side], fore = limbs["fore" + side]; hand.position.copy(at); hand.quaternion.copy(rot); a.set(-.098, .004, 0).applyQuaternion(rot).add(at); fore.position.copy(a); b.copy(a).sub(elbow).normalize(); c.set(0, 0, 1).applyQuaternion(rot); fore.quaternion.copy(basis(qt, b, c)); fore.scale.set(1.7, 1, 1); }
  const gripR = basis(new THREE.Quaternion(), V(0, -.16, -1), V(1, 0, 0)).clone(), gripPole = basis(new THREE.Quaternion(), V(.02, .05, -1), V(1, 0, 0)).clone(), gripUnder = basis(new THREE.Quaternion(), V(.86, .10, -.5), V(.12, 1, .05)).clone(), gripCup = basis(new THREE.Quaternion(), V(.55, .22, -.8), V(.8, .35, .5)).clone(), gripMag = basis(new THREE.Quaternion(), V(.35, .15, -.92), V(1, .2, .3)).clone(), gripThrow = basis(new THREE.Quaternion(), V(.1, .98, -.15), V(.2, 0, -1)).clone(), gripLedge = basis(new THREE.Quaternion(), V(.1, .25, -1), V(0, -1, -.2)).clone(), gripLedgeR = basis(new THREE.Quaternion(), V(-.1, .25, -1), V(0, 1, .2)).clone(), blade = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), V(-.30, .62, -.72).normalize()), gripStab = basis(new THREE.Quaternion(), V(.55, .1, -.85), V(.8, .1, .5)).clone();

  return {
    scene, camera, rig, root, equip, wear, guns,
    get gun() { return gun; },
    team(team, ffa) { tint.value.fromArray(tintOf(team, ffa).tint); },
    fire(quiet) { if (!gun) return; const k = KICK[gun.id], j = s.ads * .45; back.v += k[0] * 34 * (1 - j); climb.v += k[1] * 26 * (1 - j * 1.35); s.seed = Math.random() * 6.28; roll.v += (Math.random() - .5) * k[2] * 3.2; side.v += (Math.random() - .5) * .22; s.shot = 0; s.quiet = quiet; },
    land(force) { dip.v -= Math.min(1.5, force * .11); },
    jump() { dip.v += .35; },
    shell() { s.shells = .34; },
    /** World positions of the muzzle and ejection port, projected into the world camera's field of view. */
    point(which, out, world) { out.copy(which === "eject" ? ejectW : muzzleW).applyQuaternion(inv.copy(root.quaternion).invert()); const k = Math.tan(world.fov * Math.PI / 360) / Math.tan(camera.fov * Math.PI / 360); out.x *= k; out.y *= k; return out.applyQuaternion(root.quaternion).add(world.position); },
    /** v: {gun, ads, sprint, speed, grounded, crouch, slide, swap, reload, empty, shell, throwing, melee, mantle, blocked, lookX, lookY, shade, indoor, visible, mag, wait} */
    update(dt, view, world) {
      const id = view.gun; if (held !== id) { if (gun) gun.root.visible = false; gun = guns.get(id) ?? null; held = id; s.shot = 9; }
      scene.visible = Boolean(gun) && view.visible; if (!scene.visible) return; const to = (key, v, k) => s[key] += (v - s[key]) * (1 - Math.exp(-dt * k));
      gun.root.visible = true; camera.aspect = world.aspect; camera.quaternion.copy(world.quaternion); root.quaternion.copy(world.quaternion);
      to("sprint", view.sprint, 13); to("slide", view.slide > 0 ? 1 : 0, 12); to("crouch", view.crouch ? 1 : 0, 10); to("blocked", view.blocked, 14); to("shade", view.shade, 9); to("low", view.mantle > 0 || view.throwing > 0 ? 1 : 0, 16);
      const ads = s.ads = ease(view.ads), free = 1 - ads, pistol = PISTOL[id], sp = s.sprint * free; s.shot += dt; s.shells = Math.max(0, s.shells - dt);
      camera.fov = 56 - 14 * ads * (gun.scoped ? .4 : 1); camera.updateProjectionMatrix();
      sun.intensity = .25 + 3.5 * s.shade; sun.position.copy(world.sunDir); fill.position.set(0, .4, 1).applyQuaternion(root.quaternion); scene.environmentIntensity = (.42 + .58 * (1 - view.indoor)) * (.55 + .45 * s.shade);
      // Walk cycle, breathing and drag behind the view.
      s.step += dt * (view.grounded && view.slide <= 0 ? Math.min(view.speed, 9) : 0) * (view.sprint > .5 ? 1.36 : 1.7); const w = clamp(view.speed / 5.6) * (view.grounded ? 1 : .2) * (1 - s.slide), steady = 1 - ads * .86, t = view.time, bx = Math.sin(s.step) * .0105 * w * steady, by = -Math.abs(Math.cos(s.step)) * .0125 * w * steady + Math.sin(t * 1.3) * .0016 * (1 - w * .6) * (1 - ads * .55), sx = swayX.step(clamp(view.lookX * 2.2, -.09, .09), dt) * (1 - ads * .72), sy = swayY.step(clamp(view.lookY * 2.2, -.08, .08), dt) * (1 - ads * .72);
      const rb = back.step(0, dt), rc = climb.step(0, dt), rr = roll.step(0, dt), rs = side.step(0, dt), dp = dip.step(view.grounded ? 0 : .012, dt), ln = lean.step(clamp(view.strafe * .05, -.06, .06), dt) * (1 - ads * .8);
      hip.fromArray(HIP[id]); aim.set(-gun.sight[0], -gun.sight[1], -gun.sight[2] - gun.relief); P.copy(hip).lerp(aim, ads);
      R.set(rc * .85 + sy * .5, sx * .7, rr * .35 - ln + sx * .25);
      P.x += bx + sx * .10 + rs * .10 * free; P.y += by + dp * free + sy * .07 - rc * .02 * free - s.crouch * .006 * free; P.z += rb * (.75 + .25 * free) + Math.cos(s.step * 2) * .002 * w;
      // Poses that take the gun off target.
      if (sp > .001) { const k = pistol ? .55 : 1; P.x += (pistol ? -.02 : -.02) * sp + Math.sin(s.step) * .020 * sp; P.y += (pistol ? -.03 : .012) * sp - Math.abs(Math.cos(s.step)) * .015 * sp; P.z += (pistol ? .05 : -.06) * sp; R.y += (.86 * k + Math.sin(s.step) * .05) * sp; R.x += (pistol ? .5 : -.20) * sp; R.z += (.20 + Math.sin(s.step) * .06) * sp; }
      if (s.slide > .001) { P.x -= .03 * s.slide * free; P.y -= .012 * s.slide * free; R.z += .36 * s.slide * free; R.y += .10 * s.slide * free; }
      const wall = s.blocked * (1 - ads * .3); if (wall > .001) { P.z += .15 * wall; P.y -= .05 * wall; P.x -= .02 * wall; R.x += (pistol ? .55 : .95) * wall; R.y += .22 * wall; }
      const swap = clamp(view.swap); if (swap > 0) { const k = ease(swap); P.y -= .26 * k; P.x += .03 * k; R.x -= .85 * k; R.z += .35 * k; }
      P.y -= .34 * s.low; R.x -= .75 * s.low; P.z += .06 * s.low;
      const mel = view.melee > 0 ? 1 - view.melee : 0; if (mel) { const k = bump(mel, 0, .16, .62, 1); P.x += .07 * k; P.y -= .10 * k; P.z += .06 * k; R.y -= .35 * k; R.z -= .5 * k; }
      // Reload: k runs 0..1. The left hand takes the magazine out, fetches a new one and seats it.
      const k = view.reload, mag = gun.parts.mag, bolt = gun.parts.bolt, slide = gun.parts.slide; let off = 0, handMag = 0, handBolt = 0, pump = 0, load = 0;
      for (const n in gun.rest) if (n !== "native") gun.parts[n].position.copy(gun.rest[n]);
      if (bolt) bolt.rotation.set(0, 0, 0);
      if (k > 0 && view.shell) { load = Math.sin(clamp(k) * Math.PI); const hold = clamp(k * 6); P.y += .012 * hold; R.z += .42 * hold; R.x += .18 * hold; P.x -= .03 * hold; R.x += load * .02; }
      else if (k > 0) {
        const out = bump(k, .02, .16, .78, .97), late = view.empty ? bump(k, .74, .82, .88, .95) : 0; P.y += (.03 - .015 * late) * out; P.x -= .035 * out; P.z += .02 * out; P.z -= .13 * late; P.x += .02 * late; R.x += (.30 - .16 * late) * out; R.z += (pistol ? .32 : -.38) * out; R.y += (pistol ? .12 : .20) * out; R.x += Math.sin(clamp((k - .60) / .08) * Math.PI) * .07; P.y += Math.sin(clamp((k - .60) / .08) * Math.PI) * .008;
        off = ease((k - .20) / .16) * (1 - ease((k - .48) / .15)); handMag = bump(k, .07, .18, view.empty ? .68 : .74, view.empty ? .78 : .92); handBolt = late;
        if (mag) { mag.position.y -= off * .30; mag.position.x -= off * .05; mag.position.z += off * .06; mag.visible = off < .97; }
        const pull = view.empty ? bump(k, .80, .855, .87, .90) : 0; if (bolt && id !== "longbow") bolt.position.z += pull * .055; if (slide) slide.position.z += view.empty && k < .84 ? .028 : 0;
        if (id === "longbow" && bolt) { const z = view.empty ? bump(k, .72, .80, .86, .93) : 0; bolt.rotation.z = z * 1.0; bolt.position.z += ease((z - .4) / .6) * .075; handBolt = 0; }
      } else if (mag) mag.visible = true;
      if (!(k > 0) && slide) slide.position.z += view.mag === 0 ? .028 : Math.max(0, .03 - s.shot * .5);
      if (!(k > 0) && bolt && ["bx14", "koi9", "vectors"].includes(id)) bolt.position.z += Math.max(0, .035 - s.shot * .75);
      if (id === "breach12" && bolt && s.shot < .72 && !(k > 0)) { pump = bump(s.shot, .20, .33, .38, .52); bolt.position.z += pump * .085; R.x += pump * .06; R.z -= pump * .05; P.y -= pump * .008; }
      let work = 0; if (id === "longbow" && bolt && s.shot < 1.1 && !(k > 0) && view.mag > 0) { work = bump(s.shot, .28, .42, .78, .94); const pull = bump(s.shot, .42, .54, .58, .72); bolt.rotation.z = work * 1.0; bolt.position.z += pull * .075; R.z += work * .16 * (1 - ads * .4); P.y -= work * .010; }

      gp.copy(P); gq.setFromEuler(R); gun.root.position.copy(gp); gun.root.quaternion.copy(gq); if (gun.lens) { gun.lens.material.uniforms.uEye.value.copy(gp).negate().applyQuaternion(inv.copy(gq).invert()).sub(gun.lens.position); }
      const at = (out, p) => out.fromArray(p).applyQuaternion(gq).add(gp);
      // Right hand.
      wr.set(.004, -.030, .012).applyQuaternion(gq).add(gp); qr.copy(gq).multiply(gripR);
      if (work > .001 || id === "longbow" && k > .7 && view.empty) { const z = work || bump(k, .70, .78, .88, .97); bolt.updateMatrix(); a.set(.075, -.012, 0).applyMatrix4(bolt.matrix); wr.lerp(a.applyQuaternion(gq).add(gp), z); }
      // Left hand.
      const l = gun.left; tl.fromArray(l); if (gun.grip) { tl.y += .0; ql.copy(gq).multiply(gun.grip > .5 ? gripPole : gripUnder); if (gun.grip < .5) tl.y -= .012; else tl.x -= .004; } else if (pistol && id === "m9") { tl.set(-.012, -.088, -.012); ql.copy(gq).multiply(gripCup); } else { tl.y -= .030; tl.x -= .006; ql.copy(gq).multiply(gripUnder); }
      if (pump) tl.z += pump * .085; wl.copy(tl).applyQuaternion(gq).add(gp);
      if (load > .001) { a.set(0, .012, -.10).applyQuaternion(gq).add(gp); a.y -= .035 - .03 * load; a.x -= .02 * (1 - load); wl.lerp(a, clamp(k * 5)); ql.slerp(qt.copy(gq).multiply(gripUnder), .5); }
      if (handMag > .001 && mag) { a.copy(mag.position); a.y += (mag.userData.drop ?? -.1) * .72; a.z += id === "m9" ? .02 : 0; wl.lerp(a.applyQuaternion(gq).add(gp), handMag); ql.slerp(qt.copy(gq).multiply(gripMag), handMag); }
      if (handBolt > .001) { const o = slide ?? bolt; if (o) { a.copy(o.position); if (slide) { a.y += .034; a.z += .005; } else { a.x -= .03; a.y += .008; } wl.lerp(a.applyQuaternion(gq).add(gp), handBolt); } }
      // Off-hand work that leaves the gun: frag, knife and ledges.
      frag.visible = knife.visible = false; let elbowL = .0;
      if (view.throwing > 0) { const f = 1 - view.throwing, wind = ease(f / .34), go = ease((f - .42) / .16), rest = ease((f - .66) / .34); wl.set(-.24 + .06 * wind + .16 * go, -.30 + .25 * wind - .5 * rest, -.50 + .06 * wind - .22 * go); ql.copy(gripThrow); frag.visible = f < .50; frag.position.copy(wl).add(a.set(.012, .045, -.03)); frag.rotation.set(0, .4, .2); elbowL = .12; }
      else if (mel) { const f = mel, x = ease((f - .08) / .22), out = ease((f - .5) / .5); wl.set(-.24 + .36 * x, -.10 - .05 * x - .3 * out, -.38 - .16 * Math.sin(clamp(f / .55) * Math.PI)); ql.copy(gripStab); knife.visible = true; knife.quaternion.copy(blade); knife.position.copy(wl); knife.rotateZ(.6 - x * .9); knife.translateZ(-.05); }
      else if (view.mantle > 0) { const f = 1 - view.mantle, down = ease((f - .1) / .75); wl.set(-.19, .02 - .34 * down, -.42 + .10 * down); wr.set(.19, .02 - .34 * down, -.42 + .10 * down); ql.copy(gripLedge); qr.copy(gripLedgeR); }
      place("r", wr, qr, c.set(.24 + wr.x * .3, -.44 + s.sprint * .05 - .30 * ads * (pistol ?? 0), .10).clone()); place("l", wl, ql, c.set(-.26 + wl.x * .25, -.50 + elbowL - .30 * ads * (pistol ?? 0) - .1 * handBolt, .04).clone());
      // Muzzle, light and laser.
      at(a, gun.muzzle); flash.position.copy(a); flash.quaternion.copy(gq); muzzleW.copy(a).applyQuaternion(root.quaternion); ejectW.copy(at(b, gun.eject)).applyQuaternion(root.quaternion);
      const life = s.shot < .045 && !s.quiet ? 1 - s.shot / .045 : 0; flash.visible = life > 0; if (life) { flame.uniforms.a.value = life; flame.uniforms.s.value = s.seed; flash.scale.setScalar((id === "breach12" || id === "longbow" ? 1.5 : pistol ? .75 : 1) * (.8 + life * .35)); }
      rig.uFlash.value.set(muzzleW.x, muzzleW.y, muzzleW.z, life * 7);
      beam.visible = Boolean(gun.beam) && s.low < .3 && swap < .4; if (beam.visible) { beam.position.copy(at(a, gun.beam)); beam.quaternion.copy(gq); }
      gun.root.visible = !(gun.scoped && view.ads > .93); if (!gun.root.visible) for (const o in limbs) limbs[o].visible = false; else for (const o in limbs) limbs[o].visible = true;
    },
    dispose() { guns.forEach(g => g.dispose()); own.forEach(m => m.dispose()); card.dispose(); flame.dispose(); beam.geometry.dispose(); beam.material.dispose(); },
  };
}
