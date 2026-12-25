import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { SCREEN, hook, hotCore, inject, translucent, useFilmic } from "../../pbr-craft.js";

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

// The lanterns already have soft radial halos. One reduced bloom level is
// enough for the hot cores, with the final blend and ACES in the same draw.
export function kitchenFinish(renderer, scene, camera, setDraw, high) {
  const restore = useFilmic(renderer, 1.01);
  if (!high || !setDraw || !renderer?.isWebGLRenderer) return restore;
  const sceneHDR = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 });
  const target = () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  const bright = target(), horizontal = target(), vertical = target();
  const uniforms = { source: { value: sceneHDR.texture }, glow: { value: vertical.texture }, stepUV: { value: new T.Vector2() } };
  const pass = fragment => new T.ShaderMaterial({
    vertexShader: SCREEN, uniforms, depthTest: false, depthWrite: false,
    fragmentShader: `varying vec2 vUv; uniform sampler2D source, glow; uniform vec2 stepUV;
      void main(){ ${fragment} }`,
  });
  const threshold = pass(`
    vec3 c = clamp(texture2D(source,vUv).rgb, 0., 4.);
    gl_FragColor = vec4(c * smoothstep(1.52,1.82,dot(c,vec3(.299,.587,.114))),1.);`);
  const blur = pass(`
    vec3 c = texture2D(source,vUv).rgb * .4;
    c += (texture2D(source,vUv-stepUV).rgb + texture2D(source,vUv+stepUV).rgb) * .3;
    gl_FragColor = vec4(c,1.);`);
  const grade = pass(`
    gl_FragColor = vec4(texture2D(source,vUv).rgb + .15 * texture2D(glow,vUv).rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  `);
  const quad = new FullScreenQuad(threshold);
  function render(material, input, output) {
    uniforms.source.value = input.texture;
    material.uniformsNeedUpdate = true;
    quad.material = material;
    renderer.setRenderTarget(output);
    quad.render(renderer);
  }
  function draw() {
    renderer.setRenderTarget(sceneHDR);
    renderer.render(scene, camera);
    render(threshold, sceneHDR, bright);
    uniforms.stepUV.value.set(1.3 / bright.width, 0);
    render(blur, bright, horizontal);
    uniforms.stepUV.value.set(0, 1.3 / bright.height);
    render(blur, horizontal, vertical);
    render(grade, sceneHDR, null);
  }
  draw.bloom = { materialHighPassFilter: threshold, renderTargetBright: bright,
    renderTargetsHorizontal: [horizontal], renderTargetsVertical: [vertical] };
  draw.resize = (w, h, ratio) => {
    const x = Math.max(1, Math.floor(w * ratio)), y = Math.max(1, Math.floor(h * ratio));
    sceneHDR.setSize(x, y);
    for (const layer of [bright, horizontal, vertical]) layer.setSize(Math.ceil(x / 5), Math.ceil(y / 5));
  };
  draw.dispose = () => {
    for (const resource of [sceneHDR, bright, horizontal, vertical, threshold, blur, grade, quad]) resource.dispose();
  };
  const size = renderer.getSize(new T.Vector2());
  draw.resize(size.x, size.y, renderer.getPixelRatio());
  setDraw(draw);
  return () => { setDraw(null); restore(); };
}
