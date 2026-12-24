// Four original sixteen-bar tunes, written as "step:note" tokens on a
// sixteenth-note grid. The sequencer only picks notes. audio.js plays them.
const names = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
export function note(name) {
  const [, key, octave] = /^([A-G]#?)(\d)$/.exec(name);
  return 12 * (Number(octave) + 1) + names[key];
}
const bar = (text) => {
  const steps = new Uint8Array(16);
  for (const token of text.trim().split(/\s+/)) {
    const [step, name] = token.split(":");
    if (name) steps[step] = note(name);
  }
  return steps;
};
// A digit is loudness from 1 to 9. A dot rests.
const beat = (text) => Uint8Array.from(text.replaceAll(" ", ""), (c) => (c === "." ? 0 : Number(c)));
const chord = (text) => text.split(" ").map(note);

export const scores = [
  {
    // Harbor Stall. An unhurried swing in C with room to breathe.
    name: "Lantern Harbor",
    bpm: 102,
    swing: 0.16,
    lead: "marimba",
    second: "shamisen",
    comp: "marimba",
    level: { lead: 0.5, second: 0.27, comp: 0.17, bass: 0.62 },
    chords: ["C3 E4 G4 A4", "A2 E4 G4 C5", "F2 F4 A4 C5", "G2 D4 G4 B4", "C3 E4 G4 A4", "A2 E4 G4 C5", "D3 F4 A4 C5", "G2 F4 G4 B4", "F2 F4 A4 C5", "G2 D4 G4 B4", "E2 E4 G4 B4", "A2 E4 A4 C5", "D3 F4 A4 C5", "G2 D4 F4 B4", "C3 E4 G4 C5", "G2 F4 G4 B4"].map(chord),
    melody: [
      "0:E5 3:G5 6:A5 8:G5 11:E5 14:D5",
      "0:C5 4:E5 7:D5 10:C5 12:A4",
      "0:A4 3:C5 6:D5 8:F5 11:E5 14:C5",
      "0:D5 4:B4 8:G4 12:A4 14:B4",
      "0:E5 3:G5 6:A5 8:C6 11:A5 14:G5",
      "0:E5 4:G5 7:E5 10:D5 12:C5",
      "0:D5 3:F5 6:E5 8:D5 11:C5 14:A4",
      "0:B4 4:D5 8:C5",
      "0:A5 2:G5 4:F5 8:C5 12:F5",
      "0:G5 2:F5 4:D5 8:B4 12:D5",
      "0:E5 3:G5 6:B5 8:A5 12:G5",
      "0:E5 6:C5 8:A4",
      "0:D5 3:D5 6:F5 8:A5 11:G5 14:F5",
      "0:E5 3:D5 6:B4 8:G4 12:B4",
      "0:C5 3:E5 6:G5 8:E5",
      "4:G4 8:B4 10:D5 12:F5 14:D5",
    ].map(bar),
    bass: beat("9.....5. 7.....4."),
    fifth: beat("......1. ......1."),
    compBeat: beat("....7... ..4.6..."),
    drums: { taiko: beat("4....... 3......."), rim: beat("....4... ....4.2."), shaker: beat("5.3.6.3. 5.3.6.34") },
  },
  {
    // Bamboo Express. A minor-key gallop over the rhythm of the rails.
    name: "Bamboo Express",
    bpm: 126,
    swing: 0,
    lead: "shamisen",
    second: "marimba",
    comp: "marimba",
    level: { lead: 0.47, second: 0.36, comp: 0.14, bass: 0.55 },
    chords: ["A2 E4 A4 C5", "A2 E4 G4 C5", "F2 F4 A4 C5", "G2 D4 G4 B4", "A2 E4 A4 C5", "C3 E4 G4 C5", "F2 F4 A4 C5", "E2 E4 G4 B4", "F2 F4 A4 C5", "G2 D4 G4 B4", "A2 E4 A4 C5", "A2 E4 G4 C5", "D3 F4 A4 D5", "E2 E4 G4 B4", "F2 F4 A4 C5", "G2 D4 G4 B4"].map(chord),
    melody: [
      "0:A4 2:C5 4:D5 6:E5 10:D5 12:C5 14:A4",
      "0:G4 2:A4 6:C5 8:A4",
      "0:A4 2:C5 4:D5 6:F5 10:E5 12:D5 14:C5",
      "0:D5 4:B4 6:G4 8:B4 12:D5",
      "0:E5 2:G5 4:A5 6:G5 10:E5 12:D5 14:E5",
      "0:G5 4:E5 6:D5 8:C5 12:D5 14:E5",
      "0:F5 2:E5 4:D5 6:C5 10:D5 12:C5 14:A4",
      "0:B4 4:D5 6:E5 8:E5",
      "0:C5 6:A4 8:C5 12:F5",
      "0:D5 6:B4 8:D5 12:G5",
      "0:E5 6:C5 8:E5 12:A5",
      "0:G5 2:E5 4:D5 8:E5",
      "0:F5 6:D5 8:F5 12:A5",
      "0:G5 6:E5 8:B4 12:E5",
      "0:A5 2:G5 4:F5 6:E5 8:F5 12:C5",
      "0:D5 2:E5 4:D5 6:B4 8:G4 12:A4 14:B4",
    ].map(bar),
    bass: beat("9.5.6.5. 8.5.6.5."),
    fifth: beat("......1. ......1."),
    compBeat: beat("..5...5. ..5...5."),
    drums: { taiko: beat("6.....4. 5.....3."), rim: beat("....4... ....4..."), rail: beat("6242624262426243") },
  },
  {
    // Night Market. A matsuri flute answers the shamisen over the big drum.
    name: "Sakura Matsuri",
    bpm: 114,
    swing: 0.08,
    lead: "flute",
    second: "shamisen",
    comp: "shamisen",
    level: { lead: 0.33, second: 0.32, comp: 0.13, bass: 0.55 },
    chords: ["D3 F#4 A4 D5", "G2 G4 B4 D5", "D3 F#4 A4 D5", "A2 E4 A4 C#5", "D3 F#4 A4 D5", "B2 F#4 B4 D5", "G2 G4 B4 D5", "A2 E4 A4 C#5", "G2 G4 B4 D5", "A2 E4 A4 C#5", "B2 F#4 B4 D5", "E3 G4 B4 E5", "G2 G4 B4 D5", "A2 E4 A4 C#5", "D3 F#4 A4 D5", "A2 E4 A4 C#5"].map(chord),
    melody: [
      "0:D5 2:E5 4:F#5 6:A5 8:B5 11:A5 12:F#5",
      "0:G5 2:B5 4:A5 6:G5 8:E5 12:D5",
      "0:F#5 2:A5 4:B5 6:D6 8:B5 11:A5 12:F#5",
      "0:E5 3:F#5 4:E5 8:A4 12:B4 14:C#5",
      "0:D5 2:E5 4:F#5 6:A5 8:B5 10:D6 12:B5",
      "0:A5 2:B5 4:A5 6:F#5 8:D5 12:F#5",
      "0:G5 2:F#5 4:E5 6:D5 8:E5 11:G5 12:B5",
      "0:A5 4:E5 8:A5",
      "0:B5 2:B5 4:A5 6:G5 8:B5",
      "0:A5 2:A5 4:G5 6:E5 8:A5",
      "0:F#5 3:A5 6:B5 8:D6 12:B5",
      "0:G5 4:F#5 6:E5 8:B4",
      "0:D5 2:G5 4:B5 6:D6 8:B5 12:G5",
      "0:C#6 3:B5 6:A5 8:E5 12:A5",
      "0:F#5 2:A5 4:F#5 6:E5 8:D5",
      "4:E5 6:E5 8:A5 10:B5 12:C#6",
    ].map(bar),
    bass: beat("9...5... 7...5.4."),
    fifth: beat("....1... ....1..."),
    compBeat: beat("..6...6. ..6...6."),
    drums: { taiko: beat("9...6.5. 8...6.4."), rim: beat("..5..... ..5...5."), kane: beat("..3...3. ..3..23.") },
  },
  {
    // Cozy Bistro. A slow lullaby in F for rain on the terrace and warm tea.
    name: "Tea on the Terrace",
    bpm: 76,
    swing: 0.1,
    lead: "marimba",
    second: "flute",
    comp: "marimba",
    level: { lead: 0.42, second: 0.19, comp: 0.13, bass: 0.44 },
    chords: ["F2 A3 C4 E4", "D3 F4 A4 C5", "G2 F4 A#4 D5", "C3 E4 G4 A#4", "F2 A4 C5 E5", "A2 E4 G4 C5", "A#2 F4 A4 D5", "C3 F4 G4 C5", "A#2 D4 F4 A4", "C3 E4 G4 C5", "A2 E4 G4 C5", "D3 F4 A4 C5", "G2 D4 F4 A#4", "C3 E4 G4 A#4", "F2 A4 C5 E5", "C3 E4 G4 A#4"].map(chord),
    melody: [
      "0:A5 6:G5 8:E5 12:C5",
      "0:F5 6:E5 8:D5",
      "0:D5 4:F5 8:A5 12:G5",
      "0:G5 6:E5 8:C5",
      "0:A5 6:C6 8:A5 12:G5",
      "0:E5 4:G5 8:C5",
      "0:D5 4:F5 8:A5 14:G5",
      "0:G5 8:C5",
      "0:F5 6:D5 8:F5 12:A5",
      "0:G5 6:E5 8:G5",
      "0:C6 6:A5 8:G5 12:E5",
      "0:F5 8:A5",
      "0:A#5 4:A5 8:G5 12:F5",
      "0:E5 6:G5 8:A#5",
      "0:A5 8:F5",
      "8:C5 12:E5",
    ].map(bar),
    bass: beat("7....... 4......."),
    fifth: beat("........ 1......."),
    compBeat: beat("....5... ....4..."),
    drums: { shaker: beat("..3...2. ..3...3."), rim: beat("........ ....1...") },
  },
];

/**
 * Walks one tune. `play(name, midi, velocity, time)` receives every note.
 * The second pass hands the melody to the other instrument and thins the
 * comping, so a two-minute shift never hears the same minute twice.
 */
export function createSequencer(score, play) {
  let step, next, tempo;
  const drums = Object.entries(score.drums);
  function rewind() {
    step = 0;
    next = -1;
    tempo = 1;
  }
  rewind();
  function emit(time, fever) {
    const at = step % 16,
      measure = (step >> 4) % 16,
      pass = (step >> 8) % 2;
    const chord = score.chords[measure],
      tune = score.melody[measure][at],
      { level } = score;
    // A gentle accent on the strong beats keeps the grid from sounding typed.
    const human = (at % 4 ? 0.86 : 1) * (0.94 + 0.06 * Math.sin(step * 2.4));
    if (tune) {
      if (pass) play(score.second, tune, level.second * 1.25 * human, time);
      else play(score.lead, tune, level.lead * human, time);
      // Answering phrases are doubled an octave below.
      if (measure >= 8 && at % 4 === 0) play(pass ? score.lead : score.second, tune - 12, (pass ? level.lead : level.second) * 0.55 * human, time);
      if (fever) play("bell", tune + 12, 0.13 * human, time);
    }
    if (score.bass[at]) play("bass", chord[0] + (score.fifth[at] ? 7 : 0), (level.bass * score.bass[at]) / 9, time);
    if (score.compBeat[at] && !(pass && at < 8))
      for (let i = 1; i < 4; i++) play(score.comp, chord[i], (level.comp * score.compBeat[at]) / 6, time + (i - 1) * 0.011);
    for (let i = 0; i < drums.length; i++) {
      const hit = drums[i][1][at];
      if (hit) play(drums[i][0], 0, hit / 9, time);
    }
    if (fever) {
      // Fever adds a running bell arpeggio and an open, clapping backbeat.
      if (at % 2) play("bell", chord[1 + ((step >> 1) % 3)] + 24, 0.055 + 0.02 * (at % 4 === 3), time);
      if (at % 8 === 4) play("rim", 0, 0.62, time);
      if (at % 4 === 2) play("shaker", 0, 0.75, time);
    }
  }
  return {
    rewind,
    /** Queue every note that starts before `until`. Skips any gap it fell behind. */
    fill(now, until, fever, hurry) {
      if (next < now) next = now + 0.06;
      const goal = fever ? 1.13 : hurry ? 1.05 : 1;
      while (next < until) {
        // Ease into the new tempo over about a beat.
        tempo += (goal - tempo) * 0.24;
        const beat = 15 / (score.bpm * tempo);
        emit(next + (step % 2 ? beat * score.swing : 0), fever);
        next += beat;
        step++;
      }
    },
    get step() {
      return step;
    },
  };
}
