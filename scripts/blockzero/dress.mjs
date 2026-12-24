import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const cli=fs.realpathSync(execFileSync("which",["gltf-transform"],{encoding:"utf8"}).trim());
const load=createRequire(cli), {NodeIO, Document}=load("@gltf-transform/core");
const {ALL_EXTENSIONS}=load("@gltf-transform/extensions"), {dequantize,transformPrimitive,simplifyPrimitive}=load("@gltf-transform/functions");
const sharp=load("sharp"), {MeshoptDecoder,MeshoptSimplifier}=await import(load.resolve("meshoptimizer"));
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.decoder":MeshoptDecoder});
const dir=process.argv[2];
if(!dir) throw Error("Pass the web directory from the Arcade asset pipeline");
async function read(id){
 const doc=await io.read(path.join(dir,id+".glb"));
 await doc.transform(dequantize());
 return doc;
}

// The source GLBs are the web exports from the Arcade catalog. Recenter kits,
// discard unused variants, collapse distant LODs, atlas shared finishes, and
// leave placement to the renderer so repeat placements don't duplicate meshes.
import os from "node:os";
await MeshoptSimplifier.ready;
const levels = {
  testsite: [
    ["window_shutter_painted",480,/02 $/], ["ac_unit",1300,/unit$/], ["duct_square",510,/tripple_01$/],
    ["security_light",510], ["power_box",640], ["rock_ledge",1300],
    ["cliff_wall",4200], ["cliff_ledge",4400], ["rock_blocks",1800], ["cliff_boulders",2100],
    ["palm_date",1800], ["desert_trees",4500,/lucida_a_/], ["shrub",1100],
    ["power_poles",3200,/^preset_01/], ["gutter",320,/_section$/], ["window_shutter",400,/01$/],
    ["apartments_facade",470,/^window_centered_double_01$/], ["fire_escape",850,/stairs$/],
    ["cargo_truck",6100], ["cargo_truck",15000,/^Object_(4|5|8)$/,"kamaz_cab"],
    ["passenger_cars",11000,/^Sedan Body_|^Wheel_A(002)?_Wheel/,"sedan"],
    ["tyre",1700], ["military_crate",1600,/_a$/], ["ammo_box",700], ["generator",2100],
    ["barrel",1200], ["concrete_barrier",1800], ["rock_boulder",1700], ["armored_van",3400], ["civil_vehicles",3200,/^citybus_(?!.*decals)/],
    ["military_wagon",2700], ["sandbags",1100], ["burned_cars",1300,/001/],
    ["rifle_ar",1500], ["rifle_bullpup",1050], ["shotgun_pump",1300], ["bolt_rifle",1200], ["service_pistol",950],
  ],
  depot: [
    ["door_shutter",700,/door$/], ["ac_unit",1300,/unit$/], ["rock_boulder",800],
    ["shrub",620], ["power_box",550], ["security_light",530],
    ["container_open",2800], ["container_rusted",5600], ["forklift",4800], ["overhead_crane",5700],
    ["chainlink_fence",900,/_double$/], ["duct_square",600,/tripple_01$/],
    ["pipes",560,/pipe02$/], ["fire_escape",1100,/stairs$/], ["factory_facade",800,/^door_window_small_03$/],
    ["barrel",1050], ["generator",2100], ["concrete_barrier",900], ["flood_light",1900,/floor_double_a_/],
  ],
  skydeck: [
    ["wall_cables",330,/straight_medium$/], ["power_box",750], ["window_shutter",480,/01$/],
    ["ac_unit",2500,/unit$/], ["security_camera",1400], ["duct_round",650,/circular_triple$/],
    ["duct_square",600,/tripple_01$/], ["pipes",560,/pipe02$/], ["utility_box",1100], ["security_light",930],
  ],
  spiredistrict: [
    ["apartments_facade",1100,/^window_centered_double_01$/], ["fire_escape",1600,/stairs$/],
    ["street_lamp",1700], ["ac_unit",1400,/unit$/], ["window_shutter",680,/01$/],
    ["door_shutter",1400,/door$/], ["desert_trees",5600,/lucida_a_/], ["shrub",1300],
    ["passenger_cars",4800,/^Coupe Body|^Wheel_F/],
  ],
  canyonoutpost: [
    ["military_wagon",7600], ["sandbags",2600], ["concrete_barrier",1800],
  ],
  "canyonoutpost-detail": [
    ["cliff_wall",2800], ["cliff_ledge",2300], ["rock_blocks",940], ["shrub",740],
  ],
  coastalmeridian: [
    ["cargo_truck",8500], ["passenger_cars",11000,/^Sedan Body_|^Wheel_A(002)?_Wheel/,"sedan"],
    ["container_rusted",5200], ["palm_date",2100], ["street_lamp",1250],
  ],
  "coastalmeridian-detail": [
    ["overhead_crane",4600], ["cliff_ledge",2400], ["shrub",790],
    ["window_shutter",580,/01$/], ["ac_unit",1100,/unit$/],
  ],
  gear: [["flashbang",2600],["smoke_grenade",2200],["combat_knife",2600]],
};

