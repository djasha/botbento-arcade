// Additional rigid pieces share the operator's skin, depth pass and draw call.
// Dimensions are millimetres in the original T pose. Build once per source LOD.
import { BufferAttribute, BufferGeometry, Vector3, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";

const cache = new WeakMap();
const { cos, sin, PI, abs } = Math, tau = 2 * PI;
// sRGB and finish. The body shader distinguishes webbing, polymer, machined
// metal, coated glass and backlit indicators without another material slot.
const rubber = [21,24,26,1], shell = [54,60,61,2], edge = [90,94,91,3],
  steel = [132,132,117,3], strap = [64,66,61,1], lining = [29,31,33,1],
  glass = [16,33,43,4], amber = [126,56,13,4], signal = [238,138,45,5];

function build(id, far) {
  const vertices = [], indices = [];
  const street = id===5 || id===6, field = id<5, hood = id===1 || id===4;
  const paint = id===12 || id===4 ? [103,94,69,2] : id===6 ? [89,42,37,2] :
    id===5 ? [57,52,68,2] : id===10 || id===13 ? [143,148,145,2] : shell;
  const web = id===12 || id===4 ? [91,83,59,1] : id===9 ? [35,41,57,1] :
    id===13 ? [70,78,89,1] : [49,54,55,1];
  const trim = id===5 ? [159,117,230,5] : id===8 || id===3 ? [61,183,190,5] :
    id===10 ? [226,79,146,5] : id===13 ? [116,181,214,5] : signal;
  let bone = 5;

  // Parametric surfaces, with seam normals shared around closed sections.
  function surface(cols, rows, material, point, loop=false) {
    const start=vertices.length, stride=cols+1;
    for (let j=0;j<=rows;j++) for (let i=0;i<=cols;i++) {
      const u=i/cols, v=j/rows, [x,y,z,shade=1]=point(u,v,i,j);
      const p=vertices.push({x,y,z,u,v,shade,bone,material,n:new Vector3()})-1;
      if (i && j) {
        const a=p-stride-1;
        triangle(a,a+1,p); triangle(a,p,p-1);
      }
    }
    if (loop) for (let j=0;j<=rows;j++) {
      const a=vertices[start+j*stride].n, b=vertices[start+j*stride+cols].n;
      b.copy(a.add(b));
    }
  }
  const ab=new Vector3(), ac=new Vector3();
  function triangle(i,j,k) {
    const a=vertices[i], b=vertices[j], c=vertices[k];
    ab.subVectors(b,a).cross(ac.subVectors(c,a)).normalize();
    if (!ab.lengthSq()) return;
    a.n.add(ab); b.n.add(ab); c.n.add(ab);
    indices.push(i,j,k);
  }
  // Chamfered housings with a return at the back and a narrow worn lip.
  function plate(m,x,y,z,w,h,d,turn=0,bank=0,cut=.18) {
    const r=Math.min(w,h)*cut, a=w/2, b=h/2;
    const outline=[[a,-b+r],[a,b-r],[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r],[-a+r,-b],[a-r,-b]];
    const profile=far || Math.min(w,h)<10?[[1,-.5,.5],[1,.5,.87],[0,.5,1]]:
      [[1,-.5,.46],[1,.31,.84],[.92,.5,1.2],[.86,.5,.93],[0,.5,1]];
    surface(8,profile.length-1,m,(_u,_v,i,j)=>{
      const [k,depth,s]=profile[j], [l,t]=outline[i%8], u=k*(l*cos(bank)-t*sin(bank)), v=k*(t*cos(bank)+l*sin(bank));
      return [x+u*cos(turn)+d*depth*sin(turn),y+v,z-u*sin(turn)+d*depth*cos(turn),s];
    },true);
  }
  // Lathed sockets, annular lens bezels and recessed screw heads.
  function dial(m,x,y,z,r,d,turn=0,n=12,hole=0) {
    const start=vertices.length;
    const rings = r<5 ? [[1,-1,.44],[.94,0,1.2],[0,0,.67]] :
      m[3]===4 ? [[1,-1,.55],[.99,0,.9],[0,0,1]] :
      [[1,-1,.42],[1,-.14,.84],[.91,0,1.4],[.82,0,1],[hole,0,.8]];
    surface(n,rings.length-1,m,(u,v,i,j)=>{
      const [a,b,s]=rings[j], dx=r*a*cos(tau*u);
      return [x+dx*cos(turn)+d*b*sin(turn),y+r*a*sin(tau*u),z-dx*sin(turn)+d*b*cos(turn),s];
    },true);
    if (m[3]===4) for (let j=start;j<vertices.length;j++) {
      const p=vertices[j];
      p.u=.5+(.5*rings[Math.floor((j-start)/(n+1))][0])*cos(tau*p.u);
      p.v=.5+(p.y-y)/(2*r);
      p.n.set(sin(turn),0,cos(turn));
    }
  }
  function cable(m,points,r) {
    const axis=new Vector3(), side=new Vector3(), vertical=new Vector3(), up=new Vector3(0,1,0), forward=new Vector3(0,0,1);
    const path=points.map(p=>new Vector3(...p));
    surface(6,points.length-1,m,(u,v,i,j)=>{
      const p=path[j];
      if (!i) {
        axis.subVectors(path[Math.min(j+1,path.length-1)],path[Math.max(j-1,0)]).normalize();
        side.crossVectors(axis,abs(axis.y)>.94?forward:up).normalize();
        vertical.crossVectors(axis,side);
      }
      const a=cos(u*tau)*r,b=sin(u*tau)*r;
      return [p.x+a*side.x+b*vertical.x,p.y+a*side.y+b*vertical.y,p.z+a*side.z+b*vertical.z];
    },true);
  }
  function shield(m,w,y,h,depth,curve) {
    function rim(u,v) {
      const a=u*2-1, t=v*2-1, x=a*(1-.065*t**6);
      const bridge=13*Math.max(0,1-abs(a)*3.5)*(1-v)**3;
      return [x*w,y+t*h*.5-7*x*x+bridge,depth-curve*x*x-4*t*t,.55+.45*sin(PI*v)**.4];
    }
    surface(far?8:24,far?2:6,m,rim);
    if (far || m!==rubber) return;
    // Return the four edges of the gasket into the hood. The sides are
    // visible from behind when the player turns the model in the studio.
    function bevel(u,v,k) {
      const [x,y0,z]=rim(u,v);
      return [x*(1-.17*k),y0,z-49*k,1-.6*k];
    }
    for (const s of [0,1]) {
      surface(24,1,m,(u,v)=>bevel(u,s,s?v:1-v));
      surface(1,6,m,(u,v)=>bevel(s,v,s?u:1-u));
    }
  }

  if (street) {
    // A rubber seal under the lens and a vented half-mask.
    shield(rubber,121,1686,92,167,97);
    shield(id===6?[65,25,16,4]:[40,29,59,4],116,1687,74,172,91);
    surface(far?8:24,far?3:8,lining,(u,v)=>{
      const a=(u-.5)*2.9, r=1-.27*(1-v)**3, ridge=cos(a*4+v*5)*2;
      return [sin(a)*(126+ridge)*r,1537+v*127+28*abs(sin(a))*(1-v)+10*cos(a*2)*v,17+(140+ridge)*r*cos(a),.62+.28*v];
    });
    plate(shell,0,1600,155,73,78,19,0,0,.32);
    if (!far) {
      plate(rubber,0,1601,164,54,54,7,0,0,.24);
      // Forehead strap links the two mounts above the goggle seal.
      surface(24,4,web,(u,v)=>{
        const a=(u-.5)*PI, r=1-v*.12+.02*sin(v*PI);
        return [r*114*sin(a),1723+v*25-14*sin(a)**2,r*144*cos(a)-1,.55+.5*sin(v*PI)];
      });
      plate(rubber,0,1741,135,52,19,11);
      plate(edge,0,1741,141,41,12,3);
      for(let i=-2;i<=2;i++) plate(lining,i*7,1741,143,3,6,2,0,-.36);
      for (let k=-2;k<=2;k++) plate(edge,0,1601+k*9,169,41-abs(k)*6,3,3);
      for (const s of [-1,1]) {
        const a=s*.65;
        dial(rubber,s*72,1602,142,30,24,a,18);
        dial(paint,s*74,1602,145,26,7,a,18);
        dial(lining,s*76,1602,148,20,6,a,18);
        for (let k=-2;k<=2;k++) plate(shell,s*78,1602+k*6,151,27-k*k*3,3,4,a);
        plate(paint,s*116,1682,89,30,48,16,s*1.15);
        plate(trim,s*124,1692,94,14,3,4,s*1.15);
      }
    }
  }
  if (id===2 || id===4) {
    plate(paint,0,1598,142,74,67,14,0,0,.29);
    plate(lining,0,1598,149,59,54,6,0,0,.25);
    for (let j=-2;j<=2;j++) plate(edge,0,1598+j*8,153,46-j*j*3,4,4);
  }
  if (field && id!==1 && id!==3) {
    // Cover the irregular cut line between the frame and the original glass.
    shield(rubber,112,1685,id===2?101:85,id===2?152:148,id===2?34:47);
    shield(id===0?amber:glass,104,1686,id===2?83:67,id===2?158:154,id===2?32:44);
  }
  if (id===8) {
    // Knitted crown and a rolled cuff fitted over the fringe.
    surface(36,7,lining,(u,v)=>{
      const a=u*tau,t=v*PI*.5;
      return [117*sin(a)*cos(t),1722+104*sin(t),6+152*cos(a)*cos(t)];
    },true);
    surface(40,5,web,(u,v)=>{
      const a=u*tau, r=1-.17*v*v+.047*sin(PI*v);
      return [r*119*sin(a),1713+v*62-11*sin(a)**2,6+r*153*cos(a),.53+.48*sin(PI*v)**.4];
    },true);
    plate(lining,0,1745,163,56,26,7);
    for(let i=-1;i<=1;i++) plate(trim,i*9,1745,167,4,10,2,0,-.36);
  }
  if (id===9) {
    // Kade's jaw guard continues the laced plates on his shoulder.
    surface(18,6,rubber,(u,v)=>{
      const a=(u-.5)*2.2, r=.79+.21*v;
      return [100*r*sin(a),1548+89*v+23*a*a*(1-v),34+161*r*cos(a),.62+.34*v];
    });
    for (let i=0;i<4;i++) {
      const k=1-i*.094;
      for (const s of [-1,1]) {
        plate(shell,s*31*k,1622-i*16,184-i*6,70*k,14,11,s*.5,s*.12);
        dial(i===0?signal:steel,s*53*k,1624-i*16,182-i*5,2.6,7,s*.5,8);
      }
    }
  }
  if (id===12 || id===1) {
    // The front glass sits inside a machined ring. Keep the old emitters
    // behind the objective, leaving only an amber or blue pilot light.
    const twin=id===12, z=twin?190:204, y=twin?1690:1681;
    for(const s of [-1,1]) {
      const x=s*(twin?52:43), a=twin?s*.28:0;
      dial(rubber,x,y,z,39,55,a,18);
      dial(twin?amber:glass,x,y,z+3,32,9,a,24);
      if (!far) {
        dial(edge,x,y,z+4,37,8,a,24,.80);
        dial(rubber,x,y,z+6,34,8,a,24,.85);
        for(let k=0;k<8;k++){
          const t=k*PI/4;
          dial(k===1?trim:steel,x+32*cos(t),y+32*sin(t),z+8-32*cos(t)*sin(a),1.7,3,a,6);
        }
      }
    }
  }
  if (!far) {
    if (field && !hood) {
      // Retention bolts, locking tabs, helmet rails and tethered mount.
      const z=id===2?12:0;
      plate(rubber,0,1757,147+z,42,37,7);
      plate(edge,0,1758,151+z,31,22,6);
      plate(lining,0,1758,155+z,22,13,4);
      for (const s of [-1,1]) {
        dial(steel,s*23,1772,142+z,4,8,0,8);
        for(let k=0;k<3;k++) plate(shell,s*122,1723,k*26-8,21,14,9,s*1.48);
        cable(rubber,[[24*s,1761,141+z],[57*s,1758,124+z],[83*s,1751,105+z],[103*s,1738,77+z],[122*s,1721,24]],3);
        if(id!==2) plate(paint,s*68,1612,117,36,60,10,s*.67,s*.24);
        if(id!==2) dial(edge,s*72,1625,125,4,10,s*.67,8);
      }
    }
    // A radio headset and boom follow the head rather than the chest.
    if (street || [7,8,12].includes(id)) {
      const width=id===7?85:id===8?112:id===12?122:118;
      for (const s of [-1,1]) {
        const x=width*s, a=PI*.5*s;
        plate(rubber,x,1655,0,94,113,39,a,0,.34);
        plate(paint,x+s*17,1654,0,77,95,27,a,0,.28);
        plate(lining,x+s*32,1652,-6,42,58,7,a);
        dial(edge,x+s*32,1651,27,9,9,a);
        if (street || id===7) {
          const top=id===7?1807:1826;
          cable(lining,[[x+s*13,1677,4],[x+s*7,1732,2],[x*.9,top-63,-2],[x*.74,top-33,-8],[x*.42,top-9,-12],[0,top,-12]],8);
        }
      }
      cable(rubber,[[-width-22,1652,29],[-width-24,1618,66],[-width+5,1591,129],[-71,1583,171],[-42,1588,181]],3);
      plate(lining,-38,1588,182,39,17,15,-.18,0,.4);
    }
    bone=3;
    if (id===10 || id===11) {
      // Ribbed pressure seal between the helmet and the exoshell.
      surface(24,8,lining,(u,v)=>{
        const a=u*tau, r=114-20*v+5*cos(8*PI*v);
        return [r*sin(a),1463+91*v,r*cos(a)-9,.77+.23*cos(8*PI*v)];
      },true);
    }
    if (id>=5 && id<=9) {
      // Folded fabric at the join between the jacket and the neck.
      surface(26,12,id===6?[60,32,32,1]:web,(u,v)=>{
        const a=u*tau, f=sin(14*v+1.6*sin(3*a)+a);
        const r=1.13-.33*v+.038*f-.39*(1-v)**8-.11*v**8;
        return [126*r*sin(a),1428+v*129+10*sin(3*a+4*v)-12*cos(a),138*r*cos(a)-7,(.72+.24*f)*(.45+.55*sin(PI*v)**.35)];
      },true);
    }
    // Carrier harness. The radio, webbing and its load stay below the stock.
    const z=field?137:id===12?159:id===11?171:130;
    const exo=id===10 || id===11 || id===13;
    for (const s of [-1,1]) {
      const turn=s*.43;
      if (!field) plate(web,s*121,1390,z-16,52,164,23,turn,-s*.12);
      plate(lining,s*127,1420,z-6,59,55,16,turn);
      plate(edge,s*131,1420,z+2,52,42,9,turn);
      plate(rubber,s*134,1420,z+7,39,30,8,turn);
      plate(web,s*135,1420,z+10,24,34,5,turn);
      plate(steel,s*135,1416,z+13,39,6,6,turn);
    }
    if (!field) {
      if (exo) {
        const width=id===11?146:119;
        for (const s of [-1,1]) {
          plate(lining,s*width*.5,1348,z+13,width,124,48,.18*s,s*.2,.2);
          plate(paint,s*width*.54,1349,z+38,width-9,107,15,.18*s,s*.2,.19);
          for (let i=0;i<4;i++)
            plate(i===3?trim:rubber,s*(width*.76-i*10),1365-i*2,z+45+i*2,6,34,6,.18*s,-s*.32);
          dial(steel,s*width*.84,1333,z+43,4,7,s*.18,8);
        }
        plate(edge,0,1341,z+52,38,90,14,0,0,.42);
        plate(rubber,0,1341,z+61,27,70,8,0,0,.34);
        plate(trim,0,1349,z+66,6,32,4);
      } else {
        plate(web,0,1293,z+6,268,237,48,0,0,.16);
        for (let j=0;j<3;j++) plate(strap,0,1286+j*31,z+33,237,19,11);
        for (let j=-2;j<=2;j++) plate(lining,j*44,1320,z+40,7,89,5);
        plate(lining,0,1384,z+34,104,27,13);
        for (let j=-1;j<=1;j++) plate(trim,j*15,1384,z+41,6,12,3,0,-.48);
      }
      plate(lining,-165,1346,-68,61,174,95);
      cable(rubber,[[-181,1416,-49],[-193,1504,-65],[-208,1640,-92]],4);
      plate(edge,-181,1434,-49,16,26,15);
    }
    bone=2;
    if (!field && !exo) for (let j=-1;j<=1;j++) {
      const x=j*81, d=z+66;
      plate(web,x,1182,d-30,77,145,57,0,0,.13);
      plate(strap,x,1186,d,73,86,13);
      plate(lining,x,1186,d+7,23,102,7);
      plate(edge,x,1168,d+11,27,24,6);
      plate(rubber,x,1168,d+15,20,14,5);
      plate(web,x,1157,d+19,12,26,4);
    }
  }
  return {vertices,indices};
}

// The GLBs store normalized coordinates, with a different uniform scale and
// offset in each inverse bind. Append in that space without modifying the GLB.
export function fieldGear(source,id,far,bind) {
  const src=source.geometry;
  if (far && id!==5 && id!==6) return src;
  if (cache.has(src)) return cache.get(src);
  const {vertices,indices}=build(id,far);
  if (!vertices.length) return src;
  const g=new BufferGeometry(), count=src.attributes.position.count;
  for (const [name,a] of Object.entries(src.attributes)) {
    const size=a.itemSize, out=new a.array.constructor((count+vertices.length)*size);
    if (a.isInterleavedBufferAttribute) {
      for (let i=0;i<count;i++) for (let j=0;j<size;j++) out[i*size+j]=a.array[i*a.data.stride+a.offset+j];
    } else out.set(a.array);
    g.setAttribute(name,new BufferAttribute(out,size,a.normalized));
  }
  const {position,normal,uv,skinIndex,skinWeight,_detail}=g.attributes;
  const order=source.skeleton.bones.map(b=>b.name);
  const root=source.skeleton.boneInverses[order.indexOf("pelvis")].elements;
  const k=root[0], ox=root[12]+bind[0][0], oy=root[13]+bind[0][1], oz=root[14]+bind[0][2];
  const joints=["pelvis","spine_01","spine_02","spine_03","neck_01","head"].map(n=>order.indexOf(n));
  vertices.forEach(({x,y,z,u,v,n,shade,bone,material:[red,green,blue,finish]},j)=>{
    const i=count+j;
    position.setXYZ(i,(x*.001-ox)/k,(y*.001-oy)/k,(z*.001-oz)/k);
    if (!n.lengthSq()) n.set(0,0,1);
    n.normalize(); normal.setXYZ(i,n.x,n.y,n.z);
    uv.setXY(i,u,v);
    // Only x/y participate in skinning. Joint numbers below 32 are reserved
    // for imported bones. The rigid kit uses w to select a surface finish.
    skinIndex.setXYZW(i,joints[bone],0,0,32+finish);
    skinWeight.setXYZW(i,1,0,0,0);
    _detail.setXYZ(i,Math.min(1,red*shade/255),Math.min(1,green*shade/255),Math.min(1,blue*shade/255));
  });
  let base=src.index.array;
  if (id===5 || id===6 || id===9) {
    // The zip, eyes and teeth under the respirators use the body half
    // of the street chart. Kade's tusks use swatch 8 on the cyber chart.
    const keep=[];
    for (let j=0;j<base.length;j+=3) {
      const i=base[j];
      if (skinIndex.getX(i)===joints[5]) {
        const u=uv.getX(i) % .5;
        if (u>.25 && (id!==9 || (u<.28125 && uv.getY(i)*3 % 1>.94))) continue;
      }
      keep.push(base[j],base[j+1],base[j+2]);
    }
    base=keep;
  }
  const index=new Uint16Array(base.length+indices.length);
  index.set(base);
  indices.forEach((v,i)=>index[base.length+i]=v+count);
  g.setIndex(new BufferAttribute(index,1));
  cache.set(src,g);
  return g;
}

// One shared, mip-filtered 64 KiB tile. RG carry crossed yarns and grain,
// B carries fine scuffs and A the lower-frequency variation in the dye.
let tile, users=0;
export function materialTile(material) {
  if (!tile) {
    const size=128, bytes=new Uint8Array(size*size*4);
    let seed=193;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
      const i=4*(y*size+x), a=tau*x/size, b=tau*y/size;
      bytes[i]=127+69*sin(32*a+8*b)+104*(random()-.5);
      bytes[i+1]=127+69*cos(32*b-8*a)+104*(random()-.5);
      bytes[i+2]=random()>.987?random()*248:0;
      bytes[i+3]=128+36*sin(2*a+sin(3*b))+27*cos(5*b+4*a)+22*sin(7*a-b)+82*(random()-.5);
    }
    for(let j=0;j<70;j++) {
      const x=random()*size,y=random()*size,dx=random()-.5,dy=random()-.5;
      const length=5+random()*42;
      for(let k=0;k<length;k++) {
        const i=4*((Math.round(x+dx*k)&127)+size*(Math.round(y+dy*k)&127));
        bytes[i+2]=sin(PI*k/length)*(98+random()*140);
      }
    }
    tile=new DataTexture(bytes,size,size);
    tile.wrapS=tile.wrapT=RepeatWrapping;
    tile.minFilter=LinearMipmapLinearFilter; tile.magFilter=LinearFilter;
    tile.generateMipmaps=true; tile.needsUpdate=true;
  }
  users++;
  function release() {
    material.removeEventListener("dispose",release);
    if (!--users) { tile.dispose(); tile=null; }
  }
  material.addEventListener("dispose",release);
  return tile;
}
