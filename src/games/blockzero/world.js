// Map renderer. Sky light, lamps and bounced sun are baked into one lightmap;
// the sun itself is a realtime light so weapons, operators and walls share one
// crisp shadow. Without art the same map is drawn from its colliders.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { addSkyline } from "./skyline.js";
import { detailQueue } from "../../art.js";
import { dressLevel, dressingPlan, instanceDressing } from "./dressing.js";
import { fileUrl, textureQuality } from "./assets.js";
import { harborShip } from "./harbor-ship.js";
import { palestine } from "./flags.js";
import { MAT } from "./collision.js";

const lum = "dot(%,vec3(.2126,.7152,.0722))";
const UNTILED = new Set(["print", "props", "foliage", "far", "paint", "glow", "glass", "billboard", "sign", "tapestry"]);
// Distant geometry has its own optical depth. It must not inherit arena fog.
export const AERIAL_DENSITY = .00072;
const aerial = `float aerialFog(float metres){return 1.-exp(-${AERIAL_DENSITY}*metres);}`;
// Normalised Henyey-Greenstein forward lobe (g = .5). Keep the palette of
// each map, including the low radiance of the night skies.
const mie = /* glsl */`
  vec3 mieHaze(vec3 air,float mu){
    float d=1.25-clamp(mu,-1.,1.);
    float forward=.125*inversesqrt(d*d*d);
    vec3 slate=air*vec3(.53,.71,1.04);
    return mix(slate,air,.57+.38*mu)+vec3(1.,.54,.16)*length(air)*(.74*forward+.22*smoothstep(.23,.87,mu));
  }
`;
// Scenery beyond the walls. The air thins with height, so its depth is the
// integral between the eye and the surface: feet drown before crowns do. Blue
// leaves the beam first, and comes back as the colour of the air in between.
const recession = /* glsl */`
  float airMass(float metres,float eye,float y,float thinning){
    float rise=(y-eye)*thinning;
    float column=abs(rise)<.01 ? 1.-.5*rise : (1.-exp(-rise))/rise;
    return max(0.,metres)*exp(-thinning*max(0.,eye))*column;
  }
  vec3 recede(vec3 lit,vec3 air,float depth){
    vec3 through=exp(-depth*vec3(.84,1.,1.19));
    return lit*through+air*(1.-through);
  }
`;
// Spire District's dusk, shared by the dome and the towers standing in it.
// Peak-normalised Henyey-Greenstein lobes: amber around the sun, indigo behind.
const dusk = /* glsl */`
  float lobe(float mu,float g){
    float k=(1.-g)*(1.-g)/(1.+g*g-2.*g*clamp(mu,-1.,1.));
    return k*sqrt(k);
  }
  vec3 duskAir(vec3 air,float mu){
    vec3 shade=mix(vec3(.155,.175,.30),air*vec3(.66,.43,.27),smoothstep(-.75,.68,mu));
    return shade+vec3(1.,.47,.09)*(.36*lobe(mu,.58)+.20*lobe(mu,.84));
  }
`;
const scattering = night => /* glsl */`
  float backlitSSS(vec3 V,vec3 L,vec3 N){
    float scatter=pow(clamp(dot(V,-L+N*.38),0.,1.),3.);
    ${night ? "" : `
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
      vec3 coord=vDirectionalShadowCoord[0].xyz;
      if(receiveShadow && all(lessThan(abs(coord-.5),vec3(.5))))
        scatter*=.28+.72*texture(directionalShadowMap[0],coord);
    #endif`}
    return scatter;
  }
`;
const backlight = "backlitSSS(normalize(vViewPosition),mat3(viewMatrix)*uSunDir,normal)";
const foliageLight = /* glsl */`
  vec3 leaf=diffuseColor.rgb;
  float chlorophyll=smoothstep(-.008,.048,leaf.g-.65*leaf.b-.21*leaf.r);
  vec3 transmitted=(leaf*vec3(.84,.78,.29)+vec3(.038,.049,.009))*chlorophyll;
`;
function translucent(f, leaf, night, mask="1.") {
  return f.replace("void main() {", scattering(night)+"\nvoid main() {")
    .replace("#include <opaque_fragment>", `{
      float transmission=${backlight}*${night ? ".13" : "1."}*${mask};
      ${leaf ? foliageLight : `
        float hem=1.;
        #ifdef USE_MAP
          vec2 edge=abs(fract(vMapUv)-.5);
          hem=1.-.84*smoothstep(.42,.498,max(edge.x,edge.y));
        #endif
        vec3 transmitted=diffuseColor.rgb*vec3(.82,.42,.16)*hem;`}
      outgoingLight+=transmitted*transmission;
    }
    #include <opaque_fragment>`);
}

// Region palms, shrubs and the streamed forest share draws with lamps,
// vehicles and rocks. Mark only their geometry in the private batch buffer.
// Geometry IDs survive culling and reordering of the multi-draw list.
const plants = new Set(["pine","fir","fern","jacaranda","palm_date","shrub","desert_trees"]);
function dressLandscape(group, source, manifest, placements, sunDir, detail=false) {
  const release=dressLevel(group,source,manifest.id,placements,detail);
  if (!placements?.some(([key])=>plants.has(key))) return release;
  const batch=group.children.at(-1), m=batch.material;
  const seen=new Set(), mask=new Uint8Array(batch.geometry.attributes.position.count);
  placements.forEach(([key],i)=>{
    if (!plants.has(key) || seen.has(key)) return;
    seen.add(key);
    const {vertexStart,vertexCount}=batch.getGeometryRangeAt(batch.getGeometryIdAt(i));
    mask.fill(1,vertexStart,vertexStart+vertexCount);
  });
  batch.geometry.setAttribute("plant",new THREE.BufferAttribute(mask,1));
  m.customProgramCacheKey=()=>"bz:canopy";
  m.onBeforeCompile=shader=>{
    shader.uniforms.uSunDir={value:sunDir};
    shader.vertexShader="attribute float plant; varying float vPlant;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\nvPlant=plant;");
    shader.fragmentShader=mie+"uniform vec3 uSunDir; varying float vPlant;\n"+
      translucent(shader.fragmentShader.replace("#include <opaque_fragment>",`
        // A flat leaf card should not mirror the solar disc as a single pane.
        outgoingLight=mix(outgoingLight,min(outgoingLight,diffuseColor.rgb*1.65+.018),vPlant);
        #include <opaque_fragment>`),true,false,"vPlant").replace("#include <opaque_fragment>",`
        vec3 sight=-vViewPosition*mat3(viewMatrix);
        vec3 air=mieHaze(vec3(.55,.46,.42),dot(normalize(sight),uSunDir));
        outgoingLight=mix(outgoingLight,air,.27*smoothstep(35.,135.,length(sight)));
        #include <opaque_fragment>`);
  };
  return release;
}

// Most lamp faces are indexed quads without UVs. Give those faces local
// coordinates once, leaving rounded tubes to use their interpolated normals.
function lampLenses(g) {
  if (g.attributes.lens || !g.index) return;
  const data = new Int8Array(g.attributes.position.count*2), idx = g.index.array;
  for (let i=0; i+5<idx.length; i+=6) {
    if (idx[i]!==idx[i+3] || idx[i+2]!==idx[i+4]) continue;
    const a=idx[i]*2,b=idx[i+1]*2,c=idx[i+2]*2,d=idx[i+5]*2;
    data[a]=data[a+1]=data[b+1]=data[d]=-1;
    data[b]=data[c]=data[c+1]=data[d+1]=1;
  }
  g.setAttribute("lens",new THREE.BufferAttribute(data,2));
}

const incandescent = /* glsl */`
  vec3 hotCore(vec3 light,float face){
    float peak=max(light.r,max(light.g,light.b));
    float core=pow(clamp(face,0.,1.),5.);
    return light*(.68+.45*face)+peak*vec3(.65,.59,.49)*core;
  }
`;

// Keep hot numeric fields separate from { value: texture } so V8 can store
// doubles in place. The shared wind uniform is also the world clock.
class ScalarUniform {
  constructor(value) { this.value = value; }
}

const WEAR = new Set(["sand", "asphalt", "grass", "paving", "concrete", "stucco", "siding", "roof"]);

/** Shared uniforms so mode changes and flashes reach every map material. */
export function lightRig() { return { uAmbient: { value: 1 }, uFlash: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlashColor: { value: new THREE.Color(1, .72, .38) } }; }
const flashPars = "uniform vec4 uFlash;uniform vec3 uFlashColor;";
// One cheap point light for muzzle flashes and blasts, shared by all surfaces.
const flashLight = /* glsl */`
  if(uFlash.w>0.){vec3 fl=(viewMatrix*vec4(uFlash.xyz,1.)).xyz+vViewPosition;float fd=length(fl);
    reflectedLight.directDiffuse+=diffuseColor.rgb*uFlashColor*uFlash.w*max(dot(normal,fl/max(fd,.01))*.75+.25,0.)/(1.+fd*fd*.55);}`;

// One seamless tile. RG are slopes, B is the same relief for colour and
// roughness, A is a sparse network of fractures. Retain only the 256 KiB of
// CPU pixels across map changes. Each view owns and releases its GL texture.
let reliefPixels;
function makeRelief() {
  const n = 256, field = new Float32Array(n * n), data = new Uint8ClampedArray(n * n * 4);
  let seed = 817;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const at = (x, y) => (y & 255) * n + (x & 255);
  for (let step = 1; step <= 32; step *= 2) {
    const grid = Float32Array.from({ length: n * n / step ** 2 }, () => rand() - .5);
    const read = (x, y) => grid[((y & 255) * n / step + (x & 255)) / step];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const a = x - x % step, b = y - y % step, u = (x - a) / step, v = (y - b) / step;
      const top = read(a,b)*(1-u) + read(a+step,b)*u;
      const bottom = read(a,b+step)*(1-u) + read(a+step,b+step)*u;
      field[at(x,y)] += (top*(1-v) + bottom*v) * (step === 1 ? .46 : .26);
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = at(x,y) * 4;
    data[i] = 128 + 230 * (field[at(x-1,y)] - field[at(x+1,y)]);
    data[i+1] = 128 + 230 * (field[at(x,y-1)] - field[at(x,y+1)]);
    data[i+2] = 128 + field[at(x,y)] * 235;
  }
  function fissure(x, y, angle, length) {
    for (let i = 0; i < length; i++) {
      if (i % 9 === 0) angle += (rand() - .5) * .82;
      if (i === 38 || i === 79) fissure(x, y, angle + (i === 38 ? .83 : -.91), 32);
      const a = angle + (rand() - .5) * 1.62;
      x += Math.cos(a); y += Math.sin(a);
      data[at(Math.floor(x),Math.floor(y))*4+3] = 255 * Math.min(1, i/12, (length-i)/18);
    }
  }
  fissure(42,32,1.18,142); fissure(163,199,.4,83);
  return new Uint8Array(data.buffer);
}
function reliefTexture() {
  const t = new THREE.DataTexture(reliefPixels ??= makeRelief(), 256, 256);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}

