/** Client helpers for the strict CE↔PE no-hedging rule (mirrors backend). */

export function oppositeOptionType(optionType) {
  const ot = String(optionType || "").toUpperCase();
  if (ot === "CE") return "PE";
  if (ot === "PE") return "CE";
  return null;
}

export function hedgeBlockMessage({ optionType, oppositeType, displayName, expiryDate } = {}) {
  const want = String(optionType || "").toUpperCase() === "CE" ? "CALL (CE)" : "PUT (PE)";
  const have = String(oppositeType || "").toUpperCase() === "CE" ? "CALL (CE)" : "PUT (PE)";
  const name = displayName ? ` on ${displayName}` : "";
  const exp = expiryDate ? ` (expiry ${expiryDate})` : "";
  return (
    `No-hedging rule: you already have an open ${have} position${name}${exp}. ` +
    `${want} trades for the same instrument and expiry are blocked until that position is closed or settled.`
  );
}

/**
 * Local check against open positions that include expireId/expiryDate.
 * Returns { blocked, message, conflict } or { blocked: false }.
 */
export function checkOptionHedgeLocal(positions, { optionInstrumentId, strikeId, optionType, expireId, expiryDate }) {
  const ot = String(optionType || "").toUpperCase();
  const opposite = oppositeOptionType(ot);
  if (!opposite || (ot !== "CE" && ot !== "PE")) return { blocked: false };

  const oid = Number(optionInstrumentId);
  const wantExpire = Number(expireId);
  const wantExpiry = expiryDate ? String(expiryDate).slice(0, 10) : null;

  for (const p of positions || []) {
    const pot = String(p.optionType || p.option_type || "").toUpperCase();
    if (pot !== opposite) continue;
    if (Number(p.optionInstrumentId ?? p.option_instrument_id) !== oid) continue;
    const pExpire = Number(p.expireId ?? p.expire_id);
    const pExpiry = p.expiryDate || p.expiry_date ? String(p.expiryDate || p.expiry_date).slice(0, 10) : null;
    const sameExpire =
      (Number.isFinite(wantExpire) && wantExpire > 0 && pExpire === wantExpire) ||
      (wantExpiry && pExpiry && wantExpiry === pExpiry) ||
      // Fallback: same strike's expiry is unknown locally — match instrument only if expire missing on both
      (!wantExpire && !wantExpiry && !pExpire && !pExpiry && Number(p.strikeId ?? p.strike_id) === Number(strikeId));
    if (!sameExpire) continue;
    return {
      blocked: true,
      message: hedgeBlockMessage({
        optionType: ot,
        oppositeType: opposite,
        displayName: p.displayName || p.display_name,
        expiryDate: pExpiry || wantExpiry,
      }),
      conflict: p,
    };
  }
  return { blocked: false };
}

/** Server-authoritative hedge check. */
export async function fetchOptionHedgeCheck({
  apiBase = "",
  token,
  optionInstrumentId,
  strikeId,
  optionType,
}) {
  const ot = String(optionType || "").toUpperCase();
  if (ot !== "CE" && ot !== "PE") return { blocked: false, message: null };
  const qs = new URLSearchParams({
    optionInstrumentId: String(optionInstrumentId),
    strikeId: String(strikeId),
    optionType: ot,
  });
  const res = await fetch(`${apiBase}/api/user/options/hedge-check?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { blocked: false, message: null, error: data.error || "Hedge check failed" };
  }
  return {
    blocked: !!data.blocked,
    message: data.message || null,
    conflict: data.conflict || null,
    code: data.code || null,
  };
}
