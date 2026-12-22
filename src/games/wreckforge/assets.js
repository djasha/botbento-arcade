// Scanned CC0 textures, sky and props, plus the materials built from them.
// Browsers load the bundled files once and share them between runs. Node and the
// single-file offline edition skip loading and use small generated textures.
import * as T from "three";

const SETS = ["concrete", "dirty", "fracture", "brick", "steel", "paint", "corrugated", "hazard", "asphalt", "gravel", "cliff"];
export const SUN = new T.Vector3(-.80, .46, .38).normalize();
// Where the painted sun glow sits, a little ahead of the key light so it frames the road.
export const GLOW = new T.Vector3(-.70, .07, -.71).normalize();

let cache = null, loading = null;
const browser = () => typeof document !== "undefined" && typeof window !== "undefined";
function offline() {
  if (!browser()) return true;
  const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") || "";
  return csp.includes("connect-src 'none'");
}

export function prepareWreckforgeAssets() {
  if (cache || offline()) return Promise.resolve(cache);
  return loading ??= load().catch(() => null);
}
async function load() {
  const url = (name) => new URL("./wreckforge/" + name, document.baseURI).href;
  const [{ GLTFLoader }, { HDRLoader }] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"), import("three/addons/loaders/HDRLoader.js"),
  ]);
  const images = new T.TextureLoader(), textures = {}, props = {};
  const image = (name, key, srgb) => images.loadAsync(url(name)).then((t) => {
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    textures[key] = t;
  }).catch(() => {});
  let hdr = null;
  await Promise.all([
    ...SETS.flatMap((s) => ["diff", "nor", "rough"].map((k) => image("tex/" + s + "_" + k + ".jpg", s + "_" + k, k === "diff"))),
    image("sky.jpg", "sky", true),
    new HDRLoader().loadAsync(url("sky.hdr")).then((t) => { hdr = t; hdr.mapping = T.EquirectangularReflectionMapping; }).catch(() => {}),
    new GLTFLoader().loadAsync(url("props.glb")).then(({ scene }) => {
      for (const node of [...scene.children]) {
        const parts = [];
        node.updateMatrixWorld(true);
        node.traverse((o) => { if (o.isMesh) parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material }); });
        props[node.name] = parts;
      }
    }).catch(() => {}),
  ]);
  if (!textures.concrete_diff) return null;
  return cache = { textures, props, hdr };
}
export const getAssets = () => cache;

// ---- generated stand-ins --------------------------------------------------
const noise = (() => {
  const h = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  return (x, y, p, s) => {
    const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
    const w = (i, j) => h(((a + i) % p + p) % p, ((b + j) % p + p) % p, s);
    return (w(0, 0) * (1 - f) + w(1, 0) * f) * (1 - g) + (w(0, 1) * (1 - f) + w(1, 1) * f) * g;
  };
})();
// Tiling fractal noise in 0..1.
export function fbm(x, y, period, seed = 1, octaves = 5) {
  let v = 0, a = .5, t = 0;
  for (let o = 0; o < octaves; o++) { v += a * noise(x * period, y * period, period, seed + o); t += a; a *= .5; period *= 2; }
  return v / t;
}
const LOOKS = {
  concrete: [[126, 122, 116], 30, .5], dirty: [[136, 130, 118], 38, .6], fracture: [[176, 170, 150], 50, 1.6], brick: [[104, 58, 36], 40, 1],
  steel: [[92, 66, 52], 70, .8], paint: [[176, 176, 176], 46, .4], corrugated: [[120, 118, 114], 34, 1], hazard: [[132, 84, 24], 50, .6],
  asphalt: [[86, 85, 82], 44, 1.3], gravel: [[112, 97, 74], 80, 2.2], cliff: [[126, 86, 54], 60, 2.4],
};
const spares = new Map();
function generated(set, kind) {
  const key = set + "_" + kind;
  if (spares.has(key)) return spares.get(key);
  const size = 256, [rgb, contrast, relief] = LOOKS[set], data = new Uint8Array(size * size * 4), seed = set.charCodeAt(0) * 7 + set.length;
  const brick = (u, v) => { // Mortar mask: 8 courses of 4 bricks.
    const row = Math.floor(v * 8), x = (u * 4 + (row % 2) * .5) % 1, y = (v * 8) % 1;
    return x < .035 || x > .965 || y < .07 || y > .93 ? 0 : 1;
  };
  const height = (u, v) => {
    u -= Math.floor(u); v -= Math.floor(v);
    if (set === "corrugated") return .5 + .5 * Math.sin(u * Math.PI * 2 * 12) + fbm(u, v, 8, seed) * .1;
    if (set === "brick") return brick(u, v) * .7 + fbm(u, v, 16, seed) * .3;
    return fbm(u, v, set === "cliff" ? 5 : 12, seed);
  };
  for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
    const u = x / size, v = y / size;
    if (kind === "nor") {
      const e = 1 / size, dx = (height(u - e, v) - height(u + e, v)) * relief * 2.4, dy = (height(u, v - e) - height(u, v + e)) * relief * 2.4, l = Math.hypot(dx, dy, 1);
      data[o] = 127 + 127 * dx / l; data[o + 1] = 127 + 127 * dy / l; data[o + 2] = 127 + 127 / l;
    } else if (kind === "rough") data[o] = data[o + 1] = data[o + 2] = 185 + (fbm(u, v, 10, seed) - .5) * 90;
    else {
      const k = (fbm(u, v, 7, seed, 6) - .5) * contrast * 1.8, m = set === "brick" && !brick(u, v) ? 1.5 : 1;
      for (let c = 0; c < 3; c++) data[o + c] = Math.max(0, Math.min(255, rgb[c] * m + k));
    }
    data[o + 3] = 255;
  }
  const t = new T.DataTexture(data, size, size);
  t.colorSpace = kind === "diff" ? T.SRGBColorSpace : T.NoColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  spares.set(key, t);
  return t;
}
// Every caller gets its own handle, so a finished scene can dispose freely.
export function texture(set, kind) {
  const t = cache?.textures[set + "_" + kind] ?? (browser() ? generated(set, kind) : null);
  if (!t) return null;
  const c = t.clone();
  c.needsUpdate = true;
  return c;
}
export const skyTexture = () => { const t = cache?.textures.sky?.clone(); if (t) t.needsUpdate = true; return t ?? null; };