// The ground and upper storey share one two-channel footprint map. Rasterise
// the yawed boxes once. The light bake handles smaller, non-solid details.
const CONTACT = .72; // metres of shade around the foot of a solid
function contactTexture(manifest) {
  const w = 1088, h = 736, pixels = new Uint8Array(w*h*2);
  for (const [x,y,z,a,b,c,yaw,,mat] of manifest.colliders) {
    const floor = y - b >= 2.8 ? (manifest.deckHeight ?? 3.2) : 0;
    if (mat === MAT.clip || y + b < floor + .14 || Math.abs(y - b - floor) > .14) continue;
    const co = Math.cos(yaw), si = Math.sin(yaw), rx = (Math.abs(a*co)+Math.abs(c*si)+CONTACT)*16, rz = (Math.abs(a*si)+Math.abs(c*co)+CONTACT)*16;
    const u = x*16+w/2, v = z*16+h/2;
    for (let j = Math.max(0,Math.floor(v-rz)); j < Math.min(h,v+rz); j++) for (let i = Math.max(0,Math.floor(u-rx)); i < Math.min(w,u+rx); i++) {
      const dx = (i+.5-u)/16, dz = (j+.5-v)/16;
      const du = Math.max(0,Math.abs(dx*co-dz*si)-a), dv = Math.max(0,Math.abs(dx*si+dz*co)-c);
      const s = Math.max(0,1-Math.sqrt(du*du+dv*dv)/CONTACT), k = (j*w+i)*2 + (floor ? 1 : 0);
      // A narrow contact core with a softer penumbra under the sill.
      pixels[k] = Math.max(pixels[k],(mat === MAT.fabric ? 149 : 227)*s*s*(.51+.49*s*s));
    }
  }
  const t = new THREE.DataTexture(pixels, w, h, THREE.RGFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// Two scanned Poly Haven surfaces (CC0) give walls and slabs their close-up
// relief: Concrete Wall 006 and Red Brick 03. The normal map is
// centred so a tile never leans. In the second file red is ambient occlusion
// and green is roughness. They stream after the first frame; until then, and
// in the standalone HTML, uScanMix is zero and the procedural relief stands alone.
const SCAN_FILES = {
  concrete: ["detail_concrete_nor", "detail_concrete_rough"],
  masonry: ["detail_masonry_nor", "detail_masonry_rough"],
};
// Tiles per metre, normal strength, cavity strength and the distance it fades out at.
// Masonry only lies on upright faces, so sand and floors never show courses.
const KIT_SCANS = {
  concrete: ["concrete", .5, .95, .36, 30], paving: ["concrete", .5, .8, .32, 26],
  asphalt: ["concrete", .8, .9, .3, 22], patio: ["concrete", .7, .5, .24, 20],
  stucco: ["masonry", 1, .8, .4, 46], siding: ["masonry", 1, .3, .2, 26],
  sand: ["masonry", 1, .7, .34, 26], print: ["masonry", 1, .42, .24, 26],
};
// Road, paver, ashlar and Spire brick kits already show their own courses. A second
// bond over them would read as a mistake, so they take the grit alone, and the
// brick finds its mortar in its own roughness map (see `joints`).
const REGION_SCANS = {
  road: ["concrete", .8, .8, .28, 24], wet: ["concrete", .6, .55, .24, 22], pavers: ["concrete", .7, .6, .26, 24],
  stone: ["concrete", .5, .8, .32, 30], limestone: ["concrete", .5, .75, .3, 30],
  wall: ["masonry", 1, .85, .4, 46], brick: ["concrete", .8, .5, .2, 24],
};
const scanOf = (name, kit) => (kit ? KIT_SCANS : REGION_SCANS)[name];

const decoded = new Map();
/** Decoded once per page and kept for rematches. A failed file is asked for again by the next map. */
function loadScan(name) {
  if (!decoded.has(name)) {
    const job = new THREE.TextureLoader().loadAsync(fileUrl("tex/" + name + ".webp")).then(async t => { await t.image.decode?.(); return t; });
    decoded.set(name, job);
    job.catch(() => { if (decoded.get(name) === job) decoded.delete(name); });
  }
  return decoded.get(name);
}
/** The scan uniforms of one map view. `stream(load, apply)` queues a file for after the first frame. */
export function surfaceScans(renderer, load = loadScan) {
  const mix = new THREE.Vector2(), goal = new THREE.Vector2(), held = [];
  const uniforms = { uScanMix: { value: mix }, uConcreteNor: { value: null }, uConcreteArm: { value: null }, uMasonryNor: { value: null }, uMasonryArm: { value: null } };
  return {
    uniforms,
    request(families, stream) {
      for (const family of families) {
        const name = family === "masonry" ? "uMasonry" : "uConcrete", pair = [uniforms[name + "Nor"], uniforms[name + "Arm"]];
        SCAN_FILES[family].forEach((file, i) => stream(() => load(file), source => {
          const t = source.clone();
          t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.needsUpdate = true;
          textureQuality(renderer, t);
          // One upload per frame. The surface changes only when both halves are on the card.
          renderer?.initTexture?.(t);
          held.push(t); pair[i].value = t;
          if (pair[0].value && pair[1].value) goal[family === "masonry" ? "y" : "x"] = 1;
        }));
      }
    },
    /** Eases a finished pair in over most of a second. No program changes, so nothing compiles. */
    update(dt) {
      if (mix.x < goal.x) mix.x = Math.min(goal.x, mix.x + dt * 1.5);
      if (mix.y < goal.y) mix.y = Math.min(goal.y, mix.y + dt * 1.5);
    },
    dispose() {
      for (const t of held) t.dispose();
      held.length = 0; mix.set(0, 0); goal.set(0, 0);
      for (const key in uniforms) if (key !== "uScanMix") uniforms[key].value = null;
    },
  };
}

const scanPars = ([family]) => family === "masonry" ? "uniform sampler2D uMasonryNor,uMasonryArm;uniform vec2 uScanMix;\n" : "uniform sampler2D uConcreteNor,uConcreteArm;uniform vec2 uScanMix;\n";
/**
 * Reads the scan on the dominant world plane. Explicit gradients keep the seam between
 * planes and the distance test free of mip errors. Every row of tiles is shifted by its
 * own amount, cut along a pour line or a bed joint, so no stain repeats in a grid, and
 * slow `noise` lets the finish cover the relief here and there. Leaves the world-space
 * `scanSlope`, and `scanOpen`: 1 on open faces, lower inside a pore or joint.
 */
function scanSurface([family, scale, depth, cavity, far], wn, noise) {
  const masonry = family === "masonry", name = masonry ? "uMasonry" : "uConcrete", on = "uScanMix." + (masonry ? "y" : "x"), k = scale.toFixed(2);
  return `
    vec3 scanSlope=vec3(0.);
    float scanOpen=1.;
    if(${on}>0.){
      vec3 scanRay=-vViewPosition*mat3(viewMatrix), scanAxis=abs(${wn});
      vec3 scanDx=dFdx(scanRay)*${k}, scanDy=dFdy(scanRay)*${k}, scanAt=(cameraPosition+scanRay)*${k};
      float scanFade=${on}*(1.-smoothstep(${(far * .45).toFixed(1)},${far.toFixed(1)},length(scanRay)))${masonry ? "*(1.-smoothstep(.4,.7,scanAxis.y))" : ""};
      scanFade*=${masonry ? ".45+.55" : ".6+.4"}*smoothstep(-.17,.09,${noise});
      if(scanFade>.004){
        bool scanTop=scanAxis.y>.6, scanSide=scanAxis.x>scanAxis.z;
        vec2 scanUv=scanTop?scanAt.xz:vec2(scanSide?scanAt.z:scanAt.x,-scanAt.y);
        vec2 scanUvx=scanTop?scanDx.xz:vec2(scanSide?scanDx.z:scanDx.x,-scanDx.y);
        vec2 scanUvy=scanTop?scanDy.xz:vec2(scanSide?scanDy.z:scanDy.x,-scanDy.y);
        scanUv.x+=fract(sin(floor(scanUv.y${masonry ? "-.0151" : ""})*12.9898)*43.7585);
        vec3 scanN=textureGrad(${name}Nor,scanUv,scanUvx,scanUvy).xyz*2.-1.;
        vec2 scanArm=textureGrad(${name}Arm,scanUv,scanUvx,scanUvy).rg;
        vec2 scanTilt=scanN.xy/max(.4,scanN.z)*(${depth.toFixed(3)}*scanFade);
        scanSlope=scanTop?vec3(scanTilt.x,0.,-scanTilt.y):scanSide?vec3(0.,scanTilt.y,scanTilt.x):vec3(scanTilt,0.);
        float scanPit=1.-smoothstep(${masonry ? ".48,.80" : ".50,.70"},scanArm.r);
        float scanWorn=smoothstep(${masonry ? ".82,.90" : ".74,.84"},scanArm.r);
        scanOpen=1.-${masonry ? ".62" : ".5"}*scanPit*scanFade;
        diffuseColor.rgb*=1.+scanFade*(.05+.07*scanWorn-${cavity.toFixed(3)}*scanPit);
        // Dust sits in the pits, the raised faces are rubbed smooth. Relief that a
        // mip has averaged away comes back as roughness, so it doesn't sparkle.
        roughnessFactor=clamp(roughnessFactor+scanFade*(1.6*(scanArm.g-${masonry ? ".532" : ".772"})+.24*scanPit-.13*scanWorn+.45*max(0.,.96-length(scanN))),.055,1.);
      }
    }`;
}
// A joint is lit fully only by a sun that reaches into it, and gets less of the sky.
const scanLight = sun => `#include <aomap_fragment>
  if(scanOpen<1.){
    float scanLit=${sun ? ".24+.76*clamp(abs(dot(normal,(viewMatrix*vec4(uSunDir,0.)).xyz))+2.*scanOpen*scanOpen-1.,0.,1.)" : ".45+.55*scanOpen"};
    reflectedLight.directDiffuse*=scanLit; reflectedLight.directSpecular*=scanLit;
    reflectedLight.indirectDiffuse*=.5+.5*scanOpen; reflectedLight.indirectSpecular*=.25+.75*scanOpen*scanOpen;
  }`;
// Rising damp on the lowest 90 cm of a wall, a dark line where it meets the
// ground, and pale dust on ledges. `broad` and `fine` are noise around zero.
const weathered = (at, wn, broad, fine, strength) => `
    float standing=1.-smoothstep(.3,.7,abs(${wn}.y));
    float rising=standing*(1.-smoothstep(.0,.9,max(0.,${at}.y)+.62*${broad}+.17*${fine}));
    float footing=standing*(1.-smoothstep(.0,.13,abs(${at}.y)));
    diffuseColor.rgb*=mix(vec3(1.),vec3(.70,.69,.63),rising*${strength})*(1.-.3*footing);
    roughnessFactor=mix(roughnessFactor,max(.42,roughnessFactor*.74),rising*.6);
    float settled=smoothstep(.74,.96,${wn}.y)*smoothstep(.14,.36,${at}.y)*smoothstep(-.16,.2,${broad}+.45*${fine});
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.34,.265),.2*settled);
    roughnessFactor=mix(roughnessFactor,.96,.45*settled);`;

const GROUND = new Set(["asphalt", "sand", "grass", "paving", "concrete", "patio", "laminate", "herring", "tile", "print"]);
const RELIEF = {
  // cycles per metre, diffuse contrast and normal strength
  planks: [3.6,.39,.5,.55], oak: [.46,3.8,.42,.46], siding: [.66,3.6,.39,.42],
  stucco: [2.65,2.65,.57,.76], concrete: [2.25,2.25,.58,.7], paving: [2.25,2.25,.57,.64],
  asphalt: [2.5,2.5,.65,.81], sand: [3,3,.62,.7], grass: [2,2,.4,.44],
  paint: [.75,4.6,.27,.18], corrugated: [.72,4.2,.34,.24], print: [3.1,3.1,.48,.49],
  fabric: [3,3,.5,.62], props: [2,2,.35,.32], herring: [3,1,.24,.23], laminate: [3,1,.24,.25],
  patio: [2.6,2.6,.31,.4], tile: [3,3,.2,.18],
};

function finishSurface(m, key, v, f, industrial, scan) {
  const [u, w, contrast, depth] = RELIEF[key];
  const wood = key === "planks" || key === "oak", siding = key === "siding", metal = key === "paint";
  const panel = wood || siding || metal, ground = GROUND.has(key);
  if (panel) {
    v = (metal ? "" : "#ifndef USE_UV2\nattribute vec2 uv2;\n#endif\n") + "varying vec4 board;\n" + v.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec2 offsetUV=(${metal ? "uv" : "uv2"}-.5)*72.;
      board=vec4(offsetUV,abs(offsetUV));`);
  }
  f = "uniform sampler2D uRelief,uContact;\n" + (scan ? scanPars(scan) : "") + (panel ? "varying vec4 board;\n" : "") + f;
  f = f.replace("#include <normal_fragment_begin>", /* glsl */`#include <normal_fragment_begin>
    vec3 wn=normal*mat3(viewMatrix);
    vec2 plane=abs(wn.y)>.6?place.xz:vec2(place.x+place.z,place.y);
    vec2 grainUV=${wood ? "vMapUv" + (key === "oak" ? "*1.6" : "*1.9") : "plane"};
    vec4 cloud=texture2D(uRelief,plane*.078);
    vec4 chips=texture2D(uRelief,plane*.59);
    vec2 microUV=grainUV*vec2(${u},${w})+cloud.rg*.024;
    float pixel=max(fwidth(microUV.x),fwidth(microUV.y));
    float closeUp=(1.-smoothstep(2.,6.7,length(ray)))*(1.-smoothstep(.006,.024,pixel));
    vec4 relief=texture2D(uRelief,microUV)-.5;
    vec2 bump=relief.rg*(${depth}*closeUp);
    bump+=(chips.rg-.5)*${depth}*.32*(1.-smoothstep(.02,.085,pixel));
    float pore=relief.b*closeUp;
    float wash=cloud.b-.5, fleck=chips.b-.5;
    diffuseColor.rgb*=1.+pore*${contrast}+wash*${metal ? ".12" : ground ? ".36" : ".23"}+fleck*.16;
    roughnessFactor=clamp(roughnessFactor-.27*pore-.095*fleck,.055,1.);
    ${scan ? scanSurface(scan, "wn", "wash+.3*fleck") : ""}
    ${panel ? `
      vec2 side=board.zw-abs(board.xy);
      float edge=min(side.x,side.y);
      float box=step(.012,min(board.z,board.w));
      float worn=box*(1.-smoothstep(.002,.018,edge+.029*fleck+.013*pore));` : ""}
    ${wood ? `
      // Brighter exposed sapwood along chipped edges, dark fibre splits and
      // recessed fasteners where the thin boards cross a rail.
      vec2 fibreUV=${key === "oak" ? "grainUV.yx" : "grainUV"};
      fibreUV.x+=.004*sin(fibreUV.y*13.+wash)+.007*wash;
      vec4 fibre=texture2D(uRelief,fibreUV*vec2(1.67,.082));
      float split=fibre.a;
      float ring=sin(1480.*fibreUV.x+4.*fibre.b)*(1.-smoothstep(.0012,.0021,fwidth(fibreUV.x)));
      diffuseColor.rgb*=1.+(.13*ring+.52*(fibre.b-.5))*closeUp;
      diffuseColor.rgb*=1.+.43*worn-.56*split;
      diffuseColor.rgb+=vec3(.068,.043,.02)*worn;
      float upright=step(board.z,board.w);
      vec2 local=mix(board.yx,board.xy,upright);
      float seat=mix(mix(side.x,side.y,upright)-.052,abs(place.y-1.16)-.74,step(.93,board.w));
      if(board.z>1. && board.w<.06) seat=fract((place.x+place.z)*5.26+.5)*.19-.095;
      vec2 pin=vec2(abs(local.x)-.024,seat);
      float nail=length(pin);
      float mask=box*step(min(board.z,board.w),.106)*closeUp;
      diffuseColor.rgb*=1.-mask*.77*(1.-smoothstep(.005,.015,nail));
      float head=mask*(1.-smoothstep(.005,.007,nail));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.066,.049)+.26*smoothstep(-.003,.006,pin.x+pin.y),head);
      roughnessFactor=mix(roughnessFactor,.43,head);` : ""}
    ${siding || key === "stucco" || key === "concrete" ? `
      vec4 stain=texture2D(uRelief,plane*vec2(.48,.046));
      float run=stain.b-.5;
      // Mirror isolated crack clusters. Keep the jitter constant over each
      // cell so it cannot break the lines up into single-pixel dots.
      vec2 cell=plane*.51, tileID=floor(cell);
      vec3 pick=textureLod(uRelief,tileID*.317+.135,0.).rgb;
      vec2 fractureUV=(fract(cell)-.5)*sign(pick.xy-.5)+.5;
      float crack=textureGrad(uRelief,fractureUV,dFdx(cell),dFdy(cell)).a*smoothstep(.36,.73,pick.z);
      diffuseColor.rgb*=1.-.47*crack+.125*run+.09*fleck;
      roughnessFactor=mix(roughnessFactor,.94,.64*crack);
      ${siding ? `
        float sill=step(board.w,.62)*step(.39,board.w)*step(.64,board.z);
        sill*=step(1.4,abs(place.y-2.52));
        float drip=sill*(1.-smoothstep(.0,.73,board.w-board.y-.87*run))*smoothstep(-.19,.16,run);
        diffuseColor.rgb*=1.-drip*.28;
        float chalk=smoothstep(.24,1.,place.y*.16+wash*.8+run*.4);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.62,.39),.087*chalk+.21*worn*smoothstep(.03,.2,fleck));` : ""}` : ""}
    ${industrial && key === "corrugated" ? `
      vec2 sheet=plane*vec2(1.9,.19);
      float rain=texture2D(uRelief,sheet).b;
      float pitting=texture2D(uRelief,plane*3.7).b;
      float rust=smoothstep(.65,.82,rain+.27*fleck+.28*(pitting-.5)-.12*wash);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.25,.069,.021)*(.5+pitting),rust);
      roughnessFactor=mix(roughnessFactor,.92,rust);
      bump+=vec2(rain-.5,pitting-.5)*.24;` : ""}
    ${metal ? `
      bool body=${industrial ? "true" : "abs(place.x)<6.5 && place.y>.33 && place.y<3.3"};
      if(abs(board.z-.042)<.003 && abs(board.w-.082)<.003){
        vec2 bolt=vec2(board.x,abs(board.y)-.048);
        float d=length(bolt);
        diffuseColor.rgb*=1.-.8*(1.-smoothstep(.008,.016,d));
        diffuseColor.rgb+=.64*smoothstep(-.008,.011,bolt.x+bolt.y)*(1.-smoothstep(.007,.01,d));
      }
      ${industrial ? "" : "if(place.z< -18. && place.y>2.9) roughnessFactor=.87;"}
      if(body && vColor.a>.13 && vColor.a<.34){
        float rain=texture2D(uRelief,plane*vec2(.43,.024)).b;
        float dirt=1.-smoothstep(.22,1.37,place.y+.47*fleck+.36*pore);
        float scratch=texture2D(uRelief,plane*vec2(.24,1.93)).a;
        float chip=max(worn*smoothstep(.22,.61,chips.b),smoothstep(.72,.88,chips.b-.31*pore)*dirt);
        diffuseColor.rgb*=1.-.42*dirt+.23*(rain-.5)-.38*scratch;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.078,.035),chip);
        diffuseColor.rgb+=vec3(.17,.13,.09)*max(scratch,worn*.44);
        roughnessFactor=mix(roughnessFactor,.8,dirt*.85);
        // Lap seams and rivet rows on the long body panels.
        if(board.z>1.9 && board.w>.36){
          vec2 seam=vec2(abs(fract((board.x+board.z)*.715)-.5)*1.4,side.y);
          float join=1.-smoothstep(.002,.008,seam.x);
          vec2 fixing=vec2((fract(board.x*3.5)-.5)/3.5,seam.y-.045);
          float bolt=length(fixing);
          diffuseColor.rgb*=1.-.35*join-.68*(1.-smoothstep(.009,.018,bolt));
          diffuseColor.rgb+=.29*smoothstep(-.008,.008,fixing.y-fixing.x)*(1.-smoothstep(.007,.01,bolt));
        }
      }` : ""}
    ${key === "fabric" || key === "print" ? `
      vec2 thread=sin(plane*1270.);
      float threadFade=closeUp*(1.-smoothstep(.0017,.0026,pixel/3.));
      float weave=thread.x*thread.y*threadFade;
      diffuseColor.rgb*=1.+.21*weave;
      bump+=thread*.075*threadFade;` : ""}
    ${industrial && (key === "paving" || key === "concrete") ? `
      float split=texture2D(uRelief,plane*.19+wash*.015).a;
      float damp=smoothstep(.09,.19,wash+.76*fleck+.12*pore)*max(0.,wn.y);
      vec2 seam=abs(fract((plane+vec2(1.45,.37))/3.4)-.5)*3.4;
      float joint=1.-smoothstep(.006,.012+pixel,min(seam.x,seam.y));
      diffuseColor.rgb*=1.-.56*joint*max(0.,wn.y);
      diffuseColor.rgb*=1.-.49*split-.28*damp;
      roughnessFactor=mix(roughnessFactor,.17,damp);
      bump*=1.-damp;
      ${scan ? "scanSlope*=1.-damp; scanOpen=mix(scanOpen,1.,damp);" : ""}` : ""}
    ${ground ? `
      vec2 contact=texture2D(uContact,place.xz/vec2(68.,46.)+.5).rg;
      float ao=(place.y>2.75?contact.g:contact.r)*max(0.,wn.y);
      ${["sand","paving","grass","asphalt"].includes(key) ? `
        float sand=smoothstep(.09,.85,ao*1.27+wash+.46*fleck+.29*pore);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.25,.115)*(.89+fleck+pore),sand*.57);` : ""}` : ""}
    ${panel || key === "props" || key === "stucco" || key === "corrugated" ? `
      float soil=(1.-smoothstep(.02,.44,place.y+.14*fleck+.11*pore+.14*wash))*(1.-abs(wn.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.075,.033),soil*.31)*(1.-soil*.49);` : ""}
    ${["concrete", "stucco", "siding", "corrugated"].includes(key) ? weathered("place", "wn", "wash", "fleck", key === "concrete" ? ".85" : ".5") : ""}
  `);
  const maps = THREE.ShaderChunk.normal_fragment_maps;
  f = f.replace("#include <normal_fragment_maps>", m.normalMap ?
    maps.replace("mapN.xy *= normalScale;", `mapN.xy=mapN.xy*normalScale+bump;${key === "asphalt" ? "mapN.xy*=1.-wet*.87;" : ""}`) :
    `normal=normalize(normal+mat3(viewMatrix)*vec3(bump.x,bump.y,bump.x));`);
  if (key === "asphalt") f = f.replace("#include <lights_physical_fragment>", `
    roughnessFactor=mix(clamp(roughnessFactor,.72,.92),.105,wet);
    #include <lights_physical_fragment>`);
  if (scan) f = f.replace("#include <lights_physical_fragment>", `normal=normalize(normal+mat3(viewMatrix)*scanSlope${key === "asphalt" ? "*(1.-wet*.87)" : ""});
    #include <lights_physical_fragment>`).replace("#include <aomap_fragment>", scanLight(true));
  if (ground) f = f.replace("#include <opaque_fragment>", "outgoingLight*=1.-.58*ao;\n#include <opaque_fragment>");
  return [v,f];
}

// The regional kits already carry tiled material normals and baked contact
// fields. Work in metres for the aggregate so it doesn't repeat with the UVs.
const granular = new Set(["wet","avenue","road","alloy","brick","pavers","stone","cliff","wall","steel","sand","limestone"]);
function aggregate(f, key, coast = false, mapped = true, scan = null, sun = false) {
  const road = key==="wet" || key==="avenue" || (key==="road" && coast), metal = key==="steel" || key==="alloy";
  // Rough lime mortar between smoother bricks.
  const joints = scan && key==="brick" && mapped;
  f = "uniform sampler2D uRelief;\n" + (scan ? scanPars(scan) : "") + f.replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
    vec3 surfacePoint=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec3 axis=normal*mat3(viewMatrix);
    vec2 metres=abs(axis.y)>.65?surfacePoint.xz:vec2(surfacePoint.x+surfacePoint.z,surfacePoint.y);
    float footprint=max(fwidth(metres.x),fwidth(metres.y));
    float detailWeight=1.-smoothstep(.008,.046,footprint);
    vec4 aggregate=texture2D(uRelief,metres*${road?".091,1.25":".29"})-.5;
    vec3 gritSample=texture2D(uRelief,metres*1.84+aggregate.rg*.009).rgb-.5;
    float textureHeight=gritSample.b*detailWeight+.47*aggregate.b;
    diffuseColor.rgb*=1.+textureHeight*${metal?".17":".39"};
    vec2 slope=(gritSample.rg*detailWeight+aggregate.rg*.24)*${metal?".19":".42"};
    roughnessFactor=clamp(roughnessFactor-.16*textureHeight,.075,1.);
    ${scan ? scanSurface(scan, "axis", "aggregate.b+.2*gritSample.b") : ""}
    ${joints ? `
      #ifdef USE_ROUGHNESSMAP
        float mortar=smoothstep(.53,.66,texelRoughness.g)*uScanMix.x*(1.-smoothstep(20.,56.,length(vViewPosition)));
        diffuseColor.rgb*=1.-.36*mortar;
        scanOpen*=1.-.5*mortar;
      #endif` : ""}
    ${["stone","wall","brick","limestone"].includes(key) ? `
      ${coast && key==="wall" ? "surfacePoint.y-=surfacePoint.z < -25.5 ? 6. : 3.;" : ""}
      ${weathered("surfacePoint", "axis", "aggregate.b", "gritSample.b", ".7")}
      float wallBase=(1.-abs(axis.y))*(1.-smoothstep(.06,.64,surfacePoint.y+.14*textureHeight));
      diffuseColor.rgb*=1.-.14*wallBase-.29*(aggregate.a+.5)*detailWeight;
      slope*=1.+.34*wallBase;` : ""}
    ${metal ? `
      float patina=smoothstep(.12,.4,-aggregate.b+.26*gritSample.b);
      diffuseColor.rgb*=1.-.17*patina;
      roughnessFactor=mix(roughnessFactor,.76,.37*patina);` : ""}
    ${road ? `
      // Multi-octave rain-puddle mask: low-freq pools + fine ripple breakup.
      float puddleBase=aggregate.b+.105*gritSample.b;
      float puddleFine=texture2D(uRelief,metres*1.17+aggregate.rg*.006).b-.5;
      float puddleMask=smoothstep(.015,.155,puddleBase+.09*puddleFine)*smoothstep(.82,.99,axis.y);
      float puddleEdge=smoothstep(.02,.28,puddleBase+.09*puddleFine)*smoothstep(.80,.99,axis.y);
      float puddle=puddleMask;
      roughnessFactor=mix(.72,.92,clamp(.5+.85*gritSample.b-.42*textureHeight,0.,1.));
      // Inside puddle: mirror-wet roughness + darkened albedo.
      diffuseColor.rgb*=1.-.44*puddle;
      roughnessFactor=mix(roughnessFactor,mix(.08,.05,puddle),puddle);
      // Fresnel specular bounce for wet urban reflections.
      float puddleFresnel=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),5.);
      diffuseColor.rgb+=vec3(.016,.011,.006)*puddle*puddleFresnel;
      // Outside puddle: gritty damp concrete weathering.
      float dryGrime=(1.-puddleEdge)*smoothstep(.3,.7,1.-axis.y)*.18;
      diffuseColor.rgb*=1.-dryGrime;
      ${scan ? "scanSlope*=1.-.92*puddle; scanOpen=mix(scanOpen,1.,puddle);" : ""}` : ""}
  `);
  if (scan) {
    f = f.replace("#include <aomap_fragment>", scanLight(sun));
    f = f.replace("#include <lights_physical_fragment>", "normal=normalize(normal+mat3(viewMatrix)*scanSlope);\n#include <lights_physical_fragment>");
  }
  if (!mapped) return f.replace("#include <normal_fragment_maps>",`
    vec3 perturb=abs(axis.y)>.65?vec3(slope.x,0.,slope.y):vec3(slope.x,slope.y,slope.x);
    normal=normalize(normal+mat3(viewMatrix)*perturb);`);
  return f.replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace(
    "mapN.xy *= normalScale;",`mapN.xy=(mapN.xy*normalScale${joints ? "*(1.+.45*uScanMix.x)" : ""}+slope)${road?"*(1.-.92*puddle)":""};`));
}

// Use the same moving ripple for the panoramic sky and projected neon.
// Its footprint goes to zero on dry aggregate and below pixel resolution.
const rainFilm = /* glsl */`
  vec3 filmNormal(vec3 n,vec2 p,float wet){
    vec2 tilt=sin(p*vec2(37.,49.)+sin(p.yx*21.)+uWind*vec2(-5.,4.));
    tilt*=.0037*wet*(1.-smoothstep(.012,.066,length(fwidth(p))));
    return normalize(mix(n,vec3(0.,1.,0.),wet*.77)+vec3(tilt.x,0.,tilt.y));
  }
`;

// Analytic sky reflection for the dock road and depot yard. The harbour sky
// covers the sphere, whereas the warehouse dome stores the upper half only.
function wetPavement(f, depot) {
  return "uniform float uWind; uniform sampler2D uSky;\n"+rainFilm+f.replace("#include <opaque_fragment>",`
    vec3 filmN=filmNormal(normal*mat3(viewMatrix),${depot?"place.xz,wet":"metres,puddle"});
    vec3 mirror=reflect(-normalize(vViewPosition)*mat3(viewMatrix),filmN);
    float latitude=asin(clamp(mirror.y,0.,1.))/3.14159265;
    vec2 skyUV=vec2(atan(mirror.z,mirror.x)/6.2831853+.5,${depot?"latitude*2.":"latitude+.5"});
    float fresnel=pow(1.-clamp(dot(filmN,normalize(vViewPosition)*mat3(viewMatrix)),0.,1.),5.);
    float film=${depot?"wet":"puddle"}*(.085+.76*fresnel);
    float cone=smoothstep(.01,.09,length(fwidth(mirror)));
    vec3 skyLight=textureLod(uSky,skyUV,.38+roughnessFactor*3.+1.8*cone).rgb;
    outgoingLight=mix(outgoingLight,skyLight,film);
    #include <opaque_fragment>`);
}

