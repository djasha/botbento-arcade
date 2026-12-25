// Three venues, each with a backstage atelier at the origin and a catwalk set RUNWAY_Z
// behind it. One fixed set of lights serves both, so a scene change never recompiles shaders.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createContactShadow, createMirror, MIRROR, translucent, useFilmic } from "../../pbr-craft.js";
import { detailPalette } from "../../world-craft.js";
import { pipeline } from "./pipeline.js";
import { copyTexture } from "../../art.js";
import { APPLAUD, FILM, SEAT, couture, freeze, tint } from "./models.js";
import { garment, generatedGuest } from "./generated.js";
import { garland } from "./flowers.js";
import { ROOM, SPOTS, STATIONS } from "./sim.js";
import { DYES } from "./wardrobe.js";

export const RUNWAY_Z = -70, DECK = .46, FRONT = 5.6, BACK = -8.6, HALF = 1.95;
const TAU = Math.PI * 2, clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;
const LOOKS = {
  "grand-atelier": { sky: "#f3dcc8", fog: ["#ecd2c2", 26, 80], env: .62, sun: ["#ffe2b4", 2.5, [-5, 9, 4]], fill: ["#ffeedd", "#a8745f", .75], rim: ["#ffc9d8", 1.1], floor: ["parquet", "#a98a70", 2.0, .42], wall: ["plaster", "#f3e2d2"], accent: "#e9b45c", neon: "#ffd9a0", drape: "#d98a96", beam: "#ffe3b5", rug: ["#f3e9da", "#d9a59b", "#c9a05c"], show: { sun: .55, env: .46, fill: .95 }, bloom: .34, exposure: .90, guests: .5 },
  "shibuya-prism": { sky: "#0b0718", fog: ["#150a2c", 18, 64], env: .42, sun: ["#c9c2ff", 1.7, [-4, 9, 5]], fill: ["#7f6bff", "#2a0f3e", .85], rim: ["#19e6ff", 2.2], floor: ["terrazzo", "#57506f", 2.6, .16], wall: ["plaster", "#2a2148"], accent: "#ff3fb4", neon: "#19e6ff", drape: "#7a46b8", beam: "#c77bff", rug: ["#cfc4e6", "#8a5fd0", "#f0a9d6"], show: { sun: .35, env: .26, fill: .5 }, bloom: .5, exposure: 1, guests: .5 },
  "riviera-terrace": { sky: "#e98a66", fog: ["#c9746c", 50, 330], env: .42, sun: ["#ffb070", 2.7, [-6, 5.2, 1.5]], fill: ["#ffbfa6", "#4b3f78", .7], rim: ["#8fb4ff", 1.5], floor: ["terrazzo", "#d79f7b", 3, .4], wall: ["plaster", "#fff0dd"], accent: "#ff7d4a", neon: "#ffd08a", drape: "#e8764f", beam: "#ffd49a", rug: ["#f6ead6", "#d9775a", "#4f8f8c"], show: { sun: .5, env: .62, fill: .62 }, bloom: .36, exposure: .84, guests: .55 },
};

const NOISE = `float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;

/** Projects texture coordinates in metres so every block shares one material scale. */
function metres(g, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); uv[i * 2] = (ax > ay && ax > az ? p.getZ(i) : p.getX(i)) / scale; uv[i * 2 + 1] = (ay >= ax && ay >= az ? p.getZ(i) : p.getY(i)) / scale; }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2)); return g;
}
const place = (g, x = 0, y = 0, z = 0, ry = 0, s = 1) => { if (s !== 1) g.scale(s, s, s); if (ry) g.rotateY(ry); return g.translate(x, y, z); };
const box = (w, h, d, x, y, z, ry) => place(new T.BoxGeometry(w, h, d), x, y, z, ry);
const rod = (r, h, x, y, z, n = 14, r2 = r) => place(new T.CylinderGeometry(r2, r, h, n), x, y, z);
const turned = (profile, n = 40) => new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), n);
/** Collects static parts per material and merges each pile into one draw call. */
class Kit {
  constructor() { this.piles = new Map(); }
  add(material, ...gs) { const pile = this.piles.get(material) ?? this.piles.set(material, []).get(material); for (let g of gs) { if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k) && !(k === "color" && material.vertexColors)) g.deleteAttribute(k); pile.push(g); } return this; }
  build(root, cast = true, show = null) {
    // Rails, light strips, seats and untextured trim use one vertex-colour batch.
    const solid = [];
    for (const [m, parts] of this.piles) {
      if (m.map || m.transparent || !m.color || m.userData.own) continue;
      this.piles.delete(m);
      const g = mergeGeometries(parts), count = g.attributes.position.count;
      const colors = m.vertexColors ? g.attributes.color.array : new Float32Array(count * 3), finish = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        if (!m.vertexColors) m.color.toArray(colors, i * 3);
        // A glow of `true` is a lamp; a fraction lets that much light through, as petals do.
        finish[i * 3] = m.roughness ?? 1; finish[i * 3 + 1] = m.metalness ?? 0; finish[i * 3 + 2] = +(m.userData.glow ?? 0);
      }
      g.setAttribute("color", new T.BufferAttribute(colors, 3)); g.setAttribute("finish", new T.BufferAttribute(finish, 3));
      solid.push(g);
    }
    if (solid.length) {
      const trim = show ? showTrim(show) : new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide });
      if (!show) trim.onBeforeCompile = s => {
        s.vertexShader = "attribute vec3 finish; varying vec3 surface;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nsurface=finish;");
        s.fragmentShader = "varying vec3 surface;\n" + s.fragmentShader
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor=surface.x;")
          .replace("#include <metalnessmap_fragment>", "float metalnessFactor=surface.y;")
          // Polished metal keeps some of its own colour where the room behind the camera is dark.
          .replace("#include <opaque_fragment>", "outgoingLight+=vColor.rgb*surface.y*.16;\noutgoingLight=mix(outgoingLight,vColor.rgb,surface.z);\n#include <opaque_fragment>");
      };
      this.piles.set(trim, solid);
    }
    for (const [m, gs] of this.piles) { const mesh = new T.Mesh(metres(mergeGeometries(gs), m.userData.metres ?? 1), m); mesh.castShadow = cast && !m.transparent && !m.userData.glow; mesh.receiveShadow = !m.userData.glow; root.add(mesh); gs.forEach((g) => g.dispose()); } this.piles.clear(); return root; }
}
// The runway rig is fixed. Shade its thin rails, brass and bulbs at their
// vertices, keeping the moving specular glint without sampling the HDR room.
function showTrim(look) {
  return new T.ShaderMaterial({
    vertexColors: true, side: T.DoubleSide,
    uniforms: {
      key: { value: new T.Color(look.sun[0]).multiplyScalar((look.sun[1] * look.show.sun + 1.85) / Math.PI) },
      fill: { value: new T.Color(look.fill[0]).multiplyScalar(.28) },
      rim: { value: new T.Color(look.rim[0]).multiplyScalar(look.rim[1] / Math.PI) },
    },
    vertexShader: `attribute vec3 finish; uniform vec3 key,fill,rim; varying vec3 lit;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        vec3 v=normalize(cameraPosition-p.xyz), l=normalize(vec3(-3.,6.,7.));
        vec3 diffuse=fill+key*max(dot(normal,l),0.)+rim*max(dot(normal,normalize(vec3(5.,5.,-9.))),0.);
        float edge=1.-abs(dot(normal,v)), metal=finish.y;
        float glint=pow(max(0.,dot(normal,normalize(l+v))),mix(72.,6.,finish.x));
        vec3 c=color*(diffuse*(1.-metal*.65)+metal*(.24+edge*edge*.55));
        c+=key*mix(vec3(.06),color,metal)*glint*2.;
        float core=pow(max(0.,dot(normal,v)),5.)*step(1.8,max(color.r,max(color.g,color.b)));
        lit=mix(c,color+core*(color+vec3(1.,.84,.6)),finish.z);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: "varying vec3 lit; void main(){ gl_FragColor=vec4(lit,1.); }",
  });
}

/** A plump upholstered block: a box whose edges are rolled over. */
function cushion(w, h, d, x, y, z) {
  const g = new T.BoxGeometry(w, h, d, 4, 3, Math.max(4, Math.ceil(d * 1.6))), p = g.attributes.position, r = Math.min(w, h) * .42, v = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.set(clamp(v.x, r - w / 2, w / 2 - r), clamp(v.y, r - h / 2, h / 2 - r), clamp(v.z, r - d / 2, d / 2 - r)); v.sub(c); if (v.lengthSq() > 1e-9) v.setLength(r); v.add(c); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g.translate(x, y, z);
}
function archShape(w, h, t, base = 0) { const s = new T.Shape(), r = w / 2, R = r + t; s.moveTo(-R, base); s.lineTo(-R, h); s.absarc(0, h, R, Math.PI, 0, true); s.lineTo(R, base); s.lineTo(r, base); s.lineTo(r, h); s.absarc(0, h, r, 0, Math.PI, false); s.lineTo(-r, base); return s; }
const arch = (w, h, t, d, seg = 24) => new T.ExtrudeGeometry(archShape(w, h, t), { depth: d, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 1, curveSegments: Math.ceil(seg * .6) }).translate(0, 0, -d / 2);
/** A wall with an arched doorway. */
function doorway(w, h, open, rise, d, round = false) { const s = new T.Shape(), o = new T.Path(), r = open / 2; s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h); if (round) s.absarc(0, h, w / 2, Math.PI, 0, true); s.lineTo(w / 2, h); s.lineTo(w / 2, 0); s.closePath(); o.moveTo(-r, .001); o.lineTo(-r, rise); o.absarc(0, rise, r, Math.PI, 0, true); o.lineTo(r, .001); o.closePath(); s.holes.push(o); return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -d); }
function drape(w, h, folds, depth = .13, gather = 0) {
  const g = new T.PlaneGeometry(w, h, folds * 7, 5), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w + .5, y = p.getY(i) / h + .5, pull = gather * Math.sin(clamp(y, 0, 1) * Math.PI) ** .7; p.setX(i, (x * (1 - pull) - .5) * w); p.setZ(i, Math.sin(x * folds * TAU) * depth * (.6 + .5 * (1 - y)) + Math.sin(x * folds * 2.3 * TAU + 1) * depth * .25); }
  g.computeVertexNormals(); return g;
}
const bulbs = (list, r = .045) => mergeGeometries(list.map(([x, y, z]) => place(new T.SphereGeometry(r, 6, 4), x, y, z)));

// Average colour of each scan. Dividing by it makes a surface average out to the tint asked for.
const MEAN = { marble: [177, 157, 123], parquet: [147, 112, 77], plaster: [143, 136, 122], terrazzo: [137, 109, 87], velvet: [173, 46, 73] };
function materials(assets, high, look) {
  const tex = assets?.textures, all = [];
  const keep = (m) => { all.push(m); return m; };
  const surf = (name, color, scale = 1, over = {}) => {
    const matte = name === "velvet" || name === "plaster";
    const m = keep(name === "plaster" ? new T.MeshLambertMaterial({ color, side: over.side ?? T.FrontSide })
      : new T.MeshStandardMaterial({ color, roughness: .6, ...over })); m.userData.metres = scale;
    if (tex) { const c = new T.Color(`rgb(${MEAN[name].join()})`); m.color.setRGB(m.color.r / c.r, m.color.g / c.g, m.color.b / Math.max(c.b, .05), T.LinearSRGBColorSpace); m.map = copyTexture(tex[name + "_diff"]); if (high && !matte) m.normalMap = copyTexture(tex[name + "_nor"]); if (matte) { m.emissive.set(color).multiplyScalar(.14); m.emissiveMap = m.map; } }
    return m;
  };
  const glow = (color, power = 1) => { const m = keep(new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) })); m.userData.glow = true; return m; };
  return {
    all, surf, glow,
    marble: surf("marble", "#fbf3ea", 2, { roughness: .13 }), gold: keep(new T.MeshStandardMaterial({ color: "#e6b768", metalness: .78, roughness: .27 })), dark: keep(new T.MeshStandardMaterial({ color: "#1d1626", roughness: .5, metalness: .3 })),
    velvet: surf("velvet", look.drape, .8, { side: T.DoubleSide, roughness: .85 }), wall: surf(look.wall[0], look.wall[1], 2.5), floor: surf(look.floor[0], look.floor[1], look.floor[2], { roughness: look.floor[3] * .8 }),
    bulb: glow("#fff0cf", 2.6), neon: glow(look.neon, 2.1), pink: glow(look.accent, 2),
    glass: keep(new T.MeshStandardMaterial({ color: "#e8f6ff", roughness: .04, transparent: true, opacity: .16, metalness: .1, depthWrite: false })), walnut: surf("parquet", "#6a4636", 1.3, { roughness: .3 }), white: keep(new T.MeshStandardMaterial({ color: "#fffaf2", roughness: .7 })),
  };
}

/** The studio floor. The atelier is drawn once into a plate, so its rug, window light, soft
 *  reflections and the contact shadow under every piece of furniture cost nothing per frame. */
