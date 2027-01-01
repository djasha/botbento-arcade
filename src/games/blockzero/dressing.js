// The perimeter is outside the movement bounds. Inside, decorations follow the
// authored collision surfaces. These meshes never decide a competitive hit.
import * as THREE from "three";
import { flies, pads } from "./vehicles.js";
import { mapLight } from "./flags.js";

function site(add) {
  const rust = 0xe3a16c, sand = 0xffce96;
  for (let j=0;j<19;j++) {
    const theta = j*Math.PI*2/19, r = 60+8*Math.sin(1.73*j);
    const h = 9+4*Math.cos(2*j);
    add(j%3 ? "cliff_ledge" : "cliff_wall", Math.sin(theta)*r, -2, Math.cos(theta)*r,
      theta+Math.PI, [24,h,10], j%2 ? rust : sand);
    if (j%2) add("cliff_boulders",Math.sin(theta)*(r-9),-1,Math.cos(theta)*(r-9),theta,[15,6,9],sand);
  }
  for (const s of [-1,1]) {
    for (let i=0;i<9;i++) {
      const x = i*7.7-31, z=s*(21.6+Math.cos(i*2.7));
      add("rock_blocks",x,-.32,z,1.4*i,[5,2.15,3],sand);
      if(i%3===0) add("palm_date",x+.6,-.15,z+s,1.2*i,9.4+Math.cos(i)*1.7);
      else add("desert_trees",x,-.31,z,.94*i,4.6+1.4*Math.sin(i));
      add("shrub",x-1,.3,z-s*1.6,i,1.55);
    }
    for (const x of [-34.8,35.6]) {
      add("power_poles",x,0,11.5*s,Math.PI*.5,8.7);
      add("palm_date",x,0,-3.4*s,s,10.4);
      add("desert_trees",x,-.5,4*s,.7,6.5);
    }
    for (const x of [-6,5.8,17]) add("apartments_facade",x,2.85,31*s,s>0?Math.PI:0,[4.4,2.7,.52]);
    add("window_shutter",s*25.16,3.74,s*3.71,s*Math.PI/2,[1.45,1.68,.12]);
    add("gutter",s*13.77,0,s*6.92,0,[.17,5.9,.17]);
    add("palm_date",s*37.4,-.08,-s*8,s*.85,8.7);
  }
  // Only swap the cab. The rear doors, ramp and interior use the baked
  // geometry so both approaches to the hold still match the collision map.
  const truck=100*Math.PI/180, bus=-82*Math.PI/180;
  add("kamaz_cab",3.5+Math.cos(truck)*2.92,0,5.4-Math.sin(truck)*2.92,truck+Math.PI/2,[2.94,3.02,2.31],new THREE.Color(1.25,1.62,2.1));
  add("sedan",-5.6,0,-14.4,.35,[2.06,1.45,4.47]);
  for (const side of [-1,1]) {
    for (const u of [-3.3,-2.15]) {
      const v = side*1.31;
      add("tyre",3.5+u*Math.cos(truck)+v*Math.sin(truck),-.012,5.4-u*Math.sin(truck)+v*Math.cos(truck),truck,[1.15,1.15,.28]);
    }
    for (const x of [-3.4,2.38]) {
      const z=side*1.375;
      add("tyre",-1.9+x*Math.cos(bus)+z*Math.sin(bus),-.012,-4-x*Math.sin(bus)+z*Math.cos(bus),bus,[1.13,1.13,.26]);
    }
    for(let i=0;i<11;i++) {
      const x=i*6.1-31, z=(25+Math.cos(i*17)*2.4)*side;
      add(i%4?"rock_boulder":"cliff_boulders",x,-.71,z,i*3.71,[4+i%3,2.1+i%4*.48,3.8],sand);
      add("shrub",x+1.4,-.15,z-4.8*side,i,[2.21,.94,1.43],0xeacba2);
      if(i%4===0) add("palm_date",x-2,-.26,z+2.5*side,i*2,7+i*.43);
    }
    add("sandbags",side*19,-.1,side*25,side*.8,1.31);
    add("concrete_barrier",side*7,0,side*19.5,.12,[3.2,1.4,.62]);
  }
  add("generator",-22.9,.97,-6.52,-.1,.54);
  add("military_crate",-16.71,.41,2.16,1.62,.28);
  add("military_crate",17.27,.72,6.52,Math.PI,.3);
  add("military_crate",17.69,.39,.25,.15,.34);
  add("ammo_box",-16.64,.695,2.01,.48,.19);
  add("ammo_box",17.51,.73,.23,1.11,.21);
  add("generator",2.86,1.67,4.64,.16,.48);
  for(let j=0;j<3;j++) add("barrel",-8+j*.8,0,-19.17,.89*j,1.1);
  add("cargo_truck",13,0,-23.7,1.41,3.9);
  add("civil_vehicles",-15,0,24,-1.61,3.45);
  add("armored_van",-7.6,0,-22.7,.09,3.13);
  add("military_wagon",38,0,8,1.26,2.3);
  add("burned_cars",-40,-.1,-3.8,1.31,2);
  add("sandbags",6,.1,26,.28,1.32);
  // Practice weapons mounted on the unbroken sections of the interior walls.
  add("rifle_ar",-16.6,1.78,-6.81,1.57,[.08,.32,.88]);
  add("rifle_bullpup",-16.6,1.38,-6.81,1.57,[.07,.31,.82]);
  add("shotgun_pump",-16.6,.94,-6.81,1.57,[.074,.34,1.02]);
  add("bolt_rifle",22.4,1.6,6.81,0,[1.26,.21,.078]);
  add("service_pistol",22.4,1.19,6.8,0,[.34,.24,.06]);
}
function spiredistrict(add) {
  for (const s of [-1,1]) {
    const side=-s*Math.PI/2;
    for (const z of [-16,15]) {
      add("desert_trees",s*5.37,.52,z,s*.79,[5.1,7.9,4.6],0x92c37d);
      add("shrub",s*5.35,.6,z,Math.PI*.5,[3,.93,1.35],0x95ab68);
    }
    for (const z of [-20,-9,5,18]) add("street_lamp",s*6.25,.13,z,side,4.35);
    for (const z of [-18,18]) {
      add("door_shutter",s*9.58,.128,z,side,[3.07,2.39,.16]);
      add("apartments_facade",s*9.66,4.4,z+1.48,side,[1.98,2.65,.42]);
      add("window_shutter",s*9.54,4.45,z-1.48,side,[1.57,2.32,.27]);
      add("ac_unit",s*9.31,7.13,z+4.44,side,[1.22,.73,.58]);
    }
    for (let i=1;i<3;i++) add("fire_escape",s*8.31,3.8+i*3.24,0,side+Math.PI*(i%2),[4.49,4.17,.87],0x494344);
    add("passenger_cars",s*3.15,0,-s*26.4,.35,[4.4,1.4,1.96],0x66636a);
  }
}

