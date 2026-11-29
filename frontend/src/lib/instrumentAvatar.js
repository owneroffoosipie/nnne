/** 1–2 letter initials for stocks, indices, crypto, etc. */
export function getInstrumentInitials(symbol) {
  if (symbol == null || symbol === "") return "—";
  const raw = String(symbol).trim();
  const base = raw.split(/[\s/]+/)[0] || raw;
  const cleaned = base.replace(/[^a-zA-Z0-9]/g, "");
  if (!cleaned) return raw.slice(0, 2).toUpperCase() || "—";
  if (cleaned.length === 1) return cleaned.toUpperCase();
  return cleaned.slice(0, 2).toUpperCase();
}

const AVATAR_PALETTES = [
  ["#4f46e5", "#7c3aed"],
  ["#0284c7", "#0891b2"],
  ["#059669", "#0d9488"],
  ["#d97706", "#ea580c"],
  ["#db2777", "#e11d48"],
  ["#2563eb", "#1d4ed8"],
  ["#7c3aed", "#9333ea"],
  ["#475569", "#334155"],
  ["#0f766e", "#047857"],
  ["#b45309", "#c2410c"],
];

/** Stable gradient pair from symbol — same symbol always gets same colors. */
export function getInstrumentAvatarGradient(symbol) {
  const str = String(symbol || "?");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const [from, to] = AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
  return { from, to };
}
