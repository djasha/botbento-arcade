// The /library page: search the public 3D asset catalog in the browser.
// No static imports, so the search functions also run under Node for the tests.
// Three.js arrives with library-preview.js, only when someone asks for a 3D preview.
export const categories = ["vehicles", "aircraft", "ships", "weapons", "characters", "architecture", "props", "nature", "packs"];
export const pageSize = 48;

const directs = a => Boolean(a.shard) || a.source === "polyhaven" || a.source === "arcade";
const slugOf = a => a.id.replace(/^polyhaven-/, "");
const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);

/** Every link for one asset, built from the catalog's templates. */
export function links(a, templates) {
  if (a.source === "arcade") return { url: a.url, glb: a.glb, studio: a.studio, thumb: a.thumb };
  const values = { id: a.id, shard: a.shard, slug: slugOf(a) };
  const poly = a.source === "polyhaven";
  const parts = a.thumb && !a.thumb.startsWith("https://") ? a.thumb.split("/") : null;
  return {
    url: fill(poly ? templates.polyhavenUrl : templates.url, values),
    objaverseUrl: a.shard ? fill(templates.objaverseUrl, values) : undefined,
    files: poly ? fill(templates.polyhavenFiles, values) : undefined,
    thumb: parts ? fill(templates.thumb, { a: parts[0], b: parts[1], c: parts[2] }) : a.thumb,
  };
}

const fold = text => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** Do the text folding once, so a keystroke only compares strings. */
export function prepare(assets) {
  for (const a of assets) {
    a.title_ = fold(a.title);
    a.text_ = fold([a.title, a.author, a.tags.join(" "), a.flags?.join(" ") ?? "", a.id, a.notes ?? "", a.category].join(" "));
  }
  return assets;
}

export const emptyState = { q: "", cat: "", tag: "", src: "", glb: false, direct: false, anim: false, wheels: false, license: "", game: "", sort: "likes" };
const licences = {
  mit: l => l === "MIT",
  cc0: l => l.startsWith("CC0"),
  by: l => l.startsWith("CC-BY") && !l.includes("-NC"),
  nc: l => l.startsWith("CC-BY-NC"),
};
const choices = { cat: categories, src: ["arcade", "objaverse", "sketchfab", "polyhaven"], license: Object.keys(licences),
  game: ["blockzero", "apexgt", "ironroad"], sort: ["likes", "tris", "anim", "az"] };

/** The one-tap filters under the search box. Each one sets a single field of the state. */
export const quickFilters = [
  { id: "arcade", label: "Arcade 3D", key: "src", value: "arcade" },
  { id: "glb", label: "Direct GLB", key: "glb", value: true },
  { id: "vehicles", label: "Vehicles", key: "cat", value: "vehicles" },
  { id: "weapons", label: "Weapons", key: "cat", value: "weapons" },
  { id: "characters", label: "Characters", key: "cat", value: "characters" },
  { id: "cyberpunk", label: "Cyberpunk", key: "tag", value: "cyberpunk" },
  { id: "animated", label: "Animated", key: "anim", value: true },
  { id: "cc0", label: "CC0", key: "license", value: "cc0" },
];
/** What tapping a quick filter changes: on, or back off if it is on already. */
export const quickPatch = (state, filter) => ({ [filter.key]: state[filter.key] === filter.value ? emptyState[filter.key] : filter.value });

const titleCase = text => text[0].toUpperCase() + text.slice(1);
const named = {
  q: v => "“" + v + "”", cat: titleCase, tag: v => "#" + v, src: v => "source: " + v,
  glb: () => "Direct GLB", direct: () => "Direct download", anim: () => "Animated", wheels: () => "Wheel nodes",
  license: v => "license: " + { mit: "MIT", cc0: "CC0", by: "CC-BY", nc: "CC-BY-NC" }[v], game: v => "game fit: " + v,
};
/** One summary chip for every filter in force. Sorting is not a filter. */
export function activeFilters(state) {
  return Object.entries(named).filter(([key]) => state[key] !== emptyState[key]).map(([key, name]) => ({ key, label: name(state[key]) }));
}

