import { Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { artPack, offline } from "../../art.js";
import { textureQuality } from "./assets.js";

// [x, waterline, z, yaw]. The model points down +Z. Keep the whole rig
// seaward of the playable bounds, including the Maglev viaduct and freighters.
const moorings = {
  verdantnexus: [-40, -.09, 289.4, -1.67],
  neorebirth: [12, -3, 102, 2.22],
  coastalmeridian: [-10, -.83, 68, -2.26],
};

// The ocean reflects the sky but has no scene colour to reflect the hull.
// A soft, rippled contact shadow stays level as the separate hull rolls.
function waterShadow(position, yaw) {
  const mesh = new Mesh(new PlaneGeometry(22, 34).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    uniforms: { hull: { value: position } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform vec3 hull;
      void main() {
        float wave = sin(3.1*p.x + 1.7*p.y + 5.*hull.y) + .5*sin(6.7*p.y - 4.2*p.x - 5.*hull.y);
        float edge = length((p + vec2(0., .65)) / vec2(5.4, 10.3)) + .035*wave;
        float shade = 1. - smoothstep(.76, 1.55, edge);
        float foam = (1. - smoothstep(.0, .07, abs(edge - 1.))) * max(.0, wave);
        gl_FragColor = vec4(vec3(.004, .017, .033) + foam*vec3(.23, .36, .42), shade*.82);
      }`,
  }));
  mesh.position.copy(position);
  mesh.position.y += .006;
  mesh.rotation.y = yaw;
  return mesh;
}

// Each attachment owns its decode. Never put these resources in the shared
// map atlas cache, where a rematch could still be using them during disposal.
async function loadShip() {
  return (await artPack("./blockzero/").model("tex/sunny")).scene;
}

function release(root) {
  root.removeFromParent();
  const resources = new Set(), images = new Set();
  root.traverse(({ geometry, material }) => {
    if (!material) return;
    resources.add(geometry);
    resources.add(material);
    for (const t of Object.values(material)) if (t?.isTexture) {
      resources.add(t);
      images.add(t.image);
    }
  });
  for (const resource of resources) resource.dispose();
  for (const image of images) image?.close?.();
}

export function harborShip({ id, group, details, renderer, sun, tier, load = loadShip }) {
  if (!Object.hasOwn(moorings, id) || offline()) return null;
  const [x, y, z, yaw] = moorings[id];
  let ship, shadow, started = false, pending = false, disposed = false;
  const enabled = () => tier === "medium" || tier === "high" || tier === "ultra";

  async function stream() {
    if (disposed || !enabled() || ship || pending) return;
    pending = true;
    try {
      const root = await load();
      if (disposed || !enabled()) return release(root);
      textureQuality(renderer, root);
      // The two cascade lights were installed before this material streamed.
      // Correct for both contributing full sunlight outside the cascade pass.
      root.traverse(({ material }) => {
        if (!material) return;
        if (material.map) {
          material.emissiveMap = material.map;
          material.emissive.setRGB(.15, .12, .095);
        }
        if (!sun.visible) material.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", `
            #include <lights_fragment_end>
            reflectedLight.directDiffuse *= .5;
            reflectedLight.directSpecular *= .5;`);
        };
      });
      root.name = "Thousand Sunny";
      root.position.set(x, y, z);
      root.rotation.set(0, yaw, 0, "YXZ");
      shadow = waterShadow(root.position, yaw);
      group.add(root, shadow);
      ship = root;
    } finally {
      pending = false;
    }
  }

  function clear() {
    if (!ship) return;
    release(ship);
    release(shadow);
    ship = shadow = null;
  }

  details.add(() => {
    started = true;
    return stream();
  });
  return {
    configure(next) {
      if (disposed || tier === next) return;
      tier = next;
      if (!enabled()) clear();
      if (started && enabled()) stream().catch(() => {});
    },
    tick(time, motion = 1) {
      if (!ship) return;
      ship.position.y = y + .18 * motion * Math.sin(.91 * time);
      ship.rotation.set(.018 * motion * Math.sin(.73 * time + .8), yaw,
                        .026 * motion * Math.sin(1.07 * time + .35), "YXZ");
    },
    dispose() {
      disposed = true;
      clear();
    },
  };
}
