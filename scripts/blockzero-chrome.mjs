// Optional local captures and browser checks for Block Zero. Needs Playwright and Chrome.
// Start `npx vite --port 5391`, then pass any of:
//   --shots <folder>  staged gameplay, menu and mid-motion captures at 1920×1080
//   --ui <folder>     desktop and touch Quick Play layout, controls and team chat
//   --smaa            capture with 4x MSAA + SMAA
//   --covers          public/covers/blockzero*.webp and the poster
//   --online          three browser clients, WebRTC, directory, chat and quick play
//   --portraits dir   lobby, all operators and gallery at desktop and phone widths
//   --fps             uncapped frame times, draw calls and simulation cost
//   --load            cold navigation to a rendered lobby at BASE
//   --previews        refresh all three map thumbnails
//   --software        use SwiftShader for compatibility checks on trusted local builds
// A comma list after --only picks scenes by name. NVIDIA=1 asks Linux for the discrete GPU.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { ACESFilmicToneMapping } from "three";

const from = process.env.PLAYWRIGHT_PATH, playwright = await import(from ? pathToFileURL(path.join(from, "index.js")).href : "playwright");
const { chromium } = playwright.default ?? playwright;
const base = process.env.BASE || `http://127.0.0.1:${process.env.PORT || "5391"}/`, flag = name => process.argv.includes(name), after = name => process.argv[process.argv.indexOf(name) + 1];
const only = flag("--only") ? after("--only").split(",") : null, errors = [];
const gpu = flag("--software") ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--disable-gpu-compositing"] :
  process.platform === "linux" ? ["--use-angle=gl-egl"] : ["--use-angle=d3d11"];
const nvidia = process.env.NVIDIA ? { __NV_PRIME_RENDER_OFFLOAD: "1", __GLX_VENDOR_LIBRARY_NAME: "nvidia", __EGL_VENDOR_LIBRARY_FILENAMES: "/usr/share/glvnd/egl_vendor.d/10_nvidia.json" } : {};
const launch = (free = false, args = []) => chromium.launch({ executablePath: process.env.CHROME, channel: process.env.PLAYWRIGHT_CHANNEL || undefined, args: [...args, ...gpu, "--enable-gpu", "--ignore-gpu-blocklist", ...(free ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])], env: { ...process.env, ...nvidia } });

