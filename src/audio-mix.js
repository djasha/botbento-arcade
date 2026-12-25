// Put player levels after each game's own automation (ducking, fever, etc.)
// and before its shared limiter. Offline renders keep unity gain.
export function createAudioMix(ctx, output, options = {}) {
  const music = ctx.createGain(), sfx = ctx.createGain();
  function sync() {
    const levels = options.getAudioSettings?.();
    music.gain.value = levels?.music ?? 1;
    sfx.gain.value = levels?.sfx ?? 1;
  }
  sync();
  music.connect(output);
  sfx.connect(output);
  const unsubscribe = options.onSettingsChange?.(sync);
  return { music, sfx, dispose() { unsubscribe?.(); } };
}
