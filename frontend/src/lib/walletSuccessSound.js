let audioCtx = null;

function getCtx() {
  if (typeof window === "undefined") return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

function playTones(tones) {
  const ctx = getCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  for (const { freq, start, duration, volume = 0.2 } of tones) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.value = freq;
    const startAt = t0 + start;
    const endAt = startAt + duration;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.start(startAt);
    osc.stop(endAt + 0.02);
  }
}

/** Celebratory success chime for deposit / withdraw submission */
export function playWalletSuccessSound(kind = "deposit") {
  if (kind === "withdraw") {
    playTones([
      { freq: 659.25, start: 0, duration: 0.12 },
      { freq: 783.99, start: 0.1, duration: 0.14 },
      { freq: 987.77, start: 0.22, duration: 0.28, volume: 0.24 },
    ]);
    return;
  }
  playTones([
    { freq: 523.25, start: 0, duration: 0.1 },
    { freq: 659.25, start: 0.08, duration: 0.12 },
    { freq: 783.99, start: 0.18, duration: 0.14 },
    { freq: 1046.5, start: 0.32, duration: 0.35, volume: 0.26 },
  ]);
}

export function unlockWalletSuccessAudio() {
  getCtx();
}
