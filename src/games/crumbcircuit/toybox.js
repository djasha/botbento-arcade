// Life on the toys: fine scratches in the lacquer, dust along the sills and
// metal flake. The models themselves stay clean for the collector's viewer.
export function playedWith(car, rich) {
  const seen = new Set();
  car.traverse((o) => {
    const mat = o.material;
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    const paint = mat.name === "candy-enamel",
      rubber = mat.name === "rubber";
    if (!paint && !rubber && mat.name !== "satin-trim") return;
    const kind = paint ? "paint" : rubber ? "rubber" : "trim";
    mat.customProgramCacheKey = () => "crumb-toy-" + kind;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 vPart;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvPart = position;");
      shader.fragmentShader =
        `varying vec3 vPart;
        float speck(vec3 v){ v = fract(v*vec3(.1031,.1030,.0973)); v += dot(v,v.yzx+33.33); return fract((v.x+v.y)*v.z); }
        float cloud(vec3 p){
          vec3 i = floor(p), f = p-i; f = f*f*(3.-2.*f);
          vec4 a = vec4(speck(i),speck(i+vec3(1,0,0)),speck(i+vec3(0,0,1)),speck(i+vec3(1,0,1)));
          vec4 b = vec4(speck(i+vec3(0,1,0)),speck(i+vec3(1,1,0)),speck(i+vec3(0,1,1)),speck(i+vec3(1,1,1)));
          a = mix(a,b,f.y); a.xy = mix(a.xz,a.yw,f.x); return mix(a.x,a.y,f.z);
        }
        ${
          paint
            ? `// Hairlines in a few directions, as if many small hands had held it.
        float scratch(vec2 p, float turn){
          float c = cos(turn), s = sin(turn); p = mat2(c,s,-s,c)*p;
          vec2 cell = vec2(5.,64.); vec2 i = floor(p*cell), f = p*cell-i;
          float r = speck(vec3(i,turn*9.));
          float w = fwidth(p.y*64.);
          float line = 1.-smoothstep(.05,.05+w,abs(f.y-.5-.3*(f.x-.5)*(r-.5)));
          return step(.9,r)*line*smoothstep(0.,.25,f.x)*smoothstep(1.,.6,f.x)/(1.+w*2.);
        }`
            : ""
        }\n` +
        shader.fragmentShader
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            float near1 = 1.-smoothstep(5.,13.,length(vViewPosition));
            float dusty = ${
              rubber
                ? "(.25+.5*cloud(vPart*19.))*.42"
                : "vPart.y>.36 ? 0. : smoothstep(.36,.13,vPart.y)*(.35+.65*cloud(vPart*vec3(11.,23.,9.)))*.5"
            };
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.60,.43,.29),dusty);
            ${
              paint
                ? `float marks = near1 <= 0. ? 0. : near1*(scratch(vPart.xz,.5)+scratch(vPart.xz*1.3+3.,-.9)${rich ? "+scratch(vPart.zy*1.1+7.,.25)" : ""});
            diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*.72+vec3(.15,.13,.12),min(1.,marks)*.42);`
                : ""
            }`,
          )
          .replace(
            "#include <lights_physical_fragment>",
            `#include <lights_physical_fragment>
            material.roughness = min(1.,material.roughness+dusty*.5);
            ${paint ? "material.clearcoat *= 1.-dusty; material.clearcoatRoughness = min(1.,material.clearcoatRoughness+dusty*.4+min(1.,marks)*.3);" : ""}`,
          );
    };
  });
}
