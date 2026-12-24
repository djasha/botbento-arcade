// Cyberpunk 2077 Quadra-style dark obsidian/crimson vehicles. Run from the
// repo root after installing the authoring tools outside the app:
// export TOOLS=$HOME/.cache/botbento-scratch/vehicle-tools
// npm i --prefix "$TOOLS" @gltf-transform/{core,extensions,functions}@4.3.0 meshoptimizer@0.25.0 sharp@0.35.6
// node scripts/blockzero/vehicles_mesh.mjs
import * as T from 'three';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
const tool=createRequire(resolve(process.env.TOOLS??'.','package.json'));
const {Document,NodeIO}=tool('@gltf-transform/core');
const {ALL_EXTENSIONS,EXTTextureWebP}=tool('@gltf-transform/extensions');
const {meshopt,weld,dedup}=tool('@gltf-transform/functions');
const {MeshoptEncoder}=tool('meshoptimizer'), sharp=tool('sharp');
await MeshoptEncoder.ready;
const doc=new Document(), scene=doc.createScene('Motor pool'), buffer=doc.createBuffer();
doc.createExtension(EXTTextureWebP).setRequired(true);
const tau=Math.PI*2, {cos,sin,abs}=Math, sides=[-1,1];

// Eight UV islands: matte clearcoat, brushed gunmetal, smoked ballistic glass,
// woven carbon, rubber tyre tread, radiator grill, brake/exhaust heat,
// and crimson/amber LED emitters. Vertex RGB tints each island.
const W=512,H=256, pixels=()=>Buffer.alloc(W*H*3);
const orm=pixels(), normal=pixels(), color=pixels(), glow=pixels();
const byte=x=>Math.round(Math.max(0,Math.min(x,255)));
for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
  const i=3*(y*W+x), k=(y>>7)*4+(x>>7), u=x%128,v=y%128;
  const grain=sin(731*x+239*y+sin(177*y)*17);
  const weave=sin((u+v)*.84)*sin((u-v)*.84);
  const tread=(v+abs(u-64)*.54)%13<2 || abs(u-64)%32<3;
  const vent=(u+6*Math.floor(v/10))%12<10 && v%10<8;
  const scratch=sin(x*2.1+y*.7)*sin(x*.3-y*1.9)*.15;
  const detail=[grain*.006+scratch*.3,sin(v*3)*.028+scratch*.2,0,weave*.26,tread?-.85:0,vent?-1:0,0,0][k];
  // Darker base luminance for matte-black obsidian palette
  const light=[58,72,38,48,42,36,180,220][k]+detail*60;
  color.set([byte(light),byte(light),byte(light)],i);
  // Higher roughness for matte finish, lower metalness for stealth look
  orm.set([255,byte([148,112,55,135,195,158,54,65][k]-detail*28),[122,188,145,68,4,76,206,0][k]],i);
  normal.set([byte(128+58*detail),byte(128-39*detail),255],i);
  // Slot 6 = blazing crimson tail LEDs, slot 7 = cool white/amber headlights
  glow.set(k===6?[255,18,8]:k===7?[220,240,255]:[0,0,0],i);
}
async function texture(name,data) {
  const webp=await sharp(data,{raw:{width:W,height:H,channels:3}}).webp({quality:88}).toBuffer();
  return doc.createTexture(name).setImage(webp).setMimeType('image/webp');
}
const armour=doc.createMaterial('Ceramic / titanium').setDoubleSided(true)
  .setBaseColorTexture(await texture('Finish',color)).setNormalTexture(await texture('Relief',normal))
  .setMetallicRoughnessTexture(await texture('Surface',orm)).setEmissiveTexture(await texture('Afterglow',glow)).setEmissiveFactor([1,1,1]);
const lights=doc.createMaterial('Diodes').setDoubleSided(true).setMetallicFactor(0);
// Dark obsidian / charcoal cyberpunk palette — ZERO bright white, ZERO toy blue
const obsidian=[0x111418,0], gunmetal=[0x2a3340,1], black=[0x0d1117,3], deep=[0x080c12,5],
      carbon=[0x1c2128,0], titanium=[0x3d4a56,1], glass=[0x0a1c24,2],
      rubber=[0x1a1e24,4], hot=[0xff3a0a,6], led=[0xeef4ff,7],
      crimson=[0xff1a0a,0], red=[0xff0808,0], amber=[0xff6610,0], white=[0xdde8f0,0],
      chrome=[0x6a7a88,1], darkchrome=[0x3a4a56,1];
