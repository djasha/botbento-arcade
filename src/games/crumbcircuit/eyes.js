// Pepper's eyes: a clear dome over a sunken iris. The iris is found by bending
// the view ray at the surface, so it shifts behind the glass as she looks around.
import * as T from "three";

export function lookAlive(cat, ambient) {
  const pupils = ["left", "right"].map((side) => cat.getObjectByName(`cat-pupil-${side}`));
  const uniforms = { wide: { value: new T.Vector2(0.4, 0.5) }, hush: { value: new T.Vector3(...ambient[0]) } };
  const glass = new T.MeshPhysicalMaterial({
    name: "kitten-eye-glass",
    color: "#ffffff",
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.025,
    envMapIntensity: 1.15,
  });
  glass.customProgramCacheKey = () => "kitten-eye-glass";
  glass.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      "varying vec3 vDome, vLook;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vDome = position;
        vLook = (inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-position;`,
      );
    shader.fragmentShader =
      `varying vec3 vDome, vLook;
      uniform vec2 wide;
      uniform vec3 hush;
      float grain(float x){ return fract(sin(x*127.1)*43758.5453); }
      float hairs(float a, float n){ // noise around a circle, no seam
        float x = (a/6.2831853+.5)*n, i = floor(x), f = smoothstep(0.,1.,x-i);
        return mix(grain(mod(i,n)),grain(mod(i+1.,n)),f);
      }
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
        vec3 dome = normalize(vDome), ray = refract(-normalize(vLook),dome,.74);
        const float DEEP = .24, RIM = .955;
        float fall = max(0.,(dome.z-DEEP)/max(.08,-ray.z));
        vec2 at = dome.xy+ray.xy*fall;
        at = mix(dome.xy,at,step(DEEP,dome.z));
        float r = length(at), angle = atan(at.y,at.x), out1 = r/RIM;
        float pupil = length(at/wide), soft = max(.02,fwidth(pupil)*1.2);
        // Fibres run out from the pupil and fork on the way to the rim.
        float close1 = 1.-smoothstep(.006,.05,fwidth(r));
        float wave = angle+.06*sin(r*17.+hairs(angle,31.)*6.);
        float fibre = mix(.5,.5*hairs(wave,71.)+.3*hairs(wave+r*.25,149.)+.2*hairs(wave,283.),.35+.65*close1);
        float frill = smoothstep(.07,.0,abs(pupil-1.28-.16*hairs(angle,43.)));
        vec3 honey = vec3(1.,.47,.055), lime = vec3(.50,.66,.11), teal = vec3(.045,.34,.30), edge = vec3(.008,.035,.05);
        vec3 iris = mix(honey,lime,smoothstep(1.,1.5,pupil+.25*(fibre-.5)));
        iris = mix(iris,teal,smoothstep(.62,.93,out1+.14*(fibre-.5)));
        iris *= .48+1.1*fibre;
        iris += honey*frill*.3;
        iris = mix(iris,edge,smoothstep(.86,1.0,out1));
        // The dome gathers light on the side away from the window.
        float glow = smoothstep(.75,-.85,at.y+.25*at.x);
        float shade = mix(.30,1.,smoothstep(.98,.18,dome.y))*mix(.5,1.,smoothstep(1.,1.22,pupil));
        iris *= mix(.42,1.5,glow)*shade;
        iris = mix(vec3(.0035,.005,.011),iris,smoothstep(1.-soft,1.+soft,pupil));
        iris = mix(iris,vec3(.016,.022,.026),smoothstep(.99,1.06,out1));
        diffuseColor.rgb = iris;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb*hush*.62;",
        );
  };
  for (const pupil of pupils) {
    const ball = cat.getObjectByName(pupil.name.replace("pupil", "eye"));
    ball.material.dispose();
    ball.material = glass;
    pupil.visible = false;
  }
  return () => {
    uniforms.wide.value.set(0.375 * pupils[0].scale.x, 0.455 * pupils[0].scale.y);
  };
}