function listen(page, name) {
  page.on("pageerror", e => errors.push(`${name}: ${e.stack ?? e}`));
  page.on("console", m => { if (m.type() === "error" && !/^Failed to load resource/.test(m.text()) || m.type() === "warning" && /WebGL|THREE|shader/i.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  page.on("response", r => { if (r.status() >= 400 && new URL(r.url()).pathname !== "/favicon.ico") errors.push(`${name}: ${r.status()} ${r.url()}`); });
  page.on("request", r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) errors.push(`${name}: outside request ${r.url()}`); });
}
/** Opens the lobby with a chosen profile and waits until everything is drawn. */
async function lobby(browser, { name = "page", size = { width: 1920, height: 1080 }, profile = {}, context = {}, page: old } = {}) {
  const page = old ?? await (await browser.newContext({ viewport: size, ...context })).newPage(); listen(page, name);
  await page.addInitScript(p => localStorage.setItem("blockzero.profile.v1", JSON.stringify(p)), { name: "Layla", look: 0, xp: 5200, ...profile, stats: { kills: 412, deaths: 260, wins: 31, matches: 58, ...profile.stats } });
  await page.goto(base + "?game=blockzero"); await page.waitForFunction(() => document.querySelector(".stage")?.dataset.live === "lobby", null, { timeout: 60000 });
  await page.waitForTimeout(700); return page;
}

/** Runs in the page: plays a real match in which chosen operators follow a script. */
async function direct(spec) {
  const root = document.querySelector(".stage"), bz = root.blockzero, BTN = { fire: 1, ads: 2, jump: 4, sprint: 8, crouch: 16, reload: 32, frag: 64, melee: 128 };
  await bz.start({ mode: spec.mode ?? "tdm", map: spec.map ?? "testsite", difficulty: "standard" });
  if (bz.state !== "match") throw Error("Match did not start: "+bz.state);
  const m = bz.match, step = m.step, cast = new Map(), frame = bz.frame; let tick = 0; bz.input?.unlock?.();
  const pick = v => typeof v === "function" ? v(tick) : v, between = (v, t) => v === true || Array.isArray(v) && (Array.isArray(v[0]) ? v.some(r => t >= r[0] && t < r[1]) : t >= v[0] && t < v[1]);
  for (const p of m.list) { p.shield = 0; if (!spec.cast.some(c => c.id === p.id) && !spec.lively) { p.x = p.id % 2 ? 31 : -31; p.z = 12 + p.id * .4; p.parked = true; } }
  for (const c of spec.cast) {
    const p = m.byId(c.id); cast.set(c.id, c); [p.x, p.y, p.z] = c.at.length > 2 ? c.at : [c.at[0], 0, c.at[1]]; p.vx = p.vy = p.vz = 0; p.hp = c.hp ?? 100; Object.assign(p, c.set);
    if (c.gun) m.arm(p, { primary: c.gun, builds: { [c.gun]: c.build ?? {} } }); if (c.name) p.name = c.name;
  }
  if (spec.score) m.score.splice(0, 2, ...spec.score); if (spec.time) { m.tick = Math.round(spec.time * 120); m.time = spec.time; }
  for (const [id, stats] of Object.entries(spec.stats ?? {})) Object.assign(m.byId(Number(id)), stats);
  function order(p, c) {
    const t = pick(c.aim), e = typeof t === "number" ? m.byId(t) : null, x = e ? e.x : t?.[0] ?? p.x, y = e ? e.y + e.height * (c.zones?.find(([end]) => tick < end)?.[1] ?? c.high ?? .72) : t?.[1] ?? p.y + 1.6, z = e ? e.z : t?.[2] ?? p.z - 1, dx = x - p.x, dz = z - p.z;
    let buttons = 0; for (const [k, v] of Object.entries(c.hold ?? {})) if (between(v, tick)) buttons |= BTN[k];
    const drift = c.drift ? Math.sin(tick * .05) * c.drift : 0, go = c.go?.find(g => tick >= g[0] && tick < g[1]);
    return { moveX: go?.[2] ?? 0, moveZ: go?.[3] ?? 0, yaw: Math.atan2(-dx, -dz) + drift - (c.steady ? p.ky : 0), pitch: Math.atan2(y - p.y - (p.height - .17), Math.hypot(dx, dz)) - (c.steady ? p.kp : 0) + (c.tilt ?? 0), buttons, slot: c.slot && tick === c.slot[0] ? c.slot[1] : -1, streak: c.streak && tick === c.streak[0] ? c.streak[1] : -1 };
  }
  m.step = () => {
    const commands = {}; for (const p of m.list) { const c = cast.get(p.id); if (c && (!c.until || tick < c.until)) commands[p.id] = order(p, c); else if (p.parked) commands[p.id] = { moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0, slot: -1, streak: -1 }; }
    if (commands[0]) { bz.look.yaw = commands[0].yaw; bz.look.pitch = commands[0].pitch; } for (const [at, id, set] of spec.cues ?? []) if (at === tick) Object.assign(m.byId(id), set);
    tick++; return step(commands);
  };
  const waiting = []; let limit = 0;
  bz.frame = dt => { if (tick >= limit) { waiting.splice(0).forEach(f => f()); return; } frame(Math.min(dt, 1 / 60)); };
  return window.scene = { bz, m, until: n => new Promise(done => { limit = n; waiting.push(() => requestAnimationFrame(() => requestAnimationFrame(done))); }), state: () => { const p = m.byId(0); return { tick, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), hp: Math.round(p.hp), ads: +p.ads.toFixed(2), slide: +p.slide.toFixed(2), height: +p.height.toFixed(2), kills: p.kills, mag: p.guns[p.gun].mag }; } }, true;
}

