import * as T from "three";
import { meta } from "./meta.js";

// Loft rounded chines through stations [depth, half-width, half-height, rise, sweep].
function shell(stations,side){
  const points=[],indices=[],n=16;
  const profile=t=>Math.sign(t)*Math.abs(t)**.7;
  stations.forEach(([z,w,h,y,x=0],row)=>{
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n;
      points.push(side*x+w*profile(Math.cos(a)),y+h*profile(Math.sin(a)),z);
      const p=row*n+i,q=row*n+(i+1)%n;
      if(row)indices.push(p-n,q-n,p,p,q-n,q);
    }
  });
  const last=(stations.length-1)*n;
  for(let i=1;i<n-1;i++)indices.push(0,i+1,i,last,last+i,last+i+1);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function createAsset(accent=meta.accent){
  const root=new T.Group();
  root.name=meta.assetName;
  const finish=(color,metalness,roughness,emissive=0)=>new T.MeshStandardMaterial({color,metalness,roughness,emissive});
  const paint=finish(accent,.22,.24), ceramic=finish(0xecf5ff,.28,.24);
  const carbon=finish(0x19213c,.65,.31),glass=finish(0x183960,.76,.11);
  const cyan=finish(0x83ffff,.1,.2,0x00ecff),lime=finish(0xeaff96,.1,.2,0xabff00);
  paint.name="Blade enamel";
  function add(name,g,m,x=0,y=0,z=0){
    const part=new T.Mesh(g,m);
    part.name=name;
    part.position.set(x,y,z);
    root.add(part);
    return part;
  }
  add("Keel",shell([[-2,.06,.05,.04],[-1,.57,.2,.03],[.64,.94,.34,0],[1.8,.47,.2,.06]],1),carbon);
  add("Livery",shell([[-2.1,.08,.05,.12],[-.9,.61,.18,.19],[.45,.85,.22,.18],[1.55,.53,.11,.29]],1),paint);
  add("Ceramic cockpit",shell([[-1.88,.06,.04,.19],[-.73,.53,.21,.31],[.38,.68,.31,.34],[1.42,.38,.16,.35]],1),ceramic);
  add("Obsidian",shell([[-1.41,.07,.03,.36],[-.58,.41,.17,.49],[.18,.49,.25,.56],[.74,.38,.16,.53],[1,.2,.08,.47]],1),glass);
  for(const s of [-1,1]){
    add("Wing",shell([[-.84,.11,.04,0,.57],[.26,.74,.11,0,1],[1.33,.51,.09,.04,1]],s),ceramic);
    add("Stabilizer",shell([[-2.85,.025,.04,-.02,1],[-1.52,.18,.13,0,1.18],
      [.33,.36,.23,.08,1.36],[1.44,.42,.34,.12,1.36]],s),paint);
    add("Inlay",shell([[-2.53,.018,.012,.04,1.04],[-.36,.073,.04,.2,1.29],
      [.69,.14,.07,.33,1.36],[1.38,.11,.05,.42,1.36]],s),carbon);
    add("Fin",shell([[.34,.025,.025,.21,1.55],[1.24,.09,.29,.46,1.73],[1.64,.045,.18,.76,1.97]],s),ceramic);
    add("Drive",shell([[.63,.36,.31,.08],[1.38,.47,.44,.08],[1.82,.41,.39,.08]],1),carbon,1.36*s);
    for(const [z,r,t,m] of [[1.49,.445,.043,paint],[1.8,.39,.032,lime],[1.84,.29,.065,cyan],[1.87,.15,.023,cyan]]){
      add("Ion collar",new T.TorusGeometry(r,t,8,36),m,1.36*s,.08,z);
    }
    for(let i=0;i<4;i++){
      add("Vent",new T.BoxGeometry(.35,.06,.075),carbon,s*.86,.13,.42+i*.16).rotation.y=s*.28;
    }
    add("Tail lamp",new T.BoxGeometry(.39,.057,.055),cyan,s*.24,.14,1.8);
  }
  return root;
}