function depot(add) {
  for (const s of [-1,1]) {
    const yaw=s>0?Math.PI:0;
    add("overhead_crane",0,7.8,21.5*s,yaw,[30,5.1,5.2]);
    add("container_rusted",13*s,0,13*s,yaw,[6,2.8,3.12]);
    add("container_rusted",-8*s,0,5*s,yaw,[8,2.8,3.12],s>0?0xffd5b4:0xc1e1f5);
    add("container_open",-5*s,5.65,20.53*s,yaw,[7.8,2.85,2.96]);
    add("forklift",5*s,5.65,20.53*s,Math.PI*.5+s*.12,2.63);
    for (const x of [-17,17]) {
      add("flood_light",x,9.76,16*s,yaw,.64);
      add("pipes",x,4.02,16*s,yaw,[.38,4.46,.38]);
    }
    for(let i=0;i<9;i++) {
      add("chainlink_fence",4*i-16,5.46,19.5*s,0,[4,1.5,.12]);
      if (i%2) add("factory_facade",4*i-16,1.2,19.09*s,yaw,[3,3.45,.27]);
    }
    for (const x of [-15.5,12.5]) {
      add("flood_light",x,5.6,19.17*s,yaw,1.05);
      add("duct_square",x,4.61,18.98*s,1.57,[.42,.51,5.7]);
      add("pipes",x-2.5,0,18.89*s,0,[.24,4.78,.24]);
      add("fire_escape",x,0,20.85*s,yaw,5.7);
    }
    add("container_rusted",s*21.4,0,0,1.57,[11.7,3.1,2.55]);
    add("container_open",s*21.4,3.1,0,1.57,[6.2,2.9,2.7]);
    add("forklift",s*21.45,3.05,s*4.6,s*.26,3.3);
    add("generator",s*14,5.6,s*19.65,yaw,1.34);
    add("concrete_barrier",s*22.8,3.07,s*5.1,1.57,1.18);
    for(let i=0;i<3;i++) add("barrel",s*21.4,3.06,-s*(4.2+i*.8),i*2,1.13);
  }
}
function roof(add) {
  for (const s of [-1,1]) {
    for(const z of [-1,1]) {
      add("ac_unit",s*16.3,6.05,z*1.5,z>0?0:Math.PI,1.45);
      add("security_camera",s*7.25,5.18,z*2.66,z>0?.17:3.32,.39);
      add("security_light",s*13,5.13,z*2.46,z>0?0:Math.PI,.45);
      add("utility_box",s*19.6,6.05,z*.83,1.57*s,1.25);
      for(let j=0;j<3;j++) add("duct_round",s*(9.3+j*2.77),6.03,z*1.37,Math.PI*.5,[.62,.62,2.78]);
      for (const x of [10,19,14,4]) {
        const at=z*({10:11,19:15,14:5,4:17}[x]);
        add("pipes",s*(x+.42),.05,at+1.04*z,0,[.15,1.66,.15]);
      }
    }
    add("duct_square",s*13.54,6.02,0,1.57,[1.19,.79,11.6]);
  }
}

// --- Surface finishes --------------------------------------------------------
// Procedural, so they need no texture unit. A prop has one of three finishes,
// and a batch that mixes them stores the number per vertex. See `mark`.
const PLAIN=0, LEAF=1, LANTERN=2;
const finishOf=key=>/^(palm_date|desert_trees|shrub)$/.test(key) ? LEAF : key==="street_lamp" ? LANTERN : PLAIN;

// The lantern panes and the lenses, as masks in normalized model space. They
// preserve dark metal brackets and hoods even on a heavily tinted atlas. The
// second entry finds the filament: 1 in the middle of the glass, 0 at its rim.
const bulbs={
  street_lamp:["smoothstep(.812,.83,lamp.y)*(1.-smoothstep(.891,.907,lamp.y))",
    "exp(-pow((lamp.y-.858)*31.,2.))*pow(facing,1.6)"],
  flood_light:["smoothstep(.76,.83,lamp.z)*(1.-smoothstep(.09,.137,abs(lamp.y-.48)))*(1.-smoothstep(.091,.134,abs(abs(lamp.x-.5)-.29)))",
    "1.-smoothstep(.012,.1,length(vec2(abs(lamp.x-.5)-.29,(lamp.y-.48)*.9)))"],
  security_light:["smoothstep(.46,.71,lamp.y)*smoothstep(.08,.44,diffuseColor.g)","pow(facing,3.)"],
};
// A white-hot #fff4d8 filament inside sodium glass, or an ice-white tube that
// turns cyan at its edge in the two cyberpunk arenas.
function hotCore(key,neon,power) {
  const [glass,core]=bulbs[key];
  const [rim,mid,hot]=neon ? ["vec3(.10,1.55,2.5)","vec3(1.5,4.3,5.4)","vec3(7.9,9.1,9.5)"]
    : ["vec3(2.5,.86,.16)","vec3(4.9,2.35,.68)","vec3(9.5,8.6,6.5)"];
  return `{
    float glass=${glass};
    if (glass>.001) {
      float facing=saturate(dot(normal,normalize(vViewPosition))), hotCore=saturate(${core});
      vec3 glow=mix(mix(${rim},${mid},smoothstep(0.,.42,hotCore)),${hot},smoothstep(.3,.95,hotCore));
      outgoingLight=mix(outgoingLight,outgoingLight*.35+glow*${power},glass);
    }
  }`;
}

const FINISH_PARS=`uniform vec3 uKeyDir,uKeyTint;
  float grit;
  float gritHash(vec3 p) {
    p=fract(p*.1031);p+=dot(p,p.zyx+31.32);
    return fract((p.x+p.y)*p.z);
  }
  float gritNoise(vec3 p) {
    vec3 i=floor(p),f=fract(p);f*=f*(3.-2.*f);
    vec2 e=vec2(0.,1.);
    return mix(
      mix(mix(gritHash(i),gritHash(i+e.yxx),f.x),mix(gritHash(i+e.xyx),gritHash(i+e.yyx),f.x),f.y),
      mix(mix(gritHash(i+e.xxy),gritHash(i+e.yxy),f.x),mix(gritHash(i+e.xyy),gritHash(i+e.yyy),f.x),f.y),f.z);
  }
`;
// Pillars 1 and 3. Hand-sized stains and millimetre grain vary the colour
// and the gloss. The grain fades out before it is smaller than a pixel.
const GRIT=`
  #include <roughnessmap_fragment>
  vec3 fixAt=cameraPosition-vViewPosition*mat3(viewMatrix);
  float fixStep=length(fwidth(fixAt));
  grit=(gritNoise(fixAt*5.3)-.5)*.6;
  float fineGrit=1.-smoothstep(.25,.9,fixStep*64.);
  if (fineGrit>0.) grit+=(gritNoise(fixAt*64.)-.5)*.8*fineGrit;
  roughnessFactor=clamp(roughnessFactor*(1.+.38*grit),.06,1.);
  diffuseColor.rgb*=1.+.17*grit;`;
