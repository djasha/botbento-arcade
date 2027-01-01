import { BufferAttribute, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { artPack, offline } from "../../art.js";
import { textureQuality } from "./assets.js";

// [x, waterline, z, yaw]. The model points down +Z. Keep the whole rig
// seaward of the playable bounds, including the Maglev viaduct and freighters.
const moorings = {
  verdantnexus: [-40, -.09, 289.4, -1.67],
  neorebirth: [12, -3, 102, 2.22],
  coastalmeridian: [-10, -.83, 68, -2.26],
};

// The ocean reflects the sky but has no scene colour to reflect the hull.
// A soft, rippled contact shadow stays level as the separate hull rolls.
function waterShadow(position, yaw) {
  const mesh = new Mesh(new PlaneGeometry(22, 34).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    uniforms: { hull: { value: position } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec3 hull;
      void main() {
        float wave = sin(3.1*p.x + 1.7*p.y + 5.*hull.y) + .5*sin(6.7*p.y - 4.2*p.x - 5.*hull.y);
        float edge = length((p + vec2(0., .65)) / vec2(5.4, 10.3)) + .035*wave;
        float shade = 1. - smoothstep(.76, 1.55, edge);
        float foam = (1. - smoothstep(.0, .07, abs(edge - 1.))) * max(.0, wave);
        gl_FragColor = vec4(vec3(.004, .017, .033) + foam*vec3(.23, .36, .42), shade*.82);
      }`,
  }));
  mesh.position.copy(position);
  mesh.position.y += .006;
  mesh.rotation.y = yaw;
  return mesh;
}

// The ship was lit by two cascades that each carry full sunlight, see below.
const halved = `
  #include <lights_fragment_end>
  reflectedLight.directDiffuse *= .5;
  reflectedLight.directSpecular *= .5;`;

// Timber, paint and canvas share one atlas and one draw. The sails own its top
// left corner (scripts/blockzero/sunny_ship.py), so UVs alone tell them apart.
// `vShip` is metres on the ship with its load line at zero: the damp belongs
// to the planks and rides with them, while the swell moves past.
const shipNoise = /* glsl */`
  uniform vec3 uShipSun,uShipBeam;
  varying vec3 vShip;
  float shipHash(vec2 p){ p=fract(p*vec2(.1031,.1137)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*19.19); }
  float shipNoise(vec2 p){
    vec2 i=floor(p),f=fract(p); f*=f*(3.-2.*f);
    return mix(mix(shipHash(i),shipHash(i+vec2(1.,0.)),f.x),mix(shipHash(i+vec2(0.,1.)),shipHash(i+1.),f.x),f.y);
  }
  float shipSharp(vec2 q){ vec2 w=fwidth(q); return 1.-smoothstep(.25,.8,max(w.x,w.y)); }
`;
const shipSurface = /* glsl */`
  vec2 atlas=vMapUv*1024.;
  float flag=step(atlas.x,447.)*step(250.,atlas.y)*step(atlas.y,490.);
  float square=step(atlas.x,896.)*step(atlas.y,250.);
  float gaff=step(582.,atlas.x)*step(atlas.x,600.)*step(615.,atlas.y)*step(atlas.y,635.);
  float canvas=max(square,max(flag,gaff));
  float sheet=1.,damp=0.;
  if(square>.5){
    // Both sheets are mirrored halves, 24 to 224 texels from leech to mast.
    vec2 cloth=vec2(mod(atlas.x,448.),atlas.y);
    float strip=mod(cloth.x,36.);
    float seam=1.-smoothstep(1.1,2.9,abs(strip-1.));
    float hem=1.-smoothstep(1.5,7.,min(cloth.x-24.,min(cloth.y-16.,236.-cloth.y)));
    float stitch=seam*smoothstep(.1,.5,sin(atlas.y*2.9))*shipSharp(vec2(atlas.y*.46));
    // Warp and weft up close, slubs in the yarn from the quay.
    vec2 yarn=atlas*2.3;
    float weave=sin(yarn.x*6.2832)*sin(yarn.y*6.2832)*shipSharp(yarn);
    float slub=shipNoise(atlas*vec2(.34,2.1))+shipNoise(atlas.yx*vec2(.3,1.7)+9.)-1.;
    float stain=shipNoise(atlas*.021+4.)-.5;
    sheet=clamp(1.-.5*seam-.62*hem+.2*slub+.14*weave+.26*stain,.12,1.35);
    diffuseColor.rgb*=1.+.11*slub+.08*weave+.1*stain;
    diffuseColor.rgb*=mix(vec3(1.),vec3(.67,.58,.48),clamp(.62*seam+.3*stitch+.5*hem,0.,1.));
  }else if(canvas<.5){
    // Run-off darkens the planks in long streaks. The line of the last high
    // swell wanders, and dries to a pale crust of salt.
    vec2 plank=vec2(vShip.x*.6+vShip.z,vShip.y);
    float streak=shipNoise(plank*vec2(3.1,.33))*.65+shipNoise(plank*vec2(9.7,.71)+5.)*.35;
    float fibre=shipNoise(plank*vec2(2.3,37.))-.5;
    float hull=1.-smoothstep(4.6,6.2,vShip.y);
    diffuseColor.rgb*=1.-hull*.34*smoothstep(.44,.83,streak);
    diffuseColor.rgb*=1.+.2*fibre*shipSharp(plank*vec2(2.3,37.));
    float tide=vShip.y+.42*(streak-.5)+.11*sin(plank.x*1.3)+.06*sin(plank.x*3.7+1.);
    damp=1.-smoothstep(.95,1.5,tide);
    float salt=smoothstep(1.2,1.5,tide)*(1.-smoothstep(1.55,1.95,tide))*smoothstep(.35,.7,streak);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.49,.45),salt*.2);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.24,.27,.29),damp);
    diffuseColor.rgb+=vec3(.004,.016,.007)*(1.-smoothstep(.1,.7,tide));
  }
