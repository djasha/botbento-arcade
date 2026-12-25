import * as T from "three";
import { detailPalette } from "../../world-craft.js";
import { useFilmic } from "../../pbr-craft.js";
import { meta } from "./meta.js";
import { createRace, ordinal, GRID } from "./sim.js";
import { kartModel, animate, garage, kick, motionState, slipstream, prepare as prepareKarts } from "./karts.js";
import { createHud, hudArt, shellEdges, cupPanel } from "./hud.js";
import { ITEMS } from "./items.js";
import { clamp, LAPS, wrap } from "./tracks.js";
import { world, place, prepareTrackArt } from "./world.js";
import { createAudio } from "./audio.js";
export { createAsset } from "./karts.js";
export const prepare = () => Promise.all([prepareKarts(), prepareTrackArt()]);

function shadow() {
  const size = 64,
    bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const r = ((x - 32) ** 2 + (y - 32) ** 2) / 1024;
      const tire = ((Math.abs(x-32)-16.4)/5.4)**2 + ((Math.abs(y-32)-13.7)/4.1)**2;
      bytes[(y * size + x) * 4 + 3] = Math.max(Math.max(0, 1 - r * r) * 157, 235*Math.exp(-tire));
    }
  const tex = new T.DataTexture(bytes, size, size);
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
const { lerp } = T.MathUtils;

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
  const brake = [0, 0];
  // Events only leave a mark. Sound and springs follow in render(), so a
  // restored run can replay thousands of ticks without either.
  let audio = null,
    rigs = null;
  function event(k, kind, value) {
    audio?.event(k, kind, value);
    if (rigs) kick(rigs[k.id], kind, value);
  }
  const { s, step, reset, inspect, botPolicy, status } = createRace({ seed, options, finish, event });
  const { track } = s;
  audio = createAudio({ ...options, rumble: options.rumble ?? rumble }, sound, slots, track.index);
  const oldFog = scene.fog, original = { fov: camera.fov, far: camera.far, aspect: camera.aspect };
  const restore = useFilmic(renderer, 1.12);
  const detail = detailPalette(quality === "high");
  const course = world(scene, track, quality === "high", detail);
  const { root } = course,
    cache = {};
  const characters = meta.coop.characters;
  const colors = ["", "", "#ffc737", "#ff55a7", "#57ec8c", "#9660ff", "#ff6546", "#32ccff"];
  rigs = s.karts.map(({ id }) => {
    const choice = id === 0 ? options.character : id === 1 ? (options.partner ?? options.opponent) : null;
    const driver = characters.find((c) => c.id === choice) ?? characters[id % 4];
    const accent =
      id === 0 && options.accent && options.accent !== meta.accent ? options.accent : colors[id] || driver.accent;
    const rig = kartModel(driver.id, accent, cache);
    rig.accent = accent;
    rig.pose = { p: new T.Vector3() };
    rig.frame = new T.Group();
    // The batch reads these pivots directly. Neither camera needs to
    // traverse the hierarchy again when building its render list.
    rig.frame.visible = false;
    rig.frame.add(rig.root);
    root.add(rig.frame);
    return rig;
  });
  const crew = garage(root, rigs, shadow(), quality === "high", detail);
  const ribbon = slipstream(root, [rigs[0].accent, rigs[1].accent]);
  const art = renderer && register ? hudArt(track) : null;
  const covered = shellEdges(renderer?.domElement);
  const eyes = slots.map((id, i) => ({
    id,
    camera: i ? camera.clone() : camera,
    hud: art && createHud(art, id),
    // Smoothed in track space, so the distance to the kart never shimmers.
    x: 0,
    lift: 0,
    sway: 0,
    back: 0,
    kick: 0,
    boost: 0,
    fov: 61,
  }));
  let ready = true,
    t = 0,
    snap = true;
  const target = { p: new T.Vector3() }, chase = { p: new T.Vector3() };
  const previous = rigs.map(() => ({ steer: 0, spin: 0, vy: 0 }));
  function capture() {
    for (let i = 0; i < previous.length; i++) {
      const k = s.karts[i], last = previous[i];
      last.steer = k.steer;
      last.spin = k.spin;
      last.vy = k.vy;
    }
  }
  function settle() {
    for (const rig of rigs) Object.assign(rig.motion, motionState());
  }
  // The player stops its frame loop after the last tick. Keep a bounded
  // presentation-only encore alive behind the result card.
  let podium = false, elapsed = 0, frame = 0, stamp = 0, winners = 0;
  const overlay = renderer?.domElement?.closest?.(".stage")?.querySelector("#overlay");
  const championship = overlay && options.mode !== "botvbot" ? cupPanel(overlay, s, options, slots) : null;
  let restoreCard;
  function stopPodium() {
    if (frame) cancelAnimationFrame(frame);
    frame = elapsed = 0;
    if (podium) crew.resetPaper();
    podium = false;
    restoreCard?.();
    restoreCard = null;
  }
  function encore(now) {
    frame = 0;
    render(clamp((now - stamp) / 1000, 0, 0.067), "ended");
    stage.draw();
  }
  function victory(dt, motion) {
    if (!podium) {
      podium = true;
      championship?.result();
      const [p, q] = s.karts;
      const winner = s.solo ? s.karts.findIndex((k) => k.rank === 1) : p.rank < q.rank ? 0 : 1;
      winners = s.coop ? 3 : 1 << winner;
      if (overlay) {
        const { backdropFilter, justifyContent, alignItems } = overlay.style;
        restoreCard = () => Object.assign(overlay.style, { backdropFilter, justifyContent, alignItems });
        overlay.style.backdropFilter = "none";
      }
    }
    elapsed = motion ? Math.min(9, elapsed + dt) : 9;
    if (elapsed < 9 && stage?.draw && !frame && typeof requestAnimationFrame === "function") {
      stamp = performance.now();
      frame = requestAnimationFrame(encore);
    }
    const angle = motion ? 0.84 * Math.cos(Math.PI * elapsed / 9) : 0.32;
    const radius = s.coop ? 10 : 7.6;
    camera.position.copy(track.pose(1 + radius * Math.cos(angle), radius * Math.sin(angle), 3.4, chase).p);
    camera.lookAt(track.pose(1, 0, 1.95, target).p);
    camera.fov = 47;
    camera.updateProjectionMatrix();
  }
  function render(dt = 0, state = "ready", alpha = 1) {
    if (state !== "ended" && podium) stopPodium();
    if (ready !== (state === "ready")) snap = true;
    ready = state === "ready";
    if (snap) settle();
    const motion = reducedMotion ? 0 : 1;
    t += dt * motion;
    if (state === "ended" && s.ended) victory(dt, motion);
    audio.update(s, state);
    course.animate(t, s, alpha);
    for (const eye of eyes) eye.d = rigDistance(eye.id, alpha);
    for (let i = 0; i < 8; i++) {
      const k = s.karts[i],
        rig = rigs[i],
        last = previous[i];
      if (podium && !(winners & (1 << i))) continue;
      const d = podium ? 1 : lerp(k.prevD, k.d, alpha),
        x = podium ? (s.coop ? (i ? 2.05 : -2.05) : 0) : lerp(k.prevX, k.x, alpha);
      let h = lerp(k.prevH, k.h, alpha);
      // Follow the inclined deck until the simulation applies the launch.
      for (const ramp of track.ramps) {
        const approach = ramp.d - wrap(d, track.length);
        if (approach > 0 && approach < 6 && (ramp.big || Math.abs(x - ramp.x) < 3.4))
          h = Math.max(h, 1.05 * (1 - approach / 6));
      }
      if (podium) h = motion * 0.68 * Math.abs(Math.sin(elapsed * 5.2 + i));
      rig.d = d;
      rig.x = x;
      place(rig.frame, track.pose(d, x, 0.115, rig.pose));
      rig.frame.position.y += h - 0.064;
      if (!ready && s.tick > 0 && s.tick < GRID) {
        // Interpolate the idling suspension while all eight grid slots stay fixed.
        const phase = s.tick * 0.8 + i;
        rig.frame.position.y += motion * lerp(Math.sin(phase - 0.8), Math.sin(phase), alpha) * (k.rev ? 0.038 : 0.016);
      }
      const spin = k.spin > last.spin ? k.spin : lerp(last.spin, k.spin, alpha);
      animate(rig, k, t, dt, motion, lerp(last.steer, k.steer, alpha), h, spin);
      if (podium) {
        rig.root.position.y = 0;
        rig.head.rotation.z = motion * Math.sin(elapsed * 5 + i) * 0.21;
      } else if (h) rig.root.rotation.x += clamp(lerp(last.vy, k.vy, alpha) * 0.02, -0.2, 0.26);
      let near = Infinity;
      if (!ready) for (const eye of eyes) near = Math.min(near, Math.abs(wrap(d - eye.d + half, track.length) - half));
      crew.place(rig, k, t, motion, h, ready || podium ? 0 : near);
      if (podium && motion) crew.celebrate(rig, elapsed);
    }
    if (podium) {
      ribbon.mesh.visible = false;
      return;
    }
    slip(dt, motion);
    for (const eye of eyes) aim(eye, dt, motion);
    snap = false;
  }
  const half = track.length / 2;
  const rigDistance = (id, alpha) => lerp(s.karts[id].prevD, s.karts[id].d, alpha);

  function slip(dt, motion) {
    const { uniforms: u, mesh } = ribbon,
      [a, b] = rigs;
    const gap = Math.abs(a.d - b.d),
      on = !ready && s.coop && (s.link > 2 || s.sync > 92) && gap < 24;
    // Side by side there is no wake to show.
    const wake = clamp((gap - 2.2) / 2.4, 0, 1);
    u.flare.value = wake * Math.max(0, (s.sync - 92) / 73);
    u.power.value += ((on ? (wake * s.link) / 100 : 0) - u.power.value) * (dt ? 1 - Math.exp(-dt * 9) : 1);
    u.time.value = t;
    // Allocate the strip's buffers on the grid, even while the team is
    // side by side. A zero draw range submits no triangles.
    mesh.visible = ready || (on && wake > 0);
    mesh.geometry.setDrawRange(0, ready ? 0 : Infinity);
    if (ready || !mesh.visible) return;
    // From the leader's wing to the follower's nose, curving with the road.
    const reach = Math.min(1.5, gap * 0.3) * Math.sign(b.d - a.d || 1);
    u.a.value.copy(track.pose(a.d + reach, a.x, 0.95, target).p).y += a.frame.position.y - a.pose.p.y;
    u.b.value.copy(track.pose(b.d - reach, b.x, 0.95, target).p).y += b.frame.position.y - b.pose.p.y;
    const middle = track.pose((a.d + b.d) / 2, (a.x + b.x) / 2, 1.25 + motion * 0.12 * Math.sin(t * 5), target).p;
    // The control point that puts the halfway mark of the curve on the road's line.
    u.c.value.copy(middle).multiplyScalar(2).addScaledVector(u.a.value, -0.5).addScaledVector(u.b.value, -0.5);
  }

  const follow = (rate, dt) => (snap ? 1 : 1 - Math.exp(-dt * rate));
  function aim(eye, dt, motion) {
    const { id, camera: cam } = eye,
      rig = rigs[id],
      k = s.karts[id];
    cam.far = scene.fog.far + 10;
    if (ready) {
      const wide = cam.aspect > 1.15;
      cam.fov = wide ? 46 : 54;
      cam.position.copy(track.pose(wide ? 3.46 : 4.4, -5.25 + Math.sin(t * 0.38) * 0.37, 2.44, chase).p);
      cam.lookAt(track.pose(-3.6, wide ? -1.06 : -2, 1.69, target).p);
      cam.updateProjectionMatrix();
      return;
    }
    const groundY = rig.pose.p.y - 0.115,
      lift = rig.frame.position.y - groundY;
    // Turbo punches the lens wide at once, then settles while the boost lasts.
    if (motion && k.boost > eye.boost + 8) eye.kick = 1;
    eye.boost = k.boost;
    eye.kick *= Math.exp(-dt * 4.2);
    const rush = motion * (k.boost ? 10 : Math.max(0, k.speed) * 0.09);
    eye.x += (rig.x * 0.92 - eye.x) * follow(16, dt);
    eye.lift += (lift - eye.lift) * follow(15, dt);
    eye.sway += (rig.motion.drift * motion - eye.sway) * follow(5, dt);
    eye.back += (motion * (k.boost ? 0.55 : 0) - eye.back) * follow(6, dt);
    const back = track.pose(rig.d - 7.7 - eye.back - eye.kick * 0.5, eye.x - eye.sway * 0.9, 4.45, chase).p;
    back.y = Math.max(back.y, groundY + 4.15) + eye.lift * 0.63;
    const look = track.pose(rig.d + 3.1, rig.x * 0.6 + eye.x * 0.38 + eye.sway * 0.75, 2.02, target).p;
    look.y += eye.lift * 0.93 + rig.motion.squash * 0.35;
    cam.position.copy(back);
    cam.lookAt(look);
    eye.fov += (61 + rush - eye.fov) * follow(9, dt);
    cam.fov = eye.fov + eye.kick * 5;
    if (!register) cam.updateProjectionMatrix();
  }
  const size = new T.Vector2(),
    view = new T.Vector4(),
    scissor = new T.Vector4(),
    clear = new T.Color();
  function draw() {
    // render() already placed everything that moves. Walking the whole course
    // again for each view would only repeat that work.
    const walk = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    try {
      if (ready || podium) {
        crew.show(podium ? ~winners : 0);
        if (podium) {
          // Leave the visible half of the canvas for the winners.
          const { x: w, y: h } = renderer.getSize(size);
          const wide = overlay && w >= 960, tall = overlay && !wide && h >= 880;
          if (overlay) {
            overlay.style.justifyContent = wide ? "flex-start" : "center";
            overlay.style.alignItems = tall ? "flex-end" : "center";
          }
          camera.aspect = w / h;
          camera.fov = Math.max(47, 2 * Math.atan(0.43 / camera.aspect) * 180 / Math.PI);
          camera.updateProjectionMatrix();
          if (wide) camera.projectionMatrix.elements[8] = -0.47;
          if (tall) camera.projectionMatrix.elements[9] = -0.51;
          camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        }
        course.selectDetail(camera);
        renderer.render(scene, camera);
      } else views();
    } finally {
      scene.matrixWorldAutoUpdate = walk;
    }
  }
  function views() {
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
      const shell = covered(w, h),
        beside = split && landscape;
      for (const eye of eyes) {
        const width = split && landscape ? Math.max(1, Math.floor(w / 2) - 2) : w;
        const height = split && !landscape ? Math.max(1, Math.floor(h / 2) - 2) : h;
        const x = split && landscape && eye.id ? w - width : 0;
        const y = split && !landscape && !eye.id ? h - height : 0;
        renderer.setViewport(x, y, width, height);
        renderer.setScissor(x, y, width, height);
        const above = y + height === h ? shell.top : 0, below = y ? 0 : shell.bottom;
        eye.camera.aspect = width / height;
        eye.camera.updateProjectionMatrix();
        // Keep the driver's wheels clear of the pedals in short views.
        if (below > height * .14) {
          eye.camera.projectionMatrix.elements[9] = -Math.min(.32, 2 * (below / height - .14));
          eye.camera.projectionMatrixInverse.copy(eye.camera.projectionMatrix).invert();
        }
        // Hide trailing opponents between this camera and its driver only.
        // A rival passing the other camera must remain visible on that pass.
        const driver = rigs[eye.id];
        let hidden = 0;
        for (let i = 0; i < 8; i++) {
          if (i === eye.id) continue;
          const behind = driver.d - rigs[i].d;
          // Close to the lens a kart fills the frame from further to the side.
          const blocking = behind > 1.6 && behind < 10 && Math.abs(rigs[i].x - driver.x) < (behind > 3.2 ? 7 : 3.5);
          if (blocking || s.karts[i].done) hidden |= 1 << i;
        }
        crew.show(hidden);
        course.selectDetail(eye.camera);
        renderer.render(scene, eye.camera);
        eye.hud?.draw(renderer, s, width, height, above, below, beside ? 1 - 2 * eye.id : 0);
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
  // Scenery never moves, so its matrices are final here.
  root.updateMatrixWorld(true);
  renderer?.compile?.(scene, camera);
  // compile() links programs but leaves culled road and sand maps untouched.
  // Upload them before the first bend, including the normal maps and HUD.
  if (renderer?.initTexture) {
    const maps = new Set();
    root.traverse(({ material }) => {
      if (!material) return;
      maps.add(material.map);
      maps.add(material.normalMap);
      maps.add(material.uniforms?.panorama?.value);
    });
    maps.add(art?.material.uniforms.sheet.value);
    for (const map of maps) if (map?.image) renderer.initTexture(map);
  }
  eyes[0].hud?.compile(renderer);
  return {
    reset() {
      stopPodium();
      reset();
      brake.fill(0);
      capture();
      audio.reset();
      snap = true;
      t = 0;
    },
    // Map only live samples, before the shell records or sends them. Countdown
    // revs are manual, and the other local seat always owns its own pedals.
    mapInput(sample, device, seat = 0) {
      const touch = device == null ? options.isTouch : device === "touch";
      if (s.tick < GRID) {
        // A steady trigger pull must stay unbroken through digital encoding.
        if (sample.y > 0) sample.y = +(sample.y > .25);
      } else if (touch && (!split || seat === 0) && sample.y >= 0) sample.y = 1;
      // The wire format has one brake bit. Spread partial LT pressure over
      // ticks per seat, with immediate bite and enough duty to beat idle gas.
      if (device === "gamepad" && sample.y < 0 && sample.y > -1) {
        brake[seat] += .35 - .65 * sample.y;
        sample.y = brake[seat] > 0 ? -1 : 0;
        brake[seat] += sample.y;
      } else brake[seat] = 0;
      return sample;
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
        primary: split ? ordinal(k.rank) + " · " + ordinal(s.karts[1].rank) : ordinal(k.rank) + "/8",
        secondary: (split ? Math.max(k.lap, s.karts[1].lap) : k.lap) + " / " + LAPS,
        // Each view already shows its own state. Only a full-screen race needs
        // a line from the shell.
        hint: split
          ? undefined
          : k.done
            ? "Waiting at the finish"
            : k.item >= 0 && !k.roulette
              ? "Use your " + ITEMS[k.item][0]
              : undefined,
      };
    },
    dispose() {
      if (!root.parent) return;
      restore();
      detail.dispose();
      stopPodium();
      covered.dispose();
      championship?.dispose();
      register?.(null);
      audio.dispose();
      for (const eye of eyes) eye.hud?.dispose();
      art?.dispose();
      const disposed = new Set();
      function release(v) {
        if (v && !disposed.has(v)) {
          disposed.add(v);
          v.dispose?.();
        }
      }
      root.traverse((m) => {
        if (m.isInstancedMesh || m.isBatchedMesh) release(m);
        release(m.shadow);
        if (!m.isBatchedMesh) release(m.geometry);
        release(m.material?.map);
        release(m.material?.normalMap);
        release(m.material?.uniforms?.panorama?.value);
        release(m.material);
      });
      scene.remove(root);
      scene.fog = oldFog;
      Object.assign(camera, original);
      camera.updateProjectionMatrix();
    },
  };
}