// Shared by the finishes below: world-space vectors, and how much of the key
// light passes the shadow map at this pixel.
const FIX_LIGHT=`
  vec3 wn=normal*mat3(viewMatrix), wv=normalize(vViewPosition)*mat3(viewMatrix);
  float fixLit=1., fixHollow=1.;
  #if NUM_DIR_LIGHTS > 0
    fixLit=saturate(dot(directLight.color,vec3(1.))/max(dot(directionalLights[NUM_DIR_LIGHTS-1].color,vec3(1.)),1e-4));
  #endif
  #ifdef USE_AOMAP
    fixHollow=ambientOcclusion;
  #endif
  float fixEdge=pow(1.-saturate(dot(wn,wv)),4.);`;
// Pillar 6. Sun through a leaf comes out warm and olive. The trunk is opaque,
// so test the hue of the scan before the placement tints it.
const leaf=night=>`{
    #ifdef USE_MAP
      vec3 scan=sampledDiffuseColor.rgb;
    #else
      vec3 scan=diffuseColor.rgb;
    #endif
    float canopyMask=smoothstep(.004,.05,scan.g-.5*(scan.r+scan.b))*mix(.45,1.,fixHollow);
    float back=pow(clamp(dot(wv,-uKeyDir+wn*.4),0.,1.),3.)*canopyMask;
    vec3 pulp=sqrt(max(diffuseColor.rgb,vec3(0.)))*.5+diffuseColor.rgb*.5;
    ${night ? `
    outgoingLight+=pulp*vec3(.13,.29,.4)*back;
    outgoingLight+=vec3(.05,.13,.19)*fixEdge*canopyMask*smoothstep(-.2,.7,wn.y);` : `
    outgoingLight+=pulp*uKeyTint*vec3(.62,.66,.22)*back*(.5+.5*fixLit)*.8;
    outgoingLight+=uKeyTint*vec3(.10,.115,.045)*fixEdge*canopyMask*smoothstep(-.1,.6,dot(wn,uKeyDir));`}
  }`;
// Pillar 9. A narrow edge towards the key light, as far as the shadow map lets
// it, and a fainter one towards the sky. Bare metal takes it, masonry barely.
const rim=night=>`{
    float gloss=mix(.2,1.,metalnessFactor)*(1.-.45*roughnessFactor)*mix(.5,1.,fixHollow);
    vec3 warm=uKeyTint*smoothstep(-.05,.6,dot(wn,uKeyDir))*(.08+.92*fixLit);
    vec3 cool=${night ? "vec3(.15,.33,.52)" : "vec3(.12,.17,.24)"}*smoothstep(-.1,.8,wn.y);
    outgoingLight+=(warm*${night ? ".34" : ".62"}+cool)*fixEdge*gloss*(.3+.7*sqrt(max(diffuseColor.rgb,vec3(0.))));
  }`;
// Snow keeps the light that enters it and gives back the blue. Bare strata
// below the cap stay dark in every crack.
const SNOW=`{
    float powder=smoothstep(.16,.78,wn.y), cap=smoothstep(.45,.85,wn.y);
    float strata=gritNoise(fixAt*vec3(.9,3.4,.9))*.52+gritNoise(fixAt*vec3(4.1,12.,4.1))*.3+gritNoise(fixAt*vec3(17.,29.,17.))*.18;
    float crevice=mix(.36,1.,smoothstep(.27,.66,strata))*mix(.4,1.,fixHollow);
    float level=dot(outgoingLight,vec3(.3,.59,.11));
    vec3 cold=vec3(.50,.69,.91)*(.12+level);
    // Wind packs the surface into low ripples. They break up the flat top.
    float drift=gritNoise(fixAt*vec3(1.1,2.,1.7))*.62+gritNoise(fixAt*vec3(5.,7.,8.))*.38;
    float wrap=smoothstep(-.55,.9,dot(wn,uKeyDir));
    vec3 pack=vec3(.40,.545,.71)*mix(.62,1.1,drift)*mix(.62,1.08,wrap)+cold*.62;
    float back=pow(clamp(dot(wv,-uKeyDir+wn*.4),0.,1.),3.);
    // Thin lips and shaded hollows glow blue from the light inside the drift.
    pack+=vec3(.05,.17,.36)*cap*(back*1.1+.42*(1.-wrap)*mix(.4,1.,drift)+.5*fixEdge);
    // One crystal in a hundred faces the eye. The cells keep a constant size
    // on screen, so distant drifts sparkle without crawling.
    float cells=exp2(clamp(floor(-log2(max(fixStep,1e-5)*2.4)),2.,7.));
    vec3 cell=floor(fixAt*cells);
    float facet=gritHash(cell), turn=gritHash(cell+17.);
    float glint=smoothstep(.984,.997,facet)*pow(.5+.5*sin(turn*6.283+dot(wv,vec3(37.,53.,29.))),10.);
    pack+=vec3(1.5,1.9,2.4)*glint*cap*(.3+.7*fixLit)*(.4+.6*fixEdge);
    outgoingLight=mix(cold*crevice,pack,powder);
  }`;

function keyLight(shader,{dir,tint}) {
  shader.uniforms.uKeyDir={value:dir};
  shader.uniforms.uKeyTint={value:tint};
}
const boxOf=(shader,bounds)=>{
  shader.uniforms.uLampMin={value:bounds.min};
  shader.uniforms.uLampSize={value:bounds.getSize(new THREE.Vector3())};
};

/** Writes the finish of each model in a batch, and the position within that
 * model's bounds, to one RGBA8 attribute. The shared source atlas is not touched. */
function mark(batch,entries) {
  const {position}=batch.geometry.attributes, data=new Uint8Array(position.count*4), p=new THREE.Vector3();
  for (const {id,key,geometry} of entries) {
    const {vertexStart,vertexCount}=batch.getGeometryRangeAt(id), finish=finishOf(key);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox;
    for (let i=vertexStart;i<vertexStart+vertexCount;i++) {
      p.fromBufferAttribute(position,i).sub(min);
      data[i*4]=Math.round(255*p.x/(max.x-min.x || 1));
      data[i*4+1]=Math.round(255*p.y/(max.y-min.y || 1));
      data[i*4+2]=Math.round(255*p.z/(max.z-min.z || 1));
      data[i*4+3]=finish;
    }
  }
  batch.geometry.setAttribute("finish",new THREE.BufferAttribute(data,4,true));
}
const FINISH_VERTEX=["attribute vec4 finish; varying vec4 vFinish;\n",`
  #include <begin_vertex>
  vFinish=vec4(finish.xyz,finish.w*255.);`];