export function readState(search) {
  const params = new URLSearchParams(search), state = { ...emptyState };
  for (const [key, initial] of Object.entries(emptyState)) {
    const value = params.get(key);
    if (value === null) continue;
    if (initial === false) state[key] = value === "1" || value === "true";
    else if (!choices[key] || choices[key].includes(value)) state[key] = value.slice(0, 100);
  }
  return state;
}
export function writeState(state) {
  const params = new URLSearchParams();
  for (const [key, initial] of Object.entries(emptyState)) {
    if (state[key] !== initial) params.set(key, initial === false ? "1" : state[key]);
  }
  const text = params.toString();
  return text ? "?" + text : "";
}

const sorts = {
  likes: (a, b) => b.likes - a.likes,
  tris: (a, b) => (a.tris ?? Infinity) - (b.tris ?? Infinity) || b.likes - a.likes,
  anim: (a, b) => Number(b.anims > 0) - Number(a.anims > 0) || b.likes - a.likes,
  az: (a, b) => a.title.localeCompare(b.title),
};

/** The matching assets, and how many each category would hold under the other filters. */
export function search(assets, state) {
  const words = fold(state.q).split(/\s+/).filter(Boolean);
  const tag = state.tag.toLowerCase(), licence = licences[state.license];
  const counts = Object.fromEntries(categories.map(c => [c, 0]));
  let all = 0;
  const hits = [];
  for (const a of assets) {
    if (state.src && a.source !== state.src) continue;
    if (state.glb && !(a.shard || a.source === "arcade")) continue;
    if (state.direct && !directs(a)) continue;
    if (state.anim && !(a.anims > 0)) continue;
    if (state.wheels && !a.flags?.includes("wheel-nodes")) continue;
    if (licence && !licence(a.license)) continue;
    if (state.game && !a.gameFit?.includes(state.game)) continue;
    if (tag && !a.tags.includes(tag) && !a.flags?.includes(tag)) continue;
    if (!words.every(word => a.text_.includes(word))) continue;
    all++;
    counts[a.category]++;
    if (!state.cat || a.category === state.cat) hits.push(a);
  }
  hits.sort(sorts[state.sort] || sorts.likes);
  // With words typed, a title that has them all outranks a mention elsewhere.
  if (words.length && state.sort === "likes") {
    const named = a => words.every(word => a.title_.includes(word));
    hits.sort((a, b) => named(b) - named(a));
  }
  return { hits, counts, all };
}

const arcadeHome = "https://arcade.botbento.com/";
/**
 * Where the 3D preview fetches a model, or nothing if the asset has no direct GLB.
 * Arcade's own files are read from the site showing the page, so a local or
 * mirrored copy previews its own build.
 */
export function previewURL(a, templates, base = arcadeHome) {
  const at = links(a, templates);
  if (a.source !== "arcade") return at.objaverseUrl;
  return at.glb?.startsWith(arcadeHome) ? new URL("./" + at.glb.slice(arcadeHome.length), base).href : at.glb;
}

/** What the 3D preview can open: a direct GLB, or for Poly Haven the list of its glTF files. */
export const previewSource = (a, templates, base) =>
  a.source === "polyhaven" ? links(a, templates).files : previewURL(a, templates, base);

/** The inspector's lighting choices. library-preview.js holds what each one does. */
export const lightingModes = ["studio", "daylight", "cyber"];

/** What "Copy for Agent" puts on the clipboard: enough to choose, fetch and credit one model. */
export function agentSnippet(a, templates) {
  const at = links(a, templates);
  const glb = at.glb || at.objaverseUrl;
  return JSON.stringify({
    id: a.id, title: a.title, category: a.category, source: a.source, author: a.author, license: a.license, page: at.url,
    ...(glb ? { glb, fetch: `curl -L -o ${a.id}.glb "${glb}"` } : {}),
    ...(at.studio ? { studio: at.studio } : {}),
    ...(at.files ? { files: at.files, fetch: "Poly Haven CC0: the files URL lists the glTF, its buffers and textures" } : {}),
    ...(!glb && !at.files ? { fetch: `Sketchfab only: GET https://api.sketchfab.com/v3/models/${a.id}/download with your own API token` } : {}),
    tags: a.tags,
    ...(a.tris !== undefined ? { tris: a.tris } : {}), anims: a.anims ?? 0, gameFit: a.gameFit ?? [],
    ...(a.flags ? { flags: a.flags } : {}), ...(a.notes ? { notes: a.notes } : {}),
    credit: `"${a.title}" by ${a.author}, ${a.license}, ${at.url}`,
  }, null, 2);
}

