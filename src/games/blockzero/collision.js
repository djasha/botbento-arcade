// Static world collision. Colliders are yawed boxes (kind 0) or wedges rising
// along local +x (kind 1), indexed by a uniform XZ grid. No dependencies, no
// allocation per query, safe in Node and in the Worker.
export const MAT = { concrete: 0, wood: 1, metal: 2, plaster: 3, glass: 4, dirt: 5, fabric: 6, clip: 7 };
export const MAT_NAMES = Object.keys(MAT);
const CELL = 2, STEP = 0.46;

export function toCollider(c) {
  if (Array.isArray(c)) {
    if (Array.isArray(c[0])) return toCollider({ min: c[0], max: c[1], kind: c[2], mat: c[3] });
    return [c[0], c[1], c[2], c[3], c[4], c[5], c[6] || 0, c[7] || 0, c[8] || 0];
  }
  const mat = typeof c.mat === "string" ? MAT[c.mat] ?? 0 : c.mat ?? MAT[c.material] ?? 0;
  const kind = c.kind === "ramp" || c.type === "ramp" ? 1 : Number(c.kind) || 0;
  if (c.min && c.max) return [...c.min.map((v, i) => (v + c.max[i]) / 2), ...c.min.map((v, i) => (c.max[i] - v) / 2), c.yaw || 0, kind, mat];
  const p = c.center ?? c.p ?? c.pos, h = c.half ?? c.size?.map(v => v / 2);
  return [...p, ...h, c.yaw || 0, kind, mat];
}

// Keep spawn corrections shared by both room protocols and the local arena.
// Leave a full stride between the player and nearby props, even when strafing.
export function playableSpawns(id, pools) {
  function adjust([x,y,z,yaw]) {
    if (id==="testsite") {
      if (x===-31 && z===4) z=3.4;
      if (x===31.6) y=0;
      if (x===-22.4 && z===4) z=3.4;
      if (x===23.8 && z===-3.6) x=23.4;
    } else if (id==="spiredistrict") {
      if (Math.abs(z)===18.5) z=Math.sign(z)*18;
      if (Math.abs(x)===12 && y===.1) y=.09;
    }
    return [x,y,z,yaw];
  }
  return Object.fromEntries(Object.entries(pools).map(([key,list])=>[key,list.map(adjust)]));
}