const isFinish=n=>"abs(vFinish.w-"+n.toFixed(1)+")<.5";

/** Props never move: their matrix is final, and the sphere around all instances is measured once. */
function still(mesh) {
  mesh.updateMatrix(); mesh.matrixAutoUpdate=false;
  mesh.computeBoundingSphere();
}

// A BatchedMesh rebuilds its draw list and sends it to the GPU on every pass, also when the same camera
// looks again at the same batch. Keep the list until the view, a shadow pass or a visibility changes it.
function holdList(batch) {
  const seen=new Float64Array(48).fill(NaN), draw=batch.onBeforeRender, cast=batch.onBeforeShadow;
  batch.onBeforeRender=function(renderer,scene,camera,geometry,material,group) {
    const p=camera.projectionMatrix.elements, v=camera.matrixWorldInverse.elements, w=this.matrixWorld.elements;
    // Strictly false: should a later three drop the flag, every pass rebuilds as before.
    let same=this._visibilityChanged===false;
    for (let i=0;i<16;i++) if (seen[i]!==p[i] || seen[i+16]!==v[i] || seen[i+32]!==w[i]) {
      seen[i]=p[i]; seen[i+16]=v[i]; seen[i+32]=w[i]; same=false;
    }
    if (!same) draw.call(this,renderer,scene,camera,geometry,material,group);
  };
  batch.onBeforeShadow=function(renderer,object,camera,shadowCamera,geometry,depthMaterial,group) {
    seen[0]=NaN; // The shadow camera writes the same list.
    cast.call(this,renderer,object,camera,shadowCamera,geometry,depthMaterial,group);
  };
}

export function dressLevel(root, source, id, placements, detail=false) {
  const items=[], registry=new Map();
  let vertices=0, indices=0;
  source.updateMatrixWorld(true);
  const layout = placements ? add => placements.forEach(item=>add(...item)) : {testsite:site,depot,skydeck:roof,spiredistrict}[id];
  layout((key,x,y,z,yaw,size,color=0xffffff)=>{
    if (id==="testsite" && ["kamaz_cab","tyre","sedan"].includes(key)===detail) return;
    if (!registry.has(key)) {
      const node=source.getObjectByName(key);
      const g=node.geometry;
      g.computeBoundingBox();
      // Retain normalized Int16 positions. Applying a transform to the
      // attribute itself would saturate any coordinate outside [-1, 1].
      const dims=g.boundingBox.clone().applyMatrix4(node.matrixWorld).getSize(new THREE.Vector3());
      registry.set(key,{key,g,dims,basis:node.matrixWorld,material:node.material});
      vertices+=g.attributes.position.count;
      indices+=g.index.count;
    }
    items.push({key,x,y,z,yaw,size,color});
  });
  const material=registry.values().next().value.material.clone();
  material.fog=false;
  material.normalScale.setScalar(.78);
  const light=mapLight(id);
  // Match the separate terrain pass. Preserve contrast in the midground.
  // One key for all of them: every level then shares the one program.
  material.customProgramCacheKey=()=>"dressing";
  material.onBeforeCompile=shader=>{
    keyLight(shader,light);
    shader.vertexShader=FINISH_VERTEX[0]+shader.vertexShader.replace("#include <begin_vertex>",FINISH_VERTEX[1]);
    shader.fragmentShader="varying vec4 vFinish;\n"+FINISH_PARS+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",GRIT).replace("#include <opaque_fragment>",`
      ${FIX_LIGHT}
      if (${isFinish(LEAF)}) ${leaf(false)}
      else ${rim(false)}
      if (${isFinish(LANTERN)}) {
        vec3 lamp=vFinish.xyz;
        ${hotCore("street_lamp",false,".6")}
      }
      float range=length(vViewPosition);
      outgoingLight=mix(outgoingLight,vec3(.70,.48,.34),.26*smoothstep(26.,89.,range));
      #include <opaque_fragment>`);
  };
  const batch=new THREE.BatchedMesh(items.length,vertices,indices,material);
  for(const entry of registry.values()) {
    entry.id=batch.addGeometry(entry.g);
  }
  mark(batch,[...registry.values()].map(({id,key,g})=>({id,key,geometry:g})));
  const matrix=new THREE.Matrix4(), scale=new THREE.Vector3(), distant=[];
  for(const {key,x,y,z,yaw,size,color} of items) {
    const entry=registry.get(key), slot=batch.addInstance(entry.id);
    if(Array.isArray(size)) scale.fromArray(size).divide(entry.dims);
    else scale.setScalar(size/entry.dims.y);
    matrix.makeRotationY(yaw).scale(scale).setPosition(x,y,z).multiply(entry.basis);
    if (!placements && (Math.abs(x)>36 || Math.abs(z)>(id==="testsite"?21:31))) distant.push(slot);
    batch.setMatrixAt(slot,matrix);
    batch.setColorAt(slot,new THREE.Color(color));
  }
  batch.name=detail?"Scenery":"Field equipment";
  batch.sortObjects=false;
  batch.castShadow=!(placements && detail);
  batch.receiveShadow=true;
  // Distant cliffs and port scenery never cast shadows into playable lanes.
  if (distant.length) {
    // Named arguments: a rest list would be allocated for every shadow pass.
    batch.onBeforeShadow=function(renderer,object,camera,shadowCamera,geometry,depthMaterial,group) {
      for (const slot of distant) this.setVisibleAt(slot,false);
      THREE.BatchedMesh.prototype.onBeforeShadow.call(this,renderer,object,camera,shadowCamera,geometry,depthMaterial,group);
    };
    batch.onAfterShadow=function() {
      for (const slot of distant) this.setVisibleAt(slot,true);
    };
  }
  still(batch);
  holdList(batch);
  root.add(batch);
  return ()=>{
    batch.removeFromParent();
    batch.dispose();
    // Its textures can also be in use by another cached map's instanced props.
    material.dispose();
  };
}

// Extra placements are in metres, centred at the base of each model. The first
// argument selects the cheapest tier that shows the placement. A pack with no
// surviving placements isn't requested at all.
const port = "depot", plant = "skydeck", street = "spiredistrict", field = "testsite-detail";
const sides = [-1, 1], halfTurn = Math.PI, quarter = Math.PI / 2;
const ice = 0xcfe4f4, slate = 0x9bb7cc, steel = 0x7e94a8, ochre = 0xffca8a;