const V=a=>new T.Vector3(...a), mix=(a,b,t)=>a+(b-a)*t;
let parts=[];
function paint(g,[hex,slot]) {
  const c=new T.Color(hex), {position:p,uv}=g.attributes;
  const rgb=new Float32Array(p.count*3);
  for(let j=0;j<p.count;j++) {
    c.toArray(rgb,3*j);
    uv.setXY(j,(slot%4+.04+.92*uv.getX(j))/4,((slot>>2)+.04+.92*uv.getY(j))/2);
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3));
  parts.push(g);
}
function grid(mat,nu,nv,point) {
  const p=[],uv=[],idx=[];
  for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++) {
    const a=j*(nu+1)+i,b=a+nu+1;
    const xyz=point(i/nu,j/nv,i,j);
    if(xyz.length!==3 || !xyz.every(Number.isFinite)) throw Error("Bad profile");
    p.push(...xyz); uv.push(i/nu,j/nv);
    if(i<nu&&j<nv) idx.push(a,a+1,b,b,a+1,b+1);
  }
  const triangles=[];
  for(let i=0;i<idx.length;i+=3) {
    const [a,b,c]=idx.slice(i,i+3).map(k=>new T.Vector3().fromArray(p,k*3));
    if(b.sub(a).cross(c.sub(a)).lengthSq()>1e-18) triangles.push(idx[i],idx[i+1],idx[i+2]);
  }
  const g=new T.BufferGeometry().setIndex(triangles);
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.computeVertexNormals(); paint(g,mat);
}
function loft(mat,rows,cap=true) {
  const n=rows[0].length;
  grid(mat,n,rows.length-1,(_,__,i,j)=>rows[j][i%n]);
  if(cap) for(const row of [rows[0],rows.at(-1)]) {
    const center=row.reduce((v,p)=>v.add(V(p)),new T.Vector3()).divideScalar(n);
    grid(mat,n,1,(_,__,i,j)=>j?row[i%n]:center.toArray());
  }
}
const profile=[[-.8,0],[.8,0],[.95,.08],[1,.24],[1,.64],[.93,.88],[.77,.975],[.41,1],[0,1.01],[-.41,1],[-.77,.975],[-.93,.88],[-1,.64],[-1,.24],[-.95,.08]];
function hull(mat,frames) {
  loft(mat,frames.map(([z,w,b,t,x=0])=>profile.map(([a,h])=>[x+w*a,mix(b,t,h),z])));
}
function rail(mat,points,r,depth=r,n=6) {
  const pts=points.map(V);
  let axis;
  loft(mat,pts.map((p,i)=>{
    const d=pts[Math.min(i+1,pts.length-1)].clone().sub(pts[Math.max(0,i-1)]).normalize();
    axis??=abs(d.y)>.91?V([1,0,0]):V([0,1,0]);
    const cross=new T.Vector3().crossVectors(d,axis).normalize();
    axis=new T.Vector3().crossVectors(cross,d).normalize();
    return Array.from({length:n},(_,k)=>p.clone().addScaledVector(axis,r*cos(tau*k/n)).addScaledVector(cross,depth*sin(tau*k/n)).toArray());
  }));
}
const link=(m,a,b,...s)=>rail(m,[a,b],...s);
function ellipse(mat,p,size,seg=16) {
  paint(new T.SphereGeometry(1,seg,Math.floor(seg*.6)).scale(...size).translate(...p),mat);
}
function lathe(mat,p,axis,profile,n=24) {
  grid(mat,n,profile.length-1,(u,_,i,j)=>{
    const [h,r]=profile[j], a=tau*u, v=p.slice();
    v[axis]+=h; v[(axis+1)%3]+=r*cos(a); v[(axis+2)%3]+=r*sin(a);
    return v;
  });
}
function disc(m,p,axis,r,h,n=16) {
  lathe(m,p,axis,[[-h/2,0],[-h/2,r*.94],[-h*.33,r],[h*.33,r],[h/2,r*.94],[h/2,0]],n);
}
function ring(m,p,axis,r,h,w,n) {
  lathe(m,p,axis,[[-h,r-w],[-h,r+w*.55],[-h*.62,r+w],[h*.62,r+w],[h,r+w*.55],[h,r-w],[-h,r-w]],n);
}
function emit(name,pos=[0,0,0],led=false) {
  const attrs={position:[],normal:[],uv:[],color:[]}, indices=[];
  for(const g of parts) {
    const start=attrs.position.length/3;
    for(const key in attrs) attrs[key].push(...g.attributes[key].array);
    for(const index of g.index.array) indices.push(index+start);
  }
  const accessor=(type,data)=>doc.createAccessor().setType(type).setArray(data).setBuffer(buffer);
  const primitive=doc.createPrimitive().setMaterial(led?lights:armour)
    .setIndices(accessor('SCALAR',new Uint32Array(indices)));
  for(const [key,semantic] of Object.entries({position:'POSITION',normal:'NORMAL',uv:'TEXCOORD_0',color:'COLOR_0'})) {
    primitive.setAttribute(semantic,accessor(key==='uv'?'VEC2':'VEC3',new Float32Array(attrs[key])));
  }
  const mesh=doc.createMesh(name).addPrimitive(primitive);
  scene.addChild(doc.createNode(name).setTranslation(pos).setMesh(mesh));
  parts=[];
  return mesh;
}