// The cab, tyres and sedan need to be visible at spawn. Keep the perimeter,
// wall dressings and practice equipment in a second, independently decoded atlas.
const vehicle = ([id,,,key]) => ["kamaz_cab","sedan","tyre"].includes(key ?? id);
levels["testsite-detail"]=levels.testsite.filter(part=>!vehicle(part));
levels.testsite=levels.testsite.filter(vehicle);

async function bake(name, parts, scratch) {
  const output=new Document(), buffer=output.createBuffer(), scene=output.createScene(name);
  output.getRoot().setDefaultScene(scene);
  const objects=[], materials=new Map();
  for (const [id,budget,filter,key=id] of parts) {
    const doc=await read(id);
    const primitives=[];
    for (const node of doc.getRoot().listNodes()) {
      if (!node.getMesh() || filter && !filter.test(node.getName())) continue;
      // The passenger pack includes another Wheel_A on the station wagon.
      if (key==="sedan" && node.getName().startsWith("Wheel") && node.getWorldTranslation()[0]>1) continue;
      for (const original of node.getMesh().listPrimitives()) {
        if (!original.getAttribute("POSITION") || original.getMode()!==4) continue;
        const piece = original.clone();
        for (const key of original.listSemantics()) {
          const a=original.getAttribute(key);
          piece.setAttribute(key,a.clone().setArray(a.getArray().slice()));
        }
        transformPrimitive(piece,node.getWorldMatrix());
        if (key==="kamaz_cab") {
          // Keep the front axle, mirrors and cab. Cut the chassis at the
          // bulkhead so the ramp and playable cargo hold stay accessible.
          const pos=piece.getAttribute("POSITION"), v=[];
          for(let i=0;i<pos.getCount();i++){
            pos.getElement(i,v);
            if(v[2]<1.9) { v[2]=1.9; pos.setElement(i,v); }
          }
          const indices=piece.getIndices(), src=indices.getArray(), dst=[];
          for(let i=0;i<src.length;i+=3){
            if([0,1,2].some(j=>pos.getElement(src[i+j],v)[2]>1.901)) dst.push(src[i],src[i+1],src[i+2]);
          }
          piece.setIndices(indices.clone().setArray(new Uint32Array(dst)));
        }
        primitives.push(piece);
        // The optimized pack lost the rear wheels' instance transforms.
        // Reuse the complete front pair at the rear axle.
        if (key==="sedan" && node.getName().startsWith("Wheel")) {
          const rear=piece.clone(), pos=piece.getAttribute("POSITION");
          const copy=pos.clone().setArray(pos.getArray().slice()), v=[];
          for(let i=0;i<copy.getCount();i++) {
            copy.getElement(i,v); v[2]+=2.66; copy.setElement(i,v);
          }
          primitives.push(rear.setAttribute("POSITION",copy));
        }
      }
    }
    if (!primitives.length) throw Error("Missing part in "+id);
    const total=primitives.reduce((s,p)=>s+p.getIndices().getCount(),0)/3;
    const obj={id:key, pos:[], norm:[], uv:[], idx:[], cells:[], colors:[]};
    const lo=[Infinity,Infinity,Infinity], hi=lo.map(x=>-x);
    for (const p of primitives) {
      if (total>budget) simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio:budget/total,error:.016,lockBorder:false});
      const pos=p.getAttribute("POSITION"), norm=p.getAttribute("NORMAL"), uv=p.getAttribute("TEXCOORD_0");
      const start=obj.pos.length/3, material=p.getMaterial();
      if (!materials.has(material)) materials.set(material,materials.size);
      const cell=materials.get(material), tint=material?.getBaseColorFactor() ?? [1,1,1];
      const v=[], n=[], u=[];
      for (let i=0;i<pos.getCount();i++) {
        pos.getElement(i,v);
        obj.pos.push(...v);
        obj.norm.push(...(norm?.getElement(i,n)??[0,1,0]));
        obj.uv.push(...(uv?.getElement(i,u)??[.5,.5]));
        obj.cells.push(cell);
        obj.colors.push(...tint.slice(0,3));
        for (let j=0;j<3;j++) { lo[j]=Math.min(lo[j],v[j]); hi[j]=Math.max(hi[j],v[j]); }
      }
      for (const k of p.getIndices().getArray()) obj.idx.push(k+start);
    }
    for(let i=0;i<obj.pos.length;i++) obj.pos[i]-=i%3===1?lo[1]:(lo[i%3]+hi[i%3])*.5;
    const size=hi.map((v,i)=>+(v-lo[i]).toFixed(3));
    console.log(name,id,obj.idx.length/3,size);
    objects.push(obj);
  }
  const cols=Math.ceil(Math.sqrt(materials.size)), rows=Math.ceil(materials.size/cols);
  const split=/^(testsite|canyonoutpost|coastalmeridian)(-detail)?$/.test(name);
  const cell=split ? Math.min(512,Math.floor(1024/cols)) : name==="depot"?336:name==="skydeck"?320:384, border=6;
  const atlas=async (normal,rough=false)=>{
    const side=cell-2*border, tiles=[];
    for(const [mat,i] of materials) {
      const tex=rough?mat?.getMetallicRoughnessTexture():normal?mat?.getNormalTexture():mat?.getBaseColorTexture();
      const raw=tex?.getImage();
      if(!raw) continue;
      let image=sharp(raw).resize(side,side,{fit:"fill"});
      if (normal || rough || mat.getAlphaMode()==="OPAQUE" || /glass/i.test(mat.getName())) image=image.removeAlpha();
      const input=await image.extend({top:border,bottom:border,left:border,right:border,extendWith:"copy"}).png().toBuffer();
      tiles.push({left:i%cols*cell,top:Math.floor(i/cols)*cell,input});
    }
    const bytes=await sharp({create:{width:cols*cell,height:rows*cell,channels:4,background:rough?"#ffbf19":normal?"#8080ff":"#dddddd"}})
      .composite(tiles).webp({quality:rough?55:normal?66:84,alphaQuality:76}).toBuffer();
    return output.createTexture().setImage(bytes).setMimeType("image/webp");
  };
  const mat=output.createMaterial("field").setBaseColorTexture(await atlas(false)).setNormalTexture(await atlas(true))
    .setDoubleSided(true).setAlphaMode("MASK").setAlphaCutoff(.39).setRoughnessFactor(.73).setMetallicFactor(.1);
  if (["testsite-detail","depot","skydeck"].includes(name)) {
    mat.setMetallicRoughnessTexture(await atlas(false,true)).setRoughnessFactor(1).setMetallicFactor(1);
  }
  const attr=(kind,values)=>output.createAccessor().setBuffer(buffer).setType(kind).setArray(new Float32Array(values));
  for(const o of objects) {
    for (let i=0;i<o.cells.length;i++) {
      const slot=o.cells[i];
      for(let j=0;j<2;j++) {
        const edge=border/cell, v=o.uv[i*2+j];
        const f=v<-.001||v>1.001?v-Math.floor(v):v;
        o.uv[i*2+j]=((j?Math.floor(slot/cols):slot%cols)+edge+f*(1-2*edge))/(j?rows:cols);
      }
    }
    const p=output.createPrimitive().setAttribute("POSITION",attr("VEC3",o.pos)).setAttribute("NORMAL",attr("VEC3",o.norm))
      .setAttribute("TEXCOORD_0",attr("VEC2",o.uv)).setAttribute("COLOR_0",attr("VEC3",o.colors)).setMaterial(mat)
      .setIndices(output.createAccessor().setBuffer(buffer).setType("SCALAR").setArray(new Uint32Array(o.idx)));
    scene.addChild(output.createNode(o.id).setMesh(output.createMesh(o.id).addPrimitive(p)));
  }
  const webp=ALL_EXTENSIONS.find(e=>e.EXTENSION_NAME==="EXT_texture_webp");
  output.createExtension(webp).setRequired(true);
  const temp=path.join(scratch,name+".glb");
  await io.write(temp,output);
  execFileSync("gltf-transform",["meshopt",temp,"public/blockzero/tex/"+name+".glb","--level","high","--quantize-position","16","--quantize-texcoord","16"]);
}
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"blockzero-"));
try {
  for (const [name,parts] of Object.entries(levels)) if (!process.argv[3] || process.argv[3]===name) await bake(name,parts,scratch);
} finally { fs.rmSync(scratch,{recursive:true}); }

