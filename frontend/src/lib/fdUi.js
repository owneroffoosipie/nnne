export const FREQ_LABELS = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };
export const FREQ_UPPER = { daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" };

export function fmtCurrency(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return Number.isNaN(num) ? "—" : `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatFdDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getEstimatePeriods(freq) {
  const f = (freq || "monthly").toLowerCase();
  const in1Month = { daily: 30, weekly: 4, monthly: 1, yearly: 1 / 12 }[f] ?? 1;
  const in1Year = { daily: 365, weekly: 52, monthly: 12, yearly: 1 }[f] ?? 12;
  return { in1Month, in1Year };
}

export function earnPerPeriod(amount, returnPct) {
  const amt = Number(amount);
  const pct = Number(returnPct);
  if (!Number.isFinite(amt) || !Number.isFinite(pct)) return 0;
  return amt * (pct / 100);
}

export function buildQuickAmounts(minInv, maxInv, balance) {
  const min = Number(minInv) || 0;
  const max = Math.min(Number(maxInv) || 0, Number(balance) || 0);
  const candidates = [min, 5000, 10000, 25000, 50000, 100000, max].filter(
    (v) => Number.isFinite(v) && v >= min && v <= max
  );
  return [...new Set(candidates)].sort((a, b) => a - b).slice(0, 5);
}