function interceptor() {
  // Matte-obsidian widebody wedge coupe: low-slung muscular Quadra-style silhouette
  // Aggressive chiseled fastback with wide fenders and louvered rear deck
  hull(black,[[-2.11,.76,.26,.42],[-1.9,.87,.21,.69],[-1.76,.69,.2,.8],[1.74,.69,.2,.85],[2.07,.9,.27,.77]]);
  // Upper body panels — dark obsidian instead of bright blue
  hull(obsidian,[[-2.07,.84,.41,.76],[-1.93,.94,.34,.87],[-1.76,.92,.32,.91]]);
  hull(obsidian,[[1.76,.94,.32,.99],[1.98,.97,.32,1.05],[2.07,.85,.44,.98]]);
  // Mid-body — dark titanium satin panels
  hull(gunmetal,[[-.8,.88,.26,.92],[-.6,.97,.23,1.01],[.56,.975,.23,1.02],[.8,.89,.26,1]]);
  // Main body sweep — dark carbon fiber instead of frost white
  hull(carbon,[[-2.066,.83,.731,.81],[-1.963,.96,.79,.89],[-1.74,.977,.86,.959],[-1.34,.93,.9,1.005],[-1.04,.928,.87,1.048],[-.66,.948,.72,1.06],[.5,.956,.75,1.09],[1.19,.98,.92,1.12],[1.72,.967,.85,1.11],[2.045,.88,.8,1.05]]);
  // Smoked dark ballistic glass canopy
  const cab=[[-1.137,.873,.97,1.046],[-.87,.853,.98,1.215],[-.49,.787,1,1.427],[-.255,.745,1,1.517],[.04,.733,1,1.56],[.58,.751,1.01,1.543],[.86,.78,1.025,1.48],[1.32,.85,1.04,1.289],[1.79,.903,1.045,1.09]];
  const window=(x,y,z,w)=>[x*w,y,z];
  loft(glass,cab.map(([z,w,b,t])=>[[-w,b,z],[w,b,z],...[1,.91,.875,.81,.69,.43,0,-.43,-.69,-.81,-.875,-.91,-1].map((x,i)=>
    window(x,mix(b,t,[.05,.71,.82,.908,.963,.989,1,.989,.963,.908,.82,.71,.05][i]),z,w))]));
  // Dark roof rail
  hull(obsidian,[[-.37,.609,1.437,1.484],[-.19,.69,1.457,1.558],[.03,.712,1.483,1.589],[.57,.693,1.478,1.568],[.83,.63,1.44,1.516]]);
  // Deep recessed front grille — menacing dark maw
  hull(deep,[[-2.104,.686,.368,.754],[-2.053,.756,.315,.76]]);
  for(let i=-10;i<=10;i++) link(i%3?black:darkchrome,[i*.055,.39,-2.115],[i*.064,.699,-2.119],.012,.019,5);
  rail(black,[[-1,.288,-1.84],[-.87,.266,-2.091],[-.49,.29,-2.13],[0,.282,-2.148],[.49,.29,-2.13],[.87,.266,-2.091],[1,.288,-1.84]],.048,.062);
  link(darkchrome,[-.63,.684,-2.119],[.63,.684,-2.119],.011);
  // Dark front fascia
  hull(black,[[-2.127,.79,.681,.795],[-2.02,.94,.68,.83],[-1.888,.98,.719,.86]]);
  for(const s of sides) {
    const line=(m,path,...dims)=>rail(m,path.map(([x,y,z])=>[s*x,y,z]),...dims);
    // Muscular wide fender arches — dark carbon with gunmetal riveted lips
    for(const z of [-1.27,1.27]) {
      const rows=[];
      for(let i=0;i<=22;i++) {
        const a=mix(-.29,Math.PI+.29,i/22);
        rows.push([[.753,.444],[1.023,.444],[1.056,.46],[1.062,.49],[1.038,.52],[.956,.563],[.817,.568],[.741,.526]].map(([x,r])=>
          [s*x,.447+r*sin(a),z+r*cos(a)]));
      }
      loft(carbon,rows);
      line(black,rows.map(row=>[abs(row[2][0])+.001,row[2][1],row[2][2]]),.022,.018,6);
      for(let i=2;i<=20;i+=4) disc(gunmetal,rows[i][3],0,.013,.012,8);
      // Dark carbon shoulder fills under fenders
      hull(carbon,[-.48,-.28,0,.28,.48].map(d=>[z+d,.145,.816-.23*abs(d),1.039-.27*d*d,s*.853]));
      // Glowing amber brake calipers (visible through dark alloy rims)
      line(hot,[[.989,.31,z+.168],[.991,.414,z+.209],[.991,.536,z+.198],[.989,.573,z+.167]],.044,.038);
    }
    // Dark underbody side rails
    line(black,[[.922,.266,-.897],[1,.241,-.686],[1,.231,.673],[.91,.31,.91]],.081,.071);
    // Subtle amber side marker accents
    line(amber,[[1.058,.303,-.693],[1.062,.299,.383],[1.048,.449,.728]],.016,.018,6);
    // Dark obsidian side skirts with vented air channels
    line(obsidian,[[.944,.618,-.818],[.975,.493,-.53],[.983,.489,.38],[.994,.59,.73]],.119,.02);
    // Dark side pillar/antenna
    line(black,[[.966,.914,.034],[.988,.52,.019],[.996,.422,.021],[.988,.336,.11]],.006,.008);
    line(darkchrome,[[.976,.782,.19],[.978,.79,.36]],.022,.013);
    // Dark roofline rails
    line(black,[[.902,1.024,-.964],[.812,1.072,-.439],[.753,1.08,.127],[.814,1.093,.844],[.908,1.109,1.493]],.022,.025);
    // Dark body contour lines — carbon instead of frost
    line(carbon,[[.913,1.013,-.966],[.741,1.289,-.64],[.64,1.464,-.294],[.601,1.52,-.124],[.636,1.517,.623],[.74,1.401,1],[.927,1.074,1.615]],.043,.044);
    line(black,[[.766,1.051,.103],[.699,1.322,.168],[.621,1.518,.27]],.065,.039);
    line(carbon,[[.734,1.071,.842],[.728,1.334,1.058],[.824,1.103,1.233]],.052,.066);
    line(obsidian,[[.793,1.035,.696],[.66,1.479,.789],[.765,1.331,1.154],[.855,1.071,1.453]],.072,.047);
    // Dark side mirror housings
    line(black,[[.852,1.065,-.646],[1.047,1.133,-.633]],.027);
    ellipse(obsidian,[s*1.021,1.143,-.648],[.119,.051,.087]);
    // Dark trim details
    line(gunmetal,[[.11,.822,-2.065],[.183,.91,-1.941],[.223,.996,-1.608],[.308,1.061,-1.13]],.012,.014);
    line(amber,[[.971,.867,-.635],[.974,.871,-.103],[.976,.876,.465],[.98,.956,.688]],.012,.017);
    for(let j=0;j<4;j++) line(darkchrome,[[.997,.493,-.581+j*.069],[.997,.596,-.514+j*.069]],.013,.012);
    // Dark vented side intakes
    line(obsidian,[[.312,.865,-2.023],[.381,.981,-1.693],[.544,1.057,-1.092]],.028,.102);
    for(let j=0;j<5;j++) line(black,[[.291+j*.031,.995+j*.016,-1.748+j*.109],[.458+j*.031,.997+j*.016,-1.719+j*.109]],.021,.033,6);
    // Deep dark corner intakes
    hull(deep,[[-2.118,.087,.417,.679,s*.767],[-2.056,.117,.394,.721,s*.787],[-1.994,.144,.374,.712,s*.801]]);
    // Dark bumper corner details
    line(carbon,[[.474,.325,-2.123],[.663,.338,-2.115],[.894,.397,-2.042],[.963,.649,-1.949],[.937,.768,-1.948]],.057,.059);
    for(let j=0;j<3;j++) line(darkchrome,[[.66+j*.022,.451+j*.068,-2.108+j*.011],[.796+j*.017,.473+j*.068,-2.102+j*.011]],.014,.047);
    line(amber,[[.535,.342,-2.192],[.791,.362,-2.153]],.014);
    // Exposed twin quad chrome/heat-blued exhaust pipes + dark rear diffuser
    disc(black,[s*.655,.491,2.048],2,.16,.101);
    ring(chrome,[s*.655,.491,2.102],2,.126,.03,.018,24);
    disc(hot,[s*.655,.491,2.112],2,.098,.017);
    // Dark rear wing support
    line(obsidian,[[.796,1.055,1.528],[.883,1.147,1.942]],.038);
  }
  // Aggressive rear carbon diffuser fins
  for(let i=-3;i<=3;i++) link(black,[i*.134,.23,1.58],[i*.134,.358,2.127],.076,.019,6);
  // Rear louvered deck slats
  for(let j=0;j<5;j++) link(black,[-.658,1.372-j*.046,1.18+j*.106],[.658,1.372-j*.046,1.18+j*.106],.017,.057,6);
  // Dark rear wing spoiler
  link(obsidian,[-.958,1.149,1.935],[.958,1.149,1.935],.036,.111);
  // Dark roof bar
  link(black,[-.596,1.598,.096],[.596,1.598,.096],.06,.089);
  emit('rover_body');

  // LIGHTS — razor-sharp blazing crimson LED taillight bars + cold white front slits
  for(const s of sides) {
    // Cold white micro-LED front headlight slits
    rail(led,[[s*.18,.749,-2.139],[s*.595,.76,-2.143],[s*.784,.764,-2.139],[s*.942,.788,-2.025],[s*.981,.817,-1.886]],.018,.017);
    rail(led,[[s*.514,.712,-2.145],[s*.79,.718,-2.136],[s*.91,.74,-2.051]],.009);
    // Amber front turn indicators
    link(amber,[s*1.064,1.135,-.727],[s*.967,1.137,-.734],.009);
    // Roof-mounted subtle markers
    link(s<0?amber:white,[s*.095,1.619,.021],[s*.535,1.619,.021],.021,.019);
    // Side marker strip
    link(white,[s*1.06,.345,-.571],[s*1.06,.351,.385],.008);
    // BLAZING CRIMSON 4-BAR LED TAILLIGHTS — the Cyberpunk 2077 signature
    rail(crimson,[[0,.916,2.091],[s*.818,.916,2.091],[s*.964,.928,1.957],[s*.996,.932,1.787]],.023,.027);
    link(crimson,[s*.514,.844,2.09],[s*.861,.849,2.083],.012);
    // Cold white rear lower accent
    link(led,[0,.676,-2.153],[s*.074,.757,-2.153],.014);
  }
  emit('rover_lights',undefined,true);
  // Nitro/boost exhaust — crimson heat plume instead of cyan
  for(const s of sides) lathe(crimson,[s*.655,0,0],2,[[0,.095],[.17,.11],[.89,.002]],16);
  emit('rover_nitro',[0,.491,2.12],true);
}

