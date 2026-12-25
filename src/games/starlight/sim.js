// Deterministic 60 Hz show: three rounds of backstage styling and catwalk poses.
// Only + - * / and Math.sqrt touch simulation numbers, so two devices that feed in
// the same inputs hold the same state to the last bit. Rendering reads, never writes.
import { ACCESSORIES, BASES, DYES, PIECES, SLOTS, THEMES, duoHarmony, emptyLook, scoreLook, starsFor } from "./wardrobe.js";

export const ROUNDS = 3;
export const LENGTH = { intro: 150, atelier: 2700, change: 120, catwalk: 1500, judging: 270 };
const NEXT = { intro: "atelier", atelier: "change", change: "catwalk", catwalk: "judging", judging: "intro" };
export const ROUND_TICKS = LENGTH.intro + LENGTH.atelier + LENGTH.change + LENGTH.catwalk + LENGTH.judging;
export const SHOW_TICKS = ROUND_TICKS * ROUNDS;
export const ROOM = { x: 6.35, z: 4.15 };
export const PLAYER_R = .34;
export const BEAT = 30; // 120 BPM
export const CUE = { left: 0, right: 1, up: 2, down: 3, pose: 4, twirl: 5, finale: 6 };
export const FINALE_AT = 1350;

const LEVELS = {
  relaxed: { perfect: 9, great: 16, ok: 25, gap: 5, gold: [.68, .96], skill: .35 },
  standard: { perfect: 6, great: 12, ok: 20, gap: 4, gold: [.74, .93], skill: .6 },
  expert: { perfect: 4, great: 9, ok: 15, gap: 3, gold: [.80, .92], skill: .92 },
};
const SEW = 100, DYE_WAIT = 14, FLIGHT = 26, SPEED = 4.7, DASH = 10.5, DASH_TICKS = 11;

/** Everything a stylist can use. `stand` is where the prompt appears and reach is measured from. */
export const STATIONS = (() => {
  const list = [];
  BASES.forEach((k, i) => list.push({ type: "rack", k, x: -3.75 + i * 2.5, z: -3.95, w: .95, d: .32, sx: -3.75 + i * 2.5, sz: -3.2, reach: 1.15 }));
  ACCESSORIES.forEach((k, i) => { const side = i < 4 ? -1 : 1, z = -2.35 + (i % 4) * 1.45; list.push({ type: "display", k, x: side * 6.35, z, w: .42, d: .5, sx: side * 5.55, sz: z, reach: 1.05 }); });
  list.push({ type: "sew", x: -2.35, z: 3.35, w: .8, d: .4, sx: -2.35, sz: 2.65, reach: 1.25 });
  list.push({ type: "dye", x: 2.35, z: 3.3, r: .72, sx: 2.35, sz: 2.35, reach: 1.45 });
  list.push({ type: "model", slot: 0, x: -2.55, z: -.35, r: .92, sx: -2.55, sz: -.35, reach: 1.85 });
  list.push({ type: "model", slot: 1, x: 2.55, z: -.35, r: .92, sx: 2.55, sz: -.35, reach: 1.85 });
  list.push({ type: "table", x: 0, z: .55, w: .95, d: .48, sx: 0, sz: .55, reach: 1.55 });
  return list.map((s, id) => ({ id, ...s }));
})();
const at = (type, key) => STATIONS.find((s) => s.type === type && (key === undefined || s.k === key || s.slot === key));
export const SPOTS = [-.58, 0, .58]; // Three places on the styling table.
const PIECE_AT = Object.fromEntries([...BASES.map((k) => [k, at("rack", k)]), ...ACCESSORIES.map((k) => [k, at("display", k)])]);

function mixSeed(a) {
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}
function mulberry(seed) {
  let a = seed >>> 0;
  return () => mixSeed(a = (a + 0x6D2B79F5) | 0);
}
const hash = (a, b, c) => mixSeed((Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 17, 0xC2B2AE35) ^ Math.imul(c + 101, 0x27D4EB2F)) + 0x6D2B79F5) / 4294967296;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/** The follow-spot drifts across each walker's half of the runway, -1 to 1. */
export function spotlight(tick, slot, round) {
  const p = 420 + round * 30, t = ((tick + slot * 150) % p) / p;
  return (t < .5 ? t * 4 - 1 : 3 - t * 4) * .8;
}

