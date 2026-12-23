// node scripts/build-blockzero-audio.mjs <directory of renamed WAV takes>
// The Free Firearm Sound Library, CC0 1.0
// https://opengameart.org/content/the-free-firearm-sound-library
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const rate = 24000, out = resolve("public/blockzero/audio"), index = {}, clips = [];
const ffmpeg = args => execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-nostdin", ...args]);
let cursor = 0;
// Cut before the next transient in the two automatic bursts.
for (const [id, file, at, duration] of [
  ["bx14", "ar1", .545, .78], ["koi9", "smg1", .181, .097],
  ["breach12", "sg2", .690, .88], ["longbow", "sn1", .751, 1.18],
  ["m9", "p1", 1.082, .56], ["vectors", "smg3", .721, .043], ["suppressed", "sup1", .858, .46],
  ["sunbird", "ar1", 3.905, .55], ["tern", "ar2", .700, .145], ["osprey", "sn1", 5.373, .78],
  ["wasp", "smg1", .383, .096], ["nightjar", "sup1", 4.251, .315], ["gale12", "sg1", 1.692, .64],
  ["scout", "ar2", 5.643, .57], ["heron", "p2", .938, .37], ["magnum", "p1", 5.238, .68],
]) {
  const fade = Math.min(.12, duration * .32);
  const raw = ffmpeg(["-ss", String(at), "-i", resolve(process.argv[2], file + ".wav"), "-t", String(duration),
    "-af", `highpass=f=52,afade=t=in:d=0.001,afade=t=out:st=${duration - fade}:d=${fade}`, "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"]);
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  if (!(peak > .05)) throw Error("Missing transient in " + file);
  for (let i = 0; i < samples.length; i++) samples[i] = .86 * samples[i] / peak;
  index[id] = [cursor / rate, samples.length / rate];
  clips.push(raw, Buffer.alloc(rate * .02 * 4));
  cursor += samples.length + rate * .02;
}
mkdirSync(out, { recursive: true });
execFileSync("/usr/bin/ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(rate), "-ac", "1",
  "-i", "-", "-map_metadata", "-1", "-bitexact", "-c:a", "pcm_s16le", resolve(out, "shots.wav")], { input: Buffer.concat(clips) });
writeFileSync(resolve(out, "shots.json"), JSON.stringify(index, null, 2) + "\n");
