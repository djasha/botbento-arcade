// Navigation graph generated from colliders: grid nodes on every walkable level,
// stairs included, plus one-way drops from balconies. Deterministic and quick
// enough to build at load, so a new map only has to ship its colliders.
const GAP = 1.2, RADIUS = 0.36, TALL = 1.8;
const LEVELS = [];
for (let y = 0; y < 9; y += .45) LEVELS.push(y);

// A cell on a continuous flat floor needs no walking or vault probes if
// even its longest candidate link (two grid steps) misses every other
// collider. Expand yawed footprints conservatively, including the walker.
function openFloor(list, x0, z0, x1, z1, w, d) {
  const floor = list?.find(([x,y,z,hx,hy,hz,yaw,kind]) => !yaw && !kind && y+hy===0 &&
    x-hx<=x0 && x+hx>=x1 && z-hz<=z0 && z+hz>=z1);
  if (!floor || d >= 510) return null;
  const clear = new Uint8Array((w+1)*(d+1)).fill(1);
  for (const box of list) {
    if (box === floor) continue;
    const [x,,z,hx,,hz,yaw] = box, c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const pad = 2*GAP + RADIUS + .01, dx = hx*c + hz*s + pad, dz = hx*s + hz*c + pad;
    const left = Math.max(0,Math.ceil((x-dx-x0-.4)/GAP)), right = Math.min(w,Math.floor((x+dx-x0-.4)/GAP));
    const low = Math.max(0,Math.ceil((z-dz-z0-.4)/GAP)), high = Math.min(d,Math.floor((z+dz-z0-.4)/GAP));
    if (low<=high) for (let i=left;i<=right;i++) clear.fill(0,i*(d+1)+low,i*(d+1)+high+1);
  }
  return clear;
}

