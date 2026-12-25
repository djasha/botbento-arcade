// Scanned CC0 textures, sky and props, plus the materials built from them.
// Browsers load the bundled files once and share them between runs. Node and the
// single-file offline edition skip loading and use small generated textures.
import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { artPack, copyTexture, offline } from "../../art.js";
import { craftDetail, hook, hotCore, inject, rimLight, surfaceDetail } from "../../pbr-craft.js";

const SETS = ["concrete", "dirty", "fracture", "brick", "steel", "paint", "corrugated", "hazard", "asphalt", "gravel", "cliff"];
export const SUN = new T.Vector3(-.80, .46, .38).normalize();
// Where the painted sun glow sits, a little ahead of the key light so it frames the road.
export const GLOW = new T.Vector3(-.70, .07, -.71).normalize();

let cache = null, loading = null;
const browser = () => typeof document !== "undefined" && typeof window !== "undefined";

export function prepareWreckforgeAssets() {
  if (cache || offline()) return Promise.resolve(cache);
  return loading ??= load().catch(() => null).finally(() => { loading = null; });
}
async function load() {
  const pack = artPack("./wreckforge/");
  const collect = ({ scene }) => {
    for (const node of scene.children) {
      const parts = [];
      node.updateMatrixWorld(true);
      node.traverse(o => { if (o.isMesh) parts.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material }); });
      pack.props[node.name] = parts;
    }
  };
  const [sky, hdr] = await Promise.all([
    pack.image("sky"), new HDRLoader().loadAsync(pack.url("sky.hdr")), pack.model("props").then(collect),
    pack.surfaces(SETS.flatMap(s => [s + "_diff", s + "_nor", s + "_rough"]), ["asphalt_diff", "concrete_diff", "paint_diff"]),
  ]);
  pack.textures.sky = sky;
  hdr.mapping = T.EquirectangularReflectionMapping;
  pack.details.add(async () => {
    const detail = await pack.model("detail");
    return () => collect(detail);
  });
  return cache = { ...pack, hdr };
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
  const c = copyTexture(t);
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
// Quarry dust lies in banks near the ground and drifts. It is read in the air
// along the ray, never on the far wall, so it cannot streak down a cliff.
float dustBank(vec3 ray,float far,float t){
  vec3 a=cameraPosition+ray*min(far,30.), b=cameraPosition+ray*min(far,85.);
  float bank=cloudy(a.xz*.06+a.y*.11+vec2(t*.10,t*.05))*.5+cloudy(b.xz*.031+b.y*.07+vec2(t*.04,-t*.06))*.5;
  float low=(exp(-max(a.y,0.)*.22)+exp(-max(b.y,0.)*.16))*.5; return (1.-exp(-far*.0062))*low*smoothstep(.25,.8,bank)*.62; }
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
      .replace("#include <common>", "#include <common>\nvarying vec3 vSpot; uniform float uTime;\n" + HAZE)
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
 { vec3 ray=vSpot-cameraPosition; float far=length(ray); ray/=far; vec3 air=hazeColor(ray); gl_FragColor.rgb=mix(gl_FragColor.rgb,air,hazeAmount(far,vSpot.y)); gl_FragColor.rgb=mix(gl_FragColor.rgb,air*.7+vec3(.20,.135,.09),dustBank(ray,far,uTime)); }
#include <tonemapping_fragment>`);
  };
  material.customProgramCacheKey = () => ["wreck", macro, streak, gray, offset, soot, dust, big, calm, blend, chip].join();
  return material;
}

// ---- craft ------------------------------------------------------------------
// Close-up relief for one game: each surface is packed once and shared.
export function createRelief() {
  const made = new Map();
  return {
    get(kind) { if (!made.has(kind)) made.set(kind, craftDetail(kind, { anisotropy: 8 })); return made.get(kind); },
    dispose() { for (const t of made.values()) t.dispose(); made.clear(); },
  };
}
// The dusk glow stands ahead of the road and edges everything in amber. The far
// side keeps a little blue from the open sky.
export const dusk = (material, shared, strength = 1, power = 3.4) => rimLight(material, { sun: shared.uGlow, tint: 0xff9a4e, cool: 0x1b2850, strength, power, shadowed: false });

