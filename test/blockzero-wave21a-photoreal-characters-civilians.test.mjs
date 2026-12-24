import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { readGlb } from "../scripts/blockzero/cyber/glb.mjs";
import { createCivilians } from "../src/games/blockzero/civilians.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";

const root = new URL("../public/blockzero/", import.meta.url);
const file = name => readFileSync(new URL(name, root));
const uniforms = file("weapons/cyber.glb"), pedestrians = file("tex/civilians.glb");
const documentOf = bytes => JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
const world = mapWorld("neorebirth");

test("six Rocketbox operators share the animation bind pose, with articulated faces on the near LOD", async () => {
  const {bones,bind} = JSON.parse(file("weapons/moves.json"));
  const doc = documentOf(uniforms);
  assert.ok(doc.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.equal(doc.nodes.length,34);
  const meshes = await readGlb(fileURLToPath(new URL("weapons/cyber.glb",root)));
  for (let id=8;id<=13;id++) for (const suffix of ["","_far"]) {
    const m = meshes.find(mesh=>mesh.name==="look"+id+suffix);
    assert.deepEqual(m.bones,bones);
    // Mesh quantization is folded into the inverse binds. Undo the
    // individual bone translations and all 22 transforms must coincide.
    const matrices = bind.map((pivot,i)=>new T.Matrix4().makeTranslation(...pivot)
      .multiply(new T.Matrix4().fromArray(m.inverse,i*16)));
    for (const matrix of matrices) {
      assert.ok(matrix.elements.every((n,i)=>Math.abs(n-matrices[0].elements[i])<1e-5));
    }
    const {POSITION:p,TEXCOORD_0:uv,_DETAIL:d,JOINTS_0:j,WEIGHTS_0:w}=m.attributes;
    const bounds=new T.Box3(), point=new T.Vector3();
    let lids=0,eyes=0;
    for(let i=0;i<p.length/3;i++) {
      bounds.expandByPoint(point.fromArray(p,i*3).applyMatrix4(matrices[0]));
      assert.ok(Math.abs(w[i*4]+w[i*4+1]-1)<.005);
      assert.ok(j[i*4]<22 && j[i*4+1]<22);
      const x=uv[i*2]*4-id%2*2,y=uv[i*2+1]*3-Math.floor((id-8)/2);
      assert.ok(x>0 && x<1 && y>0 && y<1,"stays on the new combined studio chart");
      if(Math.abs(d[i*3+1]-.5)>.03) lids++;
      if(d[i*3+2]>.5) eyes++;
    }
    assert.ok(bounds.max.y>1.76 && bounds.max.y<1.87 && Math.abs(bounds.min.y)<.025,m.name);
    if(!suffix) assert.ok(lids && eyes,m.name+" keeps blink and gaze weights");
  }
});

test("each operator has three distinct 2K WebP masters and a matching compact studio set",()=>{
  const files = new Set();
  for(let id=8;id<=13;id++) for(const stem of ["op","head"]) for(const kind of ["diff","nor","rough"]) {
    const image=file("weapons/"+stem+id+"_"+kind+".webp");
    assert.equal(image.toString("ascii",8,16),"WEBPVP8 ");
    const width=stem==="op"?2048:kind==="diff"?1024:768;
    assert.equal(image.readUInt16LE(26)&16383,width);
    assert.equal(image.readUInt16LE(28)&16383,width);
    files.add(image.toString("base64"));
  }
  assert.equal(files.size,36);
});

test("pedestrians stream once across cities, retry after a failure and never attach after disposal",async t=>{
  const scene = new T.Scene();
  const offline = createCivilians({scene,world});
  assert.equal(await offline.ready,false);
  assert.ok(offline.batches.every(m=>!m.visible && !m.geometry.attributes.position));
  offline.dispose();
  for (const [name,value] of Object.entries({window:globalThis,self:globalThis,__ART_VERSION__:"test",requestAnimationFrame:queueMicrotask,
    document:{baseURI:"https://arcade.test/",querySelector:()=>null}})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
  const doc=documentOf(pedestrians);
  assert.ok(doc.extensionsRequired.includes("EXT_meshopt_compression"));
  assert.ok(pedestrians.length<=450000);
  assert.equal(doc.meshes.length,3);
  assert.equal(doc.images.length,3);
  const gate=Promise.withResolvers();
  let requests=0;
  t.mock.method(GLTFLoader.prototype,"loadAsync",async url=>{
    assert.equal(new URL(url).pathname,"/blockzero/tex/civilians.glb");
    if (!requests++) throw Error("offline");
    await gate.promise;
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    loader.register(()=>({name:"EXT_texture_webp",loadTexture:async()=>new T.Texture()}));
    return loader.parseAsync(Uint8Array.from(pedestrians).buffer,"");
  });
  for(const options of [{tier:"low"},{reducedMotion:true},{world:mapWorld("depot")}])
    assert.equal(createCivilians({scene,world,...options}),null);
  assert.equal(requests,0);
  const missed=createCivilians({scene,world});
  assert.equal(await missed.ready,false);
  missed.dispose();
  const old=createCivilians({scene,world});
  const life=createCivilians({scene,world});
  old.dispose();
  gate.resolve();
  assert.equal(await old.ready,false);
  assert.equal(await life.ready,true);
  assert.equal(requests,2,"one retry shared by both instances");
  assert.equal(scene.children.length,4,"three outfits and shared shoe shadows");
  assert.ok(life.walkers.length>=10 && life.walkers.length<=15);
  const camera=new T.PerspectiveCamera(64,16/9,.05,200);
  camera.position.set(-17,1.3,41); camera.lookAt(-12,.95,44); camera.updateMatrixWorld();
  life.update(.016,camera);
  const visible=life.batches.find(m=>m.visible);
  assert.ok(visible);
  const before=visible.geometry.attributes.gait.array.slice();
  life.update(.06,camera);
  assert.notDeepEqual(visible.geometry.attributes.gait.array,before);
  const target=new T.Matrix4();
  visible.getMatrixAt(0,target);
  const {x,y,z}=new T.Vector3().setFromMatrixPosition(target);
  life.react({type:"explode",x,y,z});
  life.update(.16,camera);
  assert.ok(visible.geometry.attributes.gait.getZ(0)>.8,"the shader receives the duck pose");
  for(const {geometry:g,material:m} of life.batches) {
    assert.ok(m.map && m.roughnessMap && m.normalMap);
    assert.ok(g.index.count/3>=1400 && g.index.count/3<=2000);
    assert.equal(g.attributes._limb.itemSize,4);
    assert.ok(g.attributes.gait.isInstancedBufferAttribute);
    const bounds = new T.Box3().setFromBufferAttribute(g.attributes.position);
    assert.ok(Math.abs(bounds.min.y)<.01 && bounds.max.y>1.65 && bounds.max.y<1.9);
    for(let i=0;i<4;i++) assert.ok(g.attributes._limb.array.some((v,j)=>j%4===i && v>0));
  }
  assert.deepEqual(new T.Raycaster().intersectObjects(scene.children),[]);
  life.dispose();
  assert.equal(scene.children.length,0);
  for (const id of ["neonquay","spiredistrict","coastalmeridian","citadelruins","verdantnexus"]) {
    const next=createCivilians({scene,world:mapWorld(id),tier:"high"});
    assert.equal(await next.ready,true,id);
    assert.ok(next.walkers.length>=10 && next.walkers.length<=15,id);
    assert.equal(next.batches[0].material.map,visible.material.map,"the decoded atlas survives rematches");
    assert.notEqual(next.batches[0].geometry,visible.geometry);
    next.dispose();
  }
  assert.equal(requests,2);
  assert.equal(scene.children.length,0);
});
