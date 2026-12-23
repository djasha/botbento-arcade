// The Block Zero identity: a block seen from its corner whose hollow centre is
// a zero and a sight, and a stencil wordmark cut from the same angles.
const B = "M0 0H56L68 12V38L58 49L70 60V87L57 100H31V78H41L45 74V63L41 59H26V100H0ZM26 22H39L43 26V35L39 39H26Z";
const L = "M0 0H26V78H63L56 100H0Z";
const O = "M14 0H33V22H31L26 27V73L31 78H33V100H14L0 86V14ZM39 0H58L72 14V86L58 100H39V78H41L46 73V27L41 22H39Z";
const C = "M14 0H64L57 22H31L26 27V73L31 78H64L57 100H14L0 86V14Z";
const K = "M0 0H26V100H0ZM31 41L48 0H76L56 47L78 100H49L31 58Z";
const Z = "M7 0H86V21L41 78H86L79 100H0V79L45 22H0Z";
const E = "M0 0H77L70 22H26V39H68L62 60H26V78H77L70 100H0Z";
const R = "M0 0H73L86 13V47L75 58L89 100H60L46 62H31V42H56L60 38V26L56 22H26V100H0Z";
// The last letter is a zero: a bar runs through the ring and never touches it.
const N = "M14 0H80L94 14V86L80 100H14L0 86V14ZM26 27V73L31 78H63L68 73V27L63 22H31ZM33 71V62L57 29H61V38L37 71Z";
const word = letters => { let x = 0; return letters.map(([d, w]) => { const g = `<path fill-rule="evenodd" transform="translate(${x})" d="${d}"/>`; x += w + 9; return g; }).join(""); };
const block = word([[B, 70], [L, 61], [O, 72], [C, 62], [K, 78]]), zero = word([[Z, 86], [E, 76], [R, 87], [N, 94]]);
const ivory = "#fff6e6", coral = "#ff6d54", teal = "#3fe0cb";

/** The emblem in a 100 × 100 box. Pass a colour for a single-ink version. */
const mark = ink => `<path fill="${ink ?? ivory}" d="M52.6 1.5 90.7 23.5 74.7 32.7 52.6 20ZM9.3 23.5 47.4 1.5V20L25.3 32.7ZM50 28 54 39.5 63.5 36.5 60.5 46 72 50 60.5 54 63.5 63.5 54 60.5 50 72 46 60.5 36.5 63.5 39.5 54 28 50 39.5 46 36.5 36.5 46 39.5Z"/><path fill="${ink ?? coral}" d="M47.4 98.5 9.3 76.5 25.3 67.3 47.4 80ZM6.7 72V28L22.7 37.3V62.7Z"/><path fill="${ink ?? teal}" d="M93.3 28V72L77.3 62.7V37.3ZM90.7 76.5 52.6 98.5V80L74.7 67.3Z"/>`;
const svg = (box, name, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" ${name ? `role="img" aria-label="${name}"` : 'aria-hidden="true"'}>${body}</svg>`;
const type = (x, y, ink, letters) => `<g fill="${ink}" transform="translate(${x} ${y}) skewX(-9)">${letters}</g>`;
export const badge = ink => svg("0 0 100 100", "", mark(ink));
/** One line, for bars and headers. */
export const logo = (name = "Block Zero") => svg("0 0 945 116", name, `<g transform="translate(0 3) scale(1.1)">${mark()}</g>${type(148, 8, ivory, block)}${type(562, 8, coral, zero)}`);
/** Two lines beside a large emblem, for the lobby, posters and covers. */
export const crest = (name = "Block Zero") => svg("0 0 662 240", name, `<g transform="translate(-10 2) scale(2.36)">${mark()}</g>${type(278, 8, ivory, block)}${type(256, 128, coral, zero)}`);
