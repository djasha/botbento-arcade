import * as T from "three";

export function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function paintSurface(w, h, draw) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  draw(context, w, h);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function gradient(ctx, a, b, colors) {
  const g = ctx.createLinearGradient(0, 0, a, b);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}

export const themes = {
  toast: {
    wood: ["#b47851", "#be835c", "#a87150", "#bc835d"],
    trim: "#e84b31",
    stripe: "#fff2c2",
    rail: "#33323a",
    accent: "#33e9da",
    seam: "#753929",
    air: "#ffe1ac",
    fog: "#eed2b0",
    sky: "#81cef1",
    wall: "#b1dcca",
    frame: "#fff2cb",
    light: "#fff3d4",
    floor: "#a56544",
  },
  sofa: {
    wood: ["#c84642", "#dc5440", "#ec6947", "#c74136"],
    trim: "#193264",
    stripe: "#ffc661",
    rail: "#40a6b0",
    accent: "#fcdf55",
    seam: "#692838",
    air: "#ffbdac",
    fog: "#cc8579",
    sky: "#fec490",
    wall: "#7fa1ac",
    frame: "#f7b981",
    light: "#ffd195",
    floor: "#efa65e",
  },
  moon: {
    wood: ["#384798", "#4558aa", "#414ba3", "#2c3a85"],
    trim: "#4cf7ee",
    stripe: "#fff0ac",
    rail: "#9d66ee",
    accent: "#69ffff",
    seam: "#1b175d",
    air: "#5c59b5",
    fog: "#2b2766",
    sky: "#141432",
    wall: "#303268",
    frame: "#5f70bc",
    light: "#ffcb85",
    floor: "#644e91",
  },
  bath: {
    wood: ["#f58fab", "#f79db5", "#f188a5", "#f9a6bb"],
    trim: "#0f9db0",
    stripe: "#fffdf2",
    rail: "#ffd873",
    accent: "#4df5ea",
    seam: "#e87d9a",
    air: "#c4ecee",
    fog: "#a9dfe4",
    sky: "#8fdcf5",
    wall: "#dff3f0",
    frame: "#fffdf6",
    light: "#fff4da",
    floor: "#8fdcdc",
  },
};

function dots(ctx, x, y, r, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < 2 * n; i++) {
    const a = (i * Math.PI) / n,
      d = i % 2 ? r * 0.42 : r;
    ctx.lineTo(x + d * Math.sin(a), y - d * Math.cos(a));
  }
  ctx.closePath();
  ctx.fill();
}

function grain(ctx, w, h, random) {
  const pixels = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = (random() - 0.5) * 12;
    for (let j = i; j < i + 3; j++) pixels.data[j] += n;
  }
  ctx.putImageData(pixels, 0, 0);
}

function grainLines(ctx, w, h, rng) {
  for (let i = 0; i < 620; i++) {
    const x = rng() * w,
      y = rng() * h,
      l = 12 + rng() * 340;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + Math.sin(y * 0.04) * 6, y + l * 0.4, x - 2, y + l * 0.8, x + 4, y + l);
    ctx.strokeStyle = i % 3 ? "#61271718" : "#ffe6b332";
    ctx.lineWidth = 0.5 + rng() * 1.8;
    ctx.stroke();
  }
}

