// Loaded only for explicit High / Ultra. Authoritative collision stays identical
// at every preset. The visual ray just seats the impact on the rendered surface.
import * as THREE from "three";
export { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { CSM } from "three/addons/csm/CSM.js";
import { MeshBVH } from "three-mesh-bvh";
import { N8AOPostPass } from "n8ao";

export function detailLighting(scene, camera, map, ultra) {
  const proxy=map.group.getObjectByName("shadow");
  const bvh=proxy && new MeshBVH(proxy.geometry,{indirect:true});
  const ray=new THREE.Ray(), mark={};
  const light=map.sun, originals=new Map();
  let csm, previousFov, previousAspect;
  // CSM installs chunks globally. Limit those changes to the lifetime of this
  // stage and keep the custom skin and baked-light callbacks on all materials.
  const {lights_fragment_begin,lights_pars_begin}=THREE.ShaderChunk;
  if(light.castShadow) {
    light.visible=false;
    csm=new CSM({camera,parent:map.group,maxFar:84,cascades:2,shadowMapSize:ultra?2048:1536,
      lightDirection:map.sunDir.clone().negate(),lightIntensity:light.intensity,shadowBias:-.00032,
      lightNear:1,lightFar:185,lightMargin:50,mode:"practical"});
    for (const sun of csm.lights) {
      sun.color.copy(light.color);
      sun.shadow.normalBias=.017;
    }
    scene.traverse(o=>{
      const m=o.material;
      if(!m?.isMeshStandardMaterial || originals.has(m)) return;
      const patch=m.onBeforeCompile;
      originals.set(m,patch);
      csm.setupMaterial(m);
      const shadows=m.onBeforeCompile;
      m.onBeforeCompile=function(shader,r) { patch.call(this,shader,r); shadows.call(this,shader,r); };
      m.needsUpdate=true;
    });
  }
  return {
    update() {
      if(!csm) return;
      if(previousAspect!==camera.aspect || previousFov!==camera.fov) {
        previousAspect=camera.aspect; previousFov=camera.fov; csm.updateFrustums();
      }
      csm.update();
    },
    surface(r) {
      if(!bvh) return r;
      ray.direction.set(r.dx,r.dy,r.dz);
      ray.origin.set(r.x,r.y,r.z).addScaledVector(ray.direction,-.22);
      const hit=bvh.raycastFirst(ray,THREE.DoubleSide,0,.44);
      if(!hit) return r;
      const {point:p,face:{normal:n}}=hit;
      if(n.dot(ray.direction)>0)n.negate();
      mark.x=p.x; mark.y=p.y; mark.z=p.z; mark.nx=n.x; mark.ny=n.y; mark.nz=n.z; mark.mat=r.mat;
      return mark;
    },
    dispose() {
      if(!csm) return;
      csm.remove(); csm.dispose();
      for(const sun of csm.lights) sun.shadow.dispose();
      for(const [m,patch] of originals) { m.onBeforeCompile=patch; m.needsUpdate=true; }
      Object.assign(THREE.ShaderChunk,{lights_fragment_begin,lights_pars_begin});
      light.visible=true;
    },
  };
}

// N8AO consumes linear HDR colour and world depth before the first-person layer.
// Its output goes straight to the existing bloom and grading chain.
export function ambientOcclusion(scene,camera,samples=0) {
  const depthTexture=new THREE.DepthTexture(4,4);
  const source=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,depthTexture,samples});
  const ao=new N8AOPostPass(scene,camera,4,4);
  ao.setQualityMode("Low");
  Object.assign(ao.configuration,{halfRes:true,aoRadius:.58,distanceFalloff:.47,intensity:1.55,gammaCorrection:false,
    transparencyAware:false,depthMips:false,denoiseIterations:1});
  ao.setDepthTexture(depthTexture);
  return {
    source,
    resize(w,h) { source.setSize(w,h); ao.setSize(w,h); },
    render(renderer,output) { ao.render(renderer,source,output); renderer.setRenderTarget(output); },
    dispose() { ao.dispose(); source.dispose(); },
  };
}