// A matching triplet of atlases keeps all five ambientCG sets in one draw.
// Pack roughness, metalness and lit interiors into RGB of the third atlas.
if (!process.argv[3] || (process.argv[3]==="skydeck" && !process.argv.includes("--props-only"))) {
  for (const kind of ["color","normal","surface"]) {
    const plates=[];
    for (let i=1;i<=5;i++) {
      const read=channel=>sharp(path.join(dir,"tex","facade02"+i+"a_"+channel+".webp")).resize(512,512);
      let source;
      if (kind==="surface") {
        const channels=await Promise.all(["rough","metal","glow"].map(k=>read(k).extractChannel(0).raw().toBuffer()));
        const pixels=Buffer.alloc(512*512*3);
        for (let j=0;j<pixels.length;j++) pixels[j]=channels[j%3][Math.floor(j/3)];
        source=sharp(pixels,{raw:{width:512,height:512,channels:3}});
      } else source=read(kind).removeAlpha();
      plates.push({input:await source.png().toBuffer(),left:(i-1)*512,top:0});
    }
    const suffix=kind==="color"?"":"-"+kind;
    await sharp({create:{width:2560,height:512,channels:3,background:"#000"}})
      .composite(plates).webp({quality:87}).toFile("public/blockzero/tex/facades"+suffix+".webp");
  }
}

