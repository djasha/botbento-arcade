import { DRIFT_READY } from "./handling.js";
import { SNAP_TICKS } from "./sim.js";

const ivory = "#fff8df",
  teal = "#6cffe7",
  gold = "#ffdb57",
  navy = "#0c152b",
  red = "#ff7850";

function shape(ctx, colour, path) {
  ctx.fillStyle = colour;
  ctx.fill(new Path2D(path));
}

function number(ctx, str, x, y, size, fill, limit) {
  ctx.font = "italic 1000 " + size + "px Manrope, Arial, sans-serif";
  ctx.lineWidth = 7;
  ctx.lineJoin = "round";
  ctx.strokeStyle = navy;
  ctx.strokeText(str, x, y, limit);
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y, limit);
}

export function telemetry(gauge, c, tick, beforeLights, split) {
  const speed = beforeLights || c.finishAt ? 0 : Math.round(c.speed * 3.6);
  const fuel = Math.floor(c.charge),
    drift = Math.floor(c.drift * 20);
  const hot = c.drift >= DRIFT_READY;
  const snap = hot && tick <= c.snapUntil;
  const label = c.finishAt
    ? "FINISH"
    : c.stun > 0
      ? "HIT"
      : hot
        ? "RELEASE"
        : c.drift > 0
          ? "DRIFT"
          : c.boost > 0
            ? "TURBO"
            : c.draft
              ? "DRAFT"
              : fuel >= 30
                ? "READY"
                : "CHARGE";
  const tint = c.stun > 0 ? red : hot ? gold : fuel >= 30 ? teal : "#ffc458";
  const ticks = snap ? Math.ceil(((c.snapUntil - tick) * 10) / SNAP_TICKS) : 0;
  gauge.refresh([label, speed, drift, fuel, c.place, c.lap, ticks, split].join("-"), (ctx) => {
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, 410, 142);
    bg.addColorStop(0, "#202d45f0");
    bg.addColorStop(1, "#0a1429e6");
    shape(ctx, bg, "M30 46H531L501 172Q500 178 492 178H7L30 46Z");
    shape(ctx, "#495268", "M29 43H532L531 47H29Z");
    shape(ctx, tint, "M6 178H17L42 46H30Z");
    shape(ctx, "#11192f", "M28 178H174L207 46H55Z");
    ctx.textAlign = "right";
    number(ctx, String(speed), 180, 128, 100, ivory, 150);
    ctx.font = "italic 900 29px Manrope,Arial";
    ctx.fillStyle = "#c1d9e8";
    ctx.fillText("KM/H", 163, 164);
    ctx.font = "italic 900 37px Manrope,Arial";
    ctx.textAlign = "left";
    ctx.fillStyle = tint;
    ctx.fillText(label, 215, 97, 173);
    ctx.textAlign = "right";
    ctx.font = "italic 850 35px Manrope,Arial";
    ctx.fillStyle = ivory;
    ctx.fillText(fuel + "%", 497, 97);
    // Each group of three is a complete paid boost.
    ctx.save();
    ctx.transform(1, 0, -0.224, 1, 212, 111);
    for (let i = 0; i < 10; i++) {
      const left = i * 28.5 + Math.floor(i / 3) * 3;
      ctx.fillStyle = "#425064";
      ctx.fillRect(left, 0, 24, 29);
      ctx.fillStyle = tint;
      const fraction = Math.min(1, Math.max(0, c.charge / 10 - i));
      if (fraction) ctx.fillRect(left, 0, 24 * fraction, 29);
    }
    ctx.restore();
    if (drift) {
      ctx.fillStyle = "#485168";
      ctx.fillRect(204, 150, 277, 9);
      ctx.fillStyle = snap ? gold : hot ? ivory : "#65ebff";
      ctx.fillRect(204, 150, 277 * (snap ? ticks / 10 : c.drift), 9);
      if (!hot) ctx.fillRect(409, 145, 5, 19);
    } else {
      shape(ctx, tint, "M203 151H273L271 156H201Z");
      shape(ctx, "#57637b", "M279 151H486L484 156H277Z");
    }
    if (split) {
      shape(ctx, navy, "M142 0H540L528 45H132Z");
      shape(ctx, c.slot === 0 ? red : teal, "M139 0H228L216 45H129Z");
      ctx.textAlign = "center";
      ctx.fillStyle = navy;
      ctx.font = "italic 1000 36px Manrope,Arial";
      ctx.fillText("P" + (c.slot + 1), 178, 36);
      ctx.fillStyle = ivory;
      ctx.fillText(c.place + "/6", 289, 35);
      ctx.fillStyle = gold;
      ctx.fillText("LAP " + c.lap + "/3", 435, 35, 162);
    }
    ctx.restore();
  });
}

