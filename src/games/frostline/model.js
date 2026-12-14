import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { meta } from "./meta.js";

// Cross sections run nose to tail. Flatten the flanks while rounding the shoulders.
function shell(rows, sides=24) {
  const positions=[], indices=[];
  const bend=v=>Math.sign(v)*Math.pow(Math.abs(v),.72);
  rows.forEach(([z,y,w,h],i)=>{
    for(let j=0;j<sides;j++){
      const a=j*2*Math.PI/sides;
      positions.push(w*bend(Math.cos(a)),y+h*bend(Math.sin(a)),z);
      const p=i*sides+j,q=i*sides+(j+1)%sides;
      if(i) indices.push(p-sides,q-sides,p, p,q-sides,q);
    }
  });
  const last=(rows.length-1)*sides;
  for(let j=1;j<sides-1;j++) indices.push(0,j+1,j,last,last+j,last+j+1);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function createAsset(accent=meta.accent) {
  const dart=new T.Group();
  dart.name="Glacier Dart";
  const batches=new Map();
  function finish(name,color,metalness,roughness,light=0){
    const m=new T.MeshStandardMaterial({name,color,metalness,roughness,emissive:light});
    batches.set(m,[]);
    return m;
  }
  const paint=finish("Livery",accent,.22,.24), carbon=finish("Graphite",0x102039,.35,.38),
    silver=finish("Steel",0xb6d5e7,.65,.21), white=finish("Porcelain",0xf5fcff,.1,.3),
    glass=finish("Polar glass",0x08305b,.5,.13), glow=finish("Visor",0x75fbff,.1,.2,0x00efff),
    tail=finish("Beacon",0xff532b,.1,.2,0xff2100);
  function part(m,g,x=0,y=0,z=0,roll=0,yaw=0){
    g.deleteAttribute("uv");
    batches.get(m).push(g.rotateZ(roll).rotateY(yaw).translate(x,y,z));
  }
  const bar=(m,x,y,z,w,h,l,r,a)=>part(m,new T.BoxGeometry(w,h,l),x,y,z,r,a);
  part(carbon,shell([[-2.3,.42,.06,.06],[-1,.39,.48,.2],[.7,.35,.65,.22],[1.72,.42,.42,.17]]));
  part(paint,shell([[-2.43,.51,.07,.045],[-2.1,.51,.29,.14],[-.8,.57,.55,.27],[.35,.58,.7,.32],[1.25,.59,.59,.24],[1.72,.58,.41,.12]]));
  part(white,shell([[-2.39,.55,.04,.03],[-1.6,.69,.13,.047],[-.8,.81,.15,.056],[.1,.9,.19,.04]]));
  part(glow,shell([[-1.28,.74,.14,.04],[-.68,.8,.42,.12],[.39,.81,.5,.13],[.94,.79,.27,.06]]));
  part(glass,shell([[-1.25,.78,.13,.04],[-.63,.87,.42,.21],[.05,.93,.49,.33],[.5,.92,.45,.28],[.98,.82,.24,.08]]));
  for(const side of [-1,1]){
    const ski=side*1.03;
    part(silver,shell([[-2.36,.39,.045,.032],[-2.09,.17,.13,.045],[-1.65,.07,.155,.06],[1.7,.07,.16,.06],[2.26,.17,.14,.045]]),ski);
    part(paint,shell([[-2.34,.425,.04,.024],[-2,.19,.13,.05],[-1.5,.13,.14,.06],[1.65,.12,.145,.04],[2.23,.21,.14,.05]]),ski);
    for(const z of [-.93,.92]){
      bar(carbon,side*.78,.32,z,.76,.14,.29,-side*.32,-side*.34);
      bar(silver,side*.81,.39,z,.73,.05,.13,-side*.32,-side*.34);
    }
    part(white,shell([[-1.55,.3,.06,.08],[-.64,.44,.18,.22],[.68,.54,.28,.29],[1.72,.55,.23,.24],[2,.53,.18,.17]]),ski);
    part(paint,shell([[-1.24,.45,.05,.04],[.43,.73,.21,.16],[1.4,.76,.24,.2],[2.09,.91,.14,.05]]),ski);
    bar(carbon,ski,.51,2,.32,.23,.045);
    bar(glow,ski,.54,2.03,.265,.065,.035);
    bar(tail,ski,.91,2.09,.22,.048,.027);
    bar(white,side*.61,.65,1.23,.97,.1,.38,side*.12,-side*.4);
    for(let i=0;i<5;i++) bar(carbon,ski,.91+i*.006,.84+i*.12,.29,.026,.055,0,-side*.22);
    bar(glow,side*.52,.59,-.3,.045,.05,1.05,0,side*.125);
    bar(carbon,side*.3,.82,1.31,.07,.58,.23,side*.32);
  }
  bar(carbon,0,1.09,1.45,1.43,.07,.28);
  bar(paint,0,1.13,1.43,1.46,.055,.28);
  bar(tail,0,1.09,1.6,1.28,.045,.03);
  bar(carbon,0,.48,1.73,.72,.24,.04);
  bar(glow,0,.52,1.76,.64,.055,.04);
  for(const [material,pieces] of batches){
    const mesh=new T.Mesh(mergeGeometries(pieces),material);
    mesh.name=material.name;
    dart.add(mesh);
    pieces.forEach(g=>g.dispose());
  }
  return dart;
}