// A rubber bath mat: rows of suction pips, pale scallops and printed bubbles.
// The pips drive the normal map as well, so headlights catch every one.
function bathMat(ctx, w, h) {
  const n = 30,
    s = w / n;
  for (let row = 0; row < 8; row++) {
    ctx.fillStyle = row % 2 ? "#ffd2dc2e" : "#d9567c17";
    ctx.fillRect(0, (row * h) / 8, w, h / 8);
  }
  for (let j = 0; j < n; j++)
    for (let i = 3; i < n - 3; i++) {
      const x = (i + (j % 2 ? 0.5 : 0) + 0.25) * s,
        y = (j + 0.5) * s;
      ctx.fillStyle = "#c9476d52";
      ctx.beginPath();
      ctx.arc(x + s * 0.05, y + s * 0.07, s * 0.27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffbccb";
      ctx.beginPath();
      ctx.arc(x, y, s * 0.235, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff2f4";
      ctx.beginPath();
      ctx.arc(x - s * 0.06, y - s * 0.07, s * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  for (const side of [0, 1]) {
    ctx.fillStyle = "#fff6f2";
    for (let j = 0; j < 12; j++) {
      ctx.beginPath();
      ctx.arc(side ? w * 0.888 : w * 0.112, ((j + 0.5) * h) / 12, h / 23, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function trackArt(id, w, h, ctx) {
  const t = themes[id],
    rng = randomSequence(17);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = t.wood[i % 4];
    ctx.fillRect((i * w) / 8, 0, w / 8, h);
  }
  if (id === "toast") {
    grainLines(ctx, w, h, rng);
    for (let i = 0; i < 8; i++) {
      const x = (i * w) / 8,
        y = rng() * h;
      ctx.fillStyle = "#65321963";
      ctx.fillRect(x, 0, 1.7, h);
      ctx.fillRect(x, y, w / 8, 1.6);
      ctx.fillStyle = "#fff9d362";
      ctx.fillRect(x + 2, 0, 1, h);
      ctx.fillRect(x, y + 2, w / 8, 1);
      const knot = rng() * 0.42;
      ctx.strokeStyle = "#783f2032";
      for (let j = 2; j < 10; j += 1.3) {
        ctx.beginPath();
        ctx.ellipse(x + w * 0.052, y * 0.57, j * knot + 2, j * 2.7, 0.04, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (id === "sofa") {
    ctx.fillStyle = "#ffd2801c";
    for (let i = 0; i < h; i += w / 4) ctx.fillRect(0, i, w, w / 8);
    ctx.fillStyle = "#74222143";
    for (let i = 0; i < w; i += 6) ctx.fillRect(i, 0, 1, h);
    ctx.fillStyle = "#fff1d932";
    for (let i = 0; i < h; i += 6) ctx.fillRect(0, i, w, 1);
  } else if (id === "bath") {
    bathMat(ctx, w, h);
  } else {
    ctx.fillStyle = "#d2cdff52";
    for (let i = 0; i < 154; i++) dots(ctx, rng() * w, rng() * h, rng() * 3.8 + 1);
    ctx.strokeStyle = "#878ffa44";
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.moveTo((i * w) / 8, 0);
      ctx.lineTo((i * w) / 8, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (i * h) / 8);
      ctx.lineTo(w, (i * h) / 8);
      ctx.stroke();
    }
  }
  // Slim screen-printed shoulders, rubbed off in places by the toy wheels.
  for (let side = 0; side < 2; side++) {
    ctx.save();
    if (side) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = t.stripe;
    ctx.fillRect(0, 0, w * 0.074, h);
    ctx.fillStyle = t.trim;
    ctx.fillRect(w * 0.076, 0, w * 0.01, h);
    ctx.fillStyle = t.stripe;
    ctx.fillRect(w * 0.102, 0, w * 0.005, h);
    for (let y = -h / 6; y < h; y += h / 6) {
      ctx.fillStyle = t.trim;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w * 0.068, y + h * 0.03);
      ctx.lineTo(w * 0.068, y + h * 0.107);
      ctx.lineTo(0, y + h * 0.077);
      ctx.fill();
    }
    const ao = ctx.createLinearGradient(0, 0, w * 0.16, 0);
    ao.addColorStop(0, "#30124892");
    ao.addColorStop(0.4, "#361c340e");
    ao.addColorStop(1, "#331e1800");
    ctx.fillStyle = ao;
    ctx.fillRect(0, 0, w * 0.16, h);
    ctx.fillStyle = "#35213c16";
    for (let i = 0; i < 10; i++)
      ctx.fillRect(w * (0.18 + rng() * 0.2), rng() * h, 1 + rng() * 2, rng() * h * 0.18);
    ctx.restore();
  }
  ctx.fillStyle = "#fff7d1a1";
  for (let i = 0; i < 5; i++) ctx.fillRect(w * 0.497, (i * h) / 5, w * 0.006, h * 0.056);
  grain(ctx, w, h, rng);
}

export function raceMaterial(id, laps, high) {
  const size = high > 1 ? 2048 : high ? 1024 : 512;
  const map = paintSurface(size, size, (ctx, w, h) => trackArt(id, w, h, ctx));
  let normalMap = null,
    roughnessMap = null;
  if (map) {
    map.wrapT = T.RepeatWrapping;
    map.repeat.y = laps;
    if (high > 1) map.anisotropy = 16;
    const rgba = map.image.getContext("2d").getImageData(0, 0, size, size).data;
    const detail = new Uint8Array(size * size * 4),
      rough = new Uint8Array(detail.length);
    for (let i = 0; i < detail.length; i += 4) {
      const g = rgba[i + 1];
      const gx = g - rgba[(i + 5) % detail.length],
        gy = g - rgba[(i + size * 4 + 1) % detail.length];
      detail[i] = 128 + Math.max(-46, Math.min(46, gx));
      detail[i + 1] = 128 - Math.max(-46, Math.min(46, gy));
      detail[i + 2] = detail[i + 3] = 255;
      rough[i] = rough[i + 1] = rough[i + 2] = Math.min(255, 154 + g * 0.4 + Math.abs(gx));
      rough[i + 3] = 255;
    }
    const texture = (data) => {
      const p = new T.DataTexture(data, size, size);
      p.flipY = true;
      p.wrapT = T.RepeatWrapping;
      p.repeat.y = laps;
      p.generateMipmaps = true;
      p.minFilter = T.LinearMipmapLinearFilter;
      p.magFilter = T.LinearFilter;
      p.needsUpdate = true;
      return p;
    };
    normalMap = texture(detail);
    roughnessMap = texture(rough);
  }
  return new T.MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap,
    normalScale: new T.Vector2(0.45, 0.45),
    color: map ? 0xffffff : themes[id].wood[1],
    metalness: id === "moon" ? 0.23 : 0.045,
    roughness: id === "sofa" ? 0.73 : id === "moon" ? 0.32 : id === "bath" ? 0.5 : 0.4,
  });
}

export function floorMaterial(id) {
  const t = themes[id];
  const map = paintSurface(768, 768, (ctx, w, h) => {
    const rng = randomSequence(474);
    ctx.fillStyle = t.floor;
    ctx.fillRect(0, 0, w, h);
    if (id === "moon") {
      ctx.strokeStyle = "#dcc6ff26";
      ctx.lineWidth = 2;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, x);
        ctx.lineTo(w, x);
        ctx.stroke();
      }
      ctx.fillStyle = "#a49ac633";
      for (let i = 0; i < 28; i++) dots(ctx, rng() * w, rng() * h, 4 + rng() * 13);
    } else {
      for (let i = 0; i < 6; i++) {
        const x = (i * w) / 6;
        ctx.fillStyle = i % 2 ? "#efb56419" : "#40232110";
        ctx.fillRect(x, 0, w / 6, h);
        ctx.fillStyle = "#6539267a";
        ctx.fillRect(x, 0, 3, h);
        ctx.fillRect(x, (h * (i % 3)) / 3, w / 6, 2);
        ctx.fillStyle = "#ffd69b78";
        ctx.fillRect(x + 3, 0, 2, h);
      }
      grainLines(ctx, w, h, rng);
    }
    grain(ctx, w, h, rng);
  });
  if (map) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(5, 5);
  }
  return new T.MeshStandardMaterial({
    map,
    color: map ? 0xffffff : t.floor,
    roughness: id === "sofa" ? 0.69 : 0.39,
  });
}

export function windowArt(id) {
  const t = themes[id],
    night = id === "moon",
    dusk = id === "sofa";
  return paintSurface(896, 512, (ctx, w, h) => {
    const rng = randomSequence(97);
    function oval(x, y, rx, ry, c) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    function halo(x, y, r, c) {
      const glow = ctx.createRadialGradient(x, y, 1, x, y, r);
      glow.addColorStop(0, c);
      glow.addColorStop(1, c.slice(0, 7) + "00");
      oval(x, y, r, r, glow);
    }
    ctx.fillStyle = gradient(ctx, 0, h, [t.sky, night ? "#6153c9" : dusk ? "#ffedd5" : "#e8fbeb"]);
    ctx.fillRect(0, 0, w, h);
    if (night) {
      for (let i = 0; i < 122; i++) {
        const x = rng() * w,
          y = rng() * h,
          r = 1 + rng() * 2.2;
        halo(x, y, 7 * r, "#d4ebff44");
        ctx.fillStyle = "#fff8d9";
        dots(ctx, x, y, r);
      }
    } else {
      for (let i = 0; i < 8; i++) {
        const x = rng() * w,
          y = rng() * h * 0.41 + 97;
        for (let j = 0; j < 7; j++) {
          const r = 17 + rng() * 24;
          oval(x + 47 * Math.sin(j), y - r * 0.32, r * 1.35, r * 0.77, "#fffdebc1");
        }
      }
    }
    const x = w * 0.575,
      y = h * 0.545;
    halo(x, y, night ? 120 : 203, night ? "#abb4fa88" : "#ffdf86f7");
    oval(x, y, 44, 44, night ? "#fff6d8" : "#fff7cb");
    if (night) {
      for (let i = 0; i < 13; i++) {
        const r = rng() * 32,
          a = rng() * 6.28;
        const s = rng() * 7 + 1;
        oval(x + r * Math.sin(a), y + r * Math.cos(a), s, s, "#e3cfb290");
      }
    }
    const shades = night
      ? ["#45437b", "#323460", "#202444"]
      : dusk
        ? ["#e69974", "#bd766c", "#875966"]
        : ["#b9d583", "#75bb7f", "#398c74"];
    for (let row = 0; row < 3; row++) {
      const base = h * (0.73 + row * 0.123);
      for (let i = 0; i < 17; i++) {
        const x = (i * w) / 16,
          y = base + rng() * 46;
        const r = 36 + rng() * 61;
        oval(x, y, r, r, shades[row]);
        for (let j = 0; j < 36; j++) {
          const a = rng() * Math.PI;
          const xs = x + r * Math.cos(a) * rng(),
            ys = y - r * Math.sin(a) * (0.85 + rng() * 0.39);
          const s = 6 + rng() * 12;
          oval(xs, ys, s, s, shades[row]);
          if (!night) oval(xs, ys, s, s, j % 2 ? "#fff8b11c" : "#2059610f");
        }
      }
    }
    // A soft garden seen through glass. Drawn once for all three windows.
    if (!night) {
      halo(x, y, 262, "#fff3adb3");
      for (let i = 0; i < 112; i++) {
        const r = 2 + rng() * 7;
        oval(rng() * w, h * 0.55 + rng() * h * 0.46, r, r, "#fffabe5e");
      }
    }
    if ("filter" in ctx) {
      ctx.filter = "blur(3px)";
      ctx.drawImage(ctx.canvas, -4, -4, w + 8, h + 8);
      ctx.filter = "none";
    }
  });
}

export function hazeTexture() {
  const a = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot(((i % 64) - 31.5) / 32, ((i >> 6) - 31.5) / 32);
    a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = 255;
    a[i * 4 + 3] = 255 * Math.max(0, 1 - r * r) ** 3;
  }
  const tex = new T.DataTexture(a, 64, 64);
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