/** Cream crash-test plastic with rubber joints, a colored vest and measuring targets, all drawn in the shader. */
function mannequin(rig, up) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .5 }); m.userData.pars = `
    varying vec3 vBody;
    float band(float y,float at,float w){return 1.-smoothstep(w,w+.004,abs(y-at));}
    // Quartered yellow and black disc.
    vec4 mark(vec2 p,float r){float d=length(p),e=max(fwidth(d),.001),q=step(0.,p.x*p.y);return vec4(mix(vec3(.93,.62,.05),vec3(.02),max(q,smoothstep(r*.86-e,r*.86,d))),1.-smoothstep(r-e,r,d));}`;
  patchMaterial(m, rig, { key: "dummy" + up }); const compile = m.onBeforeCompile;
  m.onBeforeCompile = shader => {
    compile(shader);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vBody;").replace("#include <begin_vertex>", `#include <begin_vertex>\nvBody=transformed+vec3(0.,${up.toFixed(3)},0.);`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
      vec3 b=vBody,coat=vColor.rgb,skin=vec3(.70,.60,.45);float side=abs(b.x);
      float joint=max(band(b.y,1.485,.022),max(band(b.y,.985,.012),max(band(b.y,.515,.016),band(b.y,.115,.014))));
      float vest=step(1.005,b.y)*step(b.y,1.40)*step(side,.205);
      diffuseColor.rgb=mix(mix(skin,coat,vest),vec3(.028,.027,.026),max(joint,step(b.y,.085)));
      vec4 t=mark(vec2(b.x,b.y-1.235),.062);
      if(b.y>1.52)t=mark(vec2(b.z-.005,b.y-1.665),.034);
      else if(b.y<.7)t=vec4(0.);
      diffuseColor.rgb=mix(diffuseColor.rgb,t.rgb,t.a*step(b.y>1.52?.05:0.,b.y>1.52?side:1.)*(b.y>1.52?1.:vest));
      diffuseColor.rgb*=1.-.35*max(band(b.y,1.40,.003),band(b.y,1.005,.003));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.42,.86,max(joint,vest));");
  };
  return m;
}
export function patchMaterial(m, rig, { key = "", baked = false, paint = false, glow = false, tint = false, team = false, wear = false, far = false, detail = false, atmosphere = false, kit = false, testSite = false, coast = false, scan = false, verdant = false, night = false } = {}) {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, rig, m.userData.uniforms ?? {});
    let f = shader.fragmentShader, v = shader.vertexShader;
    f = f.replace("#include <common>", "#include <common>\n" + flashPars + "uniform float uAmbient;" + (m.userData.pars ?? ""));
    const surface = night ? m.name : key;
    const leaf = surface === "foliage", cloth = ["fabric","cloth","tapestry"].includes(surface);
    if (far || atmosphere || wear || night || leaf || cloth || key === "sea" || key === "slush")
      f = "uniform vec3 uSunDir;\n"+f;
    if (!far && (atmosphere || wear)) {
      f = f.replace("#include <color_fragment>", `#include <color_fragment>
          vec3 ray = -vViewPosition * mat3(viewMatrix);
          vec3 place = cameraPosition + ray;`);
    }
    if (far || atmosphere || wear || night) {
      f = mie + (far ? aerial : "") + "\n" + f.replace("#include <fog_fragment>", `
        #ifdef USE_FOG
          vec3 sight=-vViewPosition*mat3(viewMatrix);
          float mu=dot(normalize(sight),uSunDir);
          float smogHt=1.-smoothstep(0.,14.,max(0.,cameraPosition.y+sight.y));
          ${far ? `
            float veil=aerialFog(length(vViewPosition))*(1.+.19*smogHt);
            veil*=smoothstep(35.,80.,length(sight));` : `
            float path=max(0.,length(sight)-35.);
            #ifdef FOG_EXP2
              float veil=1.-exp(-path*fogDensity*(.51+.26*smogHt));
            #else
              float veil=smoothstep(fogNear,fogFar,path);
            #endif
            float smogDst=smoothstep(45.,120.,vFogDepth)*smogHt;
            veil+=(1.-veil)*smogDst*${night ? ".045" : ".13"};`}
          gl_FragColor.rgb=mix(gl_FragColor.rgb,mieHaze(fogColor,mu),min(1.,veil));
        #endif`);
    }
    if (wear && (!kit || key === "asphalt" || key === "roof")) {
      const road = key === "asphalt";
      f = f.replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec2 q=abs(normalize(cross(dFdx(place),dFdy(place))).y)>.6?place.xz:vec2(place.x+place.z,place.y);
        float grain=texture2D(map,q*.063).g;
        float broad=texture2D(map,q*.017+.37).g;
        float avg=max(.025,texture2D(map,vec2(.5),7.).g);
        float mottling=clamp((grain+broad)*.5/avg,0.,2.);
        diffuseColor.rgb*=.72+.28*mottling;
        ${road ? `
          float height=texture2D(map,vMapUv).g/avg;
          float drift=smoothstep(6.6,9.9,abs(q.x)+mottling*.78-height*.33);
          float hollow=sin(q.x*1.18+q.y*.32)*cos(q.y*.93)+.34*sin(q.y*2.4-q.x);
          float damp=mottling*.81+.12*height-.26*hollow;
          float wet=(1.-smoothstep(.265,.513,damp))*(1.-drift);
          float rim=1.-smoothstep(.415,.61,damp);
          vec2 repair=abs(q-vec2(4.6,-5.1));
          diffuseColor.rgb*=1.-.26*(1.-smoothstep(1.08,1.15,max(repair.x,repair.y*.61)+grain));
          float oil=1.-smoothstep(.23,.56,length((q-vec2(-1.,2.5))*vec2(.66,1.1))+grain);
          diffuseColor.rgb*=1.-.53*oil-.22*rim;
          vec2 tracks=abs(vec2(q.x+.14*q.y+2.5,q.x-.17*q.y-2.6));
          float rut=min(abs(tracks.x-1.12),abs(tracks.y-1.12));
          float tread=1.-smoothstep(.10,.175,rut+.051*(height-1.));
          float treads=sin(q.y*91.+rut*33.);
          tread*=.63+(.31*smoothstep(-.3,.26,treads)+.32*sin(rut*134.))*(1.-smoothstep(3.,10.,vFogDepth));
          tread*=smoothstep(.24,1.32,mottling);
          diffuseColor.rgb=mix(diffuseColor.rgb*(1.-wet*.42-tread*.36),vec3(.38,.23,.12)*height,drift*.65);
          roughnessFactor=mix(clamp(.82+.16*(mottling-1.),.72,.92),.105,wet);
          float stripe=1.-smoothstep(.29,.31,abs(fract(q.x*.93)-.5));
          stripe*=1.-smoothstep(1.,1.04,abs(q.y+11.68));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.56,.4)*height,stripe*smoothstep(.22,.98,height)*.78);
          vec2 cover=q-vec2(-5.6,4.1);
          float rad=length(cover);
          vec2 drain=abs(vec2(abs(q.x)-8.83,mod(q.y+3.,8.)-4.));
          if(rad<.52 || max(drain.x*2.,drain.y)<.54){
            float ribs=step(.48,fract(q.y*10.));
            float raised=rad<.52?max(step(.46,rad),ribs*step(.42,fract(q.x*10.))):max(ribs,step(.22,drain.x));
            diffuseColor.rgb=vec3(.025,.023,.021)+raised*vec3(.074,.069,.061);
            roughnessFactor=.55;
          }` : ""}
        `);
      if (!kit && detail && m.normalMap && !granular.has(key)) f = f.replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", `
        mapN.xy += (texture2D(normalMap,vNormalMapUv*3.71).xy-.5)*.73*(1.-smoothstep(2.,11.,vFogDepth));
        mapN.xy *= normalScale${road ? "*(1.-wet*.87)" : ""};`));
    }
    if (key === "asphalt" && detail && wear) f = f.replace("#include <opaque_fragment>", `
      ${testSite ? `
      // Contact falloff under the parked vehicles follows their rotated footprints.
      vec2 bus=mat2(.990,.139,-.139,.990)*(place.xz-vec2(-1.9,-4.));
      vec2 truck=mat2(.985,.174,-.174,.985)*(place.xz-vec2(3.5,5.4));
      float gap=min(length(max(abs(bus)-vec2(1.14,4.85),0.)),length(max(abs(truck)-vec2(1.16,4.),0.)));
      outgoingLight*=.52+.48*smoothstep(0.,.79,gap);
      ` : ""}
      float glance=pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
      outgoingLight=max(vec3(0.),outgoingLight-reflectedLight.indirectSpecular*wet*(.82-.49*glance));
      ${testSite ? `
      float pool=length(vec2(fract(place.x+.5)-.5,abs(place.z-.065*place.x)-3.8));
      outgoingLight+=vec3(.067,.026,.006)*exp(-pool*1.39);` : ""}
      #include <opaque_fragment>`);
    if (!kit && key === "paint" && detail) f = f.replace("#include <common>", "#include <common>\nuniform sampler2D uStone;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        if(vColor.r>.86 && vColor.g>.3 && vColor.b<.06){
          vec3 wp=cameraPosition-vViewPosition*mat3(viewMatrix);
          float wear=texture2D(uStone,vec2(wp.x+wp.z,wp.y)*1.7).r;
          float dirt=1.-smoothstep(.4,1.2,wp.y);
          diffuseColor.rgb*=1.-dirt*(.19+.46*wear);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.09,.067),smoothstep(.62,.77,wear)*(.27+dirt));
        }`);
    if (kit && (key === "glass" || key === "paint")) f = f.replace("#include <opaque_fragment>", `
      if(${key === "glass" ? "true" : "vColor.a<.07"}){
        vec3 reflected=reflect(normalize(ray),normal*mat3(viewMatrix));
        vec2 skyUv=vec2(atan(reflected.z,reflected.x)/6.2831853+.5,(asin(clamp(reflected.y,-1.,1.))/3.14159265+.06)/.56);
        vec3 sky=textureLod(uSky,clamp(skyUv,.002,.998),1.5).rgb;
        float glint=pow(max(0.,dot(uSunDir,reflected)),420.);
        outgoingLight+=mix(vec3(.16,.082,.038),sky*vec3(.65,.83,.91),smoothstep(-.13,.04,reflected.y))*.41+vec3(2.3,1.7,.93)*glint;
      }
      #include <opaque_fragment>`).replace("#include <common>", "#include <common>\nuniform sampler2D uSky;");
    if (m.userData.uniforms?.uTerraces) {
      f="uniform vec3 uTerraces;\nuniform sampler2D uShade;\n"+f.replace("#include <opaque_fragment>", `
        vec3 groundPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
        vec3 shade=texture2D(uShade,groundPoint.xz/uTerraces.xy+.5).rgb;
        float tier=groundPoint.y/uTerraces.z;
        float occlusion=mix(mix(shade.r,shade.g,step(.5,tier)),shade.b,step(1.5,tier));
        float level=1.-smoothstep(.06,.34,abs(tier-floor(tier+.5))*uTerraces.z);
        outgoingLight*=mix(1.,occlusion,level*max(0.,(normal*mat3(viewMatrix)).y));
        #include <opaque_fragment>`);
    }
    if (key === "sea") {
      f=(atmosphere || wear ? "" : mie)+"uniform float uWind; uniform sampler2D uSky;\n"+caustics+
        f.replace("#include <opaque_fragment>",seaSurface(verdant)+"\n#include <opaque_fragment>");
    }
    if (key === "glass") f = f.replace("#include <opaque_fragment>", `
      float fresnel=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      diffuseColor.a=${kit ? ".32" : ".22"}+.54*fresnel;
      outgoingLight+=vec3(.07,.17,.22)*(.4+fresnel);
      #include <opaque_fragment>`);
    if (paint) {
      f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(mod(vColor.a,.5)*2.,.04,1.);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=step(.5,vColor.a);");
    }
    if (glow) f = f.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance=vColor.rgb*vColor.a*uGlow;diffuseColor.rgb=vec3(.02);").replace("#include <common>", "#include <common>\nuniform float uGlow;");
    if (team) f = f.replace("#include <map_fragment>", team);
    if (tint) f = f.replace("#include <map_fragment>", tint);
    const bounce = kit ? `(vec3(.347,.408,.477)
      ${testSite ? `+ vec3(.54,.26,.09)*smoothstep(13.9,15.4,abs(place.x))*(1.-smoothstep(23.,25.,abs(place.x)))
          *(1.-smoothstep(5.7,7.,abs(place.z)))*(1.-smoothstep(5.6,6.1,place.y))` : ""}
      + mix(vec3(.121,.043,.028),vec3(.038,.095,.087),step(0.,place.x))*smoothstep(8.,16.,abs(place.x))
      + vec3(.088,.043,.016)*(1.-smoothstep(.1,1.6,place.y)))` : "vec3(.294,.345,.445)";
    if (baked) f = f.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("iblIrradiance += getIBLIrradiance( geometryNormal );", "")
      .replace("irradiance += lightMapIrradiance;", `irradiance+=lightMapIrradiance+${bounce}*(1.-smoothstep(0.,1.2,lightMapIrradiance.g));`).replace("radiance += iblRadiance;", `radiance+=iblRadiance*clamp(${lum.replace("%", "lightMapTexel.rgb")}*lightMapIntensity*.42,0.,1.);`));
    else f = f.replace("#include <lights_fragment_maps>", THREE.ShaderChunk.lights_fragment_maps.replace("getIBLIrradiance( geometryNormal );", "getIBLIrradiance( geometryNormal )*uAmbient;").replace("radiance += iblRadiance;", "radiance+=iblRadiance*uAmbient;"));
    f = f.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n" + flashLight);
    if (key === "props") f = f.replace("#include <color_fragment>", `#include <color_fragment>
      diffuseColor.rgb+=vec3(.043,.038,.032)*(1.-smoothstep(.0,.16,diffuseColor.g));`);
    if (!kit && key === "print" && detail) f = f.replace("#include <common>", "#include <common>\nuniform sampler2D uStone;")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec2 surface=vec2(place.x+place.z,place.y+place.z*.3);
        float scuff=texture2D(uStone,surface*1.85).r;
        diffuseColor.rgb*=.79+scuff*.72;`);
    if (kit && RELIEF[key]) [v,f] = finishSurface(m, key, v, f, !testSite, scan ? scanOf(key, true) : null);
    if (!kit && detail && granular.has(key)) f=aggregate(f,key,coast,!!m.normalMap,scan ? scanOf(key, false) : null,atmosphere);
    if (kit && !testSite && key==="asphalt" && wear) f=wetPavement(f,true);
    if (key==="road" && detail && m.normalMap && coast) f=wetPavement(f,false);
    if (testSite && ["paint","fabric","glow"].includes(key)) {
      v = "uniform float uWind;\n" + v.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 wp=(modelMatrix*vec4(position,1.)).xyz;
        vec3 delta=vec3(0.);
        if(wp.y>7.68){
          vec2 rotor=wp.xz-sign(wp.x)*vec2(19.5,3.5);
          float a=uWind*1.78;
          mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
          delta.xz=spin*rotor-rotor;
          vNormal=normalMatrix*vec3((spin*normal.xz).x,normal.y,(spin*normal.xz).y);
        }else if(abs(wp.x)<14.1 && abs(abs(wp.z-wp.x*.065)-3.8)<.12 && wp.y>4.){
          float drop=4.85+1.49*pow(abs(wp.x/14.),2.)-wp.y;
          delta.z=sin(uWind*1.5+wp.x*.65)*(.048+drop*.14)*(1.-abs(wp.x)/14.);
        }
        transformed+=delta/length(modelMatrix[0].xyz);`);
    }
    shader.fragmentShader = f; shader.vertexShader = v; m.userData.after?.(shader);
    if (leaf || cloth) shader.fragmentShader = translucent(shader.fragmentShader,leaf,night);
    if (glow || (night && surface === "glow")) {
      shader.vertexShader = "attribute vec2 lens; varying vec2 vLens;\n"+shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLens=lens;");
      shader.fragmentShader = "varying vec2 vLens;\n"+incandescent+shader.fragmentShader
        .replace("#include <opaque_fragment>", `
          float facing=abs(dot(normal,normalize(vViewPosition)));
          float edge=max(abs(vLens.x),abs(vLens.y));
          float lensCore=1.-smoothstep(.15,1.,edge);
          outgoingLight=hotCore(outgoingLight,(.41+.59*facing)*(.64+.36*lensCore));
          #include <opaque_fragment>`);
    }
  };
  const variant = [night,verdant,coast,baked,paint,glow,wear,far,detail,atmosphere,kit,testSite].map(Number).join("");
  const program = "bz:" + key + ":" + variant + (scan ? "-scan" : "") +
    (tint ? "-tint:"+tint : "") + (team ? "-team:"+team : "");
  // Texture resolution can change on a rematch. Only presence affects GLSL.
  m.customProgramCacheKey = () => program + (m.normalMap ? "-normal" : "") +
    (m.userData.uniforms?.uTerraces ? "-tiers" : "") + (m.userData.after === desertTracks ? "-tracks" :
      m.userData.after === fountainSurface ? "-fountain" : m.userData.after ? m.userData.after.key ?? "-after" : "");
  return m;
}

