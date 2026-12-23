// How every gun is held, mounted and moved. One table feeds the first-person
// view, the operators and the Gunsmith, so a new gun needs data and no code.
// Gun space: origin at the firing hand, muzzle toward -z, metres.
//   hold     grip family: rifle, smg, bullpup, pump, bolt, pistol
//   action   what moves: auto bolt, pump, bolt handle, slide
//   hip      first-person hip position; kick [back, climb, roll]
//   sockets  muzzle, optic, iron (eye point), under, eject, laser, left, mag
//   flash    muzzle flash size; blocks/pivot/coat are the offline box model
const BLOCKS = {
  bx14: { body: [[0, .075, .02, .05, .075, .24], [0, .075, -.27, .044, .05, .3], [0, .0745, -.5, .016, .016, .22], [0, .05, .17, .036, .07, .14], [0, -.03, .01, .03, .1, .042]], mag: [[0, -.075, 0, .022, .16, .062]], bolt: [[0, 0, -.06, .03, .012, .1]], irons: [[0, .118, -.006, .01, .03, .01]] },
  koi9: { body: [[0, .09, .12, .056, .12, .44], [0, .11, -.16, .022, .022, .11], [0, -.03, .01, .03, .12, .05]], mag: [[0, -.06, 0, .036, .16, .08]], bolt: [[-.03, 0, 0, .02, .01, .03]], irons: [[0, .205, .127, .02, .03, .01], [0, .205, -.12, .008, .03, .01]] },
  breach12: { body: [[0, .07, 0, .04, .07, .22], [0, .085, -.42, .022, .022, .66], [0, .01, .2, .034, .08, .2]], bolt: [[0, .013, 0, .036, .042, .2]], irons: [[0, .112, -.74, .008, .02, .008]] },
  longbow: { body: [[0, .08, .05, .044, .09, .5], [0, .097, -.55, .02, .02, .5], [0, -.02, .01, .03, .09, .044]], mag: [[0, -.03, 0, .02, .08, .12]], bolt: [[.04, 0, 0, .05, .012, .012]], native: [[0, .1852, -.08, .044, .044, .34]], irons: [] },
  m9: { body: [[0, 0, -.05, .026, .03, .16], [0, -.05, .015, .03, .1, .046]], slide: [[0, .024, -.06, .028, .03, .16]], mag: [[0, -.02, .02, .02, .1, .036]] },
  vectors: { body: [[0, .06, -.02, .036, .07, .24], [0, .053, -.16, .018, .018, .05], [0, -.04, 0, .03, .11, .044]], mag: [[0, -.11, 0, .014, .15, .034]], bolt: [[0, 0, 0, .012, .01, .018]], irons: [[0, .098, .087, .016, .018, .008], [0, .098, -.118, .008, .018, .008]] },
};
const PIVOT = { bx14: { bolt: [0, .097, .008], mag: [0, .055, -.132] }, koi9: { bolt: [0, .123, .012], mag: [0, .008, .218] }, breach12: { bolt: [0, .045, -.32] }, longbow: { bolt: [0, .084, -.082], mag: [0, .061, -.146] }, m9: { mag: [0, -.032, -.012] }, vectors: { bolt: [0, .092, -.058], mag: [0, -.001, -.006] } };
const base = { flash: 1, blocks: null };
export const ARMS = {
  bx14: { hold: "rifle", action: "auto", hip: [.115, -.158, -.30], kick: [.026, .030, .5], coat: 0xb08a5a, sockets: { muzzle: [0, .0745, -.61], optic: [0, .1065, -.067], iron: [-.0005, .1295, .003], under: [0, .0425, -.287], eject: [.026, .075, -.117], laser: [.031, .074, -.342], left: [0, .043, -.287], mag: [0, -.055, -.147] } },
  koi9: { hold: "bullpup", action: "auto", hip: [.115, -.19, -.40], kick: [.016, .020, .6], coat: 0xd8d2c4, sockets: { muzzle: [0, .1095, -.2185], optic: [0, .191, -.0519], iron: [0, .219, .1274], under: [0, .047, -.1254], eject: [.0213, .1009, .1882], laser: [.0252, .1137, -.0911], left: [0, .0274, -.096], mag: [0, -.1, .198] } },
  breach12: { hold: "pump", action: "pump", hip: [.12, -.15, -.29], kick: [.085, .17, .5], flash: 1.5, relief: .20, coat: 0x7a4526, sockets: { muzzle: [0, .0851, -.7542], optic: [0, .1097, -.0834], iron: [0, .1341, -.0275], under: [0, .0292, -.3199], eject: [.024, .0748, -.1393], laser: [.021, .0576, -.4833], left: [0, .0327, -.3242], mag: [0, .0361, -.1221] } },
  longbow: { hold: "bolt", action: "bolt", hip: [.125, -.17, -.30], kick: [.10, .15, .35], flash: 1.5, coat: 0x5d726c, sockets: { muzzle: [0, .0967, -.798], optic: [0, .1241, -.1107], iron: [0, .1555, -.0233], native: [0, .1852, .0944], under: [0, .028, -.3495], eject: [.0256, .0839, -.1223], laser: [.0233, .0606, -.3786], left: [0, .0303, -.2912], mag: [0, -.0093, -.1456] } },
  m9: { hold: "pistol", action: "slide", hip: [.10, -.125, -.40], kick: [.030, .11, .5], flash: .75, relief: .44, coat: 0x8b877c, sockets: { muzzle: [0, .0228, -.1986], optic: [0, .0398, -.0438], iron: [0, .0408, .0007], under: [0, -.0212, -.0915], eject: [.012, .0371, -.065], laser: [0, 0, -.1074], left: [-.004, -.0583, .0198], mag: [0, -.106, .0092] } },
  vectors: { hold: "pistol", action: "auto", foregrip: true, hip: [.105, -.15, -.38], kick: [.018, .035, .7], flash: .75, relief: .30, coat: 0x17807f, sockets: { muzzle: [0, .0527, -.1837], optic: [0, .0942, .0234], iron: [0, .1059, .0877], under: [0, .0164, -.0965], eject: [.0181, .072, -.0146], laser: [.0193, .0339, -.0907], left: [0, .0135, -.1024], mag: [0, -.1357, -.0058] } },
};
// Until a gun has its own model it borrows a relative's.
const like = (id, over) => ({ ...ARMS[id], like: id, ...over });
Object.assign(ARMS, {
  sunbird: like("bx14", { coat: 0x7a4526, kick: [.034, .042, .6] }), tern: like("bx14", { coat: 0x55624a }), osprey: like("bx14", { coat: 0x3d4a40, kick: [.045, .055, .5] }),
  wasp: like("vectors", { hold: "smg", coat: 0x4a4038, relief: .22 }), nightjar: like("bx14", { hold: "smg", coat: 0x2b2f36, kick: [.018, .02, .5], flash: 0 }), gale12: like("breach12", { action: "auto", coat: 0x2f3a36, kick: [.06, .11, .6] }),
  scout: like("longbow", { coat: 0x7a4f2b, kick: [.07, .10, .4] }), heron: like("longbow", { action: "auto", coat: 0x8a5a34, kick: [.055, .075, .4], flash: 1.2 }), magnum: like("m9", { coat: 0xb8bcc0, kick: [.055, .20, .5], flash: 1.25 }),
});
for (const id in ARMS) { const src = ARMS[id].like ?? id; ARMS[id] = { ...base, blocks: BLOCKS[src], pivot: PIVOT[src] ?? {}, ...ARMS[id] }; }
export const armOf = id => ARMS[id] ?? ARMS.bx14;
export const isPistol = id => armOf(id).hold === "pistol";
