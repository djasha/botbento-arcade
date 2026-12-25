import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { caustics, surfaceMap } from "../ionwake/surfaces.js";

export const STONE = 0, BRASS = 1, SILK = 2, LAMP = 3;

// The actor and lantern animate as rigid assemblies. Bake their local
// transforms before placement, leaving the editable GLB builder untouched.
export function batchAssembly(root) {
  const batches = new Map();
  root.updateMatrixWorld(true);
  root.traverse(part => {
    if (!part.isMesh) return;
    const { geometry, material } = part;
    const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(copy.applyMatrix4(part.matrixWorld));
    geometry.dispose();
  });
  root.clear();
  for (const [material, parts] of batches) {
    const mesh = new T.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    parts.forEach(part => part.dispose());
  }
  return root;
}

// A single scalar on each instance selects the finish, keeping the four
// primitive batches intact even where several finishes share a colour.
export function marketMaterial(night) {
  const material = new T.MeshStandardMaterial({
    name: "Courtyard finishes", map: surfaceMap(491, true), roughness: .89,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.sunStrength = { value: night ? .28 : 1 };
    shader.vertexShader = "attribute float finishId; flat varying float kind; varying vec3 world;\n" +
      shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
        kind=finishId;
        world=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
    shader.fragmentShader = "uniform float sunStrength; flat varying float kind; varying vec3 world;\n" +
      shader.fragmentShader.replace("#include <map_fragment>", `
        float stone=float(kind==0.);
        float brass=float(kind==1.);
        float silk=float(kind==2.);
        float lamp=float(kind==3.);
        vec2 uvStone=world.xz+world.y*vec2(.38,.91);
        vec4 relief=texture2D(map,uvStone*.38);
        diffuseColor.rgb*=1.+stone*(.19*(relief.b-.5)-.31*relief.a);`)
      .replace("#include <roughnessmap_fragment>", `
        float roughnessFactor=mix(.75+.22*relief.b,.17+.09*relief.b,brass);`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=.62*brass;")
      .replace("#include <normal_fragment_maps>", `
        vec3 slope=vec3(relief.r-.5,0.,relief.g-.5);
        normal=normalize(normal+mat3(viewMatrix)*slope*.76*stone);`)
      .replace("#include <opaque_fragment>", `
        vec3 V=normalize(vViewPosition);
        vec3 L=mat3(viewMatrix)*normalize(vec3(-9.,13.,-7.));
        float through=saturate(-dot(normal,L)*.7+.3);
        float scatter=through*(.42+.58*pow(saturate(dot(-V,L)),3.));
        outgoingLight+=diffuseColor.rgb*vec3(1.,.68,.37)*silk*sunStrength*scatter*1.45;
        float edge=pow(1.-saturate(dot(normal,V)),3.);
        outgoingLight+=vec3(1.,.54,.14)*brass*(.13+.42*edge);
        outgoingLight+=vec3(3.6,1.52,.24)*lamp;
        float haze=smoothstep(12.,46.,length(vViewPosition))*exp(-max(0.,world.y)*.2);
        outgoingLight=mix(outgoingLight,vec3(1.,.66,.39),.22*haze*sunStrength);
        #include <opaque_fragment>`);
  };
  return material;
}

// Two shallow rills follow the brass floor inlays. Their recessed edges
// darken the tile bed. In the port variant the water continues under the pier.
export function canals(scene, night, port) {
  const strips = [2.92, 6.18].map(r => new T.RingGeometry(r-.26, r+.26, 112)
    .rotateX(-Math.PI/2).translate(0,.009,0));
  if (port) strips.push(new T.PlaneGeometry(128,128).rotateX(-Math.PI/2).translate(0,-.13,0));
  const geometry = mergeGeometries(strips);
  strips.forEach(part => part.dispose());
  const clock = { value: 0 };
  const water = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms: { clock, daylight: { value: night ? .24 : 1 } },
    vertexShader: `varying vec3 world;
      void main(){world=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: "#include <common>\n" + caustics + `
      varying vec3 world;
      uniform float clock, daylight;
      void main(){
        vec2 p=world.xz;
        float r=length(p);
        float edge=min(abs(r-2.92),abs(r-6.18));
        float shade=world.y<0.?1.:1.-.74*smoothstep(.16,.26,edge);
        vec2 waves=sin(p*vec2(5.,7.)+clock+sin(p.yx*3.1-clock*.7));
        vec3 N=normalize(vec3(.054*waves.x,1.,.044*waves.y));
        vec3 V=normalize(cameraPosition-world);
        vec3 R=reflect(-V,N);
        float F=pow(1.-saturate(dot(V,N)),4.);
        float pattern=causticLight(p*2.9+waves*.13,clock*.9);
        vec3 bed=(vec3(.015,.26,.29)+vec3(.21,.58,.41)*pattern)*shade*daylight;
        vec3 sky=mix(vec3(.98,.57,.29),vec3(.19,.48,.63),saturate(R.y))*daylight;
        vec3 col=mix(bed,sky,.12+.77*F);
        float lamp=pow(saturate(dot(R,normalize(vec3(0.,2.,0.)-world))),68.);
        col+=vec3(1.,.49,.13)*lamp*1.7;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  water.name = "Mosaic canals";
  scene.add(water);
  return clock;
}
