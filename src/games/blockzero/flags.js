import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { filter } from "./assets.js";

// Roof anchors, in metres. The pair on each roof also holds a banner above
// the parapet. The positive normal of each pair faces into the arena.
export const rooftops={
  testsite:[[-14.6,6.45,-1,Math.PI/2],[14.6,6.45,1,-Math.PI/2]],
  depot:[[-5,5.65,-19.8,0],[5,5.65,19.8,Math.PI]],
  spiredistrict:[[-7.64,3.8,0,Math.PI/2],[7.64,3.8,0,-Math.PI/2]],
  canyonoutpost:[[-31,11.28,9,Math.PI/2],[31,11.28,-9,-Math.PI/2]],
  coastalmeridian:[[-12,12.56,-14.5,0],[12,12.56,-14.5,0]],
  neonquay:[[-8,4.64,-7.43,0],[8,4.64,-7.43,0],[-8,4.64,7.43,Math.PI],[8,4.64,7.43,Math.PI]],
  chromehelix:[[0,7.2,-12.5,0],[0,7.2,12.5,Math.PI],[-32.62,7.72,0,Math.PI/2],[32.62,7.72,0,-Math.PI/2]],
  neorebirth:[[-3,8.9,13.64,0],[-3,8.9,-19.64,Math.PI],[-27,3.5,52.6,0],[93,3,26.5,0]],
  froststation:[[0,6.4,10.35,0],[0,6.4,-10.35,Math.PI],[28.6,7.2,-15.2,0],[-32,5.4,12.3,Math.PI]],
  citadelruins:[[0,10.8,-22.4,0],[-18,13.2,-21.95,0],[18,13.2,-21.95,0],[-16,7.2,8,Math.PI/2],[16,7.2,8,-Math.PI/2]],
  skydeck:[[-14,6.25,-1.9,0],[14,6.25,1.9,Math.PI]],
  verdantnexus:[[0,8.8,-17,0],[-165,14.8,-133,0]],
};
export function palestine(group,id,wind,owned) {
  if(!rooftops[id]) return;
  const night=id==="froststation" || id==="neonquay" || id==="chromehelix" || id==="neorebirth";
  const cloth=[], steel=[], signs=[], lamps=[];
  function batch(parts,material,name) {
    const geo=mergeGeometries(parts);
    parts.forEach(p=>p.dispose());
    const mesh=new THREE.Mesh(geo,material);
    mesh.name=name;owned.push(mesh);group.add(mesh);
  }
  const size=2.96;
  for (const [x,y,z,a] of rooftops[id]) {
    const seat=g=>g.rotateY(a).translate(x,y,z);
    signs.push(seat(new THREE.PlaneGeometry(5.84,1.46).translate(0,.97,0)));
    for (const side of [-1,1]) {
      const u=side*size;
      steel.push(seat(new THREE.CylinderGeometry(.034,.057,4.74,12).translate(u,2.37,0)),
        seat(new THREE.SphereGeometry(.073,12,8).translate(u,4.74,0)),
        seat(new THREE.CylinderGeometry(.108,.13,.23,10).translate(u,.115,0)));
      if(night) {
        steel.push(seat(new THREE.BoxGeometry(.44,.14,.29).translate(u,1.89,0)));
        lamps.push(seat(new THREE.BoxGeometry(.39,.052,.254).translate(u,1.982,0)));
      }
      const flag=seat(new THREE.PlaneGeometry(3.32,1.66,32,10).translate(u+1.685,3.73,0));
      const attr=new THREE.BufferAttribute(new Float32Array(flag.attributes.position.count*3),3);
      for(let i=0;i<attr.count;i++) attr.setXYZ(i,Math.sin(a),Math.cos(a),x*.43+u*.61);
      flag.setAttribute("wind",attr);
      cloth.push(flag);
    }
  }
  batch(steel,new THREE.MeshStandardMaterial({color:0xa8a59c,metalness:.76,roughness:.31}),"Roof poles");
  if(night) batch(lamps,new THREE.MeshBasicMaterial({color:new THREE.Color(4,1.6,.35)}),"Flag uplights");
  batch(cloth,new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{clock:wind},
    vertexShader:`attribute vec3 wind;uniform float clock;varying vec2 tex;varying float light;
    void main(){
      tex=uv;vec3 p=position;
      float t=clock*3.65+wind.z,w=uv.x*8.-t+uv.y*.8;
      float fold=sin(w)+.26*sin(2.36*w+.9*t+uv.y);
      float tension=uv.x*(.23+.057*sin(t*.37));
      p.xz+=wind.xy*fold*tension;
      p.xz-=vec2(wind.y,-wind.x)*uv.x*(.11+.09*sin(t*.43+uv.x*4.));
      p.y+=uv.x*(.075*sin(w*1.43)-.17*uv.x);
      light=.9+.21*cos(w)+.065*cos(2.36*w+.9*t+uv.y);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`varying vec2 tex;varying float light;
    void main(){
      vec3 c=tex.y<1./3.?vec3(.002,.235,.072):tex.y<2./3.?vec3(.97):vec3(.006,.008,.013);
      float d=tex.x*1.5+abs(tex.y-.5)-.5;
      float aa=max(.0001,fwidth(d));
      c=mix(vec3(.89,.009,.035),c,smoothstep(-aa,aa,d));
      float hem=min(min(tex.y,1.-tex.y),1.-tex.x);
      ${night ? "c+=vec3(.12,.069,.018)*pow(1.-tex.y,3.)+.013;c*=1.57;" : ""}
      gl_FragColor=vec4(c*light*(.86+.14*smoothstep(.0,.011,hem)),1.);
    }`,
  }),"Palestinian flags");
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
  if(night) {
    c.shadowBlur=19; c.shadowColor="#38efff";
    c.strokeStyle="#62ebff"; c.lineWidth=12; c.strokeRect(7,7,2034,498);
  }
  c.textAlign="center";c.textBaseline="middle";c.fillStyle="#fff6e2";
  c.font="bold 148px Arial, sans-serif";c.fillText("FREE PALESTINE",1024,170);
  c.direction="rtl";c.font="bold 146px Arial, sans-serif";c.fillText("فلسطين حرة",1024,350);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;filter(map);
  batch(signs,new THREE.MeshBasicMaterial({map,color:night?new THREE.Color(3,2.7,2.4):0xffffff}),"Free Palestine · فلسطين حرة");
}
