// Optional post-build smoke test. Serve the built pages in memory and bridge
// Chromium's WebSocket routes to the Worker Match. CHROME_CHANNEL=chrome uses
// the installed browser's GPU. VK_DRIVER_FILES selects hardware Vulkan.
// Name one or more games to test only those.
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Match } from "../worker/match.js";
import { collection } from "../src/catalog.js";
import { coopConfig } from "../src/coop.js";

let chromium;
try { ({ chromium } = await import("playwright")); }
catch {
  const cli = realpathSync(execFileSync("which", ["playwright"], { encoding: "utf8" }).trim());
  ({ chromium } = createRequire(cli)("playwright"));
}
const origin = "https://arcade.botbento.com";
const errors = [], rooms = new Map(), only = process.argv.slice(2);
const games = collection.filter(g => coopConfig(g)?.twoOnly && (!only.length || only.includes(g.id)));
assert.ok(games.length, "No two-player game called " + only.join(", "));
const vulkan = !!process.env.VK_DRIVER_FILES;
const channel = vulkan ? "chrome" : process.env.CHROME_CHANNEL;
const args = channel ? ["--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
if (vulkan) args.push("--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan");
const browser = await chromium.launch({ channel, args });
const context = await browser.newContext({
  viewport: { width: 800, height: 540 }, reducedMotion: "reduce", serviceWorkers: "block",
});
await context.route("**/*", route => {
  const { origin: host, pathname } = new URL(route.request().url());
  if (host !== origin || pathname.startsWith("/v1/")) return route.abort();
  return route.fulfill({ path: "dist" + pathname });
});
await context.addInitScript(() => {
  const pads = [-1, 1].map((x, index) => ({
    index, id: "Virtual pad " + index, connected: true, axes: [x, 0],
    buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })),
  }));
  Object.defineProperty(navigator, "getGamepads", { value: () => pads });
  localStorage.setItem("arcade.sound", "off");
});
class Socket {
  readyState = 1;
  send(raw) { this.route.send(raw); }
  serializeAttachment(value) { this.state = structuredClone(value); }
  deserializeAttachment() { return structuredClone(this.state); }
  close() { this.readyState = 3; this.route.close(); }
}
globalThis.WebSocketPair = class { 0 = {}; 1 = new Socket(); };
// Node's Response rejects the Worker-specific 101 upgrade.
globalThis.Response = class extends Response {
  constructor(body, init) {
    if (init?.status === 101) return init;
    super(body, init);
  }
};
await context.routeWebSocket("**/*", async route => {
  const path = new URL(route.url()).pathname;
  const [, , kind, id, difficulty] = path.split("/");
  assert.equal(kind, "race");
  if (!rooms.has(path)) {
    const sockets = [];
    const match = new Match({
      getWebSockets: () => sockets, storage: { async setAlarm() {} },
      acceptWebSocket: s => sockets.push(s),
    });
    rooms.set(path, { sockets, match });
  }
  const { sockets, match, holdJoin } = rooms.get(path);
  if (holdJoin) await holdJoin;
  const accept = match.ctx.acceptWebSocket;
  match.ctx.acceptWebSocket = socket => {
    socket.route = route;
    accept(socket);
    route.onMessage(msg => match.receive(socket, msg));
    route.onClose(() => { socket.readyState = 3; match.roster(); });
  };
  const joining = match.join(id, difficulty);
  match.ctx.acceptWebSocket = accept;
  assert.equal((await joining).status, 101);
});
function monitor(page) {
  page.setDefaultTimeout(30000);
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error" || /THREE\..*error|WebGL: INVALID|shader error/i.test(m.text())) errors.push(m.text()); });
}
async function checkGL(page) {
  const { error, lost, device } = await page.evaluate(() => {
    const gl = document.querySelector("#world").getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return { device: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), lost: gl.isContextLost(), error: gl.getError() };
  });
  assert.equal(error, 0);
  assert.equal(lost, false);
  if (vulkan) assert.match(device, /Vulkan/i);
  if (channel) assert.doesNotMatch(device, /SwiftShader|llvmpipe/i);
  return device;
}
async function open(id, hash = "") {
  const page = await context.newPage();
  monitor(page);
  await page.goto(origin + "/" + id + ".html" + hash);
  await page.waitForSelector(".stage[data-mode=ready]");
  return page;
}
try {
  for (const game of games) {
    const page = await open(game.id);
    assert.equal(await page.locator(".launch [data-connected=true]").count(), 2);
    await page.click("#local-2p");
    await page.waitForSelector(".stage[data-mode=play]");
    await page.waitForSelector("#rivals [data-connected=true]");
    await page.keyboard.down("f");
    await page.keyboard.down("m");
    // The first lantern takes a puzzle to light. Its opening chapter card
    // appears on the first simulated frame, before progress leaves zero.
    if (game.id === "mosslight") await page.waitForSelector("[data-mosslight] #card.on");
    else await page.waitForFunction(() => document.querySelector("#progress i").style.transform !== "scaleX(0)");
    for (const [width, height] of [[1100, 720], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const world = await page.locator("#world").boundingBox();
      for (const element of ["#rivals", "#hint"]) {
        const box = await page.locator(element).boundingBox();
        if (!box) continue;
        if (game.id !== "crumbcircuit") {
          assert.ok(box.y >= world.y + world.height && box.y + box.height <= height,
            game.id + " " + element + " must fit below the canvas at " + width);
          continue;
        }
        // This picture fills the screen. Its caption is a strip of tape on
        // top, which must stay in view and clear of the dials and buttons.
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height,
          game.id + " " + element + " must stay in view at " + width);
        for (const other of await page.locator("#stats, .cc-clock, #progress, #pad button, #pad #stick").all()) {
          const b = await other.boundingBox();
          if (b) assert.ok(box.x + box.width <= b.x || b.x + b.width <= box.x || box.y + box.height <= b.y || b.y + b.height <= box.y,
            game.id + " " + element + " must not cover " + await other.evaluate(e => e.id || e.className) + " at " + width);
        }
      }
    }
    console.log(game.id, "local", await page.locator("#rivals").innerText(), await checkGL(page));
    await page.close();
    // Boot the downloaded file with its own CSP and no asset server. This
    // catches inline WASM and startup errors that a checksum cannot detect.
    const offline = await browser.newPage({ offline: true, viewport: { width: 800, height: 540 } });
    monitor(offline);
    await offline.addInitScript(() => localStorage.setItem("arcade.sound", "off"));
    await offline.goto(pathToFileURL("dist/offline/" + game.id + ".html").href);
    await offline.click("#start");
    await offline.waitForSelector(".stage[data-mode=play]");
    await checkGL(offline);
    await offline.close();
    console.log(game.id, "offline OK");

    const host = await open(game.id, "#host");
    await host.waitForSelector("#invite:enabled");
    const path = [...rooms.keys()].find(path => path.startsWith("/v1/race/" + game.id + "/"));
    const guest = await open(game.id, "#race=" + path.split("/").at(-1));
    const cars = game.id === "crumbcircuit";
    // A guest can choose a driver before the server assigns a seat. Hold
    // the handshake so a fast local connection cannot hide a dropped pick.
    const gate = cars ? Promise.withResolvers() : null;
    if (gate) rooms.get(path).holdJoin = gate.promise;
    try {
      await guest.click("#start");
      if (gate) {
        const jet = guest.locator(".lobby-pick [data-choice=jet]");
        await guest.click(".lobby-pick [data-choice=pop]");
        await jet.click();
        assert.equal(await guest.locator(".race-seats .filled").count(), 0);
        assert.equal(await jet.getAttribute("aria-pressed"), "true", "Keep the last pick while connecting");
        assert.ok(await guest.locator(".lobby-pick [data-choice=moon]").isDisabled());
      }
    } finally { gate?.resolve(); }
    await host.waitForSelector("#start-race:visible");
    const duel = game.id === "pawsfury" || cars;
    if (cars) {
      await host.click(".lobby-pick [data-choice=moon]");
      await host.click(".lobby-pick [data-choice=versus]");
      await host.waitForSelector(".race-seats span:nth-child(2):has-text('Jet')");
      await guest.waitForSelector(".lobby-pick [data-choice=moon][aria-pressed=true]:disabled");
      await guest.waitForSelector(".lobby-pick [data-choice=versus][aria-pressed=true]:disabled");
    } else if (duel) {
      await host.click(".lobby-pick [data-choice=neon-dojo]");
      await host.click(".lobby-pick [data-choice=versus]");
      await guest.click(".lobby-pick [data-choice=kitsune]");
      await host.waitForSelector(".race-seats span:nth-child(2):has-text('Kira')");
      await guest.waitForSelector(".lobby-pick [data-choice=versus][aria-pressed=true]:disabled");
    }
    await host.click("#start-race");
    const { sockets } = rooms.get(path);
    assert.equal(sockets.length, 2);
    await Promise.all([host, guest].map(async (p, index) => {
      await p.waitForSelector(".stage[data-mode=play]");
      const seat = "P" + (index + 1) + " · " + (duel ? "1v1" : "Co-Op");
      await p.waitForSelector('#rivals:has-text("' + seat + '")');
      await p.keyboard.down("f");
    }));
    // Require continuing input from both seats after the countdown.
    const deadline = Date.now() + 10000;
    while (sockets.some(s => s.state.pvpTick < 60) && Date.now() < deadline) await host.waitForTimeout(50);
    for (const socket of sockets) {
      assert.ok(socket.state.pvp && socket.state.pvpTick >= 60, game.id + " stalled");
      if (duel) {
        assert.equal(socket.state.stage, cars ? "moon" : "neon-dojo");
        assert.deepEqual(socket.state.picks, cars ? ["zip","jet"] : ["bao","kitsune"]);
      }
    }
    if (duel) await guest.waitForFunction(() => parseFloat(document.querySelector("#progress i").style.transform.slice(7)) > .001);
    await Promise.all([host, guest].map(checkGL));
    console.log(game.id, "online lockstep", sockets.map(s => s.state.pvpTick));
    await guest.close();
    await host.waitForSelector("#rivals:has-text('AI took over')");
    await host.close();
  }
  console.log("Invite, two devices, stage, mode, character, input relay, disconnect passed");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
