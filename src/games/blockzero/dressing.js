// The perimeter is outside the movement bounds. Inside, decorations follow the
// authored collision surfaces. These meshes never decide a competitive hit.
import * as THREE from "three";

function site(add) {
  const rust = 0xe3a16c, sand = 0xffce96;
  for (let j=0;j<19;j++) {
    const theta = j*Math.PI*2/19, r = 60+8*Math.sin(1.73*j);
    const h = 9+4*Math.cos(2*j);
    add(j%3 ? "cliff_ledge" : "cliff_wall", Math.sin(theta)*r, -2, Math.cos(theta)*r,
      theta+Math.PI, [24,h,10], j%2 ? rust : sand);
    if (j%2) add("cliff_boulders",Math.sin(theta)*(r-9),-1,Math.cos(theta)*(r-9),theta,[15,6,9],sand);
  }
  for (const s of [-1,1]) {
    for (let i=0;i<9;i++) {
      const x = i*7.7-31, z=s*(21.6+Math.cos(i*2.7));
      add("rock_blocks",x,-.32,z,1.4*i,[5,2.15,3],sand);
      if(i%3===0) add("palm_date",x+.6,-.15,z+s,1.2*i,9.4+Math.cos(i)*1.7);
      else add("desert_trees",x,-.31,z,.94*i,4.6+1.4*Math.sin(i));
      add("shrub",x-1,.3,z-s*1.6,i,1.55);
    }
    for (const x of [-34.8,35.6]) {
      add("power_poles",x,0,11.5*s,Math.PI*.5,8.7);
      add("palm_date",x,0,-3.4*s,s,10.4);
      add("desert_trees",x,-.5,4*s,.7,6.5);
    }
    for (const x of [-6,5.8,17]) add("apartments_facade",x,2.85,31*s,s>0?Math.PI:0,[4.4,2.7,.52]);
    add("window_shutter",s*25.16,3.74,s*3.71,s*Math.PI/2,[1.45,1.68,.12]);
    add("gutter",s*13.77,0,s*6.92,0,[.17,5.9,.17]);
    add("fire_escape",s*34.8,.1,-s*8,s*Math.PI/2,6.4);
  }
  add("cargo_truck",13,0,-23.7,1.41,3.9);
  add("civil_vehicles",-15,0,24,-1.61,3.45);
  add("armored_van",-7.6,0,-22.7,.09,3.13);
  add("military_wagon",38,0,8,1.26,2.3);
  add("burned_cars",-40,-.1,-3.8,1.31,2);
  add("sandbags",6,.1,26,.28,1.32);
  // Practice weapons mounted on the unbroken sections of the interior walls.
  add("rifle_ar",-16.6,1.78,-6.81,1.57,[.08,.32,.88]);
  add("rifle_bullpup",-16.6,1.38,-6.81,1.57,[.07,.31,.82]);
  add("shotgun_pump",-16.6,.94,-6.81,1.57,[.074,.34,1.02]);
  add("bolt_rifle",22.4,1.6,6.81,0,[1.26,.21,.078]);
  add("service_pistol",22.4,1.19,6.8,0,[.34,.24,.06]);
}
function depot(add) {
  for (const s of [-1,1]) {
    const yaw=s>0?Math.PI:0;
    add("overhead_crane",0,8.94,24*s,yaw,[24,5.1,5.2]);
    for(let i=0;i<9;i++) {
      add("chainlink_fence",4*i-16,5.46,19.5*s,0,[4,1.5,.12]);
      if (i%2) add("factory_facade",4*i-16,1.2,19.09*s,yaw,[3,3.45,.27]);
    }
    for (const x of [-15.5,12.5]) {
      add("flood_light",x,5.6,19.17*s,yaw,1.05);
      add("duct_square",x,4.61,18.98*s,1.57,[.42,.51,5.7]);
      add("pipes",x-2.5,0,18.89*s,0,[.24,4.78,.24]);
      add("fire_escape",x,0,20.85*s,yaw,5.7);
    }
    add("container_rusted",s*21.4,0,0,1.57,[11.7,3.1,2.55]);
    add("container_open",s*21.4,3.1,0,1.57,[6.2,2.9,2.7]);
    add("forklift",s*21.45,3.05,s*4.6,s*.26,3.3);
    add("generator",s*14,5.6,s*19.65,yaw,1.34);
    add("concrete_barrier",s*22.8,3.07,s*5.1,1.57,1.18);
    for(let i=0;i<3;i++) add("barrel",s*21.4,3.06,-s*(4.2+i*.8),i*2,1.13);
  }
}
function roof(add) {
  for (const s of [-1,1]) {
    for(const z of [-1,1]) {
      add("ac_unit",s*16.3,6.05,z*1.5,z>0?0:Math.PI,1.45);
      add("security_camera",s*7.25,5.18,z*2.66,z>0?.17:3.32,.39);
      add("security_light",s*13,5.13,z*2.46,z>0?0:Math.PI,.45);
      add("utility_box",s*19.6,6.05,z*.83,1.57*s,1.25);
      for(let j=0;j<3;j++) add("duct_round",s*(9.3+j*2.77),6.03,z*1.37,Math.PI*.5,[.62,.62,2.78]);
      for (const x of [10,19,14,4]) {
        const at=z*({10:11,19:15,14:5,4:17}[x]);
        add("pipes",s*(x+.42),.05,at+1.04*z,0,[.15,1.66,.15]);
      }
    }
    add("duct_square",s*13.54,6.02,0,1.57,[1.19,.79,11.6]);
  }
}

