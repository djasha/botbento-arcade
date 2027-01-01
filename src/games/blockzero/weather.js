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
    // Signs outnumber street lamps in the two dense night districts.
    uNeon: { value: manifest.id === "neonquay" || manifest.id === "chromehelix" ? .16 : manifest.night ? .05 : 0 },
  };
  const material = new THREE.ShaderMaterial({
    name: "City rain",
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`
      attribute vec4 seed;
      uniform float uTime,uAmber,uNeon;
      uniform vec3 uCamPos;
      uniform vec2 uSpan;
      uniform sampler2D uRoof;
      varying vec3 vLight;
      varying vec4 vShape;
      varying vec3 vGlint;
      void main(){
        bool ring=gl_InstanceID<64;
        float span=ring?13.:23.;
        float pace=.84+.33*seed.w;
        float t=uTime*pace;
        vec3 wind=vec3(4.1,-17.,-5.2);
        // Wrap at the edges of the camera box, keeping drops fixed in world space.
        float ripple=seed.y+t*1.85;
        vec2 drift=ring?floor(ripple)*vec2(5.317,7.81):wind.xz*t;
        vec2 offset=mod(seed.xz*span-uCamPos.xz+drift+span*.5,span)-span*.5;
        vec2 xz=uCamPos.xz+offset;
        float roof=texture2D(uRoof,xz/uSpan+.5).r;
        float fade=1.-smoothstep(.39,.5,max(abs(offset.x),abs(offset.y))/span);
        float hue=fract(seed.y*43.);
        vec3 lamp=hue<uAmber ? vec3(1.32,.77,.31) : hue>1.-uNeon ? vec3(1.12,.38,.98) : vec3(.39,.79,1.28);
        vec4 eye;
        if(ring){
          float age=fract(ripple);
          // Only the exposed street plane catches rings, never walls or props.
          // No two drops land alike: vary their weight with the cell they hit.
          float weight=.7+.6*fract(seed.w*17.+floor(ripple)*.618);
          fade*=float(roof<.01)*(1.-age)*(1.-age)*smoothstep(0.,.06,age)*.72;
          eye=viewMatrix*vec4(xz.x,.019,xz.y,1.);
          float size=(.055+.25*age)*weight;
          eye.xyz+=mat3(viewMatrix)*vec3(position.x,0.,position.y)*size;
          vShape=vec4(position.xy,age,.055+.25*age);
          // The far side of a crest leans towards the lights behind it.
          vGlint=vec3(offset/max(.3,length(offset)),.5+.5*lamp.r);
        }else{
          float h=mod(8.*seed.y+wind.y*t-uCamPos.y+2.5,8.)-2.5;
          float y=uCamPos.y+h;
          fade*=smoothstep(.24,.55,y-roof)*smoothstep(-2.5,-2.,h)*(1.-smoothstep(4.8,5.5,h));
          eye=viewMatrix*vec4(xz.x,y,xz.y,1.);
          vec3 dir=mat3(viewMatrix)*normalize(wind);
          vec2 side=vec2(-dir.y,dir.x)/max(.001,length(dir.xy));
          // A 12 ms exposure of each drop's own speed draws its streak.
          float along=length(wind)*pace*(.0075+.0105*seed.w);
          float metres=-eye.z;
          eye.xyz+=dir*position.y*along;
          eye.xy+=side*position.x*max(.0065,metres*.0018);
          fade*=smoothstep(.8,2.9,metres)*(.2+.62*seed.w*seed.w);
          // Hold close drops back from the reticle. Distant ones melt into mist.
          float aim=length(offset.xy)<7. ? smoothstep(.03,.24,length(eye.xy)/max(.1,metres)) : 1.;
          fade*=mix(.38,1.,aim)*(1.-.42*smoothstep(6.5,11.5,metres));
          // Drops tumble, and flash as they fall past lamp height.
          float tumble=.5+.5*sin(t*27.+seed.y*97.);
          float lit=.62+.5*exp(-.16*(y-roof-4.)*(y-roof-4.));
          vShape=vec4(position.xy,-1.,0.);
          vGlint=vec3(lit*(.7+1.5*tumble*tumble*tumble),fade*(.55+.45*lit),0.);
        }
        vLight=lamp*fade;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vLight;
      varying vec4 vShape;
      varying vec3 vGlint;
      // A wave front of one thickness in metres, never thinner than a pixel.
      float crest(float r,float front,float width){
        float d=(r-front)/width;
        return exp(-d*d)*step(.0,front);
      }
      void main(){
        vec2 p=vShape.xy;
        if(vShape.z<0.){
          // Falling head first: a tapered tail of cool mist behind a bright tip.
          float s=p.y*.5+.5;
          float taper=mix(.3,1.,smoothstep(.0,.82,s));
          float body=exp(-4.*p.x*p.x/(taper*taper));
          float tail=s*s*(1.-smoothstep(.84,1.,s));
          float tip=smoothstep(.56,.8,s)*(1.-smoothstep(.86,1.,s));
          vec3 mist=vec3(.33,.47,.66)*vGlint.y;
          vec3 tint=mix(mist,vLight*vGlint.x,.3+.7*smoothstep(.3,.8,s));
          tint+=(vLight*.8+mist*1.2)*tip*vGlint.x;
          gl_FragColor=vec4(tint,body*tail*1.05);
          return;
        }
        // Three fronts leave the splash in turn and travel at one speed.
        float age=vShape.z,size=vShape.w,r=length(p);
        float pixel=fwidth(r),width=max(.0068/size,pixel*.8);
        float outer=crest(r,(.045+.235*age)/size,width);
        float middle=crest(r,(.235*(age-.13)+.018)/size*step(.13,age),width*.92);
        float inner=crest(r,(.235*(age-.3)+.01)/size*step(.3,age),width*.84);
        float rings=outer+.68*middle+.42*inner;
        // The splash itself, before the first ring has cleared it.
        rings+=.8*exp(-26.*r*r)*(1.-smoothstep(.04,.2,age));
        rings*=min(1.,.0068/size/max(.0001,pixel*.8)+.35)*(1.-smoothstep(.94,1.,r));
        float facing=dot(p/max(.001,r),vGlint.xy);
        float rim=pow(clamp(.5+.5*facing,0.,1.),3.);
        vec3 tint=vLight*(.5+.75*rim)+vec3(.86,.93,1.)*max(vLight.r,vLight.b)*rim*rim*.85;
        gl_FragColor=vec4(tint,rings);
      }`,
  });
  material.customProgramCacheKey = () => "bz:city-rain:glint-multiring";
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "City rain";
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  // The roof check walks the collision grid. A camera that holds still gets the same answer.
  const asked = new Float64Array(3).fill(NaN);
  let open = false;
  function skyAbove({ x, y, z }) {
    if (asked[0] !== x || asked[1] !== y || asked[2] !== z) {
      asked[0] = x; asked[1] = y; asked[2] = z;
      open = world.collision.ceiling(x, y, z, .08) === Infinity;
    }
    return open;
  }
  return {
    mesh, setTier,
    update(time, position, playing, indoor) {
      // The conservative grid also catches walls beside the camera. In a
      // tall cell confirm that something actually spans the player's head.
      const x = Math.floor(position.x * scale + width / 2);
      const z = Math.floor(position.z * scale + height / 2);
      mesh.visible = playing && !indoor && (position.y > (data[z * width + x] ?? 0) || skyAbove(position));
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
