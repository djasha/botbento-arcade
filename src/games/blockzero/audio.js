import { MAT } from "./collision.js";

// Layers are [onset, duration, peak, start Hz, end Hz]. Negative Hz denotes
// low-passed noise. Bake once at 24 kHz so bursts only schedule buffer sources.
const rate = 24000, tau = 2 * Math.PI;
const shots = { bx14: 115, koi9: 157, breach12: 84, longbow: 72, m9: 195, vectors: 178, suppressed: 230 };
const cues = {
  bolt: [[0,.05,.24,-8200],[.012,.064,.11,1380,700],[.054,.07,.2,-3200]],
  shell: [[0,.09,.06,4540,4460],[.074,.065,.04,3820],[.13,.04,.03,4380]],
  reload: [[0,.14,.28,-1500],[.035,.07,.14,540,360],[.15,.08,.25,-6300],[.175,.06,.1,1680,920]],
  dry: [[0,.028,.23,-5100],[0,.05,.07,970,670]],
  slide: [[0,.58,.35,-1850],[.04,.53,.4,-410],[.14,.27,.15,-4400]],
  jump: [[0,.19,.31,-1150],[0,.12,.14,140,78]],
  land: [[0,.23,.32,120,42],[0,.28,.5,-850],[.052,.17,.23,-2600]],
  mantle: [[0,.12,.34,-1900],[.015,.13,.14,204,88],[.11,.16,.29,-1080],[.26,.3,.18,-460]],
  melee: [[0,.25,.3,-550],[.06,.16,.32,-2200]],
  slash: [[0,.11,.3,-5300],[.01,.14,.21,215,70]],
  clink: [[0,.11,.18,1670,1580],[0,.13,.11,3380],[.004,.07,.24,-4400]],
  explode: [[0,.29,.55,-5600],[0,.79,.46,119,32],[.04,1.4,.82,-420],[.16,.83,.39,-1400]],
  orbital: [[0,.29,.18,1900,93],[.18,.48,.54,-3600],[.18,1.25,.52,158,31],[.26,1.75,.89,-550],[.51,.97,.51,-760]],
  hit: [[0,.043,.22,-7200],[0,.065,.16,1680,850]],
  headshot: [[0,.056,.21,-8200],[0,.22,.18,2600,2490],[0,.17,.09,3990]],
  kill: [[0,.115,.15,670,460],[.055,.19,.15,980,870],[.07,.18,.18,-3600]],
  streak: [[0,.19,.12,587],[.09,.18,.12,740],[.18,.32,.14,880],[.27,.36,.1,1175]],
  capture: [[0,.3,.14,440],[.13,.38,.14,659],[.26,.45,.12,880]],
  heartbeat: [[0,.24,.31,81,45],[.19,.29,.21,70,41]],
  friendly: [[0,.12,.17,410,290],[.14,.21,.16,410,255]],
  click: [[0,.04,.16,-4200],[0,.073,.1,830,640]],
  hover: [[0,.045,.055,1180,890]],
  confirm: [[0,.12,.12,590],[.068,.19,.11,880]],
  back: [[0,.13,.13,630,310]],
};
for (const id in shots) {
  const f = shots[id], tail = id === "longbow" || id === "breach12" ? .85 : .39;
  cues[id] = [[0,.19,.36,f * 1.8,f * .48],[.02,tail,.51,-950],[.057,tail * .54,.26,-3600]];
  cues[id + "Synth"] = [[0,.084,.63,-9900],[0,.064,.25,f * 7,f], ...cues[id]];
}
const surfaces = [1650,790,3500,1950,5200,2950,560,1450];
surfaces.forEach((hz, i) => {
  const layers = [[0,.13,.18,134,58],[0,.105,.36,-hz],[.036,.11,.24,-hz * .68]];
  if (i === MAT.metal || i === MAT.glass) layers.push([.006,.16,.09,i === MAT.metal ? 820 : 2150]);
  if (i === MAT.wood) layers.push([.01,.12,.11,310,245]);
  if (i === MAT.dirt) layers.push([.06,.16,.17,-4600]);
  cues["step" + i] = layers;
});
function bake(ctx, layers) {
  const duration = Math.max(...layers.map(([t,d]) => t+d));
  const buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate), a = buffer.getChannelData(0);
  for (const [at,d,amp,f,end = f] of layers) {
    const start = Math.round(at * rate), n = Math.floor(d * rate), alpha = 1 - Math.exp(-tau * Math.abs(f) / rate);
    let phase = 0, noise = 0;
    for (let j = 0; j < n; j++) {
      const u = j / n;
      phase += tau * (end + (f - end) * (1-u) ** 6) / rate;
      noise += alpha * (Math.random() * 2 - 1 - noise);
      a[start+j] += amp * Math.min(1, j / 24) * (1-u) ** 3 * (f < 0 ? noise : Math.sin(phase));
    }
  }
  let peak = 1;
  for (let j = 0; j < a.length; j++) peak = Math.max(peak, Math.abs(a[j]));
  if (peak > 1) for (let j = 0; j < a.length; j++) a[j] /= peak;
  return buffer;
}

