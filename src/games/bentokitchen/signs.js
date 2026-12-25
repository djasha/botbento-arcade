import * as T from "three";
import { icon } from "./icons.js";
import { plated } from "./assets.js";
import { dishes } from "./campaign.js";
import { TABLE } from "./dining.js";

// Bake the same dish artwork used on the tickets, with tails pointing toward
// either seat. The shader advances the patience ring without repainting text
// or uploading a canvas each frame.
const HEART = dishes.length * 2, STAR = HEART + 1, COIN = STAR + 1, PUFF = COIN + 1, GLOW = PUFF + 1, NOTE = GLOW + 1, BADGE = NOTE + 1;
const CONFETTI = [BADGE, HEART, STAR, NOTE];
const ROOM = 176;
function atlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d");
  function paint(fill, stroke, width = 4) {
    c.fillStyle = fill;
    c.fill();
    if (!stroke) return;
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
  function circle(x, y, r, fill, stroke, width) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    paint(fill, stroke, width);
  }
  for (let i = 0; i <= BADGE; i++) {
    c.save();
    c.translate((i % 8) * 128 + 64, (i >> 3) * 128 + 64);
    c.lineJoin = "round";
    if (i < HEART) {
      c.save();
      if (i % 2) c.scale(-1, 1);
      c.beginPath();
      c.arc(0, 0, 52, 0.94, 2 * Math.PI + 0.36);
      c.lineTo(60, 47);
      c.closePath();
      paint("#fff8df", "#472539", 6);
      c.restore();
      circle(0, 0, 44, "#fff8df", "#ecd5af", 7);
      icon(c, plated(dishes[i >> 1]), 0, 0, 72);
    } else if (i === HEART) {
      c.beginPath();
      c.moveTo(0, 50);
      for (const s of [1, -1]) {
        if (s === -1) c.moveTo(0, 50);
        c.bezierCurveTo(108 * s, -21, 25 * s, -72, 0, -28);
      }
      paint("#ffba19", "#fff7b1", 9);
      circle(-25, -20, 9, "#fffdec");
    } else if (i === STAR) {
      c.beginPath();
      for (let j = 0; j < 8; j++) {
        const r = j % 2 ? 18 : 56;
        c.lineTo(Math.sin(j * Math.PI / 4) * r, Math.cos(j * Math.PI / 4) * r);
      }
      c.closePath();
      paint("#fffceb", "#ffc436", 7);
    } else if (i === COIN) {
      circle(0, 0, 53, "#ffbf16", "#a44b17", 8);
      circle(0, 0, 42, "#ffe64f", "#fff7b0", 7);
      c.rotate(Math.PI / 4);
      c.fillStyle = "#e88916";
      c.fillRect(-17, -17, 34, 34);
    } else if (i === PUFF) {
      for (const x of [-27, 27, 0]) circle(x, x ? 7 : -9, x ? 28 : 38, "#fff");
    } else if (i === NOTE) {
      // Two beamed quavers, outlined so they read over lanterns and blossom.
      for (const [fill, grow] of [["#7c2452", 9], ["#ff86b8", 0]]) {
        c.fillStyle = c.strokeStyle = fill;
        c.lineWidth = 9 + grow;
        c.beginPath();
        c.moveTo(-18, 27);
        c.lineTo(-18, -31);
        c.lineTo(32, -41);
        c.lineTo(32, 17);
        c.stroke();
        c.lineWidth = 15 + grow;
        c.beginPath();
        c.moveTo(-18, -26);
        c.lineTo(32, -36);
        c.stroke();
        for (const [x, y] of [[-30, 29], [20, 19]]) {
          c.beginPath();
          c.ellipse(x, y, 17 + grow / 2, 13 + grow / 2, -0.35, 0, 2 * Math.PI);
          c.fill();
        }
      }
    } else if (i === BADGE) {
      c.beginPath();
      for (let j = 0; j < 10; j++) {
        const r = j % 2 ? 27 : 54;
        c.lineTo(Math.sin(j * Math.PI / 5) * r, -Math.cos(j * Math.PI / 5) * r);
      }
      c.closePath();
      paint("#ffc81f", "#8d3a10", 13);
      c.stroke();
      paint("#ffcf2b", "#fff3a4", 5);
      circle(-9, -11, 7, "#fffbe0");
    } else {
      const glow = c.createRadialGradient(0, 0, 0, 0, 0, 62);
      glow.addColorStop(0, "#ffac1b");
      glow.addColorStop(1, "#ffab0000");
      circle(0, 0, 62, glow);
    }
    c.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function customerSigns(parent, camera, lens, slideTicks) {
  if (typeof document === "undefined" || !document.createElement) return { begin() {}, add() {}, clap() {}, firework() {}, end() {} };
  const material = new T.MeshBasicMaterial({ map: atlas(), transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute vec4 stamp; varying vec4 badge;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n badge = stamp;");
    shader.fragmentShader = "varying vec4 badge;\n" + shader.fragmentShader.replace("#include <map_fragment>", `
      vec2 local = vMapUv - .5;
      vec2 tile = vec2(mod(badge.x, 8.), 3. - floor(badge.x / 8.));
      diffuseColor *= texture2D(map, (tile + vMapUv) / vec2(8., 4.));
      diffuseColor.a *= badge.z;
      diffuseColor.rgb *= badge.w;
      if (badge.x < ${HEART}.) {
        float turn = atan(local.x, local.y) * .15915494;
        float arc = step(fract(turn), badge.y);
        float band = 1. - smoothstep(.022, .034, abs(length(local) - .344));
        vec3 tint = badge.y > .5 ? vec3(.025,.63,.39) : badge.y >= .2 ? vec3(1.,.42,.015) : vec3(1.,.08,.04);
        diffuseColor.rgb = mix(diffuseColor.rgb, tint, arc * band);
      }
    `);
  };
  const geo = new T.PlaneGeometry();
  const stamp = new T.InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
  geo.setAttribute("stamp", stamp);
  const sprites = new T.InstancedMesh(geo, material, ROOM);
  sprites.name = "customer-bubbles";
  sprites.renderOrder = 8;
  sprites.frustumCulled = false;
  parent.add(sprites);
  const quad = new T.Object3D();
  let count = 0;
  function put(tile, x, y, z, size, opacity = 1, patience = 1, tint = 1, aspect = 1) {
    if (count >= ROOM) return;
    quad.position.set(x, y, z);
    quad.quaternion.copy(camera.quaternion);
    quad.scale.set(size * aspect, size, 1);
    if (tile < HEART) {
      // Clamp in screen space against the actual CSS ticket band, then
      // unproject at the guest's depth so the bubble stays in the world.
      quad.position.applyMatrix4(camera.matrixWorldInverse);
      const radius = size * camera.projectionMatrix.elements[5] / (-2 * quad.position.z);
      quad.position.applyMatrix4(camera.projectionMatrix);
      const ceiling = 1 - 2 * (lens.tickets || 0);
      quad.position.y = Math.min(quad.position.y, ceiling - radius);
      quad.position.unproject(camera);
    }
    quad.updateMatrix();
    sprites.setMatrixAt(count, quad.matrix);
    stamp.setXYZW(count++, tile, patience, opacity, tint);
  }
  // `paid` draws coins for a tip that reached the till, or stars when the
  // table is only for show.
  function add(g, dish, still, paid) {
    const { x, z, age, mood, slot } = g;
    const side = slot ? 1 : -1;
    if (g.phase === "ordering" || g.phase === "waiting") {
      const u = still ? 1 : Math.min(1, Math.max(0, (age + g.born - g.arrival) / 16));
      const pop = 1 + (u - 1) ** 2 * (2.6 * u - 1);
      const y = 2.19 + (still ? 0 : Math.sin(age * 0.071) * 0.044);
      if (mood !== "happy") put(GLOW, x, 1.2, z, 2.51, still ? 0.24 : 0.26 + 0.09 * Math.sin(age * 0.15));
      put(2 * dishes.indexOf(g.dish) + slot, x + side * 1.22, y, z - 0.25, 1.29 * pop, 1, g.patience);
      if (g.loved) {
        // The bubble may have been held below the tickets. Pin the star to it.
        const wink = still ? 1 : 1 + 0.1 * Math.sin(age * 0.11);
        quad.translateX(side * 0.5 * pop).translateY(0.35 * pop);
        put(BADGE, quad.position.x, quad.position.y, quad.position.z, 0.5 * pop * wink);
      }
    }
    if (still) return;
    if (mood === "urgent" || g.phase === "disappointed") {
      const u = (age % 39) / 39;
      put(PUFF, x + side * (0.57 + u * 0.48), 1.22 + u * 0.7, z, 0.19 + u * 0.5, 1 - u, 1, mood === "sad" ? 0.39 : 1);
    }
    if (g.holding) {
      for (let j = 0; j < 2; j++) {
        const u = (age / 39 + j * 0.5) % 1;
        put(PUFF, dish.x + Math.sin(u * 5) * 0.12, dish.y + 0.31 + u * 0.49, dish.z, 0.12 + u * 0.22, (1 - u) * 0.6);
      }
      // A favorite dish throws more stars, the critic's the most.
      const shower = age > slideTicks + 80 ? 0 : 12 + (g.loved ? g.name === "critic" ? 12 : 6 : 0);
      for (let j = 0; j < shower; j++) {
        const u = (age - slideTicks - j % 4 * 4) / 62;
        if (u <= 0 || u >= 1) continue;
        const a = j * 2.4;
        const lift = 1.24 + u * (1.39 + j % 4 * 0.25) - 0.8 * u * u;
        const size = (j % 3 === 1 ? 0.34 : 0.46) * Math.sin(Math.PI * Math.sqrt(u));
        // Fan the shower outwards so the next diner's face stays clear.
        const spread = Math.cos(a) * (0.8 + u * 1.42);
        put(j < 12 ? HEART + j % 3 : BADGE, x + spread * (spread * side < 0 ? 0.49 : 1.2), lift, z + Math.sin(a) * 1.04,
          size, Math.min(1, (1 - u) * 4), 1, 1, j < 12 && j % 3 === 2 ? 0.23 + Math.abs(Math.sin(a + 12 * u)) * 0.77 : 1);
      }
    }
    if (g.phase === "dining") {
      // Hearts and hums drift up on either side of a contented face.
      for (let j = 0; j < 4; j++) {
        const u = (age - g.meal) / 92 - j * 0.25;
        if (u < 0) continue;
        const v = u % 1, s = j % 2 ? 1 : -1;
        put(j === 1 || j === 2 ? NOTE : HEART, x + s * (0.58 + 0.24 * v) + Math.sin(v * 7 + j) * 0.07, 1.34 + v * 0.98, z + 0.3,
          0.42 * Math.min(1, v * 6) * (1 - 0.25 * v), Math.min(1, (1 - v) * 3.4));
      }
    } else if (g.tip) {
      for (let j = 0; j < 7; j++) {
        const u = (age - g.bill - j * 3) / 52;
        if (u <= 0 || u >= 1) continue;
        const a = j * 2.4;
        put(paid ? COIN : j % 2 ? HEART : STAR, x + (g.at < (g.seat ? TABLE.x : -TABLE.x) ? 0.75 : -0.75) + Math.cos(a) * u * 0.8, 0.85 + 3 * u - 1.9 * u * u, z + 0.35 + Math.sin(a) * u * 0.4,
          0.4 * Math.sin(Math.PI * Math.sqrt(u)), Math.min(1, (1 - u) * 4), 1, 1, paid ? 0.25 + Math.abs(Math.sin(a + 11 * u)) * 0.75 : 1);
      }
    }
  }
  /** Stars, hearts and notes off two clapping palms. `u` runs from 0 to 1. */
  function clap(x, z, u) {
    const out = 1 - (1 - u) ** 2;
    if (u < 0.45) put(GLOW, x, 1.7, z, 1.3 + 2.6 * u, 0.85 * (1 - u / 0.45));
    for (let j = 0; j < 12; j++) {
      const a = j * 0.5236 + 0.2, far = 0.35 + (j % 3 * 0.24 + 0.82) * out;
      put(CONFETTI[j % 4], x + Math.sin(a) * far, 1.75 + Math.cos(a) * far * 0.86 + 0.4 * u, z,
        (j % 4 === 2 ? 0.5 : 0.4) * Math.sin(Math.PI * Math.sqrt(0.06 + 0.94 * u)), Math.min(1, (1 - u) * 3.5));
    }
  }
  /** One shell: a spark climbs until `u` is 0, then two rings of stars open and fall. */
  function firework(x, y, z, u) {
    if (u < 0) return put(STAR, x, y + u * 9, z, 0.42);
    const out = 1 - (1 - u) ** 3;
    if (u < 0.3) put(GLOW, x, y, z, 1.6 + 7 * u, 1 - u / 0.3);
    for (let j = 0; j < 24; j++) {
      const inner = j > 14, a = j * (inner ? 0.698 : 0.4189) + y;
      const far = (inner ? 0.95 : 1.85) * out;
      put(inner ? CONFETTI[1 + j % 2] : j % 3 ? STAR : BADGE, x + Math.sin(a) * far, y + Math.cos(a) * far * 0.8 - 0.9 * u * u, z,
        (inner ? 0.4 : 0.52) * (1 - 0.45 * u) * Math.min(1, 0.4 + u * 6), Math.min(1, (1 - u) * 2.6));
    }
  }
  return {
    begin() { count = 0; },
    add,
    clap,
    firework,
    end() {
      sprites.count = count;
      sprites.visible = count > 0;
      sprites.instanceMatrix.needsUpdate = stamp.needsUpdate = true;
    },
  };
}