// Swell carries a distance field in red, short waves in green and billows
// in blue. The island, steam and beacon share the existing flag clock.
function islandEffects(group, owned, wind, swell) {
  const uniforms = { clock: wind, swell: { value: swell } };
  function add(name, geometry, vertexShader, fragmentShader) {
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader, transparent:true, depthWrite:false,
      side:THREE.DoubleSide, forceSinglePass:true,
    });
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name=name; mesh.frustumCulled=false; group.add(mesh); owned.push(mesh);
    return mesh;
  }
  const vents = [[-91,29,-9,1],[-82,23,8,1],[-32,9.77,65,.48]];
  const steam = vents.map(([x,y,z,size]) => {
    const g = new THREE.PlaneGeometry(1,1,1,6);
    const origin = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*4),4);
    for (let i=0; i<origin.count; i++) origin.setXYZW(i,x,y,z,size);
    return g.setAttribute("vent",origin);
  });
  add("Stack plumes", mergeGeometries(steam), /* glsl */`
    attribute vec4 vent; varying vec2 v; varying float scale,seed;
    void main(){
      v=uv; scale=vent.w; seed=vent.x*.15;
      vec3 right=normalize(vec3(viewMatrix[0][0],.0001,viewMatrix[2][0]));
      vec3 p=vent.xyz+scale*(vec3(11.*v.y*v.y,26.*v.y,-4.*v.y)+right*position.x*24.);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`, /* glsl */`
    varying vec2 v; varying float scale,seed;
    uniform sampler2D swell; uniform float clock;
    void main(){
      vec2 q=vec2(v.x+seed,v.y-clock*.146);
      float n=texture2D(swell,q*.37).b;
      float f=texture2D(swell,q*.61+vec2(.03,-.024)*clock).b;
      float drift=(n-.5)*(.04+.36*v.y);
      float width=.082+.34*v.y;
      float edge=abs(v.x-.5+drift)/width;
      float density=1.-smoothstep(.32,1.2,edge+.66*v.y-.74*(f-.5));
      float alpha=density*(1.-smoothstep(.12,1.,v.y))*(.29+.67*n);
      vec3 hot=scale>.7?vec3(.018,2.6,1.02):vec3(1.1,.87,.78);
      gl_FragColor=vec4(mix(hot,vec3(.53,.81,.96),smoothstep(.03,.64,v.y)),alpha);
    }`);
  steam.forEach(g=>g.dispose());
  const arcs=[];
  for(let i=0;i<3;i++) {
    arcs.push(new THREE.TorusGeometry(6,.19,6,24,1.71).rotateZ(i*2.0944));
    arcs.push(new THREE.TorusGeometry(4.92,.082,5,24,1.02).rotateZ(i*2.0944+.59));
  }
  const beacon=add("Comms beacon",mergeGeometries(arcs), /* glsl */`
    uniform float clock;
    varying vec3 viewNormal,eye;
    void main(){
      float a=clock*1.8;
      vec2 p=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;
      vec2 n=mat2(cos(a),sin(a),-sin(a),cos(a))*normal.xy;
      viewNormal=normalMatrix*vec3(n.x,normal.z,n.y);
      vec4 point=modelViewMatrix*vec4(p.x,position.z,p.y,1.);
      eye=-point.xyz;
      gl_Position=projectionMatrix*point;
    }`, incandescent+`
      varying vec3 viewNormal,eye;
      void main(){
        float face=abs(dot(normalize(viewNormal),normalize(eye)));
        gl_FragColor=vec4(hotCore(vec3(.06,4.8,6.),face),.9);
      }`);
  arcs.forEach(g=>g.dispose());
  beacon.position.set(-55,42,-42);
  beacon.material.blending=THREE.AdditiveBlending;
}

// Two crossing wave fields. The gap between the strongest two wave fronts
// vanishes along a caustic. Filter that narrow line in screen space and stop
// evaluating the interference once a cell is smaller than a few pixels.
const caustics = /* glsl */`
  float lightThread(vec2 q,float phase,float width){
    q+=.84*sin(q.yx*vec2(.73,.54)+phase);
    vec3 waves=sin(vec3(q.x,q.y,dot(q,vec2(.76,-.88)))+vec3(phase,-phase,.73*phase));
    vec2 pair=vec2(max(waves.x,waves.y),min(waves.x,waves.y));
    float gap=abs(pair.x-max(pair.y,waves.z));
    return (1.-smoothstep(.0,.11+width,gap))*.11/(.11+width);
  }
  float waterCaustics(vec2 bed,float shallow,float fresnel){
    vec2 pixel=fwidth(bed);
    float width=max(pixel.x,pixel.y)*2.8;
    float transmission=shallow*(1.-fresnel)*(1.-smoothstep(.14,.56,width));
    if(transmission<.002) return 0.;
    vec2 drift=uWind*vec2(.32,-.23);
    float a=lightThread(bed*4.1+drift,uWind*.47,width);
    float b=lightThread(mat2(4.2,3.6,-3.6,4.2)*bed-drift,-uWind*.36,width*1.35);
    return transmission*(.66*a+.42*b+a*b);
  }
`;

// The day maps have a bare sea quad. Measure depth from the actual edges
// of the dock, finger piers and wooded western bank instead of the camera.
function seaSurface(verdant) {
  return /* glsl */`
    vec3 waveRay=-vViewPosition*mat3(viewMatrix);
    vec2 coast=(cameraPosition+waveRay).xz;
    float rangeSea=length(waveRay);
    vec2 swell=sin(coast.yx*vec2(.42,.59)+coast*vec2(.19,-.36)-uWind*.48);
    vec2 waves=sin(coast*vec2(.8,2.5)+coast.yx*vec2(-.73,.45)+2.3*swell+uWind*.8);
    waves+=sin(coast.yx*vec2(5.2,3.1)+coast*2.3+waves-uWind*1.1)*.46;
    waves+=sin(coast*vec2(17.,11.)+waves*2.+uWind*1.7)*.32*(1.-smoothstep(8.,36.,rangeSea));
    waves*=1.-smoothstep(24.,100.,rangeSea);
    vec3 surf=normalize(vec3(.055*waves.x,1.,.041*waves.y));
    vec3 reflection=reflect(normalize(waveRay),surf);
    float latitude=asin(clamp(abs(reflection.y),0.,1.))/3.14159265;
    vec2 uvSea=vec2(atan(reflection.z,reflection.x)/6.2831853+.5,${verdant ? "latitude*2." : ".5+latitude"});
    float sheen=pow(1.-clamp(abs(dot(surf,normalize(waveRay))),0.,1.),4.);
    vec3 blue=textureLod(uSky,uvSea,.55+1.6*smoothstep(.015,.15,length(fwidth(reflection)))).rgb;
    ${verdant ? `
      float pier=min(min(abs(coast.x+75.),abs(coast.x-38.)),min(abs(coast.x-94.),abs(coast.x-162.)));
      float jetty=length(max(vec2(pier-11.,abs(coast.y-213.)-16.5),0.));
      float dock=length(max(abs(coast-vec2(50.,155.))-vec2(155.,45.),0.));
      float bank=abs(coast.x+clamp(128.+(coast.y-207.)*.78,103.,157.));
      float shore=min(min(jetty,dock),max(bank,abs(coast.y-222.5)-21.5))*.05;` : `
      float shore=length(max(abs(coast)-vec2(56.,37.),0.))*.047;`}
    float shallow=1.-smoothstep(0.,.42,shore);
    float web=waterCaustics(coast+waves*.048,shallow,sheen);
    float glint=pow(clamp(dot(reflection,uSunDir),0.,1.),380.);
    #ifdef USE_FOG
      blue=mix(blue,mieHaze(fogColor,dot(reflection,uSunDir)),.74*(1.-smoothstep(.0,.11,abs(reflection.y))));
    #endif
    vec3 bed=outgoingLight*.32+vec3(.003,.073,.112)+vec3(.013,.119,.095)*shallow;
    bed+=vec3(.42,.83,.65)*web+vec3(.55,.36,.12)*web*web;
    outgoingLight=mix(bed,blue,.12+.81*sheen)+vec3(3.7,2.51,1.27)*glint;
  `;
}

// Neo Rebirth packs a shoreline distance and both wave bands in one texture.
// Reflect the cool sky gradient and streaks of city light without another probe.
const oceanSurface = /* glsl */`
  vec2 shoreUV=clamp(.5+p.xz*(1.65/512.),.006,.994);
  vec2 drift=vec2(.009,-.013)*uWind;
  vec2 wave=texture2D(map,p.xz*vec2(.006,.012)+drift).gb-.5;
  vec2 small=texture2D(map,p.zx*vec2(.031,.014)-drift*1.31).gb-.5;
  vec2 slope=wave+small*.56;
  vec3 n=normalize(vec3(slope.x*.32,1.,slope.y*.54));
  vec3 eye=normalize(cameraPosition-p);
  vec3 ray=reflect(-eye,n);
  float fresnel=pow(1.-clamp(dot(eye,n),0.,1.),3.);
  float streak=max(0.,dot(ray,normalize(vec3(.33,.37,-.87))));
  float sun=pow(max(0.,dot(ray,uSunDir)),215.);
  float dist=texture2D(map,shoreUV).r;
  float shore=dist+.059*slope.x+.029*sin(p.z*1.6+uWind);
  float surf=1.-smoothstep(.0,.29,shore);
  float foam=pow(.5+.5*sin(shore*68.-uWind*2.54),3.)*max(0.,.56+small.x*2.);
  float web=waterCaustics(p.xz+slope*.18,1.-smoothstep(0.,.42,shore),fresnel);
  vec3 water=mix(vec3(.003,.024,.068),vec3(.008,.14,.24),clamp(.46+wave.y*1.82,0.,1.));
  water+=vec3(.018,.76,.65)*web+vec3(.01,.53,.41)*surf*(.2+foam);
  vec3 sky=mix(vec3(.15,.31,.59),vec3(.034,.066,.2),smoothstep(0.,.4,abs(ray.y)));
  // Project the 123 tower bays on the circular seawall into the wave normal.
  vec2 heading=ray.xz/max(.001,length(ray.xz));
  float along=dot(p.xz,heading);
  vec2 wall=p.xz+heading*(sqrt(max(0.,along*along+78400.-dot(p.xz,p.xz)))-along);
  float bay=atan(wall.x,wall.y)*19.57606;
  float pierLight=pow(max(0.,cos(6.283185*bay)),6.)*exp(-11.*abs(ray.y-.062));
  sky+=vec3(.26,.68,1.1)*pierLight*(1.-smoothstep(.18,.83,fwidth(bay)));
  water=mix(water,sky,.82*fresnel)+vec3(.56,.82,1.)*(.36*pow(streak,72.)+2.*pow(streak,520.)+sun*2.5);
  outgoingLight=mix(water,vec3(.096,.19,.32),.82*smoothstep(140.,480.,length(vViewPosition)));
`;

// Neon Quay and Chrome Helix share one atlas for contact shadows, mirror
// projections and eight slices of baked local lighting. See District.bake.
const districtLighting = /* glsl */`
  vec3 lightSlice(vec2 uv,float layer){
    vec2 tile=vec2(mod(layer,4.),floor(layer*.25)+2.);
    return textureLod(uField,(tile+clamp(uv,.003,.997))*.25,0.).rgb;
  }
  vec3 bounce(vec3 p){
    vec2 uv=p.xz/uSpan+.5;
    float level=clamp(p.y*.8,0.,7.);
    vec3 energy=mix(lightSlice(uv,floor(level)),lightSlice(uv,ceil(level)),fract(level));
    vec2 edge=abs(uv-.5);
    return energy*energy*(1.-smoothstep(.49,.53,max(edge.x,edge.y)))*(1.-smoothstep(9.,14.,p.y));
  }
  vec3 lightImage(vec2 uv){
    return textureLod(uField,vec2(uv.x,clamp(uv.y,.002,.998)*.5),0.).rgb;
  }
`;