const ar = { primary: "bx14", secondary: "m9", builds: { bx14: { optic: "reflex", muzzle: "compensator", underbarrel: "foregrip", magazine: "standard" } } };
const lively = { score: [31, 27], time: 184, stats: { 0: { kills: 9, deaths: 4, assists: 3, score: 1240 }, 2: { kills: 7, deaths: 5, score: 860 }, 1: { kills: 8, deaths: 6, score: 990 } } };
// Every scene is a real match: only the listed operators follow a script.
export const scenes = {
  cargo: { ...lively, loadout: ar, shots:[86], cast:[{id:0,at:[-3.6,2.6],aim:[3.7,1.58,3.7]}] },
  sedan: { ...lively, loadout: ar, shots:[86], cast:[{id:0,at:[-10,-9],aim:[-4.7,1,-14.5]}] },
  wire: { ...lively, loadout: ar, shots:[86], cast:[{id:0,at:[-11.9,3.2,-4.9],aim:[-7,5.4,-14.5]}] },
  asphalt: { ...lively, loadout: ar, shots:[86], cast:[{id:0,at:[-.3,4.3],aim:[-.2,.1,1.4]}] },
  cabin: { ...lively, loadout: ar, shots:[86], cast:[{id:0,at:[-2.45,.42,-8.3],aim:[-1.2,1.87,-.4]}] },
  interior: { ...lively, loadout: ar, shots:[86], cast:[{id:0,at:[-15.4,2.3],aim:[-17,1.4,-5]}] },
  overlook: { ...lively, loadout: ar, shots:[98], cast:[{id:0,at:[-11.95,3.2,.6],aim:[3,5.6,3]}] },
  yard: { ...lively, loadout: ar, map:"depot", shots:[98], cast:[{id:0,at:[7,2.8,5],aim:[-17,7.8,16]}] },
  skyline: { ...lively, loadout: ar, map:"skydeck", shots:[98], cast:[{id:0,at:[3.65,3,3.9],aim:[9,5.35,-17]}] },
  street: { ...lively, loadout: ar, shots: [130], cast: [{id:0, at:[-8.5,5.4], aim:[0,2.16,-6]}] },
  zones: { ...lively, loadout: ar, shots: [57,105,153,178], cast: [
    { id:0, at:[-7.75,5.8], aim:1, steady:true, zones:[[82,.24],[130,.71],[240,.92]], hold:{ads:true,fire:[[52,54],[100,102],[148,150]]} },
    { id:1, at:[-7.2,1.2], aim:0, hp:100 }] },
  helmet: { ...lively, loadout: ar, shots:[75,121,155], cast:[
    { id:0, at:[-7.75,5.8], aim:1, high:.92, steady:true, hold:{ads:true,fire:[[70,72],[116,118]]} },
    { id:1, at:[-7.2,1.2], aim:0 }] },
  duel: { ...lively, loadout: ar, shots: [70,82,94,102], cast: [
    { id:0, at:[-7.8,1.8], aim:1, hp:87, steady:true, high:.85, hold:{ads:true,fire:[64,100]} },
    { id:1, at:[.6,.45], aim:0, hp:66, hold:{fire:[51,90]} },
    { id:3, at:[3.8,1.9], aim:0, hold:{fire:[65,103]} }] },
  breach: { ...lively, loadout: ar, shots: [79,89,95,102,110], cast: [
    {id:0,at:[-7.75,6.9],aim:1,high:.77,steady:true,go:[[0,140,0,1]],hold:{sprint:[0,57],crouch:[55,120],fire:[70,127]}},
    {id:1,at:[-6.7,-5.4],aim:0,hp:23,hold:{fire:[79,110]}},
    {id:3,at:[-9.1,-6.2],aim:0,hold:{fire:[74,140]}} ] },
  depot: { ...lively, loadout: ar, map:"depot", shots:[74], cast:[{id:0, at:[1,15], aim:[-2,2.65,-5]}] },
  skydeck: { ...lively, loadout: ar, map:"skydeck", shots:[74], cast:[{id:0,at:[-5.4,3,5], aim:[4,5,-4]}] },
  spawn: { ...lively, loadout: ar, shots: [70], cast: [{ id: 0, at: [-29.4, 5.4], aim: [2, 2.6, -1.2] }, { id: 2, at: [-25.4, 3.2], aim: [6, 1.6, 0], go: [[0, 999, 0, .35]] }, { id: 4, at: [-26.6, 7.6], aim: [8, 1.6, 6], go: [[0, 999, 0, .3]] }] },
  lane: { ...lively, loadout: ar, shots: [92, 97, 104], cast: [{ id: 0, at: [-12.6, 7.2], aim: 1, steady: true, hold: { ads: true, fire: [84, 200] } }, { id: 1, at: [9.4, 7.0], aim: 0, high: .95, go: [[40, 999, .5, 0]], hold: { fire: [[96, 98]] } }, { id: 2, at: [-7.4, 8.6], aim: 1, hold: { crouch: true } }, { id: 3, at: [12.5, 4.4], aim: 2, go: [[20, 999, -.6, .2]] }] },
  sniper: { ...lively, loadout: { primary: "longbow", secondary: "m9", builds: { longbow: { optic: "scope", muzzle: "suppressor", underbarrel: "none", magazine: "standard" } } }, shots: [40, 118, 124], cast: [{ id: 0, at: [-14.7, 3.2, 1.6], aim: 1, steady: true, high: .9, hold: { ads: [50, 400], fire: [[120, 122]] } }, { id: 1, at: [14.6, 3.2, -1.8], gun: "longbow", aim: 0, high: .9, hold: { ads: true } }, { id: 2, at: [-9.4, 3.8], aim: [12, 2, -2] }] },
  cqb: { ...lively, loadout: { primary: "breach12", secondary: "m9", builds: { breach12: { optic: "reflex", muzzle: "none", underbarrel: "foregrip", magazine: "standard" } } }, shots: [40, 44, 58], cast: [{ id: 0, at: [-16.2, -.4], aim: 1, steady: true, hold: { fire: [[36, 38]] } }, { id: 1, at: [-19.6, -1.6], aim: 0, hp: 62, go: [[0, 999, .2, .1]], hold: { fire: [[24, 30]] } }, { id: 3, at: [-21.6, 1.6], aim: 0, go: [[0, 999, -.4, .4]] }, { id: 2, at: [-15.0, 1.4], aim: 3, hold: { fire: [[30, 60]] } }] },
  slide: { ...lively, loadout: { primary: "koi9", secondary: "m9", builds: { koi9: { optic: "holo", muzzle: "none", underbarrel: "foregrip", magazine: "standard" } } }, shots: [66, 74, 84, 100], cast: [{ id: 0, at: [-13.4, 7.8], aim: [12, 1.3, 4.2], go: [[0, 999, 0, 1]], hold: { sprint: [0, 62], crouch: [60, 96], ads: [76, 200], fire: [[84, 100]] } }, { id: 1, at: [6.8, 5.0], aim: 0, go: [[0, 999, -.7, 0]], hold: { fire: [[70, 90]] } }, { id: 3, at: [10.4, 6.2], aim: 0, go: [[0, 999, .6, .1]] }] },
  jump: { ...lively, loadout: ar, shots: [40, 52, 64, 72], cast: [{ id: 0, at: [-12, 6.6], aim: [10, 2.2, 0], go: [[0, 999, 0, 1]], hold: { sprint: true, jump: [[34, 38]] } }, { id: 1, at: [9, 1.8], aim: 0, go: [[0, 999, .6, 0]] }] },
  firefight: { ...lively, loadout: ar, shots: [60, 90, 120], cast: [{ id: 0, at: [-9.6, 5.2], aim: 1, steady: true, hold: { ads: [20, 400], fire: [[40, 52], [80, 94], [112, 130]] } }, { id: 1, at: [5.4, 6.4], aim: 0, hp: 100, go: [[0, 50, .8, 0], [50, 100, -.8, 0], [100, 400, .8, 0]], hold: { fire: [[44, 58], [96, 112]] } }, { id: 3, at: [8.8, 3.6], aim: 2, go: [[0, 999, -.4, .4]], hold: { fire: [[50, 70], [88, 118]] } }, { id: 5, at: [11.5, 8.2], aim: 0, hold: { crouch: true, fire: [[70, 84]] } }, { id: 2, at: [-6.2, 8.4], aim: 3, go: [[0, 999, .3, .5]], hold: { fire: [[44, 66], [84, 110]] } }, { id: 4, at: [-7.6, 3.2], aim: 5, hold: { crouch: true, fire: [[56, 76], [100, 124]] } }] },
  hurt: { ...lively, loadout: ar, shots: [44, 58], cast: [{ id: 0, at: [-6.4, 7.4], hp: 74, aim: [6, 1.6, 6] }, { id: 1, at: [2.8, 3.4], aim: 0, high: .4, hold: { fire: [[24, 44]] } }] },
  death: { ...lively, loadout: ar, shots: [40, 70, 130], cast: [{ id: 0, at: [-6.4, 7.4], hp: 12, aim: [6, 1.6, 6] }, { id: 1, at: [2.8, 6.4], aim: 0, high: .8, hold: { fire: [[24, 40]] } }] },
  chain: { ...lively, loadout: { primary: "wasp", secondary: "magnum", builds: {} }, shots: [66, 80, 110], cast: [{ id: 0, at: [-7, 7.6], aim: null, hold: { ads: true, fire: [[24, 100]] } }, { id: 1, at: [1.4, 6.4], hp: 20, aim: 0 }, { id: 3, at: [2.4, 8.6], hp: 20, aim: 0 }, { id: 5, at: [4.4, 7.2], hp: 20, aim: 0 }] },
};

