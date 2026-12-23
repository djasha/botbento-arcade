// Zero-login asset sources. Each one can search, and can plan a download with
// the author, page and license that the manifest has to record.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";

const agent = "botbento-asset-tool/1.0";
const allowed = /^(CC0-1\.0|CC-BY-(3|4)\.0|MIT)$/;

export async function request(url, options = {}) {
  for (let attempt = 0; ; attempt++) {
    let failure;
    try {
      const response = await fetch(url, { ...options, headers: { "User-Agent": agent, ...options.headers }, signal: AbortSignal.timeout(180000) });
      if (response.ok) return response;
      failure = Error(response.status + " from " + url);
      if (response.status < 500 && response.status !== 429) throw Object.assign(failure, { final: true });
    } catch (error) {
      if (error.final) throw error;
      failure = error;
    }
    if (attempt === 3) throw failure;
    await new Promise(done => setTimeout(done, 1000 * 2 ** attempt));
  }
}
const json = async url => (await request(url)).json();

export function assertLicense(license, id) {
  if (!allowed.test(license)) throw Error(`${id}: license "${license}" is not CC0, CC-BY or MIT`);
  return license;
}

// Uploads tagged CC-BY are not always the uploader's to license. These names
// point at a game, film or brand, so a person must check them before shipping.
const franchise = /halo|spartan|call of duty|\bcod\b|warzone|battlefield|counter.?strike|\bcs.?go\b|valorant|\bpubg\b|fortnite|crossfire|rainbow six|tarkov|star ?wars|clone ?trooper|stormtrooper|marvel|resident evil|metal gear|half.?life|\bgta\b|ripped|re-?upload|warface|overwatch|apex legends/i;
export const provenance = text => franchise.test(text) ? "review" : "ok";

const words = query => query.toLowerCase().split(/[\s_-]+/).filter(Boolean);
const matches = (query, text) => words(query).every(word => text.toLowerCase().includes(word));

// ---------- Poly Haven
const havenLicense = { license: "CC0-1.0", licenseUrl: "https://polyhaven.com/license" };
const polyhaven = {
  async search(query, { type = "models" }) {
    const all = await json("https://api.polyhaven.com/assets?t=" + type);
    return Object.entries(all)
      .filter(([id, x]) => matches(query, [id, x.name, ...x.categories, ...x.tags].join(" ")))
      .sort((a, b) => b[1].download_count - a[1].download_count)
      .map(([id, x]) => ({ id: "polyhaven:" + id, name: x.name, author: Object.keys(x.authors).join(", "), license: "CC0-1.0",
        tris: x.polycount ?? null, url: "https://polyhaven.com/a/" + id, provenance: "ok" }));
  },
  async plan(id, { res = "1k" }) {
    const [info, files] = await Promise.all([json("https://api.polyhaven.com/info/" + id), json("https://api.polyhaven.com/files/" + id)]);
    const base = { name: info.name, author: Object.keys(info.authors).join(", "), source: "https://polyhaven.com/a/" + id, ...havenLicense };
    if (files.hdri) {
      const hdr = files.hdri[res].hdr;
      return { ...base, kind: "hdri", files: [{ path: `${id}_${res}.hdr`, ...hdr }, { path: id + ".jpg", ...files.tonemapped }], entry: `${id}_${res}.hdr` };
    }
    const main = files.gltf?.[res]?.gltf;
    if (!main) throw Error(`${id}: no glTF at ${res}; available: ${Object.keys(files.gltf ?? {})}`);
    const entry = path.posix.basename(new URL(main.url).pathname);
    return { ...base, kind: info.type === 1 ? "material" : "model", entry,
      files: [{ path: entry, ...main }, ...Object.entries(main.include).map(([name, file]) => ({ path: name, ...file }))] };
  },
};

// ---------- ambientCG
const ambient = "https://ambientcg.com/api/v2/full_json?include=downloadData,displayData&";
const ambientcg = {
  async search(query, { limit = 20 }) {
    const { foundAssets } = await json(ambient + new URLSearchParams({ q: query, limit, sort: "Popular" }));
    return foundAssets.map(x => ({ id: "ambientcg:" + x.assetId, name: x.displayName, author: "ambientCG (Lennart Demes)",
      license: "CC0-1.0", tris: null, url: "https://ambientcg.com/a/" + x.assetId, provenance: "ok", type: x.dataType }));
  },
  async plan(id, { res = "1k" }) {
    const { foundAssets } = await json(ambient + new URLSearchParams({ id }));
    const asset = foundAssets.find(x => x.assetId === id);
    if (!asset) throw Error("ambientCG has no asset " + id);
    const list = Object.values(asset.downloadFolders).flatMap(x => Object.values(x.downloadFiletypeCategories)).flatMap(x => x.downloads);
    const attribute = res.toUpperCase();
    const file = list.find(x => x.attribute === attribute + "-JPG") ?? list.find(x => x.attribute === attribute + "-PNG");
    if (!file) throw Error(`${id}: no ${attribute} download; available: ${list.map(x => x.attribute).join(", ")}`);
    return { name: asset.displayName, author: "ambientCG (Lennart Demes)", source: "https://ambientcg.com/a/" + id, license: "CC0-1.0",
      licenseUrl: "https://docs.ambientcg.com/license/", kind: asset.dataType.toLowerCase(), entry: null,
      files: [{ path: file.fileName, url: file.downloadLink, size: file.size, unzip: true }] };
  },
};

