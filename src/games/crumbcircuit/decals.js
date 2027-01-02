// Hand-lettered badge. Outline and offset ink layers stay sharp in the
// downloadable game too, without a font request or a raster title card.
const glyphs = {
  C: [
    50,
    "M46 5 Q42 0 29 0 H19 Q0 0 0 20 V42 Q0 62 19 62 H30 Q50 62 50 44 V37 H30 V42 Q30 47 25 47 Q20 47 20 42 V20 Q20 15 25 15 Q30 15 30 20 V24 H50 V17 Q50 9 46 5Z",
  ],
  R: [
    53,
    "M1 1 H33 Q51 1 51 18 V23 Q51 33 42 36 L54 61 H32 L24 40 H20 V61 H1Z M20 15 V27 H27 Q32 27 32 21 Q32 15 27 15Z",
  ],
  U: [52, "M0 1 H20 V41 Q20 47 26 47 Q32 47 32 41 V1 H52 V42 Q52 62 33 62 H19 Q0 62 0 42Z"],
  M: [65, "M1 1 H25 L33 26 L41 1 H65 V61 H47 V33 L39 55 H27 L19 33 V61 H1Z"],
  B: [
    52,
    "M1 1 H34 Q51 1 51 16 V19 Q51 28 44 30 Q52 33 52 43 V46 Q52 61 34 61 H1 Z M20 14 V25 H27 Q32 25 32 19 Q32 14 27 14 Z M20 37 V48 H27 Q33 48 33 42 Q33 37 27 37Z",
  ],
  I: [20, "M0 1 H20 V61 H0Z"],
  T: [50, "M0 1 H50 V17 H35 V61 H15 V17 H0Z"],
};

function letters(word) {
  let x = 0,
    paths = "";
  for (const letter of word) {
    const [advance, d] = glyphs[letter];
    paths += '<path transform="translate(' + x + ' 0)" d="' + d + '"/>';
    x += advance + 3;
  }
  return paths;
}
const row = (word, x, y, width, fill) => `
  <g transform="translate(${x} ${y}) skewX(-11) scale(${width} 1)" stroke-linejoin="round" fill-rule="evenodd">
    <g fill="#111631" stroke="#111631" stroke-width="16" transform="translate(0 7)">${letters(word)}</g>
    <g fill="#e84e2a" stroke="#111631" stroke-width="13">${letters(word)}</g>
    <g fill="#e84e2a" transform="translate(0 5)">${letters(word)}</g>
    <g fill="${fill}">${letters(word)}</g>
  </g>`;

export const badge = `
<svg class="cc-mark" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 431 188">
  <defs>
    <linearGradient id="crumbGold" x2="0" y2="1">
      <stop stop-color="#fff5aa"/><stop offset=".54" stop-color="#ffd94b"/><stop offset="1" stop-color="#ffad2e"/>
    </linearGradient>
    <linearGradient id="crumbIvory" x2="0" y2="1">
      <stop stop-color="#ffffff"/><stop offset="1" stop-color="#ffe8b3"/>
    </linearGradient>
  </defs>
  <g transform="translate(4 24) rotate(-3.3)">
    <path d="M37 24H114L102 36H53L27 32ZM2 46H105L99 60L30 56Z" fill="#ff613b"/>
    <path d="M11 70L101 68L99 79Z" fill="#ffca37"/>
    <g transform="translate(334 23) skewX(-13)">
      <path d="M0 0H82V48H0Z" fill="#141933"/>
      <path d="M2 2H18V17H2ZM34 2H50V17H34ZM66 2H82V17H66ZM18 17H34V32H18ZM50 17H66V32H50ZM2 32H18V47H2ZM34 32H50V47H34ZM66 32H82V47H66Z" fill="#fff3cd"/>
    </g>
    ${row("CRUMB", 85, 9, 0.947, "url(#crumbGold)")}
    ${row("CIRCUIT", 44, 77, 1.16, "url(#crumbIvory)")}
    <path d="M374 74L378 85L392 88L378 92L374 106L370 92L357 88L370 85Z" fill="#fff5cf"/>
    <path d="M45 155L359 153L77 162Z" fill="#ff6938"/>
  </g>
</svg>`;