export function dressLevel(root, source, id) {
  const items=[], registry=new Map();
  let vertices=0, indices=0;
  source.updateMatrixWorld(true);
  ({testsite:site,depot,skydeck:roof})[id]((key,x,y,z,yaw,size,color=0xffffff)=>{
    if (!registry.has(key)) {
      const node=source.getObjectByName(key);
      const g=node.geometry;
      g.computeBoundingBox();
      // Retain normalized Int16 positions. Applying a transform to the
      // attribute itself would saturate any coordinate outside [-1, 1].
      const dims=g.boundingBox.clone().applyMatrix4(node.matrixWorld).getSize(new THREE.Vector3());
      registry.set(key,{g,dims,basis:node.matrixWorld,material:node.material});
      vertices+=g.attributes.position.count;
      indices+=g.index.count;
    }
    items.push({key,x,y,z,yaw,size,color});
  });
  const material=registry.values().next().value.material.clone();
  material.fog=false;
  material.map.anisotropy=4;
  material.normalScale.setScalar(.78);
  // Match the separate terrain pass. Preserve contrast in the midground.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
      float range=length(vViewPosition);
      outgoingLight=mix(outgoingLight,vec3(.70,.48,.34),.26*smoothstep(26.,89.,range));
      #include <opaque_fragment>`);
  };
  const batch=new THREE.BatchedMesh(items.length,vertices,indices,material);
  for(const entry of registry.values()) {
    entry.id=batch.addGeometry(entry.g);
  }
  const matrix=new THREE.Matrix4(), scale=new THREE.Vector3();
  for(const {key,x,y,z,yaw,size,color} of items) {
    const entry=registry.get(key), slot=batch.addInstance(entry.id);
    if(Array.isArray(size)) scale.fromArray(size).divide(entry.dims);
    else scale.setScalar(size/entry.dims.y);
    matrix.makeRotationY(yaw).scale(scale).setPosition(x,y,z).multiply(entry.basis);
    batch.setMatrixAt(slot,matrix);
    batch.setColorAt(slot,new THREE.Color(color));
  }
  batch.name="Field equipment";
  batch.sortObjects=false;
  batch.castShadow=batch.receiveShadow=true;
  root.add(batch);
  return ()=>{batch.dispose();material.dispose();};
}
