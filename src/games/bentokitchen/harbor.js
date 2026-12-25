import * as T from "three";
import { CAUSTICS } from "../../pbr-craft.js";
import { GATE } from "./islets.js";

// Draw the sea after the opaque dock, so only exposed water shades pixels.
// The two outer reflections follow the shoreline as the bistro expands.
// `mood.glow` turns the bay to lantern light, from 0 to 1.
export function harbor(parent, dusk, mood) {
  const tones = [dusk ? 0x275083 : 0x078fa4, dusk ? 0x61aacf : 0x35d6c3].map((c) => new T.Color(c)),
    night = [0x2b3f86, 0x9a86cf].map((c) => new T.Color(c));
  const time = { value: 0 }, shore = { value: new T.Vector2(6.3, 6.3) };
  const material = new T.ShaderMaterial({
    uniforms: {
      time, shore,
      deep: { value: tones[0].clone() },
      shallow: { value: tones[1].clone() },
    },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float time;
      ${CAUSTICS}
      uniform vec2 shore;
      uniform vec3 deep, shallow;
      varying vec2 p;
      void main() {
        float x = p.x, z = p.y;
        float swell = sin(x * 1.7 + z * 2.1 + time);
        float crest = sin(z * 6. + swell * .9 - time * 1.2);
        float ripple = sin(z * 19. + 1.5 * swell + time * 2. + x);
        float band = smoothstep(.7, 1., crest) * (.5 + .5 * ripple);
        float edge = x < 0. ? shore.x : shore.y;
        float coast = max(abs(x) - edge, abs(z) - 4.);
        float light = .37 + .13 * swell + .08 * crest + .22 * band;
        vec3 water = mix(deep, shallow, light) * (.68 + .32 * smoothstep(-.1, .85, coast));
        float dx = abs(x) - .13 * ripple;
        vec2 d = vec2(dx - edge - .21, abs(z) - 1.75);
        vec2 f = vec2(dx - 6., abs(z) - 4.35);
        float dist = min(dot(d*d, vec2(2.8,.5)), dot(f*f, vec2(2.,1.)));
        float glow = max(0., 1. - dist);
        water = mix(water, vec3(1.,.53,.12), glow * glow * (.24 + .56 * smoothstep(.18,.97,ripple)));
        // Low sun glitters on the shallows around the gate.
        vec2 s = vec2(x + ${-GATE[0]}, z + ${-GATE[1] - 0.7});
        float sun = max(0., 1. - dot(s*s, vec2(.09,.16)));
        water += vec3(1.,.74,.4) * sun * (.13 + .62 * smoothstep(.45,1.,ripple * (.55 + .45 * crest)));
        water += vec3(.07,.17,.14)*craftCaustics(p*1.35,time*.52)*(1.-smoothstep(.25,2.4,coast));
        gl_FragColor = vec4(water, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sea = new T.Mesh(new T.PlaneGeometry(89, 89).rotateX(-Math.PI / 2), material);
  sea.position.y = -1.0115;
  sea.renderOrder = 2;
  parent.add(sea);
  return (t, state) => {
    time.value = t;
    material.uniforms.deep.value.lerpColors(tones[0], night[0], mood.glow);
    material.uniforms.shallow.value.lerpColors(tones[1], night[1], mood.glow);
    const tier = state.camp?.tier ?? 1;
    shore.value.set(tier >= 2 ? 10.3 : 6.3, tier >= 3 ? 10.3 : 6.3);
  };
}

// One small, depth-tested billboard per hot surface. The two tapered wisps
// travel up the quad at different speeds, with no CPU particle simulation.
export function steam(parent) {
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 v;
      varying float phase;
      void main() {
        v = uv;
        phase = instanceMatrix[3].x * 2.3;
        vec4 origin = modelViewMatrix * instanceMatrix[3];
        origin.xy += vec2(position.x, uv.y) * .83;
        gl_Position = projectionMatrix * origin;
      }`,
    fragmentShader: `
      varying vec2 v;
      varying float phase;
      uniform float time;
      void main() {
        float y = v.y;
        float t = y * 7.5 - time * 2.3 + phase;
        float x = v.x - .5 - .09 * sin(t);
        float d = min(abs(x + .14), abs(x - .14 + .08 * sin(t + 1.7)));
        float curl = 1. - smoothstep(.008, .048 + y * .055, d);
        float fade = smoothstep(0., .18, y) * (1. - smoothstep(.25, 1., y));
        vec3 light = mix(vec3(1.65,.79,.24),vec3(1.,.97,.91),smoothstep(.0,.68,y));
        gl_FragColor = vec4(light, fade * curl * (.54 + .16 * cos(t * 1.5)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const wisps = new T.InstancedMesh(new T.PlaneGeometry(), material, 6);
  wisps.frustumCulled = false;
  parent.add(wisps);
  const matrix = new T.Matrix4();
  let stations;
  return (t, state) => {
    time.value = t;
    if (stations === state.stations) return;
    stations = state.stations;
    wisps.count = 0;
    for (const s of stations) {
      if (s.off) continue;
      const { key, x, z } = s;
      if (key === "wok" && s.slots) {
        for (const dx of [-0.33, 0.33]) wisps.setMatrixAt(wisps.count++, matrix.makeTranslation(x + dx, 1.36, z));
      } else if (key === "wok" || key === "rice" || key === "pot" || key === "dumpling") {
        wisps.setMatrixAt(wisps.count++, matrix.makeTranslation(x, key === "rice" ? 1.62 : 1.4, z));
      }
    }
    wisps.instanceMatrix.needsUpdate = true;
  };
}

// Bake one rounded footprint, then stamp it under each counter and bed.
// A second set of instances lives only on the light's layer, replacing
// thousands of moving leaves and bits of food in the directional shadow pass.
export function counters(parent, key, low) {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const x = Math.max(0, Math.abs((i % 64) - 31.5) - 19);
    const z = Math.max(0, Math.abs((i >> 6) - 31.5) - 19);
    pixels.fill(255, i * 4, i * 4 + 3);
    pixels[i * 4 + 3] = Math.round(255 * Math.max(0, 1 - Math.hypot(x, z) / 13) ** 2);
  }
  const map = new T.DataTexture(pixels, 64, 64);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const contact = new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x472035, map, opacity: 0.56, transparent: true, depthWrite: false }), 64);
  contact.frustumCulled = false;
  parent.add(contact);
  const caster = low ? null : new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 32);
  if (caster) {
    caster.castShadow = true;
    caster.frustumCulled = false;
    caster.layers.set(1);
    key.shadow.camera.layers.enable(1);
    parent.add(caster);
  }
  const m = new T.Matrix4();
  return (stations) => {
    let n = 0, surfaces = 0;
    for (const s of stations) {
      const bed = s.key === "plot";
      if (s.key === "belt" || (bed && s.off)) continue;
      const y = s.x > 6 ? 0.101 : 0.03;
      const w = Math.abs(s.x) > 5 && Math.abs(s.z) < 2.5 && !bed ? 1.36 : 1.46;
      const h = bed ? 0.7 : 0.91;
      contact.setMatrixAt(surfaces++, m.makeScale(w * 1.57, 1, bed ? 2 : 2.16).setPosition(s.x, y, s.z));
      // Tight contact beneath the chopping block and the raised stoves.
      if (!s.off && (s.key === "board" || s.key === "wok" || s.key === "pot")) {
        contact.setMatrixAt(surfaces++, m.makeScale(1.54,1,1.39).setPosition(s.x,.931,s.z));
      }
      caster?.setMatrixAt(n, m.makeScale(w, h, bed ? 1.25 : 1.36).setPosition(s.x, h / 2, s.z));
      n++;
    }
    contact.count = surfaces;
    contact.instanceMatrix.needsUpdate = true;
    if (caster) {
      caster.count = n;
      caster.instanceMatrix.needsUpdate = true;
    }
  };
}