// ---- materials --------------------------------------------------------------
export function maps(set, scale = 1) {
  const out = {};
  for (const [slot, kind] of [["map", "diff"], ["normalMap", "nor"], ["roughnessMap", "rough"]]) {
    const t = texture(set, kind);
    if (!t) continue;
    t.repeat.set(scale, scale);
    out[slot] = t;
  }
  return out;
}

export function rigMaterials(accent) {
  const make = (o) => new T.MeshStandardMaterial(o);
  const worn = (n = .8) => ({ ...maps("paint", 1), normalScale: new T.Vector2(n, n) });
  const lit = Boolean(cache) || browser();
  return {
    paint: make({ color: accent, metalness: .3, roughness: lit ? .82 : .5, ...worn(.7) }),
    armor: make({ color: 0x4a4d50, metalness: .55, roughness: lit ? .95 : .55, ...worn(1) }),
    steel: make({ color: lit ? 0xb9b4ad : 0x6e6a66, metalness: .82, roughness: lit ? .72 : .45, ...maps("steel", 1) }),
    track: make({ color: lit ? 0x8f8a84 : 0x35332f, metalness: .75, roughness: .8, ...maps("steel", 2) }),
    rubber: make({ color: 0x1b1b1c, metalness: 0, roughness: .92 }),
    chrome: make({ color: 0x8d9298, metalness: 1, roughness: .27 }),
    brass: make({ color: 0xc08a3e, metalness: .9, roughness: .34 }),
    glass: make({ color: 0x0b1418, metalness: .4, roughness: .08 }),
    amber: make({ color: 0xff8a10, emissive: 0xff7a08, emissiveIntensity: 2.2, roughness: .3 }),
    lamp: make({ color: 0xfff4de, emissive: 0xffe2b0, emissiveIntensity: 3.2, roughness: .2 }),
    heat: make({ color: 0x6a2410, emissive: 0xff4a0c, emissiveIntensity: 2.4, roughness: .6 }),
    hazard: make({ color: 0xffffff, vertexColors: true, metalness: .2, roughness: .62, ...(lit ? { normalMap: texture("paint", "nor"), roughnessMap: texture("paint", "rough") } : {}) }),
  };
}

