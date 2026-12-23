// Run after the Blender bake. Keep the UV1 light charts, floor, collision,
// doors and cargo interior intact while fitting the catalog models. Input is
// the unmodified maps directory, second argument is the Poly Haven tex folder.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

const load=createRequire(realpathSync(execFileSync("which",["gltf-transform"],{encoding:"utf8"}).trim()));
const {NodeIO}=load("@gltf-transform/core"), {ALL_EXTENSIONS}=load("@gltf-transform/extensions");
const {MeshoptDecoder,MeshoptEncoder}=await import(load.resolve("meshoptimizer"));
const sharp=load("sharp");
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder":MeshoptDecoder,"meshopt.encoder":MeshoptEncoder
});
const [source,tex]=process.argv.slice(2);

function local(x,z,cx,cz,yaw) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return [(x-cx)*c-(z-cz)*s,(x-cx)*s+(z-cz)*c];
}
function replace(id,mat,x,y,z) {
  if (id==="depot") {
    // Two six-metre sealed boxes against the walls and two in the main lane.
    if (y<-.005 || y>2.81 || !["corrugated","paint","print"].includes(mat)) return false;
    return [-1,1].some(s=>Math.abs(x-13*s)<=3.02 && Math.abs(z-13*s)<1.65 ||
      Math.abs(x+8*s)<4.01 && Math.abs(z-5*s)<1.65);
  }
  if (y<-.01 || y>3.16 || !["paint","glow","fleet"].includes(mat)) return false;
  const [sx,sz]=local(x,z,-5.6,-14.4,.35);
  if (Math.abs(sx)<1.13 && Math.abs(sz)<2.27 && y<1.5) return true;
  const [tx,tz]=local(x,z,3.5,5.4,100*Math.PI/180);
  return tx>1.501 && tx<4.46 && Math.abs(tz)<1.68;
}
for (const id of ["testsite","depot"]) {
  const doc=await io.read(path.join(source,id,"world.glb"));
  const world=doc.getRoot().listNodes().find(n=>n.getName()==="world");
  const [ox,oy,oz]=world.getTranslation(), [a,b,c]=world.getScale();
  for (const part of world.getMesh().listPrimitives()) {
    const m=part.getMaterial(), mat=m.getName();
    const attr=part.getAttribute("POSITION"), index=part.getIndices(), src=index.getArray(), out=[];
    const point=[];
    for(let i=0;i<src.length;i+=3) {
      let x=0,y=0,z=0;
      for(let j=0;j<3;j++) {
        attr.getElement(src[i+j],point);
        x+=point[0]; y+=point[1]; z+=point[2];
      }
      if (!replace(id,mat,ox+a*x/3,oy+b*y/3,oz+c*z/3)) out.push(src[i],src[i+1],src[i+2]);
    }
    if(out.length!==src.length) {
      console.log(id,mat,(src.length-out.length)/3,"faces replaced");
      index.setArray(new src.constructor(out));
    }
    if(id==="testsite" && ["asphalt","concrete","planks"].includes(mat)) {
      const name={asphalt:"asphalt_02",concrete:"concrete_floor_worn_001",planks:"weathered_planks"}[mat];
      for(const [channel,t,size] of [["diff",m.getBaseColorTexture(),1536],["nor",m.getNormalTexture(),1024],["arm",m.getMetallicRoughnessTexture(),768]]) {
        const img=sharp(path.join(tex,name+"_"+channel+".jpg")).resize(size,size);
        if(channel==="diff") {
          if(mat==="asphalt") img.linear(1.12);
          else {
            const {channels}=await img.stats();
            const avg=channels.reduce((v,k)=>v+k.mean,0)/3;
            img.modulate({saturation:.2,brightness:204/avg});
          }
        }
        t.setImage(await img.webp({quality:channel==="arm"?72:82}).toBuffer());
      }
    }
  }
  await io.write("public/blockzero/maps/"+id+"/world.glb",doc);
}