function command(add) {
  // The two gantries already have solid masts and a trolley beam at 13 m.
  for (const [x,z] of [[-36,45],[18,50]]) {
    add(0,port,"overhead_crane",x,11.5,z+5,29,5.35,4.18,quarter,ochre);
    for (const s of sides) add(1,port,"flood_light",x+s*2.7,13,z-2,1.4,1.32,.8,halfTurn);
  }
  // Leave the central stair-accessible stacks and helicopter apron bare.
  for (const [x,z,y] of [[-19,61.8,2.5],[-10,61.8,5],[-1,68.2,5],[23,40,2.5],[-32,40,2.5]]) {
    add(0,port,"container_rusted",x,y,z,7.36,2.48,2.94,0,x<0?ice:ochre);
  }
  add(1,port,"container_open",33,2.5,47,7.3,2.58,2.96,halfTurn);
  add(1,port,"container_open",-19,2.5,68.2,7.3,2.58,2.96);
  add(1,port,"forklift",7,2.5,48,1.94,2.76,4.32,-quarter);
  add(1,port,"forklift",8,2.5,61.8,1.94,2.76,4.32,quarter);
  for (const i of [-1,0,1]) add(2,port,"barrel",4.28,2.5,48+i*.81,.72,1.09,.72,i);
  for (const s of sides) {
    const x=-3+16.55*s;
    // Bolt maintenance runs to the solid upper command towers, away from
    // the firing slits and rooftop routes at 8.9 m.
    add(0,plant,"ac_unit",x,14.6,-10.59,3.3,1.81,.92,0,ice);
    add(1,plant,"duct_square",x+2.82*s,11.6,-10.59,.89,5.54,.83,0,slate);
    for (const j of [-1,1]) add(1,plant,"duct_round",x,16.55+j*.25,-10.76,.46,.46,6.68,quarter,ice);
    add(1,port,"fire_escape",x+4.48*s,11.6,-15,6.45,5.77,1.03,s*quarter,steel);
    add(2,plant,"power_box",x-2.65*s,12.2,-10.8,.94,1.49,.45);
    add(2,plant,"wall_cables",x-3.34*s,11,-10.89,.29,6.04,.25);
    add(2,plant,"security_camera",x,13.66,-10.73,.61,.62,.65);
    add(2,plant,"security_light",x,19.65,-11.29,1.48,.68,.59);
    // Service lockers already stand above both south roof parapets.
    add(1,port,"generator",-3+14.51*s,11.05,12,1.91,1.37,1.08,0,ice);
    add(1,field,"sandbags",x,17.3,-11.29,4.82,.76,.56,0,slate);
    add(2,field,"military_crate",-30+s*3,6.58,61.5,2.5,1.23,1.82,s*.12);
    for (const k of sides) {
      const sign=k>0?0:halfTurn;
      add(1,port,"concrete_barrier",-3+s*15.5,3.01,-3+k*24.44,14.98,.83,.93,sign,slate);
      add(2,street,"street_lamp",-3+s*24,3,-3+20*k,.43,5.88,.47,sign,ice);
      add(2,port,"flood_light",-3+s*24,8.88,-3+20*k,.82,.91,.51,sign);
    }
  }
}

function quay(add) {
  for (const s of sides) {
    const yaw=s>0?halfTurn:0;
    add(0,port,"overhead_crane",s*22,8.4,41,27,3.6,4.2,yaw,0xa7a09b);
    add(0,port,"container_rusted",s*23,2.48,18,6.94,2.52,3.08,yaw,0x9d9083);
    add(1,port,"container_open",s*15,2.48,25,6.94,2.52,3.08,yaw,0x8b9291);
    add(1,port,"concrete_barrier",s*22,.02,39.02,8.6,1.04,.55);
    for (const x of [4,19,34]) add(1,street,"street_lamp",s*x,3.87,32,.87,4.25,.69,halfTurn,ice);
    for (let i=0;i<4;i++) add(2,port,"barrel",s*(3.5+i*.93),2.48,29,.79,1.16,.79,i,0x827c74);
    for (const k of sides) {
      const x=k*25, z=s*10, top=9.64+1.8*(((k>0?3:0)+(s>0?1:0))%4);
      add(0,plant,"ac_unit",k*8,4.64,z,2.87,1.72,1.63,yaw,ice);
      add(1,plant,"duct_square",k*8,4.64,z+s*1.54,1.18,.96,8.25,quarter,slate);
      add(1,street,"fire_escape",x+5.21*k,4.64,z,4.83,top-4.64,.97,quarter*k,slate);
      add(2,plant,"wall_cables",x+4*k,4.7,z-s*2.44,.41,top-4.7,.28,yaw);
      add(2,plant,"security_camera",x-4*k,4.98,z-s*2.79,.65,.56,.79,yaw);
      add(2,plant,"duct_round",x,top,z-s*1.94,.69,.69,8.57,quarter,ice);
    }
  }
}

function helix(add) {
  for (const s of sides) {
    const yaw=-s*quarter;
    // Two utility runs link the gallery piers below the crown, leaving the
    // view from the mezzanine through to the helix unobstructed.
    add(0,plant,"duct_square",s*10.18,8.71,0,.85,.76,19.21,0,slate);
    add(1,plant,"duct_round",s*9.58,8.03,0,.52,.52,19.19,0,ice);
    for (const k of sides) {
      add(1,plant,"ac_unit",s*9.48,8.56,k*6.75,2.61,1.37,.82,yaw,ice);
      // The inside faces of the 13 m corner piers, above the gallery.
      const x=10.16*s, z=10.16*k;
      add(0,plant,"utility_box",x-s*.94,6.71,z,1.2,1.86,.63,yaw,ice);
      add(1,plant,"wall_cables",x-s*.72,8.57,z,.85,4.23,.24,yaw);
      add(1,plant,"security_camera",x,6.77,z-k*.98,.59,.59,.79,k<0?0:halfTurn);
      add(1,plant,"pipes",x+s*.75,5.88,z,.32,6.96,.32,yaw,slate);
      add(2,plant,"security_light",x,8.42,z-k*.9,1.02,.53,.57,k>0?halfTurn:0);
      // Underslung ducts follow the bridge fascias, clear of the underpass.
      add(0,plant,"duct_square",s*24.75,2.53,3.51*k,.91,.64,18.32,quarter,slate);
      add(1,plant,"duct_round",s*24.75,2.68,2.71*k,.49,.49,18.32,quarter,ice);
      // Mount to the outer faces of the piers below the flag crossbar.
      add(1,plant,"ac_unit",s*32.62,6.8,k*4.12,1.5,.92,.84,k>0?0:halfTurn);
      add(2,plant,"power_box",s*32.03,5.99,k*3.3,.76,1.14,.42,yaw,ice);
      add(2,street,"fire_escape",s*20.87,3.6,k*30,5.5,2.9,.87,-yaw,steel);
      add(2,plant,"utility_box",s*14,6.51,k*24.5,3.4,2.34,1.25,k<0?0:halfTurn,steel);
    }
  }
}