// Retarget the first-person animation reels to the in-game grip frame.
// Cut out the reload segment of each clip, leaving draw and fire to the
// local weapon springs. Keep absolute wrist placement on the gun sockets.
if(!process.argv[3] || process.argv[3]==="gear") {
  const curves={};
  for(const [name,from,to] of [["pistol",.69,2.69],["smg",.26,2.58],["shotgun",1.12,2.02],["sniper",1.62,3.17]]) {
    const doc=await read("fp_"+name);
    const motion=doc.getRoot().listAnimations()[0].listChannels();
    const tracks=["L_arm_01","R_arm_024"].map(bone=>{
      const channel=motion.find(c=>c.getTargetNode().getName()===bone&&c.getTargetPath()==="rotation");
      const frames=channel.getSampler().getInput().getArray(), quat=channel.getSampler().getOutput();
      const at=t=>{
        let j=frames.findIndex(v=>v>=t);
        if (j===-1) j=frames.length-1;
        const i=Math.max(0,j-1), a=quat.getElement(i,[]), b=quat.getElement(j,[]);
        const sign=a.reduce((s,v,k)=>s+v*b[k],0)<0?-1:1;
        const f=i===j ? 0 : (t-frames[i])/(frames[j]-frames[i]);
        return a.map((v,k)=>v*(1-f)+b[k]*sign*f);
      };
      const start=at(from), end=at(to);
      return Array.from({length:33},(_,i)=>{
        const f=i/32, q=at(from+(to-from)*f);
        const delta=a=>2*Math.acos(Math.min(1,Math.abs(a.reduce((s,v,k)=>s+v*q[k],0))/Math.hypot(...a)/Math.hypot(...q)));
        return Math.round(1000*((1-f)*delta(start)+f*delta(end)));
      });
    });
    curves[name]=tracks;
  }
  fs.writeFileSync("src/games/blockzero/arm-motion.js","// Generated from DJMaesen’s four animated rigs by scripts/blockzero/dress.mjs. See THIRD_PARTY.md.\nexport const armMotion = "+JSON.stringify(curves,null,0)+";\n");
}
