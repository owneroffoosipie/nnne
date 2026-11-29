export function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtPct(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  if (isNaN(num)) return "—";
  return (num >= 0 ? "+" : "") + num.toFixed(2) + "%";
}

export function fmtQuote(n) {
  if (n == null || n === "" || Number(n) === 0) return "—";
  return fmt(n);
}
