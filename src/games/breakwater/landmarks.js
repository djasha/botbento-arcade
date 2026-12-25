import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeLighthouse } from './lighthouse.js';
import { swell } from './ocean.js';

export function makeGlows() {
  const size = 96;
  const bytes = new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++){
    const d = Math.hypot(i%size+.5-size/2, Math.floor(i/size)+.5-size/2)/(size/2);
    bytes.set([255,255,255, Math.round(255*Math.min(1,(Math.exp(-6*d)+.62*Math.exp(-55*d*d))*Math.max(0,1-d)))],4*i);
  }
  const map=new T.DataTexture(bytes,size,size);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  return (parent,pos,colour,diameter,opacity=.87)=>{
    const glow=new T.Sprite(new T.SpriteMaterial({map,color:colour,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending}));
    glow.scale.set(diameter,diameter,1);
    glow.position.fromArray(pos);
    parent.add(glow);
    return glow;
  };
}

// Keep the editable lighthouse as the source. Bake only its static draws,
// preserving the lights, instanced rock batches and lens for animation.
function flatten(root) {
  const groups=new Map();
  const discard=new Set();
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!o.isMesh || o.isInstancedMesh || o.name==='optic' || o.material.transparent)return;
    if(!groups.has(o.material))groups.set(o.material,[]);
    groups.get(o.material).push(o);
  });
  for(const [material,meshes] of groups) {
    if(meshes.length<2)continue;
    const geometries=meshes.map(m=>{
      const geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
      geo.deleteAttribute('uv');
      return geo.applyMatrix4(m.matrixWorld);
    });
    const batch=mergeGeometries(geometries);
    if(batch){
      const baked=new T.Mesh(batch,material);
      baked.name='Island architecture';
      root.add(baked);
      for(const m of meshes){discard.add(m.geometry);m.removeFromParent()}
    }
    for(const geo of geometries)geo.dispose();
  }
  root.traverse(o=>discard.delete(o.geometry));
  for (const geo of discard)geo.dispose();
}

export function islands(scene,glow,seed) {
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const land=new T.Group();
  land.name="The outer islands";
  scene.add(land);
  const rock=new T.IcosahedronGeometry(1,1);
  const batch=new T.InstancedMesh(rock,new T.MeshLambertMaterial({color:0x283846,flatShading:true}),190);
  const item=new T.Object3D();
  for(let i=0;i<190;i++){
    const close=i<120;
    const x=close?(i%2?1:-1)*(96+random()*110):random()*550-275;
    const z=close?90-random()*1180:-995-random()*140;
    const h=close?6+random()*32:20+random()*52;
    item.position.set(x,-h*.32,z);
    item.scale.set(12+random()*26,h,15+random()*34);
    item.rotation.set(random()*.3,random()*3,random()*.5);
    item.updateMatrix();
    batch.setMatrixAt(i,item.matrix);
  }
  batch.computeBoundingSphere();
  land.add(batch);
  const island=makeLighthouse(T);
  flatten(island);
  island.position.set(64,0,-30);
  scene.add(island);
  const lamp=new T.Vector3();
  island.getObjectByName('LanternLight').getWorldPosition(lamp);
  const lens=glow(scene,lamp.toArray(),0xffbe65,15,.95);
  // A hollow cone through sea mist. Depth fades along and across the beam.
  const shaft=new T.CylinderGeometry(5.8,.26,68,28,1,true);
  shaft.translate(0,34,0);
  shaft.rotateZ(Math.PI/2);
  const light=new T.Mesh(shaft,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 tex;varying float edge;
      void main(){tex=uv;vec4 mv=modelViewMatrix*vec4(position,1.);
        edge=abs(dot(normalize(normalMatrix*normal),normalize(mv.xyz)));
        gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`varying vec2 tex;varying float edge;
      void main(){
        float falloff=pow(max(0.,1.-tex.y),1.32);
        gl_FragColor=vec4(1.,.73,.39,.31*falloff*smoothstep(.012,.53,edge));
      }`,
  }));
  light.position.copy(lamp);
  scene.add(light);
  const port=island.clone();
  port.position.set(-54,0,-881);
  scene.add(port);
  const end=new T.Vector3();
  port.getObjectByName("LanternLight").getWorldPosition(end);
  const farLens=glow(scene,end.toArray(),0xffb657,13);
  const optic=island.getObjectByName('optic').material;
  return (t,distance,camera)=>{
    const first=distance<290;
    island.visible=first;
    lens.visible=first;
    farLens.visible=distance>510;
    light.visible=first||farLens.visible;
    light.position.copy(first?lamp:end);
    port.visible=distance>510;
    const sweep=Math.sin(.71*t);
    light.rotation.y=(first?0:Math.PI)+.065+.44*sweep;
    const flash=Math.pow(Math.max(0,sweep),8);
    optic.emissiveIntensity=3.6+5*flash;
    const active=first?lens:farLens;
    // Move the glow just outside the lantern cage along the sightline.
    // Depth testing still hides it behind intervening waves or rocks.
    const source=first?lamp:end;
    active.position.copy(source).lerp(camera.position,2/Math.max(2,camera.position.distanceTo(source)));
    active.scale.setScalar(22+10*flash);
    active.material.color.setHex(0xffa733).multiplyScalar(2.6+flash);
    active.material.opacity=.76+.24*flash;
    light.rotation.z=.051;
    return first?lamp:end;
  };
}

