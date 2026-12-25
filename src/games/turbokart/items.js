import { clamp, EDGE, wrap } from "./tracks.js";

export const RECOVERY = 75;
export const ITEMS = [
  ["Turbo Bento", "➤", "#ff7050"],
  ["Star Shield", "★", "#ffe043"],
  ["Dumpling", "●", "#ff7dbc"],
  ["Magnet", "∪", "#62e5ff"],
  ["Oil-Soy", "◆", "#bf9dff"],
  ["Team Nitro", "⚡", "#71ffae"],
];

export function boost(s, k, ticks) {
  k.boost = Math.max(k.boost, ticks);
  s.event(k, "boost");
}

export function useItem(s, k) {
  switch (k.item) {
    case 0:
      boost(s, k, 96);
      break;
    case 1:
      k.shield = 300;
      s.event(k, "shield");
      break;
    case 2:
    case 4: {
      const shell = k.item === 2;
      s.hazards.push({
        owner: k.id,
        shell,
        x: k.x,
        d: k.d + (shell ? 1 : -2),
        vx: k.steer * 0.24 || 0.075,
        ttl: shell ? 240 : 630,
      });
      s.event(k, shell ? "throw" : "drop");
      break;
    }
    case 3:
      k.magnet = 270;
      s.event(k, "magnet");
      break;
    case 5:
      boost(s, k, 110);
      if (s.coop && k.id < 2) boost(s, s.karts[1 - k.id], 110);
      break;
  }
  k.item = -1;
}

export function hazards(s) {
  const length = s.track.length;
  for (const h of s.hazards) {
    h.prevD = h.d;
    h.prevX = h.x;
    if (h.shell) {
      h.d += 1.14;
      h.x += h.vx;
      if (Math.abs(h.x) > EDGE) {
        h.vx *= -1;
        h.x = clamp(h.x, -EDGE, EDGE);
      }
    }
    for (const k of s.karts) {
      if (k.done || k.id === h.owner || (s.coop && h.owner < 2 && k.id < 2) || k.h > 1.25 || k.spin || k.grace) continue;
      const delta = wrap(k.d - h.d + length / 2, length) - length / 2;
      if (Math.abs(delta) > 1.5 || Math.abs(k.x - h.x) > 1.6) continue;
      if (k.shield) {
        k.shield = 0;
        s.event(k, "block");
      } else {
        k.spinTicks = k.spin = h.shell ? 38 : 27;
        // A moment to recover before the next hit can land.
        k.grace = k.spin + RECOVERY;
        k.speed *= 0.5;
        k.charge = k.boost = k.rocket = 0;
        s.event(k, h.shell ? "bonk" : "slip");
      }
      h.ttl = 0;
      break;
    }
    h.ttl--;
  }
  let live = 0;
  for (const h of s.hazards) if (h.ttl > 0) s.hazards[live++] = h;
  s.hazards.length = live;
}