// The night packs include a separate skyline and a light field in map XZ.
// Project the view ray through two heights of that field for wet highlights.
// No scene copy, extra render pass or per-lamp light loop is needed.
function nightMaterial(m, rig, uniforms, art, manifest) {
  const island = manifest.id === "neorebirth";
  const detailed = !!uniforms.uRelief.value;
  const name = m.name, glass = name === "rainGlass", hologram = name === "hologram";
  if (glass || hologram) {
    m.depthWrite = false;
    m.forceSinglePass = true;
    if (hologram) m.blending = THREE.AdditiveBlending;
  }
  m.userData.uniforms = { ...uniforms, uField:{value:art.shade}, uSpan:{value:new THREE.Vector2(...manifest.size)} };
  if (name === "wet") m.normalScale.setScalar(.59);
  if (manifest.id === "neonquay" && (name === "wet" || name === "visor"))
    m.userData.uniforms.uSigns = {value:art.props.getObjectByName("billboard").material.map};
  if ((detailed && name === "wet") || name === "visor" || name === "harbour" || glass || (island && name === "glow")) m.userData.uniforms.uFacade = {value:art.props.getObjectByName("tower").material.map};
  patchMaterial(m, rig, { key: manifest.id + "-" + name, night:true, detail:detailed, scan:detailed && name === "wet" });
  m.userData.after = shader => {
    if (detailed && (name==="wet" || name==="alloy")) shader.fragmentShader=aggregate(shader.fragmentShader,name,false,!!m.normalMap,scanOf(name,false));
    if (name==="wet" && !detailed) shader.fragmentShader=shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
        float wetPatch=1.-smoothstep(.18,.53,roughnessFactor);
        roughnessFactor=mix(clamp(.71+.23*roughnessFactor,.72,.92),.105,wetPatch);`);
    if (island && name==="towerTransit") {
      shader.vertexShader="uniform float uWind;\n"+shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        transformed.x+=(mod(uWind*24.+280.,560.)-280.)/length(modelMatrix[0].xyz);`);
    }
    const finish = {
      towerTransit: "outgoingLight=diffuseColor.rgb*(.31+vColor.a*3.84);",
      ocean: oceanSurface,
      glow: island ? `
        float light=vColor.a*(4.6+.25*sin(p.x*.11+uWind*2.));
        vec2 cell=vec2((p.x+p.z)*.008,-p.y*.015);
        vec3 offices=texture2D(uFacade,cell).rgb;
        outgoingLight=vColor.rgb*light*mix(vec3(.64)+offices*1.52,vec3(1.),smoothstep(.32,.47,vColor.a));` : `
        // Give recessed lamps enough HDR headroom for the bloom threshold.
        // The projection helix is lit independently of the lamp housings.
        float filament=${manifest.id === "chromehelix" ? "smoothstep(2.58,2.8,length(p.xz))" : "1."};
        outgoingLight=vColor.rgb*vColor.a*mix(7.,16.,filament);`,
      towerLights: "outgoingLight=vColor.rgb*vColor.a*2.7;",
      towerTrim: "outgoingLight=diffuseColor.rgb*.12+vec3(.002,.004,.011);",
      towerCliffs: `
        vec3 rock=diffuseColor.rgb*(.56+1.75*max(0.,dot(normal*mat3(viewMatrix),vec3(.62,.68,-.37))));
        outgoingLight=rock+mix(vec3(.046,.087,.17),vec3(.012,.018,.06),smoothstep(-6.,61.,p.y));`,
      tower: `
        float mist=smoothstep(28.,128.,length(vViewPosition))*.23+.16*(1.-smoothstep(-4.,32.,p.y));
        vec3 haze=mix(vec3(.023,.082,.142),vec3(.092,.047,.16),.5+.5*sin(p.x*.04+p.z*.024));
        float floorLine=p.y*.292;
        float sill=1.-smoothstep(.025,.072+fwidth(floorLine)*.42,abs(fract(floorLine)-.5));
        float face=1.-abs((normal*mat3(viewMatrix)).y);
        vec3 facade=diffuseColor.rgb*(2.48-.91*sill*face)+vec3(.004,.008,.026);
        facade+=face*sill*vec3(.012,.025,.047);
        ${island ? "" : `
        // Stagger occupied floors and light temperatures by building bay.
        vec2 bay=floor(vec2((p.x+p.z)*.31,p.y*.31));
        float room=fract(52.982*fract(dot(bay,vec2(.06711,.00584))));
        vec3 tint=mix(vec3(.65,.84,1.2),vec3(1.32,.94,.63),room);
        facade*=mix(vec3(.76),tint*1.85,smoothstep(.04,.28,diffuseColor.g));
        facade+=pow(max(0.,diffuseColor.g),2.)*tint*1.32;
        haze=mix(vec3(.027,.071,.139),vec3(.14,.083,.11),smoothstep(.1,.95,sin(.031*p.z+.046*p.x)));
        mist+=.18*(1.-smoothstep(0.,33.,p.y));`}
        outgoingLight=mix(facade,mieHaze(haze,dot(normalize(p-cameraPosition),uSunDir)),mist);`,
      billboard: island ? "outgoingLight=diffuseColor.rgb*(.15+vColor.a*(3.7+.28*sin(uWind*2.2)));" : "outgoingLight=diffuseColor.rgb*(.15+vColor.a*4.2);",
      tapestry: island ? null : "outgoingLight=diffuseColor.rgb*2.58;",
      harbour: `
        // Mirror the same equirectangular waterfront as the sky dome.
        // Two drifting scales of the existing relief break up distant lamps.
        vec2 drift=uWind*vec2(.011,-.019);
        vec2 slope=${detailed ? `
          texture2D(uRelief,p.xz*vec2(.063,.18)+drift,.84).rg-.5
          +.49*(texture2D(uRelief,p.zx*vec2(.51,.24)-drift*1.3,1.15).gr-.5)` :
          "vec2(sin(p.x*3.4+p.z+uWind),cos(p.z*6.3-p.x*2.1-uWind))*.32"};
        vec3 eye=normalize(cameraPosition-p);
        vec3 surface=normalize(vec3(slope.x*.107,1.,slope.y*.24));
        vec3 ray=reflect(-eye,surface);
        float fresnel=pow(1.-clamp(dot(eye,surface),0.,1.),4.);
        vec2 sphere=vec2(atan(ray.z,ray.x)/6.2831853+.5,asin(clamp(abs(ray.y),0.,1.))/3.14159265+.5);
        float blur=smoothstep(.016,.113,length(fwidth(ray)));
        vec3 city=textureLod(uSky,sphere-vec2(0.,.054),.35+1.6*blur).rgb;
        vec2 quay=vec2(atan(ray.z,ray.x)*.159155+.5,ray.y);
        city+=textureLod(uFacade,quay*vec2(15.,3.),.92+2.*blur).rgb*.84;
        // Elongate the warm pier lights along the wavelets.
        float farBank=(83.-p.z)/max(.01,ray.z);
        float quayX=p.x+ray.x*farBank;
        float lamps=pow(max(0.,cos(quayX*1.0472)),12.)*exp(-14.*abs(ray.y-.041));
        float bank=min(p.z-34.,83.-p.z);
        vec2 pier=abs(vec2(abs(p.x)-22.,p.z-41.))-vec2(7.5,2.3);
        float shallow=1.-smoothstep(.0,9.,min(bank,length(max(pier,0.))));
        float web=waterCaustics(p.xz+slope*.075,shallow,fresnel);
        outgoingLight=vec3(.002,.014,.026)+vec3(.009,.245,.218)*web+city*(.22+.73*fresnel);
        outgoingLight+=vec3(.82,.35,.082)*lamps*smoothstep(.12,.5,ray.z)*(1.-smoothstep(.4,3.,fwidth(quayX)));`,
      visor: `
        vec3 mirror=reflect(normalize(p-cameraPosition),normal*mat3(viewMatrix));
        vec2 pane=vec2(atan(mirror.x,mirror.z),-mirror.y)*.044+p.xy*.00038;
        vec3 windows=texture2D(uFacade,pane).rgb;
        float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight=outgoingLight*.37+windows*vec3(.22,.42,.62)+rim*vec3(.07,.16,.25);
        ${island ? "" : `
          vec2 street=vec2(atan(mirror.z,mirror.x)*.159155+.5,.5+abs(mirror.y)*.19);
          outgoingLight=outgoingLight*.44+textureLod(uSky,street,1.4).rgb*(.15+.47*rim);
          // Glazing on the shop fronts reflects the lamp rail and reveals
          // lit stock behind the glass. Parallax follows the eye, so racks
          // and the outer mullions separate when moving down the street.
          vec3 spill=bounce(p);
          outgoingLight+=spill*vec3(.085,.134,.18);
          if(abs(abs(p.z)-6.96)<.055 && p.y<2.79){
            vec3 sight=normalize(p-cameraPosition);
            vec2 back=p.xy+sight.xy*(1.27/max(.22,abs(sight.z)));
            vec2 rack=fract(back*vec2(.29,-.59));
            vec2 tile=vec2(.5,.625)+vec2(.496,.121)*rack+.002;
            vec3 stock=textureLod(uSigns,tile,1.).rgb;
            float slat=smoothstep(.34,.38,abs(rack.y-.5));
            vec3 cellar=stock*vec3(.52,.85,1.24)+spill*(.092+.45*slat);
            outgoingLight+=cellar*(1.-rim)*.71;
            vec2 rail=vec2(p.x+mirror.x*1.65,p.y+mirror.y*1.65);
            float fixture=abs(fract(rail.x*.19)-.5);
            outgoingLight+=vec3(.63,.35,.13)*exp(-36.*abs(rail.y-2.61))*smoothstep(.21,.24,fixture);
          }`}`,
      hologram: `
        float scan=.5+.5*sin(p.y*112.-uWind*3.);
        float pulse=pow(max(0.,cos(p.y*2.-uWind*1.8)),18.);
        outgoingLight=vColor.rgb*(.5+scan*.8+1.5*pulse);
        diffuseColor.a=.19+.18*scan+.14*pulse;
        ${island ? "" : `
        // A slowly revolving reticle and calibration marks on the emitter.
        float sector=(atan(p.z,p.x)+uWind*.19)*7.63944;
        float marks=1.-smoothstep(.05,.12+fwidth(sector),abs(fract(sector)-.5));
        float band=abs(fract((p.y+.18)*.25)-.5);
        float tick=marks*(1.-smoothstep(.022,.023+fwidth(band),band));
        float shaft=pow(abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight*=.68+.39*shaft+.52*smoothstep(8.,12.,p.y);
        outgoingLight+=vec3(.29,.74,1.)*tick*2.;
        diffuseColor.a*=.65+.43*shaft+tick;`}`,
      rainGlass: `
        vec2 uv=vec2((p.x+p.z)*117.,p.y*1.2);
        float seed=fract(sin(floor(uv.x)*73.1)*734.6);
        float streak=step(.91,seed)*pow(max(0.,sin(uv.y+seed*56.)),8.);
        vec3 ray=reflect(normalize(p-cameraPosition),normal*mat3(viewMatrix));
        vec2 pane=vec2(atan(ray.x,ray.z)*.19,-ray.y*.31+streak*.005);
        float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        vec3 windows=textureLod(uFacade,pane,.96).rgb;
        outgoingLight=vec3(.014,.043,.067)+windows*(.64+rim)+streak*.13+bounce(p)*.35;
        diffuseColor.a=.15+.36*rim+.18*streak;`,
    }[name] ?? `
      vec2 uv=p.xz/uSpan+.5;
      ${island ? "outgoingLight+=texture2D(uField,uv).rgb*(.095+diffuseColor.rgb*.54);" : `
      vec3 incident=bounce(p);
      float lift=1.-smoothstep(1.,9.,p.y);
      outgoingLight+=incident*(.021+diffuseColor.rgb*2.56);
      ${detailed && name === "trim" ? `
        // Break up the specular lobe on chipped railings and window frames.
        vec3 axis=abs(normal*mat3(viewMatrix));
        vec2 metres=axis.y>.72?p.xz:vec2(axis.z>axis.x?p.x:p.z,p.y);
        vec4 wear=texture2D(uRelief,metres*vec2(.54,1.64));
        outgoingLight*=.55+.49*wear.r+.24*wear.g;
        outgoingLight+=max(0.,wear.b-.57)*vec3(.08,.1,.11);` : ""}
      outgoingLight+=diffuseColor.rgb*vec3(.052,.109,.187)*(.8+.4*lift);
      ${name === "props" ? "outgoingLight+=totalEmissiveRadiance*1.25;" : ""}
      ${manifest.id === "chromehelix" ? `
        float arc=1.-smoothstep(2.3,14.,length(p.xz));
        outgoingLight+=vec3(.045,.51,.72)*arc*(diffuseColor.rgb*1.46+.028);` : ""}
      `}
      ${name === "wet" ? `
        float pool=${detailed ? "puddle" : "wetPatch*max(0.,(normal*mat3(viewMatrix)).y)"};
        vec3 wn=filmNormal(normal*mat3(viewMatrix),p.xz,pool);
        vec3 ray=reflect(normalize(p-cameraPosition),wn);
        vec2 delta=ray.xz/(max(.17,ray.y)*uSpan);
        float blur=smoothstep(.009,.084,length(fwidth(ray)));
        float grazing=pow(1.-clamp(dot(wn,normalize(cameraPosition-p)),0.,1.),4.);
        ${island ? `
        vec3 reflected=texture2D(uField,uv+delta*2.95).rgb
                     +texture2D(uField,uv+delta*.82).rgb*.48;` : `
        vec3 reflected=lightImage(uv+delta*2.95)*1.57+lightImage(uv+delta*.82)*.81;
        reflected+=incident*.38;`}
        // Mirror the storefront atlas at its two actual facade planes. The
        // core instead intersects the reflected ray with its projection tube.
        ${manifest.id === "neonquay" ? `
        if(abs(p.z)<7. && abs(p.y)<.09 && abs(ray.z)>.001){
          float side=sign(ray.z);
          vec3 wall=p+ray*((6.96*side-p.z)/ray.z);
          float x=wall.x-sign(wall.x)*(abs(wall.x)<16.5?8.:25.);
          vec2 local=vec2(-side*x/5.35,(3.695-wall.y)/1.31);
          if(max(abs(local.x),abs(local.y))<.5){
            float id=mod(step(-16.5,wall.x)+step(0.,wall.x)+step(16.5,wall.x)+step(0.,side),4.);
            vec2 tile=vec2(mod(id,2.)*.5,floor(id/2.)*.25);
            reflected+=textureLod(uSigns,tile+(local+.5)*vec2(.5,.125),.75+blur*2.).rgb
              *lightImage(vec2(wall.x,side*7.)/uSpan+.5)*3.26;
          }
        }` : island ? "" : `
        if(length(p.xz)<12. && p.y<.1){
          float d=dot(ray.xz,ray.xz), b=dot(ray.xz,p.xz);
          float hit=b*b-d*(dot(p.xz,p.xz)-4.8);
          if(hit>0. && b<0.){
            vec3 tube=p+ray*((-b-sqrt(hit))/max(.001,d));
            float phase=atan(tube.z,tube.x)-tube.y*1.017;
            float band=pow(max(0.,cos(3.*phase)),15.);
            reflected+=vec3(.006,.41,.52)+band*mix(vec3(.01,1.,1.),vec3(1.,.46,.04),step(.5,cos(phase-2.094)));
          }
        }`}
        ${detailed ? `
        // A rough reflection cone keeps subpixel window bands from flickering.
        vec2 pane=vec2(atan(ray.x,ray.z)*.145,-ray.y*.32)+p.xz*.00073;
        vec3 city=textureLod(uFacade,pane,.55+roughnessFactor*3.1+2.*blur).rgb;
        reflected+=city*${island ? "vec3(.47,.71,1.1)" : "vec3(.98,1.5,2.4)"}*grazing;` : ""}
        outgoingLight+=reflected*pool*(.46+.81*grazing)*max(0.,wn.y);

        float upper=step(2.,p.y);
        float occlusion=texture2D(uField,vec2(uv.x,(uv.y+upper)*.5)).a;
        outgoingLight*=mix(.17+.83*occlusion,1.,smoothstep(0.,.14,abs(p.y-upper*3.6)));` : ""}
    `;
    const reflections = name === "harbour" || (!island && name === "visor");
    const relief = detailed && (name === "harbour" || (!island && name === "trim"));
    shader.fragmentShader = (reflections ? "uniform sampler2D uSky;\n" : "") + (relief ? "uniform sampler2D uRelief;\n" : "") +
      "uniform sampler2D uField,uSigns,uFacade; uniform vec2 uSpan; uniform float uWind;\n" +
      (name === "harbour" || name === "ocean" ? caustics : name === "wet" ? rainFilm : "") +
      (island ? "" : districtLighting) + shader.fragmentShader.replace("#include <opaque_fragment>", `
        vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
        ${finish}
        ${island && name.startsWith("tower") ? `
          float distanceFog=smoothstep(115.,490.,length(vViewPosition));
          outgoingLight=mix(outgoingLight,vec3(.094,.145,.273),distanceFog*.69);` : ""}
        // Height-attenuated urban smog: concentrated at street level, fades above 12 m.
        {float smogDist=length(vViewPosition);
        float smogHeight=1.-smoothstep(0.,12.,max(0.,p.y));
        float smogFade=smoothstep(35.,90.,smogDist)*smogHeight;
        vec3 smogColor=mix(vec3(.04,.035,.07),vec3(.07,.045,.03),smoothstep(0.,8.,p.y));
        outgoingLight=mix(outgoingLight,smogColor,smogFade*.38);}
        #include <opaque_fragment>`);
  };
}

// The standalone HTML uses collider geometry and has no downloadable art.
// Keep the street lighting, skyline and the walk-through core.
function nightBlocks(manifest, group, owned, rig, wind) {
  const material = patchMaterial(new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.31, metalness:.24,
  }), rig, {key:"nightBlocks" + manifest.id});
  material.userData.after = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
      vec3 accent=mix(vec3(.01,.75,1.),vec3(1.,.41,.055),step(0.,p.z));
      float side=1.-abs((normal*mat3(viewMatrix)).y);
      float strip=step(.965,fract((p.y-.04)/1.1))*side;
      float pool=pow(.5+.5*sin(p.x*.56+sin(p.z*.74)),5.);
      ${manifest.id === "neorebirth" ? "outgoingLight+=accent*(strip*1.92+.06+pool*.18*(1.-side));" : `
      float lamp=step(.88,fract((p.x+p.z)*.17))*strip;
      outgoingLight=outgoingLight*.61+vec3(1.,.52,.2)*(lamp*1.38+.11*pool*(1.-side));`}
      #include <opaque_fragment>`);
  };
  const blocks = new THREE.Mesh(blockGeometry(manifest), material);
  blocks.castShadow = blocks.receiveShadow = true;
  group.add(blocks); owned.push(blocks);
  if (manifest.id === "neorebirth") {
    // The standalone HTML has no streamed textures. Keep the water below
    // the vertical quays and share the same wind clock as the rooftop flags.
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800,1800).rotateX(-Math.PI/2),
      new THREE.ShaderMaterial({
        uniforms:{clock:wind},
        vertexShader:`varying vec2 pos;
          void main(){pos=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 pos;uniform float clock;
          void main(){
            vec2 q=pos*.44;
            float wave=sin(q.y+sin(q.x-clock)+clock)+.5*cos(2.3*q.x+3.2*q.y-clock);
            float foam=smoothstep(1.24,1.5,wave);
            gl_FragColor=vec4(vec3(.01,.1,.21)+vec3(.02,.31,.43)*(.13*wave+.5*foam),1.);
          }`,
      }));
    sea.position.y=-3; sea.renderOrder=8;
    group.add(sea); owned.push(sea);
  }
  if (manifest.id === "chromehelix") for (const sign of [-1,1]) {
    const points = Array.from({length:96}, (_,i) => new THREE.Vector3(
      sign*2.19*Math.cos(i*.138), .04+i*.136, sign*2.19*Math.sin(i*.138)));
    const helix = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),96,.09,6),
      new THREE.MeshBasicMaterial({color:sign<0 ? new THREE.Color(.01,3,4) : new THREE.Color(4,1.5,.03)}));
    group.add(helix); owned.push(helix);
  }
}

// The three street and regional arenas use full-sphere latitude/longitude plates.
function skyDome(map, sunDir, manifest, clouds) {
  const u = { clouds: {value: clouds}, map: { value: map }, sun: { value: sunDir }, haze: { value: new THREE.Color(...manifest.haze.color) }, on: { value: map ? 1 : 0 }, top: { value: new THREE.Color(...(manifest.sky?.top ?? [.14, .30, .62])) }, disc: { value: 1 } };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: u,
    vertexShader: "varying vec3 d;void main(){d=normalize((modelMatrix*vec4(position,0.)).xyz);vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(d*10.,1.);gl_Position=p.xyww;}",
    fragmentShader: /* glsl */`${mie}${map && manifest.id==="spiredistrict" ? recession+dusk : ""}uniform sampler2D map,clouds;uniform vec3 sun,haze,top;uniform float on,disc;varying vec3 d;
      void main(){vec3 n=normalize(d);float h=n.y;vec3 c;
        ${map && (manifest.landscape || manifest.sky?.hemisphere) ? `
          vec2 uv=vec2(atan(n.z,n.x)/6.2831853+.5,asin(clamp(h,0.,1.))*.63661977);
          c=textureLod(map,uv,0.).rgb;
          float alignment=max(0.,dot(n,sun));
          c+=vec3(1.,.61,.32)*(pow(alignment,68.)*.31+pow(alignment,1920.)*1.8)*disc;
          c=mix(mieHaze(haze,dot(n,sun)),c,smoothstep(-.035,.135,h));
          ${VISTAS[manifest.id] ? `
          // Ground air under the ridges, not a bright void between their feet.
          c=mix(c,mieHaze(vec3(${VISTAS[manifest.id].mist}),dot(n,sun))*vec3(.56,.52,.5),1.-smoothstep(-.06,.005,h));` : ""}
          gl_FragColor=vec4(c,1.);return;` : ""}
        ${manifest.night ? `
          vec2 sphere=vec2(atan(n.z,n.x)/6.2831853+.5,asin(clamp(h,-1.,1.))/3.14159265+.5);
          ${map ? "c=textureLod(map,sphere,0.).rgb;" : `
          c=mix(haze,top,smoothstep(0.,.72,h));
          float b=sphere.x*64.;
          float roof=.12+.42*fract(sin(floor(b)*17.)*314.15);
          if(h<roof && fract(b)>.034){
            vec2 cell=vec2(b*8.,h*57.);
            float lit=step(.76,fract(sin(dot(floor(cell),vec2(3.27,7.1)))*732.));
            vec2 pane=step(vec2(.21,.38),fract(cell));
            c=vec3(.014,.025,.061)+vec3(.29,.59,.92)*lit*pane.x*pane.y;
            if(h>roof-.004)c=vec3(.18,.77,1.);
          }`}
          gl_FragColor=vec4(c,1.);return;` : ""}
        ${map && manifest.id==="spiredistrict" ? `
          vec2 sphere=vec2(atan(n.z,n.x)/6.2831853+.5,asin(clamp(h,-1.,1.))/3.14159265+.5);
          float mu=dot(n,sun),lift=max(h,0.);
          c=textureLod(map,sphere,0.).rgb;
          c*=mix(vec3(.66,.74,1.),vec3(1.06,.75,.43),smoothstep(.12,.94,mu));
          // The optical path shortens smoothly with altitude: no edge to band.
          c=recede(c,duskAir(haze,mu),1.7*exp(-6.*lift));
          c+=vec3(1.,.54,.17)*.44*lobe(mu,.8)*disc+vec3(1.,.79,.50)*.62*lobe(mu,.965)*disc;
          c+=vec3(8.,5.,2.)*smoothstep(.99977,.999825,mu)*disc;
          // Streets go on in haze between the paving and the tower feet.
          c=mix(c,c*.3+vec3(.125,.112,.108),.9*smoothstep(0.,.11,-h));
          gl_FragColor=vec4(c,1.);return;
        ` : `
        if(on>.5){float v=(asin(clamp(n.y,-1.,1.))/3.14159265+.5-.44)/.56;
          float skyV=${manifest.detail ? ".44+.56*v" : manifest.skyline ? ".37+.63*v" : "v"};
          v=mix(${manifest.detail ? ".44" : manifest.skyline ? ".395" : ".216"},1.,v);
          vec2 uv=vec2(atan(n.z,n.x)/6.2831853+.5,clamp(v,.004,.998));
          c=textureGrad(map,uv,vec2(.0004,0.),vec2(0.,.0008)).rgb;vec3 weather=textureGrad(clouds,vec2(uv.x,clamp(skyV,.004,.998)),vec2(.0004,0.),vec2(0.,.0008)).rgb;
          c=mix(c,weather,smoothstep(.015,.28,h)*${manifest.skyline ? ".94" : ".83"});
          float m=dot(c,vec3(.333));c=c/(1.27-.34*m)*1.08;c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,1.18);}
        else{c=mix(vec3(.95,.72,.50),top*1.5,pow(clamp(h*1.5+.05,0.,1.),.55));}`}
        float s=max(dot(n,sun),0.);
        c*=mix(vec3(.82,.93,1.06),vec3(1.05,.62,.32),pow(s,4.));
        c+=vec3(1.,.47,.12)*(pow(s,1450.)*1.12+pow(s,62.)*.25+pow(s,7.)*.17)*disc+vec3(8.,5.,2.)*smoothstep(.99977,.999825,s)*disc;
        c=mix(c,mieHaze(haze,dot(n,sun)),(1.-smoothstep(-.03,.17,h))*.79);
        if(h<0.)c=mix(c,vec3(.50,.36,.23),smoothstep(0.,.12,-h));
        gl_FragColor=vec4(c,1.);}` });
  m.customProgramCacheKey = () => "bz:sky:" + manifest.id + (map ? "" : "-plain");
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.name = "sky"; return mesh;
}

const PALETTE = { [MAT.concrete]: 0xb8ad9c, [MAT.wood]: 0x9a6a42, [MAT.metal]: 0xd99a2b, [MAT.plaster]: 0xc65a42, [MAT.glass]: 0x9fd6dc, [MAT.dirt]: 0xb98c5e, [MAT.fabric]: 0x4f6a72 };
/** Clean block version of any map, straight from its colliders. */
export function blockGeometry(manifest) {
  const parts = [], c = new THREE.Color(), teal = new THREE.Color(0x2f9a96), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [cx, cy, cz, hx, hy, hz, yaw, kind, mat] of manifest.colliders) {
    if (mat === MAT.clip) continue;
    let g = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
    if (kind === 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) < 0 && p.getY(i) > 0) p.setY(i, -hy); g.computeVertexNormals(); }
    g.applyMatrix4(m4.compose(new THREE.Vector3(cx, cy, cz), q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)));
    if (manifest.night) c.setHex(cy<0 ? 0x738198 : hy<.5 ? 0x879db2 : 0x425572);
    else { c.setHex(PALETTE[mat] ?? 0xaaaaaa); if (mat === MAT.plaster && cx > 0) c.copy(teal); }
    const p = g.attributes.position, n = g.attributes.normal, color = new Float32Array(p.count * 3), grain = .94 + Math.abs(Math.sin(cx * 12.9 + cz * 7.7)) * .1;
    for (let i = 0; i < p.count; i++) { const k = grain * (.72 + .28 * Math.min(1, Math.max(0, p.getY(i)) / 2.2)) * (n.getY(i) > .5 ? 1.05 : 1); color.set([c.r * k, c.g * k, c.b * k], i * 3); }
    g.setAttribute("color", new THREE.BufferAttribute(color, 3)); g.deleteAttribute("uv"); parts.push(g);
  }
  if (manifest.id !== "neorebirth") {
    const ground = new THREE.PlaneGeometry(260, 220).rotateX(-Math.PI / 2).translate(0, -.03, 0); ground.deleteAttribute("uv");
    ground.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ground.attributes.position.count * 3).map((_, i) => [.52, .37, .23][i % 3]), 3)); parts.push(ground);
  }
  const out = mergeGeometries(parts); parts.forEach(p => p.dispose()); return out;
}

