// Optional post-build smoke test. Serve the built pages in memory and bridge
// Chromium's WebSocket routes to the Worker Match. No public server or GPU.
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
const errors = [], rooms = new Map();
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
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
  const { sockets, match } = rooms.get(path);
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
async function open(id, hash = "") {
  const page = await context.newPage();
  monitor(page);
  await page.goto(origin + "/" + id + ".html" + hash);
  await page.waitForSelector(".stage[data-mode=ready]");
  return page;
}
try {
  for (const game of collection.filter(g => coopConfig(g)?.twoOnly)) {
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
        if (box) assert.ok(box.y >= world.y + world.height && box.y + box.height <= height,
          game.id + " " + element + " must fit below the canvas at " + width);
      }
    }
    console.log(game.id, "local", await page.locator("#rivals").innerText());
    await page.close();
    // Boot the downloaded file with its own CSP and no asset server. This
    // catches inline WASM and startup errors that a checksum cannot detect.
    const offline = await browser.newPage({ offline: true, viewport: { width: 800, height: 540 } });
    monitor(offline);
    await offline.addInitScript(() => localStorage.setItem("arcade.sound", "off"));
    await offline.goto(pathToFileURL("dist/offline/" + game.id + ".html").href);
    await offline.click("#start");
    await offline.waitForSelector(".stage[data-mode=play]");
    assert.equal(await offline.evaluate(() => document.querySelector("#world").getContext("webgl2").getError()), 0);
    await offline.close();
    console.log(game.id, "offline OK");
  }
  const host = await open("pawsfury", "#host");
  await host.waitForSelector("#invite:enabled");
  const [path] = rooms.keys();
  const guest = await open("pawsfury", "#race=" + path.split("/").at(-1));
  await guest.click("#start");
  await host.waitForSelector("#start-race:visible");
  await host.click(".lobby-pick [data-choice=neon-dojo]");
  await host.click(".lobby-pick [data-choice=versus]");
  await guest.click(".lobby-pick [data-choice=kitsune]");
  await host.waitForSelector(".race-seats span:nth-child(2):has-text('Kira')");
  await guest.waitForSelector(".lobby-pick [data-choice=versus][aria-pressed=true]:disabled");
  await host.click("#start-race");
  await Promise.all([host,guest].map(p => p.waitForSelector(".stage[data-mode=play]")));
  await guest.waitForSelector("#rivals:has-text('Live 1v1')");
  const { sockets } = rooms.get(path);
  for (const socket of sockets) {
    assert.equal(socket.state.stage, "neon-dojo");
    assert.deepEqual(socket.state.picks, ["bao","kitsune"]);
  }
  await guest.waitForFunction(() => parseFloat(document.querySelector("#progress i").style.transform.slice(7)) > .001);
  assert.ok(sockets.every(s => s.state.pvpTick > 10));
  await guest.close();
  await host.waitForSelector("#rivals:has-text('AI took over')");
  console.log("Invite, two devices, stage, mode, character, input relay, disconnect passed");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
