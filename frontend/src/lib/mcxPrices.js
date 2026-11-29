/** Nearest (current/upcoming) expiry for an MCX option instrument. */
export function nearestOptionExpiry(inst) {
  const expiries = [...(inst?.expires || [])].sort((a, b) => {
    const da = String(a.expiryDate || a.expiry_date || "").slice(0, 10);
    const db = String(b.expiryDate || b.expiry_date || "").slice(0, 10);
    return da.localeCompare(db);
  });
  if (!expiries.length) return null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const upcoming = expiries.find((e) => {
    const d = String(e.expiryDate || e.expiry_date || "").slice(0, 10);
    return d && d >= today;
  });
  return upcoming || expiries[expiries.length - 1];
}

export function siblingMcxFutureInstrument(inst, allInstruments = []) {
  const name = String(inst?.name || "").trim().toUpperCase();
  if (!name || !Array.isArray(allInstruments)) return null;
  return (
    allInstruments.find(
      (i) =>
        i.is_active !== 0 &&
        (i.is_mcx || i.isMcx) &&
        (i.is_future || i.isFuture) &&
        String(i.name || "").trim().toUpperCase() === name
    ) || null
  );
}

/**
 * Future token for MCX list / header — prefer live sibling future (e.g. GOLD FUT)
 * when the options row's nearest expiry token is missing or stale.
 */
export function resolveMcxDisplayFutureToken(inst, allInstruments = [], { preferSibling = false } = {}) {
  const sibling = siblingMcxFutureInstrument(inst, allInstruments);
  if (preferSibling && sibling) {
    return futureTokenFromExpiry(nearestOptionExpiry(sibling));
  }
  const own = futureTokenFromExpiry(nearestOptionExpiry(inst));
  if (own) return own;
  if (sibling) return futureTokenFromExpiry(nearestOptionExpiry(sibling));
  return null;
}

/** MCX options rows use sibling future contract when one exists (same name). */
export function resolveMcxListFutureToken(inst, allInstruments = []) {
  const isOptionsRow = inst && (inst.is_mcx || inst.isMcx) && !(inst.is_future || inst.isFuture);
  return resolveMcxDisplayFutureToken(inst, allInstruments, {
    preferSibling: isOptionsRow && !!siblingMcxFutureInstrument(inst, allInstruments),
  });
}

export function futureTokenFromExpiry(expiry) {
  if (!expiry) return null;
  const tok = expiry.futureToken ?? expiry.future_token;
  return tok != null && String(tok).trim() !== "" ? String(tok).trim() : null;
}

export function mcxSpotToken(inst) {
  const tok = inst?.instrument_token ?? inst?.instrumentToken;
  return tok != null && String(tok).trim() !== "" ? String(tok).trim() : null;
}

export function fmtMcxPrice(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return Number.isNaN(num)
    ? "—"
    : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
