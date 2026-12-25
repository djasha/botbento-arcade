// Run from the project root with Playwright installed. Exercise the actual
// player, including its 2P rail, pause menu, input sampler and gamepad hub.
// Set SHELL_SRC to the Wave 11A src directory when testing before integration.
import { readFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
import { CUE, STATIONS } from "../../src/games/starlight/sim.js";

const phones = [[390, 844], [360, 780], [844, 390]];

async function bounds(page, required) {
  await page.waitForSelector(required);
  await page.waitForTimeout(380);
  const issues = await page.evaluate(() => {
    const problems = [];
    const visible = selector => [...document.querySelectorAll(selector)].filter(el => el.checkVisibility({ visibilityProperty: true }));
    const shell = visible("#stats,#stick,.pedals");
    const hits = visible(".bk button,.slb-badge,.slb button");
    const hud = visible(".slr :is(.brief,.look,.duo,.tip,.track,.ring,.hype,.judges),.bk-strip,.bk-play,.bk-sheet,.bk-pages");
    const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const name = el => el.id || el.className || el.textContent.slice(0, 20);
    for (const el of [...hits, ...hud]) {
      const r = el.getBoundingClientRect();
      if (hits.includes(el) && (r.width < 44 || r.height < 44 || getComputedStyle(el).touchAction !== "manipulation"))
        problems.push([name(el), r.width, r.height]);
      if (r.left < 0 || r.right > innerWidth || (!el.closest(".bk-list,.slb") && (r.top < 0 || r.bottom > innerHeight)))
        problems.push([name(el), "offscreen"]);
      for (const other of shell) if (intersects(r, other.getBoundingClientRect())) problems.push([name(el), name(other)]);
    }
    const gl = document.querySelector("#world").getContext("webgl2");
    if (gl.isContextLost() || gl.getError()) problems.push("WebGL");
    return problems;
  });
  assert.deepEqual(issues, [], required + " at " + page.viewportSize().width + "px " + JSON.stringify(issues));
}

export async function check(page, open, touch) {
  const tap = selector => page.tap(selector);
  const sizes = async selector => {
    for (const [width, height] of phones) {
      await page.setViewportSize({ width, height });
      await bounds(page, selector);
    }
  };
  const catwalk = () => page.evaluate(() => {
    const g = window.qaGame;
    for (let i = 0; i < 3200 && g.inspect().phase !== "catwalk"; i++) g.update(1 / 60, g.botPolicy(0), g.botPolicy(1));
  });
  await open("bentokitchen");
  if (touch) {
    await sizes(".bk-modes");
    await tap(".bk-modes button:first-child");
    await tap("#local-2p");
    await sizes(".bk-card");
    await tap(".bk-card");
    await sizes(".bk-recipes");
    await tap(".bk-round");
    await tap(".bk-recipes");
    await sizes(".bk-shut");
    assert.equal(await page.locator(".bk-recipe").count(), 10);
    await tap(".bk-shut");
    await open("bentokitchen");
    await tap(".bk-modes button:last-child");
    await tap("#local-2p");
    // Tap immediately, during the opening animation.
    await tap(".bk-card");
    await sizes(".bk-book");
    assert.equal(await page.locator("#stick").evaluate(el => el.offsetWidth), 132);
    await tap(".bk-book");
    await sizes(".bk-go");
    await tap(".bk-item");
    await tap(".bk-reset");
    await page.waitForSelector(".bk-reset[data-sure]");
    await tap(".bk-go");
    await open("starlight");
    await sizes(".slb-badge");
    await tap(".slb-badge");
    await sizes(".slb .shut");
    await tap(".slb [role=switch]");
    await tap(".slb .shut");
    await tap("#local-2p");
    await page.waitForFunction(() => window.qaGame.inspect().phase === "atelier");
    // Stand at the two displays nearest the bottom corners so both prompts
    // must fit at once, even when the phone's stick and pedals flank them.
    await page.evaluate(displays => {
      window.qaGame.inspect().players.forEach((p, i) => {
        const { sx, sz } = displays[i];
        Object.assign(p, { x: sx, z: sz, fx: Math.sign(sx), fz: 0 });
      });
    }, STATIONS.filter(s => s.type === "display" && s.sz > 1));
    await page.waitForSelector(".slr .tip:not([hidden])");
    await sizes(".slr .checks");
    await catwalk();
    await sizes(".slr .ring");
    return;
  }

  // Use only virtual pad inputs from the ready screen onwards.
  async function press(i, ...buttons) {
    for (const down of [true, false]) {
      await page.evaluate(({ i, buttons, down }) => {
        for (const b of buttons) window.pads[i].buttons[b].pressed = down;
      }, { i, buttons, down });
      await page.waitForTimeout(95);
    }
  }
  async function choose(selector) {
    for (let i = 0; i < 40; i++) {
      if (await page.evaluate(q => document.activeElement.matches(q), selector)) return press(0, 0);
      await press(0, 5);
    }
    assert.fail("Controller cannot reach " + selector);
  }
  await choose(".bk-modes button:last-child");
  await choose("#local-2p");
  await page.waitForSelector(".bk-card");
  await press(1, 0);
  await page.waitForSelector(".bk-book");
  for (const seat of [0, 1]) {
    await press(seat, 0, 1);
    await page.waitForSelector(".bk-go");
    await page.waitForTimeout(700);
    for (const b of [12, 12, 12, 14]) await press(seat, b);
    if (seat) await press(seat, 14);
    await press(seat, 0);
    assert.equal(await page.locator('.bk-item[data-at~="' + seat + '"][data-state=owned]').count(), 1);
    await press(seat, 1);
    await page.waitForSelector(".bk-book");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [seat, button] of [[0, 8], [1, 3]]) {
    await press(seat, button);
    await page.waitForSelector(".bk-shut");
    await page.waitForTimeout(550);
    await press(seat, 13);
    assert.ok(await page.locator(".bk-grid").evaluate(el => el.scrollTop > 0));
    await press(seat, 1);
    await page.waitForSelector(".bk-book");
  }
  await open("starlight");
  await press(1, 3);
  await page.waitForSelector(".slb[open]");
  await press(0, 13);
  await press(0, 0);
  await page.waitForSelector('.slb [role=switch][aria-checked=false]:focus');
  await page.evaluate(() => { window.pads[1].axes[1] = .8; });
  await page.waitForSelector('.slb [data-id=tiara]:focus');
  await page.evaluate(() => { window.pads[1].axes[1] = 0; });
  await press(1, 0);
  assert.equal(await page.locator('.slb [aria-checked=false]').count(), 2);
  await press(1, 1);
  await page.waitForSelector(".slb[open]", { state: "hidden" });
  await page.waitForSelector(".stage[data-mode=ready]");
  await choose("#local-2p");
  await page.waitForFunction(() => window.qaGame.inspect().phase === "atelier");
  const before = await page.evaluate(() => {
    window.pads[1].axes[0] = .62;
    return window.qaGame.inspect().players[1].x;
  });
  await page.waitForFunction(start => window.qaGame.inspect().players[1].x > start + .2, before);
  await page.evaluate(() => { window.pads[1].axes[0] = 0; });
  await catwalk();
  await page.evaluate(() => {
    window.pads[0].axes[0] = .62;
    window.pads[1].axes[1] = -.62;
  });
  await page.waitForTimeout(350);
  assert.deepEqual(await page.evaluate(() => window.qaGame.inspect().players.map(p => p.dir)), [CUE.right, CUE.up]);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const server = await createServer({
    configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: "127.0.0.1", port: 0, watch: null, hmr: false },
    plugins: [{ name: "phone-check", enforce: "pre",
      load(id) {
        const name = relative("src", id);
        if (process.env.SHELL_SRC && ["player.js", "controls.js", "gamepad.js", "settings.js", "ui.js", "play.css"].includes(name))
          return readFileSync(resolve(process.env.SHELL_SRC, name), "utf8");
      },
      transform(code, id) {
        if (id.endsWith("/src/main.js")) return 'import "./fonts/manrope.css"; import {run} from "./player.js"; import {readLink} from "./catalog.js"; await run(readLink(location.search,location.pathname));';
        if (id.endsWith("/src/player.js")) return code.replace("game=factory.createGame(", "window.qaGame=game=factory.createGame(");
      } }],
  });
  await server.listen();
  const intel = "/usr/share/vulkan/icd.d/intel_icd.json";
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    env: { ...process.env, VK_DRIVER_FILES: intel, VK_ICD_FILENAMES: intel,
      __GLX_VENDOR_LIBRARY_NAME: "mesa", __EGL_VENDOR_LIBRARY_FILENAMES: "/usr/share/glvnd/egl_vendor.d/50_mesa.json" },
    args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan", "--disable-vulkan-surface"],
  });
  try {
    const errors = [];
    for (const touch of [true, false]) {
      const page = await browser.newPage({ hasTouch: touch, isMobile: touch, viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 }, ...(touch && { userAgent: "Mozilla/5.0 (iPhone) Mobile BotBentoArcade/1" }) });
      page.on("pageerror", e => errors.push(e.message));
      page.on("console", m => { if (m.type() === "error" || /WebGL: INVALID|shader error/i.test(m.text())) errors.push(m.text()); });
      await page.addInitScript(touch => {
        localStorage.setItem("arcade.sound", "off");
        localStorage.setItem("botbento.arcade.bentokitchen.campaign.v1", JSON.stringify({ v: 1, coins: 9999, day: 5, rev: 1, stars: 50, tier: 1 }));
        localStorage.setItem("botbento.arcade.starlight.collection.v1", JSON.stringify({ v: 1, shows: 6, stars: 30 }));
        if (touch) return;
        window.pads = [0, 1].map(index => ({ index, id: "Xbox " + index, connected: true, axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
        Object.defineProperty(navigator, "getGamepads", { value: () => window.pads });
      }, touch);
      await check(page, async game => {
        await page.goto(server.resolvedUrls.local[0] + "?game=" + game);
        await page.waitForSelector(".stage[data-mode=ready]");
        assert.match(await page.evaluate(() => {
          const gl = document.querySelector("#world").getContext("webgl2");
          return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
        }), /Intel.*Vulkan/i);
      }, touch);
      await page.close();
      assert.deepEqual(errors, []);
      console.log(touch ? "Phone bounds and controls passed" : "Two-controller navigation passed");
    }
  } finally {
    await browser.close();
    await server.close();
  }
}
