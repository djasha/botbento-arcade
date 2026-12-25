// The /library page: search the public 3D asset catalog in the browser.
// No imports, so the search functions also run under Node for the tests.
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

export const emptyState = { q: "", cat: "", tag: "", src: "", direct: false, anim: false, wheels: false, license: "", game: "", sort: "likes" };
const licences = {
  mit: l => l === "MIT",
  cc0: l => l.startsWith("CC0"),
  by: l => l.startsWith("CC-BY") && !l.includes("-NC"),
  nc: l => l.startsWith("CC-BY-NC"),
};
const choices = { cat: categories, src: ["arcade", "objaverse", "sketchfab", "polyhaven"], license: Object.keys(licences),
  game: ["blockzero", "apexgt", "ironroad"], sort: ["likes", "tris", "anim", "az"] };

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

/** What "Copy for Agent" puts on the clipboard: enough to fetch and credit one model. */
export function agentSnippet(a, templates) {
  const at = links(a, templates);
  const glb = at.glb || at.objaverseUrl;
  return JSON.stringify({
    id: a.id, title: a.title, author: a.author, license: a.license, source: a.source, page: at.url,
    ...(glb ? { glb, fetch: `curl -L -o ${a.id}.glb "${glb}"` } : {}),
    ...(at.studio ? { studio: at.studio } : {}),
    ...(at.files ? { files: at.files, fetch: "Poly Haven CC0: the files URL lists the glTF, its buffers and textures" } : {}),
    ...(!glb && !at.files ? { fetch: `Sketchfab only: GET https://api.sketchfab.com/v3/models/${a.id}/download with your own API token` } : {}),
    ...(a.tris !== undefined ? { tris: a.tris } : {}), anims: a.anims ?? 0,
    ...(a.flags ? { flags: a.flags } : {}), ...(a.notes ? { notes: a.notes } : {}),
    credit: `"${a.title}" by ${a.author}, ${a.license}, ${at.url}`,
  });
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
  async function copy(text, said) {
    try {
      await navigator.clipboard.writeText(text);
      toast(said);
    } catch {
      prompt("Copy this", text);
    }
  }

  const placeholder = () => {
    const box = el("span", { class: "lib-noimage" });
    box.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5 41 14.5v19L24 43 7 33.5v-19Z"/><path d="M7 14.5 24 24l17-9.5M24 24v19"/></svg><small>No preview</small>';
    return box;
  };

  function card(a) {
    const at = links(a, catalog.templates);
    const glb = at.glb || at.objaverseUrl;
    const page = { href: at.url, target: "_blank", rel: "noopener noreferrer" };
    const shot = el("a", { class: "lib-shot", ...page, "aria-label": "Open " + a.title, tabIndex: -1 });
    if (at.thumb) {
      const img = el("img", { alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", width: 640, height: 360 });
      img.addEventListener("error", () => img.replaceWith(placeholder()), { once: true });
      img.src = at.thumb;
      shot.append(img);
    } else shot.append(placeholder());
    const kind = a.license.startsWith("CC0") ? "open" : licences.nc(a.license) ? "nc" : a.license.startsWith("CC") ? "by" : "other";
    shot.append(el("span", { class: "lib-license " + kind, textContent: a.license.replace(/-[34]\.0$/, ""), title: a.license }));

    const badge = (text, kindName = "", tip = "") => el("span", { class: "lib-badge " + kindName, textContent: text, title: tip });
    const copyButton = el("button", { type: "button", class: "lib-btn primary", textContent: "Copy for Agent" });
    copyButton.addEventListener("click", () => copy(agentSnippet(a, catalog.templates), "Copied: id, licence, links and credit"));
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
          el("a", { class: "lib-btn", ...page, textContent: at.studio ? "View in 3D" : "Open Source ↗" }),
          at.studio ? el("a", { class: "lib-btn", ...page, href: at.studio, textContent: "Add to Studio ↗" }) : null,
          glb ? el("a", { class: "lib-btn", href: glb, download: "", rel: "noopener noreferrer", textContent: "Direct GLB ↓" }) : null,
          at.files ? el("a", { class: "lib-btn", href: at.files, target: "_blank", rel: "noopener noreferrer", textContent: "glTF files ↓", title: "Poly Haven serves glTF with separate textures; this lists every file" }) : null,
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
    $("originals").setAttribute("aria-pressed", state.src === "arcade");
    if (input.value !== state.q) input.value = state.q;
    for (const key of ["license", "game", "sort"]) $(key).value = state[key];
    for (const button of toggles) button.setAttribute("aria-pressed", state[button.dataset.toggle]);
  }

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
    $("count").textContent = `${number(hits.length)} of ${number(catalog.assets.length)} models`;
    $("active").replaceChildren(...[
      state.tag && chip("#" + state.tag, "tag"),
      state.src && chip("source: " + state.src, "src"),
      writeState({ ...state, sort: "likes" }) && el("button", { type: "button", class: "lib-chip clear", textContent: "Clear all", onclick: () => change({ ...emptyState, sort: state.sort }) }),
    ].filter(Boolean));
    empty.hidden = hits.length > 0;
    if (!hits.length) empty.textContent = "Nothing matches these filters. Try fewer words or clear a filter.";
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

  $("originals").onclick = () => change({ src: state.src === "arcade" ? "" : "arcade" });
  input.addEventListener("input", () => change({ q: input.value }));
  for (const key of ["license", "game", "sort"]) $(key).addEventListener("change", () => change({ [key]: $(key).value }));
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
