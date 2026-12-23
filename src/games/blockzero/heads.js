// Material for the operators' heads. One atlas per person holds skin, eyes and
// strand cards; the vertex alpha says which of them a triangle is.
import * as THREE from "three";

// Skin 0, eye .33, hair cards .66, cropped hair and beard shells 1.
const before = /* glsl */`
  vec4 texel=texture2D(map,vMapUv);float kind=vColor.a,isSkin=1.-step(.2,kind),isEye=step(.2,kind)*step(kind,.5),isHair=step(.5,kind)*step(kind,.8);
  diffuseColor.rgb*=texel.rgb*vColor.rgb;
  if(kind<.5&&!gl_FrontFacing)diffuseColor.rgb*=.03;
  if(kind>.8){float layer=clamp((vColor.r-.55)*2.2,0.,1.);diffuseColor.a=smoothstep(layer*.45,layer*.45+.5,texel.a);}
  else if(kind>.5)diffuseColor.a=texel.a;`;
// The detail map stores the normal in red and green and roughness in blue.
const detail = /* glsl */`
  vec3 grain=texture2D(normalMap,vNormalMapUv).xyz;roughnessFactor=grain.b;
  vec3 mapN=vec3((grain.xy*2.-1.)*normalScale*(1.-isEye),1.);mapN.z=sqrt(max(0.,1.-dot(mapN.xy,mapN.xy)));vec3 strand=normalize(tbn[1]);normal=normalize(tbn*mapN);`;
const light = /* glsl */`
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 L,V=normalize(vViewPosition),H,T=strand*sign(strand.y+.0001),lobes=vec3(0.);float turn,lit,a,b,shade=isHair*(texel.g-.12)*1.4;
    reflectedLight.indirectSpecular*=mix(1.,texel.a*texel.a,isSkin);reflectedLight.directSpecular*=mix(1.,texel.a,isSkin);
    if(kind>.8){reflectedLight.directSpecular*=diffuseColor.rgb;reflectedLight.indirectSpecular*=diffuseColor.rgb*2.;}
    // Direct light on this pixel without its colour, so hair highlights respect the shadows.
    float open=min(1.,dot(reflectedLight.directDiffuse,vec3(.333))/max(dot(diffuseColor.rgb,vec3(.333)),.01)*1.6);
    #pragma unroll_loop_start
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      L=directionalLights[i].direction;turn=dot(normal,L);
      // Red light bleeds past the terminator on skin.
      reflectedLight.directDiffuse+=isSkin*diffuseColor.rgb*vec3(.13,.04,.02)*directionalLights[i].color*smoothstep(-.42,.06,turn)*smoothstep(.62,.02,turn);
      if(isHair>.5){
        // Two highlights run across the strands, a white one and a tinted one. Thin edges glow from behind.
        H=normalize(L+V);a=dot(normalize(T+normal*(.10+shade)),H);b=dot(normalize(T+normal*(-.14+shade)),H);lit=clamp(turn*.75+.25,0.,1.)*open;
        lobes+=directionalLights[i].color*(lit*(pow(max(0.,1.-a*a),46.)*vec3(.034,.031,.028)+pow(max(0.,1.-b*b),11.)*diffuseColor.rgb*.37)+diffuseColor.rgb*.16*pow(max(0.,dot(-L,V)),3.));
      }
    }
    #pragma unroll_loop_end
    if(isHair>.5){reflectedLight.directSpecular=reflectedLight.directSpecular*.12+lobes;reflectedLight.indirectSpecular*=diffuseColor.rgb*2.2;}
  }
  #endif`;

function headShader(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <map_fragment>", before).replace("#include <color_fragment>", "")
    .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ?", "gl_FrontFacing || vColor.a > .5 ?"))
    .replace("#include <normal_fragment_maps>", detail)
    .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>" + light);
}
/** Colour and shadow materials. `skin(shader)` adds the vertex skinning, `patch(material)` the scene's light rig. */
export function headMaterials(source, { patch = m => m, skin, pars = "", glow = "" } = {}) {
  for (const t of [source.map, source.normalMap]) t.anisotropy = 8;
  const material = patch(new THREE.MeshStandardMaterial({ map: source.map, normalMap: source.normalMap, vertexColors: true, side: THREE.DoubleSide, alphaTest: .38, alphaToCoverage: true, roughness: 1, metalness: 0 }));
  const after = shader => { skin?.(shader); headShader(shader); if (glow) shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", glow); };
  if (material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) material.onBeforeCompile = after; else { material.userData.pars = pars; material.userData.after = after; }
  const depth = new THREE.MeshDepthMaterial({ map: source.map, alphaTest: .4, side: THREE.DoubleSide });
  depth.onBeforeCompile = shader => {
    skin?.(shader);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 color;varying float kind;").replace("#include <begin_vertex>", "#include <begin_vertex>\nkind=color.a;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float kind;").replace("#include <map_fragment>", "if(kind>.5)diffuseColor.a=texture2D(map,vMapUv).a;");
  };
  depth.customProgramCacheKey = () => "bzheaddepth";
  return { material, depth };
}
