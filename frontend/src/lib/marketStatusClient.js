/**
 * Fetch market session status for buy/sell/watchlist UI.
 * @param {string} segment equity|mcx|forex|comex|indices|us_stocks|crypto
 * @param {string} [apiBase]
 * @param {{ instrumentId?: number|string|null }} [opts]
 */
export async function fetchMarketStatus(segment = "equity", apiBase, opts = {}) {
  const base = apiBase || process.env.NEXT_PUBLIC_API_URL || "";
  const seg = encodeURIComponent(String(segment || "equity"));
  const params = new URLSearchParams({ segment: seg });
  const instrumentId = Number(opts?.instrumentId);
  if (Number.isFinite(instrumentId) && instrumentId > 0) {
    params.set("instrumentId", String(instrumentId));
  }
  try {
    const res = await fetch(`${base}/api/market-status?${params.toString()}`, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    return {
      open: !!data.open,
      canOpen: data.canOpen !== undefined ? !!data.canOpen : !!data.open,
      canClose: data.canClose !== undefined ? !!data.canClose : !!data.open,
      message: data.message || (data.open ? "Market open" : "Market closed"),
      reason: data.reason || null,
      cutoff: data.cutoff || null,
      window: data.window || null,
      session: data.session || null,
      customHours: !!data.customHours,
    };
  } catch {
    return {
      open: false,
      canOpen: false,
      canClose: false,
      message: "Unable to check market status",
      reason: "error",
      cutoff: null,
      window: null,
      session: null,
      customHours: false,
    };
  }
}

export function marketStatusBannerText(status) {
  if (!status) return "";
  if (status.canOpen) return status.message || "Market open";
  if (status.canClose && status.reason === "new_trade_cutoff") {
    return status.message || "New trades closed — exits still allowed";
  }
  return status.message || "Market closed";
}

function formatTimeLabel(value) {
  if (!value) return "";
  const raw = String(value).trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

/** Display helper for instrument custom hours in admin cards. */
export function formatInstrumentHours(inst) {
  if (!inst?.useCustomHours) return null;
  const start = formatTimeLabel(inst.marketStart);
  const end = formatTimeLabel(inst.marketEnd);
  if (!start || !end) return "Custom hours (incomplete)";
  return `${start} – ${end} IST`;
}