export function buildNav(manifest, col) {
  const [[x0, , z0], [x1, , z1]] = manifest.bounds, nodes = [], grid = new Map();
  const w = Math.floor((x1 - x0 - 0.8) / GAP), d = Math.floor((z1 - z0 - 0.8) / GAP), key = (i, j) => i * 512 + j;
  const clear = openFloor(col.list,x0,z0,x1,z1,w,d);
  for (let i = 0; i <= w; i++) for (let j = 0; j <= d; j++) {
    const x = x0 + 0.4 + i * GAP, z = z0 + 0.4 + j * GAP, list = [];
    // Ground is monotone with query height. Stop at the highest surface
    // the original sweep could find and test each distinct surface once.
    const flat = clear?.[i*(d+1)+j], top = flat ? 0 : col.ground(x,LEVELS.at(-1),z,.2,.46);
    let previous = -Infinity;
    for (let k = 0; k < LEVELS.length && previous < top; k++) {
      const g = top <= LEVELS[k]+.46 ? top : col.ground(x, LEVELS[k], z, 0.2, 0.46);
      if (g === previous) continue;
      previous = g;
      if (!flat) {
        if (g < -0.1 || list.some(n => Math.abs(n.y - g) < 0.3) || col.blocked(x, g, z, RADIUS, TALL)) continue;
        if (col.ceiling(x, g + 0.5, z, 0.2) < g + TALL) continue;
      }
      const n = { i: nodes.length, x, y: g, z, to: [], cost: [], hop: null, cover: 0, sight: 0, reach: 0 };
      nodes.push(n); list.push(n);
    }
    grid.set(key(i, j), list);
  }
  const walk = (a, b, r = RADIUS) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.24); let y = a.y;
    for (let s = 1; s <= steps; s++) {
      const x = a.x + (b.x - a.x) * s / steps, z = a.z + (b.z - a.z) * s / steps, g = col.ground(x, y, z, 0.2, 0.46);
      if (g < y - 0.5 || col.blocked(x, g, z, r, TALL)) return false;
      y = g;
    }
    return Math.abs(y - b.y) < 0.12;
  };
  // Maps with low, climbable cover need return paths off the tops too.
  const minDrop = manifest.minDrop ?? 1.6;
  const link = (a, b, c) => { a.to.push(b.i); a.cost.push(c); };
  for (let i = 0; i <= w; i++) for (let j = 0; j <= d; j++) for (const a of grid.get(key(i, j))) {
    const flat = clear?.[i*(d+1)+j];
    for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (const b of grid.get(key(i + di, j + dj)) ?? []) {
      if (Math.abs(a.y - b.y) > 1.4) continue;
      const c = Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.y - b.y);
      if (flat || walk(a, b)) link(a, b, c);
      if (flat || walk(b, a)) link(b, a, c);
    }
    if (flat) continue;
    // Places to climb onto or vault over, taken only when walking is much longer.
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) for (const b of grid.get(key(i + di, j + dj)) ?? []) {
      if (a.to.includes(b.i) || b.y < a.y - 0.6 || b.y > a.y + 2.15) continue;
      const l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, wall = col.raycast(a.x, a.y + 0.56, a.z, dx, 0, dz, l, true, true); if (!wall) continue;
      const t = Math.max(0, wall.t - 0.38), x = a.x + dx * t, z = a.z + dz * t; if (t > 0.1 && !walk(a, { x, y: a.y, z }, 0.33)) continue;
      const g = col.ledge(x, a.y, z, dx, dz); if (!g || g.y > b.y + 1.3) continue;
      const rest = Math.hypot(b.x - g.x, b.z - g.z), y = g.y; let open = true;
      for (let s = 1; s <= 6 && open; s++) if (col.depth(g.x + (b.x - g.x) * s / 6, Math.max(y, b.y) + 0.01, g.z + (b.z - g.z) * s / 6, 0.3, 1.24, 0.1) > 0) open = false;
      if (open) { link(a, b, l + 3.2 + (y - a.y) + rest * 0.2); (a.hop ??= new Set()).add(b.i); }
    }
    if (manifest.minDrop == null ? a.y <= 2 : a.y < minDrop) continue;
    for (const [di, dj] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 0], [-1, 0], [0, 1], [0, -1]]) for (const b of grid.get(key(i + di, j + dj)) ?? []) {
      if (a.y - b.y < minDrop || a.y - b.y > 4.5) continue;
      // The way down has to be free as well: no dropping through a floor.
      let open = col.ground(b.x, a.y, b.z, 0.3, 0.1) < b.y + 0.3;
      for (let s = 1; s <= 5 && open; s++) if (col.blocked(a.x + (b.x - a.x) * s / 5, a.y, a.z + (b.z - a.z) * s / 5, 0.3, TALL)) open = false;
      if (open) link(a, b, 4 + a.y - b.y);
    }
  }
  for (const [x, wy, z] of manifest.waypoints ?? []) {
    const y = col.ground(x, wy, z, 0.2, 0.46);
    if (col.blocked(x, y, z, 0.33, TALL)) continue;
    const n = { i: nodes.length, x, y, z, to: [], cost: [], hop: null, cover: 0, sight: 0, reach: 0 }, i = Math.round((x - x0 - 0.4) / GAP), j = Math.round((z - z0 - 0.4) / GAP);
    for (let a = i - 2; a <= i + 2; a++) for (let b = j - 2; b <= j + 2; b++) for (const m of grid.get(key(a, b)) ?? []) {
      const c = Math.hypot(m.x - x, m.z - z) + Math.abs(m.y - y);
      if (c > 2.3) continue;
      if (walk(n, m, 0.33)) link(n, m, c);
      if (walk(m, n, 0.33)) link(m, n, c);
    }
    nodes.push(n); const cell = grid.get(key(i, j)); if (cell) cell.push(n); else grid.set(key(i, j), [n]);
  }
  // Keep what the spawns can reach.
  const near = (x, y, z, all = false) => {
    let best = null, score = Infinity;
    const i = Math.round((x - x0 - 0.4) / GAP), j = Math.round((z - z0 - 0.4) / GAP);
    for (let r = 0; r < 5 && !best; r++) for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) for (const n of grid.get(key(a, b)) ?? []) {
      if (!all && !n.reach) continue;
      const s = (n.x - x) ** 2 + (n.z - z) ** 2 + (n.y - y) ** 2 * 6;
      if (s < score && (Math.abs(n.y - y) < 1.2 || r > 2)) { score = s; best = n; }
    }
    return best;
  };
  const queue = [];
  for (const s of manifest.spawns.alpha) { const n = near(s[0], s[1], s[2], true); if (n && !n.reach) { n.reach = 1; queue.push(n); } }
  for (let q = 0; q < queue.length; q++) for (const t of queue[q].to) if (!nodes[t].reach) { nodes[t].reach = 1; queue.push(nodes[t]); }
  const live = nodes.filter(n => n.reach);
  // Tags: cover is how many of eight directions hide a crouched player; sight is
  // the longest clear view, which finds windows and balconies.
  for (const n of live) for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a), low = col.raycast(n.x, n.y + 0.7, n.z, dx, 0, dz, 1.3);
    if (low) n.cover++;
    if (n.sight === 60) continue;
    const far = col.raycast(n.x, n.y + 1.55, n.z, dx, n.y > 2 ? -0.09 : 0, dz, 60), t = far ? far.t : 60;
    if (t > n.sight) n.sight = t;
  }
  const count = nodes.length, g = new Float64Array(count), from = new Int32Array(count), seen = new Uint32Array(count), done = new Uint32Array(count);
  const penalty = new Uint8Array(count);
  const gridOnly = !manifest.waypoints?.length;
  let run = 0; const heapN = [], heapF = [];
  const push = (n, f) => { let i = heapN.length; heapN.push(n); heapF.push(f); while (i) { const p = i - 1 >> 1; if (heapF[p] <= f) break; heapN[i] = heapN[p]; heapF[i] = heapF[p]; i = p; } heapN[i] = n; heapF[i] = f; };
  const pop = () => {
    const top = heapN[0], n = heapN.pop(), f = heapF.pop(), size = heapN.length;
    if (size) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heapN[i] = heapN[c]; heapF[i] = heapF[c]; i = c; } heapN[i] = n; heapF[i] = f; }
    return top;
  };
  /** A* from a to b. `lane` (0..1) biases the route so squads spread out. */
  function path(a, b, lane = 0.5, fleet) {
    if (!a || !b) return [];
    run++; heapN.length = heapF.length = 0;
    const side = (lane - 0.5) * (z1 - z0) * 0.8;
    // A route pays for its distance from the preferred lane. Even on an
    // empty map that distance can shrink by at most one metre per metre
    // travelled. Integrate the two end ramps, subtracting their overlap.
    // Discount the longest step since each link pays at its destination.
    const offset = n => Math.max(0, Math.abs(n.z - side) - 2*GAP), end = offset(b);
    const h = n => {
      const x = Math.abs(n.x-b.x), z = Math.abs(n.z-b.z);
      const distance = gridOnly ? Math.max(x,z) + (Math.SQRT2-1)*Math.min(x,z) : Math.hypot(x,z);
      const start = offset(n), overlap = Math.max(0, (start + end - distance) * .5);
      return distance + .012 * (.5 * (start*start + end*end) - overlap*overlap);
    };
    g[a.i] = 0; seen[a.i] = run; from[a.i] = -1; push(a.i, h(a));
    while (heapN.length) {
      const i = pop(); if (done[i] === run) continue; done[i] = run;
      if (i === b.i) break;
      const n = nodes[i];
      for (let k = 0; k < n.to.length; k++) {
        const t = n.to[k], m = nodes[t]; if (done[t] === run) continue;
        // All incoming edges see the same vehicles during this search.
        if (seen[t] !== run) penalty[t] = fleet?.occupied(m.x,m.y,m.z,null,.7) ? 15 : 0;
        const c = g[i] + n.cost[k] * (1 + Math.abs(m.z - side) * 0.012) + (m.cover > 5 ? 0.6 : 0) + penalty[t];
        if (seen[t] !== run || c < g[t]) { seen[t] = run; g[t] = c; from[t] = i; push(t, c + h(m)); }
      }
    }
    if (done[b.i] !== run) return [];
    const route = []; for (let i = b.i; i >= 0; i = from[i]) route.push(nodes[i]);
    return route.reverse();
  }
  return { nodes: live, near, path, gap: GAP, walk,
    export: () => ({ gap: GAP, nodes: live.map(n => [+n.x.toFixed(2), +n.y.toFixed(2), +n.z.toFixed(2), n.cover, Math.round(n.sight), n.to.filter(t => nodes[t].reach)]) }) };
}
