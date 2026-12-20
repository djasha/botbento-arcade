// Optional local cover capture tool. Requires Playwright and installed Chrome.
// Start `npx vite --port 5289` first, then run with `--covers`.
import fs from "node:fs";
import assert from "node:assert/strict";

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
  } else {
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      const errors = [];
      const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 900, hasTouch: width < 900 });
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await page.goto(`http://127.0.0.1:${port}/ironveil.html`);
      await page.waitForSelector(".stage[data-mode=ready]");
      await page.keyboard.press("Space");
      await page.waitForSelector(".stage[data-mode=play]");
      await page.waitForTimeout(900);
      await page.keyboard.press("KeyJ");
      await page.keyboard.down("KeyD");
      await page.keyboard.press("KeyK");
      await page.keyboard.up("KeyD");
      await page.waitForTimeout(400);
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