function studioFloor(venue, look, M, back) {
  const m = M.surf(...look.floor.slice(0, 3), { roughness: look.floor[3] * .72 }), feet = [];
  const under = (x, z, w, d, round, dark) => feet.push(new T.Vector4(x, z, w, d), new T.Vector4(round, dark, 0, 0));
  for (const s of STATIONS) {
    if (s.type === "model") under(s.x, s.z, 1.02, 1.02, 1.02, .85); else if (s.type === "display") under(s.x, s.z, .39, .39, .39, .85); else if (s.type === "dye") under(s.x, s.z, .8, .8, .8, .85);
    else if (s.type === "rack") { under(s.x, s.z, .95, .30, .1, .34); under(s.x, s.z + .12, .37, .37, .37, .8); } else if (s.type === "sew") under(s.x, s.z, .82, .42, .1, .42); else under(s.x, s.z, 1.05, .55, .1, .46);
  }
  const X = ROOM.x + .75, Z = ROOM.z + .55; under(-X + .35, Z - .1, .85, .45, .2, .7); under(X - .5, Z - .1, .42, .42, .4, .7);
  if (venue !== "riviera-terrace") for (const x of [-5.77, 5.77]) under(x, back + .38, .72, .28, .1, .55);
  m.userData.own = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { feet: { value: feet }, ground: { value: new T.Color(look.rug[0]) }, motif: { value: new T.Color(look.rug[1]) }, line: { value: new T.Color(look.rug[2]) }, tubeA: { value: new T.Color(look.neon) }, tubeB: { value: new T.Color(look.accent) }, rails: { value: RACKS.map(s => new T.Vector2(s.x, s.z + .42)) }, sunlight: { value: new T.Color(look.sun[0]) } });
    s.vertexShader = "varying vec3 vAt;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;");
    s.fragmentShader = `varying vec3 vAt; uniform vec4 feet[${feet.length}]; uniform vec3 ground, motif, line, tubeA, tubeB, sunlight; uniform vec2 rails[${RACKS.length}];
      ${NOISE}
      float slab(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
      float ink(float d, float w){ float a=fwidth(d)*.8; return 1.-smoothstep(w-a,w+a,abs(d)); }
      float leaf(vec2 p, float l, float w){ p.x=abs(p.x); float d=length(vec2(p.x/w,p.y/l))-1.+.35*p.x/w; float a=fwidth(d); return 1.-smoothstep(-a,a,d); }
      vec2 turnTo(vec2 p, float n){ float a=atan(p.y,p.x), s=6.28318/n; a=mod(a+s*.5,s)-s*.5; return length(p)*vec2(sin(a),cos(a)); }
      // Cream wool: a lozenge field, a scrolled border and a petal medallion around each pedestal.
      vec3 rug(vec2 p, float d){
        vec2 g=p*vec2(1.5,1.5), c=abs(fract(g)-.5); float field=ink(c.x+c.y-.5,.018)*.55+ink(length(fract(g)-.5)-.09,.022)*.6;
        vec3 k=ground; k=mix(k,line,field*.55*step(d,-.44));
        vec2 m=vec2(abs(p.x)-2.55,p.y+.35); float r=length(m);
        k=mix(k,ground,1.-smoothstep(1.86,1.90,r));
        k=mix(k,motif,leaf(turnTo(m,20.)-vec2(0.,1.47),.24,.115)*.85); k=mix(k,ground,leaf(turnTo(m,20.)-vec2(0.,1.45),.14,.05));
        k=mix(k,line,max(ink(r-1.80,.022),max(ink(r-1.17,.03),leaf(turnTo(m,40.)-vec2(0.,1.86),.045,.03))));
        float band=1.-smoothstep(.0,.008,abs(d+.23)-.135); k=mix(k,motif,band);
        vec2 e=abs(p)-vec2(4.5,1.85); float along=e.y>e.x?p.x:p.y, across=d+.23; along*=2.5;
        float wave=ink(across-.05*sin(along*6.28318),.011), bud=leaf(vec2((fract(along*2.)-.5)*.2,across+.05*sin(along*6.28318+1.57)*0.),.05,.028);
        k=mix(k,ground,max(wave,bud)*band); k=mix(k,line,max(ink(d+.40,.014),ink(d+.07,.018)));
        float knots=.5+.5*sin(p.x*330.)*sin(p.y*330.), fade=noise(p*vec2(1.7,5.))*.6+noise(p*9.)*.4;
        return pow(k,vec3(1.35))*(.86+.14*fade)*(.93+.09*knots);
      }
` + s.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        #ifndef USE_MAP
        ${look.floor[0] === "parquet" ? "float col=vAt.x/.24, v=vAt.z+abs(fract(col*.5)*2.-1.)*.24, id=floor(v/.085); diffuseColor.rgb*=(.74+.42*hash(vec2(id,floor(col))))*(1.-.45*ink(fract(v/.085)-.5+.5*sign(.5-fract(v/.085)),.05))*(1.-.4*ink(fract(col)-.5+.5*sign(.5-fract(col)),.02));" : "vec2 chip=vAt.xz*11.; float chips=noise(chip)*noise(chip*1.7+9.); diffuseColor.rgb*=.84+.9*smoothstep(.30,.42,chips)-.25*smoothstep(.55,.62,noise(chip*1.3+31.));"}
        #endif
        ${look.floor[0] === "parquet" ? "diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),diffuseColor.rgb,.78);" : ""}
        vec2 at=vAt.xz-vec2(0.,.02); float edge=slab(at,vec2(4.5,1.85),.10), wool=1.-smoothstep(-.004,.006,edge);
        float fringe=step(4.5,abs(at.x))*step(abs(at.x),4.66)*step(abs(at.y),1.82)*smoothstep(.35,.6,.5+.5*sin(at.y*92.+sin(at.x*40.)));
        float dark=1.; for(int i=0;i<${feet.length};i+=2){ vec4 f=feet[i], g=feet[i+1]; float d=slab(vAt.xz-f.xy,f.zw,g.x); dark*=1.-g.y*(.55*exp(-max(d,0.)*13.)+.45*exp(-max(d,0.)*3.6)); }
        dark*=1.-.38*(1.-wool)*exp(-max(edge,0.)*26.);
        diffuseColor.rgb=mix(diffuseColor.rgb,rug(at,edge),wool); diffuseColor.rgb=mix(diffuseColor.rgb,ground*.92,fringe*(1.-wool));`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,max(wool,fringe));")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal=normalize(mix(normal,normalize(vNormal),wool*.8));")
      .replace("#include <opaque_fragment>", `
        vec3 ray=normalize(vAt-cameraPosition), up=inverseTransformDirection(normal,viewMatrix); float bare=1.-max(wool,fringe);
        // Follow the mirrored ray to the back wall and look up what stands there.
        ray=reflect(ray,normalize(mix(vec3(0.,1.,0.),up,.35))); float far=(${back.toFixed(2)}-vAt.z)/min(ray.z,-.05); vec2 hit=vAt.xy+ray.xy*far; float blur=.10+.05*far, veil=.30+.70*pow(1.-clamp(ray.y,0.,1.),2.);
        ${venue === "grand-atelier" ? `float bay=abs(mod(hit.x+1.45,2.9)-1.45); vec3 seen=vec3(1.,.90,.74)*(1.-smoothstep(.95-blur,.95+blur,bay))*smoothstep(1.1-blur,1.1+blur,hit.y)*(1.-smoothstep(3.6-blur,3.6+blur,hit.y))*step(abs(hit.x),7.3)*.62;`
    : venue === "shibuya-prism" ? `float lane=hit.x/1.65, tube=exp(-pow((fract(lane+.5)-.5)*1.65/(.05+blur*.55),2.)); vec3 seen=mix(tubeB,tubeA,mod(abs(floor(lane+.5)),2.))*tube*(1.-smoothstep(4.0,4.6,hit.y))*step(abs(lane),4.5)*1.15;`
    : `vec3 seen=mix(vec3(1.,.55,.30),vec3(.55,.30,.45),smoothstep(.9,6.,hit.y))*smoothstep(.8,1.3,hit.y)*.42;`}
        outgoingLight+=seen*bare*veil*dark;
        ${venue === "shibuya-prism" ? "" : `// Late sun through tall mullioned windows behind the camera.
        vec2 beam=mat2(.86,-.51,.51,.86)*vAt.xz; vec2 pane=vec2(mod(beam.x+.4,3.1)-1.55,mod(beam.y+3.2,7.4)-3.7); float light=(1.-smoothstep(-.10,.16,slab(pane,vec2(.92,2.7),.5)))*(.55+.45*smoothstep(.02,.12,abs(pane.x)))*(.6+.4*smoothstep(.02,.12,abs(mod(pane.y+.6,1.2)-.6)));
        outgoingLight*=1.+sunlight*light*.30;`}
        // Warm pools under the picture lights.
        float pool=0.; for(int i=0;i<${RACKS.length};i++){ vec2 d=(vAt.xz-rails[i])*vec2(1.,1.25); pool+=exp(-dot(d,d)*2.1); }
        outgoingLight=outgoingLight*(1.+vec3(1.,.80,.52)*pool*.42)+vec3(1.,.70,.38)*pool*${venue === "shibuya-prism" ? ".10" : ".035"};
        outgoingLight*=dark*(1.-.22*smoothstep(4.5,8.5,length(vAt.xz*vec2(.75,1.))));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "studio floor " + venue; return m;
}

/** Dark cast iron becomes cream lacquer. Its gilt decals and flywheel turn rose gold. */
function lacquer(m) {
  m.envMapIntensity = 1.25;
  m.onBeforeCompile = (s) => {
    s.vertexShader = "varying vec3 vAt;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;");
    s.fragmentShader = "varying vec3 vAt; float gilt;\n" + s.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        gilt=max(smoothstep(.10,.30,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))),smoothstep(2.35,2.45,vAt.x));
        diffuseColor.rgb=mix(vec3(.95,.86,.72),vec3(.90,.42,.29)*(.75+.5*diffuseColor.g),gilt);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(.13,.24,gilt);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=gilt*.8;")
      .replace("#include <opaque_fragment>", "float rimLight=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.6); outgoingLight+=diffuseColor.rgb*(.10+gilt*.14)+vec3(1.,.74,.46)*rimLight*.62;\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "lacquer";
}

/** The atelier's mirrors would reflect the dark half of the sky, so their glass carries a soft gradient of the room. */
function silvered(m, look) {
  m.metalness = .55; m.color.setScalar(1.6);
  m.onBeforeCompile = (s) => {
    s.uniforms.room = { value: new T.Color(look.wall[1]) }; s.uniforms.glint = { value: new T.Color(look.neon) };
    s.vertexShader = "varying vec3 vAt;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=position;");
    s.fragmentShader = "varying vec3 vAt; uniform vec3 room, glint;\n" + s.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 gray=diffuseColor.rgb; float pane=(1.-smoothstep(.02,.06,max(gray.r,max(gray.g,gray.b))/1.6-min(gray.r,min(gray.g,gray.b))/1.6))*smoothstep(.02,.05,gray.g);
      float h=smoothstep(-.35,.30,vAt.y), streak=smoothstep(.05,.0,abs(vAt.x*.8+vAt.y*.55-.02))+.6*smoothstep(.02,.0,abs(vAt.x*.8+vAt.y*.55-.09));
      outgoingLight=mix(outgoingLight,room*mix(.22,.62,h)+glint*(.06+.22*streak),pane);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "silvered";
}

function prop(assets, name, height, fallback) {
  const g = new T.Group(), p = assets?.props?.[name];
  if (!p) { if (fallback) g.add(fallback()); return g; }
  const size = p.box.getSize(new T.Vector3()), c = p.box.getCenter(new T.Vector3()), s = height / size.y;
  for (const q of p.parts) { const m = new T.Mesh(q.geometry, own(q.material)); m.userData.prop = true; m.applyMatrix4(q.matrix); m.castShadow = m.receiveShadow = true; g.add(m); }
  for (const m of g.children) m.position.sub(new T.Vector3(c.x, p.box.min.y, c.z)); g.scale.setScalar(s); const out = new T.Group(); out.add(g); return out;
}
// The shell frees a scene's textures on rebuild, so props wear copies of the cached ones.
function own(m) { const c = m.clone(); for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) if (m[k]) c[k] = m[k].clone(); return c; }

// Keep individual prop placement in the venue descriptions. Repeated imported
// parts share a geometry and material, with one instance matrix per placement.
function instanceProps(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), groups = new Map();
  root.traverse(o => {
    if (!o.isMesh || !o.userData.prop) return;
    if (!groups.has(o.geometry)) groups.set(o.geometry, []);
    groups.get(o.geometry).push(o);
  });
  for (const [geometry, group] of groups) {
    if (group.length < 2) continue;
    const mesh = new T.InstancedMesh(geometry, group[0].material, group.length);
    mesh.castShadow = mesh.receiveShadow = true;
    group.forEach((o, i) => {
      mesh.setMatrixAt(i, new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
      o.removeFromParent();
    });
    root.add(mesh);
  }
}

// A single bounding sphere around both seating banks always intersects the
// camera. Compact visible instances, keeping each guest’s styling with its seat.
function visibleRows(root, guests) {
  const frustum = new T.Frustum(), clip = new T.Matrix4(), matrix = new T.Matrix4();
  const batches = [...guests.children, ...root.children.filter(m => m.isInstancedMesh && m.castShadow)].map(mesh => {
    const who = mesh.geometry.attributes.who, seats = [];
    if (!who) mesh.geometry.computeBoundingSphere();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const bounds = who ? new T.Sphere(new T.Vector3(0, .92, 0), 1.28) : mesh.geometry.boundingSphere.clone();
      bounds.applyMatrix4(matrix).translate(root.position);
      seats.push({ bounds, matrix: matrix.clone(), style: who?.array.slice(i * 4, i * 4 + 4) });
    }
    mesh.frustumCulled = false;
    return { mesh, who, seats, previous: [] };
  });
  return camera => {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const { mesh, who, seats, previous } of batches) {
      let count = 0, changed = false;
      for (const seat of seats) {
        if (!frustum.intersectsSphere(seat.bounds)) continue;
        if (previous[count] !== seat) {
          previous[count] = seat;
          mesh.setMatrixAt(count, seat.matrix);
          if (who) who.array.set(seat.style, count * 4);
          changed = true;
        }
        count++;
      }
      mesh.count = count;
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true;
        if (who) who.needsUpdate = true;
      }
    }
  };
}

