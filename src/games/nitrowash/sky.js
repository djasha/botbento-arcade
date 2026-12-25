// Evening sky over the desert, and the light it throws on chrome.
import * as THREE from "three";
import { HAZE } from "./air.js";

// Shared by the dome and the water, so a reflection always matches.
export const SKY = /* glsl */ `
vec3 craftSky(vec3 dir){
  float h = max(dir.y, 0.), s = max(dot(dir, uSun), 0.), side = .5+.5*dot(normalize(dir.xz+1e-4), normalize(uSun.xz));
  vec3 c = mix(vec3(.62,.50,.42), vec3(1.05,.66,.36), side);
  c = mix(c, mix(vec3(.20,.35,.43), vec3(.36,.42,.41), side*side), smoothstep(.02,.30,h));
  c = mix(c, vec3(.075,.165,.265), smoothstep(.18,.85,h));
  // Torn cirrus, stretched along the wind and lit from below.
  vec2 p = dir.xz/(h+.16); vec2 wind = vec2(uTime*.0016, 0.);
  float veil = texture2D(uNoise, p*vec2(.055,.17)+wind).r*.62 + texture2D(uNoise, p*vec2(.13,.52)+wind*2.+.3).g*.38, wisp = texture2D(uNoise, p*vec2(.5,1.7)+.7).b;
  float cloud = smoothstep(.50,.74, veil+(wisp-.5)*.13)*smoothstep(.03,.16,h)*(1.-smoothstep(.6,1.,h)*.6);
  c = mix(c, mix(vec3(.62,.43,.40), vec3(1.55,.92,.52), side)*(1.+1.6*pow(s,10.)), cloud*.66);
  c += vec3(1.5,.76,.32)*pow(s,14.)*.26 + vec3(2.4,1.4,.7)*pow(s,120.)*.9;
  return mix(c, vec3(.52,.27,.12), uHaze.w*.7);
}`;

export function createSky(air) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2400, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...air },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position, 1.); gl_Position = p.xyww; }",
    fragmentShader: `varying vec3 vDir; ${HAZE} ${SKY}
      void main(){ vec3 dir = normalize(vDir), c = craftSky(dir); float s = dot(dir, uSun);
        c += vec3(30.,22.,13.)*smoothstep(.99955,.99985,s);
        gl_FragColor = vec4(mix(c, hazeLight(dir), exp(-max(dir.y,0.)*11.)*.9), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.name = "Sky"; mesh.renderOrder = -10; mesh.frustumCulled = false;
  return mesh;
}

// What polished metal sees: this sky, warm ground and a ring of red cliffs.
export function bakeEnvironment(renderer, air, sun) {
  const scene = new THREE.Scene(), uniforms = { ...air, uSun: { value: sun.clone() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms, vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }",
    fragmentShader: `varying vec3 vDir; ${HAZE} ${SKY}
      void main(){ vec3 dir = normalize(vDir), c = craftSky(dir); float s = max(dot(dir, uSun), 0.), a = atan(dir.z, dir.x);
        c += vec3(26.,17.,9.)*smoothstep(.9950,.9985,s);
        float lit = .5-.5*dot(normalize(dir.xz+1e-4), normalize(uSun.xz)), ridge = .10+.13*texture2D(uNoise, vec2(a*.16,.2)).r+.05*texture2D(uNoise, vec2(a*.8,.6)).g;
        vec3 cliff = mix(vec3(.16,.075,.05), vec3(1.05,.42,.18), lit)*(.7+.6*texture2D(uNoise, vec2(a*.3, dir.y*2.2)).b);
        c = mix(cliff, c, smoothstep(ridge-.012, ridge+.012, dir.y));
        vec3 floorc = mix(vec3(.30,.155,.080), vec3(.62,.35,.18), .4+.6*lit)*(.75+.5*texture2D(uNoise, dir.xz/(abs(dir.y)+.15)*.12).r);
        c = mix(c, floorc, smoothstep(.012,-.02,dir.y)); gl_FragColor = vec4(c, 1.); }`,
  }));
  scene.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer), mapping = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const target = pmrem.fromScene(scene, 0, .1, 100);
  renderer.toneMapping = mapping;
  pmrem.dispose(); dome.geometry.dispose(); dome.material.dispose();
  return target;
}