async function shots(folder) {
  fs.mkdirSync(folder, { recursive: true }); const browser = await launch();
  for (const [name, spec] of Object.entries(scenes)) {
    if (only && !only.includes(name)) continue;
    const page = await lobby(browser, { name, profile: { loadout: spec.loadout, look: spec.look ?? 0, settings:flag("--smaa") ? {aa:"smaa"} : {} } }), { shots: at, ...rest } = spec;
    // Follow the nearest living target when a scene leaves the aim open.
    await page.evaluate(([code, s]) => { const run = eval("(" + code + ")"); for (const c of s.cast) if (c.aim === null) { const foes = s.cast.filter(x => x.id % 2); c.aim = () => { const m = document.querySelector(".stage").blockzero.match; return foes.find(f => m.byId(f.id).alive)?.id ?? [9, 1.5, 6]; }; } return run(s); }, [direct.toString(), rest]);
    for (const [i, t] of at.entries()) { await page.evaluate(n => Promise.race([window.scene.until(n),new Promise((_,fail)=>setTimeout(()=>fail(Error("Stalled capture "+JSON.stringify(window.scene.state()))),45000))]), t); await page.screenshot({ path: path.join(folder, `${name}-${i}.png`) }); }
    console.log(name, JSON.stringify(await page.evaluate(() => window.scene.state()))); await page.context().close();
  }
  await browser.close();
}

