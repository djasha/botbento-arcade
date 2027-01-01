import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pads } from "./vehicles.js";

// Bake the panels of each moving part into two batches, alloy and lights.
const black=0x0d1117, steel=0x2a3340, bronze=0x8a5a24, plate=0x111418, glass=0x0a1c24, gold=0xff3a0a, crimson=0x9c1422, suit=0x1b222c;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), WASH=9;   // metres of height at which the downdraft fades out
/** Smoke starts below 45% of the hull, sparks and the red bar below 25%. */
export const wounds=v=>{ const left=v.hp/v.maxHp; return v.hp<=0 ? 0 : left<.25 ? 2 : left<.45 ? 1 : 0; };
const cyan=[5,.04,.02], amber=[5,1.3,.05], red=[5,.06,.015], white=[3.5,4,4.5];

// The streamed hulls are sculpted by artists, one mesh per paint. Before the first theatre shows them they are
// fitted once, in place, so that the cache still owns and frees everything:
//  · tyres, glowing rings and hub caps move from the body to their wheel, or only the bare rim would turn;
//  · every plain paint moves into one small swatch, which draws forty meshes as one with the same colours;
//  · the rotors learn where their mast stands. The middle of a five-blade disc's box is not its axle.
const CORNERS=["fl","fr","rl","rr"], ROLLS=/^(Tire|Tire\.001|Lumire_Orange|Material\.044|Material\.049|material)$/;
/** How much brighter than their paint the lamps are, so that they pass the bloom threshold like the neon around them. */
const GLOW={Lumire_Orange:2.6,Lumire_rouge:3.6,"Material.041":3.2,Lumire_blanche:4.4}, PEAK=4.4, LIFT=2.9;
/** Centre [a,b] of the smallest circle around the points [a,b][]. For blades of one length that is the axle. */
export function axle(points) {
  let a=0,b=0;
  for (const p of points) { a+=p[0]/points.length; b+=p[1]/points.length; }
  for (let i=0,step=.5;i<700;i++,step*=.982) {
    let far=-1,to=points[0];
    for (const p of points) { const d=(p[0]-a)**2+(p[1]-b)**2; if (d>far) { far=d; to=p; } }
    a+=(to[0]-a)*step; b+=(to[1]-b)*step;
  }
  return [a,b];
}
function fitRotor(art,name,tail) {
  const disc=art.getObjectByName(name), p=new T.Vector3(), all=[];
  if (!disc) return;
  disc.traverse(o=>{ const at=o.geometry?.attributes.position; for (let i=0;i<at?.count;i++) { p.fromBufferAttribute(at,i).applyMatrix4(o.matrixWorld); all.push(tail?[p.y,p.z,p.x]:[p.x,p.z,p.y]); } });
  const box=new T.Box3().setFromObject(disc).getCenter(new T.Vector3()), [u,w]=tail?[box.y,box.z]:[box.x,box.z];
  const reach=q=>Math.hypot(q[0]-u,q[1]-w), most=all.reduce((m,q)=>Math.max(m,reach(q)),0), rim=all.filter(q=>reach(q)>most*.5), [a,b]=axle(rim);
  // The plane through the blade tips, height = level + sa·a + sb·b. Its normal is the mast.
  const radius=rim.reduce((m,q)=>Math.max(m,Math.hypot(q[0]-a,q[1]-b)),0);
  let aa=0,ab=0,bb=0,ah=0,bh=0,h=0,n=0;
  const tips=rim.filter(q=>Math.hypot(q[0]-a,q[1]-b)>radius*.97);
  for (const q of tips) h+=q[2]/tips.length;
  for (const q of tips) { const x=q[0]-a,y=q[1]-b,z=q[2]-h; aa+=x*x; ab+=x*y; bb+=y*y; ah+=x*z; bh+=y*z; n++; }
  const det=aa*bb-ab*ab, sa=n&&det?(ah*bb-bh*ab)/det:0, sb=n&&det?(bh*aa-ah*ab)/det:0;
  disc.userData.hub=tail?[box.x,a,b]:[a,h,b];
  disc.userData.mast=tail?[1,-sa,-sb]:[-sa,1,-sb];
}
function fitArt(art) {
  const body=art.getObjectByName("rover_body");
  if (art.userData.fitted) return;
  art.userData.fitted=true; art.updateMatrixWorld(true);
  if (!body || body.isMesh) return;   // earlier hulls were modelled around the pivots of the game
  fitRotor(art,"heli_rotor_main",false); fitRotor(art,"heli_rotor_tail",true);
  const p=new T.Vector3(), parts=[], hubs={}, corner=(x,z)=>(z<0?"f":"r")+(x<0?"l":"r");
  for (const name of ["body",...CORNERS]) (name==="body"?body:art.getObjectByName("rover_wheel_"+name)).traverse(o=>{
    if (!o.isMesh) return;
    const at=o.geometry.attributes.position, xyz=new Float32Array(at.count*3);
    for (let i=0;i<at.count;i++) p.fromBufferAttribute(at,i).applyMatrix4(o.matrixWorld).toArray(xyz,i*3);
    parts.push({name,mesh:o,xyz,index:o.geometry.index?.array ?? Array.from({length:at.count},(_,i)=>i)});
    if (/^Tire/.test(o.material.name)) for (let i=0;i<xyz.length;i+=3) (hubs[corner(xyz[i],xyz[i+2])]??=new T.Box3()).expandByPoint(p.fromArray(xyz,i));
  });
  if (CORNERS.some(c=>!hubs[c])) return;
  const paints=[...new Set(parts.map(q=>q.mesh.material))], plain=m=>m.isMeshStandardMaterial && !m.transparent && !["map","normalMap","roughnessMap","metalnessMap","emissiveMap","aoMap","alphaMap"].some(k=>m[k]);
  const swatches=paints.filter(plain), base=[],orm=[],lamp=[], ink=new T.Color(), byte=n=>Math.round(clamp(n,0,1)*255);
  for (const m of swatches) {
    // The shell is bare metal of barely 7% reflectance, black at night whatever it mirrors. Graphite, a little less
    // metallic so that the light of the sky counts too, stays matte and dark but shows its panels.
    const shell=m.metalness>.9 && m.color.r>.03 && m.color.r<.12;
    ink.copy(m.color); if (shell) ink.multiplyScalar(LIFT);
    ink.convertLinearToSRGB(); base.push(byte(ink.r),byte(ink.g),byte(ink.b),255);
    orm.push(255,byte(m.roughness),byte(m.metalness*(shell?.8:1)),255);
    ink.copy(m.emissive).multiplyScalar(m.emissiveIntensity*(GLOW[m.name]??1)/PEAK).convertLinearToSRGB(); lamp.push(byte(ink.r),byte(ink.g),byte(ink.b),255);
  }
  const strip=(data,space)=>{ const t=new T.DataTexture(new Uint8Array(data),swatches.length,1); if (space) t.colorSpace=space; t.needsUpdate=true; return t; };
  const surface=strip(orm), paint=new T.MeshStandardMaterial({name:"rover_paint",map:strip(base,T.SRGBColorSpace),roughnessMap:surface,metalnessMap:surface,
    emissiveMap:strip(lamp,T.SRGBColorSpace),emissive:0xffffff,emissiveIntensity:PEAK,roughness:1,metalness:1,side:T.DoubleSide});
  const batches=new Map(), n=new T.Vector3(), turn=new T.Matrix3();
  for (const {name,mesh,xyz,index} of parts) {
    const {normal,uv}=mesh.geometry.attributes, m=mesh.material, slot=swatches.indexOf(m), rolls=name==="body" && ROLLS.test(m.name), made=new Map();
    turn.getNormalMatrix(mesh.matrixWorld);
    for (let t=0;t<index.length;t+=3) {
      let home=name;
      if (rolls) {
        const c=corner(xyz[index[t]*3],xyz[index[t]*3+2]), b=hubs[c], y=(b.min.y+b.max.y)/2, z=(b.min.z+b.max.z)/2, r=(b.max.y-b.min.y)/2*1.09, inside=k=>{
          const i=index[t+k]*3; return Math.hypot(xyz[i+1]-y,xyz[i+2]-z)<r && xyz[i]>b.min.x-.12 && xyz[i]<b.max.x+.12; };
        if (inside(0) && inside(1) && inside(2)) home=c;
      }
      const key=home+(slot<0?m.uuid:""); let batch=batches.get(key);
      if (!batch) batches.set(key,batch={home,material:slot<0?m:paint,position:[],normal:[],uv:[],index:[]});
      for (let k=0;k<3;k++) {
        const i=index[t+k], id=home+i; let to=made.get(id);
        if (to===undefined) {
          made.set(id,to=batch.position.length/3); batch.position.push(xyz[i*3],xyz[i*3+1],xyz[i*3+2]);
          if (normal) n.fromBufferAttribute(normal,i).applyMatrix3(turn).normalize(); else n.set(0,1,0);
          batch.normal.push(n.x,n.y,n.z); batch.uv.push(slot<0?uv?.getX(i)??0:(slot+.5)/swatches.length,slot<0?uv?.getY(i)??0:.5);
        }
        batch.index.push(to);
      }
    }
  }
  const nodes={};
  for (const name of ["body",...CORNERS]) {
    const old=name==="body"?body:art.getObjectByName("rover_wheel_"+name), node=nodes[name]=new T.Group();
    node.name=old.name; old.parent.add(node); old.removeFromParent();
    if (hubs[name]) node.userData.hub=hubs[name].getCenter(new T.Vector3()).toArray();
  }
  for (const {home,material,position,normal,uv,index} of batches.values()) {
    const g=new T.BufferGeometry(); g.setIndex(index);
    for (const [key,list,size] of [["position",position,3],["normal",normal,3],["uv",uv,2]]) g.setAttribute(key,new T.BufferAttribute(new Float32Array(list),size));
    const mesh=new T.Mesh(g,material); mesh.name=nodes[home].name+"_"+(material.name||"art"); nodes[home].add(mesh);
  }
  art.updateMatrixWorld(true);
}
/** Reflections of the hulls, a little above the walls around them: dark carbon and olive drab have little else to show at night. */
export const SHINE={rover:1.35,heli:1.2,bike:1.3};
// Keep this shared map selection in the world chunk so it never has to
// import the play stage for its headlight settings.
export const wetCity = id => id === "verdantnexus" || id === "neorebirth" || id === "neonquay" || id === "chromehelix";

