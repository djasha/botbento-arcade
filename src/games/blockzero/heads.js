// Material for the operators' heads. One atlas per person holds skin, eyes and
// strand cards; the vertex alpha says which of them a triangle is.
import * as THREE from "three";

// Skin 0, eye .33, hair cards .66, cropped hair and beard shells 1.
const before = /* glsl */`
  vec4 texel=texture2D(map,vMapUv);float kind=vColor.a,isSkin=1.-step(.2,kind),isEye=step(.2,kind)*step(kind,.5),isHair=step(.5,kind)*step(kind,.8);
  diffuseColor.rgb*=texel.rgb*vColor.rgb;
  if(kind<.5&&!gl_FrontFacing)diffuseColor.rgb*=.03;
  if(kind>.8){float layer=clamp((vColor.r-.55)*2.2,0.,1.);diffuseColor.a=texel.a*smoothstep(layer*.62,layer*.62+.22,texel.a);}
  else if(kind>.5)diffuseColor.a=texel.a;`;
// The detail map stores the normal in red and green and roughness in blue.
const detail = /* glsl */`
  vec3 grain=texture2D(normalMap,vNormalMapUv).xyz;roughnessFactor=grain.b;
  vec3 mapN=vec3((grain.xy*2.-1.)*normalScale*(1.-isEye),1.);mapN.z=sqrt(max(0.,1.-dot(mapN.xy,mapN.xy)));vec3 strand=normalize(tbn[1]);normal=normalize(tbn*mapN);`;
const light = /* glsl */`
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 L=directionalLights[0].direction,V=normalize(vViewPosition);
    // Red light bleeds past the terminator on skin.
    float turn=dot(normal,L);reflectedLight.directDiffuse+=isSkin*diffuseColor.rgb*vec3(.13,.04,.02)*directionalLights[0].color*smoothstep(-.42,.06,turn)*smoothstep(.62,.02,turn);
    if(kind>.8){reflectedLight.directSpecular*=diffuseColor.rgb;reflectedLight.indirectSpecular*=diffuseColor.rgb*2.;}
    if(isHair>.5){
      // Two highlights run across the strands: a white one and a tinted one.
      float lit=min(dot(reflectedLight.directDiffuse,vec3(.333))/max(dot(diffuseColor.rgb,vec3(.333)),.01),dot(directionalLights[0].color,vec3(.106))*clamp(turn*.75+.25,0.,1.)),jitter=(texel.g-.12)*1.4;
      vec3 H=normalize(L+V),T=strand*sign(strand.y+.0001),A=normalize(T+normal*(.10+jitter)),B=normalize(T+normal*(-.14+jitter));
      float a=dot(A,H),b=dot(B,H),one=pow(max(0.,1.-a*a),46.),two=pow(max(0.,1.-b*b),11.);
      reflectedLight.directSpecular=reflectedLight.directSpecular*.12+lit*(one*vec3(.10,.092,.085)+two*diffuseColor.rgb*1.15);
      reflectedLight.indirectSpecular*=diffuseColor.rgb*2.2;
      // Light from behind glows through thin edges.
      reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*.16*pow(max(0.,dot(-L,V)),3.);
    }
  }
  #endif`;

export function headShader(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <map_fragment>", before).replace("#include <color_fragment>", "")
    .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ?", "gl_FrontFacing || vColor.a > .5 ?"))
    .replace("#include <normal_fragment_maps>", detail)
    .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>" + light);
}
export function headMaterial(source, soft = true) {
  for (const t of [source.map, source.normalMap]) if (t) t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: source.map, normalMap: source.normalMap, vertexColors: true, side: THREE.DoubleSide, alphaTest: .38, alphaToCoverage: soft, roughness: 1, metalness: 0 });
}
