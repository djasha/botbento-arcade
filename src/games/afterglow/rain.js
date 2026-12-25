import * as T from "three";
import { CAUSTICS, MIRROR, bannerGeometry, hook, hotCore, inject, rimLight, translucent, windBlown } from "../../pbr-craft.js";
import { centre } from "./course.js";

// The red channel above one tags only glass inside the merged architecture.
export const lens = new T.Color(2, .76, .14);
export function beacon(material) {
  hotCore(material, { white: .34 });
  return hook(material, "amber glass", shader => {
    shader.fragmentShader = inject(shader.fragmentShader, "#include <emissivemap_fragment>",
      "totalEmissiveRadiance += step(1.5, vColor.r) * vec3(3.4,1.17,.16);");
  });
}

export function rain(root, actor, track, route, detail, mirror, high) {
  const time = { value: 0 }, sun = new T.Vector3(12,11,-18).normalize();
  const rim = { sun, tint: 0xffac68, cool: 0x769fff, strength: .94, shadowed: false };
  const coat = actor.getObjectByName("Hips").material;
  detail(coat, "cloth", { project: "position.xy + position.z*vec2(.53,.29)", scale: 2, bump: .42 });
  rimLight(coat, rim);
  translucent(actor.getObjectByName("Scarf").material, { sun, tint: 0xff7146, thin: .43 });
  detail(track.trim, "panel", { project: "position.xy + position.z*vec2(.34,.25)", bump: .39 });
  rimLight(track.trim, { ...rim, strength: .46 });

  // Stitched pennants on alternate tall lamp posts, clear of all three lanes.
  const cloth = detail(new T.MeshStandardMaterial({ color: 0xc93338, side: T.DoubleSide, roughness: .84 }),
    "cloth", { bump: .58 });
  translucent(cloth, { sun, tint: 0xff7532, thin: .51 });
  windBlown(cloth, { time, amount: .099, speed: 4.1, length: 1.26 });
  const flags = new T.InstancedMesh(bannerGeometry({ width: 1.38, height: .58, taper: .32, tatter: 0 }),
    cloth, route.roofs.length * 2);
  const pose = new T.Matrix4();
  flags.name = "Postal pennants";
  for (const [i, { start, end }] of route.roofs.entries()) {
    const stride = (end-start)/Math.ceil((end-start)/3.7);
    const d = start + (i ? .5 : 6.5)*stride;
    for (const side of [-1,1]) flags.setMatrixAt(i*2+(side+1)/2,
      pose.makeRotationY(side>0 ? -.42 : Math.PI+.42).setPosition(centre(d)+side*3.99,1.22,-d));
  }
  root.add(flags);

  // The seams stand proud. Only low places between them hold rain.
  const roof = detail(beacon(track.roof), "asphalt", { scale: 1.72, bump: .33, cavity: .73 });
  hook(roof, "rain" + high + !!mirror, shader => {
    Object.assign(shader.uniforms, { rainTime: time }, mirror?.uniforms);
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>", "varying vec3 roofAt;"),
      "#include <begin_vertex>", "roofAt = (modelMatrix*vec4(position,1.)).xyz;");
    let f = inject(shader.fragmentShader, "#include <common>", `
      varying vec3 roofAt; uniform float rainTime;
      ${mirror ? MIRROR : ""}
      ${high ? CAUSTICS : ""}`);
    f = inject(f, "#include <roughnessmap_fragment>", `
      vec2 p = roofAt.xz;
      float pool = .41*sin(p.x*1.63 + sin(p.y)) + .33*cos(p.y*1.47 + p.x)
                 + .25*cos(p.x*3.1-p.y*2.16) + .28*(gDetail.b-.87);
      float wet = (1.-step(.006,abs(roofAt.y))) * smoothstep(.09,.49,pool);
      roughnessFactor = mix(.71,.14,wet);`);
    shader.fragmentShader = inject(f, "#include <opaque_fragment>", `
      if(wet>.001){
        float grazing = 1. - saturate(dot(normal,normalize(vViewPosition)));
        vec3 reflected = mix(vec3(.29,.21,.41), vec3(1.,.55,.32),grazing);
        ${mirror ? "vec4 seen=craftMirror(roofAt,(gDetail.xy-.5)*.018); reflected=mix(reflected,seen.rgb,seen.a);" : ""}
        outgoingLight = mix(outgoingLight*.89,reflected,wet*(.13+.62*grazing*grazing));
        ${high ? "outgoingLight += vec3(.104,.076,.048)*wet*craftCaustics(p*.8,rainTime*.36);" : ""}
      }`, true);
  });
  return t => { time.value = t; };
}