function lightRig(look) {
  // The bottom of a cone fades quadratically. Stop its geometry short of
  // the camera and interpolate the light through a few rings along its length.
  const geometry = new T.CylinderGeometry(.06, .95, 7.8, 16, 6, true).translate(0, -3.9, 0);
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { power: { value: new T.Vector2() }, uTime: { value: 0 } },
    vertexShader: `varying vec3 tint; uniform vec2 power; uniform float uTime;
      void main() {
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        vec3 n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        float edge=max(0.,dot(n,-normalize(p.xyz))), d=uv.y;
        float mist=.84+.09*sin(d*11.+uTime*.75+uv.x*12.)+.065*sin(p.x*.83+p.z*1.4-uTime*.42);
        mist*=smoothstep(0.,.2,d)*(1.-.4*smoothstep(.88,1.,d));
        tint=instanceColor*(gl_InstanceID<8?power.x:power.y)*(edge*edge*d*d*mist*2.15);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: "varying vec3 tint; void main(){ gl_FragColor=vec4(tint,1.); }",
  });
  const mesh = new T.InstancedMesh(geometry, material, 10);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false; mesh.renderOrder = 5;
  for (let i = 0; i < 10; i++) mesh.setColorAt(i, new T.Color(i >= 8 ? "#fff3dd" : i % 4 < 2 ? look.beam : look.accent));
  return mesh;
}

// Every guest mesh carries five hairstyles, a hat, sunglasses and a phone. The texture
// coordinate says what each triangle is and which option it belongs to (see guests.py).
const OPTION = { short: 0, bob: 1, waves: 2, chignon: 3, hat: 4, curls: 5, shades: 6, phone: 7 };
/** One seated guest: hands resting in the lap, applauding and filming, blended on the GPU. */
function guest(assets, kind) {
  const source = assets?.figure?.["guest_" + kind] ?? generatedGuest(kind), g = new T.BufferGeometry();
  const [rest, clap, film] = [{}, APPLAUD, FILM].map((arms) => freeze(source, { ...SEAT[kind], ...arms }));
  const uv = source.attributes.uv, tag = new Float32Array(uv.count * 2), lens = new T.Vector3(); let n = 0;
  for (let i = 0; i < uv.count; i++) {
    tag[i * 2] = Math.round(uv.getX(i) * 16); tag[i * 2 + 1] = Math.round(uv.getY(i) * 16);
    if (tag[i * 2 + 1] === OPTION.phone) { lens.x += film[0][i * 3]; lens.y += film[0][i * 3 + 1]; lens.z += film[0][i * 3 + 2]; n++; }
  }
  const delta = (to) => to[0].map((v, i) => v - rest[0][i]);
  g.setIndex(source.index.clone());
  g.setAttribute("position", new T.BufferAttribute(rest[0], 3)); g.setAttribute("normal", new T.BufferAttribute(rest[1], 3));
  g.setAttribute("clap", new T.BufferAttribute(delta(clap), 3)); g.setAttribute("film", new T.BufferAttribute(delta(film), 3)); g.setAttribute("tag", new T.BufferAttribute(tag, 2));
  return { geometry: g, lens: lens.divideScalar(n || 1) };
}
// Guests lift their phones as the room warms up. Screens and flashes share this clock.
const FILMING = `uniform float uTime, uCheer, uRate;
  float roll(float n){ return fract(sin(n)*43758.5453); }
  float keen(vec2 who){ return smoothstep(-.12,.22,uCheer*1.15-who.y+.18*sin(uTime*.35+who.x*30.)); }
  float pop(float v){ float t=uTime*(1.3+v)+v*20., k=floor(t); return step(roll(k*7.1+v*91.),uRate)*exp(-fract(t)*11.); }`;
const LOOKBOOK = { a: ["waves", "bob", "chignon", "curls", "waves", "bob", "short"], b: ["short", "short", "curls", "short", "bob", "short"] };
function crowd(assets, look, spots) {
  const u = { uTime: { value: 0 }, uCheer: { value: .3 }, uRate: { value: 0 }, uRim: { value: new T.Color(look.neon) }, uDim: { value: look.guests }, uKey: { value: new T.Color(look.sun[0]) }, uFill: { value: new T.Color(look.fill[0]) } }, group = new T.Group(), phones = [];
  const m = new T.ShaderMaterial({
    uniforms: u, side: T.DoubleSide,
    vertexShader: `attribute vec3 clap, film;
      attribute vec2 tag;
      attribute vec4 who;
      uniform float uDim;
      uniform vec3 uKey, uFill, uRim;
      varying vec3 lit;
      ${FILMING}
      const vec3 SKIN[6]=vec3[](vec3(.80,.50,.37),vec3(.62,.36,.24),vec3(.40,.21,.13),vec3(.20,.10,.065),vec3(.88,.60,.47),vec3(.70,.44,.29));
      const vec3 HAIR[6]=vec3[](vec3(.030,.020,.022),vec3(.10,.045,.025),vec3(.52,.33,.15),vec3(.26,.07,.03),vec3(.46,.44,.45),vec3(.055,.03,.022));
      const vec3 WEAR[9]=vec3[](vec3(.035,.032,.045),vec3(.82,.76,.66),vec3(.42,.24,.12),vec3(.30,.02,.06),vec3(.02,.17,.12),vec3(.035,.06,.22),vec3(.70,.36,.36),vec3(.36,.36,.42),vec3(.26,.10,.30));
      const vec3 ACCENT[4]=vec3[](vec3(.80,.56,.26),vec3(.86,.80,.72),vec3(.05,.045,.06),vec3(.62,.05,.13));
      void main(){
        int kind=int(tag.x), option=int(tag.y), flags=int(who.w);
        bool hidden=option>0&&option!=int(who.z)&&!(option==4&&(flags&4)>0)&&!(option==6&&(flags&1)>0)&&!(option==7&&(flags&2)>0);
        if(hidden){ gl_Position=vec4(2.,2.,2.,1.); lit=vec3(0.); return; }
        float v=who.x, on=keen(who.xy), shows=float((flags&2)>0), beat=uTime*(4.6+v*1.3)+v*40.;
        float hands=on*(1.-shows)*step(.42,fract(v*7.7+floor(uTime*.09+v)*.37));
        vec3 p=position+film*on*shows+clap*hands*(.93+.07*sin(beat*2.));
        // Shoulders drift and heads turn slightly. Nobody leaves the bench.
        float up=smoothstep(.62,1.6,p.y);
        p.x+=up*(.022*sin(uTime*.8+v*40.)+.012*uCheer*sin(uTime*2.1+v*23.));
        p.z+=up*.014*sin(uTime*.63+v*61.);
        float a=smoothstep(1.32,1.42,position.y)*.22*sin(uTime*.31+v*50.); mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
        vec3 q=normal; if(kind!=9&&kind!=10){ p.xz=r*p.xz; q.xz=r*q.xz; }
        vec3 cloth=WEAR[int(v*97.)%9], c=cloth;
        vec3 accent=ACCENT[int(v*53.)%4];
        if(kind==1) c=SKIN[int(v*61.)%6]; else if(kind==2) c=HAIR[int(v*83.)%6];
        else if(kind==4) c=mix(vec3(.80,.76,.72),accent,step(.6,fract(v*17.))); else if(kind==5) c=accent;
        else if(kind==6||kind==10) c=vec3(.02,.018,.026); else if(kind==7) c=vec3(.03,.025,.04); else if(kind==8) c=vec3(.52,.05,.10);
        vec3 n=normalize(mat3(instanceMatrix)*q), e=normalize((viewMatrix*vec4(n,0.)).xyz);
        float edge=1.-abs(e.z), low=mix(.45,1.,smoothstep(.05,.95,p.y));
        lit=c*uDim*low*(.16+.34*uFill+uKey*max(0.,dot(n,vec3(-.31,.62,.72)))+uRim*.50*max(0.,-n.z));
        float gloss=kind==2||kind==6||kind==7?1.:kind==3?.55:.3;
        lit+=(uRim*.30+uKey*.10)*edge*edge*edge*gloss;
        if(kind==9) lit=mix(vec3(.10,.13,.20),vec3(.70,.86,1.15),on)*(.9+.1*sin(p.y*90.))+pop(v)*on*vec3(1.6);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }`,
    fragmentShader: "varying vec3 lit; void main(){ gl_FragColor=vec4(lit,1.); }",
  });
  ["a", "b"].forEach((kind, v) => {
    const mine = spots.map((s, i) => [s, i]).filter(([, i]) => +(i * 5 % 8 > 4) === v), { geometry, lens } = guest(assets, kind), mesh = new T.InstancedMesh(geometry, m, mine.length), d = new T.Object3D(), who = new Float32Array(mine.length * 4);
    mine.forEach(([[x, y, z, ry], i], k) => {
      d.position.set(x, y, z); d.rotation.y = ry; d.scale.setScalar(.76 + (i * 37 % 10) * .007); d.updateMatrix(); mesh.setMatrixAt(k, d.matrix);
      const style = LOOKBOOK[kind][(i * 11 + (i >> 3)) % LOOKBOOK[kind].length], hat = i % 7 === 3 && style !== "curls" && style !== "chignon", phone = i * 13 % 5 < 2, seed = (i * .61803 + .07) % 1, eager = (i * .41421 + .13) % 1;
      who.set([seed, eager, OPTION[style], (i % 5 === 1) + phone * 2 + hat * 4], k * 4);
      if (phone) { const p = lens.clone().applyMatrix4(d.matrix); phones.push([p.x, p.y, p.z, seed, eager]); }
    });
    geometry.setAttribute("who", new T.InstancedBufferAttribute(who, 4)); mesh.frustumCulled = false; group.add(mesh);
  });
  group.userData.u = u; group.userData.phones = phones; return group;
}
const QUAD = () => { const g = new T.InstancedBufferGeometry(), p = new T.PlaneGeometry(1, 1); g.index = p.index; g.setAttribute("position", p.attributes.position); g.setAttribute("uv", p.attributes.uv); return g; };
/** Camera flashes, each fired by a phone that a guest is holding up. */
function flashes(phones, shared) {
  const g = QUAD(), at = new Float32Array(phones.length * 3), who = new Float32Array(phones.length * 2);
  phones.forEach(([x, y, z, seed, eager], i) => { at.set([x, y, z], i * 3); who.set([seed, eager], i * 2); });
  g.setAttribute("at", new T.InstancedBufferAttribute(at, 3)); g.setAttribute("who", new T.InstancedBufferAttribute(who, 2)); g.instanceCount = phones.length;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: shared.uTime, uCheer: shared.uCheer, uRate: shared.uRate },
    vertexShader: `attribute vec3 at; attribute vec2 who; varying vec2 vUv; varying float vA; ${FILMING}
      void main(){
        vUv=uv*2.-1.;
        vA=keen(who)*max(pop(who.x),smoothstep(.76,.99,uRate)*step(.70,who.y)*.55);
        if(vA<.012){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec4 p=viewMatrix*modelMatrix*vec4(at,1.); p.xy+=position.xy*(.22+1.55*vA); p.z+=.12;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: "varying vec2 vUv; varying float vA; void main(){ float r=length(vUv); float s=exp(-r*r*16.)+.35*exp(-abs(vUv.x)*26.-abs(vUv.y)*3.)+.35*exp(-abs(vUv.y)*26.-abs(vUv.x)*3.); gl_FragColor=vec4(vec3(.92,.96,1.)*s*vA*3.4,1.); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; return mesh;
}
/** Drifting motes or falling confetti in a box that never runs out. */
function confetti(count, size, area, colors, fall) {
  const g = QUAD(), a = new Float32Array(count * 4), c = new Float32Array(count * 3), col = new T.Color();
  for (let i = 0; i < count; i++) { a.set([(i * .61803) % 1, (i * .75487) % 1, (i * .56984) % 1, (i * .31783) % 1], i * 4); col.set(colors[i % colors.length]).toArray(c, i * 3); }
  g.setAttribute("seed", new T.InstancedBufferAttribute(a, 4)); g.setAttribute("tint", new T.InstancedBufferAttribute(c, 3)); g.instanceCount = count;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uTime: { value: 0 }, uAmount: { value: 1 }, uArea: { value: new T.Vector3(...area) }, uSize: { value: size }, uFall: { value: fall }, uFountain: { value: -1 } },
    vertexShader: `attribute vec4 seed; attribute vec3 tint; varying vec3 vC; varying vec2 vUv; varying float vG;
      uniform float uTime, uAmount, uSize, uFall, uFountain; uniform vec3 uArea;
      void main(){
        vUv=uv*2.-1.;
        float t=uTime*(uFall*(.6+seed.w*.8));
        vec3 p=vec3((seed.x-.5)*uArea.x,(1.-fract(seed.y+t/uArea.y))*uArea.y,(seed.z-.5)*uArea.z);
        p.x+=sin(uTime*.8+seed.w*40.)*.35;
        p.z+=cos(uTime*.6+seed.x*40.)*.25;
        if(uFountain>=0. && seed.w<.68){
          float age=uFountain-seed.z*.36, side=seed.x<.5?-1.:1.;
          p=vec3(side*(1.78+age*(fract(seed.x*2.)-.57)*2.7),
                 .5+age*(6.+seed.y*4.-5.*age),5.+age*(seed.z-.5)*3.);
          if(age<0. || p.y<.45){ gl_Position=vec4(2.,2.,2.,1.); return; }
        }
        float a=uTime*(2.+seed.w*4.)+seed.x*40.;
        vec2 q=position.xy*vec2(1.,.62)*uSize*(.6+seed.w)*step(seed.w,uAmount);
        q.y*=mix(1.,cos(a),step(.2,uFall));
        vG=.55+.45*sin(a*1.3); vC=tint;
        vec4 v=viewMatrix*modelMatrix*vec4(p,1.);
        v.xy+=mat2(cos(a*.3),sin(a*.3),-sin(a*.3),cos(a*.3))*q;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: "varying vec3 vC; varying vec2 vUv; varying float vG; uniform float uFall; void main(){ float r=length(vUv), soft=exp(-r*r*5.); float a=uFall>.2?.95:soft*vG; if(a<.02) discard; gl_FragColor=vec4(vC*(uFall>.2?.55+vG*1.5:1.9),a); }" });
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
}
// Beads in one Aurora Prism Halo: a fine ring, and every fourth one a longer ray.
const BEADS = 64;
/** Sparkle bursts. The CPU only writes a particle once, when it is born. Two prism halos
 *  live at the end of the same buffer and are only drawn while someone wears one. */
export class Sparkles {
  constructor(count) {
    const g = QUAD(), all = count + BEADS * 2; this.n = count; this.i = 0; this.a = new T.InstancedBufferAttribute(new Float32Array(all * 4).fill(-99), 4); this.v = new T.InstancedBufferAttribute(new Float32Array(all * 4), 4); this.c = new T.InstancedBufferAttribute(new Float32Array(all * 3), 3); this.seed = 7;
    this.still = false; this.halo = [new T.Matrix4(), new T.Matrix4()]; this.halos = [0, 0];
    for (let i = 0; i < BEADS * 2; i++) { const k = i % BEADS; this.a.setXYZW(count + i, k / BEADS * TAU, k % 4 ? 0 : 1, 0, 0); this.v.setXYZW(count + i, 0, 0, 0, i < BEADS ? -1 : -2); }
    g.setAttribute("born", this.a); g.setAttribute("vel", this.v); g.setAttribute("tint", this.c); g.instanceCount = count;
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uTime: { value: 0 }, uSpin: { value: 0 }, halo: { value: this.halo }, worn: { value: this.halos } },
      vertexShader: `attribute vec4 born, vel; attribute vec3 tint; varying vec2 vUv; varying vec3 vC; uniform float uTime, uSpin, worn[2]; uniform mat4 halo[2]; void main(){ vUv=uv*2.-1.;
        if(vel.w<0.){
          int who=vel.w<-1.5?1:0; if(worn[who]<.5){gl_Position=vec4(2.,2.,2.,1.);return;}
          float a=born.x+uSpin*.35, ray=born.y, r=.300+ray*.045; vec4 q=viewMatrix*halo[who]*vec4(cos(a)*r,sin(a)*r,0.,1.);
          vec2 out2=normalize((viewMatrix*halo[who]*vec4(cos(a),sin(a),0.,0.)).xy+1e-5), side=vec2(out2.y,-out2.x);
          q.xy+=(side*position.x+out2*position.y)*mix(.075,.13+.03*sin(uSpin*2.+born.x*3.),ray);
          vC=(.52+.48*cos(vec3(0.,2.1,4.2)+born.x+uSpin*.8))*mix(.85,1.25,ray); gl_Position=projectionMatrix*q; return;
        }
        float t=uTime-born.w, k=t/max(.01,vel.w); if(k>1.||k<0.){gl_Position=vec4(2.,2.,2.,1.);return;} float on=step(0.,t)*step(k,1.); vec3 p=born.xyz+vel.xyz*(1.-exp(-t*2.6))/2.6+vec3(0.,-1.1*t*t,0.); vec4 q=viewMatrix*modelMatrix*vec4(p,1.); float tw=.5+.5*sin(t*24.+born.x*30.); q.xy+=position.xy*.17*on*(1.-k)*(.45+tw); vC=tint*(1.+tw)*(1.-k*k); gl_Position=projectionMatrix*q; }`,
      fragmentShader: "varying vec2 vUv; varying vec3 vC; void main(){ float r=length(vUv); float s=exp(-r*r*9.)+.5*exp(-abs(vUv.x)*20.-abs(vUv.y)*3.2)+.5*exp(-abs(vUv.y)*20.-abs(vUv.x)*3.2); gl_FragColor=vec4(vC*s+vec3(1.,.91,.83)*exp(-r*r*32.)*max(vC.r,max(vC.g,vC.b)),1.); }" });
    this.mesh = new T.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.time = m.uniforms.uTime; this.spin = m.uniforms.uSpin; this.color = new T.Color();
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  reset() {
    this.a.array.fill(-99, 0, this.n * 4); this.a.needsUpdate = true;
    this.i = 0; this.time.value = 0;
  }
  /** Hangs doll `i`'s halo behind a head, or puts it away. */
  crown(i, on, head) {
    this.halos[i] = on ? 1 : 0;
    if (on) this.halo[i].copy(head.matrixWorld).multiply(BEHIND);
    const any = this.halos[0] + this.halos[1] > 0;
    this.mesh.geometry.instanceCount = this.n + (any ? BEADS * 2 : 0);
    this.mesh.visible = any || !this.still;
  }
  ring(x, z, time) {
    if (this.still) return;
    // Interleave two trails so the whole hem lights up before the sparks rise.
    for (let j = 0; j < 72; j++) {
      const i = this.i++ % this.n, a = j * TAU / 72, r = j % 2 ? .88 : .95;
      const u = Math.cos(a), v = Math.sin(a);
      this.a.setXYZW(i, x + u * r, .38, z + v * r, time + (j % 36) / 90);
      this.v.setXYZW(i, -.46 * v, 1.3 + j % 4 * .44, .46 * u, .64);
      this.c.setXYZ(i, 2.8, 1.5, .28 + .15 * (j % 3));
    }
    this.a.needsUpdate = this.v.needsUpdate = this.c.needsUpdate = true;
  }
  burst(p, color, n = 40, speed = 2.6, life = .95, flat = .5) {
    if (this.still) return;
    this.color.set(color);
    for (let k = 0; k < n; k++) { const i = this.i++ % this.n, a = this.rnd() * TAU, up = this.rnd() * 1.4 - flat, s = speed * (.35 + this.rnd()); this.a.setXYZW(i, p.x + (this.rnd() - .5) * .25, p.y + (this.rnd() - .5) * .3, p.z + (this.rnd() - .5) * .25, this.time.value); this.v.setXYZW(i, Math.cos(a) * s, up * s, Math.sin(a) * s, life * (.6 + this.rnd() * .7)); const w = this.rnd() * .6; this.c.setXYZ(i, mix(this.color.r, 1, w), mix(this.color.g, 1, w), mix(this.color.b, 1, w)); }
    this.a.needsUpdate = this.v.needsUpdate = this.c.needsUpdate = true;
  }
}

const V1 = new T.Vector3();
// Where a halo hangs from the head bone: a little above its centre and behind the hair.
const BEHIND = new T.Matrix4().makeTranslation(0, .13, -.17);

function skyDome(top, mid, low, sun) {
  // Bilinear noise for the sunset clouds. Keep the three moving octaves
  // without evaluating twelve trigonometric hashes per sky pixel.
  const pixels = new Uint8Array(64 * 64);
  for (let i = 0; i < pixels.length; i++) pixels[i] = Math.sin(i * 37.17) * 43758.5453;
  const clouds = new T.DataTexture(pixels, 64, 64, T.RedFormat);
  clouds.wrapS = clouds.wrapT = T.RepeatWrapping;
  clouds.minFilter = clouds.magFilter = T.LinearFilter;
  clouds.needsUpdate = true;
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { clouds: { value: clouds }, a: { value: new T.Color(top) }, b: { value: new T.Color(mid) }, c: { value: new T.Color(low) }, s: { value: sun }, uTime: { value: 0 } },
    vertexShader: "varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }",
    fragmentShader: "uniform sampler2D clouds; varying vec3 d; uniform vec3 a,b,c,s; uniform float uTime; void main(){ vec3 n=normalize(d); float h=max(n.y,0.); vec3 k=mix(c,b,smoothstep(0.,.16,h)); k=mix(k,a,smoothstep(.12,.7,h)); float g=max(dot(n,normalize(s)),0.); k+=vec3(1.,.50,.20)*pow(g,14.)*.42+vec3(1.,.78,.48)*pow(g,1600.)*3.; vec2 q=n.xz/(h+.12); float cl=0.,w=.5; for(int i=0;i<3;i++){ cl+=texture2D(clouds,(q*1.5+uTime*.008+.5)/64.).r*w; q=q*2.1+3.; w*=.5; } cl=smoothstep(.48,.86,cl)*smoothstep(.01,.12,h); k=mix(k,mix(vec3(.95,.45,.42),vec3(1.,.74,.52),g),cl*.75); gl_FragColor=vec4(k,1.); }" });
  const mesh = new T.Mesh(new T.SphereGeometry(400, 40, 24), m); mesh.frustumCulled = false; mesh.renderOrder = 100; return mesh;
}
function sea(sun) {
  const m = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 }, s: { value: sun } }, vertexShader: "varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: NOISE + "varying vec3 w; uniform float uTime; uniform vec3 s; void main(){ vec3 v=normalize(cameraPosition-w); float dist=length(cameraPosition-w); vec2 p=w.xz; vec2 g=vec2(0.); float a=1.; for(int i=0;i<2;i++){ p=mat2(.8,.6,-.6,.8)*p; float f=.5*pow(2.,float(i)); g+=(vec2(noise(p*f+uTime*.7+vec2(.1,0.)),noise(p*f+uTime*.7+vec2(0.,.1)))-noise(p*f+uTime*.7))*a*2.2; a*=.7; } g/=1.+dist*.012; vec3 n=normalize(vec3(-g.x,1.,-g.y)); float fr=pow(1.-max(dot(n,v),0.),4.); vec3 r=reflect(-v,n); vec3 sky=mix(vec3(.95,.42,.25),vec3(.16,.15,.42),smoothstep(0.,.6,r.y)); vec3 c=mix(vec3(.015,.10,.18),sky,.12+.8*fr); float gl=pow(max(dot(r,normalize(s)),0.),180.); c+=vec3(1.,.66,.36)*gl*2.2; c=mix(c,vec3(.92,.40,.24),smoothstep(120.,420.,dist)*.7); gl_FragColor=vec4(c,1.); }" });
  const mesh = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), m); mesh.position.y = -9; mesh.renderOrder = 90; return mesh;
}
/** An animated show screen: scrolling bars, scan lines and prisms in the venue's colours. */
function screen(w, h, a, b) {
  const m = new T.ShaderMaterial({ uniforms: { uTime: { value: 0 }, a: { value: new T.Color(a) }, b: { value: new T.Color(b) }, r: { value: w / h } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: NOISE + "varying vec2 vUv; uniform float uTime,r; uniform vec3 a,b; void main(){ vec2 p=(vUv-.5)*vec2(r,1.); float t=uTime*.4; float d=abs(p.x)+abs(p.y); float ring=smoothstep(.05,0.,abs(fract(d*3.-t)-.5)-.12); float bars=step(.55,noise(vec2(floor(vUv.x*24.),floor(t*3.))))*smoothstep(.0,.6,noise(vec2(vUv.x*24.,t*2.))-vUv.y*.9); vec3 c=mix(a,b,.5+.5*sin(d*5.-t*2.))*ring*.9+mix(b,a,vUv.y)*bars*.7+a*.05; c*=.75+.25*sin(vUv.y*420.); vec2 e=smoothstep(vec2(0.),vec2(.02),vUv)*smoothstep(vec2(0.),vec2(.02),1.-vUv); gl_FragColor=vec4(c*e.x*e.y*1.5,1.); }" });
  return new T.Mesh(new T.PlaneGeometry(w, h), m);
}
function marquee(w, h, look) {
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas"), texture = canvas ? new T.CanvasTexture(canvas) : null; if (canvas) { canvas.width = 1024; canvas.height = Math.round(1024 * h / w); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8; }
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial(texture ? { map: texture } : { color: look.accent })); mesh.material.color.multiplyScalar(1.5); let last = "";
  mesh.userData.write = (title, line, dyes) => {
    const key = title + line; if (!canvas || key === last) return; last = key; const c = canvas.getContext("2d"), W = canvas.width, H = canvas.height, bg = c.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#1a0f24"); bg.addColorStop(1, "#2c1436"); c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.textAlign = "center"; c.textBaseline = "middle"; c.shadowColor = look.accent; c.shadowBlur = 26; c.fillStyle = "#fff6e6"; let size = H * .36; c.font = `600 ${size}px Georgia, "Times New Roman", serif`; while (c.measureText(title).width > W * .88) c.font = `600 ${size -= 4}px Georgia, "Times New Roman", serif`; c.fillText(title, W / 2, H * .36); c.fillText(title, W / 2, H * .36);
    c.shadowBlur = 0; c.fillStyle = look.neon; c.font = `500 ${H * .13}px system-ui, sans-serif`; c.fillText(line, W / 2, H * .66); dyes.forEach((d, i) => { c.fillStyle = d; c.beginPath(); c.arc(W / 2 + (i - 1) * H * .22, H * .85, H * .065, 0, TAU); c.fill(); }); texture.needsUpdate = true;
  };
  return mesh;
}

// ---- backstage --------------------------------------------------------------------
// The eight tiny shop samples keep independent rotation and focus scaling.
// Their authored paint, dye and trim share one batch and eight transforms.
function displayCase(displays) {
  const parts = displays.map((sample, i) => {
    const mesh = sample.children[0], { uDye, uTrim } = mesh.material.userData.u;
    mesh.updateMatrix();
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    const paint = g.attributes.paint, colors = new Float32Array(paint.count * 4), c = new T.Color();
    for (let j = 0; j < paint.count; j++) {
      c.copy(uDye.value).lerp(uTrim.value, paint.getY(j)).multiplyScalar(.42 + .68 * paint.getX(j));
      c.toArray(colors, j * 4); colors[j * 4 + 3] = i;
    }
    for (const key in g.attributes) if (key !== "position" && key !== "normal") g.deleteAttribute(key);
    g.setAttribute("sampleColor", new T.BufferAttribute(colors, 4));
    sample.remove(mesh); mesh.material.dispose();
    return g;
  });
  const m = new T.ShaderMaterial({
    uniforms: { poses: { value: displays.map(o => o.matrix) } }, side: T.DoubleSide,
    vertexShader: `uniform mat4 poses[8]; attribute vec4 sampleColor; varying vec3 lit;
      void main(){
        mat4 pose=poses[int(sampleColor.w)];
        vec3 n=normalize(mat3(pose)*normal);
        float light=abs(dot(n,normalize(vec3(-.35,.74,.59))));
        float shine=pow(abs(dot(n,normalize(vec3(-.25,.45,.85)))),24.);
        lit=sampleColor.rgb*(.50+.95*light)+shine*vec3(.85,.68,.47);
        gl_Position=projectionMatrix*modelViewMatrix*pose*vec4(position,1.);
      }`,
    fragmentShader: "varying vec3 lit; void main(){gl_FragColor=vec4(lit,1.);}",
  });
  const mesh = new T.Mesh(mergeGeometries(parts), m);
  mesh.frustumCulled = false;
  return mesh;
}

const RACKS = STATIONS.filter(s => s.type === "rack");
/** A picture light over every garment rail. The lamps, their soft cones and the pools in
 *  studioFloor() are baked with the room, so they cost nothing per frame. */
function pictureLights(kit, M) {
  const beam = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), lamp = M.glow("#ffdca6", 2.4);
  for (const s of RACKS) {
    kit.add(M.gold, box(.62, .05, .09, s.x, 2.10, s.z + .30), rod(.014, .32, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(s.x, 2.04, s.z + .15)); kit.add(lamp, box(.56, .014, .05, s.x, 2.07, s.z + .30));
    const cone = new T.CylinderGeometry(.16, .74, 2.02, 40, 6, true).translate(s.x, 1.04, s.z + .22), at = cone.attributes.position, tint = [];
    for (let i = 0; i < at.count; i++) { const k = (at.getY(i) / 2.06) ** 1.6 * .10; tint.push(k, k * .74, k * .42); }
    cone.setAttribute("color", new T.Float32BufferAttribute(tint, 3)); kit.add(beam, cone);
  }
}
/** The light that finds a garment as a stylist walks up: a crisp line around its silhouette, a
 *  soft halo outside that and a ring on the floor. All four rails share one draw, which is
 *  skipped while nobody is near. Brighter-of blending keeps overlapping cloth from stacking up. */
function rackGlow(racks) {
  const parts = [], ranges = []; let start = 0;
  racks.forEach((form, i) => {
    form.updateMatrixWorld(true);
    const mesh = form.children[0], cut = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), z = RACKS[i].z + .12;
    const ring = new T.RingGeometry(.50, .92, 56, 4).rotateX(-Math.PI / 2).translate(RACKS[i].x, .022, z), own = [];
    for (const [g, kind] of [[cut, 0], [cut.clone(), 1], [ring, 2]]) {
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      const n = g.attributes.position.count, tag = new Float32Array(n * 3);
      for (let j = 0; j < n; j++) { tag[j * 3] = i; tag[j * 3 + 1] = kind; if (kind === 2) tag[j * 3 + 2] = Math.hypot(g.attributes.position.getX(j) - RACKS[i].x, g.attributes.position.getZ(j) - z); }
      g.setAttribute("tag", new T.BufferAttribute(tag, 3)); if (!g.index) g.setIndex(Array.from({ length: n }, (_, j) => j)); own.push(g);
    }
    const g = mergeGeometries(own); parts.push(g); ranges.push([start, start += g.index.count]);
  });
  const levels = racks.map(() => new T.Vector4()), m = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, uniforms: { levels: { value: levels } },
    blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor,
    vertexShader: `attribute vec3 tag; uniform vec4 levels[${racks.length}]; varying vec3 lit; varying float across;
      void main(){
        vec4 level=levels[int(tag.x+.5)], v=modelViewMatrix*vec4(position,1.); across=tag.z;
        lit=level.rgb*level.w*(tag.y<.5?1.:tag.y<1.5?.34:.62);
        gl_Position=projectionMatrix*v;
        if(tag.y<1.5){
          // Grow outwards on screen by a fixed width, but sit just behind the cloth so only the outline shows.
          vec2 n=normalize(normalMatrix*normal).xy; n/=max(length(n),.35);
          gl_Position.xy+=n*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.)*(tag.y<.5?.0065:.0165)*gl_Position.w;
          vec4 back=projectionMatrix*vec4(v.xy,v.z-(tag.y<.5?.10:.16),1.); gl_Position.z=back.z/back.w*gl_Position.w;
        }
      }`,
    fragmentShader: `varying vec3 lit; varying float across;
      void main(){ float ring=across>0.?exp(-pow((across-.64)/.035,2.))+.5*(1.-smoothstep(.60,.92,across))*smoothstep(.52,.64,across):1.; gl_FragColor=vec4(lit*ring,1.); }`,
  });
  const mesh = new T.Mesh(mergeGeometries(parts), m); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false; mesh.name = "Rack glow"; parts.forEach(g => g.dispose());
  const near = racks.map(() => 0), flare = racks.map(() => 0), gold = new T.Color(2.6, 1.55, .50), ivory = new T.Color(1.15, 1.02, .98);
  /** Eases each rail towards how close its nearest stylist is. */
  mesh.userData.update = (dt, { focus, stylists, bases, grab, reducedMotion }, t) => {
    let first = -1, last = -1;
    for (let i = 0; i < racks.length; i++) {
      const s = RACKS[i]; let to = 0;
      for (let k = 0; k < 2; k++) {
        const p = stylists?.[k]; if (focus[k] === s.id) to = 1;
        else if (p) to = Math.max(to, .42 * (1 - T.MathUtils.smoothstep(Math.hypot(p.x - s.sx, p.z - s.sz), .9, 2.6)));
      }
      near[i] += (to - near[i]) * Math.min(1, dt * (to > near[i] ? 16 : 7)); flare[i] = grab === s.k ? 1 : Math.max(0, flare[i] - dt * 3.2);
      const power = near[i] * (reducedMotion ? 1 : 1 + .10 * Math.sin(t * 5)) + flare[i] * .9;
      const c = !bases || bases.includes(s.k) ? gold : ivory; levels[i].set(c.r, c.g, c.b, power);
      if (power > .015) { if (first < 0) first = i; last = i; }
    }
    mesh.visible = first >= 0;
    if (mesh.visible) mesh.geometry.setDrawRange(ranges[first][0], ranges[last][1] - ranges[first][0]);
  };
  mesh.userData.reset = () => { near.fill(0); flare.fill(0); mesh.visible = false; };
  return mesh;
}

function buildAtelier(venue, look, M, assets, high) {
  const root = new T.Group(), kit = new Kit(), X = ROOM.x + .75, Z = ROOM.z + .55, live = { displays: [], racks: [], turn: [], bulbs: [] };
  const floorGeo = box(X * 2 + 6, .2, Z * 2 + 6, 0, -.1, 1);
  // A runner of velvet and brass inlay leads the eye to the pedestals.
  const inlay = new T.RingGeometry(1.42, 1.47, 72).rotateX(-Math.PI / 2); for (const s of STATIONS) if (s.type === "model") kit.add(M.gold, inlay.clone().translate(s.x, .012, s.z)); kit.add(M.gold, box(X * 2 - .8, .012, .045, 0, .006, Z - 1.0), box(X * 2 - .8, .012, .045, 0, .006, -Z + 1.3));
  const back = -Z - .3; kit.add(studioFloor(venue, look, M, back), floorGeo);
  if (venue === "grand-atelier") {
    kit.add(M.wall, box(X * 2 + 1, 1.1, .3, 0, .55, back)); const sky = M.glow("#fff0d6", 1.35);
    for (let i = -2; i <= 2; i++) { const x = i * 2.9; kit.add(M.wall, place(arch(1.9, 2.75, .5, .34), x, 0, back)); kit.add(sky, place(new T.ShapeGeometry(archShape(.01, 2.75, .95), 24), x, .9, back - .12)); kit.add(M.white, box(.05, 3.0, .06, x, 2.3, back + .02), box(1.9, .05, .06, x, 1.9, back + .02), box(1.9, .05, .06, x, 2.8, back + .02)); }
    kit.add(M.gold, box(X * 2 + 1, .09, .42, 0, 1.12, back)); kit.add(M.wall, box(X * 2 + 1.2, .7, .4, 0, 4.75, back)); kit.add(M.gold, box(X * 2 + 1.2, .07, .5, 0, 4.42, back));
    for (const k of [-1, 1]) { kit.add(M.wall, box(.3, 1.1, Z * 2 - 1, k * (X + .15), .55, -.5)); kit.add(M.gold, box(.42, .07, Z * 2 - 1, k * (X + .15), 1.12, -.5)); for (let i = 0; i < 3; i++) kit.add(M.marble, place(turned([[.2, 0], [.2, .14], [.15, .2], [.13, 2.6], [.19, 2.75], [.22, 2.9], [.22, 3]], 24), k * (X + .15), 1.1, -Z + .4 + i * 2.6)); }
    for (const x of [-4.35, -1.45, 1.45, 4.35]) { const d = new T.Mesh(drape(.8, 3.4, 4, .07, .35), M.velvet); d.position.set(x, 2.75, back + .28); d.castShadow = true; root.add(d); }
    for (const x of [-3.4, 3.4]) { const c = prop(assets, "chandelier", 1.5, () => chandelier(M)); c.position.set(x, 3.5, -2.6); root.add(c); }
  } else if (venue === "shibuya-prism") {
    kit.add(M.wall, box(X * 2 + 1, 4.6, .3, 0, 2.3, back - .5)); for (let i = -4; i <= 4; i++) { const x = i * 1.65; kit.add(i % 2 ? M.neon : M.pink, box(.06, 4.2, .06, x, 2.2, back - .28)); kit.add(M.dark, box(.7, 4.3, .12, x + .82, 2.15, back - .32)); }
    for (const k of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -Z + .2 + i * 2.3; kit.add(M.dark, box(.22, 3.2, .22, k * (X + .3), 1.6, z)); kit.add(i % 2 ? M.neon : M.pink, box(.05, 3.0, .05, k * (X + .17), 1.6, z)); } for (const k of [-1, 1]) kit.add(M.dark, box(.2, .5, Z * 2, k * (X + .3), .25, -.4)), kit.add(k > 0 ? M.neon : M.pink, box(.05, .05, Z * 2, k * (X + .2), .52, -.4));
    const s = screen(2.6, 1.6, look.accent, look.neon); s.geometry = mergeGeometries([-4.2, 4.2].map((x) => s.geometry.clone().translate(x, 3.3, back - .22))); root.add(s); live.turn.push({ screen: s });
  } else {
    for (let i = 0; i < 22; i++) kit.add(M.white, place(turned([[.07, 0], [.10, .06], [.05, .18], [.09, .42], [.04, .6], [.08, .7]], 14), -X + .3 + i * (X * 2 - .6) / 21, .12, back)); kit.add(M.marble, box(X * 2 + .5, .12, .34, 0, .06, back), box(X * 2 + .5, .12, .38, 0, .88, back));
    for (const x of [-X - .1, -2.9, 2.9, X + .1]) kit.add(M.wall, box(.5, 3.4, .5, x, 1.7, back)), kit.add(M.marble, box(.66, .14, .66, x, 3.42, back)); kit.add(M.white, box(X * 2 + 1.4, .16, .22, 0, 3.6, back)); for (const i of [0, 1, 2, 6, 7, 8]) kit.add(M.white, box(.10, .10, 2.8, -X + i * X / 4, 3.74, back + 1));
    for (const k of [-1, 1]) { kit.add(M.wall, box(.3, .8, Z * 2 - 1, k * (X + .2), .4, -.4)); kit.add(M.marble, box(.42, .08, Z * 2 - 1, k * (X + .2), .84, -.4)); const o = prop(assets, "olive", 1.7); o.position.set(k * (X - .1), .0, back + .55); root.add(o); }
    const line = []; for (let r = 0; r < 3; r++) for (let i = 0; i <= 22; i++) { const t = i / 22; line.push([mix(-X, X, t), 3.55 - Math.sin(t * Math.PI) * .5 + r * .12, back + .3 + r * 1.15]); } kit.add(M.bulb, bulbs(line, .05));
  }
  // Marquee over the back wall.
  const sign = marquee(4.7, 1.15, look); sign.position.set(0, venue === "riviera-terrace" ? 3.8 : 3.62, back + .42); root.add(sign); live.sign = sign; const sw = 2.5, sh = .72, sy = sign.position.y, rim = []; for (let i = 0; i <= 18; i++) { const x = mix(-sw, sw, i / 18); rim.push([x, sy + sh, back + .44], [x, sy - sh, back + .44]); } for (let i = 1; i < 5; i++) for (const k of [-1, 1]) rim.push([k * sw, mix(sy - sh, sy + sh, i / 5), back + .44]); kit.add(M.gold, box(sw * 2 + .24, sh * 2 + .22, .1, 0, sy, back + .34)); const lights = new T.Mesh(bulbs(rim, .055), M.bulb.clone()); root.add(lights); live.bulbs.push(lights);
  pictureLights(kit, M);
  // Garment rails: a brass frame, a row of toiles and one full silhouette in front.
  for (const s of STATIONS) {
    if (s.type === "rack") {
      kit.add(M.gold, rod(.028, 1.95, s.x - .85, .98, s.z), rod(.028, 1.95, s.x + .85, .98, s.z), box(1.76, .05, .05, s.x, 1.95, s.z), box(.05, .04, .6, s.x - .85, .03, s.z), box(.05, .04, .6, s.x + .85, .03, s.z)); for (let i = 0; i < 4; i++) { const x = s.x + (i < 2 ? -.68 + i * .22 : .46 + (i - 2) * .22); kit.add([M.velvet, M.white, M.velvet, M.white][i], place(drape(.42, 1.15, 2, .045), x, 1.24, s.z, Math.PI / 2)); }
      const form = piece(s.k, assets, high, 1.62); form.position.set(s.x, .12, s.z + .12); form.userData.k = s.k; root.add(form); live.racks.push(form); kit.add(M.marble, rod(.36, .1, s.x, .05, s.z + .12, 32));
    } else if (s.type === "display") {
      kit.add(M.marble, place(turned([[.38, 0], [.38, .07], [.30, .12], [.27, .75], [.36, .82], [.36, .9], [0, .9]], 32), s.x, 0, s.z)); kit.add(M.velvet, place(new T.CylinderGeometry(.27, .30, .06, 28), s.x, .93, s.z)); kit.add(M.gold, place(new T.TorusGeometry(.365, .016, 8, 36).rotateX(Math.PI / 2), s.x, .86, s.z));
      const p = piece(s.k, assets, high, .62, true); p.position.set(s.x, 1.34, s.z); root.add(p); live.displays.push(p); if (high) { const dome = new T.Mesh(turned([[.31, 0], [.31, .55], [.28, .72], [.18, .84], [0, .9]], 28), M.glass); dome.position.set(s.x, .95, s.z); dome.renderOrder = 3; root.add(dome); }
    } else if (s.type === "sew") {
      kit.add(M.walnut, box(1.7, .07, .86, s.x, .785, s.z)); kit.add(M.gold, box(1.74, .02, .90, s.x, .742, s.z)); kit.add(M.gold, ...[[-.76, -.34], [.76, -.34], [-.76, .34], [.76, .34]].map(([a, b]) => rod(.03, .75, s.x + a, .38, s.z + b))); const mach = prop(assets, "sewing", .64, sewingStandIn); mach.position.set(s.x, .82, s.z); mach.rotation.y = Math.PI; if (assets) mach.traverse((o) => o.isMesh && lacquer(o.material)); root.add(mach); live.sew = mach;
      const cloth = new T.Mesh(drape(.7, .5, 3, .02).rotateX(-Math.PI / 2), M.velvet); cloth.position.set(s.x - .45, .84, s.z); root.add(cloth);
    } else if (s.type === "dye") {
      kit.add(M.marble, place(turned([[.78, 0], [.80, .10], [.70, .16], [.74, .46], [.80, .54], [.72, .56], [.66, .46], [0, .44]], 48), s.x, 0, s.z), place(turned([[.10, .44], [.08, .8], [.34, .92], [.38, 1.0], [.33, 1.0], [.05, .94], [.05, 1.18], [.16, 1.26], [.12, 1.29], [0, 1.27]], 40), s.x, 0, s.z)); kit.add(M.gold, place(new T.TorusGeometry(.79, .02, 8, 48).rotateX(Math.PI / 2), s.x, .54, s.z));
      const dye = fountain(); dye.position.set(s.x, 0, s.z); root.add(dye); live.liquids = [dye]; live.dye = [dye.material];
      DYES.forEach((d, i) => { const a = i / 6 * TAU + .3, v = new T.Mesh(turned([[.045, 0], [.055, .02], [.05, .13], [.02, .17], [.024, .20]], 14), new T.MeshStandardMaterial({ color: d.hex, roughness: .08, emissive: d.hex, emissiveIntensity: .55 })); v.position.set(s.x + Math.cos(a) * .76, .55, s.z + Math.sin(a) * .76); root.add(v); });
    } else if (s.type === "model") {
      kit.add(M.marble, place(new T.CylinderGeometry(.96, 1.02, .16, 64), s.x, .08, s.z), place(new T.CylinderGeometry(.80, .84, .14, 64), s.x, .23, s.z)); kit.add(M.gold, place(new T.TorusGeometry(.97, .02, 8, 72).rotateX(Math.PI / 2), s.x, .16, s.z));
      const ring = new T.Mesh(new T.TorusGeometry(.88, .028, 10, 72).rotateX(Math.PI / 2), M.glow(s.slot ? "#8ae9ff" : "#ff9ecb", 1.8)); ring.position.set(s.x, .175, s.z); root.add(ring); (live.rings ??= []).push(ring);
      const contact = createContactShadow({ width: .34, length: .26, soft: .46, strength: .52, color: 0x422336 });
      contact.position.set(s.x, .318, s.z);
      root.add(contact);
      const disc = new T.Mesh(new T.CylinderGeometry(.74, .74, .02, 48), M.marble); disc.position.set(s.x, .305, s.z); disc.receiveShadow = true; root.add(disc);
    } else {
      kit.add(M.marble, box(2.1, .09, 1.1, 0, .86, s.z)); kit.add(M.gold, box(2.16, .03, 1.16, 0, .80, s.z), ...[[-.9, -.4], [.9, -.4], [-.9, .4], [.9, .4]].map(([a, b]) => place(turned([[.05, 0], [.03, .05], [.045, .4], [.03, .75], [.06, .8]], 14), a, 0, s.z + b))); for (const x of SPOTS) kit.add(M.velvet, place(new T.CylinderGeometry(.24, .25, .03, 30), x, .92, s.z));
    }
  }
  // Dressing: mirrors, seating and flowers around the edge, clear of the walking lanes.
  if (venue !== "riviera-terrace") for (const x of [-5.55, 5.55]) { const m = prop(assets, "mirror", 1.9, () => mirrorStandIn(M)); if (assets) m.traverse((o) => o.isMesh && silvered(o.material, look)); m.position.set(x * 1.04, .9, back + .35); root.add(m); const c = prop(assets, "console", .85); c.position.set(x * 1.04, 0, back + .38); root.add(c); const v = prop(assets, "vase", .42); v.position.set(x * 1.04 + .3, .86, back + .38); root.add(v); }
  const seat = prop(assets, "sofa", .82); seat.position.set(-X + .35, 0, Z - .1); seat.rotation.y = Math.PI * .72; root.add(seat); const pouf = prop(assets, "ottoman", .42); pouf.position.set(X - .5, 0, Z - .1); root.add(pouf); const bust = prop(assets, "bust", .62); bust.position.set(X - .1, 1.15, -Z + 1.4); if (venue === "grand-atelier") root.add(bust);
  // Gold dust hangs in the window light.
  live.motes = confetti(high ? 130 : 50, .085, [13, 3.6, 8.6], ["#ffd98f", "#fff1cf", "#ffc46a"], .05); live.motes.position.set(0, .1, .2); root.add(live.motes);
  kit.build(root); instanceProps(root);
  live.samples = displayCase(live.displays);
  live.glow = rackGlow(live.racks);
  root.add(live.samples, live.glow);
  return { root, live };
}
const chandelier = (M) => { const g = new T.Group(), pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; pts.push([Math.cos(a) * .6, .35, Math.sin(a) * .6]); } g.add(new T.Mesh(new T.TorusGeometry(.6, .03, 8, 48).rotateX(Math.PI / 2).translate(0, .3, 0), M.gold), new T.Mesh(rod(.02, 1.4, 0, .9, 0), M.gold), new T.Mesh(bulbs(pts, .06), M.bulb)); return g; };
const mirrorStandIn = (M) => { const g = new T.Group(); g.add(new T.Mesh(place(new T.TorusGeometry(.5, .06, 10, 48).scale(.8, 1.5, 1), 0, .95, 0), M.gold), new T.Mesh(place(new T.CircleGeometry(.5, 40).scale(.8, 1.5, 1), 0, .95, -.01), M.marble)); return g; };
/** A lacquered lockstitch machine: cream body, rose-gold wheel, foot and trim, in one draw. */
function sewingStandIn() {
  const cream = [.95, .86, .72], rose = [.86, .40, .28], parts = [], add = (c, ...gs) => { for (let g of gs) { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute("uv"); g.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3)); parts.push(g); } };
  const arm = new T.CatmullRomCurve3([[.255, .06, 0], [.250, .22, 0], [.215, .365, 0], [.08, .405, 0], [-.10, .400, 0], [-.235, .385, 0]].map((p) => new T.Vector3(...p)));
  add(cream, cushion(.74, .07, .27, 0, .035, 0), new T.TubeGeometry(arm, 36, .068, 14).scale(1, 1, .92), cushion(.115, .25, .15, -.262, .335, 0), place(new T.SphereGeometry(.072, 16, 10).scale(1, 1, .92), .255, .40, 0), place(new T.SphereGeometry(.075, 14, 8), .20, .36, 0));
  const wheel = place(new T.TorusGeometry(.098, .017, 10, 32).rotateY(Math.PI / 2), .385, .355, 0); add(rose, wheel, place(new T.CylinderGeometry(.028, .028, .12, 16).rotateZ(Math.PI / 2), .345, .355, 0));
  for (let i = 0; i < 5; i++) add(rose, new T.CylinderGeometry(.007, .007, .10, 6).translate(0, .05, 0).rotateX(i / 5 * TAU).translate(.385, .355, 0));
  add(rose, rod(.009, .15, -.262, .15, 0, 8), box(.05, .010, .07, -.262, .078, .01), rod(.016, .06, -.262, .485, 0, 12), rod(.007, .13, .06, .52, 0, 8), rod(.030, .075, .06, .53, 0, 14, .024), place(new T.TorusGeometry(.030, .008, 8, 20), -.262, .33, .080), box(.42, .012, .004, .0, .404, .064), box(.60, .008, .004, 0, .045, .137));
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .16 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float rimLight=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.6); outgoingLight+=diffuseColor.rgb*.10+vec3(1.,.74,.46)*rimLight*.62;\n#include <opaque_fragment>"); };
  m.customProgramCacheKey = () => "enamel"; const g = new T.Group(); g.add(new T.Mesh(mergeGeometries(parts), m)); return g;
}
/** The dye fountain's pool, cup and falling sheet in one draw. `part` is 1 on the sheet. */
function fountain() {
  const flat = (r, y) => new T.CircleGeometry(r, 48).rotateX(-Math.PI / 2).translate(0, y, 0), parts = [flat(.70, .51), flat(.33, .985), turned([[.36, 1.0], [.41, .8], [.44, .52]], 40)];
  parts.forEach((g, i) => g.setAttribute("part", new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(i > 1 ? 1 : 0), 1)));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true, uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color("#ff9ad0") } }, vertexShader: "attribute float part; varying vec3 w; varying vec2 vUv; varying float vPart; void main(){ vUv=uv; vPart=part; vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }",
    fragmentShader: NOISE + `varying vec3 w; varying vec2 vUv; varying float vPart; uniform float uTime; uniform vec3 uColor;
      void main(){
        if(vPart>.5){ float n=noise(vec2(vUv.x*46.,vUv.y*3.-uTime*3.2)); gl_FragColor=vec4(mix(uColor,vec3(1.),.45)*1.2,smoothstep(.42,.9,n)*.75); return; }
        vec2 p=vUv-.5; float a=atan(p.y,p.x), r=length(p); float n=noise(vec2(a*2.+uTime*.6,r*9.-uTime))*.6+noise(w.xz*7.+uTime*.8)*.6; vec3 iri=.55+.45*cos(6.283*(n+vec3(0.,.33,.62))+uTime*.5); float rip=pow(.5+.5*sin(r*46.-uTime*6.),6.); gl_FragColor=vec4(mix(uColor,iri,.32)*(.55+n*.75)+rip*.18,1.);
      }` });
  return new T.Mesh(mergeGeometries(parts), m);
}

/** A garment off the body: on a rail, on a cushion, in someone's hands or on the table. */
export function piece(kind, assets, high, size = 1, centre = false) {
  const g = assets?.figure ? assets.figure[kind] : garment(kind), m = couture(kind, assets?.figure ? assets : null, high); tint(m, kind, { q: 0, d: -1 });
  const mesh = new T.Mesh(g, m), out = new T.Group(); if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()), k = size / Math.max(s.x * (centre ? 1 : 0), s.y, s.z * (centre ? 1 : 0)); mesh.castShadow = !m.transparent; mesh.position.set(-c.x * k, (centre ? -c.y : -b.min.y) * k, -c.z * k); mesh.scale.setScalar(k); if (m.transparent) mesh.renderOrder = 3; out.add(mesh); out.userData.material = m; return out;
}

// ---- the show -----------------------------------------------------------------------
function buildRunway(venue, look, M, assets, high, mirror, detail) {
  const root = new T.Group(), kit = new Kit(), live = { turn: [] }; root.position.z = RUNWAY_Z; const L = FRONT - BACK, mid = (FRONT + BACK) / 2;
  // One fixed key and a glossy horizon, with the actual reflected show
  // composited later. The floor outside the stage shares the same lighting.
  const neon = venue === "shibuya-prism";
  live.mirror = mirror;
  live.pools = [new T.Vector4(), new T.Vector4()];
  const floor = (surface, deck) => {
    const mat = new T.ShaderMaterial({
      uniforms: {
        ...(deck && mirror ? mirror.uniforms : {}),
        grain: { value: detail.map("plaster") },
        base: { value: surface.color }, tile: { value: surface.map },
        key: { value: new T.Color(look.sun[0]).multiplyScalar(.68) },
        sky: { value: new T.Color(look.fill[0]) }, walkers: { value: live.pools },
      },
      vertexShader: `varying vec2 deckXZ, coords; varying vec3 toEye;
        void main(){
          deckXZ=position.xz; coords=uv;
          vec4 p=modelMatrix*vec4(position,1.);
          toEye=cameraPosition-p.xyz;
          gl_Position=projectionMatrix*viewMatrix*p;
        }`,
      fragmentShader: `varying vec2 deckXZ, coords; varying vec3 toEye;
        uniform vec4 walkers[2]; uniform vec3 base, key, sky; uniform sampler2D tile, grain;
        ${deck && mirror ? MIRROR : ""}
        void main(){
          vec3 c=base${surface.map ? "*texture2D(tile,coords).rgb" : ""};
          float grazing=1.-abs(normalize(toEye).y);
          c=c*(key+sky*.29)+sky*(.012+.13*pow(grazing,5.));
          vec4 polish=texture2D(grain,deckXZ*.58);
          c*=.92+.08*polish.b;
          ${deck && mirror ? `vec4 reflection=craftMirror(cameraPosition-toEye,(polish.rg-.5)*.004);
          float sheen=(.21+.34*grazing*grazing)*(1.-.14*polish.a)*polish.b;
          c=mix(c,min(reflection.rgb,vec3(3.)),reflection.a*sheen);` : ""}
          ${deck ? `for(int i=0;i<2;i++){
            vec4 w=walkers[i];
            vec2 d=(deckXZ-w.xy)*vec2(1.9,3.);
            c*=1.-.43*exp(-dot(d,d)*2.)-.24*exp(-dot(d,d)*8.);
            float radius=length(deckXZ-vec2(w.z,w.y));
            float ring=1.-smoothstep(.025,.055,abs(radius-.54));
            c+=(i==0?vec3(1.,.26,.52):vec3(.24,.81,1.))*ring*w.w*3.2;
          }` : ""}
          gl_FragColor=vec4(c,1.);
        }`,
    });
    mat.userData.metres = surface.userData.metres;
    return mat;
  };
  const deckMat = floor(neon ? { color: new T.Color("#241a4a"), userData: {} } :
    M.surf("marble", venue === "riviera-terrace" ? "#ffeedd" : "#f7ece4", 2.4), true);
  const surround = floor(M.floor, false);
  const top = new T.Mesh(metres(box(HALF * 2, .12, L, 0, DECK - .06, mid), 2.4), deckMat); top.renderOrder = -1; top.receiveShadow = true; root.add(top); live.top = top; kit.add(M.dark, box(HALF * 2 - .1, DECK - .1, L - .1, 0, (DECK - .1) / 2, mid));
  for (const k of [-1, 1]) { kit.add(M.gold, box(.05, .05, L, k * (HALF + .01), DECK - .02, mid)); kit.add(k > 0 || venue !== "shibuya-prism" ? M.neon : M.pink, box(.035, .05, L, k * (HALF + .03), DECK - .14, mid)); } kit.add(M.neon, box(HALF * 2, .05, .035, 0, DECK - .14, FRONT + .03)); kit.add(M.gold, box(HALF * 2 + .1, .05, .05, 0, DECK - .02, FRONT + .01));
  kit.add(surround, box(34, .2, 34, 0, -.1, mid));
  if (venue === "shibuya-prism") for (let i = 0; i < 12; i++) kit.add(i % 2 ? M.neon : M.pink, box(HALF * 2 - .5, .008, .018, 0, DECK + .003, BACK + 1 + i * 1.15));
  // Fold the two fixed runway lights into the fabric vertices. Retain the
  // scanned texture and folds without lighting every pixel of the backdrop.
  const fabric = surface => {
    const m = new T.ShaderMaterial({
      side: surface.side,
      uniforms: {
        base: { value: surface.color }, tile: { value: surface.map },
        key: { value: new T.Color(look.sun[0]).multiplyScalar((look.sun[1] * look.show.sun + 1.85) / Math.PI) },
        fill: { value: new T.Color(look.fill[0]).multiplyScalar(.36) },
      },
      vertexShader: `varying vec2 coords; varying vec3 light; uniform vec3 key,fill;
        void main(){
          coords=uv;
          light=fill+key*max(0.,dot(normal,normalize(vec3(-3.,6.,7.))));
          vec4 p=vec4(position,1.);
          #ifdef USE_INSTANCING
            p=instanceMatrix*p;
          #endif
          gl_Position=projectionMatrix*modelViewMatrix*p;
        }`,
      fragmentShader: `varying vec2 coords; varying vec3 light; uniform vec3 base; uniform sampler2D tile;
        void main(){gl_FragColor=vec4(base*light${surface.map ? "*texture2D(tile,coords).rgb" : ""},1.);}`,
    });
    m.userData.metres = surface.userData.metres;
    return m;
  };
  const velvet = fabric(M.velvet), wall = fabric(M.wall);
  // Two sides of tiered velvet benches, and a front row on poufs facing up the runway.
  const spots = [], rows = high ? 3 : 2, per = 13, bench = .50, pitch = (L - 1.6) / per;
  for (const k of [-1, 1]) for (let r = 0; r < rows; r++) {
    const x = k * (3.25 + r * .98), y = .16 + r * .30, shift = (r % 2) * .4;
    kit.add(M.dark, box(.98, y, L - .6, x, y / 2, mid + .3)); kit.add(M.gold, box(.03, .03, L - .6, x - k * .49, y - .01, mid + .3));
    for (let i = 0; i < per; i++) spots.push([x + ((i * 7 + r * 3) % 5 - 2) * .02, y, BACK + 1.6 + i * pitch + shift, k * -Math.PI / 2 + ((i * 13 + r) % 7 - 3) * .05]);
    // Benches seat four, four and five.
    for (const [from, to] of [[0, 3], [4, 7], [8, 12]]) {
      const z0 = BACK + 1.6 + from * pitch + shift - .42, z1 = BACK + 1.6 + to * pitch + shift + .42, z = (z0 + z1) / 2, w = z1 - z0;
      kit.add(velvet, cushion(.46, .15, w, x + k * .04, y + bench - .075, z)); kit.add(M.gold, box(.44, .025, w - .06, x + k * .04, y + bench - .165, z));
      for (const e of [z0 + .10, z1 - .10]) kit.add(M.gold, rod(.018, bench - .17, x - k * .14, y + (bench - .17) / 2, e, 8), rod(.018, bench - .17, x + k * .22, y + (bench - .17) / 2, e, 8));
    }
  }
  for (let i = 0; i < 10; i++) { const k = i % 2 ? 1 : -1, x = k * (2.7 + (i >> 1) * .80), z = FRONT + 1.5 + (i >> 1) % 2 * .85; spots.push([x, 0, z, Math.PI + k * .35]); kit.add(velvet, place(turned([[0, .50], [.21, .50], [.26, .46], [.27, .38], [.25, .30]].reverse(), 20), x, 0, z)); kit.add(M.gold, rod(.24, .03, x, .285, z, 20), rod(.05, .27, x, .135, z, 10), rod(.17, .02, x, .01, z, 20)); }
  const guests = crowd(assets, look, spots), pops = flashes(guests.userData.phones, guests.userData.u); guests.renderOrder = -2; root.add(guests, pops); live.guests = guests.userData.u;
  // Velvet stanchions along the front row.
  for (const k of [-1, 1]) for (let i = 0; i < 7; i++) { const z = BACK + 2 + i * 1.95; kit.add(M.gold, rod(.022, .8, k * 2.45, .4, z, 10), place(new T.IcosahedronGeometry(.045), k * 2.45, .83, z), place(turned([[.12, 0], [.12, .03], [.03, .07]], 9), k * 2.45, 0, z)); if (i < 6) { const c = new T.QuadraticBezierCurve3(new T.Vector3(k * 2.45, .74, z), new T.Vector3(k * 2.45, .42, z + .97), new T.Vector3(k * 2.45, .74, z + 1.95)); kit.add(velvet, new T.TubeGeometry(c, 12, .028, 7)); } }
  // Portal and curtains.
  const pz = BACK - .2;
  const curtains = new T.InstancedMesh(drape(3.4, 6.3, 9, .16), M.velvet, 2);
  curtains.frustumCulled = false; live.curtains = curtains; root.add(curtains);
  kit.add(velvet, place(drape(6.6, 1.3, 14, .12), 0, venue === "riviera-terrace" ? 5.2 : 5.6, pz - .55));
  // The pit camera is far behind the cast. Fold its silhouette into the trim batch.
  const cx = 2.85, cz = BACK + .3;
  kit.add(M.dark, box(.28, .24, .45, cx, 1.36, cz), place(rod(.10, .22, 0, 0, 0).rotateX(Math.PI / 2), cx, 1.36, cz + .3));
  for (const k of [-1, 0, 1]) kit.add(M.dark, rod(.022, 1.32, 0, 0, 0, 6).rotateZ(k * .24).translate(cx + k * .15, .64, cz));
  if (venue === "grand-atelier") {
    const W = 7.4, sky = M.glow("#ffe6c4", 1.5); for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const z = BACK + 1 + i * 3; kit.add(wall, place(arch(2.05, 3.1, .46, .5), k * W, 0, z, Math.PI / 2)); kit.add(sky, place(new T.ShapeGeometry(archShape(.01, 3.1, 1.02), 20), k * (W + .3), 0, z, k * -Math.PI / 2)); kit.add(M.marble, place(turned([[.24, 0], [.24, .2], [.17, .28], [.15, 3.0], [.22, 3.15], [.25, 3.3]], 22), k * (W - .42), 0, z + 1.5)); kit.add(M.gold, box(.5, .08, .5, k * (W - .42), 3.34, z + 1.5)); }
    for (const k of [-1, 1]) kit.add(wall, box(.7, .8, 20, k * W, 5.0, mid)), kit.add(M.gold, box(.86, .09, 20, k * (W - .02), 4.62, mid)); kit.add(wall, doorway(15.2, 5.2, 6.3, 3.0, .4, true).translate(0, 0, pz)); kit.add(velvet, place(drape(8, 7, 20, .1), 0, 3.5, pz - 1.6)); kit.add(wall, place(arch(6.3, 3.0, .5, .5), 0, 0, pz)); kit.add(M.gold, place(arch(6.2, 3.0, .07, .62), 0, 0, pz));
    for (let i = 0; i < 7; i++) kit.add(M.gold, place(new T.TorusGeometry(W, .07, 6, 40, Math.PI), 0, 5.2, BACK + i * 2.7)); const vault = new T.Mesh(new T.CylinderGeometry(W + .1, W + .1, 20, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(0, 5.2, mid), M.glow("#f7c9a8", .30)); vault.material.side = T.DoubleSide; root.add(vault);
    for (let i = 0; i < 3; i++) { const c = prop(assets, "chandelier", 2.0, () => chandelier(M)); c.position.set(0, 5.6, BACK + 3 + i * 4.6); root.add(c); } for (const k of [-1, 1]) { const b = prop(assets, "bust", .8); b.position.set(k * 3.9, 1.1, BACK + .5); root.add(b); kit.add(M.marble, box(.6, 1.1, .6, k * 3.9, .55, BACK + .5)); }
  } else if (venue === "shibuya-prism") {
    const rib = (s, z, m) => { const pts = [[-6.2, 0], [-7.2, 3.4], [-3.4, 7], [3.4, 7], [7.2, 3.4], [6.2, 0]].map(([x, y]) => new T.Vector3(x * s, y * s, z)); for (let i = 0; i < 5; i++) { const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), g = new T.CylinderGeometry(.045, .045, d.length(), 8); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())); const c = a.clone().add(b).multiplyScalar(.5); kit.add(m, g.translate(c.x, c.y, c.z)); const h = new T.CylinderGeometry(.15, .15, a.distanceTo(b), 6); h.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d)); kit.add(M.dark, h.translate(c.x * 1.03, c.y * 1.03, c.z - .1)); } };
    for (let i = 0; i < 8; i++) rib(1, BACK + i * 2.25, i % 2 ? M.neon : M.pink); const main = screen(9, 5, look.accent, look.neon); main.position.set(0, 3, pz - .8); root.add(main); live.turn.push({ screen: main }); for (const k of [-1, 1]) for (let i = 0; i < 2; i++) { const s = screen(4.6, 2.2, look.accent, look.neon); s.position.set(k * 7, 3.6, BACK + 4.5 + i * 6); s.rotation.y = k * -Math.PI / 2; root.add(s); live.turn.push({ screen: s }); }
    const prism = new T.MeshStandardMaterial({ color: "#e9dcff", roughness: .04, metalness: .15, flatShading: true, emissive: "#7a4dff", emissiveIntensity: .35 });
    live.prisms = new T.InstancedMesh(new T.OctahedronGeometry(1), prism, 14);
    live.prisms.frustumCulled = false; root.add(live.prisms);
    kit.add(M.dark, box(20, 9, .4, 0, 4.5, pz - 1.2));
  } else {
    for (const k of [-1, 1]) for (let i = 0; i < 26; i++) kit.add(M.white, place(turned([[.07, 0], [.10, .06], [.05, .18], [.09, .42], [.04, .6], [.08, .7]], 6), k * 7.2, .12, BACK - .5 + i * .62)); for (const k of [-1, 1]) kit.add(M.marble, box(.36, .12, 17, k * 7.2, .88, mid), box(.36, .12, 17, k * 7.2, .06, mid)); kit.add(wall, place(arch(6.3, 2.6, .55, .7), 0, 0, pz), doorway(8.4, 6.9, 6.3, 2.6, .4).translate(0, 0, pz)); kit.add(M.marble, box(8.9, .22, .9, 0, 6.95, pz - .2)); kit.add(M.marble, place(arch(6.2, 2.6, .1, .82), 0, 0, pz)); for (const k of [-1, 1]) kit.add(wall, place(arch(1.9, 2.5, .4, .6), k * 5.3, 0, pz)), kit.add(M.marble, box(.5, .14, .8, k * 6.7, 2.6, pz));
    // Roses and bougainvillea are painted per vertex and join the trim batch, so the garland costs no draw.
    const flowers = garland({ high, z: pz + .40 }), petal = new T.MeshStandardMaterial({ vertexColors: true, roughness: .82 }), leaf = new T.MeshStandardMaterial({ vertexColors: true, roughness: .5 });
    petal.userData.glow = .26; leaf.userData.glow = .16;
    kit.add(petal, flowers.petals); kit.add(leaf, flowers.leaves); kit.add(M.glow("#ffc56e", 2.1), bulbs(flowers.lights, .019));
    const strings = []; for (let s = 0; s < 8; s++) for (let i = 0; i <= 20; i++) { const t = i / 20, z = BACK + s * 2.2; strings.push([mix(-7.2, 7.2, t), 6.1 - Math.sin(t * Math.PI) * .8 + Math.sin(s) * .1, z]); } kit.add(M.bulb, mergeGeometries(strings.map(([x,y,z]) => place(new T.OctahedronGeometry(.067), x,y,z)))); for (const k of [-1, 1]) for (let s = 0; s < 8; s += 1) kit.add(M.white, rod(.05, 6.2, k * 7.2, 3.1, BACK + s * 2.2, 8)); for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { const o = prop(assets, i % 2 ? "planter" : "olive", i % 2 ? .6 : 2.3); o.position.set(k * 6.5, 0, BACK + 2.4 + i * 5.2); root.add(o); }
    const sail = new T.Shape();
    sail.moveTo(0, 0); sail.quadraticCurveTo(2.2, 3, 0, 8); sail.closePath();
    const canvas = M.glow("#ffe2c4"); canvas.side = T.DoubleSide;
    for (let i = 0; i < 4; i++) {
      const x = -90 + i * 55, z = -60 - (i * 37 % 40);
      kit.add(M.white, place(new T.CylinderGeometry(.9, .5, 6, 8, 1).scale(1, 1, .5).rotateZ(Math.PI / 2), x, -8.4, z, 0, 1.3));
      kit.add(canvas, place(new T.ShapeGeometry(sail), x, -7.36, z, 0, 1.3));
    }
  }
  live.lights = lightRig(look); root.add(live.lights);
  live.pivot = new T.Object3D();
  for (let i = 0; i < 8; i++) kit.add(M.dark, rod(.16, .4, (i % 2 ? 1 : -1) * 4.4, 7.1, BACK + 1.2 + (i >> 1) * 3.9, 12));
  live.rain = confetti(high ? 420 : 160, .085, [9, 7.5, 15], ["#ffd77a", "#ff8fc0", "#fff4da", look.neon, look.accent], .95); live.rain.position.z = mid; root.add(live.rain);  live.motes = confetti(high ? 170 : 70, .06, [11, 6, 16], ["#ffe6b0", "#fff6e2", look.neon], .10); live.motes.position.z = mid; root.add(live.motes);
  kit.build(root, false, look); instanceProps(root);
  live.cull = visibleRows(root, guests);
  // The cast, audience and deck cover most of the polished floor. Fill its
  // remaining pixels last so hidden marble and parquet skip the texture fetch.
  for (const mesh of root.children) if (mesh.material === surround) mesh.renderOrder = 10;
  return { root, live };
}

export function createWorld({ scene, camera, renderer, venue, assets, high }) {
  const { background, environment, environmentIntensity, fog } = scene;
  const detail = detailPalette(high), hide = [];
  const mirror = high && renderer?.getContext ? createMirror(renderer, scene, camera, { level: DECK, scale: .38, every: 2, hide }) : null;
  const look = LOOKS[venue] ?? LOOKS["grand-atelier"], M = materials(assets, high, look), root = new T.Group(); scene.add(root);
  scene.background = new T.Color(look.sky); scene.fog = new T.Fog(...look.fog); if (assets) { scene.environment = assets.hdr[venue].clone(); scene.environment.needsUpdate = true; } scene.environmentIntensity = look.env;
  const spot = { sun: new T.Vector3(5, 5, -9).normalize(), tint: look.rim[0] };
  detail(M.velvet, "cloth", { scale: 3, bump: .34, cavity: .5, rough: .42 });
  translucent(M.velvet, { ...spot, thin: .32, mask: "gDetail.b" });
  const atelier = buildAtelier(venue, look, M, assets, high), runway = buildRunway(venue, look, M, assets, high, mirror, detail);
  root.add(atelier.root, runway.root);
  const { top, lights, motes, rain, curtains } = runway.live;
  top.name = "Mirror catwalk";
  curtains.name = "Velvet curtains";
  hide.push(top, lights, motes, rain);
  runway.live.lights.name = "Runway spots";
  const time = [], sky = []; let dome = null;
  if (venue === "riviera-terrace") { const s = new T.Vector3(-.55, .13, -.82); dome = skyDome("#2f3176", "#c65a76", "#ff9a4e", s); const w = sea(s); root.add(dome, w); sky.push(dome, w); time.push(dome.material.uniforms.uTime, w.material.uniforms.uTime); }
  const sparkles = new Sparkles(high ? 900 : 360); root.add(sparkles.mesh); time.push(sparkles.time);
  // Hand-written shaders draw straight to the screen on low, so they convert colour like the rest.
  const shaders = new Set();
  root.traverse((o) => { const m = o.material; if (m?.isShaderMaterial && !shaders.has(m)) { shaders.add(m); m.forceSinglePass = true; m.fragmentShader = m.fragmentShader.replace(/\}\s*$/, "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"); } });
  // Shared environment plus a warm key, cool edge and hemispherical fill.
  const hemi = new T.HemisphereLight(look.fill[0], look.fill[1]), sun = new T.DirectionalLight(look.sun[0]), rim = new T.DirectionalLight(look.rim[0]);
  root.add(hemi, sun, sun.target, rim, rim.target);
  sun.shadow.radius = 2;
  sun.shadow.mapSize.set(1536, 1536); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 34 });
  sun.shadow.camera.updateProjectionMatrix();
  const restore = useFilmic(renderer, look.exposure);
  let draw = null;
  if (renderer?.getContext) {
    draw = pipeline(renderer, scene, camera, atelier, runway, sun, sky, look, venue === "shibuya-prism", high);
  }
  let onShow = null;
  function set(show) {
    if (show === onShow) return;
    onShow = show; atelier.root.visible = !show; runway.root.visible = show;
    scene.environmentIntensity = show ? look.show.env : look.env;
    hemi.intensity = look.fill[2] * (assets ? 1 : 1.9) * (show ? look.show.fill : 1);
    sun.intensity = show ? look.sun[1] * look.show.sun + 1.85 : look.sun[1];
    rim.intensity = show ? look.rim[1] : .46;
    const z = show ? RUNWAY_Z - 1 : 0;
    sun.target.position.set(0, 0, z);
    if (show) sun.position.set(-3, 6, z + 7);
    else sun.position.set(look.sun[2][0] * 1.5, look.sun[2][1] * 1.5, look.sun[2][2] * 1.5);
    rim.target.position.set(0, 1, z); rim.position.set(5, 6, z - 9);
    for (const o of sky) o.layers.mask = show || !draw ? 1 : 2;
  }
  const dyeTo = new T.Color("#ff9ad0");
  function update(t, dt, info) {
    for (const u of time) u.value = t; const A = atelier.live, R = runway.live;
    if (atelier.root.visible) {
      const clock = info.reducedMotion ? 0 : t;
      for (let i = 0; i < A.displays.length; i++) {
        const p = A.displays[i], on = info.focus.includes(p.userData.id);
        p.rotation.y = clock * .6 + i; p.position.y = 1.34 + Math.sin(clock * 1.6 + i * 1.3) * .03;
        p.scale.setScalar(mix(p.scale.x, on ? 1.18 : 1, Math.min(1, dt * 10)));
      }
      A.glow.userData.update(dt, info, clock);
      if (info.dye) dyeTo.set(info.dye);
      for (const m of A.dye) {
        m.uniforms.uTime.value = clock;
        m.uniforms.uColor.value.lerp(dyeTo, Math.min(1, dt * 4));
      }
      A.sew.position.y = .82 + (info.sewing ? Math.abs(Math.sin(clock * 38)) * .012 : 0);
      for (const s of A.turn) s.screen.material.uniforms.uTime.value = clock;
      A.motes.visible = !info.reducedMotion; A.motes.material.uniforms.uTime.value = t;
    }
    if (runway.root.visible) {
      R.cull(camera);
      R.rain.material.uniforms.uFountain.value = info.fountain;
      const { hype, flash, open, rain, walkers, finale } = info; R.guests.uTime.value = info.reducedMotion ? 0 : t; R.guests.uCheer.value = clamp(.15 + hype * .85, 0, 1); R.guests.uRate.value = info.reducedMotion ? -1 : clamp(.10 + hype * .42 + flash, 0, 1); R.rain.visible = rain > 0; R.motes.visible = !info.reducedMotion; R.rain.material.uniforms.uTime.value = t; R.rain.material.uniforms.uAmount.value = rain; R.motes.material.uniforms.uTime.value = t;
      const b = R.pivot, lights = R.lights, clock = info.reducedMotion ? 0 : t;
      if (R.open !== open) {
        R.open = open;
        b.scale.set(1 - .76 * open, 1, 1); b.rotation.set(0, 0, 0);
        for (let i = 0; i < 2; i++) {
          b.position.set((i ? 1 : -1) * (1.7 * b.scale.x + open * 2.45), 3.15, BACK - .95);
          b.updateMatrix(); R.curtains.setMatrixAt(i, b.matrix);
        }
        R.curtains.instanceMatrix.needsUpdate = true; b.scale.setScalar(1);
      }
      lights.material.uniforms.uTime.value = clock;
      lights.material.uniforms.power.value.set((venue === "riviera-terrace" ? .15 : venue === "shibuya-prism" ? .34 : .20) * (1 + hype * .7 + finale), .22 + finale * .2);
      for (let i = 0; i < 8; i++) {
        const k = i % 2 ? 1 : -1;
        b.position.set(k * 4.4, 7, BACK + 1.2 + (i >> 1) * 3.9);
        b.rotation.set(Math.sin(clock * .55 + i * 1.4) * .32, 0, k * (-.42 + Math.sin(clock * .7 + i * 2.1) * .30));
        // Beams hardly show against the sunset, so the terrace lights every other pair.
        b.scale.setScalar(venue === "riviera-terrace" && i & 2 ? 0 : 1);
        b.updateMatrix(); lights.setMatrixAt(i, b.matrix);
      }
      b.scale.setScalar(1);
      for (const s of R.turn) s.screen.material.uniforms.uTime.value = clock;
      if (R.prisms) {
        for (let i = 0; i < 14; i++) {
          const radius = .26 + (i * 5 % 4) * .09;
          b.scale.set(radius, radius * 1.7, radius); b.rotation.set(0, clock * .5 + i, 0);
          b.position.set((i % 2 ? 1 : -1) * (3.2 + (i * 3 % 5) * .55), 3.7 + (i * 7 % 5) * .42 + Math.sin(clock * .8 + i) * .18, BACK + 1.4 + i * 1.05);
          b.updateMatrix(); R.prisms.setMatrixAt(i, b.matrix);
        }
        R.prisms.instanceMatrix.needsUpdate = true;
      }
      b.scale.set(.74, .95, .74);
      for (let i = 0; i < 2; i++) {
        const w = walkers[i], x = w.x, z = w.z;
        b.position.set(x * .5 + (i ? 3.4 : -3.4), 8.4, z - 2.4);
        b.lookAt(V1.set(x, .5, z)); b.rotateX(-Math.PI / 2);
        b.updateMatrix(); lights.setMatrixAt(i + 8, b.matrix);
        R.pools[i].set(x, z, w.light ?? x, w.light === undefined ? 0 : w.lit ? 1 : .4);
      }
      b.scale.setScalar(1); lights.instanceMatrix.needsUpdate = true;
    }
    if (draw?.u) { draw.u.uFlash.value = info.flash ? info.flash * .10 : 0; draw.u.uFade.value = info.fade ?? 0; }
  }
  // Hand each prop its station number so it can answer when someone comes close.
  let d = 0; for (const s of STATIONS) if (s.type === "display") atelier.live.displays[d++].userData.id = s.id;
  function dispose() {
    restore();
    mirror?.dispose();
    sun.shadow.dispose();
    // The wardrobe reuses cuts and materials across performers. Release each
    // object once, including scans used only by the static studio plate.
    const resources = new Set();
    function collect(m) {
      if (!m || resources.has(m)) return;
      resources.add(m);
      for (const t of Object.values(m)) if (t?.isTexture) resources.add(t);
      for (const u of Object.values(m.uniforms ?? {})) {
        if (u.value?.isTexture && !u.value.isRenderTargetTexture) resources.add(u.value);
      }
    }
    root.traverse(o => {
      if (o.isInstancedMesh) resources.add(o);
      if (o.geometry) resources.add(o.geometry);
      for (const m of [o.material].flat()) collect(m);
    });
    M.all.forEach(collect);
    resources.delete(top.material.uniforms.grain.value); // Owned by the detail palette.
    for (const item of resources) item.dispose();
    detail.dispose();
    root.removeFromParent();
    if (scene.environment !== environment) scene.environment?.dispose();
    Object.assign(scene, { background, environment, environmentIntensity, fog });
  }
  return { root, look, spot, detail, set, update, draw, sparkles, sign: atelier.live.sign,
    reset() { sparkles.reset(); atelier.live.glow.userData.reset(); }, dispose };
}
