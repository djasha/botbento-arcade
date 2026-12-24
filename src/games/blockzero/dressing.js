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
    add("palm_date",s*37.4,-.08,-s*8,s*.85,8.7);
  }
  // Only swap the cab. The rear doors, ramp and interior use the baked
  // geometry so both approaches to the hold still match the collision map.
  const truck=100*Math.PI/180, bus=-82*Math.PI/180;
  add("kamaz_cab",3.5+Math.cos(truck)*2.92,0,5.4-Math.sin(truck)*2.92,truck+Math.PI/2,[2.94,3.02,2.31],new THREE.Color(1.25,1.62,2.1));
  add("sedan",-5.6,0,-14.4,.35,[2.06,1.45,4.47]);
  for (const side of [-1,1]) {
    for (const u of [-3.3,-2.15]) {
      const v = side*1.31;
      add("tyre",3.5+u*Math.cos(truck)+v*Math.sin(truck),-.012,5.4-u*Math.sin(truck)+v*Math.cos(truck),truck,[1.15,1.15,.28]);
    }
    for (const x of [-3.4,2.38]) {
      const z=side*1.375;
      add("tyre",-1.9+x*Math.cos(bus)+z*Math.sin(bus),-.012,-4-x*Math.sin(bus)+z*Math.cos(bus),bus,[1.13,1.13,.26]);
    }
    for(let i=0;i<11;i++) {
      const x=i*6.1-31, z=(25+Math.cos(i*17)*2.4)*side;
      add(i%4?"rock_boulder":"cliff_boulders",x,-.71,z,i*3.71,[4+i%3,2.1+i%4*.48,3.8],sand);
      add("shrub",x+1.4,-.15,z-4.8*side,i,[2.21,.94,1.43],0xeacba2);
      if(i%4===0) add("palm_date",x-2,-.26,z+2.5*side,i*2,7+i*.43);
    }
    add("sandbags",side*19,-.1,side*25,side*.8,1.31);
    add("concrete_barrier",side*7,0,side*19.5,.12,[3.2,1.4,.62]);
  }
  add("generator",-22.9,.97,-6.52,-.1,.54);
  add("military_crate",-16.71,.41,2.16,1.62,.28);
  add("military_crate",17.27,.72,6.52,Math.PI,.3);
  add("military_crate",17.69,.39,.25,.15,.34);
  add("ammo_box",-16.64,.695,2.01,.48,.19);
  add("ammo_box",17.51,.73,.23,1.11,.21);
  add("generator",2.86,1.67,4.64,.16,.48);
  for(let j=0;j<3;j++) add("barrel",-8+j*.8,0,-19.17,.89*j,1.1);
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
function spiredistrict(add) {
  for (const s of [-1,1]) {
    const side=-s*Math.PI/2;
    for (const z of [-16,15]) {
      add("desert_trees",s*5.37,.52,z,s*.79,[5.1,7.9,4.6],0x92c37d);
      add("shrub",s*5.35,.6,z,Math.PI*.5,[3,.93,1.35],0x95ab68);
    }
    for (const z of [-20,-9,5,18]) add("street_lamp",s*6.25,.13,z,side,4.35);
    for (const z of [-18,18]) {
      add("door_shutter",s*9.58,.128,z,side,[3.07,2.39,.16]);
      add("apartments_facade",s*9.66,4.4,z+1.48,side,[1.98,2.65,.42]);
      add("window_shutter",s*9.54,4.45,z-1.48,side,[1.57,2.32,.27]);
      add("ac_unit",s*9.31,7.13,z+4.44,side,[1.22,.73,.58]);
    }
    for (let i=1;i<3;i++) add("fire_escape",s*8.31,3.8+i*3.24,0,side+Math.PI*(i%2),[4.49,4.17,.87],0x494344);
    add("passenger_cars",s*3.15,0,-s*26.4,.35,[4.4,1.4,1.96],0x66636a);
  }
}

function depot(add) {
  for (const s of [-1,1]) {
    const yaw=s>0?Math.PI:0;
    add("overhead_crane",0,7.8,21.5*s,yaw,[30,5.1,5.2]);
    add("container_rusted",13*s,0,13*s,yaw,[6,2.8,3.12]);
    add("container_rusted",-8*s,0,5*s,yaw,[8,2.8,3.12],s>0?0xffd5b4:0xc1e1f5);
    add("container_open",-5*s,5.65,20.53*s,yaw,[7.8,2.85,2.96]);
    add("forklift",5*s,5.65,20.53*s,Math.PI*.5+s*.12,2.63);
    for (const x of [-17,17]) {
      add("flood_light",x,9.76,16*s,yaw,.64);
      add("pipes",x,4.02,16*s,yaw,[.38,4.46,.38]);
    }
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

export function dressLevel(root, source, id, placements, detail=false) {
  const items=[], registry=new Map();
  let vertices=0, indices=0;
  source.updateMatrixWorld(true);
  const layout = placements ? add => placements.forEach(item=>add(...item)) : {testsite:site,depot,skydeck:roof,spiredistrict}[id];
  layout((key,x,y,z,yaw,size,color=0xffffff)=>{
    if (id==="testsite" && ["kamaz_cab","tyre","sedan"].includes(key)===detail) return;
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
  const matrix=new THREE.Matrix4(), scale=new THREE.Vector3(), distant=[];
  for(const {key,x,y,z,yaw,size,color} of items) {
    const entry=registry.get(key), slot=batch.addInstance(entry.id);
    if(Array.isArray(size)) scale.fromArray(size).divide(entry.dims);
    else scale.setScalar(size/entry.dims.y);
    matrix.makeRotationY(yaw).scale(scale).setPosition(x,y,z).multiply(entry.basis);
    if (!placements && (Math.abs(x)>36 || Math.abs(z)>(id==="testsite"?21:31))) distant.push(slot);
    batch.setMatrixAt(slot,matrix);
    batch.setColorAt(slot,new THREE.Color(color));
  }
  batch.name=detail?"Scenery":"Field equipment";
  batch.sortObjects=false;
  batch.castShadow=!(placements && detail);
  batch.receiveShadow=true;
  // Distant cliffs and port scenery never cast shadows into playable lanes.
  if (distant.length) {
    batch.onBeforeShadow=function(...args) {
      for (const slot of distant) this.setVisibleAt(slot,false);
      THREE.BatchedMesh.prototype.onBeforeShadow.apply(this,args);
    };
    batch.onAfterShadow=function() {
      for (const slot of distant) this.setVisibleAt(slot,true);
    };
  }
  root.add(batch);
  return ()=>{
    batch.dispose();
    material.map?.dispose();
    material.normalMap?.dispose();
    material.dispose();
  };
}