function ridge(add, polar) {
  const edge=polar?42:46, width=polar?56:59;
  for (const s of sides) {
    for (let i=-3;i<=3;i++) {
      const x=i*17, h=9+5*Math.cos(i*4.2+s);
      add(i%2?0:1,field,"cliff_boulders",x,-1.7,s*(edge+6.8),20,h,12,s>0?halfTurn:0,polar?ice:0xffe5be);
      if (i%2) add(2,field,"rock_blocks",x+6,-.7,s*(edge+3.5),8,h*.6,6,0,polar?slate:ochre);
    }
    for (let i=-2;i<=2;i++) add(1,field,"cliff_ledge",s*(width+6),-2,i*19,21,10+3*Math.sin(i+s),10,-s*quarter,polar?slate:0xffeac7);
  }
}

function frost(add) {
  ridge(add,true);
  for (const s of sides) {
    const yaw=s<0?0:halfTurn;
    for (const [x,z] of [[18,16],[16,-20],[6,34.8]]) {
      if (x===6 && s<0) continue; // The trench steps reach the northern stack.
      // Top of the welded snow cap on the sealed cargo stacks.
      add(0,field,"military_crate",s*(x-1.86),2.81,s*z,2.24,1.27,1.61,yaw,ice);
      add(1,field,"generator",s*(x+1.28),2.81,s*z,2.78,1.84,1.77,yaw,slate);
      add(2,field,"ammo_box",s*(x-1.63),4.08,s*z,1.12,.45,.55,yaw+.13,ice);
      add(1,port,"flood_light",s*(x+1.22),4.65,s*z,1.13,1.17,.75,yaw+halfTurn);
    }
    for (const z of [-31,-6,26]) {
      add(1,field,"sandbags",47*s,2.81,z+2*s,5.86,1.12,1.46,quarter,ice);
      add(2,port,"power_box",45.63*s,1.96,z+2*s,.73,.72,.29,-s*quarter,steel);
    }
    for (const x of [26,31.1,36.2]) {
      add(1,port,"pipes",s*(x-1.63),.03,s*26,.31,5.34,.26,0,slate);
      for (const k of sides) add(2,field,"barrel",s*x+k*.48,5.39,s*26,.82,1.24,.82,0,ice);
    }
    add(1,port,"concrete_barrier",32+4.3*s,7.2,-18,5.65,1.07,.84,0,ice);
    add(2,port,"flood_light",32+6.97*s,7.2,-15.88,.97,1.2,.75);
  }
}

function olive(add) {
  ridge(add,false);
  for (const s of sides) {
    const yaw=-s*quarter;
    // Add crowns to the solid orchard trunks, leaving the paths below open.
    for (const [x,z] of [[11,16],[15,-8],[39,-21],[31,4],[27,29],[34,-19]]) {
      add(0,street,"desert_trees",x*s,x===39?3.72:2.41,z,4.54,5.39,4.41,0,0xbacc80);
      add(1,street,"shrub",x*s,0,z,.77,1.41,.77,0,0xa5bf76);
    }
    for (const [x,z] of [[20.96,8],[46,22]]) {
      for (const k of [-1,0,1]) add(1,street,"window_shutter",s*(x-5.23),4.52,z+k*3.69,1.61,1.89,.17,yaw,0x87ad98);
      add(1,street,"street_lamp",s*(x-4.49),7.2,z+4.76,.7,3.52,.68,yaw,ochre);
      add(2,field,"barrel",s*(x+2),7.2,z+3,.81,1.16,.81);
      add(2,field,"military_crate",s*x,7.2,z+3,2.46,1.31,1.6,.09,ochre);
    }
    add(0,field,"sandbags",s*18,13.2,-23.9,6.93,1.25,1.72,0,0xffe4b3);
    add(2,field,"concrete_barrier",s*8,10.8,-24,5.05,1.04,.83,0,0xffe4b3);
    for (const z of [-16,16]) add(2,street,"shrub",s*60.6,0,z,3.02,2.58,4.96,0,0xaac261);
  }
}

function canyon(add) {
  for (const s of sides) {
    const x=29*s, z=15*s, yaw=s>0?halfTurn:0;
    for (const k of sides) {
      add(0,field,"military_crate",x+k*4,7.66,z,2.95,1.57,2.18,yaw,ochre);
      add(1,field,"rock_blocks",49.1*s,3.4,16*k,8,4,2,-s*quarter,ochre);
      add(1,port,"flood_light",s*15,7.42,3.6*k,1.44,1.32,.76,k>0?halfTurn:0);
      add(2,field,"power_poles",s*21,5.9,28.9*k,5.2,10.6,2.5,0,ochre);
      add(2,field,"ac_unit",31*s+k*2.29,11.28,-9*s+1.94*s,1.74,1.36,1.2,yaw);
      for (let j=0;j<3;j++) add(1,field,"barrel",x+(2.47+j)*k,7.66,z-2.25*s,.84,1.26,.84,j);
    }
    add(0,field,"generator",x,7.66,z,3.5,2.38,2.13,yaw);
    for (const k of sides) {
      add(2,port,"pipes",x+k*5.28,4,z-s*3.93,.21,3.61,.21,yaw,steel);
      add(2,port,"security_light",x+k*2.92,6.85,z-s*4.15,.7,.48,.33,yaw);
    }
    add(2,field,"fire_escape",x,6.34,s*19.34,3.22,1.32,.68,yaw);
    add(2,field,"sandbags",x,7.66,z-3.24*s,5.63,.94,1.46,yaw,ochre);
  }
}

function meridian(add) {
  for (const s of sides) {
    const yaw=s>0?halfTurn:0;
    // The forklift rides the crane's suspended 5 × 2.5 m platform.
    add(0,port,"forklift",26*s,8.43,29,2.08,2.84,4.82,-quarter*s);
    add(1,port,"container_rusted",25*s,2.88,17,8.93,2.87,3.4,yaw,0xdca976);
    add(0,port,"container_open",42*s,2.88,18,8.64,2.92,3.36,yaw,ice);
    add(1,port,"generator",22*s,2.88,30,3.38,2.24,2.27,yaw);
    for (const k of sides) {
      add(1,port,"flood_light",26*s+8.9*k,15.5,23.68,1.74,1.54,1,halfTurn);
      add(1,field,"military_crate",45*s+2.14*k,2.88,28,3.43,1.78,2.3,0,ochre);
      add(2,field,"rock_blocks",s*61,-1,18*k,13,7.4,8,-s*quarter,0xeac595);
      add(2,field,"power_poles",s*(34+10*k),6,-38.8,6.48,11.42,2.47);
      for (let i=0;i<3;i++) add(2,port,"barrel",22*s+k*3.1,2.88,29+i,.82,1.23,.82,i);
    }
    for (const [x,z,h] of [[12,-18,12.56],[37,-18,15.56],[37,-32,15.56]]) {
      add(1,port,"fire_escape",x*s+7.47*s,h-6.25,z,6.77,6.15,1.04,quarter*s,steel);
      add(2,port,"ac_unit",x*s,h,z+2.37,2.74,1.76,1.8);
    }
  }
}