// Miniature helmet stickers for both player pickers. Paint and ears echo the
// 3D figures, so both seats can recognise their car on a crowded starting grid.
const ears = {
  zip: '<path fill="#fff5dd" d="M12 14Q4 -1 10 1Q15 1 17 13M21 13Q23 0 28 1Q34 2 26 15"/>',
  bolt: '<path fill="#ef7b36" d="M4 20L3 3L17 11H22L36 3L34 21"/>',
  pop: '<g fill="#182038"><circle cx="7" cy="12" r="6"/><circle cx="31" cy="12" r="6"/></g>',
  jet: '<g fill="#99de5a"><circle cx="9" cy="11" r="7"/><circle cx="29" cy="11" r="7"/></g>',
};
const shell = { zip: "#ff653e", bolt: "#18bfc7", pop: "#ffbf3e", jet: "#9b7cf3" };
const face = { zip: "#fff4dc", bolt: "#ff9946", pop: "#fff5dd", jet: "#95d652" };
function head(id) {
  return `${ears[id]}<path fill="${shell[id]}" d="M3 25V22Q3 8 19 8Q35 8 35 22V25Q35 35 19 35Q3 35 3 25Z"/>
    <path d="M17 8H21V18H17Z" fill="#fff4e0" stroke="none"/>
    <path fill="${face[id]}" d="M6 22Q7 17 19 17Q31 17 32 22V26Q31 33 19 33Q7 33 6 26Z"/>
    <g fill="#171c34" stroke="none"><ellipse cx="13" cy="24" rx="${id === "pop" ? 3.33 : 1.75}" ry="3"/>
    <ellipse cx="25" cy="24" rx="${id === "pop" ? 3.33 : 1.75}" ry="3"/><path d="M17 26H21Q19 30 17 26"/></g>
    <path d="M6 17Q9 12 13 12" stroke="white" opacity=".8" fill="none"/>`;
}
const course = {
  toast:
    '<g fill="#ee9743"><ellipse cx="19" cy="29" rx="18" ry="5" fill="#31bcc6"/><rect x="5" y="21" width="28" height="9" rx="4"/><rect x="5" y="15" width="28" height="9" rx="4"/><rect x="5" y="9" width="28" height="9" rx="4"/><ellipse cx="19" cy="11" rx="13" ry="5" fill="#ffde7a"/><path fill="#ff673e" d="M10 10Q11 2 16 4Q22 6 16 12Z"/><circle cx="23" cy="8" r="4" fill="#596bba"/></g>',
  sofa: '<rect x="5" y="7" width="28" height="23" rx="6" fill="#ef7050"/><rect x="9" y="10" width="11" height="12" rx="4" fill="#ffca52"/><path fill="#1ab2a6" d="M8 31Q2 31 2 25V18Q2 13 9 16L11 21H27L29 16Q36 13 36 18V25Q36 31 30 31Z"/>',
  bath: '<ellipse cx="19" cy="29" rx="17" ry="5" fill="#31bcc6"/><path fill="#ffc92b" d="M5 21Q9 24 13 20Q11 7 21 6Q31 7 29 17Q34 20 33 25Q31 31 20 31Q8 31 5 21Z"/><path fill="#ff7d2e" d="M28 12Q35 11 36 15Q33 18 28 17Z"/><circle cx="24" cy="12" r="1.6" fill="#171c34"/><circle cx="8" cy="9" r="4.5" fill="#d9f6ff"/><circle cx="14" cy="4" r="2.4" fill="#ffd9e6"/>',
  moon: '<g transform="rotate(-19 19 20)"><circle cx="19" cy="20" r="13" fill="#9264ff"/><ellipse cx="19" cy="20" rx="18" ry="5" fill="none" stroke="#ffcd55" stroke-width="3"/><path fill="#fff78a" d="M30 0L32 5L37 7L32 9L30 15L28 9L23 7L28 5Z"/></g>',
};
export function sticker(id) {
  if (!Object.hasOwn(ears, id) && !Object.hasOwn(course, id)) return "";
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" class="cc-sticker" viewBox="0 0 38 38" stroke="#171c34" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${course[id] || head(id)}</svg>`;
}
