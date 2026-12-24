// Turntable for the Gunsmith and the operator picker. Drawn into the frame
// before grading, so finishes look exactly as they do in a match.
import * as THREE from "three";
import { buildGun } from "./gunmodel.js";
import { createOperators } from "./operators.js";
import { lightRig } from "./world.js";
import { cleanBuild, SLOTS } from "./weapons.js";
import { filter, gunModel, canStream, fileUrl, prepareStreet, prepareCyber, prepareSkins } from "./assets.js";

// Looks that stream in their own pack, after the operators of the first frame.
const latePack = look => look>=8 ? ["cyber",prepareCyber] : look>=5 ? ["street",prepareStreet] : null;

// The fast lobby has no map HDRI. Give metals a cool softbox, a warm
// kicker and a broad neutral ceiling reflected in the polished surfaces.
function studioProbe() {
  const w=256, h=128, pixels=new Uint16Array(w*h*4);
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const v=y/h, u=x/w;
    const base=.067+.39*v, top=v>.66 && v<.84?1.28:0;
    const cool=u>.11 && u<.29 && v>.39 && v<.68?2.1:0;
    const warm=u>.65 && u<.79 && v>.33 && v<.79?2.5:0;
    const i=(y*w+x)*4;
    pixels[i]=THREE.DataUtils.toHalfFloat(base+top+.49*cool+warm);
    pixels[i+1]=THREE.DataUtils.toHalfFloat(base+top+.77*cool+.72*warm);
    pixels[i+2]=THREE.DataUtils.toHalfFloat(base+top+cool+.38*warm);
    pixels[i+3]=THREE.DataUtils.toHalfFloat(1);
  }
  const map=new THREE.DataTexture(pixels,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  map.mapping=THREE.EquirectangularReflectionMapping;
  map.needsUpdate=true;
  return map;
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
    const head=id>=5?"head"+id:"kit"+[0,1,2,0,3][id];
    const jobs=["look"+(id===7?6:id),head].flatMap(name=>["diff","nor","rough"].map(key=>decode(name+"_"+key)));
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
      const entry=cache.get(id)??{};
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

export function createPreview({ theatre, pack, canvas, motion = true, portraits }) {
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
  const lamp = (color, power, x, y, z) => { const l = new THREE.DirectionalLight(color, power); l.position.set(x, y, z); scene.add(l, l.target); lights.push(l); };
  lamp(0xfff0dc, 5.2, -2.4, 3, 2.4); lamp(0xbfd8e6, 1.9, 2.5, .6, 3); lamp(0x6fe4dc, 6, 3, 1.4, -2.6); lamp(0xff9a4a, 5, -3, .4, -2.4);
  // A dark studio replaces the scenery: a soft pool of light behind the model and
  // broad panels on the wall, leaning like the slash in the wordmark.
  const at = { value: new THREE.Vector3(.5, .5, 1.6) }, backdrop = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { at, softness: { value: 0 } }, vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `uniform vec3 at;uniform float softness;varying vec2 u;
    float lamp(vec2 p,vec2 c){p-=c;return exp(-dot(p,p)*6.);}
    void main(){vec2 p=(u-at.xy)*vec2(at.z,1.);float r=length(p*vec2(.62,1.)),pool=exp(-r*r*7.),s=(p.x-p.y*.51)*3.4,f=fract(s),w=fwidth(s)+softness;
      float seam=1.-smoothstep(w*.5,w*2.,min(f,1.-f)),face=mix(.88,1.12,f)*(1.+.07*sin(floor(s)*2.4));
      vec3 c=mix(vec3(.010,.014,.018),vec3(.105,.135,.155),pool)*face;c=c*(1.-.45*seam)+vec3(.03,.045,.05)*(1.-smoothstep(w*2.,w*4.,abs(f-w*3.)))*pool;
      c+=(vec3(.20,.095,.02)*lamp(p,vec2(-.55,-.35))+vec3(.01,.12,.115)*lamp(p,vec2(.6,.3)))*.34*face;
      gl_FragColor=vec4(c,1.);}` });
  let gun = null, ops = null, key = "", spin = .5, drag = null, want = null, time = 0, pose = null;
  const pivot=new THREE.Vector3(), aim=new THREE.Vector3(), local=new THREE.Vector3();
  let distance=0, magnification=1, gunTurn=0, elevation=.14, azimuth=0, pitch=.14;
  let selected=null, focus=null, fitted=null;
  // Accept an explicit focus from a parts grid. The cycle buttons and gamepad
  // use the same action names and can select a socket without changing a part.
  function selectMount(e) {
    const button=e.target.closest?.(".smith [data-do]");
    if (!button || !want?.weapon) return;
    const [action,id]=button.dataset.do.split(":");
    if (action==="pane") selected=id==="parts" ? selected || "optic" : null;
    else if (SLOTS.includes(id)) selected=id;
    else if (action==="slot" || action==="gun") selected=null;
  }
  addEventListener("click",selectMount,true);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(5,5), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { soles: { value: new THREE.Vector4() } },
    vertexShader: `varying vec2 p;void main(){ p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 p;uniform vec4 soles;
      float contact(vec2 q){
        q.y=sign(q.y)*max(abs(q.y)-.061,0.);
        q*=vec2(14.,10.);
        return .78*exp(-dot(q,q))+.35*exp(-dot(q,q)*.27);
      }
      void main(){
        float pool=exp(-dot(p,p)*.69);
        float shadow=min(.96,contact(p-soles.xy)+contact(p-soles.zw)+.22*exp(-dot(p,p)*5.));
        gl_FragColor=vec4(vec3(.103,.123,.139)*(1.-shadow),max(pool,shadow));
      }`
  }));
  floor.rotation.x=-Math.PI/2;
  floor.position.y=-.925;
  scene.add(floor);
  const actors = [null], frame = { hidden: -1, view: 1, camera };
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
    if (maps && selection===id && u===ops?.portrait) maps.forEach((t,i)=>{slots[i].value=t;});
  }
  function fit(w, h, aspect) { const t = Math.tan(camera.fov * Math.PI / 360); return Math.max(h / 2 / t, w / 2 / t / aspect); }
  function build() {
    gun?.dispose(); gun?.root.removeFromParent(); gun = null; stand.clear();
    gun = buildGun(pack, want.weapon, cleanBuild(want.weapon, want.build), { camo: want.camo, rig }); gun.root.visible = true; stand.add(gun.root); stand.rotation.set(0, 0, 0); stand.updateMatrixWorld(true); box.setFromObject(gun.root); box.getCenter(center); box.getSize(size); gun.root.position.sub(center);
  }
  function show(next) {
    const swapped=next?.weapon!==want?.weapon;
    if (Boolean(next?.hero)!==Boolean(want?.hero)) framing=undefined;
    if (swapped || !next?.weapon) { distance=0; selected=null; }
    if (next?.weapon) {
      // Parts can also be swapped by keyboard, gamepad or a one-tap chip.
      if (!swapped && fitted && selected) selected=SLOTS.find(k=>next.build?.[k]!==fitted[k]) || selected;
      fitted={...next.build};
    }
    const mount=next && "focus" in next ? next.focus : selected;
    if (swapped || mount!==focus) {
      magnification=1;
      if (swapped || !mount) { gunTurn=0; elevation=.14; drag=null; }
      focus=mount;
    }
    want = next; const post = theatre.post; if (!next || !post) { if (post) post.overlay = null; portrait(-1); key=""; return; }
    const r = canvas.getBoundingClientRect(), a = next.rect, width = Math.max(1, Math.min(a.right, r.right) - Math.max(a.left, r.left)), height = Math.max(1, Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top)); camera.aspect = width / height;
    post.overlay = { back: next.hero ? null : { material: backdrop, at }, soft: Boolean(next.hero), scene, camera, x: Math.max(0, a.left - r.left), y: Math.max(0, a.top - r.top), width, height };
    if (next.hero) { const h = next.hero; camera.setViewOffset(width, height, width / 2 - (h.left + h.width * (a === h ? .56 : .445) - a.left), 0, width, height); } else if (!next.weapon && width>height) camera.setViewOffset(width,height,.068*width,0,width,height);
    else camera.clearViewOffset();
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
    const id = next.hero ? ["hero", next.look, next.gun, next.camo, !!pack?.[next.gun],JSON.stringify(next.build)].join() : next.weapon ? [next.weapon, JSON.stringify(next.build), next.camo, Boolean(pack?.[next.weapon]), Boolean(pack?.skins)].join() : ["op", next.look, next.gun,next.camo,!!pack?.[next.gun],JSON.stringify(next.build)].join();
    if (id === key) return; key = id;
    scene.environmentIntensity = next.weapon ? 1.5 : next.hero ? .8 : .92;
    // The hero stands in the evening street: sun over the shoulder, soft sky from the front.
    const [powers, colors] = next.weapon ? [[5.2, 1.9, 6, 5], [0xfff0dc, 0x6fe4dc, 0xff9a4a]] : next.hero ? [[4.35, .87, 8.2, 3.6], [0xffc68b, 0x4cdfff, 0xff973e]] : [[4.2, 1.08, 6.7, 3.9], [0xffdcaf, 0x60d9ff, 0xffab58]];
    lights.forEach((light, i) => { light.intensity = powers[i]; }); [0, 2, 3].forEach((n, i) => lights[n].color.setHex(colors[i]));
    lights[3].position.set(-3, .4, next.weapon ? -2.4 : -5.2); backdrop.uniforms.softness.value = next.weapon ? 0 : .009; floor.visible = !next.weapon && !next.hero;
    if (next.weapon) {
      portrait(-1);
      if (ops) ops.group.visible = false; build();
      if (canStream() && !pack?.[next.weapon]) gunModel(next.weapon).then(() => { if (want?.weapon === next.weapon) { key = ""; show(want); } }, () => {});
    } else {
      gun?.dispose(); gun?.root.removeFromParent(); gun = null; distance=0; if (!ops) kits={street:!!pack?.street,cyber:!!pack?.cyber}; ops ??= createOperators({ scene, pack, rig, camera, capacity: 1, bodies: 1 }); ops.group.visible = true; ops.clear();
      portrait(next.look ?? 0);
      if (next.gun && canStream() && !pack?.[next.gun]) gunModel(next.gun).then(()=>{
        if(want?.gun===next.gun && pack?.[next.gun]) show(want);
      },()=>{});
      pose = { id: 0, camo:next.camo, look: next.look, team: 1, x: 0, y: -.92, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, height: 1.82, grounded: true, crouch: false, slide: 0, ads: 0, sprint: 0, gun: next.gun ?? "bx14", fit: next.build ?? { optic: "holo", muzzle: "standard" }, reload: 0, throwing: 0, melee: 0, mantle: 0, react: 0, shield: 0, alive: true, hp: 100 };
    }
  }
  function update(dt) {
    if (!want || !theatre.post?.overlay) return; time += dt; if (!drag && motion) spin += dt * .32;
    if (gun) {
      // Keep the selected socket under the centre of the lens as the stand turns.
      const s=gun.sockets, mount=focus;
      const socket=mount==="optic" ? gun.sight : mount==="muzzle" ? s.muzzle :
        mount==="underbarrel" ? gun.beam ?? s.under ?? s.left : mount==="magazine" ? s.mag ?? s.eject : null;
      local.set(0,0,0);
      if (socket) {
        local.fromArray(socket).sub(center);
        if (mount==="muzzle") local.z+=(gun.muzzle[2]-s.muzzle[2])*.4;
        if (mount==="underbarrel" && !gun.beam) local.y-=.03;
      }
      const t=motion && distance ? 1-Math.exp(-dt*10) : 1;
      const span=Math.min(size.z*.84,mount==="magazine" ? .42 : .36);
      const d=(socket ? fit(span,span*.64,camera.aspect) : fit(size.z*1.12,Math.max(size.y*1.35,size.z*.59),camera.aspect)) / magnification;
      distance+=(d-distance)*t;
      pivot.lerp(local,t);
      const angle=Math.PI/2+(mount ? .21 : .49)+(drag?.turn??gunTurn);
      // Follow a drag directly, take the shortest arc back to the showcase.
      const delta=angle-azimuth;
      azimuth=drag || t===1 ? angle : azimuth+Math.atan2(Math.sin(delta),Math.cos(delta))*t;
      pitch=drag?.pitch ?? pitch+(elevation-pitch)*t;
      stand.rotation.y=azimuth;
      aim.copy(pivot).applyQuaternion(stand.quaternion);
      camera.position.set(0,Math.sin(pitch)*distance,Math.cos(pitch)*distance).add(aim);
      camera.lookAt(aim);
    }
    else if (ops) {
      const { uPortrait, uBlend } = ops.portrait; if (uPortrait.value) uBlend.value = Math.min(1, uBlend.value + dt * 5);
      if (motion) mixer.update(dt);
      pose.breath = actor.breath; pose.scan = actor.scan; pose.studioTime = motion ? time : 0;
      pose.yaw = Math.PI + .14 + Math.sin(spin * .6) * .045 + (drag?.turn ?? turned);
      actors[0]=pose; ops.update(actors,dt,time,frame);
      if (floor.visible) {
        const [left, right] = ops.feet; floor.rotation.order = "YXZ"; floor.rotation.y = pose.yaw + Math.PI;
        floor.material.uniforms.soles.value.set(left.x, -left.z - .068, right.x, -right.z - .068);
      }
      // Leave space for the framing controls as the boots enter the frame.
      const span = framing ?? (want.hero ? 1.64 : 1.28);
      const pad = THREE.MathUtils.smoothstep(span,1.64,2.04) * (want.hero ? 64 : 46);
      const tall = span / Math.max(.65,1 - pad / theatre.post.overlay.height);
      const centerY = (want.hero ? .92 + .09 * span : .92) - tall * .5;
      camera.position.set(0, centerY + tall*.075, fit(.46, tall, camera.aspect)); camera.lookAt(0, centerY, 0);
    }
    camera.updateProjectionMatrix();
  }
  let turned = 0, framing;
  const inside = e => { const r = want?.hero ?? want?.rect; return r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  const down = e => {
    if (drag || e.button!==0 || !inside(e) || !e.target.closest(".model,.champion") || e.target.closest("button,input")) return;
    const turn=gun ? gunTurn : turned;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,from:turn,turn,pitch:elevation};
    e.target.setPointerCapture?.(e.pointerId);
  };
  const move = e => {
    if (!drag || drag.id!==e.pointerId) return;
    drag.turn=drag.from+(e.clientX-drag.x)*.01;
    drag.pitch=THREE.MathUtils.clamp(elevation+(e.clientY-drag.y)*.006,-1.15,1.15);
  };
  const up = e => {
    if (!drag || drag.id!==e.pointerId) return;
    if (gun) { gunTurn=drag.turn; elevation=drag.pitch; } else turned=drag.turn;
    drag=null;
  };
  // Zoom about the top of the portrait so boots and face can both be inspected.
  const zoom = e => {
    if (!inside(e) || !e.target.closest(".model,.champion") || e.ctrlKey || e.target.closest("button,input")) return;
    e.preventDefault();
    if (gun) { magnification=THREE.MathUtils.clamp(magnification*Math.exp(-e.deltaY*.001),.65,1.85); return; }
    framing = THREE.MathUtils.clamp((framing ?? (want?.hero?1.64:1.28)) + .001 * e.deltaY, .53, 2.08);
  };
  addEventListener("wheel", zoom, { passive: false });
  addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  return { show, update, frame(value) { framing=value; }, get active() { return Boolean(want); }, dispose() { removeEventListener("click",selectMount,true); want=null; probe?.dispose(); mixer.stopAllAction(); mixer.uncacheRoot(actor); if (theatre.post) theatre.post.overlay = null; removeEventListener("wheel", zoom); removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); gun?.dispose(); portrait(-1); if (!portraits) cache.dispose(); ops?.dispose(); floor.geometry.dispose(); floor.material.dispose(); backdrop.dispose(); } };
}
