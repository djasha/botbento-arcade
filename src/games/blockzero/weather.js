import * as THREE from "three";
import { wetCity } from "./vehicle-mesh.js";

// The camera can see into a covered street even while out in the open. Bake
// the highest solid surface in each cell once. Include the indoor volumes
// over stairwells and atria where the collision roof itself has gaps.
function roofMap({ manifest, collision }) {
  const [w, d] = manifest.size, scale = w > 256 ? 1 : 2;
  const cols = w * scale, rows = d * scale, heights = new Float32Array(cols * rows);
  const radius = .72 / scale;
  for (let j = 0; j < rows; j++) {
    const z = (j + .5) / scale - d / 2;
    for (let i = 0; i < cols; i++) {
      const x = (i + .5) / scale - w / 2;
      heights[j * cols + i] = Math.max(0, collision.ground(x, Infinity, z, radius, 0, false));
    }
  }
  for (const [x, , z, right, roof, back] of manifest.indoor) {
    const end = Math.min(cols, Math.ceil((right + w / 2) * scale));
    const last = Math.min(rows, Math.ceil((back + d / 2) * scale));
    for (let j = Math.max(0, Math.floor((z + d / 2) * scale)); j < last; j++) {
      for (let i = Math.max(0, Math.floor((x + w / 2) * scale)); i < end; i++) {
        const k = j * cols + i;
        heights[k] = Math.max(heights[k], roof);
      }
    }
  }
  const texture = new THREE.DataTexture(heights, cols, rows, THREE.RedFormat, THREE.FloatType);
  texture.needsUpdate = true;
  return texture;
}

// One static seed per quad. The first 64 are puddle rings, so reducing the
// instance count changes the density without touching any buffer in play.
export function createWeather(scene, world, tier) {
  const { manifest } = world;
  if (!wetCity(manifest.id) || tier === "low") return null;
  const roof = roofMap(world), count = 64 + 480;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3));
  const seeds = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  let state = 261;
  const random = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) seeds.setXYZW(i, random(), random(), random(), random());
  geometry.setAttribute("seed", seeds);
  function setTier(next) { geometry.instanceCount = next === "medium" ? 64 + 352 : count; }
  setTier(tier);
  const { data, width, height } = roof.image;
  const scale = width / manifest.size[0];
  const uniforms = {
    uTime: new THREE.Uniform(0), uCamPos: { value: new THREE.Vector3() },
    uRoof: { value: roof }, uSpan: { value: new THREE.Vector2(...manifest.size) },
    uAmber: { value: manifest.id === "verdantnexus" || manifest.id === "neorebirth" ? .39 : .21 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`
      attribute vec4 seed;
      uniform float uTime,uAmber;
      uniform vec3 uCamPos;
      uniform vec2 uSpan;
      uniform sampler2D uRoof;
      varying vec3 vLight;
      varying vec3 vShape;
      void main(){
        bool ring=gl_InstanceID<64;
        float span=ring?13.:23.;
        float t=uTime*(.84+.33*seed.w);
        vec3 wind=vec3(4.1,-17.,-5.2);
        // Wrap at the edges of the camera box, keeping drops fixed in world space.
        float ripple=seed.y+t*1.85;
        vec2 drift=ring?floor(ripple)*vec2(5.317,7.81):wind.xz*t;
        vec2 offset=mod(seed.xz*span-uCamPos.xz+drift+span*.5,span)-span*.5;
        vec2 xz=uCamPos.xz+offset;
        float roof=texture2D(uRoof,xz/uSpan+.5).r;
        float fade=1.-smoothstep(.39,.5,max(abs(offset.x),abs(offset.y))/span);
        vec4 eye;
        if(ring){
          float age=fract(ripple);
          // Only the exposed street plane catches rings, never walls or props.
          fade*=float(roof<.01)*(1.-age)*(1.-age)*smoothstep(0.,.08,age)*.48;
          eye=viewMatrix*vec4(xz.x,.019,xz.y,1.);
          eye.xyz+=mat3(viewMatrix)*vec3(position.x,0.,position.y)*(.045+.21*age);
          vShape=vec3(position.xy,age);
        }else{
          float h=mod(8.*seed.y+wind.y*t-uCamPos.y+2.5,8.)-2.5;
          float y=uCamPos.y+h;
          fade*=smoothstep(.24,.55,y-roof)*smoothstep(-2.5,-2.,h)*(1.-smoothstep(4.8,5.5,h));
          eye=viewMatrix*vec4(xz.x,y,xz.y,1.);
          vec3 dir=mat3(viewMatrix)*normalize(wind);
          vec2 side=vec2(-dir.y,dir.x)/max(.001,length(dir.xy));
          eye.xyz+=dir*position.y*(.13+.21*seed.w);
          eye.xy+=side*position.x*max(.006,-eye.z*.00165);
          fade*=smoothstep(.65,2.1,-eye.z)*(.12+.45*seed.w*seed.w);
          vShape=vec3(position.xy,-1.);
        }
        vLight=mix(vec3(.39,.79,1.28),vec3(1.32,.77,.31),step(fract(seed.y*43.),uAmber))*fade;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vLight;
      varying vec3 vShape;
      void main(){
        vec2 p=vShape.xy;
        float a;
        if(vShape.z<0.){
          a=exp(-4.*p.x*p.x)*(1.-smoothstep(.36,1.,abs(p.y)))*(.75+.25*p.y);
        }else{
          float r=length(p);
          a=1.-smoothstep(.025,.13,abs(r-.82));
          a+=.4*(1.-smoothstep(.03,.11,abs(r-.46)))*vShape.z;
        }
        gl_FragColor=vec4(vLight,a);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "City rain";
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  return {
    mesh, setTier,
    update(time, position, playing, indoor) {
      // The conservative grid also catches walls beside the camera. In a
      // tall cell confirm that something actually spans the player's head.
      const x = Math.floor(position.x * scale + width / 2);
      const z = Math.floor(position.z * scale + height / 2);
      mesh.visible = playing && !indoor && (position.y > (data[z * width + x] ?? 0) ||
        world.collision.ceiling(position.x, position.y, position.z, .08) === Infinity);
      if (!mesh.visible) return;
      uniforms.uTime.value = time;
      uniforms.uCamPos.value.copy(position);
    },
    dispose() {
      mesh.removeFromParent();
      roof.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
