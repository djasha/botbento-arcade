// Pepper's coat. Each skin is drawn as a stack of thin layers, from the tips
// down to the undercoat, and a strand map decides which hairs reach each one.
// Every part is one instanced draw. Nothing here affects the race.
import * as T from "three";
import { lookAlive } from "./eyes.js";

const CELLS = 64;

// One tile of hair: how tall each strand stands, its own shade, and the
// direction away from its core, so a strand is lit as a fine round fibre.
export function strandMap(size = 512) {
  const hash = (x, y, k) => {
    let n = Math.imul((x + CELLS) % CELLS, 374761393) ^ Math.imul((y + CELLS) % CELLS, 668265263) ^ Math.imul(k, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const strands = Array.from({ length: CELLS * CELLS }, (_, i) => {
    const x = i % CELLS, y = (i / CELLS) | 0, at = (k) => hash(x, y, k);
    // Neighbouring hairs gather into loose locks of a shared height and tone.
    const a = (x / CELLS) * Math.PI * 2, b = (y / CELLS) * Math.PI * 2;
    const lock = 0.5 + 0.27 * Math.sin(5 * a + 2.1 * Math.sin(3 * b)) * Math.cos(6 * b + Math.sin(4 * a)) + 0.23 * Math.sin(11 * a - 7 * b + 2 * Math.cos(4 * b));
    return [x + 0.5 + 0.8 * (at(1) - 0.5), y + 0.5 + 0.8 * (at(2) - 0.5), (0.52 + 0.48 * at(3) ** 0.7) * (0.66 + 0.34 * lock), 0.7 + 0.3 * at(4), 0.4 * at(5) + 0.6 * lock];
  });
  const data = new Uint8Array(size * size * 4), scale = CELLS / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + 0.5) * scale, v = (j + 0.5) * scale, cx = u | 0, cy = v | 0;
    let best = 0, tone = 0.5, dx = 0, dy = 0;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
      const s = strands[((cy + b + CELLS) % CELLS) * CELLS + ((cx + a + CELLS) % CELLS)];
      const x = u - s[0] + (cx + a < 0 ? CELLS : cx + a >= CELLS ? -CELLS : 0), y = v - s[1] + (cy + b < 0 ? CELLS : cy + b >= CELLS ? -CELLS : 0);
      const d = Math.hypot(x, y) / s[3], h = s[2] * (1 - d ** 1.4);
      if (h > best) { best = h; tone = s[4]; dx = x / s[3]; dy = y / s[3]; }
    }
    data.set([best * 255, tone * 255, 127.5 + 127 * Math.max(-1, Math.min(1, dx)), 127.5 + 127 * Math.max(-1, Math.min(1, dy))], (j * size + i) * 4);
  }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const vertexShader = /* glsl */ `
attribute vec4 fur;      // where the hair is combed, and its length
attribute vec3 root;     // rest position, so strands never swim
attribute vec2 mark;     // share of cream in the coat, baked shade
uniform float layers, scale;
varying vec3 vTint, vRoot, vFace, vNormal2, vComb, vEye;
varying vec3 vMark;
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main(){
  #ifdef WISP
    float h = fur.w;
  #else
    float h = 1.-float(gl_InstanceID)/max(1.,layers-1.);
  #endif
  vTint = color; vRoot = root; vFace = normal*(.004+fur.w); vMark = vec3(mark, h);
  vec3 objectNormal = normal;
  #include <defaultnormal_vertex>
  vNormal2 = normalize(transformedNormal);
  vec3 comb = mat3(modelViewMatrix)*fur.xyz;
  float lean = length(fur.xyz);
  comb = normalize(comb+vec3(1e-5))*lean;
  vComb = normalize(comb+vNormal2*.001);
  vec4 mvPosition = modelViewMatrix*vec4(position,1.);
  #ifndef WISP
    // A slow wander in the grooming keeps it from looking machine-brushed.
    vec3 stray = vec3(sin(root.y*2.3+root.z*1.1),sin(root.z*2.9+root.x*1.7),sin(root.x*2.1+root.y*2.7));
    comb += (stray-vNormal2*dot(stray,vNormal2))*.2*lean;
    float len = fur.w*scale;
    mvPosition.xyz += vNormal2*len*h*(1.-.34*lean*h)+comb*len*h*h;
  #endif
  vEye = -mvPosition.xyz;
  gl_Position = projectionMatrix*mvPosition;
  vec4 worldPosition = vec4(mvPosition.xyz*mat3(viewMatrix)+cameraPosition,1.);
  #include <shadowmap_vertex>
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */ `
varying vec3 vTint, vRoot, vFace, vNormal2, vComb, vEye;
varying vec3 vMark;
uniform sampler2D strands;
uniform float density, texel, layers;
uniform mat3 normalMatrix;
uniform vec3 cream, room[4];
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main(){
  float h = vMark.z, far = length(vEye);
  vec3 n = normalize(vNormal2), eye = vEye/far;
  #ifdef WISP
    float tone = .5+.5*fract(vRoot.x*7.3+vRoot.y*3.1);
    vec4 hair = vec4(1.,tone,.5,.5);
    vec3 face = vec3(0.);
    float cover = 1.;
  #else
    // Pick the flattest of three projections. The level comes from distance
    // rather than derivatives, which would draw a line along each change.
    vec3 a = abs(vFace);
    bool x = a.x>a.y && a.x>a.z, y = !x && a.y>a.z;
    vec2 uv = (x ? vRoot.yz : y ? vRoot.xz : vRoot.xy)*density;
    float level = log2(max(1.,texel*far/max(.3,abs(dot(n,eye)))));
    vec4 hair = textureLod(strands,uv,min(level,level*.5+1.2));
    vec2 side = hair.ba*2.-1.;
    vec3 face = x ? vec3(0.,side) : y ? vec3(side.x,0.,side.y) : vec3(side,0.);
    face = normalMatrix*face;
    float cover = h<=0. ? 1. : clamp((hair.r-h)/max(.035,fwidth(hair.r)*.75)+.5,0.,1.);
    // Bare skin, such as the lash line, has no layers above it.
    if(h>0.) cover *= smoothstep(.006,.03,length(vFace)-.004);
    #ifdef SOFT
      if(cover<.06) discard;
    #else
      if(cover<.5) discard;
    #endif
  #endif
  float white = smoothstep(.34,.66,vMark.x+(hair.g-.5)*.62*(1.-abs(vMark.x*2.-1.)));
  vec3 tint = mix(vTint*(.76+.48*hair.g),cream*(.9+.16*hair.g),white);
  float deep = mix(mix(.5,.72,white),1.,smoothstep(.0,.75,h));
  tint *= deep*(1.08+.2*h);
  vec3 strand = normalize(mix(n,vComb,.62)+face*.25);
  vec3 bent = normalize(n+vComb*.16+face*.3);
  // Soft house light from the whole room, darker where parts of her meet.
  vec3 away = inverseTransformDirection(bent,viewMatrix);
  vec3 ambient = max(vec3(0.),room[0]+room[1]*away.x+room[2]*away.y+room[3]*away.z);
  #if NUM_HEMI_LIGHTS > 0
    ambient += getHemisphereLightIrradiance(hemisphereLights[0],bent)*RECIPROCAL_PI;
  #endif
  ambient *= vMark.y;
  vec3 light = ambient*tint, sheen = vec3(0.);
  float edge = 1.-max(0.,dot(n,eye)), halo = edge*edge*edge;
  #if NUM_DIR_LIGHTS > 0
    float lit = getShadowMask()*mix(1.,vMark.y,.6);
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vec3 dir = directionalLights[i].direction;
      vec3 power = directionalLights[i].color*RECIPROCAL_PI*(i==0?lit:1.);
      float facing = dot(bent,dir), wrap = max(0.,(facing+.38)/1.38);
      light += power*tint*wrap*mix(wrap,1.,.35);
      // Two soft highlights run across the lie of the hair.
      vec3 mid = normalize(dir+eye);
      float a1 = dot(strand,mid), a2 = dot(normalize(strand+n*.32),mid);
      float band = max(0.,facing+.25)*(.25+.75*h);
      sheen += power*band*(pow(max(0.,1.-a1*a1),26.)*.05+pow(max(0.,1.-a2*a2),9.)*tint*.34);
      // Light leaks through the tips on the far side.
      sheen += power*halo*h*max(0.,dot(-eye,dir)*.5+.5)*tint*.9;
    }
  #endif
  sheen += ambient*halo*(.25+.5*h)*mix(tint,vec3(luminance(tint))*vec3(.9,1.,1.16),.4);
  gl_FragColor = vec4(light+sheen,cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function material(map, ambient, layers, soft, wisp) {
  const m = new T.ShaderMaterial({
    name: wisp ? "kitten-wisps" : "kitten-coat",
    vertexShader,
    fragmentShader,
    uniforms: T.UniformsUtils.merge([T.UniformsLib.lights, T.UniformsLib.fog, {
      strands: { value: null }, density: { value: 0.64 }, texel: { value: 1 }, layers: { value: layers }, scale: { value: 1 },
      cream: { value: new T.Color("#fff3df") }, room: { value: ambient.map((c) => new T.Vector3(...c)) },
    }]),
    defines: { ...(soft && !wisp ? { SOFT: 1 } : {}), ...(wisp ? { WISP: 1 } : {}) },
    vertexColors: true,
    lights: true,
    fog: true,
    side: wisp ? T.DoubleSide : T.FrontSide,
  });
  m.alphaToCoverage = soft && !wisp;
  m.uniforms.strands.value = map;
  return m;
}

// Every second loose hair, for small machines. Each is five triangles.
function thin(wisp) {
  const { array } = wisp.index;
  if (!wisp.userData.thin) wisp.setIndex(Array.from(array).filter((_, i) => (i / 15) & 1));
  wisp.userData.thin = true;
}

// Swap the plain skins for the layered coat. `see` picks how many layers this
// camera can tell apart, so a distant Pepper costs next to nothing.
export function groom(cat, { layers = 16, soft = true, step = 3.2, least = 5, density = 0.64, ambient = [[0.5, 0.5, 0.5], [0, 0, 0], [0, 0, 0], [0, 0, 0]] } = {}) {
  const map = strandMap();
  const coat = material(map, ambient, layers, soft, false), wisps = material(map, ambient, layers, soft, true);
  // Short hair on the paws, legs and back reads just as well with fewer layers.
  const short = material(map, ambient, layers, soft, false), coats = [coat, short];
  const skins = new Map(), spot = new T.Vector3();
  for (const c of coats) c.uniforms.density.value = density;
  cat.updateMatrixWorld(true);
  for (const c of coats) c.uniforms.scale.value = cat.getWorldScale(spot).x;
  cat.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.attributes.fur) return;
    mesh.material.dispose();
    if (mesh.name.startsWith("cat-wisps")) { mesh.material = wisps; if (!soft) thin(mesh.geometry); return; }
    const skin = new T.InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) skin.setAttribute(name, attribute);
    skin.setIndex(mesh.geometry.index);
    skin.boundingSphere = mesh.geometry.boundingSphere?.clone() ?? null;
    if (!skin.boundingSphere) skin.computeBoundingSphere();
    skin.boundingSphere.radius += 0.6;
    skin.instanceCount = layers;
    mesh.geometry = skin;
    mesh.material = /skull|ear|lid/.test(mesh.name) ? coat : short;
    // The shadow map only needs her outline once.
    let count;
    mesh.onBeforeShadow = () => { count = skin.instanceCount; skin.instanceCount = 1; };
    mesh.onAfterShadow = () => { skin.instanceCount = count; };
    skins.set(skin, mesh.material);
  });
  const head = cat.getObjectByName("cat-head");
  const tile = 512 * density, longest = 0.44;
  let most = layers;
  const focus = lookAlive(cat, ambient);
  return {
    limit(count) { most = Math.max(4, Math.min(layers, count)); },
    see(view, pixels) {
      const zoom = pixels / (2 * Math.tan((view.fov * Math.PI) / 360)), far = Math.max(2, head.getWorldPosition(spot).distanceTo(view.position) - 4);
      const n = Math.round(Math.min(most, Math.max(least, (longest * zoom) / far / step)));
      coat.uniforms.layers.value = n;
      short.uniforms.layers.value = layers > 12 ? n : Math.max(3, Math.round(n * 0.7));
      for (const c of coats) c.uniforms.texel.value = tile / (zoom * c.uniforms.scale.value);
      for (const [skin, c] of skins) skin.instanceCount = c.uniforms.layers.value;
      focus();
    },
    dispose() { map.dispose(); },
  };
}
