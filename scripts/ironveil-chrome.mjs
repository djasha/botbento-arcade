// Optional local cover capture & live 3-tab PvP E2E tool. Requires Playwright and installed Chrome.
// Start `npx vite --port 5289` first, then run with `--covers`, `--pvp-e2e`, or default smoke.
import fs from "node:fs";
import assert from "node:assert/strict";
import { Match } from "../worker/match.js";
import { watchKey } from "../src/watch-key.js";

const pwPath = process.env.PLAYWRIGHT_PATH || "playwright";
const { chromium } = await import(pwPath);
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
console.log("Chrome", browser.version());
try {
  const port = process.env.PORT || "5289";
  if (process.argv.includes("--covers")) {
    for (const model of [false, true]) {
      const page = await browser.newPage({
        viewport: model ? { width: 530, height: 375 } : { width: 2176, height: 1360 },
        deviceScaleFactor: model ? 2 : 1,
      });
      page.on("pageerror", console.error);
      await page.goto(`http://127.0.0.1:${port}/scripts/${model ? "studio" : "capture"}.html?game=ironveil`);
      await page.waitForFunction(() => window.capture?.ready || window.assetView?.ready);
      if (model) await page.evaluate(() => window.assetView.angle(2.9, 1.0, 10.6));
      const size = await page.locator("canvas").evaluate((c) => [c.width, c.height]);
      assert.deepEqual(size, model ? [1060, 750] : [2176, 1360]);
      const data = await page.evaluate(() => window.capture?.image() || window.assetView.image());
      const name = `public/covers/ironveil${model ? "-model" : ""}.webp`;
      fs.writeFileSync(name, Buffer.from(data.split(",")[1], "base64"));
      console.log(name, await page.evaluate(() => window.capture?.draw || window.assetView.size));
      await page.close();
    }
  } else if (process.argv.includes("--pvp-e2e")) {
    // Real 3-tab Chromium live WebSocket PvP + Spectator E2E bridged into worker/match.js.
    const sockets = [];
    const RealResponse = globalThis.Response;
    const RealPair = globalThis.WebSocketPair;
    let activeWs = null;
    class BridgeSocket {
      constructor(ws) {
        this.ws = ws;
        this.readyState = 1;
        this.state = null;
      }
      send(s) {
        if (this.readyState === 1) this.ws.send(s);
      }
      close(code = 1000, reason = "") {
        this.readyState = 3;
        try { this.ws.close({ code, reason }); } catch {}
      }
      serializeAttachment(s) { this.state = structuredClone(s); }
      deserializeAttachment() { return this.state ? structuredClone(this.state) : null; }
    }
    globalThis.WebSocketPair = class {
      constructor() {
        const s = new BridgeSocket(activeWs);
        this[0] = s;
        this[1] = s;
      }
    };
    globalThis.Response = class extends RealResponse {
      constructor(body, init) {
        if (init?.status === 101) { super(null, { status: 200 }); this.webSocket = init.webSocket; }
        else super(body, init);
      }
    };
    const match = new Match({
      acceptWebSocket(s) { sockets.push(s); },
      getWebSockets() { return sockets; },
      storage: { async setAlarm() {} },
    });
    const contexts = [];
    const bindWs = async (ctx) => {
      await ctx.routeWebSocket(/^wss:\/\/arcade\.botbento\.com\/v1\//, async (ws) => {
        const u = new URL(ws.url());
        activeWs = ws;
        const isWatch = u.pathname.startsWith("/v1/watch/");
        const res = isWatch ? await match.watch("ironveil", "standard") : await match.join("ironveil", "standard");
        const sock = res.webSocket;
        if (!sock) { ws.close({ code: 1008, reason: "Rejected" }); return; }
        ws.onMessage((msg) => {
          if (typeof msg === "string") match.receive(sock, msg);
        });
        ws.onClose(() => {
          sock.readyState = 3;
          match.roster();
        });
      });
    };

    const token = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    const wKey = await watchKey(token);
    const errors = [];
    const makeTab = async (name, hash) => {
      const ctx = await browser.newContext({ viewport: { width: 960, height: 640 } });
      contexts.push(ctx);
      await bindWs(ctx);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
      page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}: ${m.text()}`); });
      await page.goto(`http://127.0.0.1:${port}/ironveil.html#${hash}`);
      return page;
    };

    try {
      const p1 = await makeTab("p1", `race=${token}`);
      await p1.waitForSelector("#start");
      await p1.click("#start");
      await p1.waitForSelector("#room-status");

      const p2 = await makeTab("p2", `race=${token}`);
      await p2.waitForSelector("#start");
      await p2.click("#start");
      await p2.waitForSelector("#room-status");

      const watcher = await makeTab("watch", `watch=${wKey}`);
      await watcher.waitForSelector("#watch-badge");

      // Pick Vesper on P2 and Storm Roof Dojo on Host P1 before starting.
      await p2.waitForSelector('[data-pick-fighter="vesper"]');
      await p2.click('[data-pick-fighter="vesper"]');
      await p1.waitForSelector('[data-pick-stage="storm-dojo"]');
      await p1.click('[data-pick-stage="storm-dojo"]');
      await p1.waitForSelector("#start-race:not([hidden])");
      await p1.click("#start-race");

      await Promise.all([
        p1.waitForSelector(".stage[data-mode=play]", { timeout: 10000 }),
        p2.waitForSelector(".stage[data-mode=play]", { timeout: 10000 }),
      ]);

      // Exchange real keyboard combat across both tabs after round intro.
      await p1.waitForTimeout(800);
      await p1.keyboard.down("KeyD");
      await p2.keyboard.down("KeyA");
      await p1.waitForTimeout(450);
      await p1.keyboard.press("KeyJ");
      await p2.keyboard.press("KeyJ");
      await p1.waitForTimeout(250);
      await p1.keyboard.press("KeyK");
      await p2.keyboard.press("KeyK");
      await p1.keyboard.up("KeyD");
      await p2.keyboard.up("KeyA");

      await watcher.waitForFunction(
        () => document.querySelector(".stage")?.dataset.watch === "live" && !document.querySelector("#watch-stats")?.hidden,
        { timeout: 10000 },
      );
      await p1.waitForTimeout(600);

      const readHud = (page, sel) => page.locator(sel).textContent();
      const [p1Rivals, p2Rivals, p1Primary, p2Primary, watchPlayers, watchPrimary, p1Names, watchNames] = await Promise.all([
        readHud(p1, "#rivals"),
        readHud(p2, "#rivals"),
        readHud(p1, "#primary"),
        readHud(p2, "#primary"),
        readHud(watcher, "#watch-players"),
        watcher.locator("#watch-stats b").nth(1).textContent(),
        p1.locator("#fight-hud .fh-name").allTextContents(),
        watcher.locator("#fight-hud .fh-name").allTextContents(),
      ]);

      assert.match(p1Rivals, /Live 1v1 vs P2/);
      assert.match(p2Rivals, /Live 1v1 vs P1/);
      assert.match(watchPlayers, /Live 1v1 · P1 vs P2/);
      assert.deepEqual(p1Names, ["KAELEN", "VESPER"]);
      assert.deepEqual(watchNames, ["KAELEN", "VESPER"]);
      // Verify real damage happened and synced identically across P1 and P2.
      assert.notEqual(p1Primary, "100 vs 100 · 0–0", `expected live combat damage, got ${p1Primary}`);
      assert.equal(p1Primary, p2Primary, `P1 (${p1Primary}) and P2 (${p2Primary}) HUD must match`);
      assert.ok(watchPrimary && watchPrimary.includes("vs"), `watcher HUD missing HP: ${watchPrimary}`);
      if (process.env.QA_SHOT_DIR) {
        await p1.screenshot({ path: `${process.env.QA_SHOT_DIR}/ironveil-pvp-hud.jpg`, type: "jpeg", quality: 82 });
      }
      assert.deepEqual(errors, []);
      console.log("pvp-e2e OK", { p1Primary, p2Primary, watchPrimary, p1Names, watchNames, p1Rivals, watchPlayers });
    } finally {
      for (const ctx of contexts) await ctx.close();
      globalThis.WebSocketPair = RealPair;
      globalThis.Response = RealResponse;
    }
  } else {
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      const errors = [];
      const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 900, hasTouch: width < 900 });
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await page.goto(`http://127.0.0.1:${port}/ironveil.html`);
      await page.waitForSelector(".stage[data-mode=ready]");
      if (width >= 1200) {
        // Test live 3D fighter & arena switch directly on launch screen.
        await page.click('[data-stage="basalt-crucible"]');
        await page.click('[data-fighter="tariq"]');
        await page.waitForTimeout(200);
        if (process.env.QA_SHOT_DIR) {
          await page.screenshot({ path: `${process.env.QA_SHOT_DIR}/ironveil-launch-select.jpg`, type: "jpeg", quality: 82 });
        }
        await page.click("#start");
      } else {
        await page.keyboard.press("Space");
      }
      await page.waitForSelector(".stage[data-mode=play]");
      await page.waitForSelector("#fight-hud:not([hidden])");
      await page.waitForTimeout(900);
      await page.keyboard.press("KeyJ");
      await page.keyboard.down("KeyD");
      await page.keyboard.press("KeyK");
      await page.keyboard.up("KeyD");
      await page.waitForTimeout(400);
      if (width < 500 && process.env.QA_SHOT_DIR) {
        await page.screenshot({ path: `${process.env.QA_SHOT_DIR}/ironveil-mobile-hud.jpg`, type: "jpeg", quality: 82 });
      }
      if (width >= 1200) {
        // Also verify 2P Local Versus launches cleanly with zero errors.
        await page.goto(`http://127.0.0.1:${port}/ironveil.html`);
        await page.waitForSelector("#local-2p");
        await page.click("#local-2p");
        await page.waitForSelector(".stage[data-mode=play]");
        await page.waitForTimeout(700);
        await page.keyboard.press("KeyF");
        await page.keyboard.press("KeyN");
        await page.waitForTimeout(300);
      }
      assert.deepEqual(errors, []);
      console.log("smoke", width, height, "OK");
      await page.close();
    }
  }
} finally {
  await browser.close();
}
