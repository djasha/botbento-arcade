// node scripts/pack-fursan-webgl.mjs <unity-webgl-dir> [out-dir]
// Build the player from a closed list of public files. The export's HTML,
// StreamingAssets, private build notes and repository never enter the package.
import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPublicText, digest } from "./pack.mjs";
import { unityAssetType } from "../worker/site.js";

export const limit = 24 * 1024 ** 2, chunkSize = 16 * 1024 ** 2;
export const buildFiles = ["WebGL.loader.js", "WebGL.framework.js.unityweb", "WebGL.wasm.unityweb"];

// This function runs in the standalone document, without the Arcade app.
async function play() {
  const $ = id => document.getElementById(id);
  const canvas = $("unity-canvas"), status = $("status"), bar = $("bar"), report = $("report");
  const focus = () => { if (!report.open) canvas.focus({ preventScroll: true }); };
  const coarse = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
  let budget = coarse ? 840000 : 1250000, mode = 0;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    $("rotate").hidden = !coarse || w >= h;
    const scale = Math.min(devicePixelRatio || 1, [1.25, 2, 1][mode],
      Math.sqrt([budget, 2073600, 460800][mode] / (w * h)));
    if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale);
    if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale);
  }
  resize();
  window.addEventListener("resize", resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  const compact = matchMedia("(pointer: coarse), (max-height: 540px), (max-width: 720px)");
  function placeOptions() {
    $(compact.matches ? "options" : "toolbar").append($("quality"), $("fullscreen"));
  }
  placeOptions();
  compact.addEventListener("change", placeOptions);
  $("quality").onclick = () => {
    mode = (mode + 1) % 3;
    $("quality").textContent = ["Auto", "Detail", "Speed"][mode];
    resize();
    focus();
  };
  $("fullscreen").hidden = !document.fullscreenEnabled;
  $("fullscreen").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { $("fullscreen").hidden = true; }
    focus();
  };
  document.onfullscreenchange = () => {
    $("fullscreen").textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
    resize();
  };
  const closeMenu = () => { $("menu").open = false; focus(); };
  canvas.onpointerdown = closeMenu;
  canvas.oncontextmenu = event => event.preventDefault();
  // Unity captures document keys. Let the browser handle typing in the dialog.
  for (const name of ["keydown", "keyup", "keypress"]) {
    window.addEventListener(name, event => {
      if (report.open) event.stopImmediatePropagation();
      else if (event.key === "Escape" && $("menu").open) closeMenu();
    }, true);
  }
  $("quick").onclick = () => {
    document.exitPointerLock?.();
    $("menu").open = false;
    report.showModal();
    $("message").focus();
  };
  $("cancel").onclick = () => { report.close(); focus(); };
  report.onclose = focus;
  $("form").onsubmit = async event => {
    event.preventDefault();
    // No URL, referrer, logs, storage, device identifiers or raw browser string.
    const message = $("message").value
      .replace(/(?:https?|file|blob|wss?):\/\/\S+|[?#]\S+|%(?:23|3f)\S+|\S*@\S*|[\w-]{20,}/gi, "[removed]")
      .replace(/\b(?:bearer|basic|authorization|cookie|password|secret|party|room|race|invite|ticket|session|(?:access|refresh|id|auth)?[-_ ]?token|(?:api|review|invite)?[-_ ]?key)\b["' \t:=]+[^\r\n]*/gi, "[removed]").trim();
    if (message.length < 8) { $("notice").textContent = "Please enter at least 8 characters."; return; }
    $("send").disabled = true;
    $("notice").textContent = "Sending…";
    try {
      const response = await fetch("../v1/reports", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          game: "fursan", source: "ingame", category: $("category").value, message, tags: [],
          context: { route: "/fursan-play/index.html", mode: $("quality").textContent, viewport: innerWidth + "x" + innerHeight },
        }),
      });
      const result = response.status === 201 && await response.json();
      if (!result?.ok || !result.id) throw Error();
      $("form").reset();
      $("notice").textContent = "Report sent. Thank you!";
    } catch { $("notice").textContent = "Couldn’t send. Please try again."; }
    finally { $("send").disabled = false; }
  };

  const controller = new AbortController();
  async function download() {
    const response = await fetch("Build/chunks.json", { cache: "no-cache" });
    if (!response.ok) throw Error("Couldn’t load the download list.");
    const { chunks, totalBytes, dataSha256 } = await response.json();
    let received = 0;
    const parts = await Promise.all(chunks.map(async ({ file, bytes, sha256 }, index) => {
      if (file !== "WebGL.data.part" + String(index).padStart(2, "0")) throw Error("Invalid part.");
      const res = await fetch("Build/" + file + "?v=" + sha256, { signal: controller.signal });
      if (!res.ok) throw Error("Couldn’t download " + file);
      const reader = res.body.getReader(), part = new Uint8Array(bytes);
      let offset = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        part.set(value, offset);
        offset += value.byteLength;
        received += value.byteLength;
        bar.value = received / totalBytes;
        status.textContent = "Downloading Al-Mawrid… " + Math.floor(bar.value * 100) + "%";
      }
      if (offset !== bytes) throw Error("Incomplete download.");
      if (crypto.subtle) {
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", part));
        if (Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") !== sha256) throw Error("Download damaged.");
      }
      return part;
    }));
    if (!received || received !== totalBytes) throw Error("Incorrect download size.");
    return { blobUrl: URL.createObjectURL(new Blob(parts, { type: "application/octet-stream" })), version: dataSha256.slice(0, 16) };
  }

  try {
    if (!document.createElement("canvas").getContext("webgl2")) throw Error("This game requires WebGL 2.");
    if (typeof createUnityInstance !== "function") throw Error("Couldn’t load the game engine.");
    const { blobUrl, version } = await download();
    let instance;
    try {
      status.textContent = "Starting Al-Mawrid…";
      instance = await createUnityInstance(canvas, {
        dataUrl: blobUrl, frameworkUrl: "Build/WebGL.framework.js.unityweb", codeUrl: "Build/WebGL.wasm.unityweb",
        companyName: "BotBento Studios", productName: "Fursan Al-Hasanat", productVersion: version,
        matchWebGLToCanvasSize: false,
        showBanner(message, type) { if (type === "error") status.textContent = message; },
      }, progress => { if (progress >= .9) status.textContent = "Compiling shaders…"; });
    } finally { URL.revokeObjectURL(blobUrl); }
    const touch = () => instance.SendMessage("Fursan HUD", "UseTouchControls");
    $("touch").disabled = false;
    $("touch").onclick = () => { touch(); closeMenu(); };
    if (coarse) canvas.addEventListener("pointerdown", touch, { once: true });
    $("loader").hidden = true;
    document.body.classList.add("ready");
    resize();
    focus();
    // Drop the auto resolution only after sustained slow frames.
    let since = performance.now() + 7000, count = 0;
    function adapt(now) {
      if (mode || document.hidden) { count = 0; since = now + 2000; }
      if (now >= since && ++count && now - since >= 3200) {
        if (count * 1000 / (now - since) < 27) {
          budget = Math.max(518400, Math.floor(Math.min(budget, canvas.width * canvas.height) * .72));
          resize();
        }
        count = 0;
        since = now + 1000;
      }
      if (budget > 518400) requestAnimationFrame(adapt);
    }
    requestAnimationFrame(adapt);
  } catch (error) {
    controller.abort();
    status.textContent = error.message || "Couldn’t start the game.";
    $("retry").hidden = false;
    $("retry").onclick = () => location.reload();
  }
}