function wheels() {
  const hub=[0,0,0];
  // Wide dark rubber tires with sculpted tread
  lathe(rubber,hub,0,[[-.14,.29],[-.155,.329],[-.159,.377],[-.139,.415],[-.106,.428],[.1,.428],[.13,.418],[.15,.389],[.155,.34],[.139,.286],[-.14,.29]],48);
  for(let i=0;i<36;i++) {
    const a=tau*i/36;
    rail(rubber,[-.119,0,.121].map(x=>[x,.428*cos(a+abs(x)*.38),.428*sin(a+abs(x)*.38)]),.008,.014,4);
  }
  // Dark lip ring
  ring(black,hub,0,.29,.139,.016,40);
  ring(darkchrome,[.147,0,0],0,.294,.012,.01,48);
  // Deep-dish forged dark gunmetal alloy rims
  ring(gunmetal,[.062,0,0],0,.204,.012,.046,36);
  disc(deep,[.053,0,0],0,.17,.029);
  for(let k=0;k<10;k++) {
    const a=k*tau/10, polar=(x,r,b)=>[x,r*cos(a+b),r*sin(a+b)];
    // Dark chrome multi-spoke design
    loft(darkchrome,[[.074,.134,.034,.02],[.132,.158,.022,.08],[.256,.145,.018,.21],[.29,.142,.031,.245]].map(([r,x,w,b])=>
      [[-.024,-1],[.005,-1],[.011,-.55],[.011,.55],[.005,1],[-.024,1]].map(([h,t])=>polar(x+h,r,b+w*t/r))));
    link(gunmetal,polar(.103,.106,.055),polar(.133,.282,-.05),.01,.011,5);
    for(let j=0;j<3;j++) lathe(black,polar(.077,.231,.21*j),0,[[0,0],[0,.007]],6);
    if(k%2) disc(darkchrome,polar(.157,.058,0),0,.011,.025,6);
  }
  // Dark center cap
  disc(black,[.125,0,0],0,.088,.06);
  ring(amber,[.158,0,0],0,.046,.006,.007,24);
  disc(gunmetal,[.158,0,0],0,.033,.014);
  const wheel=emit('rover_wheel_fr',[.895,.435,-1.27]);
  for(const [name,s,z] of [['fl',-1,-1.27],['rl',-1,1.27],['rr',1,1.27]]) {
    const node=doc.createNode('rover_wheel_'+name).setMesh(wheel).setTranslation([s*.895,.435,z]);
    if(s<0) node.setRotation([0,1,0,0]);
    scene.addChild(node);
  }
}

