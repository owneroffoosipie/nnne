/** Per-browser admin alert prefs for new deposit / withdrawal requests. */

export const ADMIN_ALERTS_STORAGE_KEY = "admin_request_alerts_v1";
export const ADMIN_ALERTS_CHANGED = "admin-request-alerts-changed";

export const ALERT_INTERVALS = [
  { id: "fast", label: "Fast", hint: "Every 10 seconds", ms: 10000 },
  { id: "normal", label: "Normal", hint: "Every 20 seconds", ms: 20000 },
  { id: "slow", label: "Slow", hint: "Every 45 seconds", ms: 45000 },
];

export const ALERT_SOUNDS = [
  { id: "chime", label: "Chime", hint: "Short soft tone" },
  { id: "alarm", label: "Alarm", hint: "Longer alert (~3s)" },
];

const DEFAULT_PREFS = {
  enabled: true,
  sound: true,
  soundStyle: "alarm",
  interval: "normal",
};

function normalizePrefs(raw) {
  const interval = ALERT_INTERVALS.some((i) => i.id === raw?.interval)
    ? raw.interval
    : DEFAULT_PREFS.interval;
  const soundStyle = ALERT_SOUNDS.some((s) => s.id === raw?.soundStyle)
    ? raw.soundStyle
    : DEFAULT_PREFS.soundStyle;
  return {
    enabled: raw?.enabled !== false,
    sound: raw?.sound !== false,
    soundStyle,
    interval,
  };
}

export function readAdminAlertPrefs() {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_ALERTS_STORAGE_KEY) || "null");
    return normalizePrefs(raw || DEFAULT_PREFS);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writeAdminAlertPrefs(partial) {
  const next = normalizePrefs({ ...readAdminAlertPrefs(), ...partial });
  localStorage.setItem(ADMIN_ALERTS_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(ADMIN_ALERTS_CHANGED, { detail: next }));
  return next;
}

export function getAlertIntervalMs(prefs = readAdminAlertPrefs()) {
  return ALERT_INTERVALS.find((i) => i.id === prefs.interval)?.ms
    ?? ALERT_INTERVALS.find((i) => i.id === "normal").ms;
}

let sharedAudioCtx = null;

export function unlockAdminAlertAudio() {
  if (typeof window === "undefined") return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume().catch(() => {});
  } catch {
    /* ignore */
  }
}

function getAudioCtx() {
  if (typeof window === "undefined") return null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(tones, { type = "sine" } = {}) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  for (const { freq, start, duration, volume = 0.18, wave = type } of tones) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = wave;
    osc.frequency.value = freq;
    const startAt = t0 + start;
    const endAt = startAt + duration;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.01), startAt + 0.02);
    gain.gain.setValueAtTime(Math.max(volume, 0.01), Math.max(startAt + 0.02, endAt - 0.05));
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.start(startAt);
    osc.stop(endAt + 0.01);
  }
}

/** Short soft chime — deposit (ascending) */
function playDepositChime() {
  playToneSequence([
    { freq: 523.25, start: 0, duration: 0.14 },
    { freq: 659.25, start: 0.14, duration: 0.16 },
    { freq: 783.99, start: 0.3, duration: 0.22 },
  ]);
}

/** Short soft chime — withdrawal (descending) */
function playWithdrawalChime() {
  playToneSequence([
    { freq: 784, start: 0, duration: 0.14, volume: 0.2 },
    { freq: 587.33, start: 0.15, duration: 0.16, volume: 0.18 },
    { freq: 440, start: 0.32, duration: 0.24, volume: 0.16 },
  ]);
}

/**
 * Longer alarm-style pattern (~3s): repeating dual-tone pulses.
 * Deposit uses higher pair; withdrawal uses lower pair so they stay distinct.
 */
function playAlarmPattern(kind) {
  const hi = kind === "deposit" ? 880 : 740;
  const lo = kind === "deposit" ? 660 : 520;
  const tones = [];
  // 6 pulses ≈ 3 seconds
  for (let i = 0; i < 6; i += 1) {
    const base = i * 0.5;
    tones.push(
      { freq: hi, start: base, duration: 0.18, volume: 0.22, wave: "square" },
      { freq: lo, start: base + 0.2, duration: 0.18, volume: 0.2, wave: "square" },
    );
  }
  playToneSequence(tones, { type: "square" });
}

/** Play alert for kind ("deposit" | "withdrawal") using prefs soundStyle. */
export function playAlertSound(kind, soundStyle) {
  const style = soundStyle || readAdminAlertPrefs().soundStyle || "alarm";
  if (style === "chime") {
    if (kind === "withdrawal") playWithdrawalChime();
    else playDepositChime();
    return;
  }
  playAlarmPattern(kind === "withdrawal" ? "withdrawal" : "deposit");
}

/** @deprecated prefer playAlertSound — kept for any external callers */
export function playDepositAlertSound(soundStyle) {
  playAlertSound("deposit", soundStyle);
}

/** @deprecated prefer playAlertSound */
export function playWithdrawalAlertSound(soundStyle) {
  playAlertSound("withdrawal", soundStyle);
}

/** Approximate duration before a second alert sound should start. */
export function getAlertSoundGapMs(soundStyle) {
  return (soundStyle || readAdminAlertPrefs().soundStyle) === "alarm" ? 3200 : 500;
}

export function formatAlertAmount(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}