// ---------- Objaverse: Allen AI's public Hugging Face copy of CC-licensed
// Sketchfab models. Sketchfab's own download endpoint needs an account token,
// so it is not used. Its open search API supplies the current license.
const mirror = "https://huggingface.co/datasets/allenai/objaverse/resolve/main/";
let mirrored;
async function mirrorPaths(cache) {
  if (mirrored) return mirrored;
  const file = path.join(cache, "objaverse-paths.json.gz");
  if (!await stat(file).catch(() => null)) {
    await mkdir(cache, { recursive: true });
    await writeFile(file, Buffer.from(await (await request(mirror + "object-paths.json.gz")).arrayBuffer()));
  }
  return mirrored = JSON.parse(gunzipSync(await readFile(file)));
}
const sketchfabLicense = slug => ({ cc0: "CC0-1.0", by: "CC-BY-4.0" })[slug] ?? slug ?? "unknown";
const objaverse = {
  async search(query, { limit = 20, license = "by", cache }) {
    const paths = await mirrorPaths(cache), found = [];
    let next = "https://api.sketchfab.com/v3/search?" + new URLSearchParams({ type: "models", q: query, downloadable: true, license, count: 24, sort_by: "-likeCount" });
    for (let page = 0; next && page < 6 && found.length < limit; page++) {
      const body = await json(next);
      for (const x of body.results) if (paths[x.uid]) found.push({ id: "objaverse:" + x.uid, name: x.name, author: x.user.displayName || x.user.username,
        license: sketchfabLicense(license), tris: x.faceCount, animations: x.animationCount, url: x.viewerUrl, provenance: provenance(x.name + " " + (x.description ?? "")) });
      next = body.next;
    }
    return found;
  },
  async plan(id, { cache }) {
    if (!/^[0-9A-Za-z]{20,40}$/.test(id)) throw Error("Expected a Sketchfab model id");
    const [paths, info] = await Promise.all([mirrorPaths(cache), json("https://api.sketchfab.com/v3/models/" + id)]);
    if (!paths[id]) throw Error(id + " is not in the Objaverse mirror. Download it from Sketchfab with your own account.");
    return { name: info.name, author: info.user.displayName || info.user.username, source: info.viewerUrl, license: sketchfabLicense(info.license?.slug),
      licenseUrl: info.license?.url, provenance: provenance(info.name + " " + (info.description ?? "")), kind: "model", entry: id + ".glb",
      files: [{ path: id + ".glb", url: mirror + paths[id] }] };
  },
};

// ---------- Microsoft Rocketbox: MIT rigged people and motion clips (FBX)
const rocket = "microsoft/Microsoft-Rocketbox";
const rocketTree = async () => (await json(`https://api.github.com/repos/${rocket}/git/trees/master?recursive=1`)).tree.filter(x => x.type === "blob");
const raw = file => `https://media.githubusercontent.com/media/${rocket}/master/${file.split("/").map(encodeURIComponent).join("/")}`;
const plainRaw = file => raw(file).replace("media.githubusercontent.com/media/", "raw.githubusercontent.com/");
const rocketbox = {
  async search(query, { limit = 20 }) {
    return (await rocketTree())
      .filter(x => /\/Export\/[^/]+(?<!_facial)\.fbx$|^Assets\/Animations\/.*\.fbx$/.test(x.path) && matches(query, x.path)).slice(0, limit)
      .map(x => ({ id: "rocketbox:" + (x.path.startsWith("Assets/Animations/") ? x.path.slice(18) : x.path.split("/").at(-1).slice(0, -4)),
        name: x.path.split("/").at(-1), author: "Microsoft", license: "MIT", tris: null, url: `https://github.com/${rocket}/blob/master/${x.path}`, provenance: "ok" }));
  },
  async plan(id) {
    const tree = await rocketTree();
    const motion = id.endsWith(".fbx");
    const main = tree.find(x => motion ? x.path === "Assets/Animations/" + id : x.path.endsWith(`/Export/${id}.fbx`));
    if (!main) throw Error("Rocketbox has no " + id);
    const root = main.path.split("/").slice(0, -2).join("/");
    const list = motion ? [main] : [main, ...tree.filter(x => x.path.startsWith(root + "/Textures/"))];
    return { name: id, author: "Microsoft Corporation (Rocketbox)", source: `https://github.com/${rocket}/blob/master/${main.path}`, license: "MIT",
      licenseUrl: `https://github.com/${rocket}/blob/master/LICENSE`, kind: motion ? "animation" : "character", entry: path.posix.basename(main.path),
      files: list.map(x => ({ path: x === main ? path.posix.basename(x.path) : "Textures/" + path.posix.basename(x.path), url: raw(x.path), fallback: plainRaw(x.path) })) };
  },
};