export function createCollision(source, size) {
  const list = source.map(toCollider), n = list.length;
  const cx = new Float64Array(n), cy = new Float64Array(n), cz = new Float64Array(n);
  const hx = new Float64Array(n), hy = new Float64Array(n), hz = new Float64Array(n);
  const co = new Float64Array(n), si = new Float64Array(n), kind = new Uint8Array(n), mat = new Uint8Array(n), stamp = new Uint32Array(n);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, mark = 0;
  const spans = [];
  for (let i = 0; i < n; i++) {
    const c = list[i];
    cx[i] = c[0]; cy[i] = c[1]; cz[i] = c[2]; hx[i] = c[3]; hy[i] = c[4]; hz[i] = c[5];
    co[i] = Math.cos(c[6]); si[i] = Math.sin(c[6]); kind[i] = c[7]; mat[i] = c[8];
    const ex = Math.abs(co[i]) * hx[i] + Math.abs(si[i]) * hz[i], ez = Math.abs(si[i]) * hx[i] + Math.abs(co[i]) * hz[i];
    spans.push([cx[i] - ex, cx[i] + ex, cz[i] - ez, cz[i] + ez]);
    if (hx[i] < 45) { x0 = Math.min(x0, cx[i] - ex); x1 = Math.max(x1, cx[i] + ex); z0 = Math.min(z0, cz[i] - ez); z1 = Math.max(z1, cz[i] + ez); }
  }
  if (!Number.isFinite(x0)) { x0 = z0 = -1; x1 = z1 = 1; }
  x0 -= 1; z0 -= 1; x1 += 1; z1 += 1;
  const w = Math.ceil((x1 - x0) / CELL), d = Math.ceil((z1 - z0) / CELL), cells = Array.from({ length: w * d }, () => []);
  const col = x => Math.max(0, Math.min(w - 1, Math.floor((x - x0) / CELL))), row = z => Math.max(0, Math.min(d - 1, Math.floor((z - z0) / CELL)));
  const wide = [];
  spans.forEach((s, i) => {
    if (hx[i] >= 45) { wide.push(i); return; }
    for (let r = row(s[2]); r <= row(s[3]); r++) for (let c = col(s[0]); c <= col(s[1]); c++) cells[r * w + c].push(i);
  });
  for (let i = 0; i < cells.length; i++) cells[i] = Uint16Array.from([...wide, ...cells[i]]);

  const near = new Uint16Array(n);
  function gather(x, z, r) {
    let count = 0; mark++;
    const c1 = col(x + r), r1 = row(z + r);
    for (let a = row(z - r); a <= r1; a++) for (let b = col(x - r); b <= c1; b++) {
      const cell = cells[a * w + b];
      for (let k = 0; k < cell.length; k++) { const i = cell[k]; if (stamp[i] !== mark) { stamp[i] = mark; near[count++] = i; } }
    }
    return count;
  }
  // Top surface under a disc, or -Infinity when the disc misses the footprint.
  function topAt(i, x, z, r) {
    const dx = x - cx[i], dz = z - cz[i], lx = dx * co[i] - dz * si[i], lz = dx * si[i] + dz * co[i];
    if (Math.abs(lx) > hx[i] + r || Math.abs(lz) > hz[i] + r) return -Infinity;
    if (kind[i] === 0) return cy[i] + hy[i];
    return cy[i] - hy[i] + 2 * hy[i] * Math.max(0, Math.min(1, (lx + hx[i]) / (2 * hx[i])));
  }
  function ground(x, y, z, r = 0.24, up = STEP, players = true) {
    let best = -Infinity, count = gather(x, z, r);
    for (let k = 0; k < count; k++) {
      const i = near[k]; if (!players && mat[i] === 7) continue;
      const t = topAt(i, x, z, r);
      if (t <= y + up && t > best) best = t;
    }
    return best;
  }
  function ceiling(x, y, z, r = 0.24) {
    let best = Infinity; const count = gather(x, z, r);
    for (let k = 0; k < count; k++) {
      const i = near[k]; if (topAt(i, x, z, r) === -Infinity) continue;
      const b = cy[i] - hy[i];
      if (b >= y && b < best) best = b;
    }
    return best;
  }
  // Pushes a standing cylinder out of walls. Returns true when it touched one.
  const out = { x: 0, z: 0, nx: 0, nz: 0, hit: false };
  function resolve(x, y, z, r, height, step = STEP) {
    out.hit = false; out.nx = out.nz = 0;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false; const count = gather(x, z, r + 0.02);
      for (let k = 0; k < count; k++) {
        const i = near[k];
        if (cy[i] - hy[i] >= y + height || cy[i] + hy[i] <= y + step) continue;
        const dx = x - cx[i], dz = z - cz[i], lx = dx * co[i] - dz * si[i], lz = dx * si[i] + dz * co[i];
        const qx = Math.max(-hx[i], Math.min(hx[i], lx)), qz = Math.max(-hz[i], Math.min(hz[i], lz));
        let px = lx - qx, pz = lz - qz, dist = Math.sqrt(px * px + pz * pz);
        if (dist >= r) continue;
        if (kind[i] === 1 && cy[i] - hy[i] + hy[i] * (qx + hx[i]) / hx[i] <= y + step) continue;
        let push = r - dist;
        if (dist > 1e-6) { px /= dist; pz /= dist; }
        else {
          const ax = hx[i] - Math.abs(lx), az = hz[i] - Math.abs(lz);
          if (ax < az) { px = lx < 0 ? -1 : 1; pz = 0; push = ax + r; } else { px = 0; pz = lz < 0 ? -1 : 1; push = az + r; }
        }
        const wx = px * co[i] + pz * si[i], wz = -px * si[i] + pz * co[i];
        x += wx * (push + 1e-4); z += wz * (push + 1e-4); out.nx = wx; out.nz = wz; out.hit = moved = true;
      }
      if (!moved) break;
    }
    out.x = x; out.z = z; return out;
  }
  // How far a standing cylinder reaches into solids, 0 when it stands free.
  function depth(x, y, z, r, height, step = STEP) {
    let most = 0; const count = gather(x, z, r);
    for (let k = 0; k < count; k++) {
      const i = near[k]; if (cy[i] - hy[i] >= y + height || cy[i] + hy[i] <= y + step) continue;
      const dx = x - cx[i], dz = z - cz[i], lx = dx * co[i] - dz * si[i], lz = dx * si[i] + dz * co[i];
      const qx = Math.max(-hx[i], Math.min(hx[i], lx)), px = lx - qx, pz = lz - Math.max(-hz[i], Math.min(hz[i], lz)), away = px * px + pz * pz;
      if (away >= r * r || kind[i] === 1 && cy[i] - hy[i] + hy[i] * (qx + hx[i]) / hx[i] <= y + step) continue;
      most = Math.max(most, r - (away > 0 ? Math.sqrt(away) : -Math.min(hx[i] - Math.abs(lx), hz[i] - Math.abs(lz))));
    }
    return most;
  }
  const blocked = (x, y, z, r, height, step = STEP) => depth(x, y, z, r, height, step) > 0;
  // The clip walls can be lower than a rooftop. Bound feet even in midair.
  function inside(x,z,r) {
    return !size || (Math.abs(x)<=size[0]/2-r && Math.abs(z)<=size[1]/2-r);
  }
  /** Slides a body to x,z. The spot is only taken when it is free, or freer than now. */
  function shift(body, x, z, r, step) {
    if (size) {
      x=Math.max(r-size[0]/2,Math.min(size[0]/2-r,x));
      z=Math.max(r-size[1]/2,Math.min(size[1]/2-r,z));
    }
    const p = resolve(x, body.y, z, r, body.height, step), left = p.hit ? depth(p.x, body.y, p.z, r - 0.004, body.height, step) : 0;
    if (!inside(p.x,p.z,r)) return null;
    if (left > 0 && left >= depth(body.x, body.y, body.z, r - 0.004, body.height, step)) return null;
    return p;
  }
  // Moves a character. body: {x,y,z,vx,vy,vz,grounded,height}. Mutates it.
  function move(body, dt, r = 0.36) {
    const dx = body.vx * dt, dz = body.vz * dt, parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15)), step = body.grounded ? STEP : 0.3;
    body.bumped = false;
    for (let s = 0; s < parts; s++) {
      const p = shift(body, body.x + dx / parts, body.z + dz / parts, r, step);
      if (!p) { body.bumped = true; body.vx = body.vz = 0; break; }
      if (p.hit) { body.bumped = true; const into = body.vx * p.nx + body.vz * p.nz; if (into < 0) { body.vx -= into * p.nx; body.vz -= into * p.nz; } }
      const x = p.x, z = p.z, top = ground(x, body.y, z, 0.24, step);
      // Refuse a step up that has no head room.
      if (top > body.y + 0.02 && ceiling(x, top + 0.3, z, 0.24) < top + body.height) break;
      body.x = x; body.z = z;
      if (body.grounded && top > body.y) body.y = top;
    }
    const was = body.grounded, head = body.y + body.height, floor = ground(body.x, body.y, body.z, 0.24, was ? STEP : 0.3);
    body.y += body.vy * dt; body.grounded = false; body.landed = 0;
    if (body.vy <= 0 && (body.y <= floor || was && body.y - floor < 0.42)) {
      if (!was) body.landed = -body.vy;
      body.y = floor; body.vy = 0; body.grounded = true;
    } else if (body.vy > 0) {
      // Only what is above the head can stop a jump, never a sill beside the chest.
      const roof = ceiling(body.x, head - 0.06, body.z, 0.3);
      if (body.y + body.height > roof) { body.y = roof - body.height; body.vy = 0; }
    }
  }
  const grip = { x: 0, y: 0, z: 0, room: 0, edge: 0 };
  /** A ledge someone at x,y,z can grab when facing the unit vector dx,dz. */
  function ledge(x, y, z, dx, dz, low = 0.55, high = 2.15, lowest = 0.98) {
    for (let d = 0.42; d < 0.92; d += 0.12) {
      const px = x + dx * d, pz = z + dz * d; let top = -Infinity; const count = gather(px, pz, 0.05);
      for (let k = 0; k < count; k++) { const i = near[k]; if (mat[i] === 7 || kind[i] || hx[i] >= 45) continue; const t = topAt(i, px, pz, 0.05); if (t > y + low && t <= y + high && t > top) top = t; }
      if (top === -Infinity) continue;
      if (depth(x, y + 0.5, z, 0.24, top - y - 0.5 + lowest, 0) > 0) return null; // no room to rise
      for (const k of [0.34, 0.5, 0.16]) {
        const qx = px + dx * k, qz = pz + dz * k;
        if (!inside(qx,qz,.36)) continue;
        if (depth(qx, top + 0.01, qz, 0.362, lowest, 0) > 0 || depth((x + qx) / 2, top + 0.01, (z + qz) / 2, 0.24, lowest, 0) > 0) continue;
        grip.x = qx; grip.y = top; grip.z = qz; grip.edge = d; grip.room = ceiling(qx, top + 0.5, qz, 0.33) - top; return grip;
      }
    }
    return null;
  }
  // Ray against every collider. `glass` and `clip` choose whether those stop it.
  // The ray lies in one buffer, `ray`: origin, unit direction and reach. Passing seven fractions from call to call
  // would cost the engine a heap number each, which a camera that casts twenty rays a frame cannot afford.
  const hit = { t: .1, nx: .1, ny: .1, nz: .1, index: -1, mat: 0 }, ray = new Float64Array(7);
  /** Shortens hit.t to collider i when that is closer. */
  function test(i) {
    const dx = ray[3], dy = ray[4], dz = ray[5], rx = ray[0] - cx[i], ry = ray[1] - cy[i], rz = ray[2] - cz[i];
    const lx = rx * co[i] - rz * si[i], lz = rx * si[i] + rz * co[i], vx = dx * co[i] - dz * si[i], vz = dx * si[i] + dz * co[i];
    let a = 0, b = hit.t, axis = -1, sign = 0;
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? lx : k === 1 ? ry : lz, v = k === 0 ? vx : k === 1 ? dy : vz, h = k === 0 ? hx[i] : k === 1 ? hy[i] : hz[i];
      if (Math.abs(v) < 1e-12) { if (Math.abs(p) > h) return false; continue; }
      const inv = 1 / v; let t0 = (-h - p) * inv, t1 = (h - p) * inv, s = -1;
      if (t0 > t1) { const q = t0; t0 = t1; t1 = q; s = 1; }
      if (t0 > a) { a = t0; axis = k; sign = s; } if (t1 < b) b = t1;
      if (a > b) return false;
    }
    let nx = axis === 0 ? sign : 0, ny = axis === 1 ? sign : 0, nz = axis === 2 ? sign : 0;
    if (kind[i] === 1) {
      const k = hy[i] / hx[i], f = ry - k * lx, g = dy - k * vx; // below the slope when f <= 0
      if (f + g * a > 0) {
        if (g >= 0) return false;
        const t = -f / g; if (t > b) return false;
        a = t; const l = Math.sqrt(1 + k * k); nx = -k / l; ny = 1 / l; nz = 0; axis = 1;
      }
    }
    if (axis < 0 || !(a < hit.t)) return false; // started inside, or no closer
    hit.nx = nx * co[i] + nz * si[i]; hit.ny = ny; hit.nz = -nx * si[i] + nz * co[i];
    hit.t = a; hit.index = i;
    return true;
  }
  /** Casts whatever lies in `ray`. True when something is in the way, with the details in `hit`. */
  function cast(glass = false, clip = false, any = false) {
    const ox = ray[0], oz = ray[2], dx = ray[3], dz = ray[5];
    mark++; hit.index = -1; hit.t = ray[6];
    let c = col(ox), r = row(oz);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ix = Math.abs(dx) > 1e-12 ? 1 / Math.abs(dx) : Infinity, iz = Math.abs(dz) > 1e-12 ? 1 / Math.abs(dz) : Infinity;
    let tx = ix === Infinity ? Infinity : (sx > 0 ? x0 + (c + 1) * CELL - ox : ox - x0 - c * CELL) * ix, tz = iz === Infinity ? Infinity : (sz > 0 ? z0 + (r + 1) * CELL - oz : oz - z0 - r * CELL) * iz;
    for (let guard = 0; guard < 256; guard++) {
      const cell = cells[r * w + c];
      for (let k = 0; k < cell.length; k++) {
        const i = cell[k]; if (stamp[i] === mark) continue; stamp[i] = mark;
        if (mat[i] === 4 && !glass || mat[i] === 7 && !clip) continue;
        if (test(i) && any) return true;
      }
      const next = Math.min(tx, tz);
      if (next > hit.t) break;
      if (tx < tz) { c += sx; tx += CELL * ix; if (c < 0 || c >= w) break; } else { r += sz; tz += CELL * iz; if (r < 0 || r >= d) break; }
    }
    if (hit.index < 0) return false;
    hit.mat = mat[hit.index];
    return true;
  }
  function raycast(ox, oy, oz, dx, dy, dz, max = 200, glass = false, clip = false, any = false) {
    ray[0] = ox; ray[1] = oy; ray[2] = oz; ray[3] = dx; ray[4] = dy; ray[5] = dz; ray[6] = max;
    return cast(glass, clip, any) ? hit : null;
  }
  function clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return l < 1e-6 || !raycast(ax, ay, az, dx / l, dy / l, dz / l, l, false, false, true);
  }
  return { count: n, list, inside, ground, ceiling, resolve, depth, shift, move, ledge, raycast, ray, cast, hit, clear, blocked, material: i => mat[i] };
}

// Ray against a vertical capsule (ax,az from y0 to y1). Returns distance or -1.
export function rayCapsule(ox, oy, oz, dx, dy, dz, x, y0, y1, z, r) {
  const px = ox - x, pz = oz - z, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  let best = -1;
  if (a > 1e-9) {
    const q = b * b - a * c;
    if (q < 0) return -1;
    const t = (-b - Math.sqrt(q)) / a, y = oy + dy * t;
    if (t >= 0 && y >= y0 && y <= y1) best = t;
  }
  for (const y of [y0, y1]) { const t = raySphere(ox, oy, oz, dx, dy, dz, x, y, z, r); if (t >= 0 && (best < 0 || t < best)) best = t; }
  return best;
}
export function raySphere(ox, oy, oz, dx, dy, dz, x, y, z, r) {
  const px = ox - x, py = oy - y, pz = oz - z, b = px * dx + py * dy + pz * dz, c = px * px + py * py + pz * pz - r * r;
  if (c <= 0) return 0;
  const q = b * b - c; if (q < 0) return -1;
  const t = -b - Math.sqrt(q); return t >= 0 ? t : -1;
}