// Keep the original combined field batches on the four smaller maps. Their
// additional roof hardware reuses that same file, including on a cold start.
const layouts = {
  neorebirth:command, neonquay:quay, chromehelix:helix, froststation:frost,
  citadelruins:olive, canyonoutpost:canyon, coastalmeridian:meridian,
  testsite(add) {
    for (const s of sides) {
      add(0,field,"ac_unit",s*23.4,6.45,s*2,2.17,1.22,1.43,-s*quarter);
      add(1,field,"duct_square",s*23.4,6.45,-s*2,.74,.59,6.6);
      add(2,field,"security_light",s*24.7,6.45,s*2,.53,.52,.41,s*quarter);
    }
  },
  depot(add) {
    for (const s of sides) {
      add(0,port,"ac_unit",s*11,5.65,21*s,2.15,1.55,1.7,s>0?halfTurn:0);
      add(1,port,"duct_square",s*14.6,5.65,21.33*s,.85,.85,5.36,quarter);
      add(2,port,"power_box",s*11,3.16,s*18.96,.95,1.21,.32,s>0?halfTurn:0);
    }
  },
  skydeck(add) {
    for (const s of sides) {
      add(0,plant,"ac_unit",s*21.72,6.25,0,2.41,1.7,1.81,-s*quarter);
      add(1,plant,"utility_box",s*8.2,6.25,0,1.52,1.74,1.32,-s*quarter);
      add(2,plant,"security_light",s*21.66,6.25,2.12,.76,.56,.48);
    }
  },
  spiredistrict(add) {
    for (const s of sides) for (const z of [-16,-6,6,16]) {
      add(0,street,"ac_unit",s*9.53,10.26,z,1.93,1.23,.68,-s*quarter);
      add(1,street,"apartments_facade",s*9.67,12.06,z,3.71,3.62,.36,-s*quarter);
      add(2,street,"window_shutter",s*9.59,12.25,z+2.93,1.39,2.7,.29,-s*quarter,slate);
    }
  },
  verdantnexus(add) {
    for (const [x,y,z] of [[-31,91,-65],[32,67,-66],[-66,71,-29],[63,58,34]]) {
      add(0,plant,"ac_unit",x-3,y,z-2,2.4,1.6,1.8,0);
      add(1,plant,"duct_square",x+2.5,y,z+1.5,.9,.85,6.2,quarter);
      add(2,plant,"security_light",x-4.5,y,z+4,.85,.6,.5,halfTurn);
    }
    for (const [x,y,z] of [[-67,47,33],[-32,56,66],[30,77,67]]) {
      add(1,plant,"utility_box",x-2,y,z-2,1.6,1.75,1.35,0);
      add(2,port,"flood_light",x+3,y,z+2,1.74,1.54,1,quarter);
    }
  },
};

export function dressingPlan(manifest, tier) {
  const {id,spawns}=manifest;
  const starts=Object.values(spawns).flat(), vehicles=pads[id] ?? [];
  const level = tier==="low" ? 0 : tier==="medium" ? 1 : 2, packs = new Map();
  layouts[id]?.((cost,pack,key,x,y,z,w,h,d,yaw=0,tint=0xffffff) => {
    if (cost>level) return;
    // Also protect custom starts if a layout is updated without rebaking the
    // artwork. Use the entire yawed footprint and the vehicle's takeoff space.
    const c=Math.abs(Math.cos(yaw)), s=Math.abs(Math.sin(yaw));
    const dx=(w*c+d*s)/2, dz=(d*c+w*s)/2;
    const blocks=([u,v,t],radius,height)=>y+h>v && y<v+height &&
      Math.max(0,Math.abs(x-u)-dx)**2+Math.max(0,Math.abs(z-t)-dz)**2 < radius**2;
    if (starts.some(p=>blocks(p,1.36,2)) || vehicles.some((p,i)=>flies(p,i)?blocks(p,4.8,45):blocks(p,2.25,2.3))) return;
    if (!packs.has(pack)) packs.set(pack,new Map());
    const models=packs.get(pack);
    if (!models.has(key)) models.set(key,[]);
    models.get(key).push({x,y,z,w,h,d,yaw,tint});
  });
  return packs;
}

