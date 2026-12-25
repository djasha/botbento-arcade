import * as T from "three";
import { hook, inject, rimLight } from "../../pbr-craft.js";

// Keep a single multi-draw for all drivers. Two bytes distinguish the painted
// parts, pipes, tire shoulders and cast hubs independently of the chosen hue.
export function finishPart(geometry, name) {
  const { position } = geometry.attributes;
  const finish = new T.BufferAttribute(new Uint8Array(position.count*2), 2, true);
  for (let i=0; i<position.count; i++) {
    const chrome = name === "pipes" || (name === "wheel" && Math.hypot(position.getY(i),position.getZ(i)) < .315);
    const gloss = name === "body" || name === "bar";
    finish.setXY(i, chrome ? .17 : gloss ? .235 : .81, chrome ? .79 : gloss ? .18 : .025);
  }
  return geometry.setAttribute("finish", finish);
}

export function lacquer(detail) {
  const paint = new T.MeshStandardMaterial({ name: "Pepper lacquer", vertexColors: true });
  hook(paint, "garage"+!!detail, shader => {
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>",
      "attribute vec2 finish; varying vec2 response;"), "#include <begin_vertex>", "response=finish;");
    let f = inject(shader.fragmentShader, "#include <common>", "varying vec2 response;");
    // Keep the drivers' fur and their rubber tires free of machining lines.
    if (detail) f = inject(f, "#include <logdepthbuf_fragment>",
      "if (response.x>.6) gDetail=vec4(.5,.5,1.,.58);");
    f = inject(f, "#include <roughnessmap_fragment>", "roughnessFactor*=response.x;");
    f = inject(f, "#include <metalnessmap_fragment>", "metalnessFactor=response.y;");
    // Sky and warm pavement reflected in the rolled chrome lip.
    shader.fragmentShader = inject(f, "#include <opaque_fragment>", `
      vec3 r = transformDirectionByInverseViewMatrix(reflect(-normalize(vViewPosition),normal),viewMatrix);
      vec3 shine = mix(vec3(.19,.083,.054),vec3(.45,.73,1.),smoothstep(-.05,.13,r.y));
      shine += vec3(.8)*exp(-38.*abs(r.y-.24));
      outgoingLight += shine*response.y*(.19+.81*diffuseColor.rgb);
    `, true);
  });
  detail?.(paint, "steel", { project: "position.xz+position.y*vec2(.24,.63)", scale: 1.2, bump: .23, rough: .36 });
  return rimLight(paint, { sun: new T.Vector3(-42,64,-36).normalize(), tint: 0xffdaa3,
    cool: 0x576bb1, strength: .56, power: 2.9, shadowed: false });
}

// Local glow stays inside each scissored chase view, including split screen.
export function checkpointLights(root, bulbs) {
  const lamps = new T.InstancedMesh(new T.PlaneGeometry(1.36,1.36), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v;
      void main(){
        v=uv-.5;
        vec4 eye=modelViewMatrix*instanceMatrix[3];
        eye.xy+=position.xy;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `varying vec2 v;
      void main(){
        float d=dot(v,v);
        gl_FragColor=vec4(mix(vec3(1.,.37,.05),vec3(1.,.93,.62),exp(-92.*d)),
          .8*exp(-134.*d)+.41*exp(-22.*d));
        #include <colorspace_fragment>
      }`,
  }), bulbs.length);
  lamps.name = "Checkpoint halos";
  bulbs.forEach((m,i) => lamps.setMatrixAt(i,m));
  root.add(lamps);
}
