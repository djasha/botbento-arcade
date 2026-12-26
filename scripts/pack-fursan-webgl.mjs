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
async function play(tagLabels) {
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
  const quality = ["Auto", "High", "Low"];
  const label = (button, text) => {
    button.title = text;
    button.setAttribute("aria-label", text);
  };
  const toggle = $("toggle");
  toggle.onclick = () => {
    $("menu").open = false;
    const collapsed = $("toolbar").classList.toggle("collapsed");
    toggle.setAttribute("aria-expanded", String(!collapsed));
    label(toggle, collapsed ? "Expand toolbar" : "Collapse toolbar");
    focus();
  };
  $("quality").onclick = () => {
    mode = (mode + 1) % 3;
    $("mode").textContent = quality[mode];
    label($("quality"), quality[mode] + " quality");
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
    const text = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
    $("screen").textContent = text;
    label($("fullscreen"), text);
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
    if (!$("fields").disabled) $("notice").textContent = "";
    report.showModal();
  };
  $("cancel").onclick = () => report.close();
  report.onclose = focus;
  const form = $("form");
  const selected = () => Object.keys(tagLabels).filter(tag => $(tag).checked);
  form.oninput = () => {
    $("notice").textContent = "";
    // One-tap presets must never replace a player's custom report.
    $("presets").disabled = !!($("message").value || selected().length || $("category").value !== "bug");
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if ($("fields").disabled) return;
    const preset = ["collision", "ui"].find(tag => tag === event.submitter?.value);
    const tags = preset ? [preset] : selected();
    // No URL, referrer, logs, storage, device identifiers or raw browser string.
    let message = $("message").value
      .replace(/(?:https?|file|blob|wss?):\/\/\S+|[?#]\S+|%(?:23|3f)\S+|\S*@\S*|[\w-]{20,}/gi, "[removed]")
      .replace(/\b(?:bearer|basic|authorization|cookie|password|secret|party|room|race|invite|ticket|session|(?:access|refresh|id|auth)?[-_ ]?token|(?:api|review|invite)?[-_ ]?key)\b["' \t:=]+[^\r\n]*/gi, "[removed]").trim();
    if (preset === "collision") message = "I'm stuck on an obstacle.";
    else if (preset === "ui") message = "Interface elements overlap.";
    else if (!message && tags.length) message = "Issue reported: " + tags.map(tag => tagLabels[tag]).join(", ");
    if (message.length < 8 || message.length > 1200) {
      $("notice").textContent = "Select a tag or describe the issue in 8 to 1200 characters.";
      return;
    }
    $("fields").disabled = true;
    $("notice").textContent = "Sending…";
    try {
      const response = await fetch("../v1/reports", {
        method: "POST", mode: "same-origin", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          game: "fursan", source: "ingame", category: $("category").value, message, tags,
          context: { route: "/fursan-play/index.html", mode: quality[mode], viewport: innerWidth + "x" + innerHeight },
        }),
      });
      const result = response.status === 201 && await response.json();
      if (!result?.ok || !result.id) throw Error();
      form.reset();
      $("presets").disabled = false;
      $("notice").textContent = "Report sent. Thank you!";
    } catch { $("notice").textContent = "Couldn’t send. Please try again."; }
    finally { $("fields").disabled = false; }
  };

  const controller = new AbortController();
  async function download() {
    const response = await fetch("Build/chunks.json", { cache: "no-cache" });
    if (!response.ok) throw Error("Couldn’t load the download list.");
    const { chunks, totalBytes, dataSha256 } = await response.json();
    let received = 0, complete = 0;
    // Reserve the last fifth of the bar for Unity's own startup progress.
    const mb = bytes => Math.round(bytes / 1024 ** 2) + " MB";
    function progress() {
      bar.value = .8 * received / totalBytes;
      const text = "Downloading citadel assets (" + complete + "/" + chunks.length + " · " +
        mb(received) + " / " + mb(totalBytes) + ")…";
      if (status.textContent !== text) status.textContent = text;
    }
    progress();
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
        progress();
      }
      if (offset !== bytes) throw Error("Incomplete download.");
      if (crypto.subtle) {
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", part));
        if (Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") !== sha256) throw Error("Download damaged.");
      }
      complete++;
      progress();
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
      status.textContent = "Preparing WebGL2 engine…";
      instance = await createUnityInstance(canvas, {
        dataUrl: blobUrl, frameworkUrl: "Build/WebGL.framework.js.unityweb", codeUrl: "Build/WebGL.wasm.unityweb",
        companyName: "BotBento Studios", productName: "Fursan Al-Hasanat", productVersion: version,
        matchWebGLToCanvasSize: false,
        showBanner(message, type) { if (type === "error") status.textContent = message; },
      }, progress => {
        bar.value = .8 + .2 * progress;
        if (progress >= .9) status.textContent = "Starting Al-Mawrid…";
      });
    } finally { URL.revokeObjectURL(blobUrl); }
    const touch = () => instance.SendMessage("Fursan HUD", "UseTouchControls");
    $("touch").disabled = false;
    $("touch").onclick = () => { touch(); closeMenu(); };
    if (coarse) canvas.addEventListener("pointerdown", touch, { once: true });
    $("loader").hidden = true;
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

const tagLabels = {
  collision: "Collision / Stuck", ui: "UI / Layout", controls: "Controls",
  graphics: "Graphics", audio: "Audio", performance: "Performance",
};

function icon(path) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

function player(cover, version) {
  const flag = icon("M5 21V4c6-5 8 4 15 0v10c-7 4-9-5-15 0");
  const rule = '<div class="rule" aria-hidden="true"><i></i></div>';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><meta name="theme-color" content="#160e09">
<title>Fursan Al-Hasanat · فُرسان الحسنات</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:dark;--gold:#ffda8b;--line:rgba(236,179,77,.36);--top:max(10px,env(safe-area-inset-top));--edge:max(8px,env(safe-area-inset-left),env(safe-area-inset-right))}
body{margin:0;background:#100d0b;color:#fff1d6;font:15px/1.5 system-ui,sans-serif;overflow:hidden}
canvas{position:fixed;inset:0;width:100%;height:100%;touch-action:none;outline:none}
button,a,summary,select,textarea{color:inherit;font:inherit;border:1px solid var(--line);border-radius:12px;background:#0c0b0a99}
button,a,summary,.chip{display:inline-flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;text-decoration:none;
font:600 13px/1.2 system-ui,sans-serif;min-height:42px;padding:8px 14px;transition:background .16s,box-shadow .16s}
button,a,summary,.chip{-webkit-tap-highlight-color:transparent}
button:disabled{opacity:.5;cursor:default}
:is(button:enabled,a,summary):hover,.chip:not(:has(:checked)):hover,details[open] summary{background:#e7a84426;box-shadow:inset 0 0 0 1px var(--line),0 0 16px #ffb94824}
:focus-visible,.chip:has(:focus-visible){outline:2px solid var(--gold);outline-offset:2px}
svg,b,h1,h2,#notice{color:var(--gold)}
h1,h2,p{margin:0}
section,dialog,aside,nav{border:1px solid var(--line);border-radius:20px;background:linear-gradient(125deg,#61391035,transparent 48%),#100e0deb;
backdrop-filter:blur(12px);box-shadow:0 12px 40px #0008,inset 0 1px #ffe6ae17,inset 0 0 25px #eca23809}
nav{position:fixed;top:var(--top);left:50%;transform:translateX(-50%);padding:4px;border-radius:50px;background:#100e0ddd;
display:flex;align-items:center;gap:2px;white-space:nowrap;box-shadow:0 4px 16px #0005,inset 0 1px #ffe6ae20}
nav :is(a,button,summary){min-height:36px;padding:7px 12px;border:none;border-radius:40px;background:none}
summary{list-style:none}
summary::-webkit-details-marker{display:none}
#quick{background:linear-gradient(115deg,#edaa392b,#edaa3914);color:var(--gold)}
#toggle{width:36px;padding:0;box-shadow:inset 0 0 0 1px var(--line);background:#eab55512}
nav.collapsed{left:var(--edge);transform:none;padding:2px}
.collapsed>:not(#toggle){display:none}
.collapsed #toggle svg{transform:rotate(180deg)}
aside{position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);white-space:normal;
width:min(360px,90vw);max-height:calc(100dvh - var(--top) - 80px);overflow:auto;padding:18px;font-size:14px}
aside p{margin-bottom:12px}
#touch{border:1px solid var(--line);margin-bottom:12px}
#loader:not([hidden]){display:grid}
#loader{position:fixed;inset:0;justify-items:center;align-items:end;padding:80px 16px max(6vh,env(safe-area-inset-bottom));overflow:auto;
background:linear-gradient(#100a07e0,transparent 25%,#110b0844 50%,#0b0908fa 94%),${cover ? 'url("TemplateData/cover.jpg") 59% 32% / auto 152% no-repeat,' : ""}radial-gradient(#67442b,#160e09)}
section{width:min(100%,470px);text-align:center;padding:22px clamp(16px,5vw,34px) 26px;outline:1px solid #ecb34d26;outline-offset:-6px}
h1{font:bold clamp(32px,5vw,40px)/1.35 Georgia,serif;text-shadow:0 2px 12px #da842d4d}
section p{font:600 14px/1.5 Georgia,serif;letter-spacing:.19em;text-transform:uppercase;margin-top:4px}
.rule{display:flex;align-items:center;gap:14px;margin:16px 0}
.rule:before,.rule:after{content:"";height:1px;flex:1;background:linear-gradient(90deg,transparent,#eab45b)}
.rule:after{transform:scaleX(-1)}
.rule i{width:7px;height:7px;background:var(--gold);transform:rotate(45deg);outline:1px solid #d89941;outline-offset:3px;box-shadow:0 0 12px #ffc35a}
progress{display:block;appearance:none;background:#493321;border:0;width:100%;height:6px;border-radius:6px;overflow:hidden;box-shadow:0 0 12px #ffc1522b}
progress::-webkit-progress-bar{background:transparent}
progress::-webkit-progress-value{background:linear-gradient(100deg,#b97426,#ffcf69 36%,#fff4bf,#ffcf69 64%,#b97426) 0 0/220% 100%;animation:shine 2s linear infinite}
progress::-moz-progress-bar{background:linear-gradient(90deg,#ba7326,#ffd98a)}
@keyframes shine{to{background-position:-220% 0}}
@media(prefers-reduced-motion:reduce){progress::-webkit-progress-value{animation:none}}
#status,#rotate{margin-top:12px;font-size:13px;color:#ead7b7;font-variant-numeric:tabular-nums}
#retry{margin-top:10px}
dialog{width:min(460px,94vw);max-height:90dvh;padding:clamp(16px,4vw,26px);overscroll-behavior:contain}
dialog::backdrop{background:#080604a8;backdrop-filter:blur(5px)}
header{margin-bottom:12px}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:12px}
h2{display:flex;align-items:center;gap:10px;font:600 26px Georgia,serif}
h2 svg{width:23px;height:23px}
#cancel{border-radius:50%;width:42px;padding:0}
fieldset{border:0;min-width:0;margin:0;padding:0}
legend,label{color:#efd5a4;font-size:13px;font-weight:600;padding:0}
legend{margin-bottom:8px}
#presets,.tags{display:flex;gap:8px}
#presets button{flex:1;padding:8px;background-color:#623c193d}
.tags{flex-wrap:wrap;gap:6px}
.chip{position:relative;min-height:36px;padding:7px 12px;border:1px solid var(--line);border-radius:30px;color:#ffebc9}
.chip input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer}
.chip:has(:checked),#send{color:#241403;background:linear-gradient(105deg,#e3a249,#ffe3a0,#edb358);box-shadow:inset 0 1px #fff3c7,0 3px 12px #de912b22}
.chip:has(:checked){border:3px double #533211;padding:5px 10px}
#fields>label{display:block;margin-top:14px}
select,textarea{display:block;width:100%;margin-top:6px;padding:10px 12px;font:400 16px/1.4 system-ui;color:#fff1d6}
textarea{resize:vertical}
textarea::placeholder{color:#c1b5a3}
footer{margin-top:16px}
@media(max-height:620px){footer{position:sticky;bottom:0;background:#14110ef7;border-radius:12px}}
#notice{font-size:13px}
#send{flex:none;padding:10px 20px}
@media(min-aspect-ratio: 27/10){#loader{background-size:auto,100% auto,auto}}
@media(pointer:coarse){canvas{inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);width:calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right));height:calc(100% - env(safe-area-inset-top) - env(safe-area-inset-bottom))}}
@media(pointer:coarse),(max-width:740px){
nav :is(a,button,summary),#toggle{min-width:44px;min-height:44px;padding:6px}
nav a span,summary span,#screen,#quality svg{display:none}
.chip{min-height:42px}
}
@media(max-width:380px){#quick span{display:none}}
@media(max-height:480px){
#loader{padding-bottom:12px}
section{padding:10px 20px 14px}h1{font-size:28px}section p{font-size:12px}.rule{margin:12px 0}
}
[hidden]{display:none!important}
</style></head><body>
<canvas id="unity-canvas" tabindex="0" aria-label="Fursan Al-Hasanat"></canvas>
<div id="loader"><section><h1 lang="ar" dir="rtl">فُرسان الحسنات</h1><p>Fursan Al-Hasanat</p>${rule}
<progress id="bar" aria-label="Loading Al-Mawrid" max="1" value="0"></progress>
<div id="status" role="status">Checking citadel assets…</div><button id="retry" hidden>Retry</button>
<div id="rotate" hidden dir="rtl" lang="ar">لأفضل تجربة، أدِر الهاتف أفقياً</div></section></div>
<nav id="toolbar" aria-label="Player">
<a href="../" title="Back to Arcade" aria-label="Back to Arcade">${icon("M20 12H4m7-7-7 7 7 7")}<span>Back to Arcade</span></a>
<button id="quick" title="Quick Report" aria-label="Quick Report">${flag}<span>Quick Report</span></button>
<details id="menu"><summary title="Controls" aria-label="Controls">${icon("M8 6h8q4 0 5 6l1 5q-1 5-6-1H8q-5 6-6 1l1-5q1-6 5-6M6 11h4m-2-2v4m7-1h.1m2-2h.1")}<span>Controls</span></summary><aside>
<p lang="ar" dir="rtl">حرّك العصا بيسارك واسحب بيمينك للنظر. اضغط على زر التفاعل قرب الشخص أو الفرس.</p>
<button id="touch" disabled>Show touch controls · أزرار اللمس</button>
<p><b>Touch</b> Move on the left, drag on the right to look. Tap a reply to choose it.</p>
<b>1 / 2 / 3</b> Choose a path or reply<br><b>Enter</b> Start or continue<br><b>P / M</b> Pause or toggle sound<br>
<b>WASD / Arrows</b> Move · <b>Shift</b> Sprint<br><b>Space</b> Jump or vault · <b>C / Ctrl</b> Roll<br>
<b>E</b> Talk, interact or mount · <b>F</b> Whistle<br><b>Drag / Scroll</b> Look or zoom · <b>Tab / V</b> Free-look
</aside></details>
<button id="quality" title="Auto quality" aria-label="Auto quality">${icon("M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5")}<span id="mode">Auto</span></button>
<button id="fullscreen" title="Fullscreen" aria-label="Fullscreen">${icon("M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5")}<span id="screen">Fullscreen</span></button>
<button id="toggle" title="Collapse toolbar" aria-label="Collapse toolbar" aria-expanded="true">${icon("M6 15l6-6 6 6")}</button>
</nav>
<dialog id="report" aria-labelledby="heading"><form id="form">
<header><h2 id="heading">${flag}Quick Report</h2><button type="button" id="cancel" aria-label="Close" autofocus>${icon("M6 6l12 12M6 18 18 6")}</button></header>
<fieldset id="fields">
<fieldset id="presets"><legend>Send instantly</legend>
<button type="submit" value="collision">I’m stuck</button><button type="submit" value="ui">UI overlaps</button></fieldset>
${rule}
<fieldset class="tags"><legend>Quick tags</legend>
${Object.entries(tagLabels).map(([tag, name]) => `<label class="chip"><input type="checkbox" id="${tag}">${name}</label>`).join("")}
</fieldset>
<label>Category<select id="category">${["Bug", "Graphics", "Controls", "Performance", "Audio", "Gameplay", "Idea"].map(c => `<option value="${c.toLowerCase()}">${c}</option>`).join("")}</select></label>
<label>What happened? <small>Optional with a tag</small><textarea id="message" minlength="8" maxlength="1200" rows="3" placeholder="Leave out personal details and invite codes."></textarea></label>
<footer><output id="notice" role="status"></output><button type="submit" id="send">Send report</button></footer>
</fieldset></form></dialog>
<script src="Build/WebGL.loader.js"></script><script src="Build/fursan-player.js?v=${version}"></script></body></html>\n`;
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
    const script = `(${play})(${JSON.stringify(tagLabels)});\n`;
    await emit("Build/fursan-player.js", script);
    await emit("index.html", player(art.includes("cover.jpg"), digest(script).sha256.slice(0, 16)));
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
