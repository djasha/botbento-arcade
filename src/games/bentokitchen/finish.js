import * as T from "three";
import { hook, hotCore, inject, translucent } from "../../pbr-craft.js";

// The recipe palette doubles as a finish key. Resolve it once when the
// kitchen is fused, including attachments in the expanding bistro skin.
const cedar = new Set([0x9d4625,0xc9753a,0xffcf80,0xbc7044,0xcf8353,0xc15d32]);
const metal = new Set([0xb8692f,0xe38a45,0x9dbac6,0xd1e5eb,0xd7e2e8,0xe6e1ce,0x292433]);
export function cookware(mesh, detail) {
  const { color } = mesh.geometry.attributes;
  const finish = new T.BufferAttribute(new Uint8Array(color.count),1);
  const rgb = new T.Color();
  for (let i=0; i<color.count; i++) {
    const c = rgb.fromBufferAttribute(color,i).getHex();
    finish.setX(i, cedar.has(c) ? 1 : metal.has(c) ? 2 : c===0xff5423 || c===0xffce26 ? 3 : 0);
  }
  mesh.geometry.setAttribute("finish",finish);
  const m = mesh.material;
  const hammer = { value: detail.map("steel") };
  hotCore(m, { white: .28 });
  hook(m, "utensils", shader => {
    shader.uniforms.hammer = hammer;
    shader.vertexShader = inject(inject(shader.vertexShader, "#include <common>",
      "attribute float finish; varying float glaze;"), "#include <begin_vertex>", "glaze=finish;");
    let f = inject(shader.fragmentShader, "#include <common>", "varying float glaze; uniform sampler2D hammer;");
    f = inject(f, "#include <logdepthbuf_fragment>", `
      if(glaze>1.5 && glaze<2.5) {
        gDetail = texture2D(hammer, gDetailUv*1.7);
        gDetail.xy = .5+(gDetail.xy-.5)*1.8;
      } else if(glaze<.5) gDetail = mix(vec4(.5,.5,1.,.7),gDetail,.24);`);
    f = inject(f, "#include <roughnessmap_fragment>",
      "roughnessFactor *= glaze<.5 ? .78 : glaze<1.5 ? .39 : .31;");
    f = inject(f, "#include <metalnessmap_fragment>", "metalnessFactor=glaze>1.5 && glaze<2.5 ? .57 : .03;");
    shader.fragmentShader = inject(f, "#include <emissivemap_fragment>",
      "totalEmissiveRadiance=step(2.5,glaze)*vec3(4.5,1.36,.21);");
  });
  detail(m,"wood",{project:"position.xz+position.y*vec2(.28,.76)",scale:1.6,bump:.26,cavity:.61,rough:.55});
}

export function lanternLight(material, sun) {
  hotCore(material, { white: .23 });
  hook(material, "paper light", shader => {
    shader.fragmentShader = inject(shader.fragmentShader, "#include <emissivemap_fragment>", `
      float paper = smoothstep(.66,.98,vColor.r);
      totalEmissiveRadiance = paper*(totalEmissiveRadiance+vec3(2.55,.54,.065));`);
  });
  translucent(material, { sun, tint: 0xffb067, thin: .42 });
}

export function noren(mesh, detail, sun, animated) {
  const time = { value: 0 };
  mesh.name = "Noren";
  mesh.castShadow = false;
  detail(mesh.material,"cloth",{project:"position.xy",scale:2.3,bump:.36,cavity:.45});
  translucent(mesh.material,{sun,tint:0xffb771,thin:.52});
  hook(mesh.material, "noren", shader => {
    shader.uniforms.curtainTime=time;
    shader.vertexShader = inject(inject(shader.vertexShader,"#include <common>","uniform float curtainTime;"),
      "#include <begin_vertex>", `
        float hem = clamp((2.49-position.y)*1.3,0.,1.);
        transformed.z+=hem*(.035*sin(position.x*3.6+curtainTime*1.9)+.046*cos(position.x*6.-curtainTime));`);
  });
  animated.push(t => { time.value=t; });
}