/** Cover, poster and model picture: the lobby's own hero scene with only the wordmark over it, and the shared GLB on nothing. */
async function covers() {
  const browser = await launch(), page = await lobby(browser, { name: "covers", size: { width: 2176, height: 1360 }, profile: { settings: { graphics: "high" } } }), root = "public/";
  await page.addStyleTag({ content: `body *{visibility:hidden}.stage>canvas,.stage .brand,.stage .brand *{visibility:visible}.stage .champion{left:44%!important;width:52%!important}
    .stage .home::before,.stage .home::after,.stage .bz::before,.stage .bz::after{display:none!important}.stage .brand{position:fixed!important;left:116px!important;top:372px!important;width:930px!important;max-width:none!important;margin:0!important;filter:drop-shadow(0 12px 40px #0009)}.stage .brand .wordmark{width:100%!important;height:auto!important}.stage .brand .stitch{width:100%!important}` });
  // The street stays empty: the operators and names of the backdrop match are left out.
  await page.evaluate(() => { const {ops} = document.querySelector(".stage").blockzero.theatre; if (ops) ops.group.visible = false; dispatchEvent(new Event("resize")); }); await page.waitForTimeout(2600); const picture = (await page.screenshot({ type: "png" })).toString("base64");
  const webp = (w, h, quality, source = picture) => page.evaluate(async ([data, w, h, quality]) => { const i = new Image(); i.src = "data:image/png;base64," + data; await i.decode(); const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, w, h); return c.toDataURL("image/webp", quality).split(",")[1]; }, [source, w, h, quality]);
  await page.addStyleTag({ content: ".stage .brand,.stage .brand *{visibility:hidden!important}" });
  const poster = (await page.screenshot({ type: "png" })).toString("base64");
  const save = (file, data) => { fs.writeFileSync(root + file, Buffer.from(data, "base64")); console.log(file, fs.statSync(root + file).size); };
  save("covers/blockzero-model.webp", await page.evaluate(async filmic => {
    const w = 1060, h = 750, game = document.querySelector(".stage").blockzero;
    const { scene, camera } = game.theatre.post.overlay;
    // Reuse the context that owns the skinned actor's bone and batch textures.
    const renderer = game.theatre.renderer;
    renderer.setRenderTarget(null);
    renderer.setClearColor(0, 0);
    renderer.autoClear = true;
    renderer.setPixelRatio(1);
    renderer.setSize(w * 2, h * 2, false);
    renderer.toneMapping = filmic;
    renderer.toneMappingExposure = 1.18;
    camera.clearViewOffset(); camera.aspect = w/h;
    camera.position.set(.06,.05,4.52);
    camera.lookAt(.06,.05,0);
    camera.updateProjectionMatrix();
    renderer.clear();
    renderer.render(scene, camera);
    const out = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(renderer.domElement, 0, 0, w, h); return out.toDataURL("image/webp", .9).split(",")[1];
  }, ACESFilmicToneMapping));
  save("covers/blockzero.webp", await webp(2176, 1360, .88)); save("blockzero/poster.webp", await webp(1280, 800, .84, poster));
  await browser.close();
}

