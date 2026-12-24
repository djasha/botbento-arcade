// glTF splits a solid part at every material boundary. Keep the indexed
// positions and normals in joint space and carry the PBR factors per vertex.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function finishGeometry({geometry,material},maps) {
  const part=new THREE.BufferGeometry();
  part.setIndex(geometry.index);
  for (const name of ["position","normal"]) part.setAttribute(name,geometry.getAttribute(name));
  const count=part.attributes.position.count;
  function fill(name,values) {
    const data=new Float32Array(count*values.length);
    for (let i=0;i<count;i++) data.set(values,i*values.length);
    part.setAttribute(name,new THREE.BufferAttribute(data,values.length));
  }
  fill("color",material.color.toArray());
  fill("finish",[material.roughness,material.metalness]);
  fill("radiance",material.emissive.clone().multiplyScalar(material.emissiveIntensity).toArray());
  if (maps.length) {
    // The decoder supplies both normalized Uint16 and float UVs.
    const uv=geometry.attributes.uv, tile=maps.indexOf(material.map);
    const chart=new THREE.BufferAttribute(new Float32Array(count*3),3);
    for (let i=0;i<count;i++) chart.setXYZ(i,uv.getX(i),uv.getY(i),tile);
    part.setAttribute("chart",chart);
  }
  return part;
}

function finishes(maps) {
  const m=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true});
  // Preserve each source sampler and its mip chain. Expose the slots to
  // texture filtering and cache disposal just like ordinary material maps.
  maps.forEach((t,i)=>{ m["paint"+i]=t; });
  m.customProgramCacheKey=()=>"rigid-finishes-"+maps.length;
  m.onBeforeCompile=shader=>{
    const varyings="varying vec2 vFinish; varying vec3 vRadiance;\n";
    shader.vertexShader=varyings+"attribute vec2 finish; attribute vec3 radiance;\n"+
      shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
        vFinish=finish;
        vRadiance=radiance;`);
    shader.fragmentShader=varyings+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>","float roughnessFactor=vFinish.x;")
      .replace("#include <metalnessmap_fragment>","float metalnessFactor=vFinish.y;")
      .replace("#include <emissivemap_fragment>","totalEmissiveRadiance=vRadiance;");
    if (!maps.length) return;
    const chart="varying vec3 vChart;\n";
    shader.vertexShader=chart+"attribute vec3 chart;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\nvChart=chart;");
    // Compute UV derivatives before the per-triangle texture selection.
    let sample="vec2 dx=dFdx(vChart.xy),dy=dFdy(vChart.xy);\n";
    shader.fragmentShader=chart+shader.fragmentShader;
    maps.forEach((map,i)=>{
      shader.uniforms["paint"+i]={value:map};
      shader.fragmentShader="uniform sampler2D paint"+i+";\n"+shader.fragmentShader;
      sample+=`if (abs(vChart.z-${i}.)<.5) diffuseColor*=textureGrad(paint${i},vChart.xy,dx,dy);\n`;
    });
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",sample);
  };
  return m;
}

export function batchRigidFinishes(model) {
  const identity=new THREE.Matrix4();
  let plain;
  for (const joint of model.children) {
    if (!joint.isGroup) continue;
    const solid=[], painted=[];
    for (const child of joint.children) {
      const {geometry,material:m,matrix,children}=child;
      if (!geometry?.index || children.length || !matrix.equals(identity) ||
          !m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.side!==THREE.DoubleSide ||
          m.transparent || m.vertexColors || m.alphaTest || m.emissiveMap ||
          Object.values(m).some(v=>v?.isTexture && v!==m.map)) continue;
      if (!m.map) solid.push(child);
      else if (geometry.attributes.uv && !m.map.channel && !m.map.rotation &&
          m.map.offset.lengthSq()===0 && m.map.repeat.x===1 && m.map.repeat.y===1) painted.push(child);
    }
    for (const parts of [solid,painted]) {
      if (parts.length<2) continue;
      const maps=parts===solid ? [] : [...new Set(parts.map(o=>o.material.map))];
      if (maps.length>5) continue; // Leave sampler slots for shadows and the environment.
      const geometry=mergeGeometries(parts.map(o=>finishGeometry(o,maps)));
      if (!geometry) continue;
      const mesh=new THREE.Mesh(geometry,maps.length ? finishes(maps) : plain??=finishes(maps));
      mesh.name=joint.name+(maps.length ? "_paint" : "_finishes");
      joint.remove(...parts);
      joint.add(mesh);
    }
  }
}