/** "Copy JSON": the whole catalog entry, its links, and what the preview measured. */
export function assetJSON(a, templates, inspected) {
  const { title_, text_, ...entry } = a;
  const at = Object.fromEntries(Object.entries(links(a, templates)).filter(([, url]) => url));
  return JSON.stringify({ ...entry, links: at, ...(inspected ? { inspected } : {}) }, null, 2);
}

function start() {
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === "class") node.className = value;
      else if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...kids.filter(Boolean));
    return node;
  };
  const title = text => text[0].toUpperCase() + text.slice(1);
  const number = n => n.toLocaleString("en-US");
  const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + "k" : String(n);
  const input = $("q"), grid = $("grid"), more = $("more"), empty = $("empty"), toggles = [...document.querySelectorAll("[data-toggle]")];
  let state = readState(location.search), catalog = null, hits = [], shown = 0;

  let toastTimer;
  function toast(text) {
    const box = $("toast");
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, 2200);
  }
  // The older way, for pages where the Clipboard API is refused. Nothing here blocks the page.
  function copyByHand(text) {
    const field = el("textarea", { value: text, readOnly: true, class: "lib-offscreen" });
    const back = document.activeElement;
    ($("inspector").open ? $("inspector") : document.body).append(field);
    field.select();
    let done = false;
    try { done = document.execCommand("copy"); } catch { /* Refused. */ }
    field.remove();
    back?.focus({ preventScroll: true });
    return done;
  }
  const labels = new WeakMap();
  async function copy(text, said, button) {
    let done = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      done = copyByHand(text);
    }
    toast(done ? said : "Copy was blocked. Open Details and select the agent payload.");
    if (!done || !button) return;
    const shot = labels.get(button) ?? { text: button.textContent };
    clearTimeout(shot.timer);
    // The shorter word keeps the button's width, so its neighbours stay put.
    button.style.minWidth ||= button.offsetWidth + "px";
    button.textContent = "Copied!";
    button.classList.add("copied");
    shot.timer = setTimeout(() => {
      button.textContent = shot.text;
      button.style.minWidth = "";
      button.classList.remove("copied");
    }, 1600);
    labels.set(button, shot);
  }
  const copyForAgent = (a, button) => copy(agentSnippet(a, catalog.templates), "Copied: id, licence, links and credit", button);

  const placeholder = () => {
    const box = el("span", { class: "lib-noimage" });
    box.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5 41 14.5v19L24 43 7 33.5v-19Z"/><path d="M7 14.5 24 24l17-9.5M24 24v19"/></svg><small>No preview</small>';
    return box;
  };

  const licenseBadge = a => {
    const kind = a.license.startsWith("CC0") ? "open" : licences.nc(a.license) ? "nc" : a.license.startsWith("CC") ? "by" : "other";
    return el("span", { class: "lib-license " + kind, textContent: a.license.replace(/-[34]\.0$/, ""), title: a.license });
  };
  const sourceNames = { arcade: "BotBento Arcade", objaverse: "Objaverse", sketchfab: "Sketchfab", polyhaven: "Poly Haven" };
  const outside = { target: "_blank", rel: "noopener noreferrer" };
  const pageLabel = a => ({ arcade: "Arcade page ↗", polyhaven: "Open on Poly Haven ↗" })[a.source] ?? "Open on Sketchfab ↗";
  const glbLink = href => el("a", { class: "lib-btn", href, download: "", rel: "noopener noreferrer", textContent: "Direct GLB ↓" });
  const filesLink = href => el("a", { class: "lib-btn", href, ...outside, textContent: "glTF files ↓", title: "Poly Haven serves glTF with separate textures; this lists every file" });
  // The card's thumbnail is small for the inspector's stage.
  const posterURL = (a, thumb) => a.source === "polyhaven" ? thumb.replace("width=512&height=288", "width=1280&height=720") : thumb;

  // The catalog in three numbers. The boxes are there from the start, so nothing moves when it arrives.
  const stats = el("dl", { class: "lib-stats" });
  const showStats = values => stats.replaceChildren(...["Total models", "Direct 3D GLB", "Categories"].map((name, i) =>
    el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: values ? number(values[i]) : "–" }))));
  showStats();
  document.querySelector(".lib-api").before(stats);
  // The address could always choose a source. Now the page can too.
  const selects = ["src", "license", "game", "sort"];
  $("license").parentNode.before(el("label", { class: "lib-select" }, el("span", { class: "lib-label", textContent: "Source" }),
    el("select", { id: "src" }, ...[["", "All"], ...Object.entries(sourceNames)].map(([value, text]) => el("option", { value, textContent: text })))));

  // The asset inspector: one dialog for every card. The 3D part is loaded on demand.
  const dialog = $("inspector"), stage = $("insp-stage"), view = $("insp-view"), message = $("insp-msg"), tools = $("insp-tools");
  const spin = $("insp-spin"), wire = $("insp-wire"), gridButton = $("insp-grid"), scale = $("insp-scale");
  const lightButtons = [...dialog.querySelectorAll("[data-light]")];
  const prev = $("insp-prev"), next = $("insp-next");
  // One object per asset shown. A late answer from an earlier one is ignored.
  let session = null;
  // Lighting and the grid stay as chosen from one model to the next.
  const look3d = { lighting: lightingModes[0], grid: false };

  function showLook() {
    stage.dataset.backdrop = look3d.lighting;
    for (const button of lightButtons) button.setAttribute("aria-pressed", button.dataset.light === look3d.lighting);
    gridButton.setAttribute("aria-pressed", look3d.grid);
    const viewer = session?.viewer;
    scale.hidden = !(look3d.grid && viewer);
    if (viewer) scale.textContent = "1 square = " + viewer.square;
  }

  function showMessage(heading, text, ...actions) {
    message.replaceChildren(el("strong", { textContent: heading }), text ? el("p", { textContent: text }) : "",
      actions.length ? el("div", { class: "lib-actions" }, ...actions) : "");
    message.hidden = !heading;
  }
  function facts(list, rows) {
    list.replaceChildren(...rows.filter(row => row && row[1] !== undefined && row[1] !== "")
      .map(([name, value]) => el("div", {}, el("dt", { textContent: name }), el("dd", {}, value))));
  }
  const reasons = {
    network: "This browser could not fetch the file: the network, the host’s CORS rules or this site’s security policy stopped it.",
    http: "The file host did not serve the model. It may be busy; try again later.",
    manifest: "Poly Haven’s file list has no 1k or 2k glTF that this viewer can use.",
    size: "The file is too large to preview inside the page.",
    parse: "The file arrived, but this viewer cannot read it.",
    webgl: "This browser could not start WebGL.",
    viewer: "The 3D viewer did not load. Check your connection and try again.",
  };

  async function preview3d() {
    const mine = session;
    if (!mine || mine.busy || mine.viewer) return;
    const { a, url } = mine;
    mine.busy = true;
    // Stepping to another asset loads its model too.
    mine.want3d = true;
    stage.dataset.state = "loading";
    // The button that asked is about to go; keep the keyboard inside the dialog.
    if (message.contains(document.activeElement)) $("insp-close").focus();
    showMessage("Loading 3D preview…", "Fetching the model.");
    try {
      // The odd-looking choice is deliberate. Vite wraps a plain import("…") in its preload
      // helper, which this build keeps in the games' shared chunk, so every visit to the
      // library would download that too. A chosen specifier is still split off, unwrapped.
      const { createPreview } = await import(url ? "./library-preview.js" : "./library-preview.js")
        .catch(error => { throw Object.assign(error, { code: "viewer" }); });
      if (session !== mine) return;
      const viewer = await createPreview({
        mount: view, url, signal: mine.abort.signal, label: "3D preview of " + a.title,
        polyhaven: a.source === "polyhaven", ...look3d,
        // Arcade models face −Z, as its games do; glTF files from elsewhere face +Z.
        front: a.source === "arcade" ? -1 : 1,
        autoRotate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
        onProgress: (bytes, of) => {
          if (session === mine) showMessage("Loading 3D preview…", (bytes / 1048576).toFixed(1) + (of ? " of " + (of / 1048576).toFixed(1) : "") + " MB received");
        },
        onLost: () => { if (session === mine) failed(mine, { code: "webgl" }); },
      });
      if (session !== mine) return viewer.dispose();
      mine.viewer = viewer;
      // A choice made while the model was loading still counts.
      viewer.setLighting(look3d.lighting);
      viewer.setGrid(look3d.grid);
      showLook();
      stage.dataset.state = "ready";
      showMessage("");
      tools.hidden = false;
      spin.setAttribute("aria-pressed", viewer.autoRotate);
      wire.setAttribute("aria-pressed", "false");
      const { triangles, meshes, clips, size, resolution } = viewer.stats;
      facts($("insp-stats"), [
        ["Triangles", number(triangles)], ["Meshes", number(meshes)],
        ["Animation clips", clips.length ? number(clips.length) + " · playing “" + clips[0] + "”" : "0"],
        ["Bounds W × H × D", size.map(n => n.toLocaleString("en-US", { maximumFractionDigits: 2 })).join(" × ") + " units"],
        resolution && ["Textures", resolution + " glTF from Poly Haven"],
      ]);
      $("insp-live").hidden = false;
    } catch (error) {
      if (session === mine) failed(mine, error);
    } finally {
      mine.busy = false;
    }
  }
  // The picture stays up, with the ways to get the model anyway.
  function failed(mine, error) {
    const { a, at, url } = mine;
    mine.viewer?.dispose();
    mine.viewer = null;
    tools.hidden = true;
    scale.hidden = true;
    $("insp-live").hidden = true;
    stage.dataset.state = "failed";
    console.warn("3D preview unavailable:", error?.message ?? error);
    showMessage("Live 3D preview unavailable", reasons[error?.code] ?? reasons.parse,
      at.files ? filesLink(at.files) : glbLink(a.source === "arcade" ? url : at.objaverseUrl),
      el("a", { class: "lib-btn", href: at.url, ...outside, textContent: pageLabel(a) }));
  }

  /** Stop the opening in hand: its download, its turntable and its GPU memory. */
  function release() {
    const old = session;
    session = null;
    old?.abort.abort();
    old?.viewer?.dispose();
    view.replaceChildren();
    return old;
  }

  /** Show one asset of `list`, the filtered results as they stood when the dialog opened. */
  function inspect(a, trigger, want3d, list = hits) {
    release();
    const at = links(a, catalog.templates);
    const url = previewSource(a, catalog.templates, document.baseURI);
    const index = list.indexOf(a);
    session = { a, at, url, trigger, want3d, list, index, abort: new AbortController(), busy: false, viewer: null };
    prev.disabled = index <= 0;
    next.disabled = index < 0 || index >= list.length - 1;
    $("insp-place").textContent = number(index + 1) + " / " + number(list.length);
    $("insp-title").textContent = a.title;
    $("insp-by").textContent = "by " + a.author;
    tools.hidden = true;
    $("insp-live").hidden = true;
    const poster = $("insp-poster");
    poster.replaceChildren();
    if (at.thumb) {
      const img = el("img", { alt: "Preview image of " + a.title, referrerPolicy: "no-referrer" });
      img.addEventListener("error", () => img.replaceWith(placeholder()), { once: true });
      img.src = posterURL(a, at.thumb);
      poster.append(img);
    } else poster.append(placeholder());
    stage.dataset.state = url ? "idle" : "none";
    showLook();
    if (url) {
      showMessage(want3d ? "Loading 3D preview…" : "3D preview ready to load",
        !want3d && a.source === "polyhaven" ? "Fetches the 1k glTF and textures from Poly Haven." : "",
        ...want3d ? [] : [el("button", { type: "button", class: "lib-btn primary", textContent: "Load 3D preview", onclick: preview3d })]);
    } else {
      showMessage("No direct GLB for in-page 3D", "Sketchfab downloads need an account. View it on its page.");
    }
    facts($("insp-meta"), [
      ["License", licenseBadge(a)],
      ["Source", sourceNames[a.source]],
      ["Category", title(a.category)],
      ["Catalog triangles", a.tris === undefined ? undefined : number(a.tris)],
      ["Catalog animations", String(a.anims ?? 0)],
      ["File size", a.bytes ? (a.bytes / 1048576).toFixed(2) + " MB" : undefined],
      ["Game fit", a.gameFit?.join(", ") || "Not tagged"],
      ["Flags", a.flags?.join(", ")],
      ["Id", a.id],
    ]);
    $("insp-notes").textContent = a.notes ?? "";
    $("insp-notes").hidden = !a.notes;
    // Amber is for a caution about rights or materials. Other notes only describe the model.
    $("insp-notes").classList.toggle("warn", Boolean(a.flags?.some(flag => /^(spec-gloss|fan-art|car-brand|license-changed)$/.test(flag))));
    $("insp-tags").replaceChildren(...a.tags.map(tag => el("button", { type: "button", textContent: "#" + tag, "data-tag": tag })));
    const copyAgent = el("button", { type: "button", class: "lib-btn primary", textContent: "Copy for Agent" });
    copyAgent.addEventListener("click", () => copyForAgent(a, copyAgent));
    const copyJSON = el("button", { type: "button", class: "lib-btn", textContent: "Copy JSON" });
    copyJSON.addEventListener("click", () => copy(assetJSON(a, catalog.templates, session?.viewer?.stats), "Copied the catalog entry", copyJSON));
    const glb = at.glb || at.objaverseUrl;
    $("insp-actions").replaceChildren(...[copyAgent, copyJSON,
      glb && glbLink(a.source === "arcade" ? url : glb),
      el("a", { class: "lib-btn", href: at.url, ...outside, textContent: pageLabel(a) }),
      at.studio && el("a", { class: "lib-btn", href: at.studio, ...outside, textContent: "Add to Studio ↗" }),
      at.files && filesLink(at.files)].filter(Boolean));
    $("insp-payload").textContent = agentSnippet(a, catalog.templates);
    $("insp-agent").open = false;

    document.documentElement.classList.add("lib-locked");
    dialog.append($("toast"));
    // Stepping keeps the dialog, and the keyboard where it was.
    if (!dialog.open) {
      dialog.showModal();
      $("insp-close").focus();
    }
    $("insp-scroll").scrollTop = 0;
    if (want3d && url) preview3d();
  }

  function step(by) {
    const now = session, to = now?.list[now.index + by];
    if (!to || now.index < 0) return;
    const held = document.activeElement;
    inspect(to, now.trigger, now.want3d, now.list);
    // A button that just reached the end, or left with the last asset, passes the keyboard on.
    if (held === prev || held === next) (held.disabled ? [next, prev, $("insp-close")].find(b => !b.disabled) : held).focus();
    else if (!dialog.contains(document.activeElement) || document.activeElement === dialog) $("insp-close").focus();
  }

  // Runs for the close button, the backdrop and Escape alike.
  dialog.addEventListener("close", () => {
    // The event arrives a moment late. The dialog may already be showing the next asset.
    if (dialog.open) return;
    const old = release();
    document.documentElement.classList.remove("lib-locked");
    document.body.append($("toast"));
    if (old?.trigger.isConnected) old.trigger.focus();
  });
  $("insp-close").addEventListener("click", () => dialog.close());
  prev.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  dialog.addEventListener("keydown", event => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    // One step a press: a held key would start and drop a download for every repeat.
    if (!by || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    step(by);
  });
  for (const button of lightButtons) button.addEventListener("click", () => {
    look3d.lighting = button.dataset.light;
    session?.viewer?.setLighting(look3d.lighting);
    showLook();
  });
  gridButton.addEventListener("click", () => {
    look3d.grid = !look3d.grid;
    session?.viewer?.setGrid(look3d.grid);
    showLook();
  });
  dialog.addEventListener("click", event => {
    const tag = event.target.closest("[data-tag]");
    if (tag) {
      dialog.close();
      change({ tag: tag.dataset.tag });
    } else if (event.target === dialog) dialog.close();
  });
  spin.addEventListener("click", () => {
    const on = spin.getAttribute("aria-pressed") !== "true";
    session?.viewer?.setAutoRotate(on);
    spin.setAttribute("aria-pressed", on);
  });
  wire.addEventListener("click", () => {
    const on = wire.getAttribute("aria-pressed") !== "true";
    session?.viewer?.setWireframe(on);
    wire.setAttribute("aria-pressed", on);
  });
  $("insp-reset").addEventListener("click", () => session?.viewer?.reset());

  function card(a) {
    const at = links(a, catalog.templates);
    const glb = at.glb || at.objaverseUrl;
    const page = { href: at.url, ...outside };
    // These two arrive cut out, in any shape, so they stand whole in the studio. Other pictures fill it.
    const whole = a.source === "arcade" || a.source === "polyhaven";
    const shot = el("a", { class: "lib-shot" + (whole ? " whole" : ""), ...page, "aria-label": "Open " + a.title, tabIndex: -1 });
    if (at.thumb) {
      const img = el("img", { alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", width: 640, height: 360 });
      img.addEventListener("error", () => img.replaceWith(placeholder()), { once: true });
      img.src = at.thumb;
      shot.append(img);
    } else shot.append(placeholder());
    const live = previewSource(a, catalog.templates);
    shot.append(el("span", { class: "lib-corner" }, live && el("span", { class: "lib-ready", textContent: "3D READY" }),
      el("span", { class: "lib-source", textContent: sourceNames[a.source].replace("BotBento ", "") }), licenseBadge(a)));

    const badge = (text, kindName = "", tip = "") => el("span", { class: "lib-badge " + kindName, textContent: text, title: tip });
    const copyButton = el("button", { type: "button", class: "lib-btn primary", textContent: "Copy for Agent" });
    copyButton.addEventListener("click", () => copyForAgent(a, copyButton));
    const look = (text, kindName, want3d) => {
      const button = el("button", { type: "button", class: "lib-btn " + kindName, textContent: text, "aria-haspopup": "dialog" });
      button.addEventListener("click", () => inspect(a, button, want3d));
      return button;
    };
    return el("article", { class: "lib-card", "data-id": a.id },
      shot,
      el("div", { class: "lib-body" },
        el("h2", {}, el("a", { ...page, textContent: a.title, title: a.title })),
        el("p", { class: "lib-by", textContent: "by " + a.author }),
        el("div", { class: "lib-badges" },
          a.tris !== undefined ? badge(short(a.tris) + " tris", "", number(a.tris) + " triangles") : null,
          a.anims ? badge(a.anims + " anim", "live") : null,
          a.flags?.includes("wheel-nodes") ? badge("wheel nodes", "live") : null,
          a.flags?.includes("spec-gloss") ? badge("spec-gloss", "warn", "Convert to metal-rough for current three.js") : null,
          a.flags?.includes("fan-art") ? badge("fan art", "warn", a.notes) : null,
          a.flags?.includes("car-brand") ? badge("car brand", "warn", a.notes) : null,
          a.flags?.includes("license-changed") ? badge("licence changed", "warn", a.notes) : null),
        el("div", { class: "lib-tags" }, ...a.tags.slice(0, 4).map(tag => el("button", { type: "button", textContent: "#" + tag, "data-tag": tag }))),
        a.related?.length ? el("details", {},
          el("summary", { textContent: "Other game files (" + a.related.length + ")" }),
          el("a", { class: "lib-btn", ...page, href: a.credits, textContent: "Credits and licences ↗" }),
          ...a.related.map(file => el("a", { class: "lib-btn", href: file.file, download: "", textContent: file.file.split("/").pop() + " ↓" }))) : null,
        el("div", { class: "lib-actions" },
          el("div", { class: "lib-look" },
            live ? look("3D Preview", "solid", true) : null,
            look("Details", "", false)),
          el("a", { class: "lib-btn", ...page, textContent: at.studio ? "Arcade page ↗" : "Source ↗" }),
          at.studio ? el("a", { class: "lib-btn", ...page, href: at.studio, textContent: "Add to Studio ↗" }) : null,
          glb ? glbLink(glb) : null,
          at.files ? filesLink(at.files) : null,
          copyButton)));
  }

  function add() {
    const next = hits.slice(shown, shown + pageSize);
    grid.append(...next.map(card));
    shown += next.length;
    more.hidden = shown >= hits.length;
    more.textContent = `Load more (${number(hits.length - shown)} left)`;
  }

  function syncControls() {
    for (const button of $("quick").children) {
      const filter = quickFilters.find(f => f.id === button.dataset.quick);
      button.setAttribute("aria-pressed", state[filter.key] === filter.value);
    }
    $("clear").hidden = !activeFilters(state).length;
    if (input.value !== state.q) input.value = state.q;
    for (const key of selects) $(key).value = state[key];
    for (const button of toggles) button.setAttribute("aria-pressed", state[button.dataset.toggle]);
  }

  const clearFilters = () => change({ ...emptyState, sort: state.sort });
  function chip(label, key) {
    const button = el("button", { type: "button", class: "lib-chip", textContent: label + " ✕", "aria-label": "Remove filter " + label });
    button.addEventListener("click", () => change({ [key]: emptyState[key] }));
    return button;
  }

  function draw() {
    const result = search(catalog.assets, state);
    hits = result.hits;
    shown = 0;
    grid.replaceChildren();
    add();
    for (const button of $("cats").children) {
      const key = button.dataset.cat;
      button.setAttribute("aria-pressed", key === state.cat);
      button.lastChild.textContent = number(key ? result.counts[key] : result.all);
    }
    $("count").replaceChildren(el("b", { textContent: number(hits.length) }), ` of ${number(catalog.assets.length)} models`);
    $("active").replaceChildren(...activeFilters(state).map(({ label, key }) => chip(label, key)));
    empty.hidden = hits.length > 0;
    if (!hits.length) empty.replaceChildren(el("p", { textContent: "Nothing matches these filters. Try fewer words or clear a filter." }),
      el("button", { type: "button", class: "lib-btn", textContent: "Clear filters", onclick: clearFilters }));
  }

  let urlTimer;
  function remember() {
    clearTimeout(urlTimer);
    // Browsers limit how often the address may change, so wait for a pause in typing.
    urlTimer = setTimeout(() => history.replaceState(null, "", location.pathname + writeState(state) + location.hash), 200);
  }
  function change(patch) {
    state = { ...state, ...patch };
    syncControls();
    remember();
    if (catalog) draw();
  }

  for (const filter of quickFilters) {
    const button = el("button", { type: "button", class: "lib-quick-chip", textContent: filter.label, "data-quick": filter.id });
    button.addEventListener("click", () => change(quickPatch(state, filter)));
    $("quick").append(button);
  }
  $("clear").addEventListener("click", clearFilters);
  input.addEventListener("input", () => change({ q: input.value }));
  for (const key of selects) $(key).addEventListener("change", () => change({ [key]: $(key).value }));
  for (const button of toggles) button.addEventListener("click", () => change({ [button.dataset.toggle]: !state[button.dataset.toggle] }));
  more.addEventListener("click", add);
  grid.addEventListener("click", event => {
    const tag = event.target.closest("[data-tag]");
    if (!tag) return;
    change({ tag: tag.dataset.tag });
    document.querySelector(".lib-status").scrollIntoView({ block: "nearest" });
  });
  addEventListener("popstate", () => change(readState(location.search)));
  addEventListener("keydown", event => {
    if (dialog.open) return;
    if (event.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) {
      event.preventDefault();
      input.focus();
    } else if (event.key === "Escape" && document.activeElement === input) change({ q: "" });
  });
  const endpoint = new URL("./library/catalog.json", document.baseURI);
  $("copy-endpoint").addEventListener("click", () => copy(endpoint.href, "Catalog URL copied"));

  for (const key of ["", ...categories]) {
    const button = el("button", { type: "button", "data-cat": key, "aria-pressed": key === state.cat },
      el("span", { textContent: key ? title(key) : "All" }), el("small"));
    button.addEventListener("click", () => change({ cat: key }));
    $("cats").append(button);
  }
  syncControls();

  async function load() {
    empty.hidden = true;
    try {
      const response = await fetch(endpoint);
      if (!response.ok) throw Error("The catalog answered " + response.status);
      const data = await response.json();
      prepare(data.assets);
      catalog = data;
      showStats([data.assets.length, search(data.assets, { ...emptyState, glb: true }).all, new Set(data.assets.map(a => a.category)).size]);
      draw();
    } catch (error) {
      console.error(error);
      $("count").textContent = "The catalog did not load.";
      empty.replaceChildren("Check your connection. ", el("button", { type: "button", class: "lib-btn", textContent: "Try again", onclick: load }));
      empty.hidden = false;
    }
  }
  load();
}

if (typeof document !== "undefined") start();
