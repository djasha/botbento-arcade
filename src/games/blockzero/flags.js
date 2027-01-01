import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { filter } from "./assets.js";
import { extraMaps, testsite } from "./maps/extra-maps.js";

// Roof anchors, in metres. The pair on each roof also holds a banner above
// the parapet. The positive normal of each pair faces into the arena.
export const rooftops={
  testsite:[[-14.6,6.45,-1,Math.PI/2],[14.6,6.45,1,-Math.PI/2]],
  depot:[[-5,5.65,-19.8,0],[5,5.65,19.8,Math.PI]],
  spiredistrict:[[-7.47,3.8,0,Math.PI/2],[7.47,3.8,0,-Math.PI/2]],
  canyonoutpost:[[-27.63,11.28,9,Math.PI/2],[27.63,11.28,-9,-Math.PI/2]],
  coastalmeridian:[[-12,12.56,-14.5,0],[12,12.56,-14.5,0]],
  neonquay:[[-8,4.64,-7.43,0],[8,4.64,-7.43,0],[-8,4.64,7.43,Math.PI],[8,4.64,7.43,Math.PI]],
  chromehelix:[[0,7.2,-12.5,0],[0,7.2,12.5,Math.PI],[-32.62,7.72,0,Math.PI/2],[32.62,7.72,0,-Math.PI/2]],
  neorebirth:[[-3,8.9,13.64,0],[-3,8.9,-19.64,Math.PI],[-27,3.5,52.6,0],[93,3,26.5,0]],
  froststation:[[0,6.4,10.35,0],[0,6.4,-10.35,Math.PI],[28.6,7.2,-15.2,0],[-32,5.4,12.3,Math.PI]],
  citadelruins:[[0,10.8,-22.4,0],[-18,13.2,-21.95,0],[18,13.2,-21.95,0],[-16,7.2,8,Math.PI/2],[16,7.2,8,-Math.PI/2]],
  skydeck:[[-14,6.25,-1.9,0],[14,6.25,1.9,Math.PI]],
  verdantnexus:[[0,8.8,-17,0],[-165,14.8,-133,0]],
};

const layouts={testsite,...extraMaps};
/** The one key light of a map. `dir` points from the scene to the sun or moon. */
export function mapLight(id) {
  const {sun={},night}=layouts[id] ?? {};
  return {
    dir:new THREE.Vector3(...(sun.dir ?? [.56,.5,.66])).normalize(),
    tint:new THREE.Color(...(sun.color ?? [1,.8,.56])),
    power:sun.intensity ?? 4.6,night:!!night,
  };
}

// Plain weave for arenas without a linen scan and for the offline edition.
// Two layers of uneven yarn cross at right angles. Each fades to its mean
// before it can shimmer, so the brightness matches the scan at any distance.
const WEAVE=`
    float hash(vec2 p) {
      vec3 q=fract(p.xyx*.1031);
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float yarn(vec2 p) {
      vec2 i=floor(p),f=fract(p);
      f*=f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
    }
    float weave(vec2 st,float px) {
      float slub=yarn(st*vec2(190.,9.))+yarn(st*vec2(18.,95.)+7.)-1.;
      vec2 grid=st*vec2(420.,210.);
      float over=abs(sin(grid.x*3.14159)*sin(grid.y*3.14159))-.405;
      float worn=yarn(st*vec2(7.,3.5)+31.)-.5;
      return .22+.17*slub*(1.-smoothstep(.35,1.1,px*95.))
        +.3*over*(1.-smoothstep(.22,.6,px*210.))+.07*worn;
    }`;