function player(cover) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><meta name="theme-color" content="#160e09">
<title>Fursan Al-Hasanat · فُرسان الحسنات</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#160e09;color:#faeed3;font:15px/1.5 system-ui,sans-serif;overflow:hidden}
canvas{position:fixed;inset:0;width:100%;height:100%;touch-action:none;outline:none}
#loader{position:fixed;inset:0;align-content:end;padding:clamp(18px,6vw,70px);text-align:center;
background:linear-gradient(#170e071a,#170e0733 40%,#120b07eb),${cover ? 'url("TemplateData/cover.jpg") center 24% / cover,' : ""}radial-gradient(#67442b,#160e09)}
section,dialog,button,a,summary,aside,textarea,select{color:inherit;border:1px solid #ecb34d55;border-radius:12px;background:#1a110ced;padding:9px 14px}
section,dialog,aside{box-shadow:0 12px 40px #0007;width:min(100%,490px);margin:auto;padding:20px}
h1,h2,p{margin:0 0 .4em}h1,h2,b{color:#ffd98a}h1{font-size:clamp(26px,5vw,40px);line-height:1.2}
section p{font-size:13px;text-transform:uppercase;letter-spacing:.2em;color:#d5bd98}
progress{display:block;appearance:none;background:#4c3723;border:0;margin:18px 0 10px;width:100%;height:9px;border-radius:10px;overflow:hidden;accent-color:#ecb34d}
progress::-webkit-progress-bar{background:#4c3723}progress::-webkit-progress-value{background:linear-gradient(90deg,#ba7326,#ffd98a)}
progress::-moz-progress-bar{background:#ecb34d}
button,a,summary{font:600 13px system-ui;cursor:pointer;text-decoration:none}button:hover,a:hover,summary:hover{border-color:#ffd98a}
nav{position:fixed;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;white-space:nowrap}
aside{position:fixed;top:48px;left:50%;transform:translateX(-50%);white-space:normal;width:min(340px,90vw);max-height:70dvh;overflow:auto}
dialog{width:min(430px,94vw)}dialog::backdrop{background:#090604aa}textarea,select{display:block;width:100%;font:inherit;margin:6px 0 12px}#send{background:#ffd98a;color:#160e09}#notice{display:block;margin:8px 0}
@media(pointer:coarse){canvas{inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);width:calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right));height:calc(100% - env(safe-area-inset-top) - env(safe-area-inset-bottom))}}
@media(pointer:coarse),(max-height:540px),(max-width:720px){
nav{gap:3px}button,a,summary{min-height:44px;display:inline-flex;align-items:center;padding:5px 8px;font-size:12px}
.ready nav{left:calc(env(safe-area-inset-left) + 5px);top:35%;transform:none}
.ready nav:has(details:not([open]))> :is(a,button){display:none}
.ready nav:has(details[open]){top:max(6px,env(safe-area-inset-top));left:50%;transform:translateX(-50%)}
.ready details:not([open]) summary{font-size:0;width:44px;justify-content:center;border-radius:50%}
.ready details:not([open]) summary:before{content:"☰";font-size:19px;color:#ffd98a}
}
[hidden]{display:none}
</style></head><body>
<canvas id="unity-canvas" tabindex="0" aria-label="Fursan Al-Hasanat"></canvas>
<div id="loader"><section><h1 lang="ar" dir="rtl">فُرسان الحسنات</h1><p>Fursan Al-Hasanat</p>
<progress id="bar" aria-label="Downloading Al-Mawrid" max="1" value="0"></progress>
<div id="status" role="status">Downloading Al-Mawrid… 0%</div><button id="retry" hidden>Retry</button>
<div id="rotate" hidden dir="rtl" lang="ar">لأفضل تجربة، أدِر الهاتف أفقياً</div></section></div>
<nav id="toolbar"><a href="../">Back to Arcade</a><button id="quick">Quick Report</button>
<details id="menu"><summary aria-label="Controls and display">Controls</summary><aside>
<div id="options"><button id="quality" title="Graphics quality">Auto</button> <button id="fullscreen">Fullscreen</button></div>
<p lang="ar" dir="rtl">حرّك العصا بيسارك واسحب بيمينك للنظر. اضغط على زر التفاعل قرب الشخص أو الفرس.</p>
<button id="touch" disabled>Show touch controls · أزرار اللمس</button>
<p><b>Touch</b> Move on the left, drag on the right to look. Tap a reply to choose it.</p>
<b>1 / 2 / 3</b> Choose a path or reply<br><b>Enter</b> Start or continue<br><b>P / M</b> Pause or toggle sound<br>
<b>WASD / Arrows</b> Move · <b>Shift</b> Sprint<br><b>Space</b> Jump or vault · <b>C / Ctrl</b> Roll<br>
<b>E</b> Talk, interact or mount · <b>F</b> Whistle<br><b>Drag / Scroll</b> Look or zoom · <b>Tab / V</b> Free-look
</aside></details></nav>
<dialog id="report" aria-labelledby="heading"><form id="form"><h2 id="heading">Quick Report</h2>
<label>Category<select id="category">${["Bug", "Graphics", "Controls", "Performance", "Audio", "Gameplay", "Idea"].map(c => `<option value="${c.toLowerCase()}">${c}</option>`).join("")}</select></label>
<label>What happened?<textarea id="message" required minlength="8" maxlength="1200" rows="4" placeholder="Leave out personal details and invite codes."></textarea></label>
<output id="notice" role="status"></output><button type="button" id="cancel">Close</button> <button id="send">Send report</button>
</form></dialog>
<script src="Build/WebGL.loader.js"></script><script>(${play})();</script></body></html>\n`;
}

export async function packFursanWebgl(input, output = "public/fursan-play") {
  assert(input, "Usage: node scripts/pack-fursan-webgl.mjs <unity-webgl-dir> [out-dir]");
  const out = resolve(output);
  assert(out !== resolve(input), "Use a separate output directory");
  for (const dir of ["Build", "TemplateData"]) {
    assert((await lstat(resolve(input, dir))).isDirectory(), "Expected export directory: " + dir);
  }
  await mkdir(dirname(out), { recursive: true });
  const stage = await mkdtemp(resolve(dirname(out), ".fursan-"));
  async function source(name) {
    const file = resolve(input, name);
    assert((await lstat(file)).isFile(), "Expected regular file: " + name);
    return readFile(file);
  }
  async function emit(name, bytes) {
    assert(bytes.length && Buffer.byteLength(bytes) < limit, "Empty or oversized output: " + name);
    if (/\.(js|css|html|json)$/.test(name)) {
      const text = bytes.toString();
      checkPublicText(name, text);
      assert(!/\.private\/|review\.key|[?#&](?:key|token|invite|room|party|ticket)=/i.test(text), "Private link in " + name);
    }
    await writeFile(resolve(stage, name), bytes);
  }
  try {
    await mkdir(resolve(stage, "Build"));
    await mkdir(resolve(stage, "TemplateData"));
    for (const file of buildFiles) await emit("Build/" + file, await source("Build/" + file));
    const art = await readdir(resolve(input, "TemplateData"));
    for (const file of art) {
      const name = "TemplateData/" + file;
      if (unityAssetType("fursan-play/" + name)) await emit(name, await source(name));
    }
    const data = await source("Build/WebGL.data.unityweb");
    assert(data.length && data.length <= 100 * chunkSize, "Expected 1 to 100 data parts");
    const chunks = [];
    for (let offset = 0; offset < data.length; offset += chunkSize) {
      const part = data.subarray(offset, offset + chunkSize);
      const file = "WebGL.data.part" + String(chunks.length).padStart(2, "0");
      await emit("Build/" + file, part);
      chunks.push({ file, ...digest(part) });
    }
    const manifest = { chunks, totalBytes: data.length, dataSha256: digest(data).sha256 };
    await emit("Build/chunks.json", JSON.stringify(manifest, null, 2) + "\n");
    await emit("index.html", player(art.includes("cover.jpg")));
    // Only replace an empty directory or an earlier generated package.
    const existing = await lstat(out).catch(error => { if (error.code !== "ENOENT") throw error; });
    if (existing) {
      assert(existing.isDirectory(), "Invalid output directory");
      const files = await readdir(out, { recursive: true });
      assert(!files.length || files.includes("Build/chunks.json") && files.every(name =>
        ["Build", "TemplateData", "index.html"].includes(name) || unityAssetType("fursan-play/" + name)),
      "Refusing to replace unrelated files");
      await rm(out, { recursive: true });
    }
    await rename(stage, out);
    return manifest;
  } finally { await rm(stage, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const manifest = await packFursanWebgl(process.argv[2], process.argv[3]);
  console.log("Packed Fursan:", manifest.totalBytes, "bytes in", manifest.chunks.length, "parts");
}
