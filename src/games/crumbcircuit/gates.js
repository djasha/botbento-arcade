import * as T from "three";
import { delta, rollerAt, rollerHeight } from "./circuit.js";
import { inLane, workshop, INK, PI, turn } from "./craft.js";
import { hazeTexture } from "./surfaces.js";

export const HOOP_HEIGHT = 2.48;

// Brass bezel with a chase light. Each viewport can pass through independently.
function makeHoop(high) {
  const rim = new T.Group();
  rim.name = "Sky button • brass hoop";
  const k = workshop(rim, high, "Jump target");
  const segments = high ? 72 : 44;
  const front = [0, 0, 0];
  k.ring("#d77d11", 0, 0, 0, 1.96, 0.14, front, "metal", segments);
  k.ring("#fff391", 0, 0, 0.108, 1.99, 0.051, front, "light", segments);
  k.ring("#ffc243", 0, 0, 0.014, 1.8, 0.038, front, "light", segments);
  k.ring("#ffe493", 0, 0, -0.055, 2.1, 0.033, front, "metal", segments);
  for (let j = 0; j < 20; j++) {
    const a = (turn * j) / 20;
    const g = k.group(0, 0, 0, [0, 0, a]);
    if (j % 5 === 0) {
      g.box("#ae511b", 0, 1.954, 0, 0.26, 0.4, 0.32, 0.07, [0, 0, PI / 4], "metal");
      g.box("#fffcd4", 0, 1.95, 0.16, 0.17, 0.17, 0.05, 0, [0, 0, PI / 4], "light");
    } else {
      g.oval("#fffccd", 0, 1.948, 0.145, 0.05, 0.05, 0.04, 0, "light", 7);
    }
  }
  k.finish();
  rim.traverse((o) => {
    o.castShadow = false;
  });
  const light = new T.Mesh(
    new T.RingGeometry(1.78, 2.15, segments),
    new T.ShaderMaterial({
      vertexShader: `varying vec3 local;
        void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 local;
        void main(){
          float p=length(local.xy);
          float angle=atan(local.y,local.x);
          float ray=pow(max(0.,cos(angle*4.)),10.);
          float rim=1.-smoothstep(.0,.17,abs(p-1.97));
          gl_FragColor=vec4(1.,.72,.21, (.18+ray*.8)*rim);
        }`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  light.position.z = 0.2;
  rim.add(light);
  return rim;
}

function makeRoller(id, high) {
  const body = new T.Group();
  const k = workshop(body, high, "Crossing");
  const n = high ? 28 : 18;
  if (id === "toast") {
    // The little crown and dusty bloom make the moving berry legible from a distance.
    const dark = new T.Color("#362152"),
      light = new T.Color("#898dcc"),
      berry = new T.Color();
    k.oval(
      (p, i) =>
        berry.lerpColors(
          dark,
          light,
          0.36 + 0.32 * p.getY(i) + 0.15 * Math.cos(8 * p.getX(i) + 3 * p.getZ(i)),
        ),
      0,
      0,
      0,
      0.94,
      0.94,
      0.94,
      0,
      "berry",
      n,
    );
    k.ring("#563857", 0, 0, 0.918, 0.218, 0.048, [0, 0, 0], "satin");
    k.oval("#351735", 0, 0, 0.918, 0.18, 0.18, 0.04, 0, "felt", 12);
    for (let i = 0; i < 6; i++)
      k.group(0, 0, 0, [0, 0, (i * turn) / 6]).oval(
        "#695589",
        0,
        0.215,
        0.92,
        0.07,
        0.159,
        0.05,
        [-0.33, 0, 0],
        "felt",
        8,
      );
  } else if (id === "sofa") {
    const colors = ["#248fa9", "#ffbf38", "#dc4153", "#fff0d0", "#08a8b2", "#fc8347"];
    for (let i = 0; i < 6; i++)
      k.add(new T.SphereGeometry(0.97, 10, 20, (i * turn) / 6, turn / 6), colors[i], null, null, 1, "satin");
    for (const s of [-1, 1]) k.oval("#ffedc4", 0, 0.933 * s, 0, 0.254, 0.049, 0.254, 0, "satin");
  } else if (id === "bath") {
    // A squeaky duck ball. The face tumbles past twice on every crossing.
    k.oval("#ffc61e", 0, 0, 0, 0.94, 0.94, 0.94, 0, "satin", n);
    for (const f of [0, PI]) {
      const g = k.group(0, 0, 0, [0, f, 0]);
      g.oval("#ff7a2c", 0, -0.02, 0.96, 0.33, 0.085, 0.24, 0, "satin", 14);
      g.oval("#e85c18", 0, -0.12, 0.93, 0.25, 0.06, 0.19, 0, "satin", 12);
      for (const s of [-1, 1]) {
        g.oval("#fffdf6", 0.3 * s, 0.3, 0.83, 0.165, 0.215, 0.08, [-0.3, 0.32 * s, 0], "satin", 12);
        g.oval(INK, 0.3 * s, 0.29, 0.875, 0.11, 0.155, 0.07, [-0.3, 0.32 * s, 0], "satin", 12);
        g.oval("#ffffff", 0.27 * s, 0.35, 0.94, 0.04, 0.05, 0.025, 0, "light", 7);
        g.oval("#ff9db4", 0.52 * s, 0.02, 0.78, 0.12, 0.08, 0.05, [0, 0.6 * s, 0], "satin", 9);
      }
    }
    for (const s of [-1, 1]) k.oval("#ffb300", 0.9 * s, -0.05, 0, 0.14, 0.3, 0.46, 0, "satin", 12);
    for (const a of [-0.3, 0, 0.3]) k.oval("#ffb300", a * 0.5, 0.98, 0, 0.08, 0.2, 0.08, [0, 0, -a], "satin", 8);
  } else {
    k.oval("#382882", 0, 0, 0, 0.92, 0.92, 0.92, 0, "satin", n);
    for (let i = 0; i < 3; i++)
      k.ring(i === 1 ? "#ff846b" : "#74f6ff", 0, 0, 0, 0.93, 0.037, [0.8, (i * PI) / 3, 0], "light", 32);
    for (let j = 0; j < 14; j++) {
      const o = k.group(0, 0, 0, [j * 2.39, j * 1.41, 0]);
      o.oval("#fff1c1", 0, 0.92, 0, 0.05, 0.05, 0.05, 0, "light", 6);
    }
  }
  k.finish();
  return body;
}

export function gates(scene, track, kit, high) {
  const hoops = [],
    rollers = [];
  let model, ball, shade;
  for (const item of track.items) {
    if (item.kind === "sky") {
      const p = track.sample(item.d, item.x, HOOP_HEIGHT + (item.lift ?? 0));
      const rim = model ? model.clone() : (model = makeHoop(high));
      rim.rotation.set(Math.atan(p.slope), p.yaw, 0, "YXZ");
      rim.position.set(p.x, p.y, p.z);
      scene.add(rim);
      hoops.push({ item, rim });
    }
    if (item.kind === "roller") {
      const moving = ball ? ball.clone() : (ball = makeRoller(track.id, high));
      const shadow = shade
        ? shade.clone()
        : (shade = new T.Mesh(
            new T.PlaneGeometry(3.2, 2.65),
            new T.MeshBasicMaterial({
              map: hazeTexture(),
              color: "#200e20",
              opacity: 0.78,
              transparent: true,
              depthWrite: false,
            }),
          ));
      scene.add(moving, shadow);
      rollers.push({ item, moving, shadow });
      const lane = inLane(kit, track, item.d);
      for (const s of [-1, 1]) {
        const post = lane.group(5.72 * s, 0, 0);
        post.box(INK, 0, 0.67, 0, 0.38, 1.34, 0.4, 0.06);
        for (let i = 0; i < 3; i++)
          post.box("#ffb539", 0, 0.57 + 0.31 * i, 0.21, 0.38, 0.16, 0.03, 0, [0, 0, 0.35 * s], "light");
        post.oval("#ff6a35", 0, 1.44, 0, 0.19, 0.19, 0.19, 0, "light", 10);
        for (let j = 0; j < 9; j++)
          lane.box("#ffb62e", 0.36 * s + j * 0.539 * s, 0.034, 0, 0.3, 0.018, 0.12, 0, 0.35 * s);
      }
    }
  }
  return (time, tick, distance, knocks) => {
    for (const { rim, item } of hoops) {
      const gap = delta(item.d - distance, track.length);
      rim.visible = gap > -0.62 && gap < 85;
      rim.rotation.z = time * 0.38;
    }
    for (const { item, moving, shadow } of rollers) {
      const x = rollerAt(item, Math.max(0, tick));
      const p = track.sample(item.d, x);
      const height = rollerHeight(tick - (knocks.get(item.d) ?? -120));
      moving.position.set(p.x, p.y + 0.961 + height, p.z);
      shadow.scale.setScalar(1 + height * 0.18);
      moving.rotation.set(Math.atan(p.slope) + 0.34, p.yaw, -x / 0.94 + height * 0.7, "YXZ");
      shadow.rotation.set(Math.atan(p.slope) - PI / 2, p.yaw, 0, "YXZ");
      shadow.position.set(p.x, p.y + 0.047, p.z);
    }
  };
}