function writeCues(random, level) {
  const cues = [], gap = level.gap * BEAT;
  let last = -1;
  for (let t = 5 * BEAT; t <= FINALE_AT - 3 * BEAT; t += gap) {
    // Directions teach the rhythm. Signature poses and twirls punctuate it.
    let kind = cues.length % 3 === 2 ? 4 + random() % 2 : random() % 4;
    if (kind === last) kind = kind < 4 ? (kind + 1) % 4 : 9 - kind;
    cues.push({ t, kind }); last = kind;
  }
  cues.push({ t: FINALE_AT, kind: CUE.finale });
  return cues;
}

export function createSimulation({ seed = 1, difficulty = "standard", coopMode = "solo", subMode = "coop", finish = () => {}, sound = () => {} } = {}) {
  if (!Object.hasOwn(LEVELS, difficulty)) difficulty = "standard";
  const level = LEVELS[difficulty], versus = subMode === "versus";
  // Keep first-use pathfinding out of an active tick, including peer dropouts.
  if (fields.size < STATIONS.length + 2) {
    for (const o of STATIONS) field(o.id, o.sx, o.sz);
    field(-1, -1.2, 2.3); field(-2, 1.2, 2.3);
  }
  const s = {}, events = [];
  const emit = (t, data) => events.push({ t, ...data });

  const stylist = (slot) => ({
    slot, x: slot ? 1.1 : -1.1, z: 1.9, vx: 0, vz: 0, fx: 0, fz: -1, item: null, focus: -1,
    sew: 0, dip: 0, dash: 0, cool: 0, since: 0, a: false, b: false, ai: false,
    score: 0, stars: 0, prestige: 0, lane: 0, dir: -1, hype: 20, combo: 0, best: 0, points: 0, hits: [], perfects: 0, pose: -1, poseAt: -999, spot: 0,
  });

  function reset() {
    const random = mulberry(seed), order = THEMES.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = random() % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    events.length = 0;
    Object.assign(s, {
      tick: 0, seed: seed >>> 0, versus, difficulty, round: 0, themes: order.slice(0, ROUNDS), phase: "intro", t: 0, ended: false, winner: null,
      players: [stylist(0), stylist(1)], looks: [emptyLook(), emptyLook()], table: [null, null, null], flights: [],
      cues: Array.from({ length: ROUNDS }, () => writeCues(random, level)), window: [level.perfect, level.great, level.ok], gold: level.gold, skill: level.skill,
      harmony: false, harmonies: 0, early: 0, sync: 0, team: 0, results: [], score: 0,
    });
  }

  const theme = () => THEMES[s.themes[s.round]];
  const credit = (p, n) => { p.score += n; s.score = versus ? s.players[0].score : s.players[0].score + s.players[1].score + s.team; };

  function toTable(item) {
    const free = s.table.indexOf(null);
    if (free < 0) return false;
    s.table[free] = item; return true;
  }

  // ---- backstage -----------------------------------------------------------
  function move(p, x, y) {
    let l = Math.sqrt(x * x + y * y); if (l > 1) { x /= l; y /= l; } else if (l < .2) x = y = 0;
    if (p.dash > 0) { p.dash--; p.vx = p.fx * DASH; p.vz = p.fz * DASH; }
    else {
      const top = p.sew > 0 || p.dip > 0 ? 0 : p.item ? SPEED * .94 : SPEED;
      p.vx += (x * top - p.vx) * .24; p.vz += (-y * top - p.vz) * .24;
      if (l >= .2 && top) { const n = Math.sqrt(x * x + y * y); p.fx = x / n; p.fz = -y / n; }
    }
    p.x += p.vx / 60; p.z += p.vz / 60;
    p.x = clamp(p.x, -ROOM.x + PLAYER_R, ROOM.x - PLAYER_R); p.z = clamp(p.z, -ROOM.z + PLAYER_R, ROOM.z - PLAYER_R);
    for (const o of STATIONS) {
      if (o.r) {
        const dx = p.x - o.x, dz = p.z - o.z, need = o.r + PLAYER_R, d = Math.sqrt(dx * dx + dz * dz);
        if (d < need && d > 1e-6) { p.x = o.x + dx / d * need; p.z = o.z + dz / d * need; }
      } else {
        const nx = clamp(p.x, o.x - o.w, o.x + o.w), nz = clamp(p.z, o.z - o.d, o.z + o.d), dx = p.x - nx, dz = p.z - nz, d = Math.sqrt(dx * dx + dz * dz);
        if (d >= PLAYER_R) continue;
        if (d > 1e-6) { p.x = nx + dx / d * PLAYER_R; p.z = nz + dz / d * PLAYER_R; }
        else p.z = p.z > o.z ? o.z + o.d + PLAYER_R : o.z - o.d - PLAYER_R;
      }
    }
  }
  function part() { // Stylists slide around each other.
    const [a, b] = s.players, dx = b.x - a.x, dz = b.z - a.z, d = Math.sqrt(dx * dx + dz * dz), need = PLAYER_R * 2;
    if (d >= need) return;
    const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, k = (need - d) / 2;
    a.x -= nx * k; a.z -= nz * k; b.x += nx * k; b.z += nz * k;
  }
  function focus(p) {
    let best = -1, low = 1;
    for (const o of STATIONS) {
      if (o.type === "model" && versus && o.slot !== p.slot) continue;
      const dx = o.sx - p.x, dz = o.sz - p.z, d = Math.sqrt(dx * dx + dz * dz), ahead = d > .01 ? (dx * p.fx + dz * p.fz) / d : 0, v = d / o.reach - ahead * .12;
      if (d < o.reach && v < low) { low = v; best = o.id; }
    }
    p.focus = best;
  }
  const spotNear = (p, taken) => { // Closest table place that is taken, or free.
    let best = -1, low = 9;
    SPOTS.forEach((x, i) => { const d = (p.x - x) * (p.x - x); if (!!s.table[i] === taken && d < low) { low = d; best = i; } });
    return best;
  };
  function dress(p, m) {
    const look = s.looks[m], item = p.item;
    if (item) {
      const slot = PIECES[item.k].slot;
      if (slot === "base") { p.item = look.base; look.base = item; } else { look[slot] = item.k; p.item = null; }
      emit("dress", { slot: p.slot, model: m, k: item.k }); sound("land");
    } else if (look.base) { p.item = look.base; look.base = null; emit("undress", { slot: p.slot, model: m, k: p.item.k }); sound("coin"); }
    else {
      const slot = SLOTS.findLast((n) => look[n]); if (!slot) return;
      p.item = { k: look[slot], q: 0, d: -1 }; look[slot] = null; emit("undress", { slot: p.slot, model: m, k: p.item.k }); sound("coin");
    }
    judgeHarmony();
  }
  function judgeHarmony() {
    const now = !versus && duoHarmony(s.looks[0], s.looks[1], theme());
    if (now && !s.harmony) { emit("harmony", {}); sound("win"); }
    s.harmony = now;
  }
  function use(p) {
    const o = STATIONS[p.focus]; if (!o) return;
    if (o.type === "rack" || o.type === "display") {
      if (p.item?.k === o.k) { p.item = null; emit("return", { slot: p.slot, k: o.k }); }
      else { p.item = { k: o.k, q: 0, d: -1 }; emit("pick", { slot: p.slot, k: o.k }); }
      sound("coin");
    } else if (o.type === "model") dress(p, o.slot);
    else if (o.type === "table") {
      const spot = spotNear(p, !p.item);
      if (spot >= 0) { const was = s.table[spot]; s.table[spot] = p.item; p.item = was; emit(was ? "pick" : "place", { slot: p.slot, k: (was ?? s.table[spot]).k }); }
      else if (p.item) { const i = spotNear(p, true), was = s.table[i]; s.table[i] = p.item; p.item = was; emit("place", { slot: p.slot, k: s.table[i].k }); }
      sound("coin");
    }
  }
  const isBase = (p) => p.item && PIECES[p.item.k].slot === "base";
  function craft(p, action, alt, pressed, altPressed) {
    const o = STATIONS[p.focus];
    if (p.sew > 0) {
      const held = action || alt; if (held) p.sew++;
      const v = p.sew / SEW;
      if (!held || v >= 1) {
        const q = v >= 1 ? 1 : v >= level.gold[0] && v <= level.gold[1] ? 2 : v >= .45 ? 1 : 0;
        if (q > p.item.q) p.item.q = q;
        emit("stitch", { slot: p.slot, q }); sound(q === 2 ? "win" : q ? "chime" : "hit"); p.sew = 0; p.since = 0; p.cool = 10;
      }
      return true;
    }
    if (p.dip > 0) { p.dip--; return true; }
    if (!(pressed || altPressed) || !isBase(p)) return false;
    if (o?.type === "sew" && !p.cool) { if (p.item.q < 2) { p.sew = 1; emit("sew", { slot: p.slot }); } return true; }
    if (o?.type === "dye") { p.item.d = (p.item.d + 1) % DYES.length; p.dip = DYE_WAIT; p.since = 0; emit("dye", { slot: p.slot, d: p.item.d }); sound("jump"); return true; }
    return false;
  }
  function toss(p) {
    const q = s.players[1 - p.slot];
    if (!versus && p.item && !q.item && !s.flights.some((f) => f.to === q.slot)) {
      s.flights.push({ item: p.item, from: p.slot, to: q.slot, x: p.x, z: p.z, t: 0 }); emit("toss", { slot: p.slot, k: p.item.k }); p.item = null; sound("jump");
    } else if (!p.cool) { p.dash = DASH_TICKS; p.cool = 55; emit("dash", { slot: p.slot }); sound("jump"); }
  }
  const score = {};
  function atelier(inputs) {
    for (let i = 0; i < 2; i++) {
      const p = s.players[i], n = inputs[i]; p.since++; if (p.cool > 0) p.cool--;
      move(p, n.x, n.y); focus(p);
      if (craft(p, n.action, n.alt, n.pressed, n.altPressed)) continue;
      if (n.pressed) { p.since = 0; use(p); } else if (n.altPressed) { p.since = 0; toss(p); }
    }
    part();
    for (const f of s.flights) if (++f.t >= FLIGHT) {
      const q = s.players[f.to];
      if (!q.item) { q.item = f.item; q.since = 0; emit("catch", { slot: q.slot, k: f.item.k }); sound("coin"); }
      else { const kept = toTable(f.item); emit(kept ? "place" : "return", { slot: q.slot, k: f.item.k }); }
    }
    for (let i = s.flights.length - 1; i >= 0; i--) if (s.flights[i].t >= FLIGHT) s.flights.splice(i, 1);
    const left = LENGTH.atelier - s.t;
    if (left === 600 || left === 180 || left === 120 || left === 60) { emit("hurry", { left: left / 60 }); sound("chime"); }
    // Two finished looks lift the curtain early and bank the time.
    if (left > 90 && scoreLook(s.looks[0], theme(), score).total >= 98 && scoreLook(s.looks[1], theme(), score).total >= 98 && (versus || s.harmony)) {
      const secs = (left - left % 60) / 60; s.early += secs;
      if (versus) for (const p of s.players) credit(p, secs * 15); else { s.team += secs * 30; credit(s.players[0], 0); }
      s.t = LENGTH.atelier; emit("early", { secs }); sound("win");
    }
  }

  // ---- catwalk -------------------------------------------------------------
  function strike(p, kind) {
    const list = s.cues[s.round], [perfect, great, ok] = s.window;
    p.pose = kind; p.poseAt = s.t;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], off = s.t - c.t, d = off < 0 ? -off : off;
      if (d > ok || p.hits[i] !== undefined) continue;
      // Stray directions are steering. A wrong button near its beat is a fluff.
      if (c.kind === kind || (c.kind === CUE.finale && kind >= 4)) { land(p, i, c, d <= perfect ? 3 : d <= great ? 2 : 1); return; }
      if (kind >= 4 && d <= great) { land(p, i, c, 0); return; }
    }
    if (kind >= 4) { p.points += 5; p.hype = clamp(p.hype + .6, 0, 100); emit("freestyle", { slot: p.slot, kind }); }
  }
  const posePoints = [0, 40, 70, 100];
  function land(p, i, c, grade) {
    const last = c.kind === CUE.finale; p.hits[i] = grade;
    if (!grade) { p.combo = 0; p.hype = clamp(p.hype - 5, 0, 100); emit("miss", { slot: p.slot, cue: i }); sound("hit"); return; }
    p.combo++; if (p.combo > p.best) p.best = p.combo; if (grade === 3) p.perfects++;
    p.points += (posePoints[grade] + (p.combo > 8 ? 8 : p.combo) * 5) * (last ? 3 : 1);
    p.hype = clamp(p.hype + grade * 3 * (last ? 2 : 1), 0, 100);
    emit("hit", { slot: p.slot, cue: i, kind: c.kind, grade }); sound(grade === 3 ? "win" : "coin");
    const mate = s.players[1 - p.slot].hits[i];
    if (!versus && grade >= 2 && mate >= 2) { s.sync++; s.team += last ? 300 : 50; credit(p, 0); for (const q of s.players) q.hype = clamp(q.hype + (last ? 10 : 3), 0, 100); emit("sync", { cue: i, last }); sound("chime"); }
  }
  function catwalk(inputs) {
    const list = s.cues[s.round], late = s.window[2];
    for (let i = 0; i < 2; i++) {
      const p = s.players[i], n = inputs[i], ax = n.x < 0 ? -n.x : n.x, ay = n.y < 0 ? -n.y : n.y;
      const dir = ax < .5 && ay < .5 ? -1 : ax > ay ? (n.x < 0 ? 0 : 1) : n.y > 0 ? 2 : 3;
      p.lane = clamp(p.lane + (ax > .2 ? n.x : 0) / 42, -1, 1);
      if (s.t < FINALE_AT + late) {
        if (dir >= 0 && dir !== p.dir) strike(p, dir);
        if (n.pressed) strike(p, CUE.pose); if (n.altPressed) strike(p, CUE.twirl);
      }
      p.dir = dir;
      const gap = p.lane - spotlight(s.t, i, s.round); p.spot = gap < .34 && gap > -.34 ? 1 : 0;
      if (p.spot) p.hype = clamp(p.hype + .018, 0, 100); else p.hype = clamp(p.hype - .006, 0, 100);
      for (let c = 0; c < list.length; c++) if (p.hits[c] === undefined && s.t > list[c].t + late) land(p, c, list[c], 0);
    }
  }

  function judge() {
    const th = theme(), full = s.cues[s.round].length;
    const cards = s.players.map((p, i) => {
      const look = scoreLook(s.looks[i], th), shine = p.prestige ? 3 : 0, landed = p.hits.reduce((n, g) => n + (g ?? 0), 0) / (full * 3) * 100;
      const style = Math.min(100, look.total + shine), show = p.hype * .4 + landed * .6;
      const fit = versus ? (look.silhouette + look.dye + look.accessories) / 84 * 72 + Math.min(p.best, 8) * 3.5 : (look.silhouette + look.dye + look.accessories) / 84 * 72 + (s.harmony ? 28 : 0);
      const stars = [style, show, fit].map(starsFor), sum = stars[0] + stars[1] + stars[2];
      const points = look.total * 8 + p.points + sum * 40; p.stars += sum; credit(p, points);
      const unlocked = sum >= 12; if (unlocked) p.prestige++;
      return { look, stars, sum, points, hype: (p.hype + .5) | 0, best: p.best, perfects: p.perfects, prestige: unlocked ? th.prestige : null };
    });
    if (s.harmony) { s.harmonies++; s.team += 400; credit(s.players[0], 0); }
    s.results.push({ theme: th.id, harmony: s.harmony, cards });
    emit("judges", { cards, harmony: s.harmony }); sound("win");
  }

  function enter(phase) {
    s.phase = phase; s.t = 0; emit("phase", { phase, round: s.round });
    if (phase === "intro") {
      s.looks = [emptyLook(), emptyLook()]; s.table = [null, null, null]; s.flights = []; s.harmony = false;
      for (const p of s.players) Object.assign(p, { x: p.slot ? 1.1 : -1.1, z: 1.9, vx: 0, vz: 0, fx: 0, fz: -1, item: null, focus: -1, since: 0, cool: 0 });
    }
    if (phase === "change") for (const p of s.players) Object.assign(p, { sew: 0, dip: 0, dash: 0, item: null, vx: 0, vz: 0 });
    if (phase === "catwalk") s.players.forEach((p, i) => Object.assign(p, { lane: 0, dir: -1, combo: 0, best: 0, points: 0, perfects: 0, hits: [], pose: -1, poseAt: -999, spot: 0, hype: 20 + scoreLook(s.looks[i], theme()).total * .2 }));
    if (phase === "judging") judge();
    if (phase === "atelier" || phase === "catwalk") sound("boost");
  }

  function end() {
    s.ended = true; const [a, b] = s.players, cards = s.results.flatMap((r) => r.cards), stars = cards.reduce((n, c) => n + c.sum, 0);
    if (versus) {
      s.winner = a.score === b.score ? null : a.score > b.score ? 0 : 1; emit("end", { winner: s.winner }); sound(s.winner === 1 && coopMode === "solo" ? "lose" : "win");
      finish({ score: s.score, title: s.winner === null ? "Shared spotlight" : s.winner === 0 ? "Stylist one takes the show" : "Stylist two takes the show", detail: `${a.stars} stars to ${b.stars}. ${a.score.toLocaleString("en-US")} against ${b.score.toLocaleString("en-US")} points.`, winner: s.winner, scores: [a.score, b.score] });
    } else {
      const share = stars / (ROUNDS * 30); emit("end", { winner: null }); sound("win");
      finish({ score: s.score, title: share >= .95 ? "Standing ovation" : share >= .8 ? "Front-row favourites" : share >= .6 ? "A stylish debut" : "The show went on", detail: `${stars} of ${ROUNDS * 30} stars, ${s.harmonies} Duo Harmony, ${s.sync} synced poses.`, winner: null, scores: [a.score, b.score] });
    }
  }

  const bots = [{}, {}];
  const none = { x: 0, y: 0, action: false, alt: false, pressed: false, altPressed: false };
  /** A missing stylist, in solo play or after a peer drops, is played by the co-stylist. */
  function resolve(p, input, solo) {
    p.ai = !input || solo;
    let n = input ?? none;
    if (p.ai) {
      n = botPolicy(s, level.skill, p.slot, bots[p.slot]);
      n.pressed = n.action && !p.a; n.altPressed = n.alt && !p.b;
    }
    // Sparse replay input (including an idle {}) has neutral axes.
    if (n.x == null || n.y == null) n = { ...none, ...n };
    p.a = !!n.action; p.b = !!n.alt;
    return n;
  }
  const inputs = [null, null];
  function update(dt, p1, p2) {
    if (s.ended) return;
    events.length = 0;
    inputs[0] = resolve(s.players[0], p1, false); inputs[1] = resolve(s.players[1], p2, coopMode === "solo" && !p2);
    if (s.phase === "atelier") atelier(inputs); else if (s.phase === "catwalk") catwalk(inputs);
    s.tick++; s.t++;
    if (s.t < LENGTH[s.phase]) return;
    if (s.phase === "judging" && ++s.round === ROUNDS) { s.round--; s.phase = "ended"; end(); return; }
    enter(NEXT[s.phase]);
  }

  function status() {
    const [p] = s.players, th = theme(), left = Math.ceil(Math.max(0, LENGTH[s.phase] - s.t) / 60), round = `${s.round + 1}/${ROUNDS}`;
    const before = { intro: 0, atelier: LENGTH.intro, change: LENGTH.intro + LENGTH.atelier, catwalk: LENGTH.intro + LENGTH.atelier + LENGTH.change, judging: ROUND_TICKS - LENGTH.judging, ended: ROUND_TICKS }[s.phase];
    const hint = s.phase === "atelier" ? (s.t < 420 ? th.line : left <= 10 ? "Ten seconds to curtain" : undefined) : s.phase === "catwalk" && s.t < 150 ? "Match each pose as it reaches the ring" : undefined;
    return {
      score: s.score, primary: s.phase === "catwalk" || s.phase === "judging" ? `${(p.hype + .5) | 0}%` : `${scoreLook(s.looks[0], th).total}/100`,
      secondary: `${round} ${th.name}`, progress: s.ended ? 1 : (s.round * ROUND_TICKS + before + Math.min(s.t, LENGTH[s.phase] ?? 0)) / SHOW_TICKS, ...(hint ? { hint } : {}),
    };
  }
  reset();
  return { reset, update, status, inspect: () => s, state: s, events, theme };
}