// D Hijaz. Slightly detuned paired courses, short pick attack, dying upper partials.
function desert(ctx, music) {
  const b = ctx.createBuffer(1, rate * 16, rate), a = b.getChannelData(0);
  let air = 0, low = 0;
  for (let i = 0; i < a.length; i++) {
    air += .16 * (Math.random() * 2 - 1 - air); low += .042 * (air - low);
    a[i] = (.08 * low + .024 * air) * (.8 + .2 * Math.sin(tau * i * 3 / a.length)) * Math.min(1,i/1200,(a.length-i)/1200);
  }
  for (const t of [2.7,2.87,6.55,11.4,11.62,14.1]) {
    let phase = 0;
    for (let j = 0; j < rate * .14; j++) {
      const u = j / (rate * .14);
      phase += tau * (2210 + 510 * Math.sin(4*u+t)) / rate;
      a[Math.round(t*rate)+j] += .012 * Math.sin(phase) * Math.sin(Math.PI*u) ** 2;
    }
  }
  if (music) for (const [t,n] of [[0,0],[.75,7],[1,8],[1.5,7],[2,5],[3,4],[3.75,1],[4,0],[5.5,-5],[7,0],[8,7],[8.5,10],[9,12],[10,8],[10.5,7],[11,5],[12,4],[12.75,1],[13,0],[14,-12]]) {
    const w = tau * 146.83 * 2 ** (n / 12) / rate;
    for (let j = 0; j < rate * 1.9; j++) {
      const p = w*j, u = j/rate;
      a[t*rate+j] += .033 * Math.min(1,j/55) * Math.exp(-3.6*u) * (Math.sin(p) + .7*Math.sin(1.004*p)
        + Math.exp(-5*u) * (.74*Math.sin(2*p) + .4*Math.sin(3*p) + .2*Math.sin(5*p)) + Math.exp(-180*u)*(Math.random()-.5));
    }
  }
  return b;
}
const empty = {};
export function createSound({ settings = {}, music = true } = {}) {
  let ctx, master, effects, room, loop, bed, sprite, index, loading, disposed = false, lobby = false;
  let x = 0, y = 0, z = 0, yaw = 0, pitch = 0;
  const voices = [], buffers = new Map();
  function configure(next) {
    settings = { ...settings, ...next };
    if (!ctx) return;
    master.gain.setTargetAtTime(settings.master ?? .8, ctx.currentTime, .012);
    effects.gain.setTargetAtTime(settings.sfx ?? 1, ctx.currentTime, .012);
    for (const v of voices) if (v.pan) v.pan.panningModel = settings.hrtf === false ? "equalpower" : "HRTF";
  }
  function listener(px, py, pz, heading = 0, tilt = 0) {
    x = px; y = py; z = pz; yaw = heading; pitch = tilt;
    if (!ctx) return;
    const l = ctx.listener, c = Math.cos(pitch), s = Math.sin(pitch), a = Math.sin(yaw), b = Math.cos(yaw);
    if (l.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = -a*c; l.forwardY.value = s; l.forwardZ.value = -b*c;
      l.upX.value = a*s; l.upY.value = c; l.upZ.value = b*s;
    } else { l.setPosition(x,y,z); l.setOrientation(-a*c,s,-b*c,a*s,c,b*s); }
  }
  async function load() {
    if (typeof document === "undefined" || !/^https?:/.test(document.baseURI) ||
      document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content.includes("connect-src 'none'")) return;
    const base = new URL("blockzero/audio/", document.baseURI);
    const [res, meta] = await Promise.all([fetch(new URL("shots.wav", base)), fetch(new URL("shots.json", base))]);
    if (!res.ok || !meta.ok || disposed) return;
    const offsets = await meta.json(), audio = await ctx.decodeAudioData(await res.arrayBuffer());
    if (disposed || !Object.keys(shots).every(k => offsets[k]?.[0] >= 0 && offsets[k][1] > 0 && offsets[k][0]+offsets[k][1] <= audio.duration)) return;
    index = offsets; sprite = audio;
  }
  async function resume() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (disposed || !Audio) return;
    if (!ctx) {
      ctx = new Audio();
      master = ctx.createGain(); effects = ctx.createGain(); effects.connect(master);
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -13; limiter.knee.value = 8; limiter.ratio.value = 12; limiter.attack.value = .002; limiter.release.value = .16;
      // Catch coincident transients during the compressor attack.
      const ceiling = ctx.createWaveShaper();
      ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
        const x = i / 1024 - 1;
        return Math.abs(x) < .7 ? x : Math.sign(x) * (.7 + .28 * Math.tanh((Math.abs(x)-.7)/.28));
      });
      master.connect(limiter).connect(ceiling).connect(ctx.destination);
      room = ctx.createConvolver();
      const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * .64), ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const a = ir.getChannelData(ch);
        for (let i = Math.floor(.014 * ctx.sampleRate); i < a.length; i++) a[i] = (Math.random()*2-1)*(1-i/a.length)**4;
      }
      room.buffer = ir; room.connect(effects);
      master.gain.value = settings.master ?? .8; effects.gain.value = settings.sfx ?? 1;
      listener(x,y,z,yaw,pitch); ambience(lobby);
      loading = load().catch(() => {});
    }
    if (ctx.state === "suspended" && !ctx.startRendering) await ctx.resume().catch(() => {});
    await loading;
  }
  function voice(spatial, priority) {
    let oldest, count = 0;
    for (const v of voices) {
      if (v.spatial !== spatial) continue;
      count++;
      if (v.until <= ctx.currentTime) return v;
      if (!oldest || v.priority < oldest.priority || (v.priority === oldest.priority && v.until < oldest.until)) oldest = v;
    }
    if (count >= (spatial ? 20 : 12)) {
      return oldest?.priority <= priority ? oldest : null;
    }
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter(), wet = ctx.createGain();
    const pan = spatial ? ctx.createPanner() : null;
    gain.connect(filter); filter.Q.value = -.5;
    if (pan) {
      pan.rolloffFactor = 0; pan.panningModel = settings.hrtf === false ? "equalpower" : "HRTF";
      filter.connect(pan);
    }
    (pan || filter).connect(effects); filter.connect(wet).connect(room);
    const v = { gain, pan, filter, wet, spatial };
    voices.push(v); return v;
  }
  function play(kind, p = empty, volume = 1, delay = 0, speed = 1, slice = null) {
    if (!ctx || disposed || settings.master === 0 || settings.sfx === 0) return;
    const spatial = !p.own && Number.isFinite(p.x) && Number.isFinite(p.z);
    const d = p.own ? 0 : p.distance ?? (spatial ? Math.hypot(x-p.x,y-(p.y ?? y),z-p.z) : 0);
    if (d > 120) return;
    const v = voice(spatial, spatial ? volume / (1+d*.1) : volume);
    if (!v) return;
    if (v.source) { v.source.stop(); v.source.disconnect(); }
    const src = ctx.createBufferSource(), occ = Math.min(1,Math.max(0,p.occlusion ?? 0));
    if (slice) src.buffer = sprite;
    else {
      if (!buffers.has(kind)) buffers.set(kind, bake(ctx, cues[kind]));
      src.buffer = buffers.get(kind);
    }
    src.playbackRate.value = speed;
    v.source = src; v.priority = spatial ? volume / (1+d*.1) : volume;
    v.gain.gain.value = .62 * volume * (1-.62*occ) / (1+.089*d);
    v.filter.frequency.value = Math.min(ctx.sampleRate*.48, 17500 / (1+.055*d+9*occ));
    v.wet.gain.value = p.indoor ? .34 : 0;
    if (spatial) v.pan.setPosition(p.x,p.y ?? y,p.z);
    const start = ctx.currentTime + delay, duration = slice?.[1] ?? src.buffer.duration;
    v.until = start + duration / speed;
    src.connect(v.gain); src.start(start, slice?.[0] ?? 0, duration);
  }
  function fire(id, p = empty) {
    const key = p.quiet ? "suppressed" : Object.hasOwn(shots,id) ? id : "bx14";
    const level = key === "suppressed" ? .43 : 1, speed = .97 + Math.random()*.06;
    if (sprite) play(key, p, level, 0, speed, index[key]);
    play(sprite ? key : key+"Synth", p, level * (sprite ? .72 : 1), 0, speed);
    if (p.own) {
      play("bolt", p, .48, id === "longbow" ? .46 : id === "breach12" ? .33 : .044, speed);
      play("shell", p, .42, .24 + Math.random()*.1, speed);
    }
  }
  function step(e = empty) {
    const mat = typeof e.mat === "string" ? MAT[e.mat] : e.mat;
    play("step" + (surfaces[mat] ? mat : 0), e, e.loud ?? .7, 0, .88 + Math.random()*.23);
  }
  function ui(kind) { play(Object.hasOwn(cues,kind) ? kind : "click"); }
  function event(e, context = empty) {
    if (!ctx || disposed) return;
    const own = e.own ?? context.own ?? (e.id === (context.localId ?? context.me?.id ?? 0));
    const actor = context.list?.[e.id] ?? context.player;
    const p = { own, x: e.ox ?? e.x ?? actor?.x ?? context.x, y: e.oy ?? e.y ?? actor?.y ?? context.y, z: e.oz ?? e.z ?? actor?.z ?? context.z,
      distance: e.distance ?? context.distance, occlusion: e.occlusion ?? context.occlusion, indoor: e.indoor ?? context.indoor,
      quiet: e.quiet, mat: e.mat ?? context.mat, loud: e.loud };
    switch (e.type) {
      case "fire": fire(e.weapon,p); break;
      case "step": step(p); break;
      case "mannequin": case "hit": if (own) ui(e.zone === "head" || e.head ? "headshot" : "hit"); break;
      case "kill": if (own && !e.self) ui("kill"); break;
      case "activate": case "streak": if (own) ui("streak"); break;
      case "zone": case "capture": ui("capture"); break;
      case "friendlyFire": case "friendly": if (own) ui("friendly"); break;
      case "lowHealth": case "heartbeat": ui("heartbeat"); break;
      case "reload": play(e.phase === "start" ? "reload" : "bolt",p,.8,0,e.phase === "shell" ? 1.3 : 1); break;
      case "throw": case "swap": play("bolt",p); break;
      case "toss": play("melee",p,.6); break;
      case "grab": play("mantle",p); break;
      case "clink": play("clink",p,e.force ?? 1); break;
      case "land": play("land",p,Math.min(1,(e.force ?? 7)/7)); break;
      case "dry": case "slide": case "jump": case "mantle": case "melee": case "slash": case "explode": case "orbital": play(e.type,p); break;
    }
  }
  function ambience(on) {
    lobby = !!on;
    if (!ctx || disposed || lobby === !!loop) return;
    if (!on) { loop.stop(); loop.disconnect(); loop = null; return; }
    bed ??= desert(ctx, !!music);
    loop = ctx.createBufferSource(); loop.buffer = bed; loop.loop = true; loop.connect(master); loop.start();
  }
  function dispose() {
    if (disposed) return;
    ambience(false); disposed = true;
    for (const v of voices) { v.source.stop(); v.source.disconnect(); }
    voices.length = 0; buffers.clear(); sprite = bed = null;
    master?.disconnect(); ctx?.close?.().catch(() => {});
  }
  return { listener, event, step, fire, ui, ambience, configure, resume, dispose };
}