`;
// Lamp glass centres on one side, in the same metres. The other side mirrors it.
const shipLight = /* glsl */`{
  vec3 L=normalize((viewMatrix*vec4(uShipSun,0.)).xyz),V=normalize(vViewPosition);
  float grazing=1.-clamp(dot(normal,V),0.,1.);
  if(canvas>.5){
    // backlitSSS: sun on the far face soaks through the sheet, and flares
    // where the eye looks along the beam. Shadow maps call this side dark.
    float behind=smoothstep(-.06,.72,-dot(normal,L));
    float through=pow(clamp(dot(V,-L),0.,1.),3.5);
    vec3 fibres=diffuseColor.rgb*vec3(1.05,.8,.53)+.05*square*vec3(1.,.55,.2);
    outgoingLight+=fibres*uShipBeam*behind*(.13+.3*through)*sheet*(1.-.45*gaff);
  }else{
    vec3 up=(vec4(normal,0.)*viewMatrix).xyz;
    vec3 air=vec3(.42,.5,.64);
    #ifdef USE_FOG
      air=mix(air*dot(fogColor,vec3(.4)),fogColor,.55);
    #endif
    float fresnel=pow(grazing,4.);
    float rails=smoothstep(2.2,5.4,vShip.y)*(.45+.55*clamp(up.y+.35,0.,1.));
    float sunward=smoothstep(-.1,.6,dot(normal,L));
    outgoingLight+=(air*.5+uShipBeam*.07*sunward)*fresnel*rails*(.35+.65*sqrt(diffuseColor.rgb));
    outgoingLight+=air*damp*(.012+.3*pow(grazing,4.));
  }
  vec3 side=vec3(abs(vShip.x),vShip.yz),spill=vec3(0.);
  vec3 a=side-vec3(4.38,6.22,-8.13),b=side-vec3(5.28,6.22,-5.39),c=side-vec3(5.12,7.3,4.02),d=side-vec3(5.12,7.3,5.39);
  float glow=exp(-2.6*dot(a,a))+exp(-2.6*dot(b,b))+exp(-2.6*dot(c,c))+exp(-2.6*dot(d,d));
  outgoingLight+=diffuseColor.rgb*vec3(3.4,1.25,.27)*glow*(1.-.7*canvas);
}`;

function dressHull(material, place, light, cascades) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, light, { uShip: { value: place } });
    shader.vertexShader = "uniform mat4 uShip; varying vec3 vShip;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShip=(uShip*vec4(position,1.)).xyz;");
    let f = shipNoise + shader.fragmentShader
      .replace("#include <map_fragment>", "#include <map_fragment>\n" + shipSurface)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.17,damp*.88);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance*=diffuseColor.rgb;")
      .replace("#include <opaque_fragment>", shipLight + "\n#include <opaque_fragment>");
    if (cascades) f = f.replace("#include <lights_fragment_end>", halved);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => "bz:sunny:hull-sails" + (cascades ? "-halved" : "");
}

// The eight lamps are one batch. Give each vertex its place around its own
// flame, so the glass can show a filament from any side. Positions span 13 m a
// unit: a lamp is .03 across corners and the nearest two stand .1 apart.
function lampCentres(geometry) {
  const at = geometry.attributes.position, near = .06, lamps = [], owner = [], p = new Vector3();
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i);
    let lamp = lamps.find(l => l.first.distanceTo(p) < near);
    if (!lamp) lamps.push(lamp = { first: p.clone(), low: p.clone(), high: p.clone() });
    lamp.low.min(p); lamp.high.max(p);
    owner.push(lamp);
  }
  const data = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const { low, high } = owner[i];
    p.fromBufferAttribute(at, i).addScaledVector(low, -.5).addScaledVector(high, -.5).toArray(data, i * 3);
  }
  geometry.setAttribute("flame", new BufferAttribute(data, 3));
}
function dressLanterns(material, cascades) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute vec3 flame; varying vec3 vFlame,vCage;\n" + shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCage=flame; vFlame=mat3(modelViewMatrix)*flame;");
    let f = "varying vec3 vFlame,vCage;\n" + shader.fragmentShader
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // hotCore: how near the line of sight passes the flame, in metres.
        float reach=length(cross(vFlame,normalize(vViewPosition)));
        float hotCore=exp(-230.*reach*reach);
        float halo=exp(-9.*reach);
        float turn=atan(vCage.z,vCage.x)*6.,bar=smoothstep(.9,.985,cos(turn))*(1.-smoothstep(.5,2.,fwidth(vCage.x+vCage.z)*120.));
        totalEmissiveRadiance=(totalEmissiveRadiance*(.22+1.05*halo)+vec3(1.,.94,.8)*17.*hotCore)*(1.-.82*bar);`);
    if (cascades) f = f.replace("#include <lights_fragment_end>", halved);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => "bz:sunny:lanterns" + (cascades ? "-halved" : "");
}

