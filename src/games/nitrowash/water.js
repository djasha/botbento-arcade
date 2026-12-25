// The flood. The bed under it is real, lit ground, so this sheet only adds what
// the surface itself does: it mirrors, it glints, it foams at the edges and it
// parts round six cars.
import * as THREE from "three";
import { WASHES } from "./sim.js";
import { HAZE } from "./air.js";
import { SKY } from "./sky.js";

export function createWater(root, air, surfaces, { land, side }, mirror) {
  const cars = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)), aim = Array.from({ length: 6 }, () => new THREE.Vector2(0, -1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    defines: mirror ? { MIRROR: 1 } : {},
    uniforms: { ...air, ...(mirror?.uniforms ?? {}), uWaves: { value: surfaces.detail("water") }, uCars: { value: cars }, uAim: { value: aim } },
    vertexShader: `attribute float depth; attribute float shade; varying float vDepth, vShade; varying vec3 vAt; void main(){ vDepth = depth; vShade = shade; vec4 w = modelMatrix*vec4(position, 1.); vAt = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `varying float vDepth, vShade; varying vec3 vAt; uniform sampler2D uWaves; uniform vec4 uCars[6]; uniform vec2 uAim[6];
      ${HAZE} ${SKY} ${mirror ? "uniform sampler2D uMirror; uniform mat4 uMirrorView; uniform float uMirrorOn;" : ""}
      void main(){ if (vDepth <= 0.) discard;
        vec3 ray = vAt-cameraPosition; float far = length(ray), t = uTime; vec3 V = -ray/far; vec2 p = vAt.xz;
        vec2 a = texture2D(uWaves, p*.062+vec2(.013,.021)*t).xy, b = texture2D(uWaves, p.yx*.137-vec2(.019,.011)*t).xy, c = texture2D(uWaves, p*.41+vec2(-.05,.04)*t).xy;
        vec2 chop = ((a-.5)*.26+(b-.5)*.20+(c-.5)*.16/(1.+far*.05))/(1.+far*.010); float foam = 0., under = 0.;
        // Every car drags a V of ripples and leaves a churned track.
        for (int i = 0; i < 6; i++) { float power = uCars[i].z; if (power < .02) continue; vec2 r = p-uCars[i].xy; float back = -dot(r, uAim[i]), across = r.x*uAim[i].y-r.y*uAim[i].x, s = abs(across);
          if (back < -3.5 || back > 46. || s > 17.) continue; float arm = s-(1.2+max(back+1.6,0.)*.30), age = exp(-max(back,0.)*.058)*smoothstep(-3.5,-1.,back)*power;
          float crest = exp(-arm*arm*1.7)*age; chop += vec2(uAim[i].y,-uAim[i].x)*sign(across)*sin(arm*3.6-t*5.)*exp(-abs(arm)*.55)*age*.34;
          float run = dot(p, uAim[i]), n = texture2D(uNoise, vec2(across*.34, run*.075)).g*.45+texture2D(uNoise, vec2(across*1.1, run*.30)).b*.35+texture2D(uNoise, p*.9).b*.20;
          foam += crest*smoothstep(.42,.64,n)*.6 + age*smoothstep(1.7,.5,abs(s-.75))*smoothstep(-2.,1.2,back)*smoothstep(.40,.68,n)*.85; }
        vec3 n = normalize(vec3(chop, 1.).xzy); float facing = max(dot(n, V), 0.), fresnel = .02+.98*pow(1.-facing, 5.); fresnel = min(1., fresnel*1.18+.03);
        vec3 R = reflect(-V, n); R.y = abs(R.y)+.004; R = normalize(R); vec3 sheen = mix(craftSky(R), hazeLight(R), exp(-R.y*11.)*.75);
        #ifndef MIRROR
          // No second pass here. The canyon walls and the cars are worked out by hand:
          // two leaning planes, and six boxes for the reflected ray to run into.
          vec2 lead = uAim[0], out2 = vec2(-lead.y, lead.x); float off = dot(p-uCars[0].xy, out2), go = dot(R.xz, out2), climb = R.y/max(abs(go), .02)*max(46.-off*sign(go), 12.);
          float ridge = 19.+9.*texture2D(uNoise, vec2(dot(p, lead)*.0011+R.x*.05, .3)).g; vec3 stone = vec3(.60,.235,.10)*(go*dot(out2, uSun.xz) > 0. ? .34 : .92)*(.75+.5*texture2D(uNoise, vec2(.2, climb*.05)).g);
          sheen = mix(sheen, mix(stone, hazeLight(R), .22), smoothstep(ridge+3., ridge-3., climb)*smoothstep(.10, .34, abs(go)));
          for (int i = 0; i < 6; i++) { vec2 r = p-uCars[i].xy; if (uCars[i].w < .5 || dot(r, r) > 260.) continue; vec2 f = uAim[i], w = vec2(-f.y, f.x);
            vec3 o = vec3(dot(r, w), 0., dot(r, f)), q = vec3(dot(R.xz, w), R.y, dot(R.xz, f)); q = mix(vec3(1e-4), q, step(1e-4, abs(q)));
            vec3 u = (vec3(-1.02,.10,-2.25)-o)/q, v = (vec3(1.02,1.42,2.25)-o)/q, lo = min(u, v), hi = max(u, v); float near = max(max(lo.x, lo.y), lo.z), last = min(min(hi.x, hi.y), hi.z);
            sheen = mix(sheen, vec3(.060,.046,.036), .94*smoothstep(0., .5, last-max(near, 0.))); vec2 h = abs(o.xz)/vec2(1.15,2.45); under = max(under, .74*(1.-smoothstep(.45, 1.35, length(h*h)))); }
        #endif
        #ifdef MIRROR
          // Past the edge of the picture the last column carries on.
          vec4 at = uMirrorView*vec4(vAt, 1.); vec3 seen = texture2D(uMirror, clamp(at.xy/at.w + n.xz*vec2(.075,.115), .003, .997)).rgb; sheen = mix(sheen, clamp(seen, 0., 1.7), uMirrorOn);
        #endif
        float glint = pow(max(dot(R, uSun), 0.), 900.)*7. + pow(max(dot(R, uSun), 0.), 60.)*.05, lit = mix(1., vShade, .9);
        // A lip of froth where the water thins out over the mud.
        float lace = texture2D(uNoise, p*.31+vec2(.02,.013)*t).g*.6+texture2D(uNoise, p*1.1-vec2(.02,.03)*t).b*.4;
        foam += smoothstep(.085,.0,vDepth+(lace-.5)*.12)*.40*smoothstep(.42,.60,lace); foam = clamp(foam, 0., 1.)*smoothstep(160., 40., far);
        float edge = smoothstep(0.,.035,vDepth), keep = edge*fresnel; vec3 froth = vec3(.95,.80,.66)*(.24+.95*lit);
        vec3 col = sheen*keep+vec3(1.,.68,.36)*3.2*glint*lit*edge; col = mix(col, froth, foam*edge); float alpha = mix(max(keep, under*edge), 1., foam*edge);
        float air = clamp(hazeAmount(cameraPosition, ray/far, far), 0., 1.); gl_FragColor = vec4(mix(col, hazeLight(ray/far)*alpha, air), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const from = Math.max(0, side - 7), to = side + 21 + 7, sheets = [];
  for (const w of WASHES) {
    const rows = land.rows.map((d, i) => [d, i]).filter(([d]) => d > w.from - 14 && d < w.to + 14), pos = [], depth = [], shade = [], index = [], wide = to - from;
    for (const [, i] of rows) for (let j = from; j < to; j++) { const k = i * land.wide + j; pos.push(land.pos[k * 3], 0, land.pos[k * 3 + 2]); depth.push(-land.pos[k * 3 + 1]); shade.push(land.shade[k * 2] / 255); }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < wide - 1; j++) { const a = i * wide + j; if (Math.max(depth[a], depth[a + 1], depth[a + wide], depth[a + wide + 1]) <= 0) continue; index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("depth", new THREE.Float32BufferAttribute(depth, 1)); g.setAttribute("shade", new THREE.Float32BufferAttribute(shade, 1)); g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.name = "Flood"; mesh.renderOrder = 2;
    root.add(mesh); sheets.push(mesh);
  }
  return { material, sheets, cars, aim };
}