// ---- co-stylist -------------------------------------------------------------
const goodBase = (look, th, skill) => look.base && th.bases.includes(look.base.k) && th.dyes.includes(look.base.d) && look.base.q > (skill > .3 ? 0 : -1);
// Integer flow fields over a coarse floor grid, one per destination, shared by every show.
const CELL = .3, GW = 43, GH = 28, STEPS = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
const cx = (i) => (i - (GW - 1) / 2) * CELL, cz = (j) => (j - (GH - 1) / 2) * CELL;
const cell = (v, n) => clamp(Math.round(v / CELL + (n - 1) / 2), 0, n - 1);
const open = (x, z, pad) => {
  if (x < -ROOM.x + pad || x > ROOM.x - pad || z < -ROOM.z + pad || z > ROOM.z - pad) return false;
  return STATIONS.every((o) => {
    if (o.r) { const dx = x - o.x, dz = z - o.z; return dx * dx + dz * dz > (o.r + pad) * (o.r + pad); }
    const dx = x - clamp(x, o.x - o.w, o.x + o.w), dz = z - clamp(z, o.z - o.d, o.z + o.d); return dx * dx + dz * dz > pad * pad;
  });
};
let floor = null;
const fields = new Map();
function field(key, tx, tz) {
  if (fields.has(key)) return fields.get(key);
  floor ??= Array.from({ length: GW * GH }, (_, n) => open(cx(n % GW), cz((n / GW) | 0), PLAYER_R + .04));
  const cost = new Int32Array(GW * GH).fill(1e6); let edge = [];
  // Every open cell close enough to use the station is a goal.
  floor.forEach((free, n) => { const dx = cx(n % GW) - tx, dz = cz((n / GW) | 0) - tz, d = Math.sqrt(dx * dx + dz * dz); if (free && d < 2.2) { cost[n] = (d * 40) | 0; edge.push(n); } });
  while (edge.length) {
    const next = [];
    for (const n of edge) for (const [dx, dz, c] of STEPS) {
      const i = n % GW + dx, j = ((n / GW) | 0) + dz, m = j * GW + i;
      if (i < 0 || j < 0 || i >= GW || j >= GH || !floor[m] || (dx && dz && !(floor[n + dx] && floor[n + dz * GW]))) continue;
      if (cost[n] + c < cost[m]) { cost[m] = cost[n] + c; next.push(m); }
    }
    edge = next;
  }
  fields.set(key, cost); return cost;
}
/** Walks downhill on the flow field as an 8-way stick. Two stylists meeting both keep right. */
function walk(p, mate, tx, tz, key, out) {
  const cost = field(key, tx, tz), i = cell(p.x, GW), j = cell(p.z, GH);
  let best = cost[j * GW + i], found = false;
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
    const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= GW || v >= GH) continue;
    if (!floor[((j + v) >> 1) * GW + ((i + u) >> 1)]) continue;
    const c = cost[v * GW + u]; if (c < best) { best = c; tx = cx(u); tz = cz(v); found = true; }
  }
  let dx = tx - p.x, dz = tz - p.z;
  if (!found && dx * dx + dz * dz < .04) return out;
  const mx = mate.x - p.x, mz = mate.z - p.z, near = Math.sqrt(mx * mx + mz * mz);
  if (near < 1 && mx * dx + mz * dz > 0) { const x = dx; dx = dx * .5 - dz; dz = dz * .5 + x; }
  const ax = dx < 0 ? -dx : dx, az = dz < 0 ? -dz : dz;
  out.x = az > ax * 2.414 ? 0 : dx > 0 ? 1 : -1;
  out.y = ax > az * 2.414 ? 0 : dz > 0 ? -1 : 1;
  return out;
}