// Each attachment owns its decode. Never put these resources in the shared
// map atlas cache, where a rematch could still be using them during disposal.
async function loadShip() {
  return (await artPack("./blockzero/").model("tex/sunny")).scene;
}

// Direction and colour of the arena's own sun or moon. They never move in play.
function beam({ position, target, color, intensity = 1 }) {
  const toward = new Vector3(0, 1, 0);
  if (position && target) toward.subVectors(position, target.position).normalize();
  return { uShipSun: { value: toward }, uShipBeam: { value: new Color(1, 1, 1).copy(color ?? { r: 1, g: 1, b: 1 }).multiplyScalar(intensity) } };
}

function release(root) {
  root.removeFromParent();
  const resources = new Set(), images = new Set();
  root.traverse(({ geometry, material }) => {
    if (!material) return;
    resources.add(geometry);
    resources.add(material);
    for (const t of Object.values(material)) if (t?.isTexture) {
      resources.add(t);
      images.add(t.image);
    }
  });
  for (const resource of resources) resource.dispose();
  for (const image of images) image?.close?.();
}

export function harborShip({ id, group, details, renderer, sun, tier, load = loadShip }) {
  if (!Object.hasOwn(moorings, id) || offline()) return null;
  const [x, y, z, yaw] = moorings[id];
  let ship, shadow, started = false, pending = false, disposed = false;
  const enabled = () => tier === "medium" || tier === "high" || tier === "ultra";

  async function stream() {
    if (disposed || !enabled() || ship || pending) return;
    pending = true;
    try {
      const root = await load();
      if (disposed || !enabled()) return release(root);
      textureQuality(renderer, root);
      // The two cascade lights were installed before this material streamed.
      // Correct for both contributing full sunlight outside the cascade pass.
      // Place every mesh on the ship before the ship is placed on the map.
      root.updateMatrixWorld(true);
      const light = beam(sun), cascades = !sun.visible;
      root.traverse(({ geometry, material, matrixWorld }) => {
        if (!material) return;
        if (material.map) {
          // A soft fill for the shaded side. The shader tints it with the
          // weathered atlas colour, which would otherwise show through the damp.
          material.emissive.setRGB(.15, .12, .095);
          dressHull(material, matrixWorld.clone(), light, cascades);
        } else {
          lampCentres(geometry);
          dressLanterns(material, cascades);
        }
      });
      root.name = "Thousand Sunny";
      root.position.set(x, y, z);
      root.rotation.set(0, yaw, 0, "YXZ");
      shadow = waterShadow(root.position, yaw);
      group.add(root, shadow);
      ship = root;
    } finally {
      pending = false;
    }
  }

  function clear() {
    if (!ship) return;
    release(ship);
    release(shadow);
    ship = shadow = null;
  }

  details.add(() => {
    started = true;
    return stream();
  });
  return {
    configure(next) {
      if (disposed || tier === next) return;
      tier = next;
      if (!enabled()) clear();
      if (started && enabled()) stream().catch(() => {});
    },
    tick(time, motion = 1) {
      if (!ship) return;
      ship.position.y = y + .18 * motion * Math.sin(.91 * time);
      ship.rotation.set(.018 * motion * Math.sin(.73 * time + .8), yaw,
                        .026 * motion * Math.sin(1.07 * time + .35), "YXZ");
    },
    dispose() {
      disposed = true;
      clear();
    },
  };
}
