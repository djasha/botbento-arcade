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
  scene.add(stand); scene.environment = theatre.map.environment; scene.environmentIntensity = 1.5; if (!scene.environment) scene.add(new THREE.HemisphereLight(0xdbe8ff, 0x6b5a48, 2.2));
  const lights = [];
  const lamp = (color, power, x, y, z) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); scene.add(l, l.target); lights.push(l); };
  lamp(0xfff0dc, 5.2, -2.4, 3, 2.4); lamp(0xbfd8e6, 1.9, 2.5, .6, 3); lamp(0x6fe4dc, 6, 3, 1.4, -2.6); lamp(0xff9a4a, 5, -3, .4, -2.4);
  // A dark studio replaces the scenery: a soft pool of light behind the model and
  // broad panels on the wall, leaning like the slash in the wordmark.
  const at = { value: new THREE.Vector3(.5, .5, 1.6) }, backdrop = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { at }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `uniform vec3 at;varying vec2 u;
    float lamp(vec2 p,vec2 c){p-=c;return exp(-dot(p,p)*6.);}
    void main(){vec2 p=(u-at.xy)*vec2(at.z,1.);float r=length(p*vec2(.62,1.)),pool=exp(-r*r*7.),s=(p.x-p.y*.51)*3.4,f=fract(s),w=fwidth(s);
      float seam=smoothstep(w*2.,w*.5,min(f,1.-f)),face=mix(.88,1.12,f)*(1.+.07*sin(floor(s)*2.4));
      vec3 c=mix(vec3(.010,.014,.018),vec3(.105,.135,.155),pool)*face;c=c*(1.-.45*seam)+vec3(.03,.045,.05)*smoothstep(w*4.,w*2.,abs(f-w*3.))*pool;
      c+=(vec3(.20,.095,.02)*lamp(p,vec2(-.55,-.35))+vec3(.01,.12,.115)*lamp(p,vec2(.6,.3)))*.34*face;
      gl_FragColor=vec4(c,1.);}` });
  let gun = null, ops = null, key = "", spin = .5, drag = null, want = null, time = 0, pose = null, kick = 1;
  function fit(w, h, aspect) { const t = Math.tan(camera.fov * Math.PI / 360); return Math.max(h / 2 / t, w / 2 / t / aspect); }
  function build() {
    gun?.dispose(); gun?.root.removeFromParent(); gun = null; stand.clear();
    gun = buildGun(pack, want.weapon, cleanBuild(want.weapon, want.build), { camo: want.camo, rig }); gun.root.visible = true; stand.add(gun.root); stand.rotation.set(0, 0, 0); stand.updateMatrixWorld(true); box.setFromObject(gun.root); box.getCenter(center); box.getSize(size); gun.root.position.sub(center);
  }
  function show(next) {
    want = next; const post = theatre.post; if (!next || !post) { if (post) post.overlay = null; return; }
    const r = canvas.getBoundingClientRect(), a = next.rect, width = Math.max(1, Math.min(a.right, r.right) - Math.max(a.left, r.left)), height = Math.max(1, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)); camera.aspect = width / height;
    post.overlay = { back: next.hero ? null : { material: backdrop, at }, soft: Boolean(next.hero), scene, camera, x: Math.max(0, a.left - r.left), y: Math.max(0, a.top - r.top), width, height };
    if (next.hero) { const h = next.hero; camera.setViewOffset(width, height, width / 2 - (h.left + h.width / 2 - a.left), 0, width, height); } else camera.clearViewOffset();
    const id = next.hero ? ["hero", next.look, next.gun, JSON.stringify(next.build)].join() : next.weapon ? [next.weapon, JSON.stringify(next.build), next.camo, Boolean(pack?.[next.weapon]), Boolean(pack?.skins)].join() : "op" + next.look;
    if (id === key) return; const same = next.weapon && key.startsWith(next.weapon + ","); key = id; kick = same ? .35 : 1;
    scene.environmentIntensity = next.weapon ? 1.5 : .73;
    // The hero stands in the evening street: sun over the shoulder, soft sky from the front.
    const powers = next.weapon ? [5.2, 1.9, 6, 5] : next.hero ? [2.9, 1.5, 6.5, 1.4] : [3.15, 1.14, 3.4, .9];
    lights.forEach((light, i) => { light.intensity = powers[i]; });
    lights[3].position.set(-3, .4, next.weapon ? -2.4 : -5.2); lights[2].color.set(next.hero ? 0xffb26b : 0x6fe4dc); lights[3].color.set(next.hero ? 0x7fd8e6 : 0xff9a4a);
    if (next.weapon) {
      if (ops) ops.group.visible = false; build();
      if (canStream() && !pack?.[next.weapon]) gunModel(next.weapon).then(() => { if (want?.weapon === next.weapon) { key = ""; show(want); } }, () => {});
    } else {
      gun?.dispose(); gun?.root.removeFromParent(); gun = null; ops ??= createOperators({ scene, pack, rig, camera, capacity: 1, bodies: 1 }); ops.group.visible = true; ops.clear();
      pose = { id: 0, look: next.look, team: 1, x: 0, y: -.92, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun: next.gun ?? "bx14", fit: next.build ?? { optic: "holo", muzzle: "standard" }, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100 };
    }
  }
  function update(dt) {
    if (!want) return; time += dt; kick *= Math.exp(-dt * 5); if (!drag && motion) spin += dt * .32;
    if (gun) { const yaw = Math.PI / 2 + Math.sin(spin) * .62 + (drag?.turn ?? turned) + kick * .8; stand.rotation.set(0, yaw, 0); const d = fit(size.z * 1.12, size.z * .62, camera.aspect) + .1; camera.position.set(0, size.z * .10, d * (1 - kick * .08)); camera.lookAt(0, 0, 0); }
    else if (ops) {
      pose.yaw = want.hero ? Math.PI - .34 + Math.sin(spin * .6) * .06 : Math.PI + Math.sin(spin) * .5 + (drag?.turn ?? turned);
      ops.update([pose], dt, time, { hidden: -1, view: 1, camera });
      const tall = want.hero ? 1.36 : framing, centerY = (want.hero ? 1.02 : .97) - tall * .5;
      camera.position.set(0, centerY + (want.hero ? .1 : .29), fit(want.hero ? .5 : .95, tall, camera.aspect)); camera.lookAt(0, centerY, 0);
    }
    camera.updateProjectionMatrix();
  }
  let turned = 0, framing = 1.54;
  const inside = e => { const r = want?.rect; return r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  const down = e => { if (inside(e) && !want.hero && !e.target.closest("button,input")) drag = { x: e.clientX, from: turned, turn: turned }; }, move = e => { if (drag) drag.turn = drag.from + (e.clientX - drag.x) * .01; }, up = () => { if (drag) { turned = drag.turn; drag = null; } };
  // Zoom about the top of the portrait so boots and face can both be inspected.
  const zoom = e => {
    if (want?.weapon || want?.hero || !inside(e) || e.ctrlKey || e.target.closest("button,input")) return;
    framing = THREE.MathUtils.clamp(framing + .001 * e.deltaY, .67, 2.08);
  };
  addEventListener("wheel", zoom, { passive: true });
  addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  return { show, update, get active() { return Boolean(want); }, dispose() { if (theatre.post) theatre.post.overlay = null; removeEventListener("wheel", zoom); removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); gun?.dispose(); ops?.dispose(); backdrop.dispose(); } };
}