export function lights(plate, t, c, auto) {
  const step = Math.ceil(-t / 48);
  const ready = c.launch > 0 && c.launch <= 48;
  const title =
    t >= 0
      ? ready
        ? "QUICK START"
        : "GO!"
      : step === 1
        ? ready
          ? "HOLD GAS"
          : "GAS NOW"
        : auto
          ? "GAS ON 1"
          : "WAIT FOR 1";
  plate.refresh(Math.max(0, step) + "-" + title, (ctx) => {
    ctx.save();
    shape(ctx, "#0c142aeb", "M22 18H438L419 110H3Z");
    shape(ctx, t >= 0 ? teal : gold, "M429 18H438L419 110H410Z");
    for (let i = 0; i < 3; i++) {
      const active = i < 4 - step;
      ctx.beginPath();
      ctx.arc(60 + i * 50, 64, 18, 0, Math.PI * 2);
      ctx.fillStyle = !active ? "#394459" : t >= 0 ? teal : step === 1 ? gold : red;
      ctx.fill();
      if (active) {
        ctx.fillStyle = "#fff6c688";
        ctx.beginPath();
        ctx.ellipse(55 + i * 50, 57, 7, 4, -0.54, 0, Math.PI * 2);
        ctx.fill();
      }
      if (t < 0) {
        ctx.textAlign = "center";
        ctx.fillStyle = active ? navy : ivory;
        ctx.font = "italic 1000 29px Manrope,Arial";
        ctx.fillText(String(3 - i), 60 + i * 50, 74);
      }
    }
    ctx.textAlign = "center";
    number(ctx, title, 302, 78, title === "GO!" ? 52 : 39, t >= 0 ? teal : ivory, 202);
    ctx.restore();
  });
}

// Keep time-sensitive instructions next to the car in both viewports. The
// text rail can then remain available for team position and network status.
export function raceCall(c, tick) {
  if (c.finishAt) return ["FINISHED", ivory];
  if (c.air > 0 && !c.rollAt && tick - c.hopAt <= 24) return ["TAP DRIFT  /  ROLL", gold];
  if (c.drift >= DRIFT_READY && tick <= c.snapUntil) return ["RELEASE DRIFT", gold];
  if (c.noteUntil > tick && c.note && c.note !== "Boost!" && c.note !== "Quick start") {
    if (c.note === "Tap Drift to roll") return;
    return [c.note.toUpperCase(), c.impactAt + 48 >= tick ? red : teal];
  }
  if (c.draft && c.charge >= 30 && c.boost <= 0) return ["DRAFT  /  BOOST NOW", teal];
}

export function callout(plate, call, combo) {
  const [message, tint] = call;
  plate.refresh(message + tint + combo, (ctx) => {
    ctx.save();
    const run = combo > 1;
    shape(ctx, "#111831dd", "M21 7H607L586 90H0Z");
    shape(ctx, tint, "M21 7H34L12 90H0Z");
    ctx.textAlign = "center";
    number(ctx, message, run ? 263 : 306, 65, 46, tint, run ? 423 : 524);
    if (run) {
      shape(ctx, gold, "M504 7H607L586 90H483Z");
      ctx.fillStyle = navy;
      ctx.font = "italic 1000 49px Manrope,Arial";
      ctx.fillText("×" + combo, 544, 65, 94);
    }
    ctx.restore();
  });
}