/** Position-only copy of every solid surface: one draw call in the shadow pass. */
function shadowProxy(meshes) {
  const parts = [];
  for (const m of meshes) {
    const p = m.geometry.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(out, 3)); g.setIndex(m.geometry.index.clone()); parts.push(g);
  }
  const merged = mergeGeometries(parts), mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  mesh.material.shadowSide = THREE.DoubleSide; mesh.castShadow = true; mesh.name = "shadow"; mesh.frustumCulled = false; // Keep the merged proxy out of the color pass. Shadow draws use onBeforeShadow.
  mesh.onBeforeRender = () => merged.setDrawRange(0, 0);
  mesh.onAfterRender = () => merged.setDrawRange(0, Infinity);
  return mesh;
}

// Soft details are instanced separately from the collision-backed architecture.
function testSiteDecor(group, owned, high, wind) {
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  function batch(g, m, n) {
    const mesh = new THREE.InstancedMesh(g, m, n);
    group.add(mesh); owned.push(mesh); return mesh;
  }
  // A single trim pass for both house fronts and the walk-through transit bus.
  const trim = batch(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({roughness:.55,metalness:.31}), 240);
  let pieces = 0;
  function box(x,y,z,w,h,d,tint,yaw=0) {
    matrix.makeRotationY(yaw).scale(scale.set(w,h,d)).setPosition(x,y,z);
    trim.setMatrixAt(pieces,matrix); trim.setColorAt(pieces++,color.setHex(tint));
  }
  const busYaw = -82*Math.PI/180, c = Math.cos(busYaw), s = Math.sin(busYaw);
  const scale = new THREE.Vector3(), enamel = 0xe2a039, steel = 0x38434b, white = 0xf8ecd0;
  function bus(u,y,v,w,h,d,tint) {
    box(-1.9+c*u+s*v,y,-4-s*u+c*v,w,h,d,tint,busYaw);
  }
  for (const side of [-1,1]) {
    bus(-.3,2.47,side*.58,9.32,.035,.035,enamel);
    bus(-.3,2.55,side*.93,9.68,.12,.56,steel);
    bus(-.3,2.487,side*.69,9.66,.035,.065,0xb9b2a3);
    bus(-.3,2.67,side*1.353,9.83,.045,.075,steel);
    bus(-.3,2.71,side*1.352,9.83,.032,.075,white);
    for (let j=0;j<6;j++) {
      const x = j*1.45-4.1;
      bus(x,2.55,side*.58,.047,.18,.044,steel);
      bus(x,2.48,side*.98,1.02,.033,.14,white);
      for (const dir of [-1,1]) bus(x+.46+dir*.07,2.36,side*.58,.018,.23,.025,steel);
      bus(x+.46,2.245,side*.58,.164,.029,.033,enamel);
    }
    for (let j=0;j<4;j++) {
      const u=-4.78+1.93*j;
      bus(u,1.34,side*.91,.062,.036,.59,steel);
      bus(u,1.125,side*.597,.055,.458,.034,steel);
      bus(u,1.36,side*.91,.05,.045,.31,enamel);
    }
    // Rubber window seals with a projecting sill and drip cap.
    const x=side*14;
    for(const [z,width,base,top] of [[side*(side>0?2.2:2.1)*-1,3.4,.85,2.3],[side*(side>0?3.6:3.5),side>0?2.4:2.2,4.15,5.4]]) {
      for(const edge of [-1,1]) box(x,(base+top)/2,z+edge*(width/2+.022),.276,top-base,.056,steel);
      box(x,base-.038,z,.36,.073,width+.22,white);
      box(x,top+.032,z,.29,.068,width+.13,steel);
    }
  }
  for (let j=0;j<8;j++) bus(-.3,2.999,(j-3.5)*.24,9.52,.039,.042,0xd7d9da);
  for (const x of [-3,1.82]) {
    bus(x,3.035,0,1.2,.087,1.14,steel);
    bus(x,3.092,0,1.13,.056,1.08,white);
    for(let i=0;i<6;i++) bus(x-.35+.14*i,3.125,0,.061,.014,.71,steel);
  }
  // Rack and workbench are entirely under the closed section of the stairs.
  for(const x of [-17.2,-16]) box(x,1.54,-6.86,.044,1.53,.056,steel);
  for(const y of [.74,1.25,1.66]) box(-16.6,y,-6.826,1.3,.044,.126,0x724632);
  trim.count=pieces; trim.receiveShadow=trim.castShadow=true;
  let seed = 13;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  if (high) {
    // A long thin octahedron makes a blade, a flattened one a stone.
    const verge = batch(new THREE.OctahedronGeometry(1), new THREE.MeshLambertMaterial(), 2380);
    const scale = new THREE.Vector3();
    for (let j = 0; j < verge.count; j++) {
      const s = j % 2 ? -1 : 1;
      if (j < 1900) {
        const cluster = j % 70, curb = j % 6 < 2;
        const z = cluster*.49 - 17 + Math.sin(cluster)*.31;
        const x = curb ? 9.13 : 11.09;
        verge.setMatrixAt(j, matrix.makeRotationZ(rand()*1.7-.85).scale(scale.set(.011,.047+rand()*.116,.008))
          .setPosition(s*(x+rand()*.09),curb ? .013 : .061,z+rand()*.21));
        verge.setColorAt(j, color.setHex(curb ? 0x868743 : 0x928553).multiplyScalar(.27+rand()*.63));
      } else {
        const x = s*(9.1-rand()**3*2.8), z = rand()*35-17.5, r = .02+rand()*.064;
        verge.setMatrixAt(j, matrix.makeRotationY(rand()*6.28).scale(scale.set(r,j%3 ? .009 : .028,r*.41)).setPosition(x,.004,z));
        verge.setColorAt(j, color.setHex([0x8b7766,0xa5943c,0x97522c][j%3]).multiplyScalar(.34+.6*rand()));
      }
    }
  }
}

// Keep motes, low sand gusts, distant vortices and circling swifts in the same
// transparent draw. Only the first 260 motes follow the player into the houses.
const airVertex = /* glsl */`
  uniform float time,px;
  uniform vec3 eye;
  varying float a,kind,wing;
  void main(){
    float id=float(gl_VertexID), size=0., t=time*.33, phase=id*2.4;
    vec3 p=position;
    kind=0.; wing=0.;
    if(id<260.){
      p=mod(p+vec3(time*.32,sin(time*.4+p.x*3.)*.3,time*.11)-eye+7.,14.)-7.;
      float r=length(p);
      a=(1.-smoothstep(3.,7.,r))*smoothstep(.3,1.2,r)*.36;
      size=4.+fract(position.y*9.)*5.;
      p+=eye;
    }else if(id<324.){
      float cycle=fract(t*.16+id*.173);
      float side=mod(id,2.)*2.-1.;
      p=vec3(mod(position.x*4.+time*.93,22.)-11.,.09+cycle*.19,side*(14.+position.z*.37)+cycle*.26);
      kind=1.; size=415.+cycle*269.;
      a=.093*sin(cycle*3.14159)*smoothstep(2.,7.,length(p-eye));
    }else if(id<412.){
      float h=fract(time*.107+id*.381), r=.32+2.6*h, angle=phase+time*1.73;
      vec2 center=id<368.?vec2(-38.,-33.):vec2(37.,29.);
      p=vec3(center.x+r*cos(angle)+h*h*3.+sin(t)*4.,h*11.,center.y+r*sin(angle));
      kind=2.; size=840.+h*709.; a=.078*sin(h*3.14159);
    }else{
      float angle=t*.13+floor((id-412.)/6.)*2.09+position.x*.006;
      p=vec3(cos(angle)*98.,16.+position.z*.48+sin(t+phase),sin(angle)*78.)+position*.56;
      wing=.075+.135*sin(time*5.4+phase); size=607.+position.y*21.; a=.8; kind=3.;
    }
    vec4 v=viewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*v;
    gl_PointSize=clamp(px*size/max(.5,-v.z),1.,230.);
  }`;
const airFragment = /* glsl */`
  varying float a,kind,wing;
  void main(){
    vec2 p=gl_PointCoord-.5;
    if(kind>2.5){
      float y=abs(p.x)*2.;
      float feather=abs(p.y+wing*y-.12*y*y);
      gl_FragColor=vec4(.067,.046,.038,a*(1.-smoothstep(.025,.112,feather+.081*y*y)));
    }else{
      if(kind==1.) p.y*=4.2;
      float density=1.-smoothstep(.015,.5,length(p));
      gl_FragColor=vec4(kind<.5?vec3(1.5,1.12,.74):vec3(.75,.456,.216),a*density*density);
    }
  }`;

// Air for the three arenas with scenery beyond the walls. `mist` lies in the
// valley, `far` is the sky low on the horizon and `sky` what falls into shade.
// Masts are the tops of the tallest structures in outskirts.glb.
export const VISTAS = {
  depot: { mist: ".66,.49,.38", far: ".40,.43,.58", sky: ".41,.47,.60", thin: .008, near: .0042, deep: .0034, masts: [
    [-52.1,24.26,5.9],[-21.5,24.26,31.7],[13.9,24.26,-5.9],[44.5,24.26,-31.7],[-6,22.7,-54],
    [-23.7,17.16,-43.2],[23.7,17.16,43.2],[-52.2,16.76,-37.6],[52.2,16.76,37.6]] },
  testsite: { mist: ".62,.43,.34", far: ".31,.40,.66", sky: ".36,.47,.72", thin: .007, near: .0042, deep: .0034, masts: [
    [49,21.7,18],[-28,16.7,-39]] },
  skydeck: { mist: ".47,.39,.50", far: ".37,.36,.50", sky: ".29,.33,.56", thin: .016, near: .0042, deep: .0030, masts: [
    [83.6,73.86,62.5],[79.6,71.55,-45],[-85.5,65.6,112.5],[-13.1,55.14,-96.2],[-87.7,53.3,-106.1],
    [-115.9,50.89,-22.3],[-103.9,46.54,46.2],[57.3,39.96,-141],[43.6,36.38,120.5]] },
};
const glf = x => Number.isInteger(x) ? x + "." : String(x);