/** Use the shipping level, lighting, and camera anchors. No overlay, hands, bots or HUD. */
async function previews() {
  const browser = await launch();
  try {
    for (const map of ["testsite", "depot", "skydeck"]) {
      const page = await lobby(browser, { name: map, size: { width: 1600, height: 900 } });
      await page.evaluate(async map => {
        const game = document.querySelector(".stage").blockzero;
        await game.start({ map });
        const { theatre } = game, [from, to] = theatre.world.manifest.cameras.menu;
        game.frame = () => {
          theatre.render(0, { mode: "menu", still: true, place(camera) {
            camera.position.fromArray(from); camera.lookAt(...to); camera.fov = map === "testsite" ? 48 : 47;
          } });
          theatre.ops.group.visible = theatre.hands.scene.visible = false;
        };
      }, map);
      await page.addStyleTag({ content: "body *{visibility:hidden!important}.stage>canvas{visibility:visible!important}" });
      await page.waitForTimeout(800);
      const data = await page.screenshot({ type: "png" });
      const encoded = await page.evaluate(async png => {
        const im = new Image(); im.src = "data:image/png;base64," + png; await im.decode();
        const out = Object.assign(document.createElement("canvas"), { width: 960, height: 540 });
        out.getContext("2d").drawImage(im,0,0,960,540);
        return out.toDataURL("image/webp",.89).split(",")[1];
      }, data.toString("base64"));
      fs.writeFileSync("public/blockzero/maps/" + map + "/preview.webp", Buffer.from(encoded, "base64"));
      console.log("preview",map);
      await page.context().close();
    }
  } finally { await browser.close(); }
}
/** The RAF clock includes GPU stalls, browser work, simulation and rendering.
 * A resolution change is recorded so an adaptive run cannot pass for native. */
