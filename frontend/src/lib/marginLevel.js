/** Margin Level = (Equity / Used Margin) × 100 */
export function computeMarginLevel(equity, usedMargin, apiLevel = null) {
  if (apiLevel != null && apiLevel !== "") {
    const v = Number(apiLevel);
    if (Number.isFinite(v)) return v;
  }
  const used = Number(usedMargin) || 0;
  if (used <= 0) return null;
  const eq = Number(equity) || 0;
  return (eq / used) * 100;
}

export function formatMarginLevel(level) {
  if (level == null || !Number.isFinite(Number(level))) return "—";
  return `${Number(level).toFixed(1)}%`;
}
