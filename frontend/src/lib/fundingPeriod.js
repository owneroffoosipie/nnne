/** Today's date in IST as YYYY-MM-DD */
export function todayIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function shiftIstDate(dateStr, deltaDays) {
  const [y, m, d] = String(dateStr || "").split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const utc = Date.UTC(y, m - 1, d + deltaDays, 6, 30, 0);
  return new Date(utc).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export const FUNDING_PERIODS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Custom" },
];

export function resolveFundingPeriodDates(period, customFrom = "", customTo = "") {
  const today = todayIst();
  switch (period) {
    case "all":
      return { from: "", to: "", label: "All time" };
    case "today":
      return { from: today, to: today, label: "Today" };
    case "7d":
      return { from: shiftIstDate(today, -6), to: today, label: "Last 7 days" };
    case "30d":
      return { from: shiftIstDate(today, -29), to: today, label: "Last 30 days" };
    case "month": {
      const [y, m] = today.split("-");
      return { from: `${y}-${m}-01`, to: today, label: "This month" };
    }
    case "custom": {
      const from = customFrom || "";
      const to = customTo || today;
      const label =
        from && to ? (from === to ? from : `${from} → ${to}`) : from || to || "Custom range";
      return { from, to, label };
    }
    default:
      return { from: shiftIstDate(today, -29), to: today, label: "Last 30 days" };
  }
}

export function fmtFundingMoney(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  if (!Number.isFinite(num)) return "—";
  return `₹${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
