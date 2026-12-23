// Original silhouettes, on a common baseline for the switcher and kill feed.
const guns = {
  bx14:"M1 10h16l4-3h8l1-4h9l2 4h12v2h21V6h3v5h12v-1h6v6h-6v-1H74v2H51l-5 2 3 10-10 2-3-12h-6l-4 10-6-2 3-10H16L3 23H1Z",
  koi9:"M5 12h19l6-5h10V4h6v3h23v4h9v5h-9v3H53l3 10-8 1-3-11h-8l-4 10-7-2 2-10H10l-5 7H2V12Zm7 2v1h13v-1Z",
  breach12:"M1 13h19l9-3h48V7h3v3h15v4H66v1h20v3H67v2H46v-3h-8l-2 4h-8l-1-3-8 1-16 7H1Z",
  longbow:"M0 13h23l5-3h5V8h-7V3h7l3 1h12l7-2v7l-7-1h-6v2h18v2h29v-1h7v5h-7v-1H63l7 12h-3l-8-11H41l-5 4h-7l-3 9-6-2 2-10-8 1-12 6H0Z",
  m9:"M25 7h3V4h4v2h30V4h3v2h3v9H50l-3 6h-8l-3 10H22l5-15-4-2Zm16 9-1 3h6l1-3Z",
  vectors:"M10 9h17l3-3h8V3h8v3h18v4h8v5h-9v3h-6l-3 13h-9l2-7-7-6h-6l-3 11-7-1 3-14H14l-5 8H6V9Z",
  sunbird:"M1 13h14l8-4h18V6h3v3h17l5 3h10V7h3v5h12v4H62v2H45q1 7 8 10l-4 4q-10-3-12-14h-8l-4 11-6-2 3-10-8 2-13 7Z",
  tern:"M7 9h26l4-6h21l5 6h9v3h15v4H69l-6 8H45l-2 5h-7l3-12h-9l-1 12h-9l2-12h-7l-6 5H7Zm32 0h19l-3-3H41Zm8 8-1 4h14l3-4Z",
  osprey:"M1 10h19l5-3h23v2h23V6h3v5h18V9h4v7H69v2H46v12H35V18h-6l-3 10-7-1 3-10H12L1 23Z",
  wasp:"M3 10h22V6h36V4h4v7h12v5H65v3H52v12h-8V19H33l-3 11-8-2 3-13H7v8H3Z",
  nightjar:"M4 10h20l4-3h6V3h10v4h16v3h4V8h27v10H64v-2h-5v3H47l3 10-9 2-3-12h-7l-3 10-7-2 3-11H14L4 22Z",
  gale12:"M2 11h16l7-3h17v2h43V7h3v3h6v4H71v1h19v3H67v2H48v-2h-5l3 10-9 2-3-12h-7l-4 10-6-2 2-10H14L2 23Z",
  scout:"M1 13h18l7-3h8V8h-6V4h6v1h9l5-2v5h-9v2h12v2h44v3H63l-4 2H40v6h-7v-6h-6l-2 5h-7l2-5-19 8Z",
  heron:"M1 10h21l5-3h5V5h-5V2h7v1h12V1h7v5h-8v2h19v3h24V9h7v7H66v2H45l1 11h-9l-2-11h-7l-3 10-7-2 2-8-19 7Zm5 3v7l12-5v-2Z",
  magnum:"M18 6h7V3h4v2h38V2h4v3h4v10H53l-4 6H37l-3 10H17l5-15-4-2Zm21 9-1 4h9l2-4Z",
  frag:"M42 3h13l7 9-3 2-6-8h-2v3a11 11 0 1 1-9 0Z",
  melee:"M6 18h25v-6h4v3l54-5-13 9-41 3v4h-4v-5H6Z",
};
export const gunIcon = id => `<svg aria-hidden="true" viewBox="0 0 96 32"><path fill="currentColor" fill-rule="evenodd" d="${guns[id] || guns.melee}"/></svg>`;
const lines = {
  play:"M6 3 20 12 6 21Z", loadout:"M2 7h20v13H2zM8 7V4h8v3M2 12h20M7 11v4m10-4v4",
  settings:"M3 6h4m5 0h9M3 12h11m5 0h2M3 18h6m5 0h7M8 4h3v4H8zM15 10h3v4h-3zM10 16h3v4h-3z",
  career:"M5 3h14v7l-7 5-7-5zM9 4v7m6-7v7M8 21l4-3 4 3",
  uav:"M12 12 21 3M7 7a7 7 0 1 0 10 10M9 10a4 4 0 1 0 5 5M4 4a11 11 0 1 0 16 16",
  overclock:"M14 2 4 14h7l-1 8L21 9h-8Z", orbital:"M12 2v6m0 8v6M2 12h6m8 0h6M5 12a7 7 0 1 1 14 0 7 7 0 1 1-14 0",
  frag:"M8 7V3h8l5 7M13 3v4M4 14a7 7 0 1 1 14 0 7 7 0 1 1-14 0M5 14h12M11 8v12",
  copy:"M8 8h12v13H8zM4 17V3h12", arrow:"M4 12h16m-7-7 7 7-7 7",
  ally:"M12 5v14M5 12h14", back:"M20 12H4m7-7-7 7 7 7",
};
export const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="${lines[key] || ''}"/></svg>`;
export const flag = '<svg aria-hidden="true" viewBox="0 0 36 18"><path d="M0 0h36v18H0z" fill="#080808"/><path fill="#fff" d="M0 6h36v6H0z"/><path fill="#00965a" d="M0 12h36v6H0z"/><path fill="#ef3340" d="M0 0v18L13 9z"/></svg>';
export function emblem(rank) {
  const leaf = '<path d="M30 57Q6 49 9 18Q13 43 30 57M10 29Q1 21 5 12Q12 17 10 29M11 33Q11 22 21 20Q20 27 11 33M14 43Q2 39 1 30Q10 32 14 43M17 45Q13 38 20 31Q23 39 17 45M25 55Q12 55 7 47Q17 46 25 55"/>';
  const bars = Array.from({length:Math.min(5,1 + Math.floor(rank / 11))},(_,i)=>`<path d="M22 ${44-i*5}l10-6 10 6v4l-10-6-10 6Z"/>`).join("");
  return `<svg aria-hidden="true" viewBox="0 0 64 64" fill="currentColor">${leaf}<g transform="translate(64) scale(-1 1)">${leaf}</g>${bars}<path d="M32 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/></svg>`;
}
// Medals share the emblem's block outline. The middle says what was earned.
const round = x => `<path d="M${x - 4} 44V28q0-7 4-11 4 4 4 11v16Zm0 2.500h8V49h-8Z"/>`;
const honours = {
  head: '<path fill-rule="evenodd" d="M32 15q13 0 13 13v6l-4 4v8H23v-8l-4-4v-6q0-13 13-13Zm-8 14v6h6v-3Zm16 0-6 3v3h6Zm-8 9-2.5 4h5Z"/>',
  double: round(26.5) + round(37.5), triple: round(21) + round(32) + round(43), quad: round(16.5) + round(26.8) + round(37.2) + round(47.5),
  rampage: '<path d="M34 12q2 9 8 15 5 6 3 14-2 8-13 9-11-1-13-9-1-7 4-12 0 5 3 6-2-13 8-23Zm-1 21q-6 6-4 10 1 3 3 3 5-1 4-6-1-3-3-7Z" fill-rule="evenodd"/>',
  first: '<path d="m32 14 5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z"/>',
};
/** kind: head, double, triple, quad, rampage, first or a streak id. */
export const medal = kind => `<svg aria-hidden="true" viewBox="0 0 64 64"><path class="plate" d="M32 2 58 17V47L32 62 6 47V17Z"/><path class="rim" fill="none" stroke="currentColor" stroke-width="2.5" d="M32 6 54.5 19V45L32 58 9.5 45V19Z"/><g fill="currentColor">${honours[kind] ?? `<path transform="translate(15.5 15.5) scale(1.375)" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="${lines[kind] ?? lines.career}"/>`}</g></svg>`;
// Compact offline postcard of each arena.
export function postcard(id) {
  const scene = id === 'testsite' ? '<path fill="#c98e61" d="M0 86V44l50-5 17-27h60l12 36 122 5 15-28h43l19 30 62-9v40Z"/><path fill="#197478" d="M253 45h91v55h-91z"/><path fill="#203743" d="M239 46l19-13h81l17 13zm24 8h15v16h-15zm42 0h28v16h-28zm-40 26h49v20h-49z"/><path fill="#c44d31" d="M0 54h105v82H0z"/><path fill="#433d40" d="M0 40h95l16 16H0z"/><path fill="#ffc347" d="M131 72h104v38H131z"/><path fill="#233342" d="M135 78h18v15h-18zm22 0h15v15h-15zm19 0h15v15h-15zm19 0h15v15h-15zm19 0h17v15h-17z"/><circle cx="149" cy="110" r="9"/><circle cx="217" cy="110" r="9"/>' :
    '<path fill="#486474" d="M0 84V30h65v40h8V8h48v60h90V43h52v27h28V17h40v48h36V33h33v51Z"/><path fill="#cd573c" d="M0 55h113v66H0zm291 13h109v32H291z"/><path fill="#17363c" d="M250 81h101v45H250z"/>';
  return `<svg aria-hidden="true" viewBox="0 0 400 140" preserveAspectRatio="xMidYMid slice"><path fill="#94cbd1" d="M0 0h400v140H0z"/><circle fill="#fff3c0" cx="206" cy="42" r="32"/><path fill="#716962" d="M0 80h400v60H0z"/><path fill="#f2dbc2" d="M192 82h4l-66 58h-12zm22 0h4l66 58h-12z"/>${scene}</svg>`;
}