// Finish per part of the rig: surface, tiles, bump, roughness swing, cavity, rim.
const FINISH = {
  paint: ["rust", .8, .16, .5, .35, .9], armor: ["panel", .9, .7, .9, .8, 1], steel: ["steel", 2, .5, 1, .6, 1.3], track: ["rust", 2, .7, .8, .9, .7], rubber: ["asphalt", 1.2, .4, .3, .8, .5],
  chrome: ["steel", 2.4, .08, .5, .2, 1.5], brass: ["steel", 2.4, .22, .9, .4, 1.4], hazard: ["rust", 1.2, .25, .5, .5, .9],
};
const LAMPS = { amber: [1.6, 0], lamp: [2.4, 9], heat: [1.5, 0] };
export function finishRig(skin, shared, relief) {
  for (const [name, m] of Object.entries(skin)) {
    weather(m, shared, ["paint", "armor", "steel", "track"].includes(name) ? { macro: .6, dust: name === "track" ? .8 : .66, streak: name === "paint" ? .4 : 0, chip: name === "paint" ? .9 : 0 } : {});
    if (LAMPS[name]) { m.emissiveIntensity *= LAMPS[name][0]; hotCore(m, { prism: LAMPS[name][1] }); }
    if (!FINISH[name]) continue;
    const [kind, scale, bump, rough, cavity, rim] = FINISH[name];
    surfaceDetail(m, { map: relief.get(kind), scale, bump, rough, cavity });
    dusk(m, shared, rim);
  }
}

// Beds of ochre, rust and grey run level through the wall, whatever shape the
// blasting left. Drill marks score the steep faces, and ledges hold pale dust.
export function quarryRock(material, relief) {
  surfaceDetail(material, { map: relief.get("rock"), scale: 1.35, bump: .62, cavity: .6, rough: .8 });
  return hook(material, "strata", s => {
    s.vertexShader = inject(inject(s.vertexShader, "#include <common>", "varying vec3 vFace;"), "#include <begin_vertex>", "vFace=normal;");
    s.fragmentShader = inject(inject(s.fragmentShader, "#include <common>", "varying vec3 vFace;"), "#include <color_fragment>", `{
      vec3 face=normalize(vFace); float steep=smoothstep(.72,.35,abs(face.y));
      float level=vSpot.y+(mottle(vSpot.xz*.035)-.5)*7.+(mottle(vSpot.xz*.21+vSpot.y*.1)-.5)*1.1;
      float thick=cloudy(vec2(level*.17,3.1)), thin=cloudy(vec2(level*.83,9.7)), seam=smoothstep(.10,.02,abs(fract(level*.19)-.5));
      vec3 bed=mix(vec3(.66,.56,.49),vec3(1.16,.84,.62),smoothstep(.25,.75,thick)); bed=mix(bed,vec3(1.32,1.16,.96),smoothstep(.62,.86,thin)*.6);
      diffuseColor.rgb*=mix(vec3(1.),bed,.35+.5*steep)*(1.-.45*seam*steep);
      float drill=abs(fract(vCraftUv.x*11./1.9)-.5)*1.9, bench=smoothstep(.2,.55,cloudy(vec2(vCraftUv.x*1.7,floor(level*.09))));
      diffuseColor.rgb*=1.-.42*smoothstep(.10,.03,drill)*steep*bench*smoothstep(.35,.6,cloudy(vec2(vCraftUv.x*5.,level*.22)));
      diffuseColor.rgb*=mix(1.,gDetail.b,.28);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.215,.155),(1.-steep)*.38*smoothstep(.3,.7,mottle(vSpot.xz*.3))); }`);
  });
}
