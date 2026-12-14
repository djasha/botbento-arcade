// Optional local art and acceptance tool. Requires Playwright and installed Chrome.
// For --covers use the Vite dev server on 5287. For checks preview dist on 5288.
import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
console.log("Chrome", browser.version());
try {
  if (process.argv.includes("--covers")) await covers();
  else await verify();
} finally {
  await browser.close();
}

async function covers() {
  for (const model of [false, true]) {
    const page = await browser.newPage({
      viewport: model ? { width: 530, height: 375 } : { width: 2176, height: 1360 },
    });
    page.on("pageerror", console.error);
    await page.goto("http://127.0.0.1:5287/scripts/" + (model ? "studio" : "capture") + ".html?game=sunspire");
    await page.waitForFunction(() => window.capture?.ready || window.assetView?.ready);
    if (model) await page.evaluate(() => assetView.angle(3, 3, 11));
    const size = await page.locator("canvas").evaluate((c) => [c.width, c.height]);
    assert.deepEqual(size, model ? [1060, 750] : [2176, 1360]);
    const data = await page.evaluate(() => window.capture?.image() || assetView.image());
    const name = "public/covers/sunspire" + (model ? "-model" : "") + ".webp";
    fs.writeFileSync(name, Buffer.from(data.split(",")[1], "base64"));
    console.log(name, await page.evaluate(() => window.capture?.draw || assetView.size));
    await page.close();
  }
}

async function verify() {
  for (const offline of [false, true])
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
      [844, 390],
    ]) {
      const errors = [],
        requests = [];
      const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 900, hasTouch: width < 900 });
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("request", (r) => {
        if (/^https?:/.test(r.url())) requests.push(r.url());
      });
      page.setDefaultTimeout(30000);
      if (offline) await page.context().setOffline(true);
      const url = offline
        ? require("node:url").pathToFileURL(process.cwd() + "/dist/offline/sunspire.html").href
        : "http://127.0.0.1:5288/sunspire.html";
      try {
        await page.goto(url);
        await page.waitForSelector(".stage[data-mode=ready]");
        await page.click("#arena");
        await page.selectOption("#environment", width === 390 ? "mistwood-harbor" : "starlight-observatory");
        await page.selectOption("#character", "trickster");
        if (width === 1280) {
          await page.click("#relay");
          await page.waitForSelector("#feedback article");
          await page.waitForFunction(() => +document.querySelector("#seek-run").value > 0);
          await page.click("#toggle-run");
          await page.locator("#seek-run").fill("60");
          assert.match(await page.innerText("#timeline"), /1.0s/);
          const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export-run")]);
          const data = JSON.parse(fs.readFileSync(await download.path()));
          assert.equal(data.events.filter((e) => e.kind === "dialogue").length, 12);
          await page.click("#close");
          await page.click("#arena");
          await page.setInputFiles("#import-run", await download.path());
          await page.waitForSelector("#feedback article");
          await page.click("#close");
          await page.click("#arena");
        }
        await page.click("#play-bots");
        await page.waitForSelector("#stick");
        if (width < 900) {
          const stick = await page.locator("#stick").boundingBox();
          await page.touchscreen.tap(stick.x + 20, stick.y + 20);
          await page.tap("[data-input=alt]");
        } else await page.keyboard.press("Shift");
        await page.waitForSelector("#rivals:not([hidden])");
        const boxes = await page.evaluate(() =>
          ["#stick", "#hint", "#stats", "#rivals", ".pedals"].map((s) => {
            let { x, y, right, bottom } = document.querySelector(s).getBoundingClientRect();
            return [x, y, right, bottom].map(Math.round);
          }),
        );
        assert.ok(
          boxes.every(([x, y, r, b]) => x >= 0 && y >= 0 && r <= width && b <= height),
          JSON.stringify(boxes),
        );
        if (offline) assert.equal(requests.length, 0);
        console.log(offline ? "offline" : "site", width, height, boxes, errors);
        assert.deepEqual(errors, []);
      } catch (e) {
        console.log(errors, await page.locator("body").innerText());
        throw e;
      } finally {
        await page.close();
      }
    }
}
