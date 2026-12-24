// Flat food and tool icons for tickets, trays and speech tags. Each is drawn
// in a 32-unit box around the origin with the same colors as the 3D props.
const ink = "#272035",
  cream = "#fff7e2",
  nori = "#1d4a45",
  coral = "#ff7049",
  gold = "#ffb52e",
  green = "#4fb457";

function shape(c, fill, path, width = 2.2) {
  c.beginPath();
  path(c);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (!width) return;
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke();
}
function stroke(c, color, width, path) {
  c.beginPath();
  path(c);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
const oval = (x, y, w, h, turn = 0) => (c) => c.ellipse(x, y, w, h, turn, 0, Math.PI * 2);
const pill = (x, y, w, h, r) => (c) => c.roundRect(x, y, w, h, r);

function shrimp(c, body, stripe) {
  stroke(c, ink, 11.5, (k) => k.arc(1, 3, 8.2, 2.7, 6.4));
  stroke(c, body, 7.6, (k) => k.arc(1, 3, 8.2, 2.7, 6.4));
  for (const a of [3.4, 4.2, 5, 5.7])
    stroke(c, stripe, 2, (k) => {
      k.moveTo(1 + 5 * Math.cos(a), 3 + 5 * Math.sin(a));
      k.lineTo(1 + 11.4 * Math.cos(a), 3 + 11.4 * Math.sin(a));
    });
  shape(c, "#e8432f", (k) => {
    k.moveTo(8, 4);
    k.lineTo(14, 10);
    k.lineTo(9, 13);
    k.lineTo(4, 10);
  });
}
function bowl(c, broth) {
  shape(c, "#d8402f", (k) => {
    k.moveTo(-13, -1);
    k.quadraticCurveTo(-11, 12, -5, 12);
    k.lineTo(5, 12);
    k.quadraticCurveTo(11, 12, 13, -1);
  });
  shape(c, broth, oval(0, -1, 13, 5));
}
function box(c, tone) {
  shape(c, ink, pill(-14, -8, 28, 20, 5), 0);
  shape(c, tone, pill(-12, -6, 24, 16, 3), 0);
}
const draw = {
  rice(c) {
    shape(c, cream, (k) => {
      k.moveTo(-13, 7);
      k.bezierCurveTo(-13, -14, 13, -14, 13, 7);
      k.quadraticCurveTo(0, 13, -13, 7);
    });
    for (const [x, y] of [[-5, -2], [1, -5], [5, 1], [-1, 3]]) stroke(c, "#e4d3b0", 1.8, (k) => (k.moveTo(x - 1, y), k.lineTo(x + 1.6, y - 1)));
  },
  nori(c) {
    shape(c, "#133432", pill(-8, -11, 19, 19, 3));
    shape(c, nori, pill(-12, -7, 19, 19, 3));
    stroke(c, "#4d8a6c", 1.6, (k) => (k.moveTo(-7, 8), k.lineTo(3, -3)));
  },
  fish(c) {
    shape(c, coral, (k) => {
      k.moveTo(-13, 3);
      k.quadraticCurveTo(-4, -13, 13, -7);
      k.quadraticCurveTo(12, 9, -8, 11);
    });
    for (const x of [-5, 1, 7]) stroke(c, "#ffd6ae", 2, (k) => (k.moveTo(x - 1, 8), k.quadraticCurveTo(x + 1, 0, x + 4, -6)));
  },
  salmon(c) {
    for (const x of [5, -1, -7])
      shape(c, coral, (k) => {
        k.moveTo(x - 6, 9);
        k.quadraticCurveTo(x - 4, -10, x + 6, -9);
        k.quadraticCurveTo(x + 9, 3, x + 2, 10);
      });
    stroke(c, "#ffd6ae", 2, (k) => (k.moveTo(-8, 6), k.quadraticCurveTo(-6, -2, -3, -5)));
  },
  shrimp: (c) => shrimp(c, "#ff9d86", "#ef5a45"),
  peeled: (c) => shrimp(c, "#ffd9c6", "#ff9a80"),
  tempura: (c) => shrimp(c, gold, "#d9851a"),
  noodles(c) {
    for (const [w, tone] of [[6, ink], [3, "#ffd14d"]])
      for (const y of [-7, 0, 7])
        stroke(c, tone, w, (k) => (k.moveTo(-12, y), k.bezierCurveTo(-5, y - 6, 3, y + 6, 12, y)));
  },
  stock: (c) => bowl(c, "#f3e0b8"),
  broth(c) {
    bowl(c, "#e08a3c");
    for (const x of [-4, 4]) stroke(c, cream, 2.2, (k) => (k.moveTo(x, -7), k.quadraticCurveTo(x + 3, -10, x, -14)));
  },
  egg(c) {
    shape(c, cream, (k) => {
      k.moveTo(-12, 2);
      k.bezierCurveTo(-14, -9, -3, -13, 3, -10);
      k.bezierCurveTo(13, -9, 15, 4, 8, 9);
      k.bezierCurveTo(0, 14, -11, 11, -12, 2);
    });
    shape(c, "#ffa21c", oval(0.5, 0, 5, 5), 0);
  },
  garnish(c) {
    for (const [turn, tone] of [[-0.75, "#9bd24d"], [0.75, "#9bd24d"], [0, green]]) {
      c.save();
      c.rotate(turn);
      shape(c, tone, oval(0, -4, 4.6, 9.5));
      c.restore();
    }
  },
  onigiri(c) {
    shape(c, cream, (k) => {
      k.moveTo(0, -13);
      k.quadraticCurveTo(5, -13, 13, 5);
      k.quadraticCurveTo(14, 11, 8, 11);
      k.lineTo(-8, 11);
      k.quadraticCurveTo(-14, 11, -13, 5);
      k.quadraticCurveTo(-5, -13, 0, -13);
    });
    shape(c, nori, pill(-5, 1, 10, 10, 1.5), 0);
  },
  ramen(c) {
    bowl(c, "#e08a3c");
    c.save();
    c.translate(-4, -4);
    c.scale(0.5, 0.45);
    draw.egg(c);
    c.restore();
    stroke(c, "#ffd14d", 2.4, (k) => (k.moveTo(2, -2), k.quadraticCurveTo(6, -6, 10, -2)));
  },
  sashimi(c) {
    box(c, "#d8402f");
    mini(c, "salmon", -5, 1);
    mini(c, "garnish", 6, 4);
  },
  golden(c) {
    box(c, gold);
    mini(c, "salmon", -6, 1);
    mini(c, "tempura", 6, 1);
  },
  board(c) {
    c.rotate(0.75);
    shape(c, "#e2f1f5", (k) => {
      k.moveTo(-4, -14);
      k.lineTo(4, -14);
      k.lineTo(4, 3);
      k.lineTo(-4, 3);
    });
    shape(c, "#9d4625", pill(-2.6, 3, 5.6, 12, 2.4));
  },
  wok(c) {
    shape(c, "#ff6a2b", (k) => {
      k.moveTo(0, -14);
      k.bezierCurveTo(4, -7, 11, -4, 10, 4);
      k.bezierCurveTo(9, 15, -9, 15, -10, 4);
      k.bezierCurveTo(-10, -1, -6, -3, -5, -7);
      k.bezierCurveTo(-3, -6, -1, -8, 0, -14);
    });
    shape(c, "#ffd23f", oval(0, 7, 4.4, 5.2), 0);
  },
  pot(c) {
    shape(c, "#a9c3cd", pill(-11, -4, 22, 15, 4));
    stroke(c, ink, 2.6, (k) => (k.moveTo(-14, -4), k.lineTo(14, -4)));
    for (const x of [-4, 4]) stroke(c, ink, 2, (k) => (k.moveTo(x, -8), k.quadraticCurveTo(x + 3, -11, x, -14)));
  },
  pass(c) {
    shape(c, gold, (k) => {
      k.moveTo(-12, 7);
      k.bezierCurveTo(-11, -11, 11, -11, 12, 7);
    });
    shape(c, cream, oval(0, -8, 2.6, 2.6));
    stroke(c, ink, 3, (k) => (k.moveTo(-14, 10), k.lineTo(14, 10)));
  },
};
function mini(c, key, x, y) {
  c.save();
  c.translate(x, y);
  c.scale(0.56, 0.56);
  draw[key](c);
  c.restore();
}
export const icons = Object.keys(draw);
export function icon(c, key, x, y, size, alpha = 1) {
  if (!draw[key]) return;
  c.save();
  c.translate(x, y);
  c.scale(size / 32, size / 32);
  c.lineJoin = c.lineCap = "round";
  c.globalAlpha *= alpha;
  draw[key](c);
  c.restore();
}
