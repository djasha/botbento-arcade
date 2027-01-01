// Loaded only for explicit High / Ultra. Authoritative collision stays identical
// at every preset. The visual ray just seats the impact on the rendered surface.
import * as THREE from "three";
import { CSM } from "three/addons/csm/CSM.js";
import { MeshBVH } from "three-mesh-bvh";
import { N8AOPostPass } from "n8ao";

// The map owns its frozen casters. Anything else (including a flying
// grenade or a skinned operator) may change without moving the camera.
function dynamicCaster(node, map) {
  if (!node.visible || node === map) return false;
  if (node.castShadow && !node.isLight) return true;
  const list = node.children;
  for (let i = 0; i < list.length; i++) if (dynamicCaster(list[i], map)) return true;
  return false;
}

// The far cascade starts some 20 m out. It follows the camera in these steps, or on every other
// moving frame, whichever comes first. A shadow map keeps the matrix it was drawn with, so a
// held one stays where the world is.
const STEP=.35*.35, TURN=1+2*Math.cos(.05);
function strayed(from,to) {
  const a=from.elements, b=to.elements, x=a[12]-b[12], y=a[13]-b[13], z=a[14]-b[14];
  return x*x+y*y+z*z>=STEP ||
    a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[4]*b[4]+a[5]*b[5]+a[6]*b[6]+a[8]*b[8]+a[9]*b[9]+a[10]*b[10]<=TURN;
}

export function detailLighting(scene, camera, map, ultra) {
  const proxy=map.group.getObjectByName("shadow");
  const bvh=proxy && new MeshBVH(proxy.geometry,{indirect:true});
  const ray=new THREE.Ray(), mark={};
  const light=map.sun, originals=new Map();
  const view=new THREE.Matrix4(), distant=new THREE.Matrix4(), projection=new THREE.Matrix4(), direction=new THREE.Vector3();
  let csm, layers, hadCasters=true, moving=false, held=false;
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
      sun.shadow.autoUpdate=false;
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
    cascades: !!csm,
    update() {
      if(!csm) return;
      const lens=!projection.equals(camera.projectionMatrix);
      const swung=!direction.equals(csm.lightDirection);
      const moved=lens || swung || !view.equals(camera.matrixWorld);
      if(moved) {
        if(lens) { projection.copy(camera.projectionMatrix); csm.updateFrustums(); }
        view.copy(camera.matrixWorld);
        direction.copy(csm.lightDirection);
        csm.update();
      }
      // A moving camera already requires a redraw. Only search for moving
      // casters in a stationary view, then clear their last imprint once.
      const active=moved || dynamicCaster(scene,map.group);
      const reset=light.shadow.needsUpdate || layers!==camera.layers.mask;
      if(active || hadCasters || reset) {
        // Near shadows never wait. A view that holds still, has just set off or sees a new lens gets both.
        const all=reset || lens || swung || !moved || !moving || held || strayed(distant,camera.matrixWorld);
        for(let i=0;i<csm.lights.length;i++) if(all || !i) csm.lights[i].shadow.needsUpdate=true;
        if(all) distant.copy(camera.matrixWorld);
        held=!all;
        light.shadow.needsUpdate=false;
      }
      moving=moved;
      layers=camera.layers.mask;
      hadCasters=active;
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
      light.shadow.needsUpdate=true;
    },
  };
}

// N8AO consumes linear HDR colour and world depth before the first-person layer.
// Its output goes straight to the existing bloom and grading chain.
export function ambientOcclusion(scene,camera,target) {
  const depthTexture=new THREE.DepthTexture(4,4);
  const source=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,depthTexture,samples:0});
  const ao=new N8AOPostPass(scene,camera,4,4);
  // Select the same no-mip shader now that N8AO would select on first use.
  ao.depthMipsSupported=false;
  ao.setQualityMode("Low");
  Object.assign(ao.configuration,{halfRes:true,aoRadius:.58,distanceFalloff:.47,intensity:1.55,gammaCorrection:false,
    transparencyAware:false,depthMips:false,denoiseIterations:1});
  // N8AO only stops looking for glass once its flag changes. A scene without any
  // at this point would be walked on every frame, and drawn twice more later.
  ao.autoDetectTransparency=false;
  ao.setDepthTexture(depthTexture);
  // N8AO 2.1.2 composites into a private HDR buffer and then performs a
  // 1:1 texture copy. Our input and destination are already distinct. Write
  // the full-screen composite straight to the post target, retaining depth
  // for the subsequent hand pass and avoiding another full-size allocation.
  ao.outputTargetInternal.dispose();
  ao.outputTargetInternal=target;
  ao.copyQuad.render=()=>{};
  return {
    source,
    materials:[ao.depthDownsampleQuad.material,ao.effectShaderQuad.material,
      ao.standardDenoiseMaterial,ao.standardCompositerMaterial],
    resize(w,h) {
      if(source.width===w && source.height===h) return;
      source.setSize(w,h); ao.setSize(w,h);
    },
    render(renderer) { ao.render(renderer,source,target); },
    dispose() {
      // Pass.dispose only finds direct properties, not nested quad materials.
      // Detach the borrowed output and the depth texture owned by source.
      ao.outputTargetInternal=null;
      ao.depthTexture=null;
      ao.depthDownsampleQuad.dispose();
      ao.effectShaderQuad.material.dispose();
      ao.copyQuad.material.dispose();
      ao.dispose();
      source.dispose();
    },
  };
}
