// The voice on the squad radio. It decides what is said and when; the HUD shows
// the subtitle and pumps the clock, the sound object lends its chimes and volume.
// Without a sound object, muted or paused, only the subtitle remains.

// text, earcon, priority, seconds until the same call may come again, seconds it stays worth saying
const call=(text,cue,priority,gap,fresh)=>({text,cue,priority,gap,fresh});
export const CALLS={
  deploying:call("Deploying in 5…","radioInfo",2,20,1.2),
  drop:call("Dropping into the AO!","radioGood",3,20,2.5),
  gas:call("Gas is closing — move to the safe zone.","radioWarn",2,12,5),
  final:call("Final ring — finish the fight.","radioWarn",2,60,5),
  supply:call("Tactical supply drop inbound.","radioInfo",1,20,5),
  redeploy:call("Teammate redeploying overhead.","radioGood",1,8,2.5),
  locked:call("Resurgence disabled — no second chances.","radioBad",3,60,8),
  wipe:call("Squad wiped!","radioGood",2,4,3),
  uav:call("Enemy UAV overhead.","radioWarn",1,30,3),
  orbital:call("Orbital strike inbound!","radioWarn",2,15,1.5),
  victory:call("Victory — area secured.","radioGood",4,5,9),
  failed:call("Mission failed.","radioBad",4,5,9),
  // Praise for your own hands, in any mode. The lowest priority: it never pushes out a warning.
  firstBlood:call("First blood — stay sharp.","radioGood",1,60,3),
  bladeKill:call("Clean blade takedown.","radioGood",1,12,2.5),
  vehicleDestroy:call("Enemy vehicle neutralized!","radioGood",1,10,3),
  rampage:call("Unstoppable — enemy squad rattled.","radioGood",1,30,3),
};
/** Kills in one life between two calls of "Unstoppable". */
const RAMPAGE=5;
/** Ways to die that no blade caused, whatever is in the hand. */
const NOT_BLADE=new Set(["frag","gl40","orbital","vehicle","fall","gas"]);
const WAITING=3, PAUSE=.35, SQUELCH=.17;
/** Roughly how long a line takes to say, or to read. */
export const lineSeconds=text=>.5+text.length*.062;

/** The calmest English voice on this device, one that needs no network if possible. */
export function pickVoice(voices) {
  let best=null, high=0;
  for (const v of voices??[]) {
    if (!/^en\b/i.test(v.lang)) continue;
    const score=1+(v.localService?4:0)+(/daniel|david|mark|guy|ryan|alex|aaron|\bmale/i.test(v.name)?2:0)+(/en.(us|gb)/i.test(v.lang)?1:0);
    if (score>high) { best=v; high=score; }
  }
  return best;
}