// Terrain, towers and power lines are shared by the three arenas. Keep these
// nodes out of the collision map, contact pass and dynamic shadow map.
export function addVista(source, group, manifest, sunDir, facades, breeze) {
  const id = manifest.id, city = id === "skydeck", yard = id === "depot";
  const { mist, far, sky, thin, near, deep, masts } = VISTAS[id];
  const ridge = new THREE.Group(), buildings = source.getObjectByName(id).clone();
  const releaseCity = city ? addSkyline(group,facades,sunDir,breeze) : null;
  buildings.renderOrder = 7;
  buildings.material = new THREE.ShaderMaterial({
    name: "Vista structures",
    uniforms: { sunDir: { value: sunDir }, clock: breeze },
    vertexShader: `attribute vec4 color; varying vec3 tint, p, n;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;
        n=normalize(mat3(modelMatrix)*normal);tint=color.rgb;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `${mie}${recession} varying vec3 tint,p,n;uniform vec3 sunDir;uniform float clock;
      const vec3 mast[${masts.length}]=vec3[${masts.length}](${masts.map(m=>"vec3("+m.map(glf)+")").join()});
      float hash(vec2 q){ return fract(sin(dot(q,vec2(64.1,35.4)))*817.33); }
      // Obstruction lights burn into the caps of the masts. The filament stays
      // a few pixels wide at any range, so it does not flicker.
      vec3 obstruction(float metres){
        vec3 light=vec3(0.);
        if(p.y<${glf(Math.min(...masts.map(m=>m[1]))-3)}) return light;
        for(int i=0;i<${masts.length};i++){
          float reach=distance(p,mast[i])/max(.48,metres*.0062);
          float halo=exp(-1.9*reach*reach),hotCore=exp(-6.5*reach*reach);
          float pulse=smoothstep(.76,.99,sin(clock*3.3+float(i)*2.17));
          light+=vec3(1.,.045,.018)*halo*(1.5+4.4*pulse)+vec3(1.,.72,.5)*hotCore*(2.1+4.6*pulse);
        }
        return light;
      }
      void main(){
        vec3 ray=p-cameraPosition,v=normalize(ray);
        float metres=length(ray),mu=dot(v,sunDir);
        float direct=max(dot(n,sunDir),0.),glass=step(.068,tint.b-tint.r)*(1.-step(.2,tint.r));
        vec3 reflection=reflect(v,n);
        float fresnel=pow(1.-abs(dot(v,n)),3.);
        float streak=fract(sin(floor((p.x+p.z)*4.17))*285.81);
        // Shade is filled by the sky from above and by lit ground from below.
        vec3 fill=mix(vec3(.50,.37,.27),vec3(${sky})*1.24,.5+.5*n.y);
        vec3 wall=tint*tint*(fill+direct*vec3(1.48,1.12,.70))*(.83+.17*streak);
        wall*=.71+.29*smoothstep(1.,8.,p.y);
        // Cladding sheets weather apart, and rain drags soot down from the eaves.
        vec2 sheet=abs(n.y)>.6 ? p.xz*vec2(.31,.47) : vec2((p.x+p.z)*.37,p.y*.43);
        float coarse=max(fwidth(sheet.x),fwidth(sheet.y));
        float panel=1.-smoothstep(.25,.9,coarse);
        vec2 joint=abs(fract(sheet)-.5);
        float seam=smoothstep(.485-coarse,.497,max(joint.x,joint.y));
        float soot=.5+.5*sin((p.x+p.z)*1.9+2.3*sin((p.x-p.z)*.31));
        wall*=1.+panel*(.20*(hash(floor(sheet))-.5)-.17*seam);
        wall*=1.-.13*soot*soot*(1.-abs(n.y));
        vec3 windowColor=mix(vec3(.024,.052,.089),vec3(${sky})*1.03,smoothstep(-.2,.66,reflection.y));
        windowColor+=vec3(.95,.63,.42)*(fresnel*.4+pow(max(dot(reflection,sunDir),0.),42.)*.8);
        // Recessed spandrels, lit offices and fine mullions on the skyline.
        vec2 bay=vec2((p.x+p.z)*.54,p.y*.31);
        vec2 panes=fract(bay);
        float interior=hash(floor(bay));
        vec2 footprint=min(vec2(.21),fwidth(bay)*.45);
        vec2 trim=smoothstep(vec2(.075,.15)-footprint,vec2(.076,.151)+footprint,panes);
        float frame=trim.x*trim.y;
        float recess=smoothstep(.14,.36,panes.y);
        windowColor*=.74+.26*recess;
        windowColor*=.29+frame*(.22+.42*interior);
        windowColor+=frame*step(.926,interior)*vec3(.73,.41,.15);
        vec3 c=mix(wall,windowColor,glass);
        // Low sun wraps the edges that stand against it.
        float rim=pow(1.-abs(dot(v,n)),4.)*smoothstep(-.1,.86,mu)*(.35+.65*direct);
        c+=(tint*.5+.06)*vec3(1.35,.78,.36)*rim;
        float depth=airMass(metres-24.,cameraPosition.y,p.y,${thin})*${near};
        c=recede(c,mieHaze(mix(vec3(${mist}),vec3(${far}),smoothstep(60.,190.,metres)),mu),depth);
        gl_FragColor=vec4(c+obstruction(metres)*exp(-.4*depth),1.);
      }`,
  });
  buildings.material.customProgramCacheKey = () => "bz:vista:" + id;
  group.add(buildings);
  group.add(ridge);
  ridge.scale.y = city ? .88 : yard ? 1.2 : 1.03;
  if (city) ridge.scale.x = ridge.scale.z = 1.42;
  ridge.rotation.y = city ? .36 : yard ? -1.13 : 0;
  const {map,normalMap,roughnessMap} = source.getObjectByName("ridge0").material;
  for (const t of [map,normalMap,roughnessMap]) {
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
  }
  // Triplanar projections keep scree and undercuts at the same texel density.
  const rock = new THREE.ShaderMaterial({
    name: "Vista ridges",
    uniforms: { stone:{value:map}, relief:{value:normalMap}, arm:{value:roughnessMap},
      sunDir:{value:sunDir}, tint:{value:new THREE.Color(...(city?[.39,.41,.57]:yard?[.8,.59,.38]:[1.04,.66,.48]))},
      mist:{value:new THREE.Color(...mist.split(",").map(Number))}, far:{value:new THREE.Color(...far.split(",").map(Number))},
      sky:{value:new THREE.Color(...sky.split(",").map(Number))}, air:{value:new THREE.Vector2(thin,deep)} },
    vertexShader: `varying vec3 p,n;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;
        n=normalize(normal*inverse(mat3(modelMatrix)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `${mie}${recession} varying vec3 p,n;uniform vec3 sunDir,tint,mist,far,sky;uniform vec2 air;
      uniform sampler2D stone,relief,arm;
      vec3 projectRock(sampler2D tex,vec3 q,vec3 w){
        return texture2D(tex,q.zy).rgb*w.x+texture2D(tex,q.xz).rgb*w.y+texture2D(tex,q.xy).rgb*w.z;
      }
      void main(){
        vec3 N=normalize(n),w=pow(abs(N),vec3(5.));
        w/=max(.0001,w.x+w.y+w.z);
        vec3 q=p*vec3(.046,.042,.046);
        q.y+=sin(.084*p.x)*.11+cos(p.z*.18)*.082;
        vec3 base=projectRock(stone,q,w);
        vec2 dn=projectRock(relief,q,w).xy*2.-1.;
        vec2 mask=projectRock(arm,q,w).rg;
        vec3 bump=vec3((w.z+w.y)*dn.x,(w.x+w.z)*dn.y,w.x*dn.x+w.y*dn.y);
        N=normalize(N+bump*.87);
        vec3 ray=p-cameraPosition;
        float dist=length(ray),face=max(0.,dot(N,sunDir));
        float shelf=sin(p.y*.52+.82*sin(p.x*.18)+.28*cos(p.z*.35));
        float wash=mix(.82,1.06,smoothstep(-.68,.3,shelf));
        float stoneValue=dot(base,vec3(.31,.56,.13));
        vec3 albedo=(mix(base,vec3(stoneValue),.43)*1.46+.043)*tint*wash;
        vec3 v=ray/dist;
        float mu=dot(v,sunDir);
        // Strata and gullies shade each other; open faces take the sky.
        vec3 fill=mix(vec3(.46,.35,.28),sky*1.05,.5+.5*N.y)*(.86+.28*smoothstep(.1,.9,mask.r));
        vec3 lit=albedo*(fill+vec3(1.46,1.12,.72)*face)*(.24+mask.r*.76);
        lit+=vec3(.15,.13,.11)*pow(max(0.,dot(N,normalize(sunDir-v))),10.)*(1.-mask.g);
        // Crests between the eye and a low sun catch it along their edge.
        float rim=pow(1.-clamp(-dot(v,N),0.,1.),4.)*smoothstep(0.,.9,mu);
        lit+=(albedo*.7+.03)*vec3(.75,.44,.22)*rim;
        // Dust settles in the valley. Beyond it each ridge sinks a step deeper
        // into the same horizon that the sky dome draws behind them.
        float depth=airMass(dist-40.,cameraPosition.y,p.y,air.x)*air.y+.11*(1.-smoothstep(0.,22.,p.y));
        vec3 haze=mix(mist,far,smoothstep(90.,290.,dist));
        gl_FragColor=vec4(recede(lit,mieHaze(haze,mu),min(depth,1.9)),1.);
      }`,
  });
  rock.customProgramCacheKey = () => "bz:ridge";
  for (const key of ["ridge0","ridge1","ridge2"]) {
    const mesh=source.getObjectByName(key);
    if (!mesh) continue; // Older cached outskirts have two ridges.
    const layer=mesh.clone();
    layer.renderOrder=key==="ridge0"?8:9; layer.material=rock;
    ridge.add(layer);
  }
  return () => { releaseCity?.(); rock.dispose(); buildings.material.dispose(); };
}

function frostSurface(shader, name) {
  // The four paired portal lamps and the heat exchanger share
  // a single analytic falloff on the walls, deck and snow.
  shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
    vec3 core=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec2 door=vec2(min(abs(core.x),abs(core.z)),max(abs(core.x),abs(core.z))-10.42);
    float entry=dot(door*vec2(.67,1.),door*vec2(.67,1.));
    float pool=2.4*exp(-entry*.16-.42*core.y*core.y);
    float lens=5.4*exp(-entry*.77-2.2*(core.y-3.84)*(core.y-3.84));
    float heat=(1.-smoothstep(1.,9.2,length(core.xz)))*(1.-smoothstep(5.,6.1,core.y));
    float rim=exp(-3.8*abs(length(core.xz)-2.)-2.1*abs(core.y));
    outgoingLight+=(diffuseColor.rgb+.019)*vec3(1.,.405,.081)*(2.3*heat+pool+lens+rim*3.);
    ${name==="visor" ? `
      vec3 eye=normalize(core-cameraPosition);
      vec3 plane=normal*mat3(viewMatrix);
      vec3 reflected=reflect(eye,plane);
      vec2 uv=vec2(atan(reflected.z,reflected.x)/6.2831853+.5,asin(clamp(reflected.y,0.,1.))*.63662);
      vec3 sky=textureLod(uSky,uv,1.2).rgb;
      vec2 fringe=vec2(dot(core.xz,vec2(plane.z,-plane.x)),core.y);
      float ice=texture2D(uStone,fringe*.37).r*.62+texture2D(uStone,fringe.yx*.87+.31).r*.38;
      float film=smoothstep(.34,.58,ice)*(.13+.87*(1.-smoothstep(0.,.67,abs(core.y-1.64))));
      float falloff=pow(max(0.,1.-abs(dot(eye,plane))),3.);
      outgoingLight=outgoingLight*.34+sky*(.24+.66*falloff)+vec3(.21,.32,.41)*film;
      outgoingLight+=vec3(.93,.39,.089)*exp(-6.*abs(core.y-3.94));` : ""}
    ${name==="glow" ? `
      if (length(core.xz)<1.65) {
        float band=fract(core.y*8.);
        outgoingLight*=.37+1.47*smoothstep(.08,.22,band)*(1.-smoothstep(.67,1.,band));
      }` : ""}
    #include <opaque_fragment>`);
  if (name==="visor") shader.fragmentShader="uniform sampler2D uSky,uStone;\n"+shader.fragmentShader;
  // The frozen kit calls its snow caps and raised perimeter drifts "sand".
  if (name==="slush" || name==="sand") shader.fragmentShader=shader.fragmentShader
    .replace("void main() {", scattering(false)+"\nvoid main() {")
    .replace("#include <opaque_fragment>", `
      float grazing=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.);
      float lip=(${name==="slush" ? "drift*(1.-.64*drift)" : ".24+.28*max(0.,(normal*mat3(viewMatrix)).y)"})*grazing;
      float iceBlue=${backlight}*lip*(1.-smoothstep(.42,1.25,outgoingLight.b));
      outgoingLight+=vec3(.16,.44,.79)*iceBlue;
      #include <opaque_fragment>`);
  if (name==="slush") shader.fragmentShader="uniform sampler2D uStone;\n"+shader.fragmentShader.replace(
    "#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      vec2 snowPoint=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz;
      vec3 powder=texture2D(uStone,snowPoint*.159).rgb;
      float drift=smoothstep(.24,.59,powder.g+.105*sin(snowPoint.x*.51+snowPoint.y*.32));
      vec2 ruts=abs(abs(snowPoint)-vec2(14.8,17.8));
      float tracks=min(abs(ruts.x-1.17),abs(ruts.y-1.17));
      drift*=smoothstep(.1,.42,tracks+powder.r*.18);
      diffuseColor.rgb=mix(diffuseColor.rgb,powder,drift);
      roughnessFactor=mix(roughnessFactor,.89,drift);`);
}

// Two pairs of worn tracks follow the bridge approaches and the lower
// gallery. The gravel itself breaks up the shoulders of each tread.
function desertTracks(shader) {
  shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
    #include <roughnessmap_fragment>
    vec3 lane=cameraPosition-vViewPosition*mat3(viewMatrix);
    float turn=smoothstep(17.,31.,abs(lane.x));
    float centre=lane.y>2.?sign(lane.x)*mix(6.5,8.2,turn):13.*sign(lane.z);
    float tyre=abs(lane.z-centre+.14*sin(lane.x*.41))-.94;
    float gravel=texture2D(map,lane.xz*.26).r;
    float tread=1.-smoothstep(.145,.25,abs(tyre)+.078*(gravel-.5));
    float chevron=smoothstep(.2,.72,sin(44.*lane.x+abs(tyre)*19.));
    float mark=tread*mix(.58,1.,chevron)*(1.-smoothstep(12.,38.,length(vViewPosition)));
    diffuseColor.rgb*=1.-.38*mark;
    roughnessFactor*=1.-.21*mark;`);
}

// Spire District's skyline: modelled towers behind the tenements, 55 to 110 m
// from the avenue. The facade photographs hold a plate of 12 by 12 metres, with
// these windows on it, and their roughness tells the panes from the masonry.
const plates = { tower1:[16,12], tower2:[12,12], tower3:[16,8], tower4:[8,12], tower5:[12,12] };
// The courtyard ends before this air begins.
const duskDepth = /* glsl */`
  float metres=length(ray),mu=dot(ray/metres,uSunDir);
  float depth=airMass(metres-46.,cameraPosition.y,place.y,.013)*.0078;
  vec3 air=duskAir(vec3(.96,.66,.481),mu);
`;
const duskTowers = Object.fromEntries(Object.entries(plates).map(([name,[across,up]]) => {
  const surface = shader => {
    shader.fragmentShader = recession+dusk+shader.fragmentShader.replace("#include <opaque_fragment>", `{
      ${duskDepth}
      vec3 v=ray/metres,wall=normalize(normal*mat3(viewMatrix));
      vec3 flank=normalize(cross(vec3(0.,1.,.001),wall));
      vec2 room=vMapUv*vec2(${across}.,${up}.);
      vec2 cell=floor(room)+floor(dot(place,wall)*.37+.19)*vec2(3.,7.),within=fract(room),grain=fwidth(room);
      float near=1.-smoothstep(.3,.85,max(grain.x,grain.y));
      vec2 inset=smoothstep(vec2(${name==="tower4" ? ".2,.16" : ".06,.14"}),vec2(${name==="tower4" ? ".3,.3" : ".18,.28"}),within)
        *(1.-smoothstep(vec2(${name==="tower4" ? ".7,.72" : ".84,.74"}),vec2(${name==="tower4" ? ".8,.86" : ".95,.88"}),within));
      float pane=(1.-smoothstep(.27,.44,roughnessFactor))*(1.-smoothstep(.5,.8,abs(wall.y)))*mix(.42,inset.x*inset.y,near);
      vec3 seed=fract(sin(vec3(dot(cell,vec2(12.99,78.23)),dot(cell,vec2(39.35,11.14)),dot(cell,vec2(73.16,52.24))))*43758.55);
      // Every pane hangs a hair out of true, so each throws back its own sky.
      vec3 tilt=normalize(wall+near*.05*((seed.x-.5)*flank+vec3(0.,seed.y-.5,0.)));
      vec3 mirror=reflect(v,tilt);
      float fresnel=.05+.95*pow(1.-clamp(-dot(v,tilt),0.,1.),4.);
      vec3 sky=recede(vec3(.18,.21,.37),duskAir(vec3(.96,.66,.481),dot(mirror,uSunDir)),1.7*exp(-6.*max(0.,mirror.y)));
      sky*=.3+.7*smoothstep(-.3,.06,mirror.y);
      // Facades that face the sun keep their windows instead of burning out.
      float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=(.9+.2*max(0.,wall.y))/(1.+.95*max(0.,peak-.62));
      outgoingLight+=diffuseColor.rgb*mix(vec3(.34,.25,.18),vec3(.27,.30,.44),.5+.5*wall.y);
      // Tenants: tungsten, neutral and cold offices on part-occupied floors.
      float shift=fract(sin(cell.y*91.7+13.1)*4391.7);
      float rented=.05+.22*shift;
      vec3 office=mix(mix(vec3(1.5,.62,.19),vec3(1.16,.84,.5),smoothstep(.2,.6,seed.y)),vec3(.42,.72,1.08),smoothstep(.78,.84,seed.y));
      float lit=mix(rented*.6,step(seed.x,rented)*(.38+.8*seed.z)*(1.15-.5*within.y),near);
      outgoingLight+=pane*(mix(vec3(1.05,.72,.45),office,near)*lit*(1.-fresnel)*.86+sky*fresnel*.8);
      outgoingLight=recede(outgoingLight,air,depth);
      }
      #include <opaque_fragment>`);
  };
  surface.key = "-dusk";
  return [name,surface];
}));
// Testsite's open sand runs out to the vista. Low sun across it must not clip
// to a white gap between the rocks, and it ends in the air of the ridges.
function vistaApron(shader) {
  const { mist, thin, near } = VISTAS.testsite;
  shader.fragmentShader = recession+shader.fragmentShader.replace("#include <opaque_fragment>", `{
    vec3 sight=-vViewPosition*mat3(viewMatrix);
    float metres=length(sight),peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
    outgoingLight*=vec3(.92,.77,.61)/(1.+1.3*max(0.,peak-.3));
    outgoingLight=recede(outgoingLight,mieHaze(vec3(${mist}),dot(sight/metres,uSunDir))*.62,
      airMass(metres-24.,cameraPosition.y,cameraPosition.y+sight.y,${thin})*${near});
    }
    #include <opaque_fragment>`);
}
vistaApron.key = "-vista";
// The gilt crowns stand in the same air. Their masts scorch below the lamps.
function duskCrown(shader) {
  shader.uniforms.uWind ??= { value: 0 };
  shader.fragmentShader = "uniform float uWind;\n"+recession+dusk+shader.fragmentShader.replace("#include <opaque_fragment>", `{
    ${duskDepth}
    if(place.y>70.){
      vec3 beacon=vec3(0.);
      const vec3 mast[4]=vec3[4](vec3(66.45,97.48,24.19),vec3(13.,95.9,93.),vec3(-79.52,82.23,14.02),vec3(-1.,76.96,-91.));
      for(int i=0;i<4;i++){
        float reach=distance(place,mast[i])/max(1.1,metres*.016);
        float hotCore=exp(-5.*reach*reach);
        float pulse=smoothstep(.76,.99,sin(uWind*3.3+float(i)*2.17));
        beacon+=vec3(1.,.045,.018)*exp(-1.6*reach*reach)*(1.3+4.*pulse)+vec3(1.,.7,.48)*hotCore*(2.+4.*pulse);
      }
      outgoingLight+=beacon;
    }
    outgoingLight=recede(outgoingLight,air,depth);
    }
    #include <opaque_fragment>`);
}
duskCrown.key = "-dusk";

// Light travels down each jet and spreads into the pool below it.
function fountainSurface(shader) {
  shader.fragmentShader = "uniform float uWind;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", `
    vec3 flow=cameraPosition-vViewPosition*mat3(viewMatrix)-vec3(0.,1.02,5.);
    float radius=length(flow.xz);
    float ripple=sin(abs(radius-1.93)*37.-uWind*5.+sin(flow.x*15.+flow.z*11.));
    float stream=sin(flow.y*30.+uWind*12.+flow.x*3.);
    float shimmer=mix(.16+.14*ripple,.52+.43*stream,smoothstep(.01,.055,flow.y));
    outgoingLight+=vec3(.43,.72,.85)*shimmer;
    #include <opaque_fragment>`);
}

// Vertex shaders move these well away from where their geometry says they are.
const ROVING = new Set(["foliage","towerTransit","paint","fabric","glow","ocean","sea","far"]);
// On the two islands the base lamp batch is always in the opaque list,
// after both shadow passes and ahead of the fleet and crowd. Send that
// first chunk to the GPU while Three prepares the rest. Never wait for it.
function submitOpaque(renderer) {
  renderer.getContext().flush();
}

/** Nothing in a map moves as an object. Final matrices and measured bounds keep the renderer from working them out again. */
function freeze(root) {
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.isLight || o.isCamera) return;
    o.matrixAutoUpdate = false;
    if (o.isInstancedMesh || o.isBatchedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); }
    else if (o.geometry && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  });
}

/** How strongly a sun scatters in the haze: 1 for a low golden one, 0 after dark. */
export function sunGlow({ night, sun: { intensity, dir, color: [r, , b] } }) {
  if (night) return 0;
  const clamp = v => Math.min(1, Math.max(0, v));
  const height = dir[1] / Math.hypot(...dir), warm = clamp((1 - b / r) * 1.75);
  return clamp((intensity - 2.2) / 2.2) * (.4 + .6 * warm) * (.5 + .5 * clamp((.86 - height) / .4));
}

