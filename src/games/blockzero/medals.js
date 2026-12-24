// Match-only medals never enter the career achievement ID namespace.
export function createMedals(earn) {
  let last=-Infinity, chain=0;
  return function event(e,me,team,seconds) {
    if (e.type==="squadWipe" && e.team===team) return earn("SQUAD WIPE",e.points);
    if (e.type==="resurgenceDisabled" && e.survived) return earn("RESURGENCE SURVIVOR");
    if (e.type!=="kill") return;
    if (e.target===me) { last=-Infinity; chain=0; }
    if (e.self || e.id!==me) return;
    chain=seconds-last<=4.5 ? chain+1 : 1;
    last=seconds;
    if (e.first) earn("FIRST BLOOD");
    if (e.head) earn("HEADSHOT");
    if (chain===2) earn("DOUBLE KILL");
    if (chain===3) earn("TRIPLE KILL");
    if (chain===4) earn("MEGA KILL");
    if (e.streak===5) earn("BLOODTHIRSTY (5 STREAK)");
    if (e.long || e.far>35) earn("LONGSHOT");
    if (e.slide) earn("SLIDE KILL");
  };
}

// One visible card and one completion callback, independent of frame rate.
// A lock warning takes the next slot ahead of ordinary combat medals.
export function createBannerQueue(show) {
  const pending=[];
  let current=null;
  function next() {
    current=pending.shift()??null;
    show(current);
  }
  return {
    push(card,urgent=false) {
      if (urgent) pending.unshift(card); else pending.push(card);
      if (!current) next();
    },
    next,
    clear() { pending.length=0; current=null; show(null); },
    get current() { return current; },
  };
}

export const crest='<svg viewBox="0 0 72 68" fill="none" aria-hidden="true"><path fill="currentColor" d="M1 12l22 8 3 8L6 21zm6 14 20 8 1 6-15-6zm8 13 14 6 3 8-11-6zM71 12l-22 8-3 8 20-7zm-6 14-20 8-1 6 15-6zm-8 13-14 6-3 8 11-6z"/><path d="M36 4 57 15l-4 30-17 18-17-18-4-30Z" fill="#111e26" stroke="currentColor" stroke-width="3"/><path fill="#50eadb" d="m36 11 15 8-15-4-15 4zm0 45L24 43l12 7 12-7z"/><path fill="currentColor" d="m36 18 4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1z"/></svg>';