// Shared air: warm haze towards the glow, cool dusk away from it. Mixed in linear
// light before tone mapping so distant towers dissolve into the painted sky.
export const air = () => ({
  uGlow: { value: GLOW.clone() }, uWarm: { value: new T.Color(1.12, .53, .22) }, uCool: { value: new T.Color(.25, .27, .39) },
  uDensity: { value: .003 }, uTime: { value: 0 },
});
export const HAZE = /* glsl */ `
uniform vec3 uGlow, uWarm, uCool; uniform float uDensity;
float speck(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
float cloudy(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(speck(i),speck(i+vec2(1.,0.)),f.x),mix(speck(i+vec2(0.,1.)),speck(i+1.),f.x),f.y); }
float mottle(vec2 p){ return cloudy(p)*.5+cloudy(p*2.3+7.1)*.3+cloudy(p*5.1+3.7)*.2; }
vec3 hazeColor(vec3 ray){ float g=max(dot(normalize(ray*vec3(1.,.6,1.)),uGlow),0.); return mix(uCool,uWarm,pow(g,5.)*.8+pow(g,1.5)*.16); }
float hazeAmount(float d,float y){ return 1.-exp(-d*uDensity*mix(1.25,.5,clamp(y/60.,0.,1.))); }
`;

// Adds haze, large-scale grime and per-instance texture offsets to a standard material.
export function weather(material, shared, { macro = 0, streak = 0, gray = 0, offset = false, soot = 0, dust = 0, big = 0, calm = 0, blend = false, chip = 0 } = {}) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;" + (offset ? "\nattribute vec2 aShift;" : ""))
      .replace("#include <uv_vertex>", "#include <uv_vertex>" + (offset ? `
#ifdef USE_MAP
 vMapUv+=aShift;
#endif
#ifdef USE_NORMALMAP
 vNormalMapUv+=aShift;
#endif
#ifdef USE_ROUGHNESSMAP
 vRoughnessMapUv+=aShift;
#endif` : ""))
      .replace("#include <project_vertex>", `#include <project_vertex>
 vec4 spot=vec4(transformed,1.);
#ifdef USE_INSTANCING
 spot=instanceMatrix*spot;
#endif
 vSpot=(modelMatrix*spot).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;\n" + HAZE)
      .replace("#include <map_fragment>", "#include <map_fragment>" + (macro ? `
#ifdef USE_MAP
${blend ? " diffuseColor.rgb=mix(diffuseColor.rgb,diffuse*texture2D(map,mat2(.8,-.6,.6,.8)*vMapUv*.63+.37).rgb,smoothstep(.38,.6,mottle(vMapUv*.8)));\n" : ""} diffuseColor.rgb*=1.+(mottle(vMapUv*1.7)-.5)*${macro.toFixed(2)}+(mottle(vMapUv*.31+5.)-.5)*${macro.toFixed(2)};${streak ? `
 diffuseColor.rgb*=1.-smoothstep(.52,.78,mottle(vMapUv*vec2(7.,.55)))*${streak.toFixed(2)};` : ""}${gray ? `
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),${gray.toFixed(2)});` : ""}${big ? `
 diffuseColor.rgb*=mix(1.,clamp(texture2D(map,vMapUv*.17+.3).g/.16,.45,1.7),${big.toFixed(2)});` : ""}${calm ? `
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.125,.098,.076),${calm.toFixed(2)});` : ""}
#endif` : "") + (chip ? `
 { float worn=mottle(vMapUv*7.3), bare=smoothstep(.655,.70,worn+(mottle(vMapUv*31.)-.5)*.12); diffuseColor.rgb*=1.-smoothstep(.60,.66,worn)*.25; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.045,.032),bare*${chip.toFixed(2)}); }` : "") + (dust ? `
 { float mud=smoothstep(2.5,.2,vSpot.y+(mottle(vMapUv*5.)-.5)*2.2); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.135,.085)*(.6+mottle(vMapUv*19.)*.8),mud*${dust.toFixed(2)}); }` : "") + (soot ? `
 diffuseColor.rgb*=mix(${(1 - soot).toFixed(2)},1.,smoothstep(0.,3.4,vSpot.y+(mottle(vSpot.xz*.6)-.5)*3.));` : ""))
      .replace("#include <tonemapping_fragment>", `
 if(!(gl_FragColor.r<40.)) gl_FragColor.r=40.; if(!(gl_FragColor.g<40.)) gl_FragColor.g=40.; if(!(gl_FragColor.b<40.)) gl_FragColor.b=40.; // Blast lights on wet ground can overflow half floats.
 { vec3 ray=vSpot-cameraPosition; float far=length(ray); gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeColor(ray/far),hazeAmount(far,vSpot.y)); }
#include <tonemapping_fragment>`);
  };
  material.customProgramCacheKey = () => ["wreck", macro, streak, gray, offset, soot, dust, big, calm, blend, chip].join();
  return material;
}