export function createWorldView({ scene, renderer, manifest, art, dummy, rig, high, tier = high ? "high" : "low", shadows = true }) {
  const group = new THREE.Group(); group.name = "map"; scene.add(group);
  const live = Boolean(renderer?.getContext), sunDir = new THREE.Vector3(...manifest.sun.dir).normalize(), owned = [];
  const [[x0, , z0], [x1, y1, z1]] = manifest.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, reach = Math.hypot(x1 - x0, z1 - z0) / 2 + 2;
  const polar = manifest.id === "froststation" && !!art;
  const sun = new THREE.DirectionalLight(polar ? new THREE.Color(.69,.81,1) : new THREE.Color(...manifest.sun.color),
    polar ? 2.47 : manifest.sun.intensity);
  sun.position.set(cx, 0, cz).addScaledVector(sunDir, 70); sun.target.position.set(cx, 0, cz); group.add(sun, sun.target);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach * .72, bottom: -reach * .72, near: 8, far: 130 }); sun.shadow.camera.updateProjectionMatrix();
  // Cap small arenas at roughly 45 shadow texels per metre.
  const shadowLimit = reach < 30 ? 2560 : 4096;
  sun.castShadow = shadows; sun.shadow.mapSize.setScalar(high ? shadowLimit : 2048); sun.shadow.bias = -.00035; sun.shadow.normalBias = .022; sun.shadow.radius = 1.6;
  scene.fog = new THREE.FogExp2(new THREE.Color(...manifest.haze.color), manifest.id === "depot" ? .0007 : manifest.haze.density);
  // The grade pass reads this for its halo. `open` falls to 0 inside a building.
  const scatter = scene.userData.sunScatter = { dir: sunDir, strength: sunGlow(manifest), open: 1 };
  if (polar) scene.fog.color.setRGB(.18,.28,.45);
  const dome = skyDome(art?.sky ?? null, sunDir, manifest, art?.sky); group.add(dome);

  // Self-contained environments have world-space scenery and a matching sky.
  // Their props join the shadow and material passes before the first frame.
  if (manifest.night) group.add(new THREE.HemisphereLight(0xd2e6ff, 0xab8cb3, .52));
  const batched = manifest.night || manifest.landscape;
  if (batched && art?.props) art.scene.add(art.props);
  // Field atlases also contain two world-space meshes. Clone their nodes
  // so the atlas keeps its local templates and can be reused on a rematch.
  const mounted = [];
  if (!batched && art?.props) for (const name of ["streetscape","cloth"]) {
    const mesh = art.props.getObjectByName(name);
    if (mesh) mounted.push(mesh.clone());
  }
  if (mounted.length) art.scene.add(...mounted);
  const releaseProps = batched ? null : art?.props && dressLandscape(group, art.props, manifest, manifest.props, sunDir);
  let releaseVista, releaseScenery, releaseFixtures, disposed = false;
  function fixtures(source) {
    if (manifest.fixtures) releaseFixtures = dressLandscape(group, source, manifest, manifest.fixtures, sunDir, true);
  }
  if (art?.props && manifest.id !== "testsite") fixtures(art.props);
  const details = live && art ? detailQueue() : null;
  const ship = typeof __SOLO_OPTICS__ === "undefined" && details
    ? harborShip({ id: manifest.id, group, details, renderer, sun, tier }) : null;
  function stream(load, apply) {
    if (load) details?.add(async () => {
      if (disposed) return;
      const data = await load();
      return () => { if (!disposed) apply(data); };
    });
  }
  // Only layouts from the shared kit encode panel extents and finishes in UVs and vertex alpha.
  const kit = Boolean(art?.light && high && manifest.uvScale === 32);
  const scans = art && high ? surfaceScans(renderer) : null;
  if (scans) {
    const families = new Set();
    art.scene.traverse(o => { const scan = scanOf(o.material?.name, kit); if (scan) families.add(scan[0]); });
    scans.request(families, stream);
  }
  if (manifest.id === "neorebirth" && art?.scenery) {
    // The second batch brings full resolution finishes for the first one.
    // Cloning just the scene nodes keeps the cached materials intact for rematches.
    details?.add(async () => {
      if (disposed) return;
      const source=await art.scenery();
      return () => {
        if (disposed) return;
        textureQuality(renderer,source);
        const scenery=source.clone(), restore=[];
        scenery.traverse(o=>{
          if (!o.isMesh) return;
          const base=art.scene.getObjectByName(o.name).material;
          for (const key of ["map","normalMap"]) {
            const texture=o.material[key], previous=base[key];
            if (!previous || !texture) continue;
            texture.repeat.copy(previous.repeat);
            texture.wrapS=previous.wrapS; texture.wrapT=previous.wrapT;
            texture.needsUpdate=true;
            base[key]=texture;
            previous.dispose();
            restore.push(()=>{base[key]=previous; texture.dispose();});
          }
          if (base.name === "glow") lampLenses(o.geometry);
          o.material=base;
          o.receiveShadow=o.name!=="glow" && !o.name.startsWith("tower");
        });
        art.scene.add(scenery); freeze(scenery);
        releaseScenery=()=>{
          restore.forEach(reset=>reset());
          scenery.traverse(o=>o.geometry?.dispose());
          scenery.removeFromParent();
        };
      };
    });
  } else stream(art?.scenery, props => {
    textureQuality(renderer,props);
    releaseScenery = dressLandscape(group, props, manifest, manifest.detail, sunDir, true);
    if (manifest.id === "testsite") fixtures(props);
    if (sun.castShadow) sun.shadow.needsUpdate=true;
  });
  if (!batched) {
    stream(art?.vista, ([vista,facades]) => {
      textureQuality(renderer,vista,...(facades ?? []));
      const before = group.children.length;
      releaseVista = addVista(vista,group,manifest,sunDir,facades,breeze);
      for (let i = before; i < group.children.length; i++) freeze(group.children[i]);
    });
    if (!manifest.sky?.hemisphere) stream(art?.clouds, clouds => {
      textureQuality(renderer,clouds);
      dome.material.uniforms.clouds.value = clouds;
    });
  }
  const dressing=[], frustum=new THREE.Frustum(), clip=new THREE.Matrix4();
  if (typeof __SOLO_OPTICS__ === "undefined" && art?.loadDressing) {
    for (const [name,models] of dressingPlan(manifest,tier)) {
      stream(()=>art.loadDressing(name), source=>{
        textureQuality(renderer,source);
        // detailLighting hides the original sun when the cascades take over.
        dressing.push(instanceDressing(group,source,manifest,models,tier==="high" || tier==="ultra",!sun.visible,
          ["neorebirth","citadelruins","froststation","canyonoutpost","coastalmeridian","spiredistrict"].includes(manifest.id) && renderer.extensions?.has("WEBGL_multi_draw")));
        if (sun.castShadow) sun.shadow.needsUpdate=true;
      });
    }
  }
  const glow = new ScalarUniform(9), breeze = new ScalarUniform(0);
  const relief = art && high ? reliefTexture() : null, contact = kit ? contactTexture(manifest) : null;
  if (art) {
    const root = art.scene; root.updateMatrixWorld(true); const solid = [], leaf = [];
    const sunUniforms = { uWind: breeze, uSky: { value: art.sky }, uRelief: { value: relief }, uContact: { value: contact }, uSunDir: { value: sunDir }, uStone: { value: null }, ...scans?.uniforms };
    root.traverse(o => { if (o.material?.name === "sand") sunUniforms.uStone.value = o.material.map; });
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, name = m.name, baked = Boolean(art.light) && o.geometry.attributes.uv1 !== undefined;
      if (name === "glow") lampLenses(o.geometry);
      if (manifest.skyline && name === "far") { o.visible = false; return; }
      o.frustumCulled = !ROVING.has(name); o.matrixAutoUpdate = false;
      // Draw walls first so hidden floors and the desert apron fail early Z.
      o.renderOrder = name === "far" ? 9 : !kit ? 0 : name === "sand" ? 8 : GROUND.has(name) ? 2 : 0;
      // Let the opaque fleet and operators occlude Verdant's scanned road
      // before evaluating its surface shader, just like the kit floors.
      if (manifest.id === "verdantnexus" && name === "road") o.renderOrder = 2;
      o.receiveShadow = name !== "far" && name !== "glow";
      if (name.startsWith("tower")) o.receiveShadow = false;
      if (m.userData.ready !== glow) {
        m.userData.ready = glow; m.needsUpdate = true; m.userData.uniforms = sunUniforms;
        if (manifest.uvScale === 32 && (!UNTILED.has(name) || (name === "far" && manifest.landscape))) for (const t of new Set([m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap])) if (t) {
          t.repeat.set(32, 32);
          if (t.wrapS !== THREE.RepeatWrapping || t.wrapT !== THREE.RepeatWrapping) {
            t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
          }
        }
        if (m.normalMap) m.normalScale.setScalar(name === "sand" || name === "asphalt" ? 1.1 : .8);
        if (manifest.night) nightMaterial(m, rig, sunUniforms, art, manifest);
        else {
          if (high && manifest.id === "canyonoutpost" && name === "sand") m.userData.after = desertTracks;
          if (polar && !["far","rock","foliage","sign"].includes(name)) m.userData.after = shader => frostSurface(shader, name);
          if (manifest.id === "testsite" && name === "far") m.userData.after = vistaApron;
          if (manifest.id === "spiredistrict") {
            if (duskTowers[name]) m.userData.after = duskTowers[name];
            if (name === "brass") m.userData.after = duskCrown;
          }
          if (manifest.id === "citadelruins" && name === "water") m.userData.after = fountainSurface;
          if (name === "print") Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1 });
          if (name === "glass") { Object.assign(m, { transparent: true, opacity: .16, depthWrite: false, roughness: .04, metalness: .1, envMapIntensity: 1.6 }); m.color.setHex(0x9fd0d6); }
          if (name === "foliage") { m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; }
          if (art.shade && ["sand","road","stone","steel","timber","slush","bunker","slab","earth","ashlar"].includes(name)) {
            m.userData.uniforms = { ...sunUniforms, uShade:{value:art.shade},
              uTerraces:{value:new THREE.Vector3(...manifest.size,manifest.terrace)} };
          }
          if (name === "glow") m.userData.uniforms = { ...sunUniforms, uGlow: glow };
          if (baked) { m.lightMap = art.light; m.lightMapIntensity = Math.PI * manifest.light.scale; m.aoMapIntensity = .82; }
          const coast = (name === "road" || name === "wall") && manifest.id === "coastalmeridian";
          patchMaterial(m, rig, { key: name, baked, paint: name === "paint", glow: name === "glow", wear: high && WEAR.has(name) && Boolean(m.map), far: name === "far", detail: high, atmosphere: true, kit, testSite: kit && manifest.id === "testsite", coast, verdant: name === "sea" && manifest.id === "verdantnexus", scan: high && Boolean(scanOf(name, kit)) });
        }
      }
      if (manifest.id === "neorebirth" && name === "ocean") {
        m.map.colorSpace=THREE.NoColorSpace;
        o.receiveShadow=false; o.renderOrder=8;
        islandEffects(group,owned,breeze,m.map);
        return;
      }
      // Keep thin cable runs, guard rails and decorative trim out of both
      // shadow cascades. The structural alloy batch carries their silhouettes.
      if (manifest.id === "neorebirth" && name === "trim") return;
      if (manifest.night && ["billboard", "hologram", "rainGlass", "harbour"].includes(name)) return;
      if (name === "foliage") { o.castShadow = false; leaf.push(o); } else if (!name.startsWith("tower") && !["far", "glass", "glow", "sea"].includes(name)) solid.push(o);
    });
    group.add(root);
    const proxy = shadowProxy(solid); group.add(proxy); owned.push(proxy); if (high) leaf.forEach(o => { o.castShadow = true; });
  } else if (manifest.night) {
    nightBlocks(manifest, group, owned, rig, breeze);
  } else {
    const m = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 }), rig, { key: "block" }), mesh = new THREE.Mesh(blockGeometry(manifest), m);
    mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); owned.push(mesh);
    const mesa = new THREE.InstancedMesh(new THREE.CylinderGeometry(.62, 1, 1, 9).translate(0, .5, 0), patchMaterial(new THREE.MeshStandardMaterial({ color: 0xb5714a, roughness: 1, flatShading: true }), rig, { key: "mesa" }), 18), m4 = new THREE.Matrix4();
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, d = 210 + Math.abs(Math.sin(i * 7.3)) * 170, s = 26 + Math.abs(Math.sin(i * 3.1)) * 46; mesa.setMatrixAt(i, m4.makeScale(s, 14 + Math.abs(Math.cos(i * 5.7)) * 40, s).setPosition(Math.cos(a) * d, -3, Math.sin(a) * d)); }
    group.add(mesa); owned.push(mesa);
  }

  // Image-based light from the same sky.
  let environment = null;
  if (live) {
    const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), d = dome.clone(); d.material = dome.material.clone(); d.material.uniforms.disc.value = .35; d.material.uniforms.map.value = art?.sky ?? null; s.add(d);
    environment = art?.hdr ? pm.fromEquirectangular(art.hdr) : pm.fromScene(s, .02, .1, 20); d.material.dispose(); pm.dispose(); scene.environment = environment.texture; scene.environmentIntensity = 1;
  } else scene.add(new THREE.HemisphereLight(0xbfd6ff, 0xb08a60, 2));

  // Population counter on the neon sign.
  let sign = null, shown = -1;
  if (manifest.sign && typeof document !== "undefined") {
    const c = document.createElement("canvas"); c.width = 256; c.height = 128; const ctx = c.getContext("2d"), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const { p, yaw = 0, size: [w, h] } = manifest.sign, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, color: new THREE.Color(5, 5, 5) }));
    const fallback = !art && manifest.id === "testsite";
    if (fallback) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(10.2,3.5,.18),new THREE.MeshStandardMaterial({ color: 0x182132 }));
      board.position.set(0,4.75,-18.25); group.add(board); owned.push(board);
      c.width = 1024; c.height = 352; mesh.scale.set(10.2/w,3.5/h,1);
    }
    mesh.position.set(p[0], p[1], p[2] + .02); mesh.rotation.y = yaw; group.add(mesh); owned.push(mesh);
    if (fallback) mesh.position.set(0,4.75,-18.14);
    sign = n => {
      if (n === shown) return;
      shown = n;
      ctx.clearRect(0, 0, c.width, c.height);
      if (fallback) {
        ctx.textAlign = "center"; ctx.fillStyle = "#ff7c36"; ctx.font = "bold 126px sans-serif"; ctx.fillText("BLOCK ZERO",512,156);
        ctx.fillStyle = "#39b4c9"; ctx.font = "bold 76px sans-serif"; ctx.fillText("POPULATION: " + String(n).padStart(2,"0"),512,278);
        t.needsUpdate = true; return;
      }
      ctx.font = "700 112px 'Arial Narrow', Impact, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; const text = (manifest.id === "testsite" ? ": " : "") + String(n).padStart(2, "0"); ctx.shadowColor = "#ff8a1e"; ctx.shadowBlur = 22; ctx.fillStyle = "#ffb545"; ctx.fillText(text, 128, 68); ctx.shadowBlur = 0; ctx.fillStyle = "#fff0cf"; ctx.globalAlpha = .55; ctx.fillText(text, 128, 68); ctx.globalAlpha = 1; t.needsUpdate = true; };
  }

  // Test mannequins.
  const spots = manifest.mannequins, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), gone = new THREE.Matrix4().makeScale(0, 0, 0), at = new THREE.Vector3();
  const bodies = [], coats = [0xd9593f, 0x2f9d98, 0xe3a43a, 0xdad3c4, 0x4d6b8a, 0xb8463f];
  if (spots.length) {
    const find = name => { const m = dummy?.getObjectByName(name); if (!m) return null; const g = m.geometry.clone(); if (g.attributes.position.normalized) { const p = g.attributes.position, o = new Float32Array(p.count * 3), v = new THREE.Vector3(); m.updateWorldMatrix(true, false); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(o, i * 3); g.setAttribute("position", new THREE.BufferAttribute(o, 3)); } return g; };
    const headY = 1.55, bodyG = find("dummy_body") ?? new THREE.CapsuleGeometry(.19, 1.1, 4, 10).translate(0, .78, 0), headG = find("dummy_head") ?? new THREE.SphereGeometry(.13, 12, 10).translate(0, .11, 0), painted = Boolean(dummy);
    if (painted) headG.computeBoundingBox();
    const lift = painted && headG.boundingBox.min.y > .8 ? 0 : headY;
    for (const [g, up] of [[bodyG, 0], [headG, lift]]) { const mat = mannequin(rig, up), mesh = new THREE.InstancedMesh(g, mat, spots.length); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); bodies.push(mesh); owned.push(mesh); }
    spots.forEach(([x, y, z, yaw], i) => { q.setFromAxisAngle(up, yaw * Math.PI / 180 + Math.PI); bodies[0].setMatrixAt(i, m4.compose(at.set(x, y, z), q, one)); bodies[1].setMatrixAt(i, m4.compose(at.set(x, y + lift, z), q, one)); for (const b of bodies) b.setColorAt(i, new THREE.Color(coats[i % coats.length])); });
  }
  const headState = spots.map(() => true);

  // Drifting dust near the viewer.
  let dust = null;
  if (live && !manifest.night && manifest.id !== "froststation") {
    const n = kit ? 430 : high ? 260 : 90, p = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) p[i] = Math.random() * 14 - 7;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    dust = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { time: breeze, eye: { value: new THREE.Vector3() }, px: new ScalarUniform(1) },
      vertexShader: kit ? airVertex : "uniform float time,px;uniform vec3 eye;varying float a;void main(){vec3 p=position+vec3(time*.32,sin(time*.4+position.x*3.)*.3,time*.11);p=mod(p-eye+7.,14.)-7.;float r=length(p);vec4 v=viewMatrix*vec4(p+eye,1.);gl_Position=projectionMatrix*v;a=smoothstep(7.,3.,r)*smoothstep(.3,1.2,r);gl_PointSize=px*(1.2+fract(position.y*9.)*1.6)*3.2/max(.5,-v.z);}",
      fragmentShader: kit ? airFragment : "varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.5,1.12,.74),a*.34*smoothstep(.5,.12,d));}" }));
    dust.frustumCulled = false; group.add(dust); owned.push(dust);
  }
  palestine(group,manifest.id,breeze,owned,art?.props);
  if (art && manifest.id === "testsite") testSiteDecor(group, owned, high, breeze);
  freeze(group);
  const island = manifest.id === "verdantnexus" || manifest.id === "neorebirth";
  const lamps = high && island ? art?.scene.getObjectByName("glow") : null;
  function queueWorld(next) {
    if (!lamps?.isMesh) return;
    if (next === "high" || next === "ultra") {
      if (lamps.onAfterRender === THREE.Object3D.prototype.onAfterRender) lamps.onAfterRender = submitOpaque;
    } else if (lamps.onAfterRender === submitOpaque) delete lamps.onAfterRender;
  }
  queueWorld(tier);
  // Bake the fixed sun once. Only geometry and shadow settings invalidate it.
  sun.shadow.autoUpdate = false;
  let moving, viewer, peopled = true, originalLayers;
  const patched = new Map();
  function trackOperators(mesh, camera) {
    viewer = camera;
    originalLayers = camera.layers.mask;
    mesh.layers.set(1);
    camera.layers.enable(1);
    // Three uses the viewer mask for a default shadow camera. An explicit
    // non-default mask keeps the fixed camera on scenery (layer 0) alone.
    sun.shadow.camera.layers.enable(2);
    moving = new THREE.DirectionalLight(0xffffff, 0);
    moving.position.copy(sun.position);
    moving.target = sun.target;
    moving.castShadow = sun.castShadow;
    moving.shadow.copy(sun.shadow);
    moving.shadow.camera.layers.set(1);
    moving.shadow.mapSize.setScalar(1024);
    moving.shadow.autoUpdate = true;
    group.add(moving);
    // The second light contributes depth only. Apply its mask to the first
    // light and skip a redundant BRDF evaluation for the zero-power light.
    const lighting = THREE.ShaderChunk.lights_fragment_begin
      .replace("i < NUM_DIR_LIGHTS;", "i < 1;")
      .replace(
      "getDirectionalLightInfo( directionalLight, directLight );",
      `getDirectionalLightInfo( directionalLight, directLight );
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == 2 && UNROLLED_LOOP_INDEX == 0
        if (receiveShadow) {
          directionalLightShadow = directionalLightShadows[1];
          directLight.color *= getShadow(directionalShadowMap[1], directionalLightShadow.shadowMapSize,
            directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias,
            directionalLightShadow.shadowRadius, vDirectionalShadowCoord[1]);
        }
      #endif`);
    group.traverse(o => {
      const m = o.material;
      if (!m?.isMeshStandardMaterial || !o.receiveShadow || patched.has(m)) return;
      patched.set(m, [m.onBeforeCompile, m.customProgramCacheKey]);
      const patch = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = function(shader, renderer) {
        patch.call(this, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", lighting);
      };
      m.customProgramCacheKey = () => key + "-moving";
    });
  }
  sun.shadow.needsUpdate = true;
  return {
    group, sun, sunDir, trackOperators, environment: environment?.texture ?? null, glow, bodies,
    heads(list) { list.forEach((m, i) => { if (m.head === headState[i] || !bodies[1]) return; headState[i] = m.head; bodies[1].setMatrixAt(i, m.head ? m4.compose(at.set(m.x, m.y + 1.55, m.z), q.setFromAxisAngle(up, m.yaw + Math.PI), one) : gone); bodies[1].instanceMatrix.needsUpdate = sun.shadow.needsUpdate = true; }); },
    population(n) { sign?.(n); },
    /** 0 in the open, up to 1 deep inside a building. */
    indoor(x, y, z) { let k = 0; for (const [a, b, c, d, e, f] of manifest.indoor) if (x > a && x < d && y > b && y < e && z > c && z < f) k = Math.max(k, Math.min(1, Math.min(x - a, d - x, z - c, f - z) / 1.6)); return k; },
    zone(x, z) { for (const [name,a,b,c,d] of manifest.zones) if (x>=a && x<=b && z>=c && z<=d) return name; return ""; },
    /** `crowd`: whether any operator was drawn. Their shadow map is cleared once, then left alone while nobody is there. */
    update(dt, camera, height, crowd = true, motion = 1) {
      const time = breeze.value + dt;
      ship?.tick(time, motion);
      scans?.update(dt);
      if (scatter.strength > 0) {
        const { x, y, z } = camera.position, rooms = manifest.indoor; let deep = 0;
        for (let i = 0; i < rooms.length; i++) {
          const r = rooms[i];
          if (x > r[0] && x < r[3] && y > r[1] && y < r[4] && z > r[2] && z < r[5]) deep = Math.max(deep, Math.min(1, Math.min(x - r[0], r[3] - x, z - r[2], r[5] - z) / 1.6));
        }
        scatter.open += (1 - deep - scatter.open) * Math.min(1, dt * 7);
      }
      if (moving) { moving.shadow.autoUpdate = crowd; if (!crowd && peopled) moving.shadow.needsUpdate = true; peopled = crowd; }
      if (dressing.length) {
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        for (const pack of dressing) pack.update(frustum);
      }
      breeze.value = time; if (dust) { const u = dust.material.uniforms; u.eye.value.copy(camera.position); u.px.value = (height ?? 900) / 900 * 2.2; } glow.value = 9 * (1 + (Math.sin(time * 41) > .985 ? -.3 : 0) + Math.sin(time * 7) * .015); },
    setShadows(on, size = 4096) {
      size = Math.min(size, shadowLimit);
      if (sun.castShadow === on && sun.shadow.mapSize.x === size) return;
      sun.castShadow = on;
      if (moving) moving.castShadow = on;
      sun.shadow.needsUpdate = on;
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.setScalar(size); sun.shadow.map?.dispose(); sun.shadow.map = null;
      }
    },
    details,
    setTier(next) { queueWorld(next); ship?.configure(next); },
    dispose() {
      if (disposed) return;
      disposed=true;
      queueWorld(null); // The decoded scene is cached across matches.
      ship?.dispose();
      if (viewer) viewer.layers.mask = originalLayers;
      moving?.shadow.dispose();
      for (const [m,[compile,key]] of patched) { m.onBeforeCompile = compile; m.customProgramCacheKey = key; }
      releaseFixtures?.(); releaseScenery?.(); releaseProps?.(); releaseVista?.();
      for (const pack of dressing) pack.dispose();
      dressing.length=0;
      relief?.dispose(); contact?.dispose(); scans?.dispose(); environment?.dispose();
      if (scene.userData.sunScatter === scatter) delete scene.userData.sunScatter;
      for (const o of owned) {
        o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose?.(); o.dispose?.();
      }
      // Keep the decoded assets for rematches. Release their GPU allocations
      // here because the stage only traverses objects still in the scene.
      if (art) {
        const textures=new Set([art.sky,art.shade,art.hdr,art.light,dome.material.uniforms.clouds.value]);
        art.scene.traverse(o=>{
          if (!o.isMesh) return;
          o.geometry.dispose();
          for (const t of Object.values(o.material)) if (t?.isTexture) textures.add(t);
          o.material.dispose();
          delete o.material.userData.after;
          delete o.material.userData.ready;
          delete o.material.userData.uniforms;
        });
        for (const t of textures) t?.dispose();
        for (const mesh of mounted) mesh.removeFromParent();
        if (batched) art.props?.removeFromParent();
        art.scene.removeFromParent();
      }
      dome.geometry.dispose(); dome.material.dispose(); sun.shadow.dispose(); group.removeFromParent();
      if (scene.environment === environment?.texture) scene.environment = null;
    },
  };
}