async function benchmark() {
  const browser = await launch(true);
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    listen(page, "benchmark");
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (document.querySelector(".stage")?.dataset.live !== "lobby") return;
        observer.disconnect();
        requestAnimationFrame(() => requestAnimationFrame(() => { window.lobbyReady = performance.now(); }));
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-live"] });
    });
    await page.goto(base + "?game=blockzero");
    await page.waitForFunction(() => window.lobbyReady, null, {timeout:60000});
    const report = await page.evaluate(async () => {
      const game = document.querySelector(".stage").blockzero, r = game.theatre.renderer;
      const g = r.getContext(), ext = g.getExtension("WEBGL_debug_renderer_info");
      const start = performance.now();
      await game.start({map:"testsite",mode:"tdm"});
      return { gpu:g.getParameter(ext.UNMASKED_RENDERER_WEBGL), browser:navigator.userAgent,
        coldLobbyMs:window.lobbyReady, additionalPlayMs:performance.now()-start,
        window:[innerWidth,innerHeight], actors:game.match.list.length };
    });
    report.chromium = browser.version();
    if (flag("--fps")) {
      await page.waitForTimeout(3200);
      Object.assign(report, await page.evaluate(async () => {
        const live = document.querySelector(".stage").blockzero, r = live.theatre.renderer;
        const frames = [], calls = [], triangles = [], buffers = new Set();
        const gl = r.getContext(), pixel = new Uint8Array(4);
        let previous = r.info.render.frame;
        const start = performance.now();
        let last = start;
        await new Promise(resolve => {
          function draw() {
            if (previous === r.info.render.frame) { requestAnimationFrame(draw); return; }
            previous = r.info.render.frame;
            gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
            const now = performance.now();
            if (live.state !== "match") throw new Error("Match stopped during measurement");
            frames.push(now-last); last = now;
            calls.push(r.info.render.calls); triangles.push(r.info.render.triangles);
            buffers.add(r.domElement.width+"x"+r.domElement.height);
            if (now-start < 10000) requestAnimationFrame(draw); else resolve();
          }
          requestAnimationFrame(draw);
        });
        const percentile = (a,p) => a.sort((x,y)=>x-y)[Math.ceil(a.length*p)-1];
        return { measurement:"uncapped RAF, 1px synchronous WebGL readback after draw", durationMs:last-start, frames:frames.length, fps:1000*frames.length/(last-start),
          p50Ms:percentile(frames,.5), p95Ms:percentile(frames,.95), p99Ms:percentile(frames,.99),
          medianCalls:percentile(calls,.5), medianTriangles:percentile(triangles,.5), buffers:[...buffers] };
      }));
    }
    const json = JSON.stringify({ ...report, errors }, null, 2) + "\n";
    if (flag("--report")) fs.writeFileSync(after("--report"), json);
    console.log(json);
  } finally { await browser.close(); }
}
// Run against a local Wrangler build. Every page gets its own account storage.
async function online() {
  const browser = await launch(false, ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"]);
  const open = async (name, hash = "") => {
    const page = await browser.newPage({ viewport:{width:980,height:640} });
    listen(page, name);
    await page.addInitScript(name => localStorage.setItem("blockzero.profile.v1",
      JSON.stringify({ name, stats:{matches:5}, look:1, settings:{graphics:"low",scale:.55,shadows:false,bloom:false,voiceChannel:"all"} })), name);
    await page.goto(base + "?game=blockzero" + hash, {waitUntil:"domcontentloaded",timeout:90000});
    await page.waitForFunction(() => window.live = document.querySelector(".stage")?.blockzero, null, {timeout:60000});
    if (!hash) {
      await page.locator('[data-do="queue:online"]').first().click();
      await page.locator('[data-do="servers"]').first().click();
    }
    return page;
  };
  const match = async page => {
    await page.waitForFunction(() => live.state === "match" && live.session.link.status.received > 10, null, {timeout:60000});
    return page.evaluate(() => ({id:live.session.id, watch:!!live.session.spectate, map:live.theatre.world.id,
      players:live.match.list.length, team:live.session.link.welcome.team}));
  };
  const create = async (page, visibility, map) => {
    await page.locator("#create").click();
    await page.locator("#map-picker summary").click();
    await page.locator(`#setup [name=map][value="${map}"] + canvas`).click();
    await page.locator("#map-picker summary").click();
    await page.locator("#setup [name=voiceMode]").selectOption("all");
    await page.locator("#setup [name=visibility]").selectOption(visibility);
    await page.locator("#match-options summary").click();
    await page.locator("#setup [data-rule=difficulty]").selectOption("off");
    await page.locator("#setup button.primary").click();
    return match(page);
  };
  try {
    const host = await open("Fox"), created = await create(host, "public", "testsite");
    const guest = await open("Eagle");
    await guest.locator(`#list .row[data-room="${created.id}"] button`).click();
    const joined = await match(guest);
    const viewer = await open("Observer", await host.evaluate(() => live.session.link.invite(true)));
    const watching = await match(viewer);
    assert.ok(watching.watch && !created.watch && !joined.watch && joined.team !== created.team);
    const pages = [host,guest,viewer];
    for (const page of pages) await page.evaluate(() => {
      window.received = [];
      live.session.link.subscribeComms({onChat:e => received.push(e.text)});
    });
    await host.bringToFront();
    for (const [key,channel,message] of [["t","All","All players"],["y","Team","Team only"]]) {
      await host.keyboard.press(key);
      const chat = host.locator(".talk form");
      await chat.waitFor({state:"visible",timeout:5000});
      assert.equal(await chat.locator("b").textContent(),channel);
      await chat.locator("input").fill(message);
      await host.keyboard.press("Enter");
    }
    await host.keyboard.press("e");
    await host.keyboard.press("x");
    await host.locator(".talk [role=log]").filter({hasText:"Flashbang"}).waitFor({timeout:5000});
    await host.keyboard.press("g");
    await Promise.all(pages.map(page => page.waitForFunction(() => received.includes("All players"))));
    const pair = [host,guest];
    for (const page of pair) assert.ok(await page.evaluate(() => live.session.voice.enableVoice(true)));
    await host.keyboard.down("v");
    await Promise.all(pair.map(page => page.waitForFunction(() => live.session.voice.quality?.nat === "direct" ||
      live.session.voice.quality?.nat === "relay")));
    await host.keyboard.up("v");
    const peers = await Promise.all(pages.map(page => page.evaluate(() => ({
      chat:received, connection:live.session.link.status, voice:live.session.voice?.quality,
      participants:live.session.voice ? [...live.session.voice.participants] : [],
    }))));
    assert.deepEqual(peers.map(p => p.chat.includes("Team only")), [true,false,false]);
    assert.ok(peers[0].participants.includes(joined.id) && peers[1].participants.includes(created.id));
    for (const page of pages) await page.context().close();
    const quick = await open("Falcon");
    await quick.locator("#quick").click();
    const quickPlay = await match(quick);
    await quick.context().close();
    const owner = await open("Lark"), privateRoom = await create(owner,"private","depot");
    const friend = await open("Swift", await owner.evaluate(() => live.session.link.invite()));
    const privateJoin = await match(friend);
    assert.ok(privateJoin.map === "depot" && privateJoin.players === 2);
    const json = JSON.stringify({ chromium:browser.version(), created, joined, watching, peers, quickPlay, privateRoom, privateJoin, errors },null,2);
    if (flag("--report")) fs.writeFileSync(after("--report"), json + "\n");
    console.log(json);
  } finally { await browser.close(); }
}

async function portraits(folder) {
  fs.mkdirSync(folder,{recursive:true});
  const browser = await launch();
  try {
    const page = await lobby(browser,{profile:{name:"Rook"}});
    const capture = async name => {
      await page.waitForTimeout(1100);
      await page.screenshot({path:path.join(folder,name+".jpg"),quality:93});
    };
    await capture("lobby");
    for (const action of ["page:loadout","slot:operator"]) await page.locator('[data-do="'+action+'"]').first().click();
    await page.mouse.move(905,510);
    await page.mouse.wheel(0,-830);
    for (const look of ["vex","kira","brig","nova","ash"]) {
      if (look !== "vex") await page.locator('[data-do="cycle:look"]').last().click();
      await capture("operator-"+look);
    }
    await page.context().close();
    for (const [name,width,height] of [["desktop",1440,1000],["mobile",390,844]]) {
      const gallery = await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500});
      listen(gallery,name);
      await gallery.goto(base);
      await gallery.evaluate(() => document.fonts.ready);
      for(let step=0;step<14 && await gallery.locator(".hero-text h1").textContent()!=="Block Zero";step++) {
        await gallery.locator("#next").click();
      }
      await gallery.locator(".vista").evaluate(el => el.decode());
      await gallery.waitForTimeout(500);
      const excess = await gallery.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      console.log(name,"horizontal overflow",excess);
      assert.equal(excess,0);
      await gallery.screenshot({path:path.join(folder,"gallery-"+name+".jpg"),quality:93});
      await gallery.context().close();
    }
  } finally { await browser.close(); }
}
async function checkUI(folder) {
  fs.mkdirSync(folder,{recursive:true});
  const browser = await launch();
  try {
    for (const touch of [true,false]) {
      const name = touch ? "touch" : "desktop";
      const size = touch ? {width:390,height:844} : {width:1920,height:1080};
      const page = await lobby(browser,{name,size,context:{isMobile:touch,hasTouch:touch},profile:{settings:{graphics:"medium"}}});
      const press = selector => page.locator(selector).first()[touch?"tap":"click"]();
      const shot = async part => {
        await page.waitForTimeout(500);
        await page.screenshot({path:path.join(folder,name+"-"+part+".png")});
      };
      await page.waitForFunction(()=>!document.querySelector(".stage").dataset.hero);
      await press('[data-do="queue:online"]');
      await shot("online");
      const play = await page.locator('[data-do="online"]').boundingBox();
      const logo = await page.locator(".home .brand").boundingBox();
      const nav = await page.locator(".bz.lobby nav").boundingBox();
      assert.ok(logo.y>=nav.y+nav.height && play.y+play.height<=size.height,"Check logo, navigation and Quick Play at "+name);
      await press('[data-do="servers"]');
      await shot("servers");
      await press("#quick");
      await page.waitForFunction(()=>document.querySelector(".stage").blockzero.state==="match",null,{timeout:60000});
      await shot("quick");
      if (touch) {
        const rects = await page.locator(".bz-touch button,.bz-buy,.hud .vitals,.hud .arsenal").evaluateAll(list=>
          list.map(el=>[el.dataset.action||el.className,el.getBoundingClientRect().toJSON()]));
        for (const [id,a] of rects) for (const [other,b] of rects) {
          if (id===other || !a.width || !b.width) continue;
          assert.ok(a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top,id+" overlaps "+other);
        }
        for (const action of ["utility","ability","frag"]) await press('[data-action="'+action+'"]');
        await press('[data-tool="chat"]'); await press(".talk form b");
      } else await page.keyboard.press("y");
      await shot("chat");
      assert.equal(await page.locator(".talk form b").textContent(),"Team");
      await page.context().close();
    }
  } finally { await browser.close(); }
}
if (flag("--ui")) await checkUI(after("--ui"));
if (flag("--online")) await online();
if (flag("--portraits")) await portraits(after("--portraits"));

if (flag("--fps") || flag("--load")) await benchmark();

if (flag("--previews")) await previews();

if (flag("--shots")) await shots(after("--shots"));
if (flag("--covers")) await covers();
if (errors.length) { console.error([...new Set(errors)].join("\n")); process.exitCode = 1; } else console.log("no errors");
