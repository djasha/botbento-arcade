import * as THREE from "three";
import { randomStream } from "./course.js";

function noiseTexture(seed) {
  const random = randomStream(seed);
  const data = new Uint8Array(128 * 128);
  for (let i = 0; i < data.length; i++) data[i] = random() * 256;
  const map = new THREE.DataTexture(data, 128, 128, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const shared = /* glsl */ `
  uniform sampler2D weather;
  uniform float clock;
  uniform vec3 sun;
  varying vec3 direction;
  float noise(vec2 p) {
    vec2 f = fract(p);
    return texture2D(weather, (floor(p) + f*f*(3.0-2.0*f) + .5) / 128.0).r;
  }
  float clouds(vec2 p) {
    return .52*noise(p)+.27*noise(p*2.16)+.14*noise(p*4.31)+.07*noise(p*9.15);
  }
`;
const finishColor = /* glsl */ `
    gl_FragColor = sRGBTransferEOTF(vec4(clamp(rgb, 0.0, 1.0), 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Colors in the fragment artwork below use the same sRGB palette as the
// mesh art. Convert to working space before Three's output conversion.
const skyFragment =
  shared +
  /* glsl */ `
  void main() {
    vec3 ray = normalize(direction);
    float y = ray.y;
    float az = atan(ray.x, -ray.z);
    float radius = length(ray - sun);
    vec3 rose = vec3(.992,.608,.492);
    vec3 rgb = mix(vec3(1.,.815,.589), rose, smoothstep(.01, .135, y));
    rgb = mix(rgb, vec3(.412,.374,.645), smoothstep(.085, .415, y));
    rgb = mix(rgb, vec3(.08,.155,.32), smoothstep(.33, .83, y));
    // Striated cirrus clouds, with a lower lit edge and a violet core.
    vec2 uv = vec2(az*3.55 - clock*.016, 23.*y + 5.2);
    uv.y += noise(uv*.39)*.85 - .46;
    float band = clouds(uv);
    float veil = smoothstep(.44, .72, band)*smoothstep(.018,.14,y);
    vec3 fringe = mix(vec3(1.,.847,.639), vec3(.964,.578,.531), smoothstep(.095,.38,y));
    vec3 shade = mix(vec3(.758,.375,.467), vec3(.289,.243,.455), smoothstep(.075,.37,y));
    rgb = mix(rgb, mix(fringe,shade,smoothstep(.535,.73,band)),veil*.78);
    rgb += vec3(.23,.17,.025) * exp(-radius*4.5);
    rgb += vec3(.36,.19,.126) * exp(-radius*9.7);
    rgb = mix(rgb, vec3(1.,.979,.765), 1.-smoothstep(.045,.0465,radius));
    // Layered hills on the far bank.
    float ridge = .009 + .07*noise(vec2(8.6*az, 68.3)) + .012*noise(vec2(37.*az,1.4));
    rgb = mix(rgb,vec3(.851,.5,.477),.41*(1.-smoothstep(ridge,ridge+.002,y)));
    float coast = .032*noise(vec2(15.*az, 27.6))+.008;
    rgb = mix(rgb,vec3(.966,.668,.55),1.-smoothstep(coast,coast+.0018,y));
  ` +
  finishColor;

const waterFragment =
  shared +
  /* glsl */ `
  void main() {
    vec3 v = normalize(direction);
    vec2 p = (cameraPosition + direction).xz;
    float depth = length(direction);
    float wave = noise(p*vec2(.77,4.1)+vec2(.23,.67)*clock);
    float ripple = noise(p*vec2(1.37,8.55)-vec2(.46,.92)*clock);
    float reflection = abs(normalize(v.xz).x - sun.x + .34*(wave-.5));
    float glint = (1. - smoothstep(.01,.20,reflection))*smoothstep(.41,.72,.65*wave+.35*ripple);
    vec3 rgb = mix(vec3(.105,.186,.296),vec3(.25,.507,.554),.23+.64*wave);
    rgb = mix(rgb,vec3(.905,.554,.539),smoothstep(.23,.9,1.+v.y)*.71);
    rgb += vec3(.21,.09,.018)*exp(-5.*reflection);
    rgb = mix(rgb,vec3(1.,.875,.564),glint);
    rgb = mix(rgb,vec3(.966,.668,.55),smoothstep(52.,168.,depth));
  ` +
  finishColor;

export function makeAtmosphere(scene, root, seed, high) {
  const map = noiseTexture(seed);
  const uniforms = {
    weather: { value: map },
    clock: { value: 0 },
    sun: { value: new THREE.Vector3() },
  };
  scene.background = new THREE.Color(0xf6aa8c);
  scene.fog = new THREE.FogExp2(0xf7a186, high ? .012 : .017);
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(200, 32, 18),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_Position.z = gl_Position.w;
      }`,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  sky.name = "Bellora evening sky";
  sky.frustumCulled = false;
  sky.renderOrder = 2;
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(186, 1120),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
      varying vec3 direction;
      void main() {
        direction = (modelMatrix * vec4(position,1.)).xyz - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
      fragmentShader: waterFragment,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(8, -10, -330);
  water.name = "Molten canal";
  const daylight = new THREE.HemisphereLight(0xffedff, 0xe39c8a, 1.95);
  const key = new THREE.DirectionalLight(0xffdb97, 2.33);
  const fill = new THREE.DirectionalLight(0xcddeff, 1.07);
  fill.position.set(-7, 7, 4);
  key.castShadow = high;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 2;
  key.shadow.normalBias = 0.021;
  key.shadow.bias = -0.00037;
  Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.5, far: 70 });
  key.shadow.camera.updateProjectionMatrix();
  root.add(sky, water, daylight, key, key.target, fill);
  return {
    draw(camera, time, x, d) {
      sky.position.copy(camera.position);
      uniforms.clock.value = time;
      uniforms.sun.value.set(Math.min(0.392, camera.aspect * 0.193), 0.124, -1).normalize();
      key.target.position.set(x, 0, -d - 6);
      key.position.set(x + 12, 11, -d - 24);
    },
    dispose() {
      map.dispose();
      key.shadow.dispose();
      fill.shadow.dispose();
    },
  };
}