export function makeGates(scene,stations,radius,glow,models){
  const base=new T.CylinderGeometry(.60,.85,1.84,12);
  const band=new T.CylinderGeometry(.69,.73,.32,12);
  const cap=new T.CylinderGeometry(.23,.25,1.13,8);
  const glass=new T.SphereGeometry(.38,10,6);
  const black=new T.MeshPhongMaterial({color:0x152734});
  const white=new T.MeshLambertMaterial({color:0xffefcf});
  const hoops=new T.TorusGeometry(.93,.09,6,20);
  hoops.rotateX(Math.PI/2);
  const rim=new T.MeshPhongMaterial({color:0xe7af51,emissive:0x79450c,shininess:45});
  const entries=stations.map(({x,distance,name},index)=>{
    const paint = new T.MeshLambertMaterial({color:0xff5b17});
    const lens = new T.MeshBasicMaterial({color:0xffd78c});
    const gates=[-1,1].map(sign=>{
      const buoy=new T.Group();
      buoy.name=name;
      function piece(geom,mat,y){
        const mesh=new T.Mesh(geom,mat);
        mesh.position.y=y;
        buoy.add(mesh);
      }
      piece(base,paint,.63);
      piece(band,white,.95);
      piece(hoops,black,.29);
      piece(cap,black,1.84);
      piece(glass,lens,2.63);
      buoy.position.set(x+sign*(radius+.8),0,-distance);
      scene.add(buoy);
      const sprite=glow(buoy,[0,2.6,0],0xffad39,11);
      return {buoy,sprite};
    });
    const marker=new T.Group();
    const pointer=new T.Mesh(glass,lens);
    if(models){
      const iris=new T.Mesh(models[index%2],rim);
      iris.name='Sculta · signal iris';
      iris.scale.setScalar(1.32);
      pointer.add(iris);
    }
    marker.add(pointer);
    const line=new T.Mesh(new T.BoxGeometry(2*radius,.09,.09),new T.MeshBasicMaterial({color:0xffd790,transparent:true,opacity:.65}));
    line.position.y=-3.15;
    marker.add(line);
    marker.position.set(x,4.7,-distance);
    scene.add(marker);
    return {paint,lens,gates,marker,distance};
  });
  return (time,state,ready)=>{
    entries.forEach(({paint,lens,gates,marker,distance},i)=>{
      const range=distance-state.distance;
      const active=i===state.passed;
      const show=!ready&&range<156&&range>=-40;
      marker.visible=active&&show;
      marker.children[0].rotation.z=time*.58;
      marker.position.y=4.75+.18*Math.sin(time*3.6);
      const done=i<state.passed;
      const colour=done?(state.combo?0x33f4dd:0xf65947):0xffab34;
      paint.color.set(done?colour:0xff5b17);
      lens.color.set(done?colour:0xffeec3);
      for(const {buoy,sprite} of gates) {
        buoy.visible=show;
        if(!show)continue;
        const p=buoy.position;
        p.y=swell(p.x,p.z,time);
        buoy.rotation.z=.17*Math.sin(time*2+p.x);
        buoy.rotation.x=.13*Math.cos(time*1.7);
        sprite.material.color.set(colour);
        const size=active?Math.max(9,range*.22)+1.6*Math.sin(4*time):7;
        sprite.scale.set(size,size,1);
      }
    });
  };
}

