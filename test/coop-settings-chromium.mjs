// Run after npm run build with Playwright and Intel Mesa installed.
// All requests stay in this process, including the arcade's score endpoints.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { accessSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";

const intel = "/usr/share/vulkan/icd.d/intel_icd.json";
const mesa = "/usr/share/glvnd/egl_vendor.d/50_mesa.json";
for (const file of [intel, mesa, "dist/index.html"]) accessSync(file);
const env = { ...process.env, VK_DRIVER_FILES: intel, VK_ICD_FILENAMES: intel,
  __EGL_VENDOR_LIBRARY_FILENAMES: mesa, __GLX_VENDOR_LIBRARY_NAME: "mesa", DRI_PRIME: "0" };
delete env.DISPLAY;
delete env.__NV_PRIME_RENDER_OFFLOAD;
let chromium;
try { ({ chromium } = await import("playwright")); }
catch {
  const cli = realpathSync(execFileSync("which", ["playwright"], { encoding: "utf8" }).trim());
  ({ chromium } = createRequire(cli)("playwright"));
}
const browser = await chromium.launch({ channel: "chromium", env, headless: true, args: [
  "--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=vulkan",
  "--enable-features=Vulkan", "--disable-vulkan-surface", "--disable-dev-shm-usage",
] });
try {
  const origin = "https://arcade.botbento.com", errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block" });
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    if (m.type() === "error" || /GL_INVALID|WebGL.*(?:error|failed|lost)/i.test(m.text())) errors.push(m.text());
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url()), path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path.startsWith("/v1/")) return route.fulfill({ json: { recent: [], tops: {}, rows: [] } });
    return route.fulfill({ path: "dist" + (path === "/" ? "/index.html" : /^\/games\/[a-z]+$/.test(path) ? path + ".html" : path) });
  });
  await page.addInitScript(() => {
    // Observe the real graph, excluding offline renders and the shell's cue context.
    window.gains = [];
    const createGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const node = createGain.call(this);
      window.gains.push(node);
      return node;
    };
    const pad = { id: "Xbox", connected: true, index: 0, axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    window.pressPad = async index => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      await frame();
      pad.buttons[index].pressed = true;
      await frame();
      pad.buttons[index].pressed = false;
      await frame();
    };
  });
  const button = name => page.getByRole("button", { name, exact: true });
  const pad = index => page.evaluate(i => window.pressPad(i), index);
  const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem("botbento.arcade.settings.v1")));
  const checkMix = () => page.waitForFunction(() => {
    const music = window.gains.find(n => n.gain.value === Math.fround(.95) && n.context.state === "running");
    return music && window.gains.some(n => n.context === music.context && n.gain.value === Math.fround(.90));
  });
  const checkGL = async () => {
    const result = await page.evaluate(() => {
      const gl = document.querySelector("#world").getContext("webgl2");
      return { renderer: gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL),
        error: gl.getError(), lost: gl.isContextLost() };
    });
    console.log(result);
    assert.match(result.renderer, /Intel/i);
    assert.match(result.renderer, /Vulkan/i);
    assert.doesNotMatch(result.renderer, /NVIDIA|SwiftShader/i);
    assert.equal(result.error, 0);
    assert.equal(result.lost, false);
  };
  await page.goto(origin);
  await page.locator('#game-filters [data-filter="coop"]').click();
  await page.waitForFunction(() => document.querySelectorAll("#game-rail .game").length === 6);
  const ids = await page.locator("#game-rail .game").evaluateAll(tiles => tiles.map(el => el.dataset.game).sort());
  console.log("2P Co-Op", ids);
  assert.deepEqual(ids, ["bentokitchen", "ironveil", "mosslight", "pawsfury", "starlight", "turbokart"]);
  for (const id of ids) {
    const badges = await page.locator(`#game-rail [data-game="${id}"] .capabilities span`).allTextContents();
    const split = ["turbokart", "mosslight"].includes(id);
    assert.deepEqual(badges, [id === "ironveil" ? "2P Versus" : "2P Co-Op", ...(split ? ["Split-Screen"] : []), "2 Joysticks"], id);
  }
  await page.locator('#game-rail [data-game-link="bentokitchen"]').click();
  await page.waitForURL(origin + "/games/bentokitchen");
  await button("Play Online / Join Code").click();
  await page.locator("#join-code").waitFor();
  await page.locator("#enter-room").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Play 2P Local" }).click();
  await page.locator('.stage[data-mode="play"] #rivals [data-seat="1"]').waitFor();
  await checkGL();
  await page.keyboard.press("Escape");
  await button("Settings").tap();
  await button("Controller rumble").click();
  await button("Top-Bottom").click();
  await button("Show live FPS counter").focus();
  await page.keyboard.press("Space");
  await button("Performance").click();
  await page.locator('input[name="music"]').press("ArrowLeft");
  await page.locator('input[name="sfx"]').press("ArrowLeft");
  await page.locator('input[name="sfx"]').press("ArrowLeft");
  for (const [name, key] of [["Music", "musicEnabled"], ["SFX", "sfxEnabled"]]) {
    await button(name).click();
    assert.equal((await settings())[key], false);
    await button(name).click();
    assert.equal((await settings())[key], true);
  }
  const saved = await settings();
  assert.equal(saved.sfx, 90);
  assert.equal(saved.rumble, false);
  assert.equal(saved.splitLayout, "horizontal");
  assert.equal(saved.showFps, true);
  assert.equal(saved.music, 95);
  assert.equal(saved.quality, "low");
  assert.deepEqual(await page.evaluate(() => window.__arcadeSettings), saved);
  await button("Done").click();
  await button("Resume").click();
  await page.waitForFunction(() => /\d+ FPS · \d+\.\d ms/.test(document.querySelector("#fps-counter").innerText));
  await checkMix();
  console.log("Local P2, pause, saved settings and live HUD", saved, await page.locator("#fps-counter").innerText());
  await checkGL();
  await page.goto(origin + "/bentokitchen.html");
  await button("Settings").waitFor();
  assert.deepEqual(await page.evaluate(() => window.__arcadeSettings), saved);
  await pad(13); // Mark Play solo, then move down into the launch links.
  await pad(13);
  for (let i = 0; i < 4 && !await page.locator("#settings:focus").count(); i++) await pad(14);
  assert.equal(await page.locator("#settings:focus").count(), 1);
  await pad(0);
  await page.locator(".arcade-settings").waitFor();
  await pad(13);
  await pad(0);
  assert.equal((await settings()).muted, true);
  await pad(1);
  await page.locator("dialog[open]").waitFor({ state: "hidden" });
  await button("Settings").click();
  await button("Mute all sound").click();
  await button("Show live FPS counter").click();
  await button("Done").click();
  await page.locator("#local-2p").click();
  await page.locator('.stage[data-mode="play"]').waitFor();
  assert.ok(await page.locator("#fps-counter").isHidden());
  await checkGL();
  await checkMix();
  for (const id of ["mosslight", "turbokart", "starlight", "pawsfury"]) {
    await page.goto(origin + "/" + id + ".html");
    await page.locator("#local-2p").click();
    await page.locator('.stage[data-mode="play"] #rivals [data-seat="1"]').waitFor();
    await checkMix();
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(700);
    await page.keyboard.up("KeyW");
    console.log(id, "local 2P with live Music and SFX");
    await checkGL();
  }
  assert.deepEqual(errors, []);
  console.log("Launch settings, virtual gamepad, FPS off, zero console/WebGL errors");
} finally {
  await browser.close();
}