// Wave 30C: sun-aligned rim, crevice shade, paint grain and white-hot lamps.
// Arithmetic only, so no texture, pass or draw is added. Each hull vertex
// carries `hull`: its place on the vehicle over eight metres, and how open it
// lies. Openness is negative on parts that spin, which must not take a shade
// from the height they happened to rest at.
const REACH=8;
const ease=(a,b,x)=>{ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
/** Once for each geometry. `hubs` are the axles whose arches shade a hull; a spinning part takes none. */
export function bakeHull(geometry,matrix,hubs=[],spins=false) {
  if (geometry.attributes.hull) return;
  const at=geometry.attributes.position, data=new Int16Array(at.count*4), p=new T.Vector3();
  for (let i=0;i<at.count;i++) {
    p.fromBufferAttribute(at,i).applyMatrix4(matrix);
    let open=1;
    for (const h of hubs) {
      const across=Math.abs(p.x), side=Math.abs(h.x);
      // A wheel darkens on its inner face. A hull darkens where it wraps round a tyre.
      if (spins) { if (side>.3 && Math.abs(p.z-h.z)<h.r*1.6) open=Math.min(open,1-.4*(1-ease(side-.12,side+.04,across))); continue; }
      const arch=1-ease(h.r*1.02,h.r*1.5,Math.hypot(p.y-h.y,p.z-h.z));
      open=Math.min(open,1-arch*(side>.3 ? .66*(1-ease(side-.02,side+.2,across)) : .3*(1-ease(.06,.24,across))));
    }
    data[i*4]=Math.round(clamp(p.x/REACH,-1,1)*32767);
    data[i*4+1]=Math.round(clamp(p.y/REACH,-1,1)*32767);
    data[i*4+2]=Math.round(clamp(p.z/REACH,-1,1)*32767);
    data[i*4+3]=Math.round((spins?-open:open)*32767);
  }
  geometry.setAttribute("hull",new T.BufferAttribute(data,4,true));
}
// The streamed flames have no vertex paint, and the flame material multiplies by it: give them a hot mouth and a red tip.
function paintFlame(geometry,tint=[1,1,1]) {
  if (geometry.attributes.color) return;
  const at=geometry.attributes.position, data=new Float32Array(at.count*3);
  let near=Infinity, far=-Infinity;
  for (let i=0;i<at.count;i++) { near=Math.min(near,at.getZ(i)); far=Math.max(far,at.getZ(i)); }
  for (let i=0;i<at.count;i++) {
    const t=(at.getZ(i)-near)/(far-near||1), fade=1-.72*t;
    data.set([fade*tint[0],fade*(1-.66*t)*tint[1],fade*(1-.9*t)*tint[2]],i*3);
  }
  geometry.setAttribute("color",new T.BufferAttribute(data,3));
}
// The art is cached and shared between theatres, so its vertices learn their places once.
function fitHull(art) {
  if (art.userData.hulled) return;
  art.userData.hulled=true; art.updateMatrixWorld(true);
  const hubs=[], box=new T.Box3(), mid=new T.Vector3();
  for (const node of art.children) if (/_wheel_/.test(node.name)) {
    if (box.setFromObject(node).isEmpty()) continue;
    box.getCenter(mid); hubs.push({x:mid.x,y:mid.y,z:mid.z,r:(box.max.y-box.min.y)/2});
  }
  art.traverse(o=>{
    if (!o.isMesh) return;
    let node=o;
    while (node.parent && node.parent!==art) node=node.parent;
    // The Hind's exhausts stay a dull orange: they face the camera end on, where a nitro's white mouth reads as a ball.
    if (/_nitro$|_jets$/.test(node.name)) return paintFlame(o.geometry,node.name.endsWith("_jets")?[.32,.14,.05]:undefined);
    if (node.name.startsWith("heli")) for (const m of [o.material].flat()) m.userData.riveted=true;
    // The Hind rides on its own gear: the axles of the cars in the same file do not shade it.
    bakeHull(o.geometry,o.matrixWorld,node.name.startsWith("heli")?[]:hubs,/_wheel_|_rotor_/.test(node.name));
  });
}
// A lamp is hottest where it faces the lens. The middle rolls to white, the skirt keeps a deeper hue.
const HOT=/* glsl */`
  vec3 incandesce(vec3 c,float face,float heart){
    float peak=max(c.r,max(c.g,c.b)), lit=smoothstep(.7,1.9,peak);
    if(lit<=0.) return c;
    vec3 hue=c/peak, skirt=mix(hue*hue,hue,face)*peak;
    float core=face*face*mix(heart*heart*heart,sqrt(heart),hue.g)*smoothstep(.9,2.6,peak);
    return mix(c,mix(skirt,vec3(1.,.96,.90)*peak*1.12,core*mix(.2,.84,hue.g)),lit);
  }`;
// Surface the art is too coarse to carry, grown from the hull places: twill on a
// car's dark panels, seams and rivets on the helicopter, road film low down and
// an uneven clear coat. All of it is arithmetic, with no texture to bind.
const GRIT=/* glsl */`
  float hullHash(vec3 p){ p=fract(p*.3183099+vec3(.1,.2,.3)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float hullNoise(vec3 x){
    vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hullHash(i),hullHash(i+vec3(1,0,0)),f.x),mix(hullHash(i+vec3(0,1,0)),hullHash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hullHash(i+vec3(0,0,1)),hullHash(i+vec3(1,0,1)),f.x),mix(hullHash(i+vec3(0,1,1)),hullHash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
  // A pattern fades out before it gets finer than the pixels that draw it.
  float resolved(vec2 q){ return 1.-smoothstep(.3,.8,max(fwidth(q.x),fwidth(q.y))); }`;
const SURFACE=/* glsl */`
  {
    vec3 lie=abs(cross(dFdx(hullPlace),dFdy(hullPlace)));
    vec2 sheet=lie.y>=max(lie.x,lie.z)?hullPlace.xz:lie.x>=lie.z?hullPlace.zy:hullPlace.xy;
    float wheel=step(vHull.w,0.), dark=1.-smoothstep(.05,.16,dot(diffuseColor.rgb,vec3(.333))), relief=0.;
    // 2x2 twill in 14 mm tows.
    vec2 tow=sheet*84.;
    float weave=uTwill*dark*(1.-wheel)*resolved(tow), over=step(2.,mod(floor(tow.x)+floor(tow.y),4.));
    relief+=weave*sin(3.14159*fract(mix(tow.y,tow.x,over)))*.00035;
    diffuseColor.rgb*=1.+weave*(over-.5)*.42;
    roughnessFactor+=weave*(over-.5)*.13;
    // Riveted skin panels on the helicopter.
    vec2 panel=sheet*vec2(1.7,2.3), seam=min(fract(panel),1.-fract(panel))/vec2(1.7,2.3);
    float gap=min(seam.x,seam.y), metal=(1.-uTwill)*(1.-wheel)*resolved(panel*9.);
    float groove=metal*(1.-smoothstep(.004,.014,gap));
    vec2 pin=fract(sheet*17.)-.5;
    float rivet=metal*resolved(sheet*30.)*(1.-smoothstep(.13,.24,length(pin)))*(1.-smoothstep(.022,.045,abs(gap-.035)));
    relief+=rivet*.0025-groove*.003;
    diffuseColor.rgb*=1.-groove*.45+rivet*.25;
    // Broad smears in the clear coat, then orange peel.
    float smear=hullNoise(hullPlace*vec3(4.,7.,2.5));
    roughnessFactor*=mix(.68,1.38,smear);
    float peel=resolved(sheet*48.);
    relief+=peel*hullNoise(hullPlace*48.)*.00055;
    // Road film thickens toward the sills, with spatter above its edge.
    float low=1.-smoothstep(.14,.82,hullPlace.y+.22*(smear-.5));
    float clot=hullNoise(hullPlace*vec3(9.,13.,9.)), fleck=resolved(sheet*46.)*smoothstep(.68,.82,hullNoise(hullPlace*46.));
    float film=clamp(low*(.25+.75*clot)+fleck*smoothstep(.02,.5,low)*.8+wheel*clot*.18,0.,1.);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.115,.08),film*.55);
    roughnessFactor=clamp(mix(roughnessFactor,.92,film*.75),.04,1.);
    metalnessFactor*=1.-film*.75;
    relief+=fleck*low*.0006;
    // Bump from the height alone, so no tangents are needed.
    vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx);
    float span=dot(sx,r1);
    if(abs(span)>1e-12) normal=normalize(abs(span)*normal-sign(span)*(dFdx(relief)*r1+dFdy(relief)*r2));
  }`;
function hullShader(shader) {
  // One program for every hull: the helicopter only turns the weave off.
  shader.uniforms.uTwill={value:this?.userData.riveted?0:1};
  shader.vertexShader=shader.vertexShader
    .replace("#include <common>","#include <common>\nattribute vec4 hull;varying vec4 vHull;")
    .replace("#include <begin_vertex>","#include <begin_vertex>\nvHull=hull;");
  shader.fragmentShader=shader.fragmentShader
    .replace("#include <common>","#include <common>\nvarying vec4 vHull;uniform float uTwill;\n"+GRIT+HOT)
    .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>${SURFACE}`)
    // Flakes of a few millimetres under clear coat, and a broad satin breakup. Both fade before they can shimmer.
    .replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
      vec3 hullPlace=vHull.xyz*${REACH}.;
      vec3 flake=hullPlace*190.;
      float crisp=1.-smoothstep(.5,1.4,length(fwidth(flake)));
      float grain=fract(dot(fract(floor(flake)*.1031),vec3(17.3,29.7,11.1))*13.7)-.5;
      float satin=sin(hullPlace.x*11.3+sin(hullPlace.z*7.1))*sin(hullPlace.z*9.7+hullPlace.y*13.1);
      satin*=1.-smoothstep(.35,1.1,length(fwidth(hullPlace*3.)));
      roughnessFactor=clamp(roughnessFactor+grain*crisp*.07+satin*.028,.04,1.);
      diffuseColor.rgb*=1.+grain*crisp*.09+satin*.045;`)
    // Lamps: a row of hot diodes in a saturated lens.
    .replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
      vec2 cell=vec2(hullPlace.x+hullPlace.z*.71,hullPlace.y+hullPlace.z*.29)*34.;
      float fine=1.-smoothstep(.35,.9,length(fwidth(cell)));
      // Far away the diodes merge into their own average, so a lamp keeps one brightness at any range.
      float diode=mix(.6,.38+.62*(1.-smoothstep(.1,.6,length(fract(cell)-.5))),fine);
      totalEmissiveRadiance=incandesce(totalEmissiveRadiance,abs(dot(normal,normalize(vViewPosition))),diode);`)
    // Sills, arches, belly pans and anything that faces the road sit in their own shade.
    .replace("#include <aomap_fragment>",`#include <aomap_fragment>
      float sill=vHull.w<0. ? -vHull.w : vHull.w*mix(.45,1.,smoothstep(.02,.42,hullPlace.y));
      float upward=(nonPerturbedNormal*mat3(viewMatrix)).y;
      float nook=sill*mix(.46,1.,smoothstep(-.6,.25,upward));
      reflectedLight.indirectDiffuse*=nook; reflectedLight.indirectSpecular*=nook;
      reflectedLight.directDiffuse*=mix(1.,nook,.7); reflectedLight.directSpecular*=mix(1.,nook,.7);`)
    // A grazing edge catches the sun on its sunward side and the sky from above, never from below.
    .replace("#include <opaque_fragment>",`{
        float graze=1.-abs(dot(normal,normalize(vViewPosition)));
        // The last term holds the light to the outline: a hood or a roof seen at a slant keeps its black.
        float edge=pow(graze,3.2)*(.04+.96*smoothstep(.74,.98,graze));
        float zenith=smoothstep(-.15,.75,(normal*mat3(viewMatrix)).y);
        vec3 halo=vec3(.085,.15,.30)*zenith;
        #if NUM_DIR_LIGHTS > 0
          vec3 key=directionalLights[0].color;
          float top=max(max(key.r,key.g),max(key.b,.001));
          halo+=key/top*min(top*.34,1.)*.46*smoothstep(-.12,.62,dot(normal,directionalLights[0].direction));
        #endif
        outgoingLight+=halo*edge*nook;
      }
      #include <opaque_fragment>`);
}
// Unlit lamps and flames carry their own normal to the same curve.
function lampShader(shader) {
  shader.vertexShader=shader.vertexShader
    .replace("#include <common>","#include <common>\nvarying vec3 vLampNormal,vLampView;")
    .replace("#include <project_vertex>",`#include <project_vertex>
      vec3 lampNormal=normal;
      #ifdef USE_INSTANCING
        lampNormal=mat3(instanceMatrix)*lampNormal;
      #endif
      vLampNormal=normalMatrix*lampNormal; vLampView=-mvPosition.xyz;`);
  shader.fragmentShader=shader.fragmentShader
    .replace("#include <common>","#include <common>\nvarying vec3 vLampNormal,vLampView;\n"+HOT)
    .replace("#include <color_fragment>",`#include <color_fragment>
      diffuseColor.rgb=incandesce(diffuseColor.rgb,abs(dot(normalize(vLampNormal),normalize(vLampView))),1.);
      #ifdef USE_COLOR
        diffuseColor.a*=smoothstep(0.,.85,abs(dot(normalize(vLampNormal),normalize(vLampView))));
      #endif`);
}
const hullKey=()=>"bz-hull30c", lampKey=()=>"bz-lamp30c";
function dress(material,hook,key) {
  material.onBeforeCompile=hook; material.customProgramCacheKey=key;
  return material;
}

