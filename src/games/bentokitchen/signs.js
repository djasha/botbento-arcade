import * as T from "three";
import { icon } from "./icons.js";
import { plated } from "./assets.js";
import { dishes } from "./campaign.js";

// Bake the same dish artwork used on the tickets, with tails pointing toward
// either seat. The shader advances the patience ring without repainting text
// or uploading a canvas each frame.
const HEART = dishes.length * 2, STAR = HEART + 1, COIN = STAR + 1, PUFF = COIN + 1, GLOW = PUFF + 1;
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
  for (let i = 0; i <= GLOW; i++) {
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
  if (typeof document === "undefined" || !document.createElement) return { begin() {}, add() {}, end() {} };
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
  const stamp = new T.InstancedBufferAttribute(new Float32Array(36 * 4), 4);
  geo.setAttribute("stamp", stamp);
  const sprites = new T.InstancedMesh(geo, material, 36);
  sprites.name = "customer-bubbles";
  sprites.renderOrder = 8;
  sprites.frustumCulled = false;
  parent.add(sprites);
  const quad = new T.Object3D();
  let count = 0;
  function put(tile, x, y, z, size, opacity = 1, patience = 1, tint = 1, aspect = 1) {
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
  function add(g, dish, still) {
    const { x, z, age, mood, slot } = g;
    const side = slot ? 1 : -1;
    if (g.phase === "ordering" || g.phase === "waiting") {
      const u = still ? 1 : Math.min(1, Math.max(0, (age + g.born - g.arrival) / 16));
      const pop = 1 + (u - 1) ** 2 * (2.6 * u - 1);
      const y = 2.19 + (still ? 0 : Math.sin(age * 0.071) * 0.044);
      if (mood !== "happy") put(GLOW, x, 1.2, z, 2.51, still ? 0.24 : 0.26 + 0.09 * Math.sin(age * 0.15));
      put(2 * dishes.indexOf(g.dish) + slot, x + side * 1.22, y, z - 0.25, 1.29 * pop, 1, g.patience);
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
      for (let j = 0; j < 12; j++) {
        const u = (age - slideTicks - j % 4 * 4) / 62;
        if (u <= 0 || u >= 1) continue;
        const a = j * 2.4;
        const lift = 1.24 + u * (1.39 + j % 4 * 0.25) - 0.8 * u * u;
        const size = (j % 3 === 1 ? 0.34 : 0.46) * Math.sin(Math.PI * Math.sqrt(u));
        // Fan the shower outwards so the next diner's face stays clear.
        const spread = Math.cos(a) * (0.8 + u * 1.42);
        put(HEART + j % 3, x + spread * (spread * side < 0 ? 0.49 : 1.2), lift, z + Math.sin(a) * 1.04,
          size, Math.min(1, (1 - u) * 4), 1, 1, j % 3 === 2 ? 0.23 + Math.abs(Math.sin(a + 12 * u)) * 0.77 : 1);
      }
    }
  }
  return {
    begin() { count = 0; },
    add,
    end() {
      sprites.count = count;
      sprites.visible = count > 0;
      sprites.instanceMatrix.needsUpdate = stamp.needsUpdate = true;
    },
  };
}