/** `synth` and `utterance` are looked up late, so a page without speech simply has none. */
export function createAnnouncer({synth=()=>globalThis.speechSynthesis,utterance=text=>new globalThis.SpeechSynthesisUtterance(text)}={}) {
  const queue=[], last=new Map(), down=new Set();
  let clock=0, order=0, rest=0, left=0, shown=0, line=null, speaking=null, sink=null;
  let warmup, closing, phase;

  const audible=()=>!!sink?.ready() && sink.volume()>0;
  /** Stops the voice at once. The subtitle may stay. */
  function hush() {
    if (!speaking) return;
    speaking.onend=speaking.onerror=null; speaking=null;
    left=Math.min(left,.6);
    try { synth()?.cancel(); } catch { /* A closed page has no speech left to stop. */ }
  }
  function speak(entry) {
    let engine, voices;
    try { engine=synth(); voices=engine?.getVoices(); } catch { /* Some embedded pages forbid speech. */ }
    // Without a voice the browser would swallow the line in silence.
    const voice=pickVoice(voices);
    if (!voice) return false;
    try {
      const u=utterance(entry.text.replace(" — ",", ").replace("…",""));
      const done=()=>{ if (speaking===u) { speaking=null; left=Math.min(left,Math.max(.12,1.1-shown)); } };
      u.voice=voice; u.lang=voice.lang; u.rate=1.12; u.pitch=.82; u.volume=Math.min(1,sink.volume());
      u.onend=done;
      u.onerror=()=>{ if (speaking===u) { speaking=null; left=lineSeconds(entry.text); sink?.cue(entry.cue); } };
      speaking=u; engine.speak(u);
      left=lineSeconds(entry.text)*1.6+1;   // a slow voice may finish, a stuck one may not block the radio
      return true;
    } catch { speaking=null; return false; }
  }
  function start(entry) {
    line=entry; shown=0; left=lineSeconds(entry.text);
    if (!audible()) return;
    sink.cue("squelch");
    if (!speak(entry)) sink.cue(entry.cue,SQUELCH);
  }
  /** Queues a call. Says no if it came too recently, is waiting already or everything waiting matters more. */
  function say(key) {
    const c=CALLS[key];
    if (!c || clock-(last.get(key)??-Infinity)<c.gap || line?.key===key || queue.some(q=>q.key===key)) return false;
    if (c.priority>3) { queue.length=0; stop(); }
    else if (queue.length>=WAITING) {
      const worst=queue.at(-1);
      if (worst.priority>=c.priority) return false;
      queue.pop();
    }
    last.set(key,clock);
    queue.push({key,...c,at:clock,order:order++});
    queue.sort((a,b)=>b.priority-a.priority || a.order-b.order);
    return true;
  }
  function stop() { hush(); line=null; left=rest=0; }
  function update(dt) {
    clock+=dt;
    if (speaking && !audible()) hush();
    if (line) {
      shown+=dt;
      if ((left-=dt)>0) return;
      hush(); line=null; rest=PAUSE;
      return;
    }
    if ((rest-=dt)>0) return;
    while (queue.length) {
      const entry=queue.shift();
      if (clock-entry.at<=entry.fresh) return start(entry);
    }
  }
  /** Forgets the match, not the sound object. */
  function clear() { stop(); queue.length=0; last.clear(); down.clear(); warmup=closing=phase=undefined; }

  /** What the ring itself announces. Call it once a frame. */
  function watch(ring) {
    if (!ring) return;
    if (ring.warmup>0) {
      if (warmup>5 && ring.warmup<=5) say("deploying");
    } else if (warmup>0) say("drop");
    else {
      if (ring.closing && closing===false) say(ring.phase===5?"final":"gas");
      else if (ring.phase===5 && phase===4) say("final");
    }
    warmup=ring.warmup??0; closing=ring.closing; phase=ring.phase;
  }
  /** One line at most for something you did yourself. */
  function praise(e,view) {
    if (e.type==="explode") { if (e.kind==="vehicle" && e.owner===view.me) say("vehicleDestroy"); return; }
    if (e.type!=="kill" || e.id!==view.me || e.target===view.me || e.self) return;
    if (!view.ffa && view.ranking?.find(p=>p.id===e.target)?.team===view.team) return;
    if (e.first) say("firstBlood");
    else if (e.streak>0 && e.streak%RAMPAGE===0) say("rampage");
    // Online a quick slash reports the gun it interrupted, so only a drawn blade can be told there.
    else if (e.weapon==="melee" || e.weapon==="knife" || view.knife && !NOT_BLADE.has(e.weapon)) say("bladeKill");
  }
  /** What happened, told from the side of `view`: {me, team, ranking, battle}. */
  function event(e,view) {
    if (!view) return;
    praise(e,view);
    if (!view.battle) return;
    const teamOf=id=>view.ranking.find(p=>p.id===id)?.team;
    switch (e.type) {
      case "supplyInbound": say("supply"); break;
      case "resurgenceDisabled": say("locked"); break;
      case "squadWipe": if (e.team===view.team) say("wipe"); break;
      case "kill": if (e.target!==view.me && teamOf(e.target)===view.team) down.add(e.target); break;
      case "spawn": if (down.delete(e.id) && !(view.battle.warmup>0)) say("redeploy"); break;
      case "activate": {
        const team=teamOf(e.id);
        if (team!==undefined && team!==view.team && (e.streak==="uav" || e.streak==="orbital")) say(e.streak);
        break;
      }
      case "end": if (e.winner===view.team) say("victory"); else if (e.winner>=0) say("failed"); break;
    }
  }
  return {
    say, update, watch, event, clear, hush,
    /** The sound object: {ready(), volume(), cue(name, delay)}. */
    attach(next) { hush(); sink=next; try { synth()?.getVoices(); } catch { /* Loading voices early is only a favour. */ } },
    detach(old) { if (sink===old) { hush(); sink=null; } },
    get line() { return line?.text??""; }, get key() { return line?.key??null; }, get cue() { return line?.cue??null; },
    get speaking() { return !!speaking; }, get waiting() { return queue.map(q=>q.key); },
  };
}
/** The radio of the page. There is one voice, whoever talks. */
export const radio=createAnnouncer();
