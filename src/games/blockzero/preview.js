// Turntable for the Gunsmith and the operator picker. Drawn into the frame
// before grading, so finishes look exactly as they do in a match.
import * as THREE from "three";
import { buildGun, studioShot, studioSlot } from "./gunmodel.js";
import { loadKatana } from "./katana-model.js";
import { createOperators } from "./operators.js";
import { lightRig } from "./world.js";
import { cleanBuild, SLOTS } from "./weapons.js";
import { filter, gunModel, canStream, fileUrl, familyOf, families, compactArt, prepareSkins } from "./assets.js";

// Looks that stream in their own pack, after the operators of the first frame.
const latePack = look => {
  const key=familyOf(look);
  return key && [key,families[key]];
};
const loadedKits = pack => Object.fromEntries(Object.keys(families).map(key=>[key,!!pack?.[key]]));

// The fast lobby has no map HDRI, so polished metal reflects this photographer's
// studio instead. u .75 faces the lens, .5 is screen right, .25 is behind the
// subject; v .5 is the horizon and 1 is overhead.
// Each softbox is [red, green, blue, u, v, half width, half height, edge]. The
// edge is the power of its super-ellipse: 2 is a plain glow, 4 a flat panel.
const SOFTBOXES = [
  [3.1, 2.56, 1.82, .872, .705, .088, .118, 3],      // the big key, where the warm lamp hangs
  [2.9, 1.8, .86, .725, .575, .06, .16, 2.4],        // a warm panel by the lens: gold on every flat side
  [1.02, 1.3, 1.52, .604, .6, .036, .2, 2.6],        // a tall cool strip for long highlights
  [1.15, 1.98, 2.3, .318, .655, .11, .075, 2.6],     // steel-blue rim behind the right shoulder
  [3.1, 1.86, .74, .106, .545, .058, .105, 2.4],     // tungsten kicker on the left edges
  [.2, .78, .66, .97, .455, .05, .07, 2],            // a breath of mint under the key
];
const PROBE = [256,128];
/** The light of the whole room, as half floats. It never changes, so it is worked out once for all studios. */
function paintStudio() {
  const [w,h]=PROBE, light=new Float32Array(w*h*3), pixels=new Uint16Array(w*h*4).fill(THREE.DataUtils.toHalfFloat(1));
  const across=new Float32Array(w), smooth=THREE.MathUtils.smoothstep, lump=x=>Math.exp(-x*x);
  for (let x=0;x<w;x++) across[x]=.5+.5*Math.cos((x+.5)/w*Math.PI*2-Math.PI/2);
  // The room: dark below, one unbroken scrim that brightens all the way to the
  // zenith, and cool steel right round the horizon. That band is strongest behind
  // the subject, which is what its top edges show to a lens just above them.
  for (let y=0,o=0;y<h;y++) {
    const v=(y+.5)/h, scrim=smooth(v,.5,1), rise=.025+.03*v+scrim*scrim;
    const band=1.6*lump((v-.54)/.075), bounce=.085*lump((v-.27)/.13);
    for (let x=0;x<w;x++,o+=3) {
      const back=across[x], steel=band*(.12+.88*back*Math.sqrt(back)), floor=bounce*(1-.6*back);
      light[o]=rise*.95+steel*.5+floor*1.12;
      light[o+1]=rise+steel*.82+floor;
      light[o+2]=rise*1.06+steel*1.08+floor*.92;
    }
  }
  for (const [r,g,b,u0,v0,wide,tall,edge] of SOFTBOXES) {
    for (let x=0;x<w;x++) { const d=(x+.5)/w-u0; across[x]=Math.exp(-((Math.abs(d-Math.round(d))/wide)**edge)); }
    for (let y=0;y<h;y++) {
      const up=Math.exp(-((Math.abs((y+.5)/h-v0)/tall)**edge));
      // Most of the room is out of reach of any one box.
      if (up>2e-5) for (let x=0;x<w;x++) {
        const e=across[x]*up, o=(y*w+x)*3;
        if (e>2e-5) { light[o]+=r*e; light[o+1]+=g*e; light[o+2]+=b*e; }
      }
    }
  }
  for (let i=0,o=0;i<pixels.length;i+=4,o+=3) for (let c=0;c<3;c++) pixels[i+c]=THREE.DataUtils.toHalfFloat(light[o+c]);
  return pixels;
}
let studioLight=null;
function studioProbe() {
  const map=new THREE.DataTexture(studioLight??=paintStudio(),...PROBE,THREE.RGBAFormat,THREE.HalfFloatType);
  map.name="studio probe";
  map.mapping=THREE.EquirectangularReflectionMapping;
  // A data texture is read pixel by pixel unless told otherwise, which would put the steps back.
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.wrapS=THREE.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

// The turntable people stand on. Its profile runs from the middle of the top to
// the foot, in metres: [radius, height, lit]. Two of these stand side by side in
// a squad, so the foot stays inside half the distance between two friends.
const DECK = -.925, PLINTH = [[0,0],[.535,0],[.5425,-.0065,1],[.556,-.0105],[.556,-.058],[.586,-.058],[.594,-.064],[.594,-.084]];
const FOOT = DECK+PLINTH.at(-1)[1];
function plinthGeometry(sides=96) {
  const at=[], out=[], lit=[], index=[];
  // Every face has rings of its own, which keeps the machined edges crisp.
  for (let k=1;k<PLINTH.length;k++) {
    const [r0,y0]=PLINTH[k-1], [r1,y1,on=0]=PLINTH[k], l=Math.hypot(r1-r0,y1-y0), flat=(y0-y1)/l, up=(r1-r0)/l, from=at.length/3;
    for (let n=0;n<=sides;n++) {
      const a=n/sides*Math.PI*2, c=Math.cos(a), q=Math.sin(a);
      at.push(r0*c,y0,r0*q,r1*c,y1,r1*q); out.push(flat*c,up,flat*q,flat*c,up,flat*q); lit.push(on,on);
      if (n<sides) { const i=from+n*2; index.push(i,i+2,i+1,i+1,i+2,i+3); }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(at,3));
  g.setAttribute("normal",new THREE.Float32BufferAttribute(out,3));
  g.setAttribute("lit",new THREE.Float32BufferAttribute(lit,1));
  g.setIndex(index);
  return g;
}
/** Dark slate under the studio's own lights. One draw holds the player's turntable and those of their friends. */
function createPlinth() {
  const uniforms={ soles:{value:new THREE.Vector4()}, heading:{value:new THREE.Vector2(1,0)} };
  const material=new THREE.MeshStandardMaterial({color:0x1b2228,metalness:.62,roughness:.4});
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader="attribute float lit;uniform vec2 heading;varying vec3 vPlate;varying vec2 vMark;\n"+shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
      // The player's own plate turns with them. x and z become the plan of the boots.
      bool mine=gl_InstanceID==0;
      vPlate=vec3(mine?vec2(position.x*heading.x-position.z*heading.y,-position.x*heading.y-position.z*heading.x):vec2(position.x,-position.z),position.y);
      vMark=vec2(lit,mine?1.:0.);`);
    shader.fragmentShader="uniform vec4 soles;varying vec3 vPlate;varying vec2 vMark;\n"+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
      float radius=length(vPlate.xy), px=fwidth(radius)+1e-5, top=step(-.0005,vPlate.z);
      float turn=atan(vPlate.y,vPlate.x)*3.8197186, arc=.2618*radius, tick=abs(fract(turn+.5)-.5)*arc, thin=fwidth(turn)*arc;
      // Lathe marks, then a score line and a dial of ticks cut into the slate, four of them long.
      float grain=sin(radius*640.)*(1.-smoothstep(.0012,.0045,px));
      float quarter=1.-step(.5,abs(mod(turn+.5,6.)-.5)), inner=mix(.478,.446,quarter);
      float dial=(1.-smoothstep(.0014,.0014+thin,tick))*smoothstep(inner-px,inner+px,radius)*(1.-smoothstep(.502-px,.502+px,radius));
      float score=1.-smoothstep(.0012,.0012+px*1.5,abs(radius-.43));
      float etched=top*max(dial,score*.8);
      roughnessFactor=clamp(roughnessFactor+top*(.05*grain-.02)+etched*.3,.08,1.);
      diffuseColor.rgb*=1.+top*.05*grain-.6*etched;`)
      .replace("#include <opaque_fragment>",`
      // Boots and body keep the light off the deck.
      vec2 a=vPlate.xy-soles.xy, b=vPlate.xy-soles.zw;
      a.y=sign(a.y)*max(abs(a.y)-.061,0.); b.y=sign(b.y)*max(abs(b.y)-.061,0.); a*=vec2(14.,10.); b*=vec2(14.,10.);
      float sole=.8*(exp(-dot(a,a))+exp(-dot(b,b)))+.34*(exp(-dot(a,a)*.27)+exp(-dot(b,b)*.27));
      vec2 body=vPlate.xy*vec2(2.6,3.7);
      float shade=top*min(.96,mix(.72*exp(-dot(body,body)),sole,vMark.y)+.34*exp(-radius*radius*7.));
      // A shadow gap in the corner between the two tiers.
      shade=max(shade,(1.-top)*.86*exp(-(abs(radius-.556)+abs(vPlate.z+.058))*85.));
      outgoingLight*=1.-shade;
      // The hairline on the bevel, cut in four so that a turn of the plate shows.
      float cut=smoothstep(.0,.35,abs(mod(turn+3.,6.)-3.)-.32);
      outgoingLight+=vMark.x*cut*vec3(.055,.74,.6);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>"bz:plinth";
  const mesh=new THREE.InstancedMesh(plinthGeometry(),material,1+FORMATION.length), spot=new THREE.Matrix4();
  mesh.name="studio plinth";
  mesh.setMatrixAt(0,spot);
  FORMATION.forEach(({x,z},i)=>mesh.setMatrixAt(i+1,spot.makeTranslation(x,0,z)));
  // Measured with everybody on stage: the sphere is kept while the count changes.
  mesh.computeBoundingSphere();
  mesh.count=1; mesh.position.y=DECK;
  return {mesh,uniforms,dispose() { mesh.geometry.dispose(); material.dispose(); mesh.dispose(); }};
}

async function decodePortrait(path) {
  const url=fileUrl("weapons/"+path+".webp");
  if (typeof createImageBitmap === "function") {
    const response=await fetch(url);
    if (!response.ok) throw Error("Missing portrait");
    const blob=await response.blob();
    try {
      const image=await createImageBitmap(blob,{imageOrientation:"none",colorSpaceConversion:"none",premultiplyAlpha:"none"});
      const t=new THREE.Texture(image);
      t.needsUpdate=true;
      return t;
    } catch { /* Some Safari versions can't decode WebP bitmaps. */ }
  }
  return new THREE.TextureLoader().loadAsync(url);
}

// A live session can rebuild the turntable when a map loads or a match pauses.
// Keep its last two outfits, including in-flight requests, across those rebuilds.
export function portraitCache(decode=decodePortrait, frame=requestAnimationFrame) {
  const cache=new Map();
  const discard=t=>{t.dispose(); t.image?.close?.();};
  function evict(id) {
    const entry=cache.get(id);
    cache.delete(id);
    entry.maps?.forEach(discard);
  }
  async function load(id,entry,renderer) {
    const names=!entry.compact ? ["op"+id] : id>=8 ? ["head"+id] :
      ["look"+(id===7?6:id), id>=5?"head"+id:"kit"+[0,1,2,0,3][id]];
    const jobs=names.flatMap(name=>["diff","nor","rough"].map(key=>decode(name+"_"+key)));
    const result=await Promise.allSettled(jobs);
    if (cache.get(id)!==entry || result.some(t=>t.status==="rejected")) {
      for (const t of result) if (t.value) discard(t.value);
      if (cache.get(id)===entry) cache.delete(id);
      return null;
    }
    entry.maps=result.map(t=>t.value);
    for (const [i,t] of entry.maps.entries()) {
      t.flipY=false;
      if (i%3===0) t.colorSpace=THREE.SRGBColorSpace;
      filter(t);
      await new Promise(frame);
      if (cache.get(id)!==entry) return null;
      renderer?.initTexture?.(t);
    }
    return entry.maps;
  }
  return {
    get(id,renderer) {
      const compact=compactArt();
      if (cache.has(id) && cache.get(id).compact!==compact) evict(id);
      const entry=cache.get(id)??{compact};
      cache.delete(id); cache.set(id,entry);
      if (cache.size>2) evict(cache.keys().next().value);
      return entry.ready??=load(id,entry,renderer).catch(()=>{
        if (cache.get(id)===entry) evict(id);
        return null;
      });
    },
    dispose() { for (const id of cache.keys()) evict(id); },
  };
}

// Friends stand beside and behind the player, turned inwards.
export const FORMATION = [{ x: -.96, z: -.72, yaw: .42 }, { x: 1.19, z: -.74, yaw: -.31 }, { x: -1.94, z: -1.44, yaw: .48 }];
const HALF = .4, SOLE = -.99, TAG = .98;
/**
 * The shot that holds the player and their friends. stages are the free areas of the menu, in pixels
 * of the view. The one that shows people largest wins.
 * Returns the camera distance, the height it looks at and the pixel column of the player.
 */
export function frameSquad(friends, stages, view, fov = 24) {
  const scale = view.height / 2 / Math.tan(fov * Math.PI / 360), bodies = [{ x: 0, z: 0 }, ...FORMATION.slice(0, friends)];
  // The hero carries the rifle across their chest. Allow for its barrel even
  // when there isn't a right flank (a duo).
  const reach = d => [Math.min(...bodies.map(b => (b.x - HALF) / (d - b.z))) * scale, Math.max(.72 / d,...bodies.map(b => (b.x + HALF) / (d - b.z))) * scale];
  let best = null;
  for (const s of stages) {
    const width = s.right - s.left, height = s.bottom - s.top, plate = Math.min(view.width<710?38:50, height * .42); if (!(width > 0 && height > 0)) continue;
    let near = (TAG - SOLE) * scale / (height - plate), far = Math.max(near, 4 * scale / width);
    if (reach(near)[1] - reach(near)[0] > width) for (let i = 0; i < 24; i++) { const d = (near + far) / 2, [l, r] = reach(d); if (r - l > width) near = d; else far = d; } else far = near;
    const distance = far; if (best && best.distance <= distance) continue;
    const [l, r] = reach(distance), low = s.left - l, high = s.right - r;
    const x = (low + high) / 2;
    const slack = Math.max(0, height - plate - (TAG - SOLE) * scale / distance), ground = s.bottom - slack * .48;
    best = { distance, x, y: SOLE - (view.height / 2 - ground) * distance / scale, left:s.left, right:s.right };
  }
  return best;
}

// Key, fill, rim and kicker for each subject. A row holds everything that
// differs, so leaving the Gunsmith puts the operator's light back exactly.
// Each lamp is [colour, power, x, y, z]. The contour is a mint lamp low behind the
// left side, the one edge the other four leave in the dark.
const STUDIO = {
  // Warm key high on the muzzle side, a cool rim along the top edges and a low warm kicker.
  weapon: { env: 1.42, lamps: [[0xffddb0, 5.2, -2.4, 3, 2.4], [0xbfd8e6, 1.1, 2.5, .6, 3], [0x62ccff, 8.4, 2.2, 2.5, -2.8], [0xff9a4a, 4.2, -3, .4, -2.4]], contour: [0x7df5dc, .9, -1.2, -1.6, -1.9] },
  // The blade lights its own edge. The rim hangs right behind it and runs along the spine.
  blade: { env: 1.6, lamps: [[0xffe6c8, 5, -1.6, 3.6, 1.8], [0xb4d4ea, 1.6, 2.5, .6, 3], [0x62ccff, 5, .6, 2.6, -2.8], [0xffa35a, 3, -3, .5, -2.4]], contour: [0x7df5dc, 2.4, -1.8, 1.8, -2.2] },
  // The hero stands in the evening street: sun over the shoulder, soft sky from the front.
  hero: { env: .8, lamps: [[0xffc68b, 4.35, -2.4, 3, 2.4], [0xbfd8e6, .87, 2.5, .6, 3], [0x4cdfff, 8.2, 3, 1.4, -2.6], [0xff973e, 3.6, -3, .4, -5.2]], contour: [0x7df5dc, 2.2, -2.6, 1.9, -2.3] },
  operator: { env: .92, lamps: [[0xffdcaf, 4.2, -2.4, 3, 2.4], [0xbfd8e6, 1.08, 2.5, .6, 3], [0x60d9ff, 6.7, 3, 1.4, -2.6], [0xffab58, 3.9, -3, .4, -5.2]], contour: [0x7df5dc, 4.4, -2.6, 1.9, -2.3] },
};
// Seconds in which every spring of a pose has come to rest. Reduced motion takes them in one step.
const REST = 4;
// Menus may name the melee slot or the blade in it.
const isMelee = id => id === "melee" || id === "knife" || id === "katana";

export function createPreview({ theatre, pack, canvas, motion = true, reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches, portraits, katana = loadKatana }) {
  motion = motion && !reducedMotion;
  const cache = portraits ?? portraitCache();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, .05, 20), rig = lightRig(), stand = new THREE.Group(), size = new THREE.Vector3(), box = new THREE.Box3(), center = new THREE.Vector3();
  const probe = !theatre.map.environment && canStream() ? studioProbe() : null;
  scene.add(stand); scene.environment = theatre.map.environment ?? probe; scene.environmentIntensity = 1.5;
  if (!scene.environment) scene.add(new THREE.HemisphereLight(0xdbe8ff, 0x6b5a48, 2.2));
  // Two independent loops keep the eyes from turning on every breath. The
  // skeleton solver consumes the channels before it locks the support hand.
  const actor = new THREE.Object3D(), mixer = new THREE.AnimationMixer(actor);
  actor.breath = actor.scan = 0;
  const track = (name, times, values) => mixer.clipAction(new THREE.AnimationClip(name, -1, [
    new THREE.NumberKeyframeTrack("." + name, times, values, THREE.InterpolateSmooth),
  ])).play();
  track("breath", [0,.76,1.58,2.46,3.18], [0,1,0,-.86,0]);
  track("scan", [0,1.7,2.5,3.4,4.7,6.9,7.6,9.6], [0,0,.89,.94,.05,-.78,-.75,0]);
  const lights = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.DirectionalLight(); scene.add(l, l.target); lights.push(l); }
  // No falloff: it stands for a strip that runs the height of the set.
  const contour = new THREE.PointLight(0xffffff, 1, 0, 0); scene.add(contour);
  const aimLamp = (lamp, [color, power, x, y, z]) => { lamp.color.setHex(color); lamp.intensity = power; lamp.position.set(x, y, z); };
  function light(rig) {
    scene.environmentIntensity = rig.env;
    rig.lamps.forEach((lamp, i) => aimLamp(lights[i], lamp));
    aimLamp(contour, rig.contour);
  }
  light(STUDIO.weapon);
  // A dark studio replaces the scenery: a soft pool of light behind the model and
  // broad panels on the wall, leaning like the slash in the wordmark.
  const at = { value: new THREE.Vector3(.5, .5, 1.6) }, aside = { value: new THREE.Vector2() }, backdrop = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { at, aside, softness: { value: 0 } }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `uniform vec3 at;uniform vec2 aside;uniform float softness;varying vec2 u;
    float lamp(vec2 p,vec2 c){p-=c;return exp(-dot(p,p)*6.);}
    void main(){vec2 p=(u-at.xy-aside)*vec2(at.z,1.);float r=length(p*vec2(.62,1.)),pool=exp(-r*r*7.),s=(p.x-p.y*.51)*3.4,f=fract(s),w=fwidth(s)+softness;
      float seam=1.-smoothstep(w*.5,w*2.,min(f,1.-f)),face=mix(.88,1.12,f)*(1.+.07*sin(floor(s)*2.4));
      vec3 c=mix(vec3(.010,.014,.018),vec3(.066,.086,.101),pool)*face;c=c*(1.-.45*seam)+vec3(.03,.045,.05)*(1.-smoothstep(w*2.,w*4.,abs(f-w*3.)))*pool;
      c+=(vec3(.20,.095,.02)*lamp(p,vec2(-.55,-.35))+vec3(.01,.12,.115)*lamp(p,vec2(.6,.3)))*.34*face;
      gl_FragColor=vec4(c,1.);}` });
  let gun = null, ops = null, key = "", drag = null, want = null, pose = null;
  // Whatever changes on every frame is a field here. A closure variable would put
  // each new number on the heap. Angles in radians, distances in metres:
  // distance, azimuth and pitch are where the lens is now, gunTurn and elevation where
  // the player turned it, `frame` the height of the operator's shot, `last` how far
  // the lens was from the previous subject and `dolly` what is left of the way in. `calm`
  // is how settled the showcase sway is, `travel` the seconds since the subject changed.
  const live = { time: 0, spin: .5, distance: 0, magnification: 1, gunTurn: 0, elevation: .14, azimuth: 0, pitch: .14,
    calm: 1, sway: 0, swing: .13, travel: 9, turned: 0, widen: 0, frame: 0, dolly: 0, last: 0 };
  const pivot=new THREE.Vector3(), aim=new THREE.Vector3(), local=new THREE.Vector3();
  let selected=null, focus=null, fitted=null, painted=null;
  // The shot in use, how much of the gun it spans, and whether a new part or slot changed it.
  let framed=null, span=0, stale=true, reset=true;
  // Orbit momentum in radians a second and the drag it was last measured from.
  const momentum={turn:0,pitch:0}, seen={turn:0,pitch:0};
  let released=false, entering=true;
  // The melee slot: the streamed katana, or a knife where it cannot be had.
  let blade=null, forging=0;
  const halt=()=>{momentum.turn=momentum.pitch=0; released=false;};
  // Accept an explicit focus from a parts grid. The cycle buttons and gamepad
  // use the same action names and can select a socket without changing a part.
  function selectMount(e) {
    const button=e.target.closest?.(".smith [data-do]");
    if (!button || !want?.weapon) return;
    const [action,id]=button.dataset.do.split(":");
    if (action==="pane") selected=id==="finishes" ? "camo" : id==="parts" ? SLOTS.includes(selected) && selected || "optic" : null;
    else if (SLOTS.includes(id)) selected=id;
    else if (action==="slot" || action==="gun") selected=null;
  }
  addEventListener("click",selectMount,true);
  const plinth=createPlinth();
  // The studio floor under the turntables: a pool of light, their shadow and what
  // the hairline spills. In the evening street only the shadow is drawn.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(7,7), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    uniforms: { count:{value:1}, room:{value:1}, spots:{value:[new THREE.Vector2(),...FORMATION.map(s=>new THREE.Vector2(s.x,-s.z))]} },
    vertexShader: `varying vec2 p;void main(){ p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 p;uniform int count;uniform float room;uniform vec2 spots[${1+FORMATION.length}];
      void main(){
        float shadow=0.,spill=0.;
        for(int i=0;i<${1+FORMATION.length};i++)if(i<count){
          float d=max(0.,length(p-spots[i])-${PLINTH.at(-1)[0]});
          shadow=max(shadow,.62*exp(-d*9.)+.34*exp(-d*d*16.));
          spill+=exp(-d*6.5);
        }
        // Gone well before the edge of the picture, which would cut it in a straight line.
        float r=length(p),pool=room*exp(-r*r*.9)*(1.-smoothstep(.75,1.45,r));
        float a=max(pool*.9,shadow);
        gl_FragColor=vec4((vec3(.066,.082,.094)*pool+vec3(.004,.05,.041)*spill)*(1.-shadow*.8),a);
      }`
  }));
  floor.name="studio floor";
  floor.rotation.x=-Math.PI/2;
  floor.position.y=FOOT;
  scene.add(floor,plinth.mesh);
  const actors = [null], frame = { hidden: -1, view: 1, camera };
  const stance = (id, who, { x, z }) => ({ id, camo: who.camo, look: who.look, team: 1, x, y: -.92, z, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun: who.gun ?? "bx14", fit: who.build ?? { optic: "holo", muzzle: "standard" }, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100 });
  // Whether the lens has arrived at the operator's shot, and how many friends are in it.
  let settled = false, company = 0;
  // Friends in the lobby. A crowd of their own: the player's 2K portrait belongs to one body only.
  let squadOps = null, squadKits = {}, friends = [], poses = [], rifles = [], view = null, shot = null, goal = null, anchors = [], told = false;
  // What the nameplates were last told, in tenths of a pixel.
  const posted = new Float64Array(FORMATION.length * 2);
  const asked = new Map(), spot = new THREE.Vector3(), end = new THREE.Vector3(), grip = new THREE.Matrix4();
  function standDown() {
    for (const r of rifles) r?.gun?.dispose();
    squadOps?.dispose(); squadOps = null; rifles = []; friends = []; poses = []; anchors = [];
  }
  /** Fetches what friends wear, each file once. A failed one leaves them in borrowed kit. */
  function request(id, load) {
    if (asked.has(id)) return; asked.set(id, "loading");
    load().catch(() => {}).then(() => { asked.set(id, "done"); if (want?.squad?.length) show(want); });
  }
  function muster(next) {
    const squad = next.hero ? (next.squad ?? []).slice(0, FORMATION.length) : [];
    if (next.hero && !squad.length) { standDown(); goal = null; return; }
    if (!squad.length) { if (squadOps) squadOps.group.visible = false; for (const r of rifles) if (r?.gun) r.gun.root.visible = false; return; }
    if (canStream() && pack) for (const f of squad) {
      const late = latePack(f.look);
      if (late && !pack[late[0]]) request(late[0], late[1]);
      if (f.gun && !pack[f.gun]) request(f.gun, () => gunModel(f.gun));
      if (f.camo && f.camo !== "factory" && !pack.skins) request("skins", prepareSkins);
    }
    // A family that has arrived since needs its meshes in the batch.
    if (squadOps && squad.some(f => { const late = latePack(f.look)?.[0]; return late && pack?.[late] && !squadKits[late]; })) { squadOps.dispose(); squadOps = null; }
    if (!squadOps) {
      squadKits = loadedKits(pack);
      squadOps = createOperators({ scene, pack, rig, camera, capacity: FORMATION.length, bodies: FORMATION.length });
    }
    squadOps.group.visible = true;
    friends = squad.map((f, i) => {
      const previous = friends.find(p => p.id === f.id);
      const loading = asked.get(latePack(f.look)?.[0]) === "loading";
      // Reserve a new arrival's spot until their own mesh is ready.
      // A player changing outfits can keep their current one in the meantime.
      const pose = stance(i + 1, f, FORMATION[i]);
      if (loading) {
        if (previous?.pose.alive) pose.look = previous.pose.look;
        else pose.alive = false;
      }
      return { id: f.id, spot: FORMATION[i], pose };
    });
    poses = friends.map(f => f.pose);
    anchors = friends.map(({ id }) => anchors.find(a => a.id === id) ?? { id, x: 0, y: 0, u: 0, v: 0, visible: false, left: 0, right: 0 });
    for (const r of rifles.splice(friends.length)) r?.gun?.dispose();
    const left = view.left, top = view.top, stages = (next.stages ?? [next.hero]).map(s => ({ left: s.left - left, right: s.right - left, top: s.top - top, bottom: s.bottom - top }));
    goal = frameSquad(friends.length, stages, view, camera.fov) ??
      frameSquad(friends.length, [{ left: 0, top: 0, right: view.width, bottom: view.height }], view, camera.fov);
  }
  // The crowd carries light guns. Close up, each friend holds the full model with their parts and finish.
  function arm(i, { pose: p }) {
    const model = pack?.[p.gun], light = pack?.lite?.getObjectByName(p.gun), actor = squadOps.actors.get(p.id), batch = squadOps.group.children[0];
    let r = rifles[i]; if (r?.gun) r.gun.root.visible = false;
    if (!model || !light || !actor?.seen) return;
    // A friend's kit only changes with their pose object, so nothing is spelled out on most frames.
    const skinned = !!pack.skins, same = r?.pose === p && r.model === model && r.skinned === skinned, key = same ? r.key : [p.gun, p.camo, JSON.stringify(p.fit), skinned].join();
    if (r?.key !== key || r.model !== model) {
      r?.gun.dispose(); r = rifles[i] = { key, model, gun: buildGun(pack, p.gun, cleanBuild(p.gun, p.fit), { camo: p.camo, rig }), base: light.matrixWorld.clone().invert() };
      r.gun.root.matrixAutoUpdate = false; scene.add(r.gun.root);
    }
    r.pose = p; r.skinned = skinned;
    // Find the light gun by where its muzzle and ejection port are, then take its place.
    const { muzzle, eject } = r.gun.sockets;
    for (let n = 0; n < batch.instanceCount; n++) {
      if (!batch.getVisibleAt(n)) continue;
      batch.getMatrixAt(n, grip); grip.multiply(r.base);
      if (spot.fromArray(muzzle).applyMatrix4(grip).distanceTo(actor.muzzle) > .002 || spot.fromArray(eject).applyMatrix4(grip).distanceTo(actor.eject) > .002) continue;
      r.gun.root.matrix.copy(grip); r.gun.root.matrixWorldNeedsUpdate = true; r.gun.root.visible = true; batch.setVisibleAt(n, false);
      // Its parts follow it in the batch; the next friend stands further away.
      spot.setFromMatrixPosition(grip);
      for (n++; n < batch.instanceCount && batch.getVisibleAt(n); n++) { batch.getMatrixAt(n, grip); if (end.setFromMatrixPosition(grip).distanceTo(spot) > .8) break; batch.setVisibleAt(n, false); }
      return;
    }
  }
  function animate(dt) {
    for (let i = 0; i < friends.length; i++) {
      // Everybody breathes and looks around at a pace of their own.
      const { pose: p, spot: s } = friends[i], t = (motion ? live.time : 0) * (1 + i * .083) + 1.9 + i * 2.7;
      p.breath = Math.sin(t * 1.93); p.pitch = -.12 + .035 * Math.sin(t * .61);
      p.yaw = Math.PI + s.yaw + .06 * Math.sin(t * .47) ** 3;
    }
    squadOps.update(poses, motion ? dt : REST, motion ? live.time : 0, frame);
    for (let i = 0; i < friends.length; i++) arm(i, friends[i]);
  }
  /** Where the nameplates go: client pixels, and u, v inside the hero area. */
  function tag(visible) {
    camera.updateMatrixWorld();
    const h = want.hero; let moved = !told;
    for (let i = 0; i < friends.length; i++) {
      const s = friends[i].spot, a = anchors[i];
      spot.set(s.x, TAG, s.z).project(camera);
      a.x = view.left + (spot.x + 1) / 2 * view.width; a.y = view.top + (1 - spot.y) / 2 * view.height;
      a.u = (a.x - h.left) / h.width; a.v = (a.y - h.top) / h.height; a.left = view.left + goal.left; a.right = view.left + goal.right;
      const x = Math.round(a.x * 10), y = Math.round(a.y * 10);
      if (x !== posted[i * 2] || y !== posted[i * 2 + 1] || a.visible !== visible) moved = true;
      posted[i * 2] = x; posted[i * 2 + 1] = y; a.visible = visible;
    }
    if (moved) { told = true; want.onAnchors?.(anchors); }
  }
  let selection = -1, kits={};
  async function portrait(id) {
    if (selection === id) return;
    selection = id;
    const u = ops?.portrait;
    if (!u) return;
    const slots=[u.uPortrait,u.uRelief,u.uRough,u.uHead,u.uHeadRelief,u.uHeadRough];
    for (const slot of slots) slot.value=null;
    u.uBlend.value=0;
    if (id<0 || !canStream() || !pack?.operator) return;
    const maps=await cache.get(id,theatre.renderer);
    if (maps && selection===id && u===ops?.portrait) {
      u.uSplit.value=maps.length===6;
      maps.forEach((t,i)=>{slots[i].value=t;});
    }
  }
  function fit(w, h, aspect) { const t = Math.tan(camera.fov * Math.PI / 360); return Math.max(h / 2 / t, w / 2 / t / aspect); }
  /** Centres whatever is on the stand, which must be at rest. */
  function mountOn(root) {
    stand.clear(); stand.add(root); stand.rotation.set(0, 0, 0); stand.position.set(0, 0, 0); stand.updateMatrixWorld(true);
    box.setFromObject(root); box.getCenter(center); box.getSize(size); root.position.sub(center);
  }
  function build() {
    gun?.dispose(); gun = null; sheathe();
    gun = buildGun(pack, want.weapon, cleanBuild(want.weapon, want.build), { camo: want.camo, rig, sheen: 1 }); gun.root.visible = true; mountOn(gun.root); stale=true;
  }
  function sheathe() { forging++; blade?.dispose(); blade = null; }
  /** Nothing is decoded until the melee slot is opened, and leaving it frees the GPU's copy. */
  function unsheathe() {
    gun?.dispose(); gun = null; sheathe(); stand.clear();
    const ticket = forging, place = (root, dispose, pulse) => {
      root.rotation.set(.16, 0, .3); blade = { root, pulse, dispose() { dispose(); root.removeFromParent(); } }; live.distance = live.travel = span = 0; local.set(0, 0, 0); mountOn(root);
    };
    const fallback = () => {
      const part = pack?.attachments?.getObjectByName("knife"), root = new THREE.Group(), own = [];
      if (part) { const copy = part.clone(true); copy.position.set(0, 0, 0); root.add(copy); }
      else for (const [w, h, d, z, look] of [[.005, .03, .17, -.115, { color: 0xaab2b6, metalness: .9, roughness: .28 }], [.05, .012, .012, -.024, { color: 0x59626b, metalness: .85, roughness: .35 }], [.024, .03, .11, .037, { color: 0x1c2025, roughness: .6, metalness: .2 }]]) {
        const g = new THREE.BoxGeometry(w, h, d).translate(0, 0, z), m = new THREE.MeshStandardMaterial(look); own.push(g, m); root.add(new THREE.Mesh(g, m));
      }
      root.name = "melee fallback"; place(root, () => own.forEach(o => o.dispose()));
    };
    Promise.resolve().then(katana).then(model => {
      if (ticket !== forging) return void model?.userData.dispose();
      if (model) place(model, model.userData.dispose, model.userData.pulse); else fallback();
    }).catch(() => { if (ticket === forging) fallback(); });
  }
  function show(next) {
    if (next && (next.melee === true || isMelee(next.weapon))) next = { ...next, weapon: "melee", build: undefined, camo: undefined };
    const swapped=next?.weapon!==want?.weapon, staged=Boolean(next && !next.weapon);
    if (Boolean(next?.hero)!==Boolean(want?.hero)) framing=undefined;
    if (swapped || !next?.weapon) { live.distance=0; selected=null; }
    // A new kind of shot starts from where the lens is. Coming back from a page without one, it cuts.
    if (!next) live.last=0;
    if (!staged || !want || want.weapon || Boolean(next.hero)!==Boolean(want.hero)) live.frame=0;
    if (next?.weapon && !want?.weapon) entering=true;
    // Nobody stands on a turntable while a gun or the blade is on show.
    plinth.mesh.visible=floor.visible=staged;
    settled=false;
    if (next?.weapon) {
      // Parts can also be swapped by keyboard, gamepad or a one-tap chip.
      const part=!swapped && fitted && SLOTS.find(k=>next.build?.[k]!==fitted[k]);
      if (part && selected) selected=part;
      // A new finish on the same parts gets the wide shot, whichever device picked it.
      else if (!swapped && !part && next.camo!==painted) selected="camo";
      fitted={...next.build}; painted=next.camo;
    }
    const mount=studioSlot(next && "focus" in next ? next.focus : selected);
    if (swapped || mount!==focus) {
      live.magnification=1;
      // Every slot has an angle of its own, so the camera leaves the user's orbit behind.
      live.gunTurn=0; live.elevation=.14; drag=null; halt(); live.travel=0; stale=reset=true;
      focus=mount;
    }
    want = next; const post = theatre.post; if (!next || !post) { if (post) post.overlay = null; portrait(-1); key=""; return; }
    const r = canvas.getBoundingClientRect(), a = next.rect, width = Math.max(1, Math.min(a.right, r.right) - Math.max(a.left, r.left)), height = Math.max(1, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)); camera.aspect = width / height;
    post.overlay = { back: next.hero ? null : { material: backdrop, at }, soft: Boolean(next.hero), scene, camera, x: Math.max(0, a.left - r.left), y: Math.max(0, a.top - r.top), width, height };
    view = { left: r.left + post.overlay.x, top: r.top + post.overlay.y, width, height, anchor: width / 2 }; told = false;
    if (next.hero) { const h = next.hero; view.anchor = h.left + h.width * (a === h ? .56 : .445) - a.left; camera.setViewOffset(width, height, width / 2 - view.anchor, 0, width, height); } else if (!next.weapon && width>height) camera.setViewOffset(width,height,.068*width,0,width,height);
    else camera.clearViewOffset();
    aside.value.set(0, 0);
    if (next.weapon) {
      // The shot is composed for the free area but drawn across the whole view, so a
      // close-up runs on behind the panels instead of ending at an invisible edge.
      const o = post.overlay, W = Math.max(1, r.width), H = Math.max(1, r.height);
      camera.setViewOffset(width, height, -o.x, -o.y, W, H);
      aside.value.set((o.x + width / 2) / W - .5, .5 - (o.y + height / 2) / H);
      Object.assign(o, { x: 0, y: 0, width: W, height: H });
    }
    const late = next.weapon ? null : latePack(next.look);
    if (canStream() && pack && late && !pack[late[0]]) {
      // A selection can arrive while the lobby is still preloading the map.
      late[1]().then(()=>{ if (latePack(want?.look)?.[0]===late[0]) show(want); },()=>{});
      if (post.overlay) post.overlay=null;
      return;
    }
    if (next.camo && next.camo!=="factory" && canStream() && pack && !pack.skins) {
      prepareSkins().then(()=>{ if (pack.skins && want?.camo===next.camo) { key=""; show(want); } },()=>{});
    }
    if (late && pack?.[late[0]] && !kits[late[0]] && ops) {
      portrait(-1); ops.dispose(); ops=null; key="";
    }
    muster(next);
    const id = next.hero ? ["hero", next.look, next.gun, next.camo, !!pack?.[next.gun],JSON.stringify(next.build)].join() : next.weapon ? [next.weapon, JSON.stringify(next.build), next.camo, Boolean(pack?.[next.weapon]), Boolean(pack?.skins)].join() : ["op", next.look, next.gun,next.camo,!!pack?.[next.gun],JSON.stringify(next.build)].join();
    if (id === key) return; key = id;
    light(next.weapon === "melee" ? STUDIO.blade : next.weapon ? STUDIO.weapon : next.hero ? STUDIO.hero : STUDIO.operator);
    backdrop.uniforms.softness.value = next.weapon ? 0 : .009; floor.material.uniforms.room.value = next.hero ? 0 : 1;
    if (next.weapon) {
      portrait(-1);
      if (ops) ops.group.visible = false;
      if (next.weapon === "melee") return void unsheathe();
      build();
      if (canStream() && !pack?.[next.weapon]) gunModel(next.weapon).then(() => { if (want?.weapon === next.weapon) { key = ""; show(want); } }, () => {});
    } else {
      gun?.dispose(); gun?.root.removeFromParent(); gun = null; sheathe(); if (!ops) kits=loadedKits(pack); ops ??= createOperators({ scene, pack, rig, camera, capacity: 1, bodies: 1 }); ops.group.visible = true; ops.clear();
      portrait(next.look ?? 0);
      if (next.gun && canStream() && !pack?.[next.gun]) gunModel(next.gun).then(()=>{
        if(want?.gun===next.gun && pack?.[next.gun]) show(want);
      },()=>{});
      pose = stance(0, next, { x: 0, z: 0 });
    }
  }
  /** Works out the shot once for each gun, part or slot, so no frame has to. */
  function frameGun() {
    framed=studioShot(gun,focus);
    // Swapping a part inside its slot keeps the angle the player turned to.
    if (reset) live.elevation=framed.pitch;
    local.set(0,0,0);
    if (framed.at) local.fromArray(framed.at).sub(center);
    span=framed.span ? Math.min(size.z*.84,framed.span) : 0;
    stale=reset=false;
  }
  /** Taking hold of the stand stops it where it is, showcase sway included. */
  function grab() { halt(); live.gunTurn+=live.sway; live.azimuth+=live.sway; live.sway=live.calm=0; }
  /** Measures the drag, then lets it run on and die away once the pointer is up. */
  function coast(dt) {
    if (!motion) return halt();
    if (!(dt>0)) return;
    if (drag || released) {
      const turn=drag?.turn ?? live.gunTurn, tilt=drag?.pitch ?? live.elevation, k=1-Math.exp(-dt*28), top=THREE.MathUtils.clamp;
      momentum.turn+=(top((turn-seen.turn)/dt,-9,9)-momentum.turn)*k;
      momentum.pitch+=(top((tilt-seen.pitch)/dt,-4,4)-momentum.pitch)*k;
      seen.turn=turn; seen.pitch=tilt; released=false;
      if (drag) return;
    }
    if (momentum.turn || momentum.pitch) {
      const turn=momentum.turn*dt, tilt=THREE.MathUtils.clamp(live.elevation+momentum.pitch*dt,-1.15,1.15)-live.elevation, fade=Math.exp(-dt*3.4);
      // The eased camera is carried along, or it would brake at the moment of release.
      live.gunTurn+=turn; live.azimuth+=turn; live.elevation+=tilt; live.pitch+=tilt;
      momentum.turn*=fade; momentum.pitch*=fade*fade;
      if (Math.abs(momentum.turn)+Math.abs(momentum.pitch)<.01) halt();
    } else live.calm+=(1-live.calm)*(1-Math.exp(-dt*.9));
  }
  function update(dt) {
    if (!want || !theatre.post?.overlay) return;
    live.time += dt; if (!drag && motion) live.spin += dt * .32;
    if (gun || blade) turntable(dt);
    // The stand is empty while the blade streams in. The lens waits where it is.
    else if (ops && !want.weapon) showcase(dt);
  }
  /** A gun or the blade: the stand turns and the lens orbits whatever is in focus. */
  function turntable(dt) {
    if (!gun) blade.pulse?.(live.time,motion ? 1 : 0);
    else if (stale) frameGun();
    coast(dt);
    // Keep the selected socket under the centre of the lens as the stand turns.
    live.travel+=dt;
    const rate=THREE.MathUtils.lerp(4.2,10,THREE.MathUtils.smoothstep(live.travel,.35,1.3));
    const d=(!gun ? fit(size.z*1.1,size.z*.5,camera.aspect) : span ? fit(span,span*.64,camera.aspect) :
      fit(size.z*framed.fill,Math.max(size.y*1.35,size.z*.59*framed.fill/1.12),camera.aspect)) / live.magnification;
    const angle=Math.PI/2+(gun ? framed.turn : .34)+(drag ? drag.turn : live.gunTurn);
    // From the last subject the lens moves over, never from so far that the new one looks lost.
    if (motion && !live.distance && live.last) live.distance=THREE.MathUtils.clamp(live.last,d*.86,d*1.22);
    // A person has no angle to carry on from, so the first gun after one swings into view.
    if (entering) { entering=false; live.azimuth=angle-(motion && live.last ? .36 : 0); }
    const t=motion && live.distance ? 1-Math.exp(-dt*rate) : 1;
    // A cut lands exactly: a full step of an eased value can be off in its last digit.
    live.last=live.distance=t===1 ? d : live.distance+(d-live.distance)*t;
    // Perspective widens the end that is nearer, so the whole gun is centred by what
    // shows of it, not by its middle. Otherwise the muzzle slides under the menu.
    if (!span) local.z=size.z*size.z*.25*Math.cos(angle)/d;
    if (t===1) pivot.copy(local); else pivot.lerp(local,t);
    // A slow sway shows off the finish. Close shots move less, a drag stops it.
    live.swing+=((gun && framed.at ? .045 : .13)-live.swing)*t;
    live.sway=motion ? live.calm*live.swing*Math.sin(live.time*.42) : 0;
    // Follow a drag directly, take the shortest arc back to the showcase.
    const delta=angle-live.azimuth;
    live.azimuth=drag || t===1 ? angle : live.azimuth+Math.atan2(Math.sin(delta),Math.cos(delta))*t;
    live.pitch=drag ? drag.pitch : t===1 ? live.elevation : live.pitch+(live.elevation-live.pitch)*t;
    stand.rotation.y=live.azimuth+live.sway;
    aim.copy(pivot).applyQuaternion(stand.quaternion);
    stand.position.y=motion ? live.distance*.0035*Math.sin(live.time*1.1) : 0;
    // Stay outside the box around the gun at any angle and zoom, or a stock
    // that points this way would run through the lens.
    const yaw=stand.rotation.y, flat=Math.cos(live.pitch), dx=-flat*Math.sin(yaw), dy=Math.sin(live.pitch), dz=flat*Math.cos(yaw);
    const clear=(Math.abs(dx)*size.x+Math.abs(dy)*size.y+Math.abs(dz)*size.z)/2-pivot.x*dx-pivot.y*dy-pivot.z*dz+.09;
    const reach=Math.max(live.distance,clear);
    camera.position.set(0,dy*reach,flat*reach).add(aim);
    camera.lookAt(aim);
    camera.updateProjectionMatrix();
  }
  /** The operator on the plinth, alone or with the squad. */
  function showcase(dt) {
    const { uPortrait, uBlend } = ops.portrait;
    if (uPortrait.value && uBlend.value < 1) uBlend.value = motion ? Math.min(1, uBlend.value + dt * 5) : 1;
    if (motion) mixer.update(dt);
    pose.breath = actor.breath; pose.scan = actor.scan; pose.studioTime = motion ? live.time : 0;
    pose.yaw = Math.PI + .14 + Math.sin(live.spin * .6) * .045 + (drag ? drag.turn : live.turned);
    actors[0]=pose; ops.update(actors,motion ? dt : REST,motion ? live.time : 0,frame);
    // The plate turns with the boots that stand on it.
    const heading = pose.yaw + Math.PI, left = ops.feet[0], right = ops.feet[1], { soles, heading: bearing } = plinth.uniforms;
    bearing.value.set(Math.cos(heading), Math.sin(heading));
    soles.value.set(left.x, -left.z - .068, right.x, -right.z - .068);
    const asked = framing ?? (want.hero ? 1.64 : 1.28);
    if (!settled || asked !== live.frame) compose(dt, asked);
    if (company) animate(dt);
  }
  /** One step of the lens towards the operator's shot, until it has arrived. Reduced motion cuts. */
  function compose(dt, asked) {
    const mix = THREE.MathUtils.lerp, opening = !live.frame;
    if (!motion || opening || Math.abs(asked - live.frame) < 2e-4) live.frame = asked;
    else live.frame += (asked - live.frame) * (1 - Math.exp(-dt * 6));
    // Leave space for the framing controls and the plinth as the boots enter the frame.
    const span = live.frame, low = THREE.MathUtils.smoothstep(span,1.64,2.04);
    const pad = low * (want.hero ? 64 : 46);
    const tall = span / Math.max(.65,1 - low * .062 - pad / theatre.post.overlay.height);
    const centerY = (want.hero ? .92 + .09 * span : .92) - tall * .5;
    const near = fit(.46, tall, camera.aspect), squad = want.hero && friends.length > 0 && goal;
    // Only the first frame of a new kind of shot has a way to come.
    if (opening) live.dolly = motion && live.last ? THREE.MathUtils.clamp(live.last / near - 1, -.1, .14) : 0;
    else if (live.dolly) { live.dolly *= Math.exp(-dt * 4.6); if (Math.abs(live.dolly) < 1e-4) live.dolly = 0; }
    const depth = near * (1 + live.dolly);
    // Friends widen the shot. Without any it is exactly the portrait above.
    const ease = motion ? 1 - Math.exp(-dt * 4.5) : 1, k = squad ? 1 : 0;
    live.widen += (k - live.widen) * ease; if (Math.abs(k - live.widen) < .002) live.widen = k;
    settled = live.frame === asked && !live.dolly && live.widen === k;
    company = 0;
    if (!want.hero || !live.widen) {
      if (want.hero && shot) camera.setViewOffset(view.width, view.height, view.width / 2 - view.anchor, 0, view.width, view.height);
      live.widen = 0; shot = null; camera.position.set(0, centerY + tall*.075, depth); camera.lookAt(0, centerY, 0);
    } else {
      if (goal) {
        if (!shot) shot = { ...goal };
        for (const n in goal) { shot[n] += (goal[n] - shot[n]) * ease; if (ease === 1 || Math.abs(goal[n] - shot[n]) < 1e-4) shot[n] = goal[n]; else settled = false; }
      }
      // Gear and Face still go up to the player alone.
      const w = live.widen * THREE.MathUtils.smoothstep(span, 1.105, 1.64);
      const d = mix(depth, shot.distance, w), y = mix(centerY, shot.y, w), x = mix(view.anchor, shot.x, w);
      camera.setViewOffset(view.width, view.height, view.width / 2 - x, 0, view.width, view.height);
      camera.position.set(0, y + mix(tall, d * 2 * Math.tan(camera.fov * Math.PI / 360), w) * .075, d); camera.lookAt(0, y, 0);
      camera.far = Math.max(20,d+4);
      if (squad) {
        squadOps.group.visible = w > .5;
        if (squadOps.group.visible) company = friends.length;
        else for (const rifle of rifles) if (rifle) rifle.gun.root.visible = false;
        tag(squadOps.group.visible);
      }
    }
    camera.updateProjectionMatrix();
    live.last = camera.position.z;
    plinth.mesh.count = floor.material.uniforms.count.value = 1 + company;
  }
  let framing;
  const inside = e => { const r = want?.hero ?? want?.rect; return r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  const down = e => {
    if (drag || e.button!==0 || !inside(e) || !e.target.closest(".model,.champion") || e.target.closest("button,input")) return;
    if (gun || blade) grab();
    const turn=gun || blade ? live.gunTurn : live.turned;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,from:turn,turn,pitch:live.elevation};
    seen.turn=turn; seen.pitch=live.elevation;
    e.target.setPointerCapture?.(e.pointerId);
  };
  const move = e => {
    if (!drag || drag.id!==e.pointerId) return;
    drag.turn=drag.from+(e.clientX-drag.x)*.01;
    drag.pitch=THREE.MathUtils.clamp(live.elevation+(e.clientY-drag.y)*.006,-1.15,1.15);
  };
  const up = e => {
    if (!drag || drag.id!==e.pointerId) return;
    if (gun || blade) { live.gunTurn=drag.turn; live.elevation=drag.pitch; released=e.type!=="pointercancel"; if (!released) halt(); } else live.turned=drag.turn;
    drag=null;
  };
  // Zoom about the top of the portrait so boots and face can both be inspected.
  const zoom = e => {
    if (!inside(e) || !e.target.closest(".model,.champion") || e.ctrlKey || e.target.closest("button,input")) return;
    e.preventDefault();
    adjustZoom(e.deltaY*.001);
  };
  function adjustZoom(delta) {
    if (gun || blade) { live.magnification=THREE.MathUtils.clamp(live.magnification*Math.exp(-delta),.65,1.85); return; }
    framing = THREE.MathUtils.clamp((framing ?? (want?.hero?1.64:1.28)) + delta, .53, 2.08);
  }
  function stick(turn,zoom) {
    if (!want || drag) return;
    if (gun || blade) { if (turn) grab(); live.gunTurn+=turn*3.4; }
    else live.turned+=turn*2.6;
    if (zoom) adjustZoom(zoom*1.3);
  }
  addEventListener("wheel", zoom, { passive: false });
  addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  return { show, update, stick, frame(value) { framing=value; }, get active() { return Boolean(want); }, get anchors() { return anchors; }, get squad() { return squadOps; }, camera, scene, dispose() { standDown(); removeEventListener("click",selectMount,true); want=null; probe?.dispose(); mixer.stopAllAction(); mixer.uncacheRoot(actor); if (theatre.post) theatre.post.overlay = null; removeEventListener("wheel", zoom); removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); gun?.dispose(); sheathe(); portrait(-1); if (!portraits) cache.dispose(); ops?.dispose(); plinth.dispose(); floor.geometry.dispose(); floor.material.dispose(); backdrop.dispose(); } };
}
