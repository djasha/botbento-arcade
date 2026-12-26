(async function play(tagLabels) {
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
})({"collision":"Collision / Stuck","ui":"UI / Layout","controls":"Controls","graphics":"Graphics","audio":"Audio","performance":"Performance"});
