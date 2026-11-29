/** Compute bid/ask spread from quote fields. */
export function computeSpread({ bid, ask, ltp }) {
  const b = bid != null ? Number(bid) : null;
  const a = ask != null ? Number(ask) : null;
  if (!Number.isFinite(b) || !Number.isFinite(a) || b <= 0 || a <= 0 || a < b) return null;
  const mid = ltp != null && Number.isFinite(Number(ltp)) ? Number(ltp) : (b + a) / 2;
  const abs = a - b;
  const pct = mid > 0 ? (abs / mid) * 100 : null;
  return { bid: b, ask: a, mid, abs, pct };
}

export function formatSpreadValue(n, currency = "₹", decimals = 2) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const num = Number(n);
  if (currency === "") {
    return num.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }
  return `${currency}${num.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}