// Woven cloth. Deform the tangents along with the free edge so
// light travels across each fold, including when viewed from the reverse.
// `lit` adds the pair of uplights at the foot of each flag.
function wovenFlag(id,wind,atlas,tile,lit) {
  const {dir,tint,power,night}=mapLight(id);
  // Keep a little white in the beam. A pure amber sun turns every dye brown.
  const beam=tint.lerp(new THREE.Color(1,1,1),.18).multiplyScalar(THREE.MathUtils.clamp(power/4.6,.7,1.15));
  const material=new THREE.ShaderMaterial({
    name:"Woven flag",side:THREE.DoubleSide,
    uniforms:{clock:wind,linen:{value:atlas},sunDir:{value:dir},sunTint:{value:beam}},
    vertexShader:`attribute vec3 wind;uniform float clock;
    varying vec2 tex;varying vec3 clothNormal,viewDir,toLamp;varying float crease;
    vec3 drape(vec2 st) {
      float u=st.x,v=st.y,t=clock*3.42+wind.z;
      float w=10.3*u-t+1.16*v+.53*sin(4.3*v+t*.34);
      float ripple=sin(w)+.39*sin(2.24*w+t*.69-2.1*v)+.17*sin(3.75*w+v*4.12);
      float slack=.5+.5*sin(t*.42+u*2.);
      float reach=3.32*u-u*u*(.23+.13*slack);
      float drop=1.66*v-u*(.21+.21*slack)+u*u*.12*sin(w*1.32+v);
      float depth=(.23+.14*slack)*sqrt(max(0.,u))*ripple;
      // Diagonal tension creases converge on the two attachment rings.
      depth+=.091*sin(u*21.+v*9.-t*.72)*sin(v*3.14159)*(1.-u);
      return vec3(reach,drop,depth);
    }
    void main() {
      tex=uv;
      vec3 sheet=drape(uv),du=drape(uv+vec2(.003,0.))-sheet,dv=drape(uv+vec2(0.,.003))-sheet;
      mat3 basis=mat3(vec3(wind.y,0.,-wind.x),vec3(0.,1.,0.),vec3(wind.x,0.,wind.y));
      vec3 p=position+basis*(sheet-vec3(uv*vec2(3.32,1.66),0.));
      clothNormal=basis*normalize(cross(du,dv));
      toLamp=basis*(vec3(0.,-.92,.12)-sheet);
      crease=sheet.z;
      viewDir=cameraPosition-p;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`${atlas ? "uniform sampler2D linen;" : ""}
    uniform vec3 sunDir,sunTint;
    varying vec2 tex;varying vec3 clothNormal,viewDir,toLamp;varying float crease;
    ${atlas ? "" : WEAVE}
    // Light that enters the far side of a thin sheet and leaves towards the eye.
    float backlight(vec3 V,vec3 L,vec3 n) {
      return pow(clamp(dot(V,-L+n*.35),0.,1.),3.);
    }
    void main() {
      vec3 n=normalize(clothNormal)*(gl_FrontFacing?1.:-1.),V=normalize(viewDir),L=sunDir;
      float px=max(.0001,fwidth(tex.y));
      float stripe=abs(tex.y-.5)-1./6.;
      vec3 dye=mix(vec3(.76,.72,.64),tex.y>.5?vec3(.014,.018,.024):vec3(.014,.141,.061),
                   smoothstep(-px,px,stripe));
      float wedge=tex.x*1.5+abs(tex.y-.5)-.5;
      float edge=max(.0001,fwidth(wedge));
      dye=mix(vec3(.345,.023,.031),dye,smoothstep(-edge,edge,wedge));
      ${!atlas ? "float thread=weave(tex,px);" : tile ? `
      float thread=.34*textureLod(linen,tex*vec2(2.,1.),clamp(log2(px*512.),0.,4.)).r;` : `
      vec2 uv=vec2(.629,.879)+tex*vec2(.242,.117);
      float thread=textureLod(linen,uv,clamp(log2(px*120.),0.,3.)).r;`}
      float side=2.*min(tex.x,1.-tex.x),rail=min(tex.y,1.-tex.y),hem=min(side,rail);
      float seam=min(wedge>0.?abs(stripe):1.,min(abs(wedge)*.69,abs(hem-.016)));
      float stitch=1.-smoothstep(.001,.002+px,seam);
      // The border is folded over twice and the seams overlap. Both stay dark
      // while the single layer between them glows.
      float sheer=(1.-.72*stitch)*mix(.34,1.,smoothstep(.012,.021+px,hem))*(.7+1.36*thread);
      float key=dot(n,L),far=smoothstep(-.08,.62,-key);
      float shine=backlight(V,L,n);
      ${night ? `
      vec3 sky=vec3(.34,.445,.62)*(.42+1.53*max(0.,key)+(.3*far+.62*shine)*sheer);
      vec3 through=vec3(0.),uplight=vec3(0.);` : `
      vec3 sky=vec3(.43,.52,.64)*${lit ? ".8" : "1."};
      vec3 uplight=sunTint*(.26+2.02*max(0.,key));
      // A fold that turns edge-on to the sun is a longer way through.
      vec3 through=sunTint*(.5*far+1.75*shine*mix(.3,1.,smoothstep(.1,.85,-key)))*sheer;`}
      ${lit ? `
      // The warm lamp grazes the cloth. Folds facing away transmit a
      // fraction of the incident light through the weave.
      vec3 bulb=normalize(toLamp);
      float incidence=dot(n,bulb),reach=1./(.57+.37*dot(toLamp,toLamp));
      vec3 amber=vec3(.95,.58,.32)*reach;
      uplight+=amber*(.43+3.39*max(incidence,0.));
      through+=amber*(1.32*smoothstep(-.05,.7,-incidence)+1.9*backlight(V,bulb,n))*sheer;` : ""}
      float sheen=pow(1.-clamp(abs(dot(n,V)),0.,1.),3.);
      vec3 fibre=dye*((sky+uplight)*(.66+.54*crease+1.35*thread)*(1.-.31*stitch)+through*max(.2,.88+1.15*crease));
      // A saturated dye in strong light loses hue before it clips.
      float peak=max(fibre.r,max(fibre.g,fibre.b));
      fibre=mix(fibre,vec3(dot(fibre,vec3(.2126,.7152,.0722))),.2*smoothstep(.18,1.1,peak))/(1.+.13*peak);
      // Pale thread, two stitches to the centimetre along the folded border.
      float run=rail<side?tex.x*166.:tex.y*83.;
      float tack=(1.-smoothstep(.0012,.0024+px,abs(hem-.016)))*smoothstep(.16,.3,abs(fract(run)-.5));
      fibre+=(sky+uplight)*.036*tack*(1.-smoothstep(.2,.7,px*83.));
      vec3 fuzz=vec3(.1,.14,.19)*(.025+.68*sheen+.05*stitch)+.023*uplight+.006*through;
      ${night || lit ? "fuzz+=vec3(.07,.13,.24)*sheen*smoothstep(-.25,.7,n.y+.6*key);" : ""}
      gl_FragColor=vec4(fibre+fuzz*(.57+thread*1.9),1.);
    }`,
  });
  material.customProgramCacheKey=()=>"woven-flag-"+[!!atlas,!!tile,night,lit].map(Number).join("");
  return material;
}

// Drawn aluminium: fine lines along each tube, broad oxide stains and a
// darker foot. World coordinates, so the merged poles never repeat.
function poleMaterial() {
  const material=new THREE.MeshStandardMaterial({color:0xa8a59c,metalness:.76,roughness:.31});
  material.customProgramCacheKey=()=>"flag-pole-brushed";
  material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 vPole;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      vPole=(modelMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=`varying vec3 vPole;
    float poleHash(vec3 p) {
      p=fract(p*.1031);p+=dot(p,p.zyx+31.32);
      return fract((p.x+p.y)*p.z);
    }
    float poleNoise(vec3 p) {
      vec3 i=floor(p),f=fract(p);f*=f*(3.-2.*f);
      vec2 e=vec2(0.,1.);
      return mix(
        mix(mix(poleHash(i),poleHash(i+e.yxx),f.x),mix(poleHash(i+e.xyx),poleHash(i+e.yyx),f.x),f.y),
        mix(mix(poleHash(i+e.xxy),poleHash(i+e.yxy),f.x),mix(poleHash(i+e.xyy),poleHash(i+e.yyy),f.x),f.y),f.z);
    }
    `+shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
      #include <roughnessmap_fragment>
      float poleStep=length(fwidth(vPole));
      float brush=(poleNoise(vPole*vec3(210.,5.,210.))-.5)*(1.-smoothstep(.3,1.,poleStep*210.));
      float oxide=poleNoise(vPole*vec3(9.,2.3,9.))*.6+poleNoise(vPole*31.)*.4;
      roughnessFactor=clamp(roughnessFactor+.2*brush+.42*(oxide-.42),.16,.82);
      diffuseColor.rgb*=(1.+.16*brush)*mix(1.08,.66,smoothstep(.42,.78,oxide));`);
  };
  return material;
}