function fixtureMaterial(base, manifest, variant, bounds, cascades) {
  const material=base.clone();
  const night=!!manifest.night, light=mapLight(manifest.id), bulb=bulbs[variant];
  const neon=manifest.id==="neorebirth" || manifest.id==="chromehelix";
  if (manifest.sun?.dir) light.dir.set(...manifest.sun.dir).normalize();
  material.normalScale.setScalar(.91);
  material.customProgramCacheKey=()=>"fixture-"+[night,cascades,bulb && neon].map(Number).join("")+"-"+variant;
  material.onBeforeCompile=shader=>{
    keyLight(shader,light);
    if (bulb) {
      boxOf(shader,bounds);
      shader.vertexShader="uniform vec3 uLampMin,uLampSize; varying vec3 lamp;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        lamp=(position-uLampMin)/uLampSize;`);
      shader.fragmentShader="varying vec3 lamp;\n"+shader.fragmentShader;
    }
    if (variant==="mixed") {
      shader.vertexShader=FINISH_VERTEX[0]+shader.vertexShader.replace("#include <begin_vertex>",FINISH_VERTEX[1]);
      shader.fragmentShader="varying vec4 vFinish;\n"+shader.fragmentShader;
    }
    // The cascade plugin sets up the initial scene only. Its two directional
    // lights otherwise double the sunlight on materials streamed afterwards.
    if (cascades) {
      shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_end>",`
        #include <lights_fragment_end>
        reflectedLight.directDiffuse*=.5;
        reflectedLight.directSpecular*=.5;`);
    }
    const finish=variant==="snow" ? SNOW : variant==="foliage" ? leaf(night) :
      variant==="mixed" ? "if ("+isFinish(LEAF)+") "+leaf(night)+" else "+rim(night) : rim(night);
    shader.fragmentShader=FINISH_PARS+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",GRIT).replace("#include <opaque_fragment>",`
      ${night ? "outgoingLight+=diffuseColor.rgb*vec3(.12,.28,.47);" : ""}
      ${FIX_LIGHT}
      ${finish}
      ${bulb ? hotCore(variant,neon,night ? "1." : ".6") : ""}
      #include <opaque_fragment>`);
  };
  return material;
}

// GLB positions are normalized Int16. Scale the node basis, never the source
// attributes. Atlas geometry and textures belong to the map cache. Only the
// material overrides and instance buffers belong to this view.
export function instanceDressing(root, source, manifest, models, shadows = false, cascades = false, multiDraw = false) {
  source.updateMatrixWorld(true);
  const meshes=[], materials=new Map(), runs=[];
  const matrix=new THREE.Matrix4(), scale=new THREE.Vector3();
  const sun=new THREE.Vector3(...manifest.sun.dir).normalize(), corner=new THREE.Vector3();
  // The space a prop and its shadow take up, down to the lowest floor.
  function swept(box) {
    const reach=Math.max(0,box.max.y+4)/Math.max(.15,sun.y), low=box.min.clone(), high=box.max.clone();
    return box.expandByPoint(corner.copy(low).addScaledVector(sun,-reach)).expandByPoint(corner.copy(high).addScaledVector(sun,-reach));
  }
  function finished(variant, base, bounds) {
    if (!materials.has(variant)) materials.set(variant,fixtureMaterial(base,manifest,variant,bounds,cascades));
    return materials.get(variant);
  }
  for (const [key,items] of models) {
    const node=source.getObjectByName(key);
    if (!node?.geometry) continue; // Old cached atlases may lack newer props.
    const g=node.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const dims=g.boundingBox.clone().applyMatrix4(node.matrixWorld).getSize(new THREE.Vector3());
    const variant = bulbs[key] ? key : finishOf(key)===LEAF ? "foliage" :
      manifest.id==="froststation" && /^(cliff|rock)/.test(key) ? "snow" : "standard";
    const mesh=new THREE.InstancedMesh(g,finished(variant,node.material,g.boundingBox),items.length);
    mesh.name=key;
    mesh.receiveShadow=true;
    mesh.castShadow=shadows && ["container_rusted","container_open","forklift","generator","military_crate"].includes(key);
    const bounds=[];
    items.forEach(({x,y,z,w,h,d,yaw,tint},i)=>{
      scale.set(w,h,d).divide(dims);
      matrix.makeRotationY(yaw).scale(scale).setPosition(x,y,z).multiply(node.matrixWorld);
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new THREE.Color(tint));
      bounds.push(g.boundingBox.clone().applyMatrix4(matrix));
    });
    still(mesh);
    // A single batch can span the entire island. Cull individual instances
    // before submitting. A sun baked once needs every shadow caster, but the
    // cascades follow the camera: there only a shadow that can be seen counts.
    if ((!mesh.castShadow || cascades) && items.length>1) {
      if (mesh.castShadow) bounds.forEach(swept);
      runs.push({mesh,bounds});
    }
    root.add(mesh); meshes.push(mesh);
  }
  // Many different fixtures use the same atlas and shader. Keep the
  // named source instances for placement queries and use one multi-draw
  // per shadow setting. BatchedMesh culls each item for each camera.
  const batches=[];
  // Foliage joins the hardware in one draw. Its vertices carry the finish.
  if (multiDraw) for (const family of [["standard","foliage"],["snow"]]) for (const cast of [true,false]) {
    const kinds=family.filter(v=>materials.has(v)).map(v=>materials.get(v));
    const parts=meshes.filter(m=>kinds.includes(m.material) && m.castShadow===cast);
    if (parts.length<2) continue;
    const mixed=new Set(parts.map(m=>m.material)).size>1;
    const material=mixed ? finished("mixed",source.getObjectByName(parts[0].name).material) : parts[0].material;
    const batch=new THREE.BatchedMesh(parts.reduce((n,m)=>n+m.count,0),
      parts.reduce((n,m)=>n+m.geometry.attributes.position.count,0),
      parts.reduce((n,m)=>n+m.geometry.index.count,0),material);
    const color=new THREE.Color();
    batch.sortObjects=false;
    batch.castShadow=cast;
    batch.receiveShadow=true;
    const entries=[];
    for (const mesh of parts) {
      const key=batch.addGeometry(mesh.geometry);
      entries.push({id:key,key:mesh.name,geometry:mesh.geometry});
      for (let i=0;i<mesh.count;i++) {
        const slot=batch.addInstance(key);
        mesh.getMatrixAt(i,matrix);
        mesh.getColorAt(i,color);
        batch.setMatrixAt(slot,matrix);
        batch.setColorAt(slot,color);
      }
      mesh.visible=false;
      batch.add(mesh);
    }
    if (mixed) mark(batch,entries);
    still(batch);
    holdList(batch);
    root.add(batch);
    batches.push(batch);
  }
  const culled=runs.filter(({mesh})=>!mesh.parent.isBatchedMesh).map(({mesh,bounds})=>({
    mesh,bounds,visible:bounds.map(()=>true),matrices:mesh.instanceMatrix.clone(),colors:mesh.instanceColor.clone(),
  }));
  const planes=new Float64Array(24).fill(NaN);
  return {
    update(frustum) {
      // The bounds never move: the same frustum gives the same answer.
      const faces=frustum.planes;
      let turned=!faces;
      for (let i=0;faces && i<6;i++) {
        const {normal,constant}=faces[i], k=i*4;
        if (planes[k]===normal.x && planes[k+1]===normal.y && planes[k+2]===normal.z && planes[k+3]===constant) continue;
        planes[k]=normal.x; planes[k+1]=normal.y; planes[k+2]=normal.z; planes[k+3]=constant; turned=true;
      }
      if (!turned) return;
      for (const {mesh,bounds,visible,matrices,colors} of culled) {
        let changed=false;
        for (let i=0;i<bounds.length;i++) {
          const show=frustum.intersectsBox(bounds[i]);
          if (visible[i]!==show) { visible[i]=show; changed=true; }
        }
        if (!changed) continue;
        let n=0;
        for (let i=0;i<visible.length;i++) if (visible[i]) {
          mesh.instanceMatrix.copyAt(n,matrices,i);
          mesh.instanceColor.copyAt(n++,colors,i);
        }
        mesh.count=n; mesh.visible=n>0;
        mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
      }
    },
    dispose() {
      for (const mesh of meshes) { mesh.removeFromParent(); mesh.dispose(); }
      for (const batch of batches) { batch.removeFromParent(); batch.dispose(); }
      for (const material of materials.values()) material.dispose();
    },
  };
}