const SEWING = at("sew"), DYE = at("dye"), TABLE = at("table"), MODELS = [at("model", 0), at("model", 1)];
const ORDERS = [["back", "feet", "head", "neck"], ["neck", "head", "feet", "back"]];
const FAR = { x: 99, z: 99 };
function go(p, mate, o, alt, out) {
  if (p.focus !== o.id) return walk(p, mate, o.sx, o.sz, o.id, out);
  out.action = !alt && !p.a; out.alt = alt && !p.b;
  return out;
}
/** Plays either seat from the public state alone. The simulation reuses one pad per bot. */
export function botPolicy(s, skill = .6, slot = 0, out = {}) {
  const p = s.players[slot], mate = s.players[1 - slot], th = THEMES[s.themes[s.round]];
  out.x = out.y = 0; out.action = out.alt = false;
  if (s.phase === "catwalk") {
    const list = s.cues[s.round], steer = spotlight(s.t, slot, s.round) - p.lane;
    let i = 0;
    while (i < list.length && p.hits[i] !== undefined) i++;
    const c = list[i];
    if (c) {
      const h = hash(s.seed + s.round * 97, i, slot), fluff = hash(s.seed + s.round * 31, i, slot + 7) > .80 + skill * .2;
      const off = (h - .5) * 2 * (2 + (1 - skill) * 16) + (fluff ? 40 : 0), wait = c.t + off - s.t;
      if (wait <= 16) {
        if (wait > 0) return out;
        if (c.kind < 4) {
          if (p.dir === c.kind) return out;
          out.x = c.kind === 0 ? -1 : c.kind === 1 ? 1 : 0;
          out.y = c.kind === 2 ? 1 : c.kind === 3 ? -1 : 0;
        } else {
          out.action = c.kind !== CUE.twirl && !p.a;
          out.alt = c.kind === CUE.twirl && !p.b;
        }
        return out;
      }
    }
    out.x = steer > .16 ? 1 : steer < -.16 ? -1 : 0;
    return out;
  }
  if (s.phase !== "atelier") return out;
  if (p.sew > 0) {
    const aim = skill > .45 ? (s.gold[0] + s.gold[1]) / 2 : .58;
    out.alt = p.sew < aim * SEW; return out;
  }
  if (p.dip > 0 || p.since < 100 * (1 - skill) + 5) return out;
  const looks = s.looks;
  if (p.item) {
    const kind = PIECES[p.item.k].slot;
    if (kind === "base" && th.bases.includes(p.item.k)) {
      const m = !s.versus && goodBase(looks[slot], th, skill) && !goodBase(looks[1-slot], th, skill) ? 1-slot : slot;
      const dye = !s.versus && looks[1-m].base?.d === th.dyes[m] ? th.dyes[(m + 1) % 3] : th.dyes[m];
      if (p.item.q < (skill > .45 ? 2 : 1) && !(p.item.q === 1 && LENGTH.atelier - s.t < 600)) return go(p, mate, SEWING, true, out);
      if (p.item.d !== dye) return go(p, mate, DYE, true, out);
      if (!goodBase(looks[m], th, skill)) return go(p, mate, MODELS[m], false, out);
    } else if (th.wants[kind] === p.item.k) {
      if (looks[slot][kind] !== p.item.k) return go(p, mate, MODELS[slot], false, out);
      if (!s.versus && looks[1-slot][kind] !== p.item.k) return go(p, mate, MODELS[1-slot], false, out);
    }
    return go(p, mate, PIECE_AT[p.item.k], false, out);
  }
  for (const f of s.flights) if (f.to === slot) return out;
  for (let i = 0; i < (s.versus ? 1 : 2); i++) {
    const m = i ? 1-slot : slot, carried = i && mate.item ? PIECES[mate.item.k].slot : null;
    if (!goodBase(looks[m], th, skill) && carried !== "base" && !(i && s.t < 1500)) {
      if (looks[m].base) return go(p, mate, MODELS[m], false, out);
      if (!s.versus) for (const t of s.table) if (t && th.bases.includes(t.k)) return go(p, mate, TABLE, false, out);
      return go(p, mate, PIECE_AT[th.bases[m === 0 || s.versus ? 0 : 1]], false, out);
    }
    if (i && s.t < 1100) continue;
    for (let j = 0; j < (skill < .25 ? 3 : 4); j++) {
      const n = ORDERS[m][j];
      if (looks[m][n] !== th.wants[n] && carried !== n) return go(p, mate, PIECE_AT[th.wants[n]], false, out);
    }
  }
  const x = slot ? 1.2 : -1.2, dx = x - p.x, dz = 2.3 - p.z;
  return dx * dx + dz * dz < .3 ? out : walk(p, FAR, x, 2.3, slot ? -2 : -1, out);
}
