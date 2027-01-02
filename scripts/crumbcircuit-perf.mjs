// Optional post-build headless Chrome run. The same four solo starts at
// desktop density, with no external traffic or account. Timing is diagnostic:
// no program should link or resolve for the first time once racing starts.
// --finish checks through the podium.
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  const cli = realpathSync(execFileSync("which", ["playwright"], { encoding: "utf8" }).trim());
  ({ chromium } = createRequire(cli)("playwright"));
}

const origin = "https://arcade.botbento.com";
const throughFinish = process.argv.includes("--finish");
const resume = process.argv.includes("--resume");
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || "chrome",
  args: ["--enable-gpu"],
});
const errors = [];
try {
  for (const track of ["toast", "sofa", "moon", "bath"]) {
    const page = await browser.newPage({
      viewport: { width: 1512, height: 900 },
      deviceScaleFactor: 2,
      serviceWorkers: "block",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (/shader error|context lost|WebGL: INVALID/i.test(m.text())) errors.push(m.text().slice(0, 180));
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith("/v1/")) return route.fulfill({ json: {} });
      return route.fulfill({ path: resolve("dist", "." + url.pathname) });
    });
    await page.addInitScript(() => {
      localStorage.setItem("arcade.sound", "off");
      const proto = WebGL2RenderingContext.prototype,
        link = proto.linkProgram,
        infoLog = proto.getProgramInfoLog;
      window.links = window.shaderReads = 0;
      proto.getProgramInfoLog = function (program) {
        window.shaderReads++;
        return infoLog.call(this, program);
      };
      proto.linkProgram = function (program) {
        window.links++;
        return link.call(this, program);
      };
    });
    await page.goto(origin + "/crumbcircuit.html");
    const start = page.locator('.stage[data-mode="ready"] .launch #start');
    await start.waitFor();
    if (track !== "toast") await page.locator(`[data-field=stage] [data-choice="${track}"]`).click();
    if (resume && track === "sofa") await page.locator('[data-field=character] [data-choice="pop"]').click();
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    const counts = () => page.evaluate(() => ({ links: window.links, reads: window.shaderReads }));
    let { links, reads } = await counts();
    assert.ok(reads > 0, "observed program checks during loading");
    await start.click();
    await page.locator('.stage[data-mode="play"]').waitFor();
    await page.keyboard.down("w");
    const sample = page.evaluate(
      () =>
        new Promise((resolve) => {
          const canvas = document.querySelector("#world"),
            gl = canvas.getContext("webgl2");
          const intervals = [];
          let start, previous;
          function frame(now) {
            start ??= now;
            if (previous && now - start > 2400) intervals.push(now - previous);
            previous = now;
            const progress = Number(document.querySelector("#progress i").style.transform.slice(7, -1));
            if ((now - start < 9000 || progress < 0.1) && now - start < 30000)
              return requestAnimationFrame(frame);
            intervals.sort((a, b) => a - b);
            const ms = (p) => Math.round(intervals[Math.floor(p * (intervals.length - 1))] * 10) / 10;
            resolve({
              links: window.links,
              reads: window.shaderReads,
              progress,
              frames: intervals.length,
              width: canvas.width,
              height: canvas.height,
              p50: ms(0.5),
              p95: ms(0.95),
              p99: ms(0.99),
              error: gl.getError(),
              lost: gl.isContextLost(),
            });
          }
          requestAnimationFrame(frame);
        }),
    );
    await page.waitForTimeout(3000);
    await page.keyboard.press("Space");
    await page.keyboard.down("Shift");
    await page.waitForTimeout(640);
    await page.keyboard.up("Shift");
    const result = await sample;
    console.log(track, { ...result, newLinks: result.links - links, newReads: result.reads - reads });
    assert.deepEqual(errors, []);
    assert.ok(links > 0 && result.frames > 0 && result.progress >= 0.1);
    assert.equal(result.error, 0);
    assert.equal(result.lost, false);
    assert.equal(result.links, links, "a program linked after the start");
    assert.equal(result.reads, reads, "shader details resolved during the race");
    if (resume) {
      await page.keyboard.up("w");
      await page.locator("#pause").click();
      await page.locator('.stage[data-mode="paused"]').waitFor();
      await page.reload();
      await start.waitFor();
      assert.match(await start.textContent(), /continue/i);
      const selection = page.locator('[data-field=stage] [aria-pressed=true]');
      assert.equal(await selection.getAttribute("data-choice"), track, "show the saved track before Continue");
      if (track === "sofa")
        assert.equal(await page.locator("[data-field=character] [aria-pressed=true]").getAttribute("data-choice"), "pop");
      ({ links, reads } = await counts());
      await start.click();
      await page.locator('.stage[data-mode="play"]').waitFor();
      await page.keyboard.down("w");
      await page.waitForFunction(
        (progress) => Number(document.querySelector("#progress i").style.transform.slice(7, -1)) > progress,
        result.progress,
      );
      const count = await counts();
      console.log(track, "resume", { links, newLinks: count.links - links, newReads: count.reads - reads });
      assert.equal(count.links, links, "Continue rebuilt the loaded course");
      assert.equal(count.reads, reads, "Continue resolved new shader details");
      assert.deepEqual(errors, []);
    }
    if (throughFinish) {
      const results = page.locator('.stage[data-mode="ended"] .result');
      await results.waitFor({ timeout: 220_000 });
      await page.keyboard.up("w");
      assert.match(await results.locator("p").innerText(), /Best lap/);
      const finish = await page.evaluate(() => {
        const gl = document.querySelector("#world").getContext("webgl2");
        return { links: window.links, reads: window.shaderReads, lost: gl.isContextLost(), error: gl.getError() };
      });
      console.log(track, "finish", { ...finish, newLinks: finish.links - links, newReads: finish.reads - reads });
      assert.deepEqual(errors, []);
      assert.deepEqual(finish, { links, reads, lost: false, error: 0 }, "check the last lap and podium");
    }
    await page.close();
  }
} finally {
  await browser.close();
}
