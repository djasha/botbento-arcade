import * as THREE from "three";
import { surfaceMap, followSun, caustics } from "../ionwake/surfaces.js";
import { randomStream } from "./race.js";
import { roadGeometry } from "./route.js";
import { makeLandscape } from "./landscape.js";

function randomTexture() {
  const size = 128, random = randomStream(1482);
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(random() * 256);
  const map = new THREE.DataTexture(bytes, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// A small local radiance map for curved paint and glass. Its horizon and sun
// line up with the sky below, no external HDR file or reflection camera needed.
function reflections() {
  const width = 128, height = 64;
  const data = new Uint8Array(width * height * 4);
  const ground = new THREE.Color(0x393b47), horizon = new THREE.Color(0xf7ddd2);
  const overhead = new THREE.Color(0x78afdc), shade = new THREE.Color(0x233449);
  const gold = new THREE.Color(0xffc395);
  const tint = new THREE.Color();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = (y + 0.5) / height - 0.5, u = (x + 0.5) / width;
      const angle = Math.PI * 2 * (u - 0.5);
      const dx = Math.cos(angle), dz = Math.sin(angle);
      if (v < -0.035) tint.copy(ground);
      else if (dx > 0.28 && v < 0.161 + 0.037 * Math.cos(34 * angle)) tint.copy(shade);
      else if (dz > 0.19 && v > 0.058 && v < 0.225 + 0.037 * Math.sin(12 * angle) + 0.018 * Math.sin(27 * angle)) {
        tint.copy(shade).lerp(overhead, 0.057 + 0.09 * Math.sin(angle * 9) ** 2);
      }
      else {
        tint.copy(horizon).lerp(overhead, Math.min(1, Math.max(0, v * 3.6)));
        if (dz < -0.77 && dx < 0 && v < 0.14) tint.lerp(gold, 0.71);
        if (Math.abs(v - 0.08) < 0.015) tint.lerp(horizon, 0.53);
      }
      const i = (y * width + x) * 4;
      data[i] = Math.round(tint.r * 255);
      data[i + 1] = Math.round(tint.g * 255);
      data[i + 2] = Math.round(tint.b * 255);
      data[i + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(data, width, height);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const vertex = /* glsl */ `
  varying vec3 wp;
  varying vec2 track;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    wp = p.xyz;
    track = uv;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`;

const common = /* glsl */ `
  varying vec3 wp;
  varying vec2 track;
  uniform sampler2D grain;
  uniform float clock;
  uniform vec3 sunlight;
  float sampleGrain(vec2 p) { return texture2D(grain, p).x; }
  float mist(float d) { float t = 0.0046 * d; return 1.0 - exp(-t*t); }
  const vec3 haze = vec3(0.89, 0.785, 0.728);
  const vec3 peach = vec3(1., 0.64, 0.35);
  float band(float d, float r, float e) { return 1.0 - smoothstep(r, r + e, abs(d)); }
`;

const output = /* glsl */ `
    gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const sky = /* glsl */ `
  uniform sampler2D ranges;
  void main() {
    vec3 d = normalize(wp - cameraPosition);
    float y = max(0.0, d.y);
    float sunDist = length(d - sunlight);
    float glow = exp(-sunDist * 4.8);
    vec3 col = mix(vec3(1., 0.79, 0.623), vec3(0.27, 0.48, 0.702), smoothstep(0., 0.45, sqrt(y) * 0.72));
    col = mix(col, vec3(0.11, 0.22, 0.387), smoothstep(0.37, 1., y));
    vec2 q = d.xz * (0.037 / (0.055 + y)) + vec2(0.42 + clock * 0.00045, 0.07);
    float f = 0.50 * sampleGrain(q * 0.34) + 0.28 * sampleGrain(q * 0.75) + 0.14 * sampleGrain(q * 1.7) + 0.08 * sampleGrain(q * 3.4);
    float cloud = smoothstep(0.415, 0.68, f) * smoothstep(0., 0.09, y);
    vec3 edge = mix(vec3(0.95, 0.80, 0.708), vec3(0.47, 0.52, 0.656), smoothstep(0.53, 0.72, f));
    col = mix(col, edge, 0.79 * cloud);
    col += vec3(0.69, 0.4, 0.174) * glow;
    col += vec3(0.74, 0.50, 0.32) * exp(-sunDist * 21.);
    col = mix(col, vec3(1.0, 0.996, 0.88), 1.0 - smoothstep(0.028, 0.031, sunDist));
    float azimuth = atan(d.x, -d.z);
    float slope = d.y / max(0.01, length(d.xz));
    vec4 mountain = texture2D(ranges, vec2(0.5 + azimuth / 4., clamp(slope / 0.345, 0., 1.)));
    col = mix(haze, col, smoothstep(-0.088, 0.024, d.y));
    col = mix(col, mountain.rgb, mountain.a * smoothstep(-0.035, 0.004, d.y));
    col = mix(haze, col, smoothstep(-0.017, 0.008, d.y));
`;

const sea = caustics + /* glsl */ `
  void main() {
    vec3 ray = wp - cameraPosition;
    vec3 d = normalize(ray);
    vec2 uv = wp.xz * vec2(0.0052, 0.018);
    float wave = sampleGrain(uv + vec2(clock * 0.003, clock * 0.01));
    float ripple = sampleGrain(uv * 2.23 - vec2(0., clock * 0.011));
    float mirror = max(0., dot(normalize(d.xz), normalize(sunlight.xz)));
    float light = pow(mirror, 56.);
    float g = smoothstep(0.61, 0.75, wave * 0.6 + ripple * 0.4);
    vec3 col = mix(vec3(0.037, 0.293, 0.357), vec3(0.38, 0.63, 0.73), clamp(1.0 + d.y * 3.8, 0., 1.));
    col += (wave - 0.5) * 0.16 + (ripple - 0.5) * 0.085;
    col += vec3(0.39, 0.31, 0.27) * g + peach * light * (0.22 + g * 0.95 + wave * 0.57);
    float shallows = smoothstep(.42,.74,sampleGrain(wp.xz*.00062));
    col += vec3(.05,.21,.16)*shallows*causticLight(wp.xz*.36+wave*.19,clock*.62);
    col = mix(col, haze, smoothstep(50., 469., length(ray)));
`;

const asphalt = /* glsl */ `
  uniform sampler2D pavement;
  uniform vec4 driver;
  uniform vec3 lacquer;
  uniform vec2 traffic[6];
  uniform vec3 rivals[6];

  // Curved roads cannot use a single flat mirror. Layer a blurred, rippled
  // projection of each nearby car under the tyre tracks and wet clearcoat.
  vec3 reflectedCar(vec3 base, vec2 at, vec3 paint, float boosted, float brake, float jitter) {
    float z = at.y - track.y;
    float x = track.x - at.x;
    float under = band(z, 1.86, 1.01) * band(x, 0.86, 0.6);
    float tail = max(0., z - 2.25);
    float falloff = smoothstep(1.56, 2.48, z) * exp(-0.44 * tail);
    float bend = jitter * (0.012 + 0.037 * tail);
    float width = abs(x + bend);
    vec3 shadow = mix(vec3(0.023, 0.031, 0.049), base, 0.15);
    base = mix(base, shadow, 0.86 * under);
    base = mix(base, mix(shadow, paint, 0.3), band(width, 0.80, 0.36) * falloff * 0.83);
    float strip = band(width - 0.76, 0.061 + tail * 0.028, 0.105) * (0.81 + jitter * 0.35);
    vec3 led = mix(vec3(1., 0.145, 0.062), vec3(0.14, 0.78, 1.), boosted);
    base += led * strip * falloff * (0.52 + 0.25 * brake + 0.27 * boosted);
    return base;
  }

  void main() {
    vec3 ray = wp - cameraPosition;
    float distanceToEye = length(ray);
    vec3 d = normalize(ray);
    float x = abs(track.x), z = track.y;
    float aa = max(fwidth(track.x), 0.009);
    vec2 grainUv = track * vec2(0.42, 0.21);
    float fine = sampleGrain(grainUv);
    float broad = sampleGrain(grainUv * 0.026);
    float film = sampleGrain(grainUv * vec2(0.023, 0.073));
    float jitter = (fine - 0.5) * 2. + (film - 0.5) * 1.4;
    vec3 aggregate = texture2D(pavement, track*.21).rgb;
    float wet = smoothstep(.32,.75,broad*.42 + film*.23 + aggregate.b*.35);
    float roughness = mix(.84,.09,wet);
    vec3 roadNormal = normalize(cross(dFdx(wp),dFdy(wp)));
    roadNormal.xz += (aggregate.rg-.5)*roughness*.46;
    roadNormal = normalize(roadNormal);
    float trackWear = band(abs(mod(track.x + 1.825, 3.65) - 1.825) - 0.85, 0.23, 0.31);
    float fresnel = pow(clamp(1.0 + dot(d,roadNormal), 0., 1.), 3.);
    float rock = smoothstep(-0.05, 0.43, d.x + jitter * 0.032 + 0.18 * (broad - 0.5));
    vec3 reflectedSky = mix(vec3(0.47, 0.59, 0.69), vec3(0.23, 0.26, 0.31), rock);
    float sunPath = pow(max(0., dot(normalize(d.xz), normalize(sunlight.xz))), 60.);
    reflectedSky += vec3(0.8, 0.49, 0.27) * sunPath * (0.58 + 0.54 * wet + 0.22 * jitter);
    float spec = max(0.,dot(reflect(d,roadNormal),sunlight));
    reflectedSky += peach * pow(spec,mix(280.,28.,roughness))*(1.-roughness);
    vec3 col = mix(vec3(0.106, 0.12, 0.155), reflectedSky, 0.16 + 0.61 * fresnel + wet * 0.18);
    col += 0.077 * (fine - 0.5) + 0.041 * (broad - 0.5) - 0.038 * trackWear;
    float curb = smoothstep(5.57, 5.57 + aa, x) * (1.0 - smoothstep(6.05, 6.05 + aa, x));
    float stripe = smoothstep(0., 0.08, sin(z * 1.36));
    vec3 kerbColor = mix(vec3(0.78, 0.156, 0.118), vec3(0.94, 0.85, 0.76), stripe);
    col = mix(col, kerbColor * (0.78 + 0.21 * fine), curb);
    float dashed = band(x - 1.825, 0.049, aa) * (1. - smoothstep(3.83, 3.89, mod(z + 2., 8.8)));
    float edge = band(x - 5.34, 0.074, aa);
    float fade = 1.0 - smoothstep(48., 110., distanceToEye);
    col = mix(col, vec3(0.93, 0.926, 0.90), max(edge, dashed * fade) * (0.62 + 0.24 * fine));
    col *= 1.0 - 0.43 * smoothstep(5.8, 6.36, x) - 0.12 * smoothstep(4.1, 6.36, track.x);
    // Short pools of light in front of the running lamps.
    float ahead = z-driver.y-2.;
    float headlight = band(abs(track.x-driver.x)-.77,.13,.52+max(0.,ahead)*.24);
    col += vec3(.22,.19,.13)*headlight*smoothstep(0.,.9,ahead)*exp(-max(0.,ahead)*.29);
    col = reflectedCar(col, driver.xy, lacquer, driver.z, driver.w, jitter);
    for(int i = 0; i < 6; ++i) {
      float gap = traffic[i].y - z;
      if(gap > -3. && gap < 14.) col = reflectedCar(col, traffic[i], rivals[i], 0., 0., jitter);
    }
    col = mix(col, haze, mist(distanceToEye));
`;

export const rivalPaint = ["#199bef", "#ffab24", "#e9eded", "#6120b1", "#27e1c6", "#ff6533"];

export function createWeather(scene, accent, low) {
  const noise = randomTexture();
  const landscape = makeLandscape(low);
  const pavement = surfaceMap(9307, true);
  const radiance = reflections();
  const uniforms = {
    grain: { value: noise },
    pavement: { value: pavement },
    ranges: { value: landscape },
    clock: { value: 0 },
    sunlight: { value: new THREE.Vector3(-0.245, 0.157, -0.958).normalize() },
    lacquer: { value: new THREE.Color(accent).convertLinearToSRGB() },
    driver: { value: new THREE.Vector4() },
    traffic: { value: rivalPaint.map(() => new THREE.Vector2()) },
    rivals: { value: rivalPaint.map(tint => new THREE.Color(tint).convertLinearToSRGB()) },
  };
  function add(name, geometry, fragment, settings = {}) {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms, vertexShader: vertex, fragmentShader: common + fragment + output, ...settings,
    }));
    mesh.name = name;
    scene.add(mesh);
    return mesh;
  }
  const skyDome = add("Sunbreak", new THREE.SphereGeometry(850, 34, 20), sky,
    { side: THREE.BackSide, depthWrite: false });
  skyDome.renderOrder = 200;
  const water = add("Bay", new THREE.PlaneGeometry(1850, 1850).rotateX(-Math.PI / 2), sea);
  water.position.y = -15;
  water.renderOrder = 110;
  const highway = add("Wet blacktop", roadGeometry(), asphalt);
  highway.renderOrder = 20;
  scene.background = new THREE.Color(0xe3c8ba);
  scene.fog = new THREE.FogExp2(0xe3c8ba, 0.0046);
  scene.environment = radiance;
  scene.environmentIntensity = 0.74;
  const sunlight = new THREE.DirectionalLight(0xffd29c, 2.65);
  sunlight.position.set(-6, 5, -9);
  const rim = new THREE.DirectionalLight(0xc7ddff, 0.98);
  rim.position.set(4, 6, 3);
  scene.add(sunlight, rim, new THREE.HemisphereLight(0xfff5ed, 0x646073, 0.96));

  const trackSun = followSun(scene, sunlight, !low);
  if (!low) {
    // Reuse the banked strip and its moving draw range for the PCF receiver.
    const shade = new THREE.Mesh(highway.geometry, new THREE.ShadowMaterial({
      color: 0x171c33, opacity: .34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    }));
    highway.geometry.computeVertexNormals();
    shade.receiveShadow = true;
    scene.add(shade);
  }
  return {
    noise, pavement,
    draw(camera, race, time, position) {
      trackSun(position);
      skyDome.position.copy(camera.position);
      water.position.z = camera.position.z;
      uniforms.clock.value = time;
      uniforms.driver.value.set(race.x, race.distance, Number(race.boosting), Number(race.braking));
      for (let i = 0; i < race.rivals.length; i++) {
        const car = race.rivals[i];
        uniforms.traffic.value[i].set(car.x, car.s);
      }
      const start = Math.floor((race.distance + 42) * 0.5);
      highway.geometry.setDrawRange(start * 6, 225 * 6);
    },
  };
}
