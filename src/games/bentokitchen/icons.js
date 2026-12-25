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
function dumpling(c, tone, edge) {
  shape(c, tone, (k) => {
    k.moveTo(-14, 7);
    k.quadraticCurveTo(-10, -11, 0, -11);
    k.quadraticCurveTo(10, -11, 14, 7);
    k.quadraticCurveTo(0, 12, -14, 7);
  });
  for (const x of [-7, 0, 7]) stroke(c, edge, 2, (k) => (k.moveTo(x, 1), k.lineTo(x * 0.5, -7)));
}
function cup(c, tone, tea) {
  shape(c, tone, (k) => {
    k.moveTo(-11, -4);
    k.quadraticCurveTo(-10, 12, -4, 12);
    k.lineTo(4, 12);
    k.quadraticCurveTo(10, 12, 11, -4);
  });
  shape(c, tea, oval(0, -4, 11, 4.4));
}
function star(k) {
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      r = i % 2 ? 6 : 13.5;
    k[i ? "lineTo" : "moveTo"](Math.sin(a) * r, 1 - Math.cos(a) * r);
  }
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
  ebi(c) {
    shape(c, "#8a2f33", oval(0, 6, 15, 7));
    mini(c, "rice", -7, 0, 0.5);
    mini(c, "tempura", 4, -2, 0.74);
  },
  shiso(c) {
    for (const [x, turn, tone] of [[-5, -0.5, "#8c4fa3"], [5, 0.5, "#8c4fa3"], [0, 0, green]]) {
      c.save();
      c.translate(x, 2);
      c.rotate(turn);
      shape(c, tone, (k) => {
        k.moveTo(0, -14);
        k.bezierCurveTo(9, -8, 8, 5, 0, 10);
        k.bezierCurveTo(-8, 5, -9, -8, 0, -14);
      });
      stroke(c, "#ffffff80", 1.4, (k) => (k.moveTo(0, -9), k.lineTo(0, 7)));
      c.restore();
    }
  },
  scallion(c) {
    for (const x of [-6, 0, 6]) {
      stroke(c, ink, 6.6, (k) => (k.moveTo(x * 0.5, 11), k.lineTo(x * 1.5, -11)));
      stroke(c, "#6cc644", 3.2, (k) => (k.moveTo(x * 0.5, 11), k.lineTo(x * 1.5, -11)));
      stroke(c, cream, 3.2, (k) => (k.moveTo(x * 0.5, 11), k.lineTo(x * 0.72, 4)));
    }
    shape(c, gold, pill(-7, 2, 14, 4.6, 2), 1.6);
  },
  leaf(c) {
    for (const [turn, tone] of [[-0.7, "#3a9e48"], [0.7, "#7fd158"]]) {
      c.save();
      c.rotate(turn);
      shape(c, tone, (k) => {
        k.moveTo(0, -14);
        k.quadraticCurveTo(10, -2, 0, 11);
        k.quadraticCurveTo(-10, -2, 0, -14);
      });
      stroke(c, "#1f6b36", 1.5, (k) => (k.moveTo(0, -8), k.lineTo(0, 10)));
      c.restore();
    }
  },
  yuzu(c) {
    shape(c, "#ffc21c", oval(0, 2, 11.5, 10.5));
    stroke(c, "#fff2a8", 2.4, (k) => k.arc(-1, 1, 7, 3.3, 4.6));
    shape(c, green, oval(5, -10, 6, 3, -0.4), 1.8);
  },
  mochi(c) {
    for (const [x, y, tone] of [[-6, 4, "#ffc4d6"], [6, 4, "#b9e08c"], [0, -4, "#fffaf0"]]) shape(c, tone, oval(x, y, 7.6, 6.4));
  },
  dumpling: (c) => dumpling(c, cream, "#d9c39a"),
  potsticker: (c) => dumpling(c, "#ffd27a", "#c8741f"),
  seared(c) {
    shape(c, "#e0642c", pill(-13, -8, 26, 17, 6));
    for (const x of [-6, 1, 8]) stroke(c, "#6b2a16", 2.6, (k) => (k.moveTo(x - 3, 6), k.lineTo(x + 2, -5)));
  },
  matcha: (c) => cup(c, "#3a3150", "#8ccb42"),
  tea(c) {
    cup(c, cream, "#ffb52b");
    for (const x of [-4, 4]) stroke(c, "#d6a24a", 2, (k) => (k.moveTo(x, -9), k.quadraticCurveTo(x + 3, -12, x, -15)));
  },
  maki(c) {
    for (const [x, y, tone] of [[-7, 4, coral], [7, 4, "#8c4fa3"], [0, -6, "#7fd158"]]) {
      shape(c, nori, oval(x, y, 7.8, 7.8));
      shape(c, cream, oval(x, y, 5.4, 5.4), 0);
      shape(c, tone, oval(x, y, 2.6, 2.6), 0);
    }
  },
  gyoza(c) {
    shape(c, "#2f7fa3", oval(0, 6, 15, 7));
    for (const x of [-7, 0, 7]) {
      shape(c, "#ffd27a", (k) => {
        k.moveTo(x - 6, 5);
        k.quadraticCurveTo(x, -11, x + 6, 5);
        k.quadraticCurveTo(x, 9, x - 6, 5);
      });
    }
    for (const x of [-7, 0, 7]) shape(c, "#54b948", oval(x, -4, 1.7, 1.7), 0);
  },
  grill(c) {
    shape(c, "#3c4a5e", pill(-15, 1, 30, 11, 4));
    mini(c, "seared", -2, -1, 0.82);
    shape(c, "#ffd445", oval(8, -5, 5.6, 5.6));
    shape(c, "#fff3b0", oval(8, -5, 2.8, 2.8), 0);
  },
  parfait(c) {
    shape(c, "#dff6f2", (k) => {
      k.moveTo(-9, -5);
      k.lineTo(9, -5);
      k.lineTo(4, 13);
      k.lineTo(-4, 13);
    });
    shape(c, "#5fae35", (k) => (k.moveTo(-6, 4), k.lineTo(6, 4), k.lineTo(4, 11), k.lineTo(-4, 11)), 0);
    shape(c, "#fffaf0", (k) => (k.moveTo(-7.4, -1), k.lineTo(7.4, -1), k.lineTo(6, 4), k.lineTo(-6, 4)), 0);
    shape(c, "#9bd957", oval(0, -6, 9.5, 5));
    shape(c, "#ffc4d6", oval(-4, -10, 4.4, 4), 1.8);
    shape(c, "#e8432f", oval(4, -11, 3.2, 3.2), 1.8);
  },
  imperial(c) {
    shape(c, "#5a1226", pill(-15, 1, 30, 12, 4));
    shape(c, gold, pill(-15, -1, 30, 4, 2), 1.6);
    mini(c, "seared", -7, -6, 0.5);
    mini(c, "tempura", 7, -6, 0.52);
  },
  brew(c) {
    shape(c, "#c98a2e", (k) => {
      k.moveTo(-9, -4);
      k.lineTo(9, -4);
      k.quadraticCurveTo(12, 12, 6, 12);
      k.lineTo(-6, 12);
      k.quadraticCurveTo(-12, 12, -9, -4);
    });
    stroke(c, ink, 2.6, (k) => k.arc(0, -4, 8.5, 3.3, 6.1));
    shape(c, "#8ccb42", oval(0, 4, 4.4, 4.4), 1.6);
  },
  drop(c) {
    shape(c, "#4cc3f7", (k) => {
      k.moveTo(0, -14);
      k.bezierCurveTo(4, -6, 10, -1, 9, 5);
      k.bezierCurveTo(8, 15, -8, 15, -9, 5);
      k.bezierCurveTo(-10, -1, -4, -6, 0, -14);
    });
    stroke(c, "#fff", 2.2, (k) => k.arc(-1, 4, 4.6, 2, 3.4));
  },
  star: (c) => shape(c, "#ffd23f", star),
  coin(c) {
    shape(c, gold, oval(0, 0, 12, 12));
    stroke(c, "#fff0b8", 2, (k) => k.arc(0, 0, 8, 2.6, 5.4));
    shape(c, "#c9781a", (k) => (k.moveTo(0, -5), k.lineTo(4, 0), k.lineTo(0, 5), k.lineTo(-4, 0)), 0);
  },
  crate(c) {
    mini(c, "shiso", 0, -4, 0.8);
    shape(c, "#c9753a", pill(-13, 1, 26, 12, 2));
    stroke(c, "#8a4b22", 2, (k) => (k.moveTo(-12, 7), k.lineTo(12, 7)));
  },
  desk(c) {
    shape(c, "#d8402f", pill(-14, -9, 28, 19, 3));
    shape(c, cream, pill(-11.5, -7.5, 11, 15, 1.5), 1.4);
    shape(c, cream, pill(0.5, -7.5, 11, 15, 1.5), 1.4);
    for (const x of [-9, 3]) for (const y of [-3, 1]) stroke(c, "#c5a67c", 1.6, (k) => (k.moveTo(x, y), k.lineTo(x + 6, y)));
  },
  bed(c) {
    mini(c, "shiso", 0, -5, 0.72);
    shape(c, "#5b3324", pill(-13, 0, 26, 6, 2));
    shape(c, "#d98546", pill(-14, 4, 28, 9, 2));
  },
  wing2(c) {
    shape(c, "#e39f56", (k) => (k.moveTo(-15, 11), k.lineTo(-9, 0), k.lineTo(9, 0), k.lineTo(15, 11)));
    stroke(c, ink, 2, (k) => (k.moveTo(-13, -9), k.quadraticCurveTo(0, -3, 13, -9)));
    for (const x of [-8, 0, 8]) shape(c, "#ff7049", oval(x, -5 + Math.abs(x) * -0.12, 3, 3.6), 1.6);
    mini(c, "garnish", 0, 4, 0.5);
  },
  wing3(c) {
    for (const x of [-9, 9]) shape(c, "#e8432f", pill(x - 2.4, -8, 4.8, 21, 1.5), 1.8);
    shape(c, "#e8432f", pill(-12, -5, 24, 4, 1), 1.8);
    shape(c, "#5a1226", (k) => (k.moveTo(-16, -13), k.quadraticCurveTo(0, -7, 16, -13), k.lineTo(14, -6), k.lineTo(-14, -6)), 1.8);
    shape(c, gold, oval(0, 4, 4, 4.6), 1.8);
  },
  cooker(c) {
    shape(c, cream, pill(-13, -5, 26, 17, 7));
    shape(c, "#e8432f", pill(-13, -5, 26, 4, 2), 1.6);
    shape(c, cream, (k) => (k.moveTo(-11, -6), k.quadraticCurveTo(0, -17, 11, -6)));
    shape(c, "#36d7b4", pill(-4, 3, 8, 5, 2), 1.6);
  },
  turbo(c) {
    shape(c, "#ffcf80", pill(-14, 4, 28, 8, 3));
    c.save();
    c.translate(-2, -3);
    c.scale(0.8, 0.8);
    draw.board(c);
    c.restore();
    for (const y of [-8, -3]) stroke(c, gold, 2.4, (k) => (k.moveTo(-14, y), k.lineTo(-8, y)));
  },
  burner(c) {
    mini(c, "wok", -7, 0, 0.72);
    mini(c, "wok", 7, 0, 0.72);
    stroke(c, ink, 3, (k) => (k.moveTo(-14, 11), k.lineTo(14, 11)));
  },
  heater(c) {
    mini(c, "pass", 0, 5, 0.8);
    shape(c, "#e38a45", pill(-13, -14, 26, 5, 2));
    for (const x of [-7, 0, 7]) stroke(c, "#ff7049", 2.2, (k) => (k.moveTo(x, -7), k.lineTo(x, -3)));
  },
  brewer: (c) => draw.brew(c),
  // The four daily events.
  lantern(c) {
    stroke(c, ink, 2.4, (k) => (k.moveTo(0, -15), k.lineTo(0, -11)));
    shape(c, "#ff7a3a", oval(0, 0, 11, 10));
    for (const w of [4, 8]) stroke(c, "#c93a22", 1.6, oval(0, 0, w, 10));
    shape(c, gold, pill(-6, -12, 12, 4, 1.5), 1.8);
    shape(c, gold, pill(-6, 8, 12, 4, 1.5), 1.8);
    shape(c, "#fff0b0", oval(0, 0, 3.4, 4.4), 0);
  },
  bloom(c) {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047;
      shape(c, "#ffd23f", oval(7.6 * Math.sin(a), 7.6 * Math.cos(a), 4.4, 5.4, -a));
    }
    shape(c, "#ff9b3d", oval(0, 0, 5.4, 5.4));
    for (const [x, y] of [[-13, -12], [13, -11], [13, 12]]) shape(c, "#fff0a8", oval(x, y, 1.7, 1.7), 0);
  },
  rush(c) {
    for (const [y, x] of [[-7, -15], [0, -12], [7, -15]]) stroke(c, gold, 2.6, (k) => (k.moveTo(x, y), k.lineTo(x + 7, y)));
    shape(c, cream, (k) => (k.moveTo(-5, -2), k.lineTo(13, -2), k.quadraticCurveTo(12, 11, 7, 11), k.lineTo(1, 11), k.quadraticCurveTo(-4, 11, -5, -2)));
    shape(c, "#d8402f", pill(-6, -4, 20, 4, 2), 1.8);
    for (const x of [1, 7]) stroke(c, "#ff7049", 2.4, (k) => (k.moveTo(x, -7), k.quadraticCurveTo(x + 3, -10, x, -14)));
  },
  critic(c) {
    shape(c, cream, oval(0, 5, 9.4, 9.4));
    shape(c, "#ffc21f", (k) => (k.moveTo(-14, -2), k.bezierCurveTo(-15, -14, 12, -17, 14, -4), k.quadraticCurveTo(0, -7, -14, -2)));
    stroke(c, cream, 2.4, (k) => (k.moveTo(8, -9), k.quadraticCurveTo(12, -13, 11, -15)));
    shape(c, ink, oval(-3.6, 5, 1.5, 2), 0);
    stroke(c, "#d99a1c", 2, oval(4, 5, 3.8, 3.8));
    shape(c, ink, oval(4, 5, 1.5, 2), 0);
    stroke(c, ink, 1.8, (k) => k.arc(0, 8.4, 2.6, 0.4, 2.7));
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
function mini(c, key, x, y, size = 0.56) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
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

// The four chefs, for story cards. Same hats, hair and accents as the 3D rigs.
const faces = {
  momo: ["#ff6b4a", "#4a2530", "#f7c9a4"],
  yuzu: ["#2ec4b6", "#2d5247", "#f3bf97"],
  kuma: ["#f4a261", "#5a3423", "#d99a6c"],
  hana: ["#e76f9a", "#2f2540", "#f9d0b4"],
};
export function portrait(c, who, x, y, size) {
  const [accent, hair, skin] = faces[who] ?? faces.momo;
  c.save();
  c.translate(x, y);
  c.scale(size / 64, size / 64);
  c.lineJoin = c.lineCap = "round";
  shape(c, accent, (k) => (k.moveTo(-23, 32), k.quadraticCurveTo(-20, 17, 0, 17), k.quadraticCurveTo(20, 17, 23, 32)));
  shape(c, hair, oval(0, 4, 20, 18));
  shape(c, skin, oval(0, 7, 16.5, 15));
  shape(c, hair, (k) => (k.moveTo(-17, 2), k.quadraticCurveTo(-8, -12, 17, 1), k.quadraticCurveTo(2, -3, -4, 0), k.quadraticCurveTo(-10, 0, -17, 2)), 0);
  for (const i of [-1, 1]) {
    shape(c, ink, oval(i * 6.5, 8, 2.1, 3), 0);
    shape(c, "#fff", oval(i * 6.5 + 0.8, 7, 0.8, 0.9), 0);
    shape(c, "#ff8f7a88", oval(i * 11, 13, 3, 2), 0);
    if (who === "yuzu") stroke(c, "#1f8f85", 1.8, (k) => k.arc(i * 6.5, 8, 5, 0, Math.PI * 2));
  }
  stroke(c, ink, 2, (k) => k.arc(0, 12.5, 3.4, 0.3, 2.84));
  shape(c, "#fffaf0", (k) => {
    k.moveTo(-15, -6);
    k.bezierCurveTo(-30, -14, -20, -32, -8, -26);
    k.bezierCurveTo(-4, -34, 8, -34, 10, -26);
    k.bezierCurveTo(24, -31, 28, -12, 15, -6);
    k.quadraticCurveTo(0, -11, -15, -6);
  });
  shape(c, accent, (k) => (k.moveTo(-15.5, -4), k.quadraticCurveTo(0, -10, 15.5, -4), k.lineTo(15, -9), k.quadraticCurveTo(0, -14.5, -15, -9)), 1.8);
  if (who === "momo" || who === "hana") for (let i = 0; i < 5; i++) shape(c, who === "momo" ? "#e8432f" : "#ff9bbb", oval(13 + 3.4 * Math.sin(i * 1.26), -5 + 3.4 * Math.cos(i * 1.26), 2.6, 2.6), 0);
  if (who === "momo" || who === "hana") shape(c, gold, oval(13, -5, 1.9, 1.9), 0);
  c.restore();
}