function valkyrie() {
  // Faceted matte-black stealth combat gunship — sharp radar-deflecting panels
  // Main fuselage — dark obsidian armored panels instead of bright blue
  hull(obsidian,[[-2.666,.24,.86,1.09],[-2.513,.536,.688,1.221],[-2.21,.764,.51,1.286],[-1.585,.945,.384,1.458],[-.976,.994,.35,1.61],[.84,.979,.351,1.818],[1.39,.823,.484,1.806],[1.892,.531,.787,1.715],[2.481,.29,1.154,1.658]]);
  // Riveted gunmetal upper spine plating
  hull(gunmetal,[[-1.071,.798,1.49,1.99],[-.788,.937,1.426,2.208],[-.456,.965,1.39,2.306],[.196,.954,1.273,2.372],[1.193,.829,1.402,2.15],[1.79,.525,1.424,1.804]]);
  // Smoked faceted ballistic canopy
  const canopy=[[-2.571,.46,1.047,1.219],[-2.42,.621,1.022,1.459],[-2.107,.802,1.008,1.756],[-1.697,.906,.997,2.027],[-1.263,.956,1.024,2.207],[-.958,.965,1.11,2.253],[-.83,.932,1.257,2.229]];
  const bow=[[-.911,0],[.911,0],[1,.147],[.995,.424],[.925,.681],[.792,.865],[.64,.951],[.391,.998],[.18,1],[0,.987],[-.18,1],[-.391,.998],[-.64,.951],[-.792,.865],[-.925,.681],[-.995,.424],[-1,.147]];
  const panes=canopy.map(([z,w,b,t])=>bow.map(([x,y])=>[x*w,mix(b,t,y),z]));
  loft(glass,panes);
  // Dark structural canopy ribs
  for(const j of [5,9,13]) rail(black,panes.map(row=>row[j]),.037,.042);
  rail(carbon,panes[5].slice(2),.032,.04);
  // Dark chin armor
  hull(black,[[-2.708,.247,.901,1.067],[-2.472,.61,.865,1.153],[-2.17,.719,.912,1.144]]);
  // FLIR sensor ball — dark stealth look
  disc(gunmetal,[0,.702,-2.237],1,.287,.187);
  ellipse(black,[0,.494,-2.246],[.289,.275,.302]);
  for(const [x,y,r] of [[-.073,.516,.112],[.114,.55,.058],[.091,.406,.041]]) {
    disc(darkchrome,[x,y,-2.504],2,r,.093);
    disc(glass,[x,y,-2.557],2,r*.852,.021);
    disc(led,[x,y,-2.57],2,r*.412,.015);
  }
  for(const s of sides) {
    const line=(m,path,...dims)=>rail(m,path.map(([x,y,z])=>[s*x,y,z]),...dims);
    // Dark carbon fuselage spine rails
    line(carbon,[[.327,.945,-2.646],[.685,.971,-2.34],[.902,1.027,-1.839],[1,1.122,-1.163],[1.031,1.199,-.431],[1.026,1.24,.672],[.867,1.388,1.326]],.096,.056);
    // Amber tactical accent strip
    line(amber,[[.347,.843,-2.579],[.72,.892,-2.284],[.901,.936,-1.826],[1.003,1.039,-1.139]],.016,.034);
    // Dark gunmetal lower hull panels
    line(gunmetal,[[.364,.669,-2.41],[.793,.537,-1.946],[.966,.498,-1.322],[1.004,.501,.682],[.828,.706,1.432]],.099,.097);
    // Dark structural beams
    line(black,[[.96,1.081,-1.207],[.995,1.433,-1.007],[.953,1.93,-.864],[.776,2.16,-.844]],.058,.05);
    // Dark belly panel (chin rotary autocannon position)
    hull(glass,[[-.825,.044,1.249,1.804,s*.928],[-.683,.06,1.258,2.011,s*.936],[.066,.056,1.32,1.93,s*.921],[.151,.052,1.344,1.799,s*.906]]);
    // Riveted panel seams
    line(black,[[.972,.53,-.847],[1.012,1.031,-.836],[1.011,1.887,-.839],[.978,2.007,-.678]],.017);
    line(darkchrome,[[1.013,1.052,-.33],[1.011,1.054,-.114]],.02);
    // Dark access panel lines
    line(darkchrome,[[1.01,.571,-1.18],[1.024,.566,.614],[.92,.68,1.209]],.017);
    line(amber,[[1,.776,-.797],[1.01,.777,-.223],[1.012,.853,.004]],.023);
    for (let k=0;k<4;k++) line(black,[[1.016,.668,-.647+.077*k],[1.023,.729,-.589+.077*k]],.012);
    // Dark armored stub weapon wings with rocket pod mounts
    hull(obsidian,[[-.285,.139,1.392,1.557,s*.99],[.298,.744,1.268,1.603,s*1.522],[.894,.754,1.25,1.562,s*1.471],[1.183,.43,1.294,1.529,s*1.183]]);
    // Twin armored engine nacelles with dark turbine grilles
    const duct=[s*1.499,1.693,0];
    lathe(gunmetal,duct,2,[[-.716,.402],[-.73,.479],[-.69,.533],[-.558,.571],[-.298,.581],[.243,.532],[.966,.456],[1.394,.397],[1.508,.319],[1.507,.264],[.593,.203],[-.521,.377],[-.716,.402]],40);
    ring(carbon,[...duct.slice(0,2),-.656],2,.494,.077,.061,40);
    ring(amber,[s*1.499,1.693,-.511],2,.568,.033,.011,40);
    ring(black,[s*1.499,1.693,.749],2,.431,.063,.074,40);
    for(const a of [-.8,-.17,.48,1.08]) {
      const pos=(r,z)=>[s*(1.499+r*cos(a)),1.693+r*sin(a),z];
      rail(obsidian,[pos(.571,-.421),pos(.583,-.313),pos(.546,.25),pos(.493,.694)],.028,.034,6);
      for(let k=0;k<3;k++) link(amber,pos(.588-k*.006,-.21+k*.091),pos(.588-k*.006,-.16+k*.091),.034,.032,6);
    }
    disc(deep,[s*1.499,1.693,-.447],2,.421,.064);
    ring(led,[s*1.499,1.693,-.592],2,.398,.027,.016,40);
    for(let k=0;k<18;k++) {
      const a=tau*k/18, point=(r,b,z)=>[duct[0]+r*cos(a+b),duct[1]+r*sin(a+b),z];
      link(darkchrome,point(.136,0,-.54),point(.379,.356,-.512),.017,.031,4);
    }
    disc(led,[s*1.499,1.693,-.593],2,.167,.071);
    ellipse(black,[s*1.499,1.693,-.624],[.112,.112,.117]);
    // Warm exhaust shimmer from rear nacelle
    disc(hot,[s*1.499,1.693,1.479],2,.261,.057);
    // Dark riveted hull panel details
    for(let j=0;j<5;j++) line(black,[[1.864-j*.021,1.833,.943+j*.089],[1.916-j*.022,1.647,.882+j*.089]],.018,.023);
    // Dark stealth weapon pylons
    line(black,[[1.613,1.17,.093],[2.032,1.043,.408],[2.131,1.06,.766]],.097,.096);
    line(obsidian,[[1.568,1.333,-.213],[2.131,1.071,.32],[2.209,1.079,.877]],.097,.096);
    line(amber,[[2.232,1.086,.5],[2.227,1.089,.831]],.09,.084);
    // Rugged dark landing skids
    line(black,[[1.096,.321,-2.017],[1.096,.142,-1.734],[1.096,.073,-1.47],[1.096,.073,1.519],[1.096,.129,1.754]],.073,.071,12);
    line(darkchrome,[[1.126,.362,-.911],[1.161,.337,-.677],[1.161,.337,.44],[1.116,.368,.54]],.035);
    for(const z of [-1.236,1.165]) {
      line(gunmetal,[[.579,.651,z*.726],[.898,.41,z*.859],[1.091,.118,z]],.089,.07);
      line(darkchrome,[[.625,.61,z*.491],[1.083,.133,z]],.036);
      disc(amber,[s*1.108,.139,z],0,.076,.101,12);
      line(black,[[1.096,.057,z-.129],[1.096,.057,z+.129]],.057,.105);
    }
  }
  // Dark tail boom
  hull(obsidian,[[1.28,.546,.953,1.947],[2.167,.437,1.144,1.872],[3.156,.29,1.372,1.948],[4.324,.186,1.619,2.071],[4.65,.127,1.668,2.073]]);
  for(const s of sides) {
    // Tail accent stripes
    rail(amber,[[s*.43,1.566,2.287],[s*.291,1.729,3.19],[s*.206,1.831,4.167]],.018,.02);
    rail(carbon,[[s*.485,1.422,1.838],[s*.306,1.674,3.081],[s*.173,1.895,4.44]],.044,.034);
    // Dark tail stabilizer fins
    hull(gunmetal,[[3.162,.063,1.573,1.717,s*.249],[3.759,.508,1.57,1.692,s*.716],[3.981,.469,1.58,1.652,s*.793],[4.053,.112,1.583,1.64,s*1.161]]);
  }
  // Shrouded anti-torque rotor housing
  ring(obsidian,[0,2.216,4.721],0,.561,.13,.088,40);
  for(const s of sides) ring(darkchrome,[s*.129,2.216,4.721],0,.492,.015,.021,40);
  // Swept tail boom structure
  rail(obsidian,[[0,1.314,4.677],[0,1.791,4.458],[0,1.965,4.249]],.103,.119);
  rail(gunmetal,[[0,2.714,4.529],[0,3.175,4.992],[0,3.181,5.3],[0,2.61,5.056]],.097,.119);
  link(amber,[0,3.17,4.975],[0,3.17,5.329],.11,.127);
  // Dark rotor transmission and swashplate
  for(const [y,r,h,m] of [[2.33,.47,.23,obsidian],[2.487,.308,.135,black],[2.644,.129,.347,darkchrome],[2.6,.259,.072,gunmetal]]) disc(m,[0,y,0],1,r,h);
  for(let i=0;i<4;i++) link(darkchrome,[.23*cos(i*tau/4),2.548,.23*sin(i*tau/4)],[.226*cos(i*tau/4+.5),2.833,.226*sin(i*tau/4+.5)],.027);
  emit('heli_body');
  // Dark main rotor blades
  for(let i=0;i<4;i++) {
    const a=tau*(i+.09)/4;
    const blade=(mat,sections)=>loft(mat,sections.map(([r,w,bend])=>[[0,-1],[.022,-.6],[.013,.6],[-.014,1],[-.021,0]].map(([y,t])=>
      [r*cos(a)-(w*t+bend)*sin(a),y,r*sin(a)+(w*t+bend)*cos(a)])));
    blade(black,[[.146,.054,0],[.501,.071,0],[.681,.167,0],[3.958,.113,.103],[4.169,.106,.154]]);
    blade(amber,[[4.169,.106,.154],[4.316,.103,.198]]);
    blade(obsidian,[[4.316,.103,.198],[4.529,.079,.325]]);
  }
  disc(gunmetal,[0,0,0],1,.326,.124);
  ellipse(obsidian,[0,.081,0],[.266,.089,.266]);
  emit('heli_rotor_main',[0,2.831,0]);
  // Tail rotor
  for(let i=0;i<10;i++) {
    const a=tau*i/10;
    link(gunmetal,[0,.072*cos(a),.072*sin(a)],[0,.441*cos(a+.391),.441*sin(a+.391)],.031,.043,5);
  }
  disc(amber,[0,0,0],0,.091,.263);
  emit('heli_rotor_tail',[0,2.216,4.721]);
  // Realistic red/green aviation strobes + warm tactical cockpit glow
  for(const s of sides) {
    // Red port / green starboard aviation strobes
    link(s<0?red:white,[s*2.313,1.094,.51],[s*2.312,1.094,.84],.027);
    // Warm green/amber instrument glow through canopy
    link(amber,[s*1.036,1.141,-1.309],[s*1.058,1.26,-.549],.013);
    link(led,[s*.183,1.025,-2.718],[s*.578,1.021,-2.497],.025);
  }
  // Red anti-collision beacon on tail
  ellipse(red,[0,3.283,5.12],[.073,.049,.066]);
  emit('heli_lights',undefined,true);
  // Warm exhaust shimmer from turbines
  for(const s of sides) lathe(amber,[s*1.499,0,0],2,[[0,.235],[.217,.227],[1.201,.01]],20);
  emit('heli_jets',[0,1.693,1.51],true);
}

interceptor(); wheels(); valkyrie();
await doc.transform(weld(),meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:15,quantizeTexcoord:13}),dedup({propertyTypes:['Accessor']}));
for(const node of scene.listChildren()) if(/wheel_(fl|rl|rr)$/.test(node.getName())) node.setMesh(node.getMesh().clone().setName(node.getName()));
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const bytes=await io.writeBinary(doc);
for(const node of scene.listChildren()) console.log(node.getName(),node.getMesh().listPrimitives()[0].getIndices().getCount()/3,'tris');
console.log(bytes.length,'bytes');
if(bytes.length>=480000) throw Error('Vehicle budget exceeded');
writeFileSync('public/blockzero/tex/vehicles.glb',bytes);