// ---------- Mesh2Motion: CC0 humanoid clips, including rifle and pistol sets
const motionRepo = "Mesh2Motion/mesh2motion-app";
const mesh2motion = {
  async search(query, { limit = 20 }) {
    const { tree } = await json(`https://api.github.com/repos/${motionRepo}/git/trees/main?recursive=1`);
    return tree.map(x => x.path.match(/^static\/assets\/human\/animations\/([a-z0-9-]+)\.glb$/)?.[1]).filter(x => x && matches(query, x)).slice(0, limit)
      .map(id => ({ id: "mesh2motion:" + id, name: id, author: "Mesh2Motion", license: "CC0-1.0", tris: null, url: `https://github.com/${motionRepo}/blob/main/static/assets/human/animations/${id}.glb`, provenance: "ok" }));
  },
  async plan(id) {
    if (!/^[a-z0-9-]+$/.test(id)) throw Error("Expected a clip name such as rifle-idle");
    const file = `static/assets/human/animations/${id}.glb`;
    return { name: id, author: "Mesh2Motion", source: `https://github.com/${motionRepo}/blob/main/${file}`, license: "CC0-1.0",
      licenseUrl: `https://github.com/${motionRepo}/blob/main/LICENSE-CC0.MD`, kind: "animation", entry: id + ".glb",
      files: [{ path: id + ".glb", url: `https://raw.githubusercontent.com/${motionRepo}/main/${file}` }] };
  },
};

// ---------- OpenGameArt: one page at a time, license read from the page
const openArt = { cc0: "CC0-1.0", "cc-by 3.0": "CC-BY-3.0", "cc-by 4.0": "CC-BY-4.0" };
const text = html => html.replace(/<[^>]*>/g, "").replaceAll("&amp;", "&").replaceAll("&#039;", "'").replaceAll("&quot;", '"').trim();
const opengameart = {
  async search(query, { limit = 20, kind = "3d" }) {
    const form = new URLSearchParams({ keys: query, "field_art_type_tid[]": kind === "audio" ? "13" : "10", sort_by: "count", sort_order: "DESC", items_per_page: "48" });
    form.append("field_art_licenses_tid[]", "4");
    const page = await (await request("https://opengameart.org/art-search-advanced?" + form)).text();
    const names = [...new Set([...page.matchAll(/href="\/content\/([a-z0-9%-]+)"/gi)].map(x => x[1]))].filter(x => x !== "faq").slice(0, limit);
    return names.map(x => ({ id: "opengameart:" + x, name: x, author: "see page", license: "CC0-1.0", tris: null, url: "https://opengameart.org/content/" + x, provenance: "ok" }));
  },
  async plan(id) {
    if (!/^[a-z0-9%-]+$/i.test(id)) throw Error("Expected the last part of an opengameart.org/content/ address");
    const source = "https://opengameart.org/content/" + id;
    const page = await (await request(source)).text();
    const offered = [...page.matchAll(/license-name'>([^<]+)/g)].map(x => openArt[x[1].trim().toLowerCase()]).filter(Boolean);
    const license = offered.includes("CC0-1.0") ? "CC0-1.0" : offered[0] ?? "unknown";
    const urls = [...new Set([...page.matchAll(/https:\/\/opengameart\.org\/sites\/default\/files\/[^"'?<>/]+\.(?:zip|7z|glb|blend|fbx|wav|ogg|mp3|flac)(?=["?])/gi)].map(x => x[0]))];
    const files = urls.filter(x => !/_preview|\.(ogg|mp3)$/i.test(x) || urls.length === 1);
    const title = page.match(/property="dc:title"[^>]*><h2>([\s\S]*?)<\/h2>/)?.[1] ?? page.match(/<title>([^<|]*)/)?.[1] ?? id;
    const author = page.match(/class='username'>([\s\S]*?)<\/span>|class="username"[^>]*>([\s\S]*?)<\/a>/);
    return { name: text(title), author: text(author?.[1] ?? author?.[2] ?? "") || "unknown", source, license,
      licenseUrl: { "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/", "CC-BY-3.0": "https://creativecommons.org/licenses/by/3.0/", "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/" }[license],
      kind: "archive", entry: null,
      files: files.map(url => ({ path: decodeURIComponent(path.posix.basename(url)).replace(/[^\w.-]+/g, "_"), url, unzip: /\.(zip|7z)$/i.test(url) })) };
  },
};

export const sources = { polyhaven, ambientcg, objaverse, rocketbox, mesh2motion, opengameart };
