// Cameras and the final picture. Two sprites share one camera while they stay
// close. When they part, that single picture is cut down the middle and each
// half glides to its own camera, so no frame ever jumps.
import * as THREE from "three";
import { MOODS } from "./world.js";

const { min, max, abs, sqrt, sin, cos, tan, exp, round } = Math;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v)), ease = t => t * t * (3 - 2 * t);
export const PART = 13.6, JOIN = 11.2, FOV = 44;
const OFFSET = [0, 5.1, 9.4], AHEAD = [0, .9, -3.1];

const FULL = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
const pass = (uniforms, fragmentShader, more) => new THREE.ShaderMaterial({ uniforms, vertexShader: FULL, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...more });

export function createView({ renderer, scene, camera, U, high, mode, localHero, swap = 0, reducedMotion, prepareEye }) {
  const saved = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, auto: renderer.shadowMap.autoUpdate, fov: camera.fov, near: camera.near, far: camera.far };
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.autoUpdate = false;
  const rigs = { shared: rig(), own: [rig(), rig()] }, eyes = [new THREE.PerspectiveCamera(FOV, 1, .1, 900), new THREE.PerspectiveCamera(FOV, 1, .1, 900)];
  function rig() { return { pos: new THREE.Vector3(), at: new THREE.Vector3(), fresh: true, zoom: 1 }; }
  const v = new THREE.Vector3(), w = new THREE.Vector3(), readyPos = new THREE.Vector3(), readyAt = new THREE.Vector3();
  let width = 1, height = 1, ratio = 1, k = 0, wide = true, parted = false, intro = 1, awe = 0, finale = 0, shake = 0, heroes = [null, null], local = localHero;
  const single = mode !== "local2p" && mode !== "botvbot";

  // -- post ------------------------------------------------------------------
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), stage = new THREE.Scene();
  quad.frustumCulled = false; stage.add(quad);
  const makeTarget = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const hdr = high ? makeTarget({ depthBuffer: true, samples: 0 }) : null, mips = high ? Array.from({ length: 2 }, () => [makeTarget(), makeTarget()]) : [];
  const down = high && pass({ uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel; uniform float uFirst;
    void main() { vec3 c = vec3(0.); for (int y = -1; y <= 1; y+=2) for (int x = -1; x <= 1; x+=2) { float w = .25; vec3 s = min(texture2D(uMap, vUv + vec2(x, y) * (.5 * uTexel)).rgb, vec3(24.)); if (uFirst > .5) { float l = max(s.r, max(s.g, s.b)); w /= 1. + l; s *= smoothstep(1.5, 2.8, l); } c += s * w; } gl_FragColor = vec4(c, 1.); }`);
  const up = high && pass({ uMap: { value: null }, uUnder: { value: null }, uTexel: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D uMap, uUnder; uniform vec2 uTexel;
    void main() { vec3 c = vec3(0.); for (int y = -1; y <= 1; y+=2) for (int x = -1; x <= 1; x+=2) c += texture2D(uMap, vUv + vec2(x, y) * (.5 * uTexel)).rgb; gl_FragColor = vec4(c * .2125 + texture2D(uUnder, vUv).rgb, 1.); }`);
  const grade = high && pass({ uMap: { value: null }, uBloom: { value: null }, uTime: U.uTime, uGlowAmount: { value: .3 }, uWarm: { value: 0 } }, `varying vec2 vUv; uniform sampler2D uMap, uBloom; uniform float uTime, uGlowAmount, uWarm;
    void main() {
      vec3 c = texture2D(uMap, vUv).rgb + texture2D(uBloom, vUv).rgb * uGlowAmount;
      vec2 q = vUv - .5; c *= 1. - dot(q, q) * .55;
      float l = dot(c, vec3(.25, .65, .1)); c = max(vec3(0.), mix(vec3(l), c, 1.27)); c *= mix(.8, 1., smoothstep(0., .45, l)); // deeper shade, same light
      c = mix(c, c * vec3(1.1, 1.01, .92), uWarm);
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor.rgb += (n - .5) / 255.;
    }`, { toneMapped: true });
  const seam = pass({ uPower: { value: 0 }, uAcross: { value: 1 }, uSize: { value: new THREE.Vector2() }, uTime: U.uTime }, `varying vec2 vUv; uniform float uPower, uAcross, uTime; uniform vec2 uSize;
    void main() { vec2 p = (vUv - .5) * uSize; float d = uAcross > .5 ? p.x : p.y, a = uAcross > .5 ? vUv.y : 1. - vUv.x; d += sin(a * 9. + uTime * .9) * .6;
      float core = exp(-d * d * .55), soft = exp(-abs(d) * .16) * .5; vec3 c = mix(vec3(.35, .95, .86), vec3(1., .72, .34), smoothstep(.1, .9, a + sin(uTime * .6) * .12));
      float ends = smoothstep(0., .08, a) * smoothstep(1., .92, a) * .5 + .5;
      gl_FragColor = vec4(mix(c, vec3(1., .97, .9), core * .75), clamp((core + soft) * uPower * ends, 0., 1.)); }`, { transparent: true });

  function blit(material, target) { quad.material = material; renderer.setRenderTarget(target); renderer.render(stage, flat); }

  // -- cameras ---------------------------------------------------------------
  const damp = (a, b, rate, dt) => a + (b - a) * (1 - exp(-rate * dt));
  function follow(r, x, y, z, zoom, dt, raise) {
    r.zoom = r.fresh ? zoom : damp(r.zoom, zoom, 2.2, dt);
    // Portrait screens and thin halves step back to keep the same width in view.
    const thin = max(1, .92 / max(.42, frameAspect())) ** .75, d = r.zoom * thin;
    v.set(x * .82 + OFFSET[0], y + OFFSET[1] * d - raise * 2.1, z + OFFSET[2] * d + raise * 1.5); w.set(x * .9 + AHEAD[0], y + AHEAD[1] + raise * 4.4, z + AHEAD[2] * (1 + raise));
    if (r.fresh) { r.pos.copy(v); r.at.copy(w); r.fresh = false; return; }
    r.pos.set(damp(r.pos.x, v.x, 4.2, dt), damp(r.pos.y, v.y, 3.1, dt), damp(r.pos.z, v.z, 4.6, dt)); r.at.set(damp(r.at.x, w.x, 5, dt), damp(r.at.y, w.y, 3.4, dt), damp(r.at.z, w.z, 5.2, dt));
  }
  const frameAspect = () => width / height * (single ? 1 : 1 + ease(k) * (wide ? -.5 : 1));

  function update({ pip, lumi, active, dt, time, ready, ended, mood, chapter, phase, beat }) {
    heroes[0] = pip; heroes[1] = lumi; local = mode === "solo" ? active : localHero;
    renderer.toneMappingExposure = MOODS[mood].exposure;
    const giant = mood === "sanctuary", near = z => giant ? clamp((-62 - z) / 12) : 0, dx = pip.x - lumi.x, dy = pip.y - lumi.y, dz = pip.z - lumi.z, gap = sqrt(dx * dx * .8 + dy * dy * 1.3 + dz * dz);
    awe = damp(awe, giant && phase !== "play" ? 1 : 0, .9, dt);
    follow(rigs.shared, (pip.x + lumi.x) / 2, (pip.y + lumi.y) / 2, (pip.z + lumi.z) / 2 + abs(dz) * .1, .98 + max(0, gap - 3.5) * .062, dt, near((pip.z + lumi.z) / 2));
    heroes.forEach((h, i) => {
      const m = i ? pip : lumi, lean = single ? clamp(1.35 - gap / 11, 0, .3) : 0;
      follow(rigs.own[i], h.x + (m.x - h.x) * lean, h.y + clamp(m.y - h.y, -2, 2) * lean, h.z + clamp(m.z - h.z, -5, 5) * lean, 1, dt, near(h.z));
    });
    if (!single) {
      if (parted ? gap < JOIN : gap > PART) parted = !parted;
      if (ready || phase !== "play") parted = false;
      k = clamp(k + (parted ? 1 : -1) * dt / (reducedMotion ? .25 : .85));
    }
    // The opening picture: a low, slow look at the lantern and the arch.
    intro = ready ? 1 : clamp(intro - dt / 1.7);
    const sway = reducedMotion ? 0 : 1, portrait = max(1, 1.12 / (width / height));
    if (giant) { readyPos.set(1.2 + sin(time * .11) * .8 * sway, 1.35, 5 + 5.6 * portrait); readyAt.set(0, 1.75, -3); }
    else if (mood === "aqueduct") { readyPos.set(sin(time * .11) * .9 * sway, 1.45, 5 + 5.4 * portrait); readyAt.set(0, 1.95, -4); }
    else { readyPos.set(.35 + sin(time * .13) * .75 * sway, 1.42 + sin(time * .17) * .12 * sway, .4 + 6.5 * portrait); readyAt.set(0, 1.62, -1.6); }
    finale = damp(finale, ended ? 1 : 0, 1, dt); shake = max(0, shake - dt * 1.8);
    // HUD projection uses this frame's interpolated focus, even before draw().
    if (single || k <= .001) {
      aim(eyes[0], single ? local : 0, 0, time);
      eyes[0].clearViewOffset(); eyes[0].updateProjectionMatrix(); eyes[0].updateMatrixWorld();
    }
  }

  const target = new THREE.Vector3(), from = new THREE.Vector3();
  function aim(eye, i, amount, time) {
    const a = rigs.shared, b = rigs.own[i], t = single ? 1 : ease(amount);
    from.lerpVectors(a.pos, b.pos, t); target.lerpVectors(a.at, b.at, t);
    if (awe > .001) { const q = ease(clamp(awe)); from.lerp(v.set(sin(time * .12) * 3, 10.4, -63), q); target.lerp(w.set(0, 12.6, -96), q); }
    if (intro > 0) { const q = ease(intro); from.lerp(readyPos, q); target.lerp(readyAt, q); }
    if (shake > 0) { from.x += sin(time * 61) * shake * .06; from.y += cos(time * 53) * shake * .06; }
    eye.position.copy(from); eye.up.set(0, 1, 0); eye.lookAt(target);
    eye.fov = FOV - intro * 4; eye.aspect = width / height;
  }
  const areaOf = (i, out) => { // CSS pixels, y from the top
    if (wide) { const half = round(width / 2 * ratio) / ratio; return i ? out.set(half, 0, width - half, height) : out.set(0, 0, half, height); }
    const half = round(height / 2 * ratio) / ratio; return i ? out.set(0, half, width, height - half) : out.set(0, 0, width, half);
  };
  const box = new THREE.Vector4();
  function frame(eye, i, whole) {
    U.uPeek.value.forEach((p, n) => { const h = heroes?.[n], show = h && !h.down && intro < .5 && awe < .3 && (whole && !single || n === (single ? local : (i ^ swap))); if (h) p.set(h.x, h.y + .7, h.z, show ? 1.45 : 0); });
    if (whole) view(0, 0, width, height);
    else {
      const a = areaOf(i, box), t = ease(k), cx = (width - a.z) / 2, cy = (height - a.w) / 2;
      eye.setViewOffset(width, height, a.x + (cx - a.x) * t, a.y + (cy - a.y) * t, a.z, a.w);
      view(a.x, height - a.y - a.w, a.z, a.w);
    }
    eye.updateMatrixWorld(); prepareEye(eye, whole);
    renderer.render(scene, eye);
  }
  function view(x, y, w2, h2) {
    if (hdr) { hdr.viewport.set(x * ratio, y * ratio, w2 * ratio, h2 * ratio).round(); hdr.scissor.copy(hdr.viewport); hdr.scissorTest = true; renderer.setRenderTarget(hdr); }
    else { renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setViewport(x, y, w2, h2); renderer.setScissor(x, y, w2, h2); }
  }
  function draw() {
    if (!heroes[0]) return;
    const time = U.uTime.value, split = !single && k > .001;
    renderer.shadowMap.needsUpdate = true;
    const info = renderer.info, auto = info.autoReset; info.autoReset = false; info.reset();
    try {
      if (split) for (const i of [0, 1]) { aim(eyes[i], i ^ swap, k, time); frame(eyes[i], i, false); }
      else frame(eyes[0], 0, true);
      camera.position.copy(eyes[0].position); camera.quaternion.copy(eyes[0].quaternion);
      if (hdr) {
        hdr.scissorTest = false;
        let map = hdr.texture, tw = hdr.width, th = hdr.height;
        // Split already shades two views. Keep the quarter-resolution glow
        // and skip the wider bloom's two extra passes while the seam is up.
        const levels = split ? 1 : mips.length;
        for (let i = 0; i < levels; i++) {
          const [a] = mips[i];
          down.uniforms.uMap.value = map; down.uniforms.uTexel.value.set(1 / tw, 1 / th); down.uniforms.uFirst.value = i ? 0 : 1; blit(down, a); map = a.texture; tw = a.width; th = a.height;
        }
        for (let i = levels - 2; i >= 0; i--) { up.uniforms.uMap.value = map; up.uniforms.uTexel.value.set(1 / tw, 1 / th); up.uniforms.uUnder.value = mips[i][0].texture; blit(up, mips[i][1]); map = mips[i][1].texture; tw = mips[i][1].width; th = mips[i][1].height; }
        renderer.setScissorTest(false); renderer.setViewport(0, 0, width, height);
        grade.uniforms.uMap.value = hdr.texture; grade.uniforms.uBloom.value = map; grade.uniforms.uWarm.value = finale; blit(grade, null);
      }
      if (split) {
        // The divider: a thread of both sprites' light along the cut.
        const pad = 26, cw = width / 2, ch = height / 2, clear = renderer.autoClear;
        renderer.setRenderTarget(null); renderer.setViewport(0, 0, width, height); renderer.setScissorTest(true);
        if (wide) renderer.setScissor(cw - pad, 0, pad * 2, height); else renderer.setScissor(0, ch - pad, width, pad * 2);
        seam.uniforms.uPower.value = ease(k) * .95; seam.uniforms.uAcross.value = wide ? 1 : 0; seam.uniforms.uSize.value.set(width, height);
        renderer.autoClear = false; try { blit(seam, null); } finally { renderer.autoClear = clear; }
      }
    } finally { info.autoReset = auto; renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, width, height); renderer.setScissor(0, 0, width, height); }
  }
  draw.resize = (cssW, cssH, dpr) => {
    width = max(1, cssW); height = max(1, cssH); ratio = dpr || 1; wide = width >= height * .95;
    if (!hdr) return;
    const pw = max(2, Math.floor(width * ratio)), ph = max(2, Math.floor(height * ratio));
    if (hdr.width === pw && hdr.height === ph) return;
    hdr.setSize(pw, ph); mips.forEach(([a, b], i) => { const s = 2 ** (i + 2), mw = max(2, pw / s | 0), mh = max(2, ph / s | 0); a.setSize(mw, mh); b.setSize(mw, mh); });
  };
  draw.pixelRatio = (scale = 1, share = 1) => { const c = renderer.domElement, area = max(1, (c.clientWidth || width) * (c.clientHeight || height)); return scale * share * min(globalThis.devicePixelRatio || 1, high ? 1.6 : 1.1, sqrt((high ? 1_800_000 : 1_000_000) / area)); };
  let disposed = false;
  draw.dispose = () => {
    if (disposed) return;
    disposed = true;
    renderer.toneMapping = saved.tone; renderer.toneMappingExposure = saved.exposure; renderer.shadowMap.autoUpdate = saved.auto; renderer.setScissorTest(false);
    camera.fov = saved.fov; camera.near = saved.near; camera.far = saved.far; camera.clearViewOffset(); camera.updateProjectionMatrix();
    hdr?.dispose(); for (const m of mips) for (const t of m) t.dispose(); for (const m of [down, up, grade, seam]) m && m.dispose(); quad.geometry.dispose();
  };

  /** Where a world point lands in a hero's view: -1..1, y up, z < 1 in front. */
  function project(x, y, z, out) { const eye = eyes[0]; return out.set(x, y, z).project(eye); }
  return {
    draw, update, project, eyes,
    warm() {
      // Tone mapping and output colour space depend on the bound target.
      // Both eyes share programs. Compile the divider even while still unified.
      const savedTarget = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(hdr);
        renderer.compile(scene, camera);
        if (hdr) {
          for (const material of [down, up]) { quad.material = material; renderer.compile(stage, flat); }
          renderer.setRenderTarget(null); quad.material = grade; renderer.compile(stage, flat);
        }
        if (!single) { quad.material = seam; renderer.compile(stage, flat); }
      } finally { renderer.setRenderTarget(savedTarget); }
    },
    get split() { return k; }, get wide() { return wide; }, get local() { return local; },
    shake(p) { if (!reducedMotion) shake = min(1, shake + p); },
    cut() { rigs.shared.fresh = rigs.own[0].fresh = rigs.own[1].fresh = true; k = 0; parted = false; awe = 0; },
    pixels: () => height * ratio / (2 * tan(FOV * Math.PI / 360)),
  };
}