// Everything a fleet view owns holds its matrix. What can move is composed again only on a frame where its
// pose really differs, so a hull that stands still costs no matrix work, and neither does anything below it.
const movable=o=>{ o.matrixAutoUpdate=false; o.held=new Float64Array(10).fill(NaN); };
function commit(o) {
  const p=o.position, q=o.quaternion, s=o.scale, was=o.held;
  if (was[0]===p.x && was[1]===p.y && was[2]===p.z && was[3]===q.x && was[4]===q.y && was[5]===q.z && was[6]===q.w &&
    was[7]===s.x && was[8]===s.y && was[9]===s.z) return false;
  was[0]=p.x; was[1]=p.y; was[2]=p.z; was[3]=q.x; was[4]=q.y; was[5]=q.z; was[6]=q.w; was[7]=s.x; was[8]=s.y; was[9]=s.z;
  o.updateMatrix();
  return true;
}
function pin(root) {
  root.traverse(o=>{ if (o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate=false; } });
}

// Stack soft discs along each optical axis, packed closer at the lens.
// All lamps, including the contact pools, share a single transparent pass
// outside the hulls so parking can still collapse body and wheels together.
function beamView(scene, night) {
  const geometry=new T.BufferGeometry(), vertices=[], indices=[], slices=48;
  for (let i=0;i<=slices;i++) {
    const z=i===slices?-1:(i/(slices-1))**2, k=i*4;
    vertices.push(-1,-1,z, 1,-1,z, 1,1,z, -1,1,z);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  const capacity=12; // Six vehicle pads at most, two lamps apiece.
  const lamp=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("lamp",lamp);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    side:T.DoubleSide,forceSinglePass:true,uniforms:{strength:{value:night?1:.26}},
    vertexShader:/* glsl */`
      attribute vec4 lamp;
      uniform float strength;
      varying vec3 vLight;
      varying vec2 vDisc;
      void main(){
        vec3 origin=instanceMatrix[3].xyz, ray=-instanceMatrix[2].xyz;
        float spread=length(instanceMatrix[0].xyz);
        vec3 axis=normalize(ray);
        float face=dot(normalize(cameraPosition-origin),axis);
        float t=position.z, power;
        vec4 eye;
        if(t<0.){
          // Feather the patch of light where the beam meets the road.
          float reach=(origin.y-lamp.w)/max(.025,-ray.y);
          vec2 forward=normalize(axis.xz), side=vec2(forward.y,-forward.x);
          bool search=axis.y<-.5;
          float at=search?reach:clamp(reach,.24,.45);
          float width=search?max(.3,reach*spread):1.32;
          vec2 p=origin.xz+ray.xz*at+position.x*width*side+position.y*(search?width*1.25:3.45)*forward;
          eye=viewMatrix*vec4(p.x,lamp.w+.034,p.y,1.);
          power=search?.63*(1.-smoothstep(.68,1.,reach)):.34;
        }else{
          eye=viewMatrix*vec4(origin+ray*t,1.);
          float radius=.125+spread*t;
          eye.xy+=position.xy*radius;
          // Near head-on the discs overlap. Attenuate that path and leave
          // only a small hot lens glint as the viewer looks into the lamp.
          float angle=sqrt(max(0.,1.-face*face));
          power=(.035+.19*angle)*(1.-smoothstep(.12,1.,t))/(1.+3.4*t);
          if(t==0.) power+=1.25*smoothstep(-.24,.87,face);
        }
        vLight=lamp.rgb*strength*power*smoothstep(.12,.7,-eye.z);
        vDisc=position.xy;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:/* glsl */`
      varying vec2 vDisc;
      varying vec3 vLight;
      void main(){
        float r2=dot(vDisc,vDisc);
        gl_FragColor=vec4(vLight,exp(-4.8*r2)*(1.-smoothstep(.58,1.,r2)));
      }`
  });
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name="Vehicle beams"; mesh.renderOrder=4;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.visible=mesh.frustumCulled=mesh.matrixAutoUpdate=false;
  mesh.count=0;
  scene.add(mesh);
  const hull=new T.Matrix4(), beam=new T.Matrix4(), aim=new T.Euler(0,0,0,"YXZ"), size=new T.Vector3();
  let posed=false, tinted=false; // which buffer differs from what the GPU already has
  // A lamp's transform is fixed relative to its body. Only the gimbal on the
  // Hind needs aiming each tick. Encode spread and reach along local X and Z.
  function lens(x,y,z,yaw,pitch,width,length,r,g,b) {
    const matrix=new T.Matrix4().makeRotationFromEuler(aim.set(pitch,yaw,0));
    matrix.scale(size.set(width,1,length)).setPosition(x,y,z);
    return {matrix,r,g,b,world:new T.Matrix4()};
  }
  function fit(air,style,low) {
    if (air) return [lens(0,low?.32:.55,low?-1.96:-2.3,0,0,4.8,26,1.18,1.3,1.46)];
    if (style==="bike") return [lens(0,.83,-.89,0,-.12,1.12,10,.56,1.52,1.85)];
    return [-1,1].map(s=>style==="quadra"
      ? lens(.65*s,low?.5:.72,low?-2.26:-2.08,-s*.035,-.075,1.65,9,1.8,1.04,.41)
      : lens(.68*s,low?.34:.72,low?-2.04:-2.08,-s*.045,-.052,1.56,9,.69,1.24,1.85));
  }
  function mount(m,time,floor) {
    // Only the gimbal on the Hind sweeps. Every other lamp is where it was until its hull moves.
    if (m.main || m.beamsAt!==m.moved) {
      m.beamsAt=m.moved;
      // Use the sprung shell transform, including the bike's banking pivot.
      hull.makeRotationFromQuaternion(m.root.quaternion).setPosition(m.root.position);
      hull.multiply(beam.makeRotationFromQuaternion(m.shell.quaternion).setPosition(m.shell.position));
      for (let i=0;i<m.lenses.length;i++) {
        const lens=m.lenses[i];
        if (m.main) {
          aim.x=-.98+.09*Math.sin(time*.49);
          aim.y=.42*Math.sin(time*.68);
          lens.world.makeRotationFromEuler(aim).scale(size.set(4.8,1,26)).copyPosition(lens.matrix).premultiply(hull);
        } else lens.world.multiplyMatrices(hull,lens.matrix);
      }
    }
    for (let i=0;i<m.lenses.length;i++) {
      const lens=m.lenses[i], held=mesh.instanceMatrix.array, e=lens.world.elements, base=mesh.count*16;
      for (let k=0;k<16;k++) if (held[base+k]!==Math.fround(e[k])) { mesh.setMatrixAt(mesh.count,lens.world); posed=true; break; }
      // Write the road height here to avoid boxing a fractional suspension
      // offset at the call boundary. Only the Hind needs a separate floor.
      const data=lamp.array, off=mesh.count++*4, road=m.main ? floor : m.y+m.rise;
      if (data[off]!==Math.fround(lens.r) || data[off+1]!==Math.fround(lens.g) || data[off+2]!==Math.fround(lens.b) || data[off+3]!==Math.fround(road)) {
        data[off]=lens.r; data[off+1]=lens.g; data[off+2]=lens.b; data[off+3]=road; tinted=true;
      }
    }
  }
  return {mesh,fit,mount,finish() {
    mesh.visible=mesh.count>0;
    if (posed) mesh.instanceMatrix.needsUpdate=true;
    if (tinted) lamp.needsUpdate=true;
    posed=tinted=false;
  },dispose() {
    mesh.removeFromParent(); mesh.dispose(); geometry.dispose(); material.dispose();
  }};
}

// The hubs of the bike's front and rear wheel, height and place along the hull, and the ends of its two exhausts.
// SHOULDER is how far the flat of a tyre reaches to each side: a leaning bike stands on that edge, not on its middle.
const HUBS=[["bike_wheel_front",.326,-.85],["bike_wheel_rear",.386,.797]], PIPES=[.171,.233,.793], SHOULDER=.105;
export function vehicleView(scene,environment,fx,collision,map,vehicles=null,quadra=null,bike=null,tier="high") {
  const night=wetCity(map), beams=beamView(scene,night);
  const metal=dress(new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.58,metalness:.42,envMap:environment}),hullShader,hullKey);
  const light=dress(new T.MeshBasicMaterial({vertexColors:true}),lampShader,lampKey);
  const body=[],lamps=[],owned=[],models=[];
  let arches=[]; // axles of the offline hull being built
  function part(g,color,x,y,z,rx=0,ry=0,rz=0) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const c=Array.isArray(color)?new T.Color(...color):new T.Color(color);
    const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for (let i=0;i<attr.count;i++) attr.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute("color",attr);
    (Array.isArray(color)?lamps:body).push(g);
  }
  function box(color,x,y,z,w,h,d,rx=0,ry=0) {
    part(new T.BoxGeometry(w,h,d),color,x,y,z,rx,ry);
  }
  function tube(color,x,y,z,r,h,rx=0,rz=0) {
    part(new T.CylinderGeometry(r,r,h,16),color,x,y,z,rx,0,rz);
  }
  function bake(parent,x=0,y=0,z=0,spins=false) {
    const group=new T.Group();
    parent.add(group); group.position.set(x,y,z);
    for (const list of [body,lamps]) if (list.length) {
      const g=mergeGeometries(list),mesh=new T.Mesh(g,list===body?metal:light);
      if (list===body) bakeHull(g,new T.Matrix4().makeTranslation(x,y,z),arches,spins);
      group.add(mesh); owned.push(g);
      list.forEach(p=>p.dispose()); list.length=0;
    }
    return group;
  }
  // These three decks have no baked landing marks. Keep the paint visible
  // while the helicopter is away so returning pilots can locate the pad.
  let pad;
  if (pads[map] && map!=="neorebirth" && map!=="froststation") {
    const [x,y,z]=pads[map][1], paint=[.28,.32,.36];
    box(paint,0,0,0,1.3,.01,.26);
    for (const s of [-1,1]) {
      box(paint,.62*s,0,0,.28,.01,2);
      for (const t of [-1,1]) {
        box(amber,s*1.28,0,t*1.65,.78,.01,.09);
        box(amber,s*1.63,0,t*1.31,.09,.01,.6);
      }
    }
    pad=bake(scene,x,y+.034,z);
    pin(pad);
  }
  // A grav-chute is a bright lift ring over the shoulders, held by three struts, with two jets below it.
  for (const [r,h] of [[.64,.05],[.4,.03]]) part(new T.TorusGeometry(r,h,6,30),cyan,0,2.35,0,Math.PI/2);
  for (let i=0;i<3;i++) box(steel,0,2.32,0,1.22,.03,.05,0,i*Math.PI/3);
  for (const s of [-1,1]) part(new T.CylinderGeometry(.05,.004,.7,8),white,s*.2,.92,.2);
  const canopy=mergeGeometries([...body,...lamps]), chutes=new T.InstancedMesh(canopy,light,16);
  for (const list of [body,lamps]) { list.forEach(g=>g.dispose()); list.length=0; }
  chutes.frustumCulled=chutes.matrixAutoUpdate=false; chutes.count=0; scene.add(chutes); owned.push(canopy,chutes);
  const pose=new T.Matrix4(), swing=new T.Matrix4(), at=new T.Vector3(), grow=new T.Vector3(), turn=new T.Quaternion(), up=new T.Vector3(0,1,0);
  function parachutes(people,dt,time) {
    let n=0;
    for (const o of people) {
      o.unfold=clamp((o.unfold??0)+(o.chute && o.alive?dt*5:-dt*7),0,1);
      if (!o.unfold || n>15) continue;
      const k=o.unfold*(2-o.unfold);
      chutes.setMatrixAt(n++,pose.compose(at.set(o.x,o.y,o.z),turn.setFromAxisAngle(up,o.yaw+time*.7),grow.set(k,.9+k*.1+Math.sin(time*31)*.02,k)));
    }
    chutes.count=n; chutes.visible=n>0;
    if (n) chutes.instanceMatrix.needsUpdate=true;
  }
  // The cache owns the GLB, its textures and geometry. Each theatre owns only
  // its transforms and effects. Preserve the decoder's quantisation transform
  // *inside* the pivot so that rotations stay centred on the physical axle.
  const diode=dress(new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,color:new T.Color(4,4,4)}),lampShader,lampKey);
  const plume=dress(new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,color:new T.Color(4,2,1),
    transparent:true,opacity:.68,blending:T.AdditiveBlending,depthWrite:false}),lampShader,lampKey);
  owned.push(diode,plume);
  if (vehicles) fitArt(vehicles);
  for (const art of [vehicles,quadra,bike]) if (art) fitHull(art);
  // Each theatre wears its own copy of the paint, bound to the sky of its own map. The textures stay shared.
  const coats=new Map();
  // The Quadra and the bike came later, each with a file of its own. Their parts are named after them.
  const find=name=>(name.startsWith("quadra")?quadra:name.startsWith("bike")?bike:vehicles)?.getObjectByName(name);
  function coat(m,shine) {
    if (!m.isMeshStandardMaterial) return m;
    let own=coats.get(m);
    if (!own) {
      coats.set(m,own=m.clone());
      dress(own,hullShader,hullKey); // A clone drops its hooks: clone first.
      if (environment) { own.envMap=environment; own.envMapIntensity=shine; }
      own.needsUpdate=true;
    }
    return own;
  }
  function mount(parent,name,x=0,y=0,z=0,material) {
    const joint=new T.Group(), art=find(name), mesh=art.clone(), shine=SHINE[name.startsWith("heli")?"heli":name.startsWith("bike")?"bike":"rover"];
    joint.position.set(x,y,z); mesh.position.sub(joint.position);
    mesh.traverse(o=>{
      if (!o.isMesh) return;
      if (material) o.material=material;
      else { o.receiveShadow=true; o.material=coat(o.material,shine); }
    });
    mesh.matrixAutoUpdate=false; mesh.updateMatrix();
    // Spin about the mast itself. It leans by half a degree, enough to make the tips of an eight-metre disc wobble.
    if (art.userData.mast) {
      const lean=new T.Quaternion().setFromUnitVectors(new T.Vector3(...(name.endsWith("tail")?[1,0,0]:[0,1,0])),new T.Vector3(...art.userData.mast).normalize());
      const mast=new T.Group(); mast.position.copy(joint.position); mast.quaternion.copy(lean); parent.add(mast); parent=mast;
      joint.position.set(0,0,0); mesh.matrix.premultiply(new T.Matrix4().makeRotationFromQuaternion(lean.invert()));
    }
    joint.add(mesh); parent.add(joint);
    return joint;
  }
  const pivotBox=new T.Box3(), mid=new T.Vector3();
  function pivotOf(name,dx,dy,dz) {
    const obj=find(name);
    if (!obj) return [dx,dy,dz];
    if (obj.userData.hub) return obj.userData.hub;
    pivotBox.setFromObject(obj);
    if (pivotBox.isEmpty()) return [dx,dy,dz];
    pivotBox.getCenter(mid);
    return [mid.x,mid.y,mid.z];
  }

  // Offline hulls use swept, rounded cross sections, with the same animated
  // joints as the streamed model. All stationary surfaces share one draw.
  function fairing(color,sections) {
    const g=new T.CylinderGeometry(1,1,1,16,sections.length-1,true),p=g.attributes.position;
    for (let i=0;i<p.count;i++) {
      const [z,w,b,h]=sections[Math.floor(i/17)], angle=(i%17)*Math.PI/8;
      const curve=x=>Math.sign(x)*Math.pow(Math.abs(x),.59);
      p.setXYZ(i,w*curve(Math.sin(angle)),b+h*curve(Math.cos(angle)),z);
    }
    g.computeVertexNormals(); part(g,color,0,0,0);
  }
  function fallback(root,air,muscle) {
    const half=Math.PI/2,wheels=[],trim=muscle?bronze:steel;
    arches=air?[]:[-1,1].flatMap(s=>[-1.27,1.27].map(z=>({x:s*.895,y:.435,z,r:.435})));
    if (air) {
      fairing(plate,[[-2.68,.04,.91,.05],[-2.26,.69,1,.52],[-1,.97,1.14,.79],[.67,.98,1.24,.91],[1.89,.55,1.4,.5],[4.81,.1,1.98,.149]]);
      fairing(glass,[[-2.53,.29,1.12,.11],[-2,.81,1.43,.49],[-1,.96,1.6,.61],[-.3,.87,1.66,.57]]);
      tube(steel,0,2.46,0,.12,.74);
      part(new T.TorusGeometry(.51,.095,8,32),steel,0,2.216,4.721,0,half);
      for (const s of [-1,1]) {
        tube(black,s*1.1,.076,0,.076,3.55,half);
        for(const z of [-1,1]) tube(steel,s*.927,.435,z,.06,.814,0,s*.46);
        tube(plate,s*1.499,1.693,.4,.503,2.21,half);
        part(new T.TorusGeometry(.432,.075,8,24),steel,s*1.499,1.693,-.7);
        for(const z of [-.714,1.509]) tube(cyan,s*1.499,1.693,z,.269,.025,half);
      }
    } else {
      fairing(plate,[[-2.12,.06,.569,.02],[-2.03,.87,.574,.28],[-1.61,1.008,.635,.36],[-.82,.955,.665,.4],[.75,.969,.69,.42],[1.69,1.012,.694,.39],[2.04,.93,.688,.339],[2.09,.1,.64,.04]]);
      fairing(glass,[[-1.2,.8,.99,.018],[-.28,.777,1.255,.282],[.57,.754,1.279,.297],[1.75,.838,1.044,.023]]);
      fairing(black,[[-.33,.56,1.477,.018],[-.08,.68,1.53,.043],[.62,.63,1.529,.05],[.86,.52,1.462,.017]]);
      tube(cyan,0,1.598,.11,.038,1,0,half);
      tube(red,0,.91,2.067,.024,1.68,0,half);
      for(const s of [-1,1]) {
        tube(white,s*.56,.72,-2.072,.028,.624,0,half);
        tube(black,s*.771,1.275,.093,.044,.497,0,s*.337);
        for(const z of [-1.27,1.27]) part(new T.TorusGeometry(.459,.069,6,24,Math.PI),trim,s*.975,.436,z,0,half);
        if (muscle) box(bronze,s*1.0,.44,0,.05,.13,1.62);
      }
    }
    const shell=bake(root);
    let main,tail,flare,jets;
    if (air) {
      for (const size of [1,.097]) {
        for(let k=0;k<2;k++) box(black,0,0,0,9*size,.06,.189,0,k*half);
        if (size===1) main=bake(shell,0,2.831,0,true);
        else { tail=bake(shell,0,2.216,4.721,true); tail.rotation.z=half; }
      }
      for(const s of [-1,1]) tube(s<0?red:cyan,s*1.976,1.693,0,.065,.23,half);
      flare=bake(shell);
    } else for(const s of [-1,1]) for(const z of [-1.27,1.27]) {
      tube(black,0,0,0,.435,.322,0,half);
      tube(steel,s*.163,0,0,.292,.017,0,half);
      tube(black,s*.176,0,0,.257,.015,0,half);
      tube(gold,s*.191,0,0,.081,.022,0,half);
      for(let i=0;i<5;i++) box(steel,s*.19,0,0,.022,.56,.028,i*Math.PI/5);
      wheels.push(bake(root,s*.895,.435,z,true));
    }
    for(const s of [-1,1]) part(new T.CylinderGeometry(.008,air?.21:.1,1,12),cyan,s*(air?1.499:.655),0,.5,half);
    if(air) jets=bake(shell,0,1.693,1.51);
    else flare=bake(shell,0,.491,2.12);
    return {shell,wheels,main,tail,flare,jets};
  }
  function streamed(root,air) {
    const shell=new T.Group(),wheels=[];
    root.add(shell);
    const bodyObj=vehicles.getObjectByName(air?"heli_body":"rover_body");
    const richArt=!vehicles.getObjectByName("rover_body")?.isMesh;
    mount(shell,air?"heli_body":"rover_body");
    if(air) {
      const mp=pivotOf("heli_rotor_main",0,2.831,0);
      const tp=pivotOf("heli_rotor_tail",0,2.216,4.721);
      const jp=pivotOf("heli_jets",0,1.693,1.51);
      const flare=richArt?new T.Group():mount(shell,"heli_lights",0,0,0,diode);
      if (richArt) shell.add(flare);
      return {shell,wheels,
        main:mount(shell,"heli_rotor_main",...mp),
        tail:mount(shell,"heli_rotor_tail",...tp),
        flare,
        jets:mount(shell,"heli_jets",...jp,plume)};
    }
    if (!richArt) mount(shell,"rover_lights",0,0,0,diode);
    const rim=vehicles.getObjectByName("rover_wheel_fr");
    const np=pivotOf("rover_nitro",0,.491,2.12);
    if (rim?.isMesh) {
      // Single-mesh wheel fast path: share one InstancedMesh across all four axles.
      const tyres=new T.InstancedMesh(rim.geometry,coat(rim.material,SHINE.rover),4);
      tyres.instanceMatrix.setUsage(T.DynamicDrawUsage); tyres.receiveShadow=true;
      tyres.boundingSphere=new T.Sphere(new T.Vector3(0,.45,0),2.5);
      tyres.matrixAutoUpdate=false; root.add(tyres); owned.push(tyres);
      for(const s of [-1,1]) for(const z of [-1.27,1.27]) {
        const name="rover_wheel_"+(z<0?"f":"r")+(s<0?"l":"r");
        const wheel=new T.Object3D();
        wheel.position.set(s*.895,.435,z); wheel.baseY=.435; wheel.name=name;
        wheel.bind=new T.Matrix4().makeTranslation(-s*.895,-.435,-z).multiply(vehicles.getObjectByName(name).matrix);
        wheels.push(wheel);
      }
      return {shell,wheels,tyres,flare:mount(shell,"rover_nitro",...np,plume)};
    }
    // Multi-material artist wheel path (e.g. Lamborghini Terzo Millennio turbine wheels).
    return {shell,wheels:axles(root,"rover"),flare:mount(shell,"rover_nitro",...np,plume)};
  }
  /** Mounts each wheel at its exact hub, so that tyre and rim turn as one and sit flush in the arch. */
  function axles(root,car) {
    return CORNERS.map(c=>{
      const name=car+"_wheel_"+c, [wx,wy,wz]=pivotOf(name,name.endsWith("l")?-.895:.895,.32,name.includes("_f")?-1.27:1.27);
      const wheel=mount(root,name,wx,wy,wz);
      wheel.baseY=wy; wheel.name=name;
      return wheel;
    });
  }
  // The body and tyres share one atlas. At the spawn pose they can be drawn together.
  function parkedCar(root,joints,name) {
    const parts=joints.map(j=>j.children[0]), paint=parts[0].material;
    if (!parts.every(o=>o.isMesh && o.material===paint && !o.children.length)) return;
    const geometry=mergeGeometries(parts.map((part,i)=>{
      // Each part has its own quantization scale. Decode before applying the hub transform.
      const g=new T.BufferGeometry().setIndex(part.geometry.index);
      for (const [name,a] of Object.entries(part.geometry.attributes)) {
        const values=new Float32Array(a.count*a.itemSize);
        for (let j=0,k=0;j<a.count;j++) for (let c=0;c<a.itemSize;c++) values[k++]=a.getComponent(j,c);
        g.setAttribute(name,new T.BufferAttribute(values,a.itemSize));
      }
      joints[i].updateMatrix();
      return g.applyMatrix4(new T.Matrix4().multiplyMatrices(joints[i].matrix,part.matrix));
    }));
    if (!geometry) return;
    const parked=new T.Mesh(geometry,paint);
    parked.name=name; parked.receiveShadow=true; parked.visible=false;
    root.add(parked); owned.push(geometry);
    return parked;
  }
  function muscle(root) {
    const shell=new T.Group();
    root.add(shell);
    const body=mount(shell,"quadra_body"), wheels=axles(root,"quadra");
    return {shell,body,wheels,parked:parkedCar(root,[body,...wheels],"quadra_parked"),flare:mount(shell,"quadra_nitro",...pivotOf("quadra_nitro",0,.515,2.27),plume)};
  }
  /** An arm, a leg or a trunk between two points. */
  function limb(color,a,b,r) {
    const from=new T.Vector3(...a), way=new T.Vector3(...b).sub(from), length=way.length();
    const g=new T.CapsuleGeometry(r,length,3,8).applyQuaternion(new T.Quaternion().setFromUnitVectors(up,way.divideScalar(length)));
    part(g,color,...from.addScaledVector(way,length/2).toArray());
  }
  // Whoever sits inside a car is out of sight. On the bike an empty saddle at full speed would show, so each seat has a
  // figure in a dark suit and a lit helmet: the rider down behind the screen, the passenger upright with arms around them.
  function figure(parent,hip,neck,head,elbow,hand,knee,foot) {
    limb(suit,hip,neck,.155); limb(steel,[0,hip[1]+.12,hip[2]+.09],[0,neck[1]-.08,neck[2]+.13],.085);
    part(new T.SphereGeometry(.142,14,10),black,...head);
    part(new T.SphereGeometry(.146,12,5,Math.PI+.5,Math.PI-1,1.15,.62),cyan,...head);
    for (const s of [-1,1]) {
      const at=p=>[p[0]*s,p[1],p[2]], shoulder=[.19*s,neck[1]-.03,neck[2]+.02];
      limb(suit,shoulder,at(elbow),.058); limb(suit,at(elbow),at(hand),.048); part(new T.SphereGeometry(.058,8,6),black,...at(hand));
      limb(suit,[.1*s,hip[1],hip[2]],at(knee),.085); limb(suit,at(knee),at(foot),.062);
      box(black,foot[0]*s,foot[1]-.05,foot[2]-.05,.1,.09,.27);
    }
    return bake(parent);
  }
  const riders=shell=>[
    figure(shell,[0,.83,.23],[0,1.2,-.06],[0,1.4,-.17],[.33,.98,-.06],[.3,.85,-.2],[.25,.74,-.12],[.23,.33,.19]),
    figure(shell,[0,.94,.53],[0,1.36,.4],[0,1.58,.34],[.3,1.12,.27],[.12,1,.02],[.28,.86,.19],[.25,.42,.44])];
  // Everything hangs from the shell, which leans about the line the tyres stand on. So the whole bike tips over as one.
  function cycle(root) {
    if (!bike) return hull(root);
    const shell=new T.Group();
    root.add(shell);
    const body=mount(shell,"bike_body"), wheels=HUBS.map(([name,y,z])=>{
      const at=pivotOf(name,0,y,z), wheel=mount(shell,name,...at);
      wheel.baseY=at[1]; wheel.name=name;
      return wheel;
    });
    return {shell,body,wheels,parked:parkedCar(shell,[body,...wheels],"bike_parked"),flare:mount(shell,"bike_nitro",...pivotOf("bike_nitro",0,PIPES[1],PIPES[2]),plume),riders:riders(shell)};
  }
  /** The bike without its file: the same outline and stance, out of a handful of shapes. */
  function hull(root) {
    const half=Math.PI/2, [side,low,end]=PIPES;
    arches=HUBS.map(([,y,z])=>({x:0,y,z,r:y}));
    fairing(crimson,[[-1.03,.05,.75,.02],[-.8,.24,.76,.12],[-.5,.42,.68,.31],[-.2,.36,.66,.33],[.06,.17,.73,.17],[.12,.05,.74,.08]]);
    fairing(glass,[[-.68,.1,.89,.015],[-.4,.19,.94,.1],[-.26,.15,.95,.09]]);
    box(black,0,.42,-.02,.3,.36,.62); box(black,0,.72,.34,.23,.1,.52,.12); box(steel,0,.88,.68,.2,.05,.24,-.35);
    tube(black,0,.84,-.2,.02,.66,0,half);
    for (const s of [-1,1]) {
      box(steel,s*.2,.52,-.72,.045,.46,.07,-.55); box(steel,s*.2,.35,.52,.05,.09,.58,.12);
      tube(steel,s*side,low,end-.13,.036,.26,half);
      box(white,s*.2,.77,-.86,.13,.035,.05,0,-s*.5);
    }
    tube(red,0,.91,.8,.018,.24,0,half);
    const shell=bake(root);
    const wheels=HUBS.map(([name,y,z])=>{
      part(new T.TorusGeometry(y-.075,.075,8,28),black,0,0,0,0,half); part(new T.TorusGeometry(y-.13,.05,6,28),steel,0,0,0,0,half);
      for (const s of [-1,1]) part(new T.TorusGeometry(y-.12,.011,5,28),cyan,s*.066,0,0,0,half);
      for (let i=0;i<3;i++) box(steel,0,0,0,.05,(y-.13)*2,.03,i*Math.PI/3);
      const wheel=bake(shell,0,y,z,true);
      wheel.baseY=y; wheel.name=name;
      return wheel;
    });
    for (const s of [-1,1]) part(new T.CylinderGeometry(.005,.045,.6,10),cyan,s*side,0,.3,half);
    return {shell,wheels,flare:bake(shell,0,low,end),riders:riders(shell)};
  }
  function build({air,style}) {
    const own=style==="quadra" && !!quadra, slim=style==="bike";
    const root=new T.Group(),half=Math.PI/2;
    scene.add(root);
    const {shell,body,parked,wheels,tyres,main,tail,flare,jets,riders}=slim?cycle(root):own?muscle(root):vehicles?streamed(root,air):fallback(root,air,style==="quadra");
    let shadow,wash;
    if (!air) {
      // Feathered contact shadow on the plane through the wheel hubs.
      const patches=[slim?[0,0,.42,1.3]:[0,0,1.81,2.81],...wheels.map(w=>[w.position.x,-w.position.z,...(slim?[.2,.34]:[.41,.59])])].map(([x,y,w,h])=>{
        const circle=new T.CircleGeometry(1,24).scale(w,h,1).translate(x,y,0);
        const colors=new Float32Array(circle.attributes.position.count*4);
        colors[3]=.94;
        return circle.setAttribute("color",new T.BufferAttribute(colors,4));
      });
      const g=mergeGeometries(patches);
      for(const circle of patches) circle.dispose();
      shadow=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
      shadow.position.y=.035;
      root.add(shadow); owned.push(g,shadow.material);
    }
    if (air) {
      const g=new T.RingGeometry(.35,1,40,3), p=g.attributes.position, colors=new Float32Array(p.count*4);
      for (let i=0;i<p.count;i++) {
        const u=(Math.hypot(p.getX(i),p.getY(i))-.35)/.65;
        colors.set([.74,.64,.5,Math.sin(Math.PI*clamp(u,0,1))],i*4);
      }
      g.setAttribute("color",new T.BufferAttribute(colors,4));
      wash=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0,depthWrite:false}));
      wash.rotation.x=-half; wash.visible=false; movable(wash); commit(wash); scene.add(wash); owned.push(g,wash.material);
    }
    const alarm=new T.Mesh(new T.CapsuleGeometry(.048,1.02,3,10).rotateZ(half),new T.MeshBasicMaterial({color:0}));
    alarm.position.set(0,air?2.294:1.668,air?-1.1:.096); alarm.visible=false; shell.add(alarm); owned.push(alarm.geometry,alarm.material);
    // The artists' hulls sit lower than the first ones: seat the alarm on the roof and let a hit smoke from the engine deck.
    const low=own || vehicles && !vehicles.getObjectByName("rover_body")?.isMesh, deck=own?1.05:low?(air?1.25:.8):1.8;
    if (low) { alarm.position.y=own?1.17:air?1.24:.94; alarm.scale.x=.52; if (air) jets.position.y-=.2; }
    if (slim) { alarm.position.set(0,1.05,-.37); alarm.scale.x=.24; }
    pin(root);
    // The Terzo's offline wheels are instances, not children: they compose the same way.
    for (const o of [root,shell,main,tail,flare,jets,shadow,...wheels]) if (o) movable(o);
    // `ground` is the road under each wheel, or under the Hind, as last asked at the pose in `at`.
    return {root,shell,lenses:beams.fit(air,style,low),body,parked,main,tail,wheels,tyres,flare,shadow,jets,wash,alarm,riders,slim,deck:slim?.75:deck,lock:slim?.22:low?.42:.55,at:new Float64Array(4).fill(NaN),ground:new Float64Array(4),moved:0,beamsAt:-1,rise:0,slope:0,x:NaN,y:0,z:0,yaw:0,climb:0,slip:0,rate:0,steer:0,power:0,rpm:.6,near:false,smoke:0,spark:0,dust:0};
  }
  // Online only the pose is sent, so measure how the hull climbs, slips and turns from the pose itself.
  function measure(m,v,dt) {
    const x=v.x-m.x, y=v.y-m.y, z=v.z-m.z, turn=v.yaw-m.yaw, jump=!(x*x+y*y+z*z<64);
    m.x=v.x; m.y=v.y; m.z=v.z; m.yaw=v.yaw;
    if (jump) { m.climb=m.slip=m.rate=m.steer=0; return; }
    if (!(dt>0)) return;
    const k=1-Math.exp(-dt*9);
    m.climb+=(y/dt-m.climb)*k;
    m.slip+=((x*Math.cos(v.yaw)-z*Math.sin(v.yaw))/dt-m.slip)*k;
    m.rate+=(Math.atan2(Math.sin(turn),Math.cos(turn))/dt-m.rate)*k;
    // Smoothing never quite arrives, and would keep a stopped hull "moving" by amounts nobody can see.
    if (Math.abs(m.climb)<1e-9) m.climb=0;
    if (Math.abs(m.slip)<1e-9) m.slip=0;
    if (Math.abs(m.rate)<1e-9) m.rate=0;
  }
  /** Emits `rate` puffs a second whatever the frame rate, at most one a frame. */
  function every(m,key,rate,dt) {
    m[key]=rate?Math.min(1.5,m[key]+rate*dt):0;
    if (m[key]<1) return false;
    m[key]--; return true;
  }
  // Nose down into speed, bank into the turn and lean with the sideways drift.
  const lean=(x,to,k)=>Math.abs(to-x)<1e-9?to:x+(to-x)*k;
  // The hull steps aside before the lens would look through its roof, and comes back only with room to spare.
  const SHORT={rover:2.6,heli:5.3,bike:1.7}, SPARE=.4;
  function hidden(m,v,p,boom) {
    if (!p?.ride || p.ride!==v && p.ride.id!==v.id) return m.near=false;
    m.near=boom<(v.air?SHORT.heli:v.style==="bike"?SHORT.bike:SHORT.rover)+(m.near?SPARE:0);
    return !!p.seat || m.near;
  }
  // One-draw parking: the merged mesh stands in while nothing has moved, and the joints take over in the frame it does.
  function batch(m,flat) {
    if (!m.parked || m.parked.visible===flat) return;
    m.parked.visible=flat; m.body.visible=!flat;
    for (const w of m.wheels) w.visible=!flat;
  }
  const settle=(x,to,k)=>Math.abs(to-x)<1e-4?to:x+(to-x)*k;
  /** Whether the pose differs from the one the ground was last asked at. The map never moves. */
  function travelled(m,v) {
    const at=m.at;
    if (at[0]===v.x && at[1]===v.y && at[2]===v.z && at[3]===v.yaw) return false;
    at[0]=v.x; at[1]=v.y; at[2]=v.z; at[3]=v.yaw; return true;
  }
  /** Stands the bike on its two wheels, along whatever slope lies under them, and leans it as far as the pose says. */
  function balance(m,v,dt) {
    const {shell,wheels:[front,rear]}=m, s=Math.sin(v.yaw), c=Math.cos(v.yaw), a=front.position.z, b=rear.position.z, k=dt>0?1-Math.exp(-dt*20):0;
    if (travelled(m,v)) for (let i=0;i<2;i++) {
      const z=m.wheels[i].position.z;
      m.ground[i]=collision.ground(v.x+z*s,v.y,v.z+z*c,.1,.5,false);
    }
    const f=Math.max(-front.baseY,m.ground[0]-v.y), r=Math.max(-rear.baseY,m.ground[1]-v.y);
    m.rise=settle(m.rise,(f*b-r*a)/(b-a),k); m.slope=settle(m.slope,Math.atan2(f-r,b-a),k);
    shell.position.y=m.rise+SHOULDER*Math.abs(Math.sin(v.roll));
    const pose=shell.rotation;
    if (pose.x!==m.slope || pose.y!==0 || pose.z!==v.roll) pose.set(m.slope,0,v.roll);
    const angle=Math.abs(v.speed)>.6?clamp(Math.atan((b-a)*m.rate/v.speed)*1.5,-m.lock,m.lock):0;
    m.steer+=(angle-m.steer)*(1-Math.exp(-dt*12));
    if (Math.abs(angle-m.steer)<1e-9) m.steer=angle;
    for (const w of m.wheels) { const spin=v.speed*dt/w.baseY; if (spin) w.rotation.x-=spin; }
    if (front.rotation.order!=="YXZ") front.rotation.order="YXZ";
    if (front.rotation.y!==m.steer) front.rotation.y=m.steer;
    batch(m,!v.roll && !v.speed && !m.rise && !m.slope && !m.steer && !front.rotation.x && !rear.rotation.x);
    for (let i=0;i<m.riders.length;i++) m.riders[i].visible=v.seats?.[i]!=null;
    const tip=-Math.PI/2+m.slope;
    m.shadow.position.y=.035+m.rise; if (m.shadow.rotation.x!==tip) m.shadow.rotation.x=tip;
    if (commit(shell)) m.moved++;
    commit(front); commit(rear); commit(m.shadow);
  }
  function burn(m,v,ease,time) {
    m.power+=((v.boost?1:0)-m.power)*ease;
    m.flare.visible=m.power>.04; m.flare.scale.set(1,1,Math.max(.01,m.power*(1+Math.sin(time*49)*.22)));
    commit(m.flare);
  }
  function occupied(id) { return id!=null; }
  function still(w) { return w.position.y===w.baseY && w.rotation.x===0; }
  const nobody=[];
  function update(list,p,dt,time,boom,people=nobody) {
    beams.mesh.count=0;
    parachutes(people,dt,time);
    for (let i=0;i<list.length;i++) {
      const v=list[i], m=models[i]??=build(v), ease=1-Math.exp(-dt*8);
      const {root,shell,main,tail,flare,wheels,jets,wash,alarm}=m, hurt=wounds(v);
      measure(m,v,dt);
      // A door gunner can pan freely without seeing the inside of the shell.
      root.visible=!hidden(m,v,p,boom) && v.hp>0;
      const lit=tier!=="low" && root.visible && (night || Math.abs(v.speed)>.01 || v.seats?.some(occupied));
      root.position.set(v.x,v.y,v.z); if (root.rotation.y!==v.yaw) root.rotation.y=v.yaw;
      if (commit(root)) m.moved++;
      if (main) {
        const bend=dt>0?1-Math.exp(-dt*7):0, aloft=v.y>v.padY+.1, on=v.hp>0 && (v.team!=null || aloft);
        const pose=shell.rotation, nose=lean(pose.x,v.pitch*1.25+clamp(m.climb,-8,8)*.007,bend), bank=lean(pose.z,v.roll-clamp(m.slip,-6,6)*.022,bend);
        if (pose.x!==nose || pose.y!==0 || pose.z!==bank) pose.set(nose,0,bank);
        if (commit(shell)) m.moved++;
        m.rpm+=((on?29:.6)-m.rpm)*(1-Math.exp(-dt*3));
        main.rotation.y+=dt*m.rpm; tail.rotation.x+=dt*m.rpm*3;
        flare.visible=time%1<.16;
        m.power+=((on?clamp(.22+Math.abs(v.speed)/23*.5+Math.max(0,m.climb)/8*.6,0,1.25):0)-m.power)*ease;
        jets.visible=m.power>.04; jets.scale.set(1,1,Math.max(.01,m.power*(1+Math.sin(time*43)*.12)));
        commit(main); commit(tail); commit(jets);
        if (travelled(m,v)) m.ground[0]=collision.ground(v.x,v.y+.2,v.z,.1,.05,false);
        const floor=m.ground[0], near=on?clamp(1-(v.y-floor)/WASH,0,1):0, wave=time*1.3%1;
        if (lit && v.y>floor+.1) beams.mount(m,time,Number.isFinite(floor)?floor:0);
        wash.visible=near>0;
        if (near) {
          wash.position.set(v.x,floor+.07,v.z); wash.scale.setScalar(2.6+wave*4.4); wash.material.opacity=near*(1-wave)*.42;
          commit(wash);
          if (every(m,"dust",26*near,dt)) { const a=Math.random()*Math.PI*2; fx.dust(v.x+Math.cos(a)*4.2,floor,v.z+Math.sin(a)*4.2,1,.5+near*.5); }
        }
      } else if (m.slim) {
        balance(m,v,dt); burn(m,v,ease,time);
      } else {
        const pose=shell.rotation;
        if (pose.x!==v.pitch || pose.y!==0 || pose.z!==v.roll) pose.set(v.pitch,0,v.roll);
        if (commit(shell)) m.moved++;
        const s=Math.sin(v.yaw),c=Math.cos(v.yaw), fresh=travelled(m,v);
        // The bicycle model: the angle the front wheels need for this turn at this speed.
        const angle=Math.abs(v.speed)>.6?clamp(Math.atan(2.54*m.rate/v.speed)*1.5,-m.lock,m.lock):0;
        m.steer+=(angle-m.steer)*(1-Math.exp(-dt*12));
        if (Math.abs(angle-m.steer)<1e-9) m.steer=angle;
        let rise=0,bank=0;
        for (let k=0;k<wheels.length;k++) {
          const wheel=wheels[k], {x,z}=wheel.position, radius=wheel.baseY??.435;
          if (fresh) m.ground[k]=collision.ground(v.x+x*c+z*s,v.y,v.z+z*c-x*s,.12,.5,false);
          const offset=Math.max(-radius,m.ground[k]-v.y), spin=v.speed*dt/radius;
          wheel.position.y=radius+offset;
          if (spin) wheel.rotation.x-=spin;
          if (z<0) {
            if (wheel.rotation.order!=="YXZ") wheel.rotation.order="YXZ";
            if (wheel.rotation.y!==m.steer) wheel.rotation.y=m.steer;
          }
          if (commit(wheel) && m.tyres) {
            m.tyres.setMatrixAt(k,swing.multiplyMatrices(wheel.matrix,wheel.bind));
            m.tyres.instanceMatrix.needsUpdate=true;
          }
          rise-=offset/z/4; bank+=offset/x/4;
        }
        if (m.parked) batch(m,!v.pitch && !v.roll && !v.speed && !m.steer &&
          wheels.every(still));
        const tip=-Math.PI/2+rise, lie=m.shadow.rotation;
        if (lie.x!==tip || lie.y!==0 || lie.z!==bank || lie.order!=="ZXY") lie.set(tip,0,bank,"ZXY");
        commit(m.shadow);
        burn(m,v,ease,time);
      }
      if (lit && !main) beams.mount(m,time);
      if (every(m,"smoke",hurt && 4+hurt*4,dt)) fx.engine(v.x,v.y+m.deck,v.z);
      if (every(m,"spark",hurt>1 && 5,dt)) fx.clink(v.x+(Math.random()-.5)*1.4,v.y+m.deck-.3,v.z+(Math.random()-.5)*1.4,0,1,0,.6);
      alarm.visible=hurt>1;
      if (hurt>1) alarm.material.color.setRGB(.4+4.8*(.5+.5*Math.sin(time*9)),.02,.01);
    }
    beams.finish();
  }
  function dispose() {
    beams.dispose();
    pad?.removeFromParent();
    scene.remove(chutes);
    models.forEach(m=>{ scene.remove(m.root); if (m.wash) scene.remove(m.wash); });
    // The cached art must not keep the sky of a map that is gone.
    for (const m of coats.values()) { m.envMap=null; m.dispose(); }
    coats.clear();
    for (const item of [...owned,metal,light]) item.dispose();
  }
  return {update,dispose,models,chutes,coats,beams:beams.mesh,setTier(next) {
    tier=next;
    if (tier==="low") beams.mesh.visible=false;
  }};
}
