// Turntable for the Gunsmith and the operator picker. Drawn into the frame
// before grading, so finishes look exactly as they do in a match.
import * as THREE from "three";
import { buildGun } from "./gunmodel.js";
import { createOperators } from "./operators.js";
import { lightRig } from "./world.js";
import { cleanBuild } from "./weapons.js";
import { gunModel, canStream } from "./assets.js";

export function createPreview({ theatre, pack, canvas, motion = true }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, .05, 20), rig = lightRig(), stand = new THREE.Group(), size = new THREE.Vector3(), box = new THREE.Box3(), center = new THREE.Vector3();
  scene.add(stand); scene.environment = theatre.map.environment; scene.environmentIntensity = .55; if (!scene.environment) scene.add(new THREE.HemisphereLight(0xdbe8ff, 0x6b5a48, 2.2));
  const lamp = (color, power, x, y, z) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); scene.add(l, l.target); };
  lamp(0xffe3c0, 3.6, -2, 3, 2.5); lamp(0x6fe4dc, 3.2, 3, 1.4, -2.6); lamp(0xff8a4a, 2.2, -3, .4, -2.4);
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexShader: "varying vec2 u;void main(){u=uv*2.-1.;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: "varying vec2 u;void main(){float r=dot(u*vec2(.92,1.),u*vec2(.92,1.));gl_FragColor=vec4(vec3(.012,.016,.022),smoothstep(1.25,.1,r)*.74);}" }));
  backdrop.renderOrder = -10; backdrop.frustumCulled = false; scene.add(backdrop);
  let gun = null, ops = null, key = "", spin = .5, drag = null, want = null, time = 0, pose = null, kick = 1;
  function fit(w, h, aspect) { const t = Math.tan(camera.fov * Math.PI / 360); return Math.max(h / 2 / t, w / 2 / t / aspect); }
  function build() {
    gun?.dispose(); gun?.root.removeFromParent(); gun = null; stand.clear();
    gun = buildGun(pack, want.weapon, cleanBuild(want.weapon, want.build), { camo: want.camo, rig }); gun.root.visible = true; stand.add(gun.root); stand.rotation.set(0, 0, 0); stand.updateMatrixWorld(true); box.setFromObject(gun.root); box.getCenter(center); box.getSize(size); gun.root.position.sub(center);
  }
  function show(next) {
    want = next; const post = theatre.post; if (!next || !post) { if (post) post.overlay = null; return; }
    const r = canvas.getBoundingClientRect(), a = next.rect, width = Math.max(1, Math.min(a.right, r.right) - Math.max(a.left, r.left)), height = Math.max(1, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)); camera.aspect = width / height;
    post.overlay = { scene, camera, x: Math.max(0, a.left - r.left), y: Math.max(0, a.top - r.top), width, height };
    const id = next.weapon ? [next.weapon, JSON.stringify(next.build), next.camo, Boolean(pack?.[next.weapon]), Boolean(pack?.skins)].join() : "op" + next.look;
    if (id === key) return; const same = next.weapon && key.startsWith(next.weapon + ","); key = id; kick = same ? .35 : 1;
    if (next.weapon) {
      if (ops) ops.group.visible = false; build();
      if (canStream() && !pack?.[next.weapon]) gunModel(next.weapon).then(() => { if (want?.weapon === next.weapon) { key = ""; show(want); } }, () => {});
    } else {
      gun?.dispose(); gun?.root.removeFromParent(); gun = null; ops ??= createOperators({ scene, pack, rig, camera, capacity: 1, bodies: 1 }); ops.group.visible = true; ops.clear();
      pose = { id: 0, look: next.look, team: 1, x: 0, y: -.92, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun: "bx14", fit: { optic: "holo", muzzle: "standard" }, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100 };
    }
  }
  function update(dt) {
    if (!want) return; time += dt; kick *= Math.exp(-dt * 5); if (!drag && motion) spin += dt * .32;
    if (gun) { const yaw = Math.PI / 2 + Math.sin(spin) * .62 + (drag?.turn ?? turned) + kick * .8; stand.rotation.set(0, yaw, 0); const d = fit(size.z * 1.12, size.z * .62, camera.aspect) + .1; camera.position.set(0, size.z * .10, d * (1 - kick * .08)); camera.lookAt(0, 0, 0); }
    else if (ops) { pose.yaw = Math.PI + Math.sin(spin) * .5 + (drag?.turn ?? turned); ops.update([pose], dt, time, { hidden: -1, view: 1, camera }); camera.position.set(0, .12, fit(1.15, 2.04, camera.aspect)); camera.lookAt(0, -.02, 0); }
    camera.updateProjectionMatrix();
  }
  let turned = 0;
  const inside = e => { const r = want?.rect; return r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  const down = e => { if (inside(e) && !e.target.closest("button,input")) drag = { x: e.clientX, from: turned, turn: turned }; }, move = e => { if (drag) drag.turn = drag.from + (e.clientX - drag.x) * .01; }, up = () => { if (drag) { turned = drag.turn; drag = null; } };
  addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  return { show, update, get active() { return Boolean(want); }, dispose() { if (theatre.post) theatre.post.overlay = null; removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); gun?.dispose(); ops?.dispose(); backdrop.geometry.dispose(); backdrop.material.dispose(); } };
}
