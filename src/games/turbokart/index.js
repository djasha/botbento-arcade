import * as T from "three";
import { meta } from "./meta.js";
import { createRace, ordinal } from "./sim.js";
import { kartModel, effects } from "./karts.js";
import { createHud } from "./hud.js";
import { world, place } from "./world.js";
import { createAudio } from "./audio.js";
export { createAsset, prepare } from "./karts.js";

function shadow() {
  const size = 64,
    bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = ((x - 32) ** 2 + (y - 32) ** 2) / 1024;
      bytes[(y * size + x) * 4 + 3] = Math.max(0, 1 - r * r) * 164;
    }
  const tex = new T.DataTexture(bytes, size, size);
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
}

export function createGame({
  scene,
  camera,
  renderer,
  stage,
  setDraw,
  seed,
  options = {},
  quality = "high",
  reducedMotion = false,
  finish,
  sound = () => {},
  rumble,
}) {
  const register = stage?.setDraw?.bind(stage) ?? setDraw;
  const mode = options.coopMode ?? options.mode;
  const split = mode === "local2p";
  const slot = (mode === "online2p" || mode === "pvp") && options.localSlot === 1 ? 1 : 0;
  const slots = split ? [0, 1] : [slot];
  const audio = createAudio({ ...options, rumble: options.rumble ?? rumble }, sound, slots);
  const { s, step, reset, inspect, botPolicy, status } = createRace({ seed, options, finish, event: audio.event });
  const { track } = s;
  const course = world(scene, track, quality === "high");
  const { root } = course,
    cache = {},
    blob = shadow(),
    plane = new T.PlaneGeometry(3.9, 4.4).rotateX(-Math.PI / 2);
  const characters = meta.coop.characters;
  const colors = ["", "", "#ffc737", "#ff55a7", "#57ec8c", "#9660ff", "#ff6546", "#32ccff"];
  const rigs = s.karts.map(({ id }) => {
    const choice = id === 0 ? options.character : id === 1 ? (options.partner ?? options.opponent) : null;
    const driver = characters.find((c) => c.id === choice) ?? characters[id % 4];
    const accent =
      id === 0 && options.accent && options.accent !== meta.accent ? options.accent : colors[id] || driver.accent;
    const rig = kartModel(driver.id, accent, cache);
    rig.animate = effects(rig);
    rig.pose = { p: new T.Vector3() };
    rig.shadow = new T.Mesh(plane, blob);
    rig.frame = new T.Group();
    rig.frame.add(rig.root);
    root.add(rig.frame, rig.shadow);
    return rig;
  });
  const link = new T.Mesh(new T.CylinderGeometry(0.082, 0.082, 1, 7), new T.MeshBasicMaterial({ color: 0x50ffe5 }));
  root.add(link);
  const eyes = slots.map((id, i) => ({
    id,
    camera: i ? camera.clone() : camera,
    hud: renderer && register ? createHud(track) : null,
  }));
  let ready = true,
    t = 0,
    snap = true;
  const up = new T.Vector3(0, 1, 0), direction = new T.Vector3();
  const target = { p: new T.Vector3() }, chase = { p: new T.Vector3() };
  const previous = rigs.map(() => ({ steer: 0, spin: 0, drift: 0, vy: 0 }));
  function capture() {
    for (let i = 0; i < previous.length; i++) {
      const k = s.karts[i], last = previous[i];
      last.steer = k.steer;
      last.spin = k.spin;
      last.drift = k.drift;
      last.vy = k.vy;
    }
  }
  function render(dt = 0, state = "ready", alpha = 1) {
    if (ready !== (state === "ready")) snap = true;
    ready = state === "ready";
    const motion = reducedMotion ? 0 : 1;
    t += dt * motion;
    audio.update(s.karts, state === "play");
    course.animate(t, s, alpha);
    for (const k of s.karts) {
      const rig = rigs[k.id];
      const d = T.MathUtils.lerp(k.prevD, k.d, alpha),
        x = T.MathUtils.lerp(k.prevX, k.x, alpha);
      let h = T.MathUtils.lerp(k.prevH, k.h, alpha);
      // Follow the inclined deck before the simulation applies the launch impulse.
      for (const ramp of track.ramps) {
        const approach = ramp.d - (((d % track.length) + track.length) % track.length);
        if (approach > 0 && approach < 6 && (ramp.big || Math.abs(x - ramp.x) < 3.4)) h += 1.05 * (1 - approach / 6);
      }
      rig.d = d;
      rig.x = x;
      const ground = track.pose(d, x, 0.115, rig.pose);
      place(rig.shadow, ground);
      place(rig.frame, ground);
      rig.frame.position.y += h - 0.064;
      rig.frame.visible = rig.shadow.visible = ready || !k.done || slots.includes(k.id);
      const last = previous[k.id];
      const steer = T.MathUtils.lerp(last.steer, k.steer, alpha);
      const drift = T.MathUtils.lerp(last.drift, k.drift, alpha);
      const spin = k.spin > last.spin ? k.spin : T.MathUtils.lerp(last.spin, k.spin, alpha);
      rig.root.rotation.y = spin ? (Math.PI * 2 * spin) / 32 : -steer * 0.17 - drift * 0.32;
      rig.root.rotation.x = h ? Math.min(0.24, T.MathUtils.lerp(last.vy, k.vy, alpha) * 0.016) : 0;
      rig.animate(k, t, motion, d, steer, drift);
    }
    const a = rigs[0].frame.position,
      b = rigs[1].frame.position;
    link.visible = s.coop && (s.link > 2 || s.sync > 98) && a.distanceTo(b) < 20;
    if (link.visible) {
      link.position.lerpVectors(a, b, 0.5).y += 0.85;
      link.quaternion.setFromUnitVectors(up, direction.subVectors(b, a).normalize());
      link.scale.y = a.distanceTo(b);
    }
    for (const { id, camera: cam } of eyes) {
      const rig = rigs[id],
        k = s.karts[id];
      cam.far = 900;
      if (ready) {
        const wide = cam.aspect > 1.15;
        cam.fov = wide ? 44 : 54;
        cam.position.copy(track.pose(wide ? 3.46 : 4.4, -5.25 + Math.sin(t * 0.38) * 0.58, 2.44, chase).p);
        cam.lookAt(track.pose(-3.6, wide ? -1.06 : -2, 1.56, target).p);
      } else {
        const fov = 61 + motion * (k.boost ? 10 : Math.max(0, k.speed) * 0.06);
        cam.fov = T.MathUtils.lerp(cam.fov, fov, snap ? 1 : 1 - Math.exp(-dt * 10));
        const { d, x } = rig;
        const groundY = rig.pose.p.y - 0.115;
        const aim = track.pose(d + 3.1, x * 0.96, 2.02, target).p;
        const lift = rig.frame.position.y - groundY;
        const back = track.pose(d - 7.85, x * 0.92, 4.45, chase).p;
        back.y = Math.max(back.y, groundY + 4.15) + lift * 0.63;
        aim.y += lift * 0.93;
        cam.position.lerp(back, snap || cam.position.distanceToSquared(back) > 16 ? 1 : 1 - Math.exp(-dt * 24));
        cam.lookAt(aim);
      }
      cam.updateProjectionMatrix();
    }
    snap = false;
  }
  const size = new T.Vector2(),
    view = new T.Vector4(),
    scissor = new T.Vector4(),
    clear = new T.Color();
  function draw() {
    if (ready) {
      renderer.render(scene, camera);
      return;
    }
    const { x: w, y: h } = renderer.getSize(size);
    const landscape = w >= h,
      auto = renderer.autoClear,
      test = renderer.getScissorTest(),
      opacity = renderer.getClearAlpha();
    renderer.getViewport(view);
    renderer.getScissor(scissor);
    renderer.getClearColor(clear);
    try {
      renderer.autoClear = false;
      renderer.setScissorTest(false);
      renderer.setClearColor(0x17152e, 1);
      renderer.clear();
      renderer.setScissorTest(true);
      for (const eye of eyes) {
        const width = split && landscape ? Math.max(1, Math.floor(w / 2) - 2) : w;
        const height = split && !landscape ? Math.max(1, Math.floor(h / 2) - 2) : h;
        const x = split && landscape && eye.id ? w - width : 0;
        const y = split && !landscape && !eye.id ? h - height : 0;
        renderer.setViewport(x, y, width, height);
        renderer.setScissor(x, y, width, height);
        eye.camera.aspect = width / height;
        eye.camera.updateProjectionMatrix();
        // Hide trailing opponents between this camera and its driver only.
        // A rival passing the other camera must remain visible on that pass.
        const driver = rigs[eye.id];
        for (let i = 0; i < rigs.length; i++) {
          const rig = rigs[i];
          const behind = driver.d - rig.d;
          const blocking = behind > 1.6 && behind < 10 && Math.abs(rig.x - driver.x) < 3.5;
          rig.frame.visible = rig.shadow.visible = i === eye.id || (!blocking && !s.karts[i].done);
        }
        renderer.render(scene, eye.camera);
        eye.hud?.draw(renderer, s, eye.id, width / height, split);
      }
    } finally {
      renderer.setScissorTest(test);
      renderer.setViewport(view);
      renderer.setScissor(scissor);
      renderer.setClearColor(clear, opacity);
      renderer.autoClear = auto;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  if (split)
    draw.pixelRatio = (scale = 1, share = 1) => {
      const { clientWidth: w, clientHeight: h } = renderer.domElement;
      return (
        scale *
        share *
        Math.min(
          globalThis.devicePixelRatio || 1,
          quality === "high" ? 1.35 : 1,
          Math.sqrt((quality === "high" ? 2000000 : 1150000) / Math.max(1, w * h)),
        )
      );
    };
  if (renderer) register?.(draw);
  render();
  renderer?.compile?.(scene, camera);
  return {
    reset() {
      reset();
      capture();
      snap = true;
      t = 0;
    },
    update(dt, p1, p2) {
      capture();
      step(p1, p2);
    },
    render,
    inspect,
    botPolicy,
    status() {
      const k = s.karts[slot];
      return {
        ...status(),
        primary: ordinal(k.rank) + "/8",
        secondary: k.lap + " / 3",
        hint: k.done
          ? "Waiting at the finish"
          : s.sync > 110
            ? "Sync boost!"
            : k.item >= 0
              ? "Use your item"
              : undefined,
      };
    },
    dispose() {
      register?.(null);
      audio.dispose();
      for (const eye of eyes) eye.hud?.dispose();
      const disposed = new Set();
      function release(v) {
        if (v && !disposed.has(v)) {
          disposed.add(v);
          v.dispose?.();
        }
      }
      root.traverse((m) => {
        if (m.isInstancedMesh) release(m);
        release(m.geometry);
        release(m.material?.map);
        release(m.material?.normalMap);
        release(m.material?.uniforms?.panorama?.value);
        release(m.material);
      });
      scene.remove(root);
      scene.fog = null;
    },
  };
}