// The filament sits in the middle of each lens and runs white-hot. Its colour
// arrives only towards the housing, far above the bloom threshold.
function lampMaterial() {
  const material=new THREE.MeshBasicMaterial({color:0xfff4d8});
  material.customProgramCacheKey=()=>"flag-hot-core";
  material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 lens;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      lens=uv*2.-1.;`);
    shader.fragmentShader="varying vec2 lens;\n"+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float away=length(lens*vec2(.94,.8));
      vec3 hotCore=mix(vec3(2.7,.88,.15),vec3(5.2,2.35,.62),1.-smoothstep(.42,1.12,away));
      diffuseColor.rgb=mix(hotCore,diffuseColor.rgb*9.5,1.-smoothstep(.06,.66,away));`);
  };
  return material;
}

export function palestine(group,id,wind,owned,props) {
  if(!rooftops[id]) return;
  const district=id==="neonquay" || id==="chromehelix";
  const daylight=["citadelruins","canyonoutpost","coastalmeridian","spiredistrict"].includes(id);
  const night=district || id==="froststation" || id==="neorebirth";
  const cloth=[], steel=[], signs=[], lamps=[];
  function batch(parts,material,name) {
    const geo=mergeGeometries(parts);
    parts.forEach(p=>p.dispose());
    const mesh=new THREE.Mesh(geo,material);
    // Merged in world space and never moved: the matrix is composed once. The cloth waves in its shader.
    mesh.updateMatrix();mesh.matrixAutoUpdate=false;
    mesh.name=name;owned.push(mesh);group.add(mesh);
  }
  const size=2.96;
  for (const [x,y,z,a] of rooftops[id]) {
    const seat=g=>g.rotateY(a).translate(x,y,z);
    signs.push(seat(new THREE.PlaneGeometry(5.84,1.46).translate(0,.97,0)));
    for(const h of [.23,1.71])
      steel.push(seat(new THREE.BoxGeometry(5.96,.065,.12).translate(0,h,0)));
    for (const side of [-1,1]) {
      const u=side*size;
      steel.push(seat(new THREE.CylinderGeometry(.034,.057,4.74,12).translate(u,2.37,0)),
        seat(new THREE.SphereGeometry(.073,12,8).translate(u,4.74,0)),
        seat(new THREE.CylinderGeometry(.108,.13,.23,10).translate(u,.115,0)));
      for(const h of [2.93,4.53])
        steel.push(seat(new THREE.CylinderGeometry(.062,.062,.071,8).translate(u,h,0)));
      if(night) {
        steel.push(seat(new THREE.BoxGeometry(.44,.14,.29).translate(u,1.89,0)));
        lamps.push(seat(new THREE.BoxGeometry(.39,.052,.254).translate(u,1.982,0)));
      }
      // Carry the fabric out over the avenue, clear of the stairs above it.
      const angle=id==="spiredistrict"?-.34:0;
      const flag=seat(new THREE.PlaneGeometry(3.32,1.66,32,10).translate(1.685,3.73,0).rotateY(angle).translate(u,0,0));
      const attr=new THREE.BufferAttribute(new Float32Array(flag.attributes.position.count*3),3);
      for(let i=0;i<attr.count;i++) attr.setXYZ(i,Math.sin(a+angle),Math.cos(a+angle),x*.43+u*.61);
      flag.setAttribute("wind",attr);
      cloth.push(flag);
    }
  }
  batch(steel,poleMaterial(),"Roof poles");
  if(night) batch(lamps,lampMaterial(),"Flag uplights");
  // The daylight awnings carry the full linen tile. Night markets reserve a
  // smaller swatch inside their billboard texture. Everywhere else, and in
  // the offline edition, the shader weaves its own.
  const linen=(daylight || district) && props?.getObjectByName(daylight?"cloth":"billboard")?.material.map;
  batch(cloth,wovenFlag(id,wind,linen || undefined,daylight,night),"Palestinian flags");
  if(typeof document==="undefined") {signs.forEach(s=>s.dispose());return;}
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=256;
  const c=canvas.getContext("2d");
  c.scale(.5,.5);
  c.fillStyle="#101618";c.fillRect(0,0,2048,512);
  for (const y of [40,472]) for(let x=0;x<=2048;x+=64) {
    for(let k=-3;k<=3;k++) {
      const d=(3-Math.abs(k))*9;
      c.fillStyle="#e43440";
      c.fillRect(x+k*9-4,y-d-4,8,8);c.fillRect(x+k*9-4,y+d-4,8,8);
    }
    c.fillStyle="#fff2d5";c.fillRect(x-5,y-5,10,10);
  }
  if(district) {
    c.strokeStyle="#616469";c.lineWidth=6;c.strokeRect(6,6,2036,500);
  } else if(night) {
    c.shadowBlur=19; c.shadowColor="#38efff";
    c.strokeStyle="#62ebff"; c.lineWidth=12; c.strokeRect(7,7,2034,498);
  }
  c.textAlign="center";c.textBaseline="middle";c.fillStyle="#fff6e2";
  c.font="bold 148px Arial, sans-serif";c.fillText("FREE PALESTINE",1024,170);
  c.direction="rtl";c.font="bold 146px Arial, sans-serif";c.fillText("فلسطين حرة",1024,350);
  if(district) {
    c.fillStyle="rgba(0,0,0,.24)";
    for(let i=0;i<512;i+=6) c.fillRect(0,i,2048,2);
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;filter(map);
  const panel=daylight ? new THREE.MeshStandardMaterial({map,roughness:.92,side:THREE.DoubleSide}) : district
    ? new THREE.MeshStandardMaterial({map,roughness:.51,metalness:.21,emissiveMap:map,emissive:0xffead4,emissiveIntensity:.84})
    : new THREE.MeshBasicMaterial({map,color:night?new THREE.Color(3,2.7,2.4):0xffffff});
  batch(signs,panel,"Free Palestine · فلسطين حرة");
}
