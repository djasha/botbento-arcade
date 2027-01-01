import { critical } from "./vehicles.js";
import { EXPLOSIVE, WEAPONS } from "./weapons.js";
import { createSfxBank, recorded, soundOcclusion } from "./sfx-bank.js";
import { mapWorld, getSurfaceAt, isIndoorsAt } from "./maps/registry.js";
export { getSurfaceAt, isIndoorsAt };
import { MAT_NAMES, MAT } from "./collision.js";
import { radio } from "./announcer.js";

// Layers are [onset, duration, peak, start Hz, end Hz]. Negative Hz denotes
// low-passed noise. Bake once at 24 kHz so bursts only schedule buffer sources.
const rate = 24000, tau = 2 * Math.PI;
const shots = { bx14: 115, koi9: 157, breach12: 84, longbow: 72, m9: 195, vectors: 178, suppressed: 230,
  sunbird: 97, tern: 184, osprey: 68, wasp: 106, nightjar: 257, gale12: 124, scout: 139, heron: 172, magnum: 80 };
const tuning = { sunbird: .86, tern: 1.22, osprey: .78, wasp: .7, nightjar: 1.09, gale12: 1.04, scout: 1.12, heron: 1.17, magnum: .73 };
const weight = { side: 1.28, smg: 1.11, ar: .96, sg: .85, mk: .79 };
const cues = {
  whizz: [[0,.033,.47,-10200],[.004,.101,.13,3600,480],[.012,.14,.28,-3100]],
  distant: [[0,.85,.58,-950],[.12,1.13,.53,-510],[.24,.78,.24,-1750]],
  stand: [[0,.19,.22,-1500],[.044,.14,.19,-3400],[.085,.13,.13,182,86]],
  lower: [[0,.035,.135,-2100],[0,.059,.12,830,390]],
  magOut: [[0,.051,.24,-6800],[.01,.073,.11,1130,540],[.054,.18,.33,-1100]],
  magIn: [[0,.12,.28,-1400],[.044,.12,.21,360,155],[.057,.055,.41,-6700],[.07,.07,.13,1460,910]],
  lowAmmo: [[0,.035,.19,-7800],[0,.073,.14,2740,2250]],
  cycle: [[0,.04,.24,-7500],[.012,.04,.14,1670,870],[.026,.043,.25,-3200]],
  pump: [[0,.21,.41,-2300],[.069,.08,.21,450,200],[.18,.16,.37,-1700],[.232,.08,.32,-5600],[.24,.14,.17,290,110]],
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
  thoomp: [[0,.016,.3,-8200],[0,.085,.5,236,92],[.004,.36,.6,98,31],[.012,.24,.42,-780],[.07,.5,.2,-2100]],
  drum: [[0,.02,.3,-7600],[.004,.06,.22,640,300],[.054,.09,.24,265,130]],
  hitBlast: [[0,.018,.36,-8800],[.003,.055,.22,1320,940],[.005,.13,.4,148,58]],
  clink: [[0,.11,.18,1670,1580],[0,.13,.11,3380],[.004,.07,.24,-4400]],
  explode: [[0,.29,.55,-5600],[0,.79,.46,119,32],[.04,1.4,.82,-420],[.16,.83,.39,-1400]],
  orbital: [[0,.29,.18,1900,93],[.18,.48,.54,-3600],[.18,1.25,.52,158,31],[.26,1.75,.89,-550],[.51,.97,.51,-760]],
  hit: [[0,.036,.34,-7400],[0,.05,.24,1780,830],[.011,.103,.34,186,72]],
  headshot: [[0,.034,.38,-9600],[0,.21,.29,2690,2580],[0,.15,.14,4110],[.012,.078,.36,-1750],[.025,.08,.22,270,105]],
  kill: [[0,.13,.45,158,48],[0,.05,.33,-3900],[.014,.15,.24,784],[.066,.26,.26,1174],[.07,.18,.08,2348]],
  headKill: [[0,.051,.42,-6200],[.018,.064,.29,-1400],[.092,.23,.2,1568],[.095,.17,.08,3136]],
  streak: [[0,.19,.12,587],[.09,.18,.12,740],[.18,.32,.14,880],[.27,.36,.1,1175]],
  capture: [[0,.3,.14,440],[.13,.38,.14,659],[.26,.45,.12,880]],
  heartbeat: [[0,.24,.31,81,45],[.19,.29,.21,70,41]],
  friendly: [[0,.12,.17,410,290],[.14,.21,.16,410,255]],
  click: [[0,.04,.16,-4200],[0,.073,.1,830,640]],
  hover: [[0,.045,.055,1180,890]],
  confirm: [[0,.12,.12,590],[.068,.19,.11,880]],
  back: [[0,.13,.13,630,310]],
  // The tactical radio: key-up noise, then one earcon for each kind of news.
  squelch: [[0,.045,.2,-7400],[.03,.12,.11,-3900],[.05,.05,.09,1730,1690],[.11,.05,.08,2210,2180]],
  radioInfo: [[0,.1,.13,880],[.12,.16,.13,1175]],
  radioGood: [[0,.09,.13,784],[.1,.09,.13,988],[.2,.2,.14,1318]],
  radioWarn: [[0,.12,.15,932],[.15,.12,.15,932],[.3,.2,.15,698]],
  radioBad: [[0,.17,.15,587],[.17,.17,.15,466],[.34,.34,.16,349]],
};
for (const id in shots) {
  const f = shots[id], tail = { longbow: .85, breach12: .85, sunbird: .54, tern: .13, osprey: 1.06,
    wasp: .23, nightjar: .12, gale12: .46, scout: .48, heron: .29, magnum: .72 }[id] ?? .39;
  cues[id] = [[0,Math.min(.19,tail),.36,f * 1.8,f * .48],[.02,tail,.51,-950],[.057,tail * .54,.26,-3600]];
  if (id === "sunbird") cues[id].push([.012,.14,.21,327,172],[.028,.11,.12,496,378]);
  if (id === "osprey" || id === "magnum") cues[id].push([.01,.46,.32,f*1.6,46]);
  if (id === "gale12") cues[id].push([.005,.17,.31,-6200]);
  if (id === "wasp") cues[id].push([.01,.14,.23,102,69]);
  if (id === "scout" || id === "heron") cues[id].push([0,.056,.38,-8800]);
  cues[id + "Synth"] = [[0,.084,.63,-9900],[0,.064,.25,f * 7,f], ...cues[id]];
}
Object.assign(cues,{
  // What the supply pods fall with until their own clips have decoded.
  chute: [[0,.09,.3,-1300],[.02,.62,.34,-2700],[.05,.95,.15,-6400],[.03,.5,.1,170,430]],
  crunch: [[0,.46,.75,-880],[0,.34,.6,72,37],[.02,.25,.36,-3900],[.05,.2,.13,1240,610],[.11,.3,.1,830,420]],
});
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
    pluck(a,t,n,.033);
  }
  return b;
}
function pluck(a,t,n,level) {
  const w = tau * 146.83 * 2 ** (n / 12) / rate;
  for (let j = 0; j < rate * 1.9; j++) {
    const p = w*j, u = j/rate;
    a[Math.round(t*rate)+j] += level * Math.min(1,j/55) * Math.exp(-3.6*u) * (Math.sin(p) + .7*Math.sin(1.004*p)
      + Math.exp(-5*u) * (.74*Math.sin(2*p) + .4*Math.sin(3*p) + .2*Math.sin(5*p)) + Math.exp(-180*u)*(Math.random()-.5));
  }
}
// A single metallic impact per award. Inharmonic upper partials ring
// over a saturated power chord and a fast falling sub transient.
export function awardImpact(ctx,kind) {
  const short=kind==="medal", rank=kind==="rankup";
  const duration=short?.72:rank?1.58:1.24;
  const b=ctx.createBuffer(1,Math.ceil(duration*rate),rate), samples=b.getChannelData(0);
  const hz=short?123:rank?165:147;
  for (let i=0;i<samples.length;i++) {
    const t=i/rate, phase=t*tau*hz;
    const sub=.52*Math.exp(-18*t)*Math.sin(tau*(49*t+2.35*(1-Math.exp(-48*t))));
    const body=Math.sin(phase)+.68*Math.sin(phase*1.5)+.42*Math.sin(phase*2.004);
    const strike=.29*Math.tanh(2*body)*Math.exp(-6*t/duration)+.26*(Math.random()*2-1)*Math.exp(-65*t);
    const sheen=.115*(Math.sin(phase*11.13)+.68*Math.sin(phase*16.84)+.35*Math.sin(phase*24.07));
    samples[i]=Math.tanh(sub+strike+sheen*Math.exp(-3*t/duration))*Math.min(1,i/20,(samples.length-i)/700);
  }
  return b;
}
// Short metallic UI hit (Sound), mono 16 kHz unsigned PCM. Embedded so
// tactical cues work in a packed game without decoding or network access.
function pingBuffer(ctx) {
  const pcm = atob("gH+AgH9/gIB/f4CAf39/gIB/gICAf3+AgH9/gH+Af3+AgH9/gX+Af4F9gYB/fYKAfn9/hXmCgIF9gIJ/f31/gYB+foOAfX+Agn58goCCfn2AgYF7gn+Ee3+BgIF8g3+Ce4R/f32Dg31+f4KBfn+EgIF9hYGBfoOFfoGDhIF/g4SEgISFgoGDhICDhYOBg36AeYZ7hIB0hXeGdnWYaXxuio5pepFwhXlpdIyDdpd4k2CLeZRqeHmle4BrlJd1ZYKTdntsooeGZZyXf2OMk5tqjoundnmhk55kl5GrfX+Ik4uHfIqKkIGQlJSIeo6cloOGl5eQgZKQloSGkZSLfouPk3qKiJaAhI2QjX6JipeDgYKVi4CAkpCIeouVkIN4nIyPeIuXhYt4nImHfoyYhIKJlpJ8i4+Zg36OlpF2i5OUfnmXhop2jYyAhIKReYKClH55go2Jc4CHjnt6hIiGeX+Fh4B/hYGFeoZ/hXuChYB8foaDfHqEgn98f4KAfn1/gIB+fn5+gHx/fYF9fn9/fn1/gX5+foGAfH9+g3x+foKAeoB+hHt+gICBeYCAgH17g39+e36DfH56gn98fnyDfH98f4J6f3qDfXt+fYN5fnyBgHp+fYR8e3yAgnl8foJ9eX5+gXh9fYB8en5+fnh9foB6en99f3d+fX98en59f3l8fn58e358fnt+fH18fX18fX1+e318fnx8fnx9e359fHt8f3x8e399fHt9f318fH9+fHx9fn18fX59fXx+fn19fX59fX1+fn19fn5+fX1+fn18fn5+fX1/fn59fn9+fX1/fn59fX9+fX1/f359fX9+fX1/f359fn9+fX1/f359fn9+fX1/f35+foB+fn1/f35+fX9+f35+f35/fX9+f35+f35/foB+fn5/gH1/foB/fn5/gH5+foF/fn6AgH5/f4B/f3+Af39/f4B+f3+Af35/f4B/f39/gH9/f4B/f39/gH9/f4CAf39/gH9+f4CAf3+AgH9+gIB/f3+Af39/gIB/f3+Bf39/gIB+f3+Af39/gIB+f3+Af39/gIB/f3+Af39/f4B/f4CAf3+AgIB/f3+AgH9/gIB/f4CAgH5/gIB/f4CAf3+AgH9/f4B/f3+AgH9/gIB/f3+Af39/gIB/f3+Af39/f4B/gH9/f4B/f4B/gH9/f4B/f3+AgH9/gIB/f4CAf39/gH9/f4CAf3+AgIB/f4CAf3+AgH9/gIB/f3+Af39/f39/f39/f39/f39/f39/f39/f3+Af39/gIB/f4CAf3+AgH9/f4CAf3+AgH9/f4CAf3+AgH9/gICAf3+AgH9/gICAf4B/gH+Af3+Af4B/gH+Af39/gH9/gH9/f4B/f39/gH9/f4B/f3+AgH9/f4B/f3+AgH9/f4B/f3+Af3+AgIB/f4CAf3+AgIB/f3+Af39/gIB/f3+Af39/gICAf3+AgH9/gIB/f4CAf39/gIB/f4CAf39/gIB/f3+AgH9/gIB/f4CAf39/gIB/f4CAf39/gICAf4CAf3+AgH9/f4CAf4CAgH+AgICAgH+AgICAf4CAgH9/gIB/f4CAgH+AgICAf4CAgH+AgH9/gICAf3+AgH9/gIB/f3+AgIB/gICAgH+AgIB/gICAgH+AgIB/gICAf3+AgIB/gICAf3+AgIB/gICAf4CAgH+AgICAgICAgICAgICAgICAgICAgICAf4CAgH+AgIB/gICAgICAgICAf4CAgH9/gICAf4CAgH+AgICAgICAgH+AgICAf3+AgH9/gIB/f4CAgH9/gICAf3+AgH9/gICAf4CAgH+AgICAgICAgICAf4CAgH+AgIB/gICAf3+AgH9/gICAf4CAgH9/gICAf4CAgH+AgIB/gICAf4CAgIB/gICAgIB/gICAf4CAgIB/gICAf4CAgH+AgICAgICAgH+AgICAf4CAgH+AgICAf4CAgH+AgICAf4CAgH9/gICAf4CAgH+AgIB/gICAgH+AgIB/gICAgH+AgIB/f4CAgH9/gICAf4CAgH9/gICAf3+AgH9/gIB/f4CAgH+AgIB/gICAgICAgICAgICAgICAgICAgICAgIB/gICAgH+AgIB/gICAf4CAgH+AgIB/gICAf3+AgIB/f4CAgH+AgIB/f4CAgH+AgIB/gICAgH+AgICAf4CAgH+AgICAf4CAgH+AgICAgICAgICAgICAgH+AgIB/gICAf4CAgH+AgIB/gICAf4CAgIB/gICAf3+AgIB/gICAf4CAgICAgICAgICAgICAf4CAgH+AgICAf4CAgICAgICAgICAgICAgICAgICAgICAgIB/gICAf4CAgH+AgICAf4CAgH9/gICAf4CAgH+AgICAf4CAgH+AgICAgICAgIB/gICAf3+AgIB/gICAgICAgICAgICAgICAgIB/gICAf4CAgH+AgIB/gICAf4CAgIB/gICAgICAgIB/gICAgICAgICAgICAgICAgICAgICAgIB/gICAf4CAgH9/gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgH+AgICAgICAgH+AgIB/gICAf3+AgIB/gICAf4CAgIB/gICAf3+AgIB/gICAf4CAgH9/gICAf4CAgICAgICAgH+AgICAgICAgH+AgIB/gICAgICAgICAgICAgICAgICAgICAf4CAgH+AgICAf4CAgH+AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgH+AgICAgICAgICAgIB/gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA");
  const buffer = ctx.createBuffer(1,pcm.length,16000), data = buffer.getChannelData(0);
  for (let i=0;i<pcm.length;i++) data[i] = (pcm.charCodeAt(i)-128)/128;
  return buffer;
}
// Trimmed Sound effects, embedded mono MP3 for offline play.
const cargo={
  supplyInbound:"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",
  supplyLanded:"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",
  supplyClaimed:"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",
};
const awards=["unlock","medal","rankup"];
// The stand-in blade and action cues lean 3 to 5% one way, then the other, so no two in a row match.
const micro=new Set(["slash","melee","bolt","pump","cycle","magIn","magOut","reload"]);
const empty = {};
export function createSound({ settings = {}, music = true } = {}) {
  let bank, wet = false, mapId, ctx, master, effects, room, loop, bed, sprite, index, loading, disposed = false, lobby = false;
  let x = 0, y = 0, z = 0, yaw = 0, pitch = 0;
  const voices = [], buffers = new Map(), occlusion = soundOcclusion(), leans = new Map();
  const ear = {}, forward = {}, up = {};
  let paused = false;
  const level = () => (settings.master ?? .8) * (settings.sfx ?? 1);
  // The announcer talks through this. It stays silent in menus, while paused and when muted.
  const line = { ready: () => !!ctx && ctx.state === "running" && !disposed && !paused && !lobby, volume: level,
    cue: (kind, delay = 0) => play(kind, empty, .8, delay) };
  function configure(next) {
    settings = { ...settings, ...next }; bank?.configure(settings);
    if (!level()) radio.hush();
    if (!ctx) return;
    master.gain.setTargetAtTime(settings.master ?? .8, ctx.currentTime, .012);
    effects.gain.setTargetAtTime(settings.sfx ?? 1, ctx.currentTime, .012);
  }
  /** Night rain joins the air of the wet maps. The bank plays it through the room's own filter, so walls dull it. */
  function shower(on) {
    if (!bank || wet === on) return;
    wet = on; bank.configure({ rain: on });
  }
  /** Where the ear is. `rain`: it is seen falling. `shelter`: 0 in the open to 1 deep inside; without it the map decides. */
  function setEnvironment(map, { rain = false, shelter } = {}) {
    if (!bank || disposed) return;
    mapId = map; shower(!!rain && !lobby);
    // The trucks of Test Site are rooms to the map only.
    bank.setEnvironment(map, shelter > 0 ? Math.min(1, shelter) : isIndoorsAt(map, x, y, z));
  }
  function listener(px, py, pz, heading = 0, tilt = 0, map, camera, air) {
    const fell = y - py, drift = Math.hypot(px-x, pz-z);
    x = px; y = py; z = pz; yaw = heading; pitch = tilt;
    if (!ctx || disposed) return;
    fall(fell, drift);
    const l = ctx.listener, c = Math.cos(pitch), s = Math.sin(pitch), a = Math.sin(yaw), b = Math.cos(yaw);
    if (bank) {
      if (map) setEnvironment(map,air);
      const m=camera?.matrixWorld?.elements;
      ear.x=x; ear.y=y; ear.z=z;
      forward.x=m?-m[8]:-a*c; forward.y=m?-m[9]:s; forward.z=m?-m[10]:-b*c;
      up.x=m?m[4]:a*s; up.y=m?m[5]:c; up.z=m?m[6]:b*s;
      bank.updateListener(camera?.position??ear,forward,up);
      return;
    }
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
      bank=createSfxBank({context:ctx,destination:limiter,settings});
      bank.setAmbience(!lobby); void bank.preload(); radio.attach(line);
      listener(x,y,z,yaw,pitch); ambience(lobby);
      loading = Promise.all([load().catch(() => {}), ...Object.keys(cargo).map(async kind=>{
        try {
          const data=Uint8Array.from(atob(cargo[kind]),c=>c.charCodeAt(0));
          const clip=await ctx.decodeAudioData(data.buffer);
          if (!disposed) buffers.set(kind,clip);
        } catch { /* The standard cue pool covers browsers without MP3. */ }
      })]);
      buffers.set("ping",pingBuffer(ctx));
      for (const kind of awards) buffers.set(kind,awardImpact(ctx,kind));
      for (const kind of ["chute","crunch","lower","hit","headshot","kill","headKill","explode", ...Object.keys(shots)])
        buffers.set(kind,bake(ctx,cues[kind]));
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
    if (count >= (spatial ? 4 : 8)) {
      return oldest?.priority <= priority ? oldest : null;
    }
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter(), wet = ctx.createGain();
    const pan = spatial ? ctx.createPanner() : null;
    gain.connect(filter); filter.Q.value = -.5;
    if (pan) {
      pan.rolloffFactor = 0; pan.panningModel = "equalpower"; // Only the recorded bank owns HRTF voices.
      filter.connect(pan);
    }
    (pan || filter).connect(effects); filter.connect(wet).connect(room);
    const v = { gain, pan, filter, wet, spatial, until: 0 };
    voices.push(v); return v;
  }
  function play(kind, p = empty, volume = 1, delay = 0, speed = 1, slice = null) {
    if (!ctx || disposed || settings.master === 0 || settings.sfx === 0) return;
    const spatial = !p.own && Number.isFinite(p.x) && Number.isFinite(p.z);
    const d = p.own ? 0 : p.distance ?? (spatial ? Math.hypot(x-p.x,y-(p.y ?? y),z-p.z) : 0);
    if (d > 120 || (d > 28 && kind.startsWith("step"))) return;
    const v = voice(spatial, spatial ? volume / (1+d*.1) : volume);
    if (!v) return;
    v.release?.();
    const src = ctx.createBufferSource(), occ = Math.min(1,Math.max(0,p.occlusion ?? 0));
    if (slice) src.buffer = sprite;
    else {
      if (!buffers.has(kind)) buffers.set(kind, bake(ctx, cues[kind]));
      src.buffer = buffers.get(kind);
    }
    if (micro.has(kind)) { const side = -(leans.get(kind) ?? -1); leans.set(kind, side); speed *= 1 + side * (.03 + Math.random() * .02); }
    src.playbackRate.value = speed;
    v.priority = spatial ? volume / (1+d*.1) : volume;
    // The auxiliary cue pool shares the same priority budget as the bank.
    v.release = bank.track(src, v.priority, () => { v.until = 0; v.release = null; });
    if (!v.release) return;
    v.gain.gain.value = .62 * volume * (1-.62*occ) / (1+.089*d);
    v.filter.frequency.value = Math.min(ctx.sampleRate*.48, 17500 / (1+.055*d+9*occ));
    v.wet.gain.value = p.indoor ? .34 : 0;
    if (spatial) v.pan.setPosition(p.x,p.y ?? y,p.z);
    const start = ctx.currentTime + delay, duration = slice?.[1] ?? src.buffer.duration;
    v.until = start + duration / speed;
    src.connect(v.gain); src.start(start, slice?.[0] ?? 0, duration);
  }
  function fire(id, p = empty) {
    if (id === "gl40") {
      play("thoomp",p,1,0,.98+Math.random()*.04);
      if (p.own) play("drum",p,.6,.2);
      return;
    }
    const key = id === "nightjar" ? id : p.quiet ? "suppressed" : Object.hasOwn(shots,id) ? id : "bx14";
    const level = key === "nightjar" ? .31 : key === "suppressed" ? .43 : 1;
    const speed = (.97 + Math.random()*.06) * (tuning[key] ?? 1);
    if (sprite) play(key, p, level, 0, speed, index[key]);
    play(sprite ? key : key+"Synth", p, level * (sprite ? .72 : 1), 0, speed);
    if (!p.own) {
      const d = p.distance ?? Math.hypot(x-p.x,y-(p.y ?? y),z-p.z);
      if (d > 25) play("distant",p,level * Math.min(1,(d-25)/15),.065,speed);
      return;
    }
    const bolt = id === "longbow" || id === "scout", pump = id === "breach12";
    const at = bolt ? (id === "longbow" ? .46 : .29) : pump ? .31 : .035;
    play(bolt ? "bolt" : pump ? "pump" : "cycle", p, key === "nightjar" ? .69 : .53, at, speed);
    if (bolt) play("bolt",p,.65,at + (id === "longbow" ? .32 : .19),speed*.76);
    play("shell", p, .42, at + .2 + Math.random()*.1, speed);
    if (Number.isInteger(p.mag) && p.mag >= 0 && p.mag < 3) play("lowAmmo",p,.83,.069,1.22-p.mag*.14);
  }
  function step(e = empty) {
    const mat = typeof e.mat === "string" ? MAT[e.mat] : e.mat;
    play("step" + (surfaces[mat] ? mat : 0), e, e.loud ?? .7, 0, .88 + Math.random()*.23);
  }
  let ticks = 0, lastTick = -Infinity;
  function ui(kind) {
    if (kind==="move" || kind==="vehicle") return play("ping",empty,.82,0,kind==="move"?1.14:1.26);
    if (kind==="danger") {
      play("ping",empty,.84,0,.92);
      return play("ping",empty,.78,.115,1.08);
    }
    if (kind==="tick") {
      // Three seconds in a row climb; a pause starts again from the bottom.
      const now=ctx?.currentTime??0; ticks=now-lastTick<1.6?ticks+1:0; lastTick=now;
      return bank?.playCountdown(ticks);
    }
    if (kind==="deploy") { lastTick=-Infinity; return bank?.playCountdown(kind); }
    if (/^chain[2-6]$/.test(kind)) return play("ping",empty,.59,.07,.9+.09*Number(kind[5]));
    if (awards.includes(kind) && bank?.playAward(kind)) return;   // the baked impact covers offline play and the first seconds
    play(awards.includes(kind) || Object.hasOwn(cues,kind) ? kind : "click");
  }
  let lastKill = -Infinity, chain = 0;
  function event(e, context = empty) {
    if (!ctx || disposed) return;
    if (e.type === "land" || e.type === "chute" && e.phase === "land") { if (e.own ?? e.id === (context.localId ?? context.me?.id ?? 0)) calm(); }
    const own = e.own ?? context.own ?? (e.id === (context.localId ?? context.me?.id ?? 0));
    const actor = context.player ?? context.list?.find(q=>q.id===e.id);
    if (e.type === "kill") {
      if (own && !e.self) {
        chain = ctx.currentTime - lastKill < 4.5 ? Math.min(4,chain+1) : 0;
        lastKill = ctx.currentTime;
      } else if (e.target === (context.localId ?? context.me?.id ?? 0)) lastKill = -Infinity;
    }
    if (bank) {
      if (!own && e.type === "step") {
        const dx = (e.x ?? actor?.x) - x, dz = (e.z ?? actor?.z) - z;
        if (dx*dx + dz*dz > 28*28 || e.distance > 28) return;
      }
      let cue=e;
      if (mapId && actor && ["land","step","slide"].includes(e.type)) cue={...e,mat:getSurfaceAt(mapId,actor.x,actor.y,actor.z),
        stance:actor.crouch?"crouch":actor.ads>.6?"ads":actor.sprint>.5?"sprint":actor.speed>4?"run":"walk"};
      // A grenade skips on whatever is under it; the event only says where.
      if (e.type==="clink" && mapId && e.mat==null) cue={...e,mat:getSurfaceAt(mapId,e.x,e.y,e.z)};
      if (e.type==="flash" || e.type==="smoke") cue={...e,type:"explode",kind:e.type};
      if (e.type==="kill") cue={...e,multi:chain+1};
      const at={...context,player:actor,list:null,surfaces:MAT_NAMES,shell:WEAPONS[e.weapon]?.shellReload};
      if (mapId && !own && at.occlusion==null && Number.isFinite(e.ox??e.x))
        at.occlusion=occlusion(cue,ear,mapWorld(mapId).collision);
      // A culled or stolen bank voice is intentional. Don't replay it through
      // the legacy pool, which would bypass the distance and priority limits.
      if (bank.event(cue,at) || recorded.has(cue.type)) return;
    }
    const p = { own, x: e.ox ?? e.x ?? actor?.x ?? context.x, y: e.oy ?? e.y ?? actor?.y ?? context.y, z: e.oz ?? e.z ?? actor?.z ?? context.z,
      distance: e.distance ?? context.distance, occlusion: e.occlusion ?? context.occlusion, indoor: e.indoor ?? context.indoor,
      mag: e.mag ?? context.mag ?? actor?.guns?.[actor.gun]?.mag, quiet: e.quiet, mat: e.mat ?? context.mat, loud: e.loud };
    switch (e.type) {
      case "fire": fire(e.weapon,p); break;
      case "step": step(p); break;
      case "armor": case "mannequin": case "hit": if (own) ui(e.type==="armor" || EXPLOSIVE.has(e.how) ? "hitBlast" : e.zone === "head" || e.head ? "headshot" : e.zone === "lower" ? "lower" : "hit"); break;
      case "kill":
        if (own && !e.self) {
          const pitch = 2 ** ([0,3,5,7,12][chain]/12);
          play("kill",empty,1,.014,pitch);
          if (e.head) play("headKill",empty,1,.026,pitch);
        }
        break;
      case "activate": case "streak": if (own) ui("streak"); break;
      case "zone": case "capture": ui("capture"); break;
      case "friendlyFire": case "friendly": if (own) ui("friendly"); break;
      case "lowHealth": case "heartbeat": ui("heartbeat"); break;
      case "reload": {
        const speed = weight[WEAPONS[e.weapon]?.class] ?? 1;
        const shell = WEAPONS[e.weapon]?.shellReload;
        const cue = e.phase === "shell" ? "magIn" : shell || e.phase === "stop" ? "bolt" : e.phase === "start" ? "magOut" : "magIn";
        play(cue,p,.9,0,e.phase === "shell" ? 1.32 : speed);
        break;
      }
      case "unlock": ui("unlock"); break;
      case "slideEnd": case "stand": play("stand",p); break;
      case "whizz": p.own = false; play("whizz",p); break;
      case "throw": case "swap": play("bolt",p); break;
      case "toss": play("melee",p,.6); break;
      case "grab": play("mantle",p); break;
      case "supplyInbound": play(buffers.has(e.type)?e.type:"chute",p,1.55); break;
      case "supplyLanded": play(buffers.has(e.type)?e.type:"crunch",p,1.35); break;
      case "supplyClaimed": play(buffers.has(e.type)?e.type:"ping",p,.84); break;
      case "clink": play("clink",p,e.force ?? 1); break;
      case "land": play("land",p,Math.min(1,(e.force ?? 7)/7)); break;
      case "dry": case "slide": case "jump": case "mantle": case "melee": case "slash": case "explode": case "orbital": play(e.type,p); break;
    }
  }
  // Air rushing past on the way down. It follows the ear, so a glide whispers, a dive roars and a watched
  // player sounds the same. One loop feeds two bands: the rush itself, and under it the canopy's murmur, which
  // turns into the buffeting of a dive. Made for the drop and gone with it.
  let rush, fellFor = 0, fellBy = 0, slid = 0, fellAt = -1;
  function calm(now = false) {
    const w = rush; rush = null; fellFor = 0;
    if (!w) return;
    const cut = () => { for (const n of w.nodes) n.disconnect(); };
    if (now) { w.air.onended = null; w.air.stop(); cut(); return; }
    w.gain.gain.setTargetAtTime(0, ctx.currentTime, .06); w.body.gain.setTargetAtTime(0, ctx.currentTime, .06);
    w.air.onended = cut; w.air.stop(ctx.currentTime + .4);
  }
  function fall(down, side) {
    const now = ctx.currentTime;
    fellBy += down; slid += side;
    const dt = now - fellAt;
    if (dt < .03) return;
    const speed = fellBy / dt, across = Math.min(20, slid / dt), jump = !(speed <= 60) || !(across < 20) || dt > .5;
    fellAt = now; fellBy = slid = 0;
    if (jump) return;   // a respawn or another camera, not a fall
    if (paused || lobby || motor || speed < 3) { calm(); return; }
    fellFor += dt;
    if (!rush) {
      if (speed < 5.5 || fellFor < .4) return;   // hops and ledges stay quiet
      const air = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gain = ctx.createGain(), deep = ctx.createBiquadFilter(), body = ctx.createGain();
      air.buffer = noise(); air.loop = true;
      low.type = "bandpass"; low.Q.value = .55; low.frequency.value = 380; gain.gain.value = 0;
      deep.type = "bandpass"; deep.Q.value = .8; deep.frequency.value = 130; body.gain.value = 0;
      air.connect(low).connect(gain).connect(effects); air.connect(deep).connect(body).connect(effects); air.start();
      rush = { air, low, gain, deep, body, nodes: [air, low, gain, deep, body] };
    }
    const force = Math.min(1, Math.max(0, speed - 4) / 22 + across * .006);
    // Opening out into a dive takes a moment; a canopy catches the air at once.
    const ease = force > rush.force ? .16 : .1;
    rush.force = force;
    rush.gain.gain.setTargetAtTime(.05 + .4 * force ** 1.3, now, ease);
    rush.low.frequency.setTargetAtTime(380 + 1450 * force, now, ease);
    rush.body.gain.setTargetAtTime(.06 + .24 * force * force, now, ease);
    rush.deep.frequency.setTargetAtTime(130 + 90 * force, now, ease);
    rush.air.playbackRate.setTargetAtTime?.(.85 + .4 * force, now, .2);
  }
  // White noise has no seam to hear, so one short loop feeds the blades, the wind and the tyres.
  function noise() {
    if (!hiss) {
      hiss=ctx.createBuffer(1,rate*2,rate);
      const a=hiss.getChannelData(0);
      for (let i=0;i<a.length;i++) a[i]=Math.random()*2-1;
    }
    return hiss;
  }
  // The vehicle the listener sits in. Every layer hangs on one bus, which fades in and out, so nothing clicks.
  let motor, hiss;
  function still(now=false) {
    const m=motor; motor=null;
    if (!m) return;
    const cut=()=>{ for (const n of m.nodes) n.disconnect(); };
    if (now) { for (const s of m.sources) s.stop(); cut(); return; }
    m.bus.gain.setTargetAtTime(0,ctx.currentTime,.03);
    m.sources[0].onended=cut;
    for (const s of m.sources) s.stop(ctx.currentTime+.2);
  }
  function ignite(v) {
    const nodes=[], sources=[], bus=gain(0);
    function gain(x) { const n=ctx.createGain(); n.gain.value=x; nodes.push(n); return n; }
    function tone(type,hz) { const n=ctx.createOscillator(); n.type=type; n.frequency.value=hz; nodes.push(n); sources.push(n); return n; }
    function band(hz,q,type="bandpass") { const n=ctx.createBiquadFilter(); n.type=type; n.frequency.value=hz; n.Q.value=q; nodes.push(n); return n; }
    const air=ctx.createBufferSource(); air.buffer=noise(); air.loop=true; nodes.push(air); sources.push(air);
    const alarm=tone("sine",770), warning=gain(0), m={v,nodes,sources,bus,warning,at:-1,yaw:v.yaw,speed:v.speed,crash:-1};
    alarm.connect(warning).connect(bus); bus.connect(effects);
    if (v.air) {
      // Each passing blade slaps the air: the same slow wave opens the noise and a low thud.
      const slap=gain(.07), thud=gain(.05), beat=tone("sine",14), swing=gain(.07), low=tone("triangle",47);
      m.wind=band(560,.7); air.connect(m.wind).connect(slap).connect(bus); low.connect(thud).connect(bus);
      beat.connect(swing); swing.connect(slap.gain); swing.connect(thud.gain);
      const whine=band(1500,.6,"lowpass"), level=gain(.016); m.whine=level;
      m.turbines=[tone("sawtooth",318),tone("sawtooth",323)];
      for (const t of m.turbines) t.connect(whine);
      whine.connect(level).connect(bus);
      Object.assign(m,{slap,swing,beat,low});
    } else {
      const rumble=gain(.085), shake=gain(.03), hum=gain(.016);
      m.drive=tone("triangle",41); m.wobble=tone("sine",5); m.coil=tone("sawtooth",164);
      m.drive.connect(rumble).connect(bus); m.wobble.connect(shake).connect(rumble.gain);
      const soft=band(700,.6,"lowpass"); m.coil.connect(soft).connect(hum).connect(bus);
      m.gust=band(700,.8); m.rush=gain(0); air.connect(m.gust).connect(m.rush).connect(bus);
      const rubber=band(2350,8); m.screech=gain(0); air.connect(rubber).connect(m.screech).connect(bus);
    }
    for (const s of sources) s.start();
    bus.gain.setTargetAtTime(1,ctx.currentTime,.09);
    return m;
  }
  function engine(v) {
    if (!ctx || disposed) return;
    if (motor && motor.v!==v) still();
    if (!v) return;
    const m=motor??=ignite(v), now=ctx.currentTime, dt=now-m.at;
    if (dt<.03) return;   // thirty changes a second are plenty for smooth glides
    const set=(param,x,k=.09)=>param.setTargetAtTime(x,now,k), speed=Math.abs(v.speed);
    const turn=Math.abs(Math.atan2(Math.sin(v.yaw-m.yaw),Math.cos(v.yaw-m.yaw)))/dt, lost=Math.abs(m.speed)-speed;
    // Brakes take 24 m/s each second. Losing speed far quicker than that means something was in the way.
    if (m.at>=0 && lost>4 && lost>70*dt && now-m.crash>.4) { m.crash=now; play("crunch",empty,Math.min(1,.35+lost/20)); }
    m.at=now; m.yaw=v.yaw; m.speed=v.speed;
    if (v.air) {
      const pace=Math.min(1,speed/23), high=Math.min(1,Math.max(0,v.y)/42);
      set(m.beat.frequency,14+pace*5); set(m.low.frequency,47+pace*10);
      set(m.slap.gain,.07+pace*.035); set(m.swing.gain,(.07+pace*.035)*(1-high*.35)); set(m.wind.frequency,560+pace*420+high*260);
      m.turbines.forEach((t,i)=>set(t.frequency,(318+i*5)*(1+pace*.34+high*.16))); set(m.whine.gain,.016+pace*.008);
    } else {
      // Online the drift itself is not sent, but a hull that turns this hard at this speed is sliding.
      const slip=Math.min(1,Math.max(0,Math.abs(v.side||0)-2.5,(turn*speed-34)/6)/9);
      set(m.drive.frequency,41+speed*4); set(m.wobble.frequency,5+speed*.42); set(m.coil.frequency,164+speed*13);
      set(m.rush.gain,speed*.0008+(v.boost?.12:0),v.boost?.06:.2); set(m.gust.frequency,620+speed*34+(v.boost?420:0),.16);
      set(m.screech.gain,speed>4?slip*.2:0,.05);
    }
    set(m.warning.gain,v.air && critical(v) && now%1<.19?.042:0,.016);
  }
  function ambience(on) {
    bank?.setAmbience(!on);
    lobby = !!on;
    if (lobby) shower(false);
    if (lobby && ctx) { calm(); radio.hush(); }
    if (!ctx || disposed || lobby === !!loop) return;
    if (!on) { loop.stop(); loop.disconnect(); loop = null; return; }
    bed ??= desert(ctx, !!music);
    loop = ctx.createBufferSource(); loop.buffer = bed; loop.loop = true; loop.connect(master); loop.start();
  }
  function dispose() {
    if (disposed) return;
    still(true); calm(true); radio.detach(line); bank?.dispose(); bank=null; ambience(false); disposed = true;
    for (const v of voices) v.release?.();
    voices.length = 0; buffers.clear(); sprite = bed = null;
    master?.disconnect(); ctx?.close?.().catch(() => {});
  }
  return { engine, listener, setEnvironment, event, step, fire, ui, ambience, configure, resume, dispose, setPaused(on){paused=!!on; if (on) { engine(); calm(); radio.hush(); } bank?.setPaused(on);} };
}
