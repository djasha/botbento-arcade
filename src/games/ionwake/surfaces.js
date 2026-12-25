// Small rendering primitives shared by the six worlds. Importing this leaf
// module never loads another game's entry point, models or simulation.
import * as T from "three";

// Freeze ownership at the end of construction. Late details attached under
// those roots are included, unrelated objects added by the host are not.
export function beginWorld(scene, renderer, exposure) {
  const before = new Set(scene.children);
  const { background, fog, environment, environmentIntensity } = scene;
  const tone = renderer?.toneMapping, gain = renderer?.toneMappingExposure;
  if (renderer) {
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = exposure;
  }
  return (cleanup, extra = []) => {
    const roots = scene.children.filter(node => !before.has(node));
    const probe = scene.environment;
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      cleanup?.();
      const resources = new Set(extra);
      if (probe !== environment && probe && !probe.isRenderTargetTexture) resources.add(probe);
      for (const root of roots) {
        root.removeFromParent();
        root.traverse(node => {
          if (node.isInstancedMesh) resources.add(node);
          if (node.shadow) resources.add(node.shadow);
          if (node.geometry) resources.add(node.geometry);
          if (node.isReflector) resources.add(node.getRenderTarget());
          if (!node.material) return;
          for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
            if (resources.has(m)) continue;
            resources.add(m);
            const texture = t => { if (t?.isTexture && !t.isRenderTargetTexture) resources.add(t); };
            Object.values(m).forEach(texture);
            for (const u of Object.values(m.uniforms ?? {})) texture(u.value);
          }
        });
      }
      for (const resource of resources) resource.dispose();
      Object.assign(scene, { background, fog, environment, environmentIntensity });
      if (renderer) Object.assign(renderer, { toneMapping: tone, toneMappingExposure: gain });
    };
  };
}

// A soft footprint below a traveler or sled, including on low quality.
export function contactMaterial(color, opacity) {
  const material = new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 footprint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nfootprint=2.*uv-1.;");
    shader.fragmentShader = "varying vec2 footprint;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>", `
        diffuseColor.a*=1.-smoothstep(.38,1.,length(footprint));
        #include <opaque_fragment>`);
  };
  return material;
}

// Track the subject with a small PCF frustum, preserving the light direction.
export function followSun(parent, light, enabled, extent = 18) {
  if (!enabled) return () => {};
  const direction = light.position.clone().normalize();
  parent.add(light.target);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, far: 120 });
  light.shadow.camera.updateProjectionMatrix();
  Object.assign(light.shadow, { radius: 2.5, normalBias: .025, bias: -.00035 });
  return position => {
    light.target.position.copy(position);
    light.position.copy(position).addScaledVector(direction, 55);
  };
}

export function rimLight(material, tint, strength, grain) {
  const color = new T.Color(tint).multiplyScalar(strength);
  if (grain) material.map = grain;
  material.customProgramCacheKey = () => grain ? "wet-enamel" : "grazing-light";
  material.onBeforeCompile = shader => {
    shader.uniforms.rimTint = { value: color };
    if (grain) {
      // Object-space projection keeps microtexture attached as the hull rolls.
      shader.vertexShader = "varying vec2 hullUV;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        hullUV=position.xz+position.y*vec2(.74,.34);`);
      shader.fragmentShader = "varying vec2 hullUV;\n" + shader.fragmentShader
        .replace("#include <map_fragment>", "vec3 film=texture2D(map,hullUV*.63).rgb;")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=roughness*(.64+.63*film.b);")
        .replace("#include <normal_fragment_maps>", "normal=normalize(normal+vec3(film.rg-.5,0.)*.066);");
    }
    shader.fragmentShader = "uniform vec3 rimTint;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", `
      float edge = 1. - saturate(dot(normal, normalize(vViewPosition)));
      outgoingLight += rimTint * edge * edge * edge;
      #include <opaque_fragment>`);
  };
}

// Tileable height field. RG encodes the tangent-plane slope, B the broad
// roughness variation and A the broken seams. One mipmapped fetch per layer.
export function surfaceMap(seed, fissures = false) {
  const n = 128, size = n * n;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const grid = Float32Array.from({ length: size }, rand);
  const height = new Float32Array(size), data = new Uint8Array(size * 4);
  const at = (x, y) => ((y + n) % n) * n + (x + n) % n;
  function noise(x, y, period) {
    x *= period / n; y *= period / n;
    const i = Math.floor(x), j = Math.floor(y);
    const tap = (a, b) => grid[(b % period) * n + a % period];
    const mix = T.MathUtils.lerp;
    const u = x - i, v = y - j;
    return mix(mix(tap(i,j), tap(i+1,j), u), mix(tap(i,j+1), tap(i+1,j+1), u), v);
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = at(x,y), broad = noise(x,y,4), grit = noise(x,y,32);
    const seam = fissures ? Math.max(0, 1 - 32 * Math.abs(.7*broad + .22*noise(x,y,8) + .08*grit - .51)) : 0;
    height[i] = .34*grid[i] + .38*grit + .28*broad - .55*seam;
    data[i*4+2] = 255 * (.75*broad + .25*grit);
    data[i*4+3] = 255 * seam;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = at(x,y) * 4;
    data[i] = 127.5 + 80 * (height[at(x-1,y)] - height[at(x+1,y)]);
    data[i+1] = 127.5 + 80 * (height[at(x,y-1)] - height[at(x,y+1)]);
  }
  const map = new T.DataTexture(data, n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Intersect two refracted wave fronts on a shallow bed. Fade sub-pixel
// filaments before they alias at grazing angles.
export const caustics = /* glsl */ `
  float causticLight(vec2 p, float t) {
    vec2 q = p + .53*sin(p.yx*1.47 + vec2(t,-t*.82));
    vec2 ridge = abs(sin(q*1.82 + .7*cos(q.yx*2.12-t*.61)));
    float footprint = max(fwidth(p.x), fwidth(p.y));
    return (1.-smoothstep(.015,.18+footprint,min(ridge.x,ridge.y))) *
           (1.-smoothstep(.08,.55,footprint));
  }
`;

// Only the specified emitters receive a soft halo. View-aligned quads keep
// the falloff independent of resolution, with one draw per batch.
export function halos(parent, sources, diameter) {
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { power: { value: 1 }, diameter: { value: diameter } },
    vertexShader: `uniform float diameter; varying vec2 offset; varying vec3 tint;
      void main(){
        vec4 center=modelViewMatrix*instanceMatrix[3];
        center.xy+=position.xy*diameter;
        offset=position.xy*2.;
        tint=instanceColor*(1.-smoothstep(32.,145.,-center.z));
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader: `uniform float power; varying vec2 offset; varying vec3 tint;
      void main(){
        float r=length(offset);
        float glow=pow(max(0.,1.-r),3.)+.6*exp(-70.*r*r);
        gl_FragColor=vec4(tint*power,glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const batch = new T.InstancedMesh(new T.PlaneGeometry(), material, sources.length);
  const transform = new T.Matrix4();
  sources.forEach(([x,y,z,color], i) => {
    batch.setMatrixAt(i, transform.makeTranslation(x,y,z));
    batch.setColorAt(i, new T.Color(color));
  });
  batch.name = "Emissive halos";
  parent.add(batch);
  return material.uniforms.power;
}
