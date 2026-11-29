/** True when a watchlist row is an NFO index spot (Nifty, Bank Nifty, Sensex). */
export function isNfoIndexWatchlistItem(item) {
  if (!item) return false;
  const type = String(item.instrumentType || item.type || "").toLowerCase();
  const opt = String(item.optionType ?? "").toUpperCase();
  return type === "index" || opt === "IDX";
}

/** Client-side normalization for index rows returned before backend enrichment. */
export function normalizeWatchlistItem(item) {
  if (!item || item.strikeId != null) return item;
  const opt = String(item.optionType ?? "").toUpperCase();
  if (opt === "CE" || opt === "PE") return item;
  const type = String(item.instrumentType || item.type || "").toLowerCase();
  if (type === "index") {
    return {
      ...item,
      instrumentType: "index",
      optionType: opt === "FUT" ? "FUT" : "IDX",
    };
  }
  return item;
}

export function resolveWatchlistOptionType(item) {
  if (!item) return null;
  const opt = String(item.optionType ?? item.type ?? "").toUpperCase();
  if (opt === "IDX" || opt === "FUT" || opt === "CE" || opt === "PE") return opt;
  if (isNfoIndexWatchlistItem(item)) return "IDX";
  return item.optionType ?? item.type ?? null;
}
