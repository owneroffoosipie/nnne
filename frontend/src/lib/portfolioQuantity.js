import { formatOptionLots } from "@/lib/optionLots";

function isShareBased(item) {
  return item?.assetType === "stock" || item?.kind === "stock";
}

function formatLotsValue(lots, item) {
  const n = Math.abs(Number(lots) || 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (
    item?.kind === "option" ||
    item?.assetType === "option" ||
    item?.assetType === "future" ||
    item?.assetType === "index"
  ) {
    return formatOptionLots(n);
  }
  if (Number.isInteger(n)) return String(n);
  return n.toLocaleString("en-IN", { maximumFractionDigits: 8 });
}

/** Human-readable open-position quantity (lots + qty, not raw contract units labeled as lots). */
export function formatPortfolioQuantity(item) {
  if (!item) return "—";

  const isShort = String(item.side || "").toUpperCase() === "SELL" || Number(item.quantity) < 0;
  const shortPrefix = isShort ? "Short · " : "";

  if (isShareBased(item)) {
    const qty = Math.abs(Number(item.quantity) || 0);
    return `${shortPrefix}${qty.toLocaleString("en-IN")} ${qty === 1 ? "share" : "shares"}`;
  }

  const lots = Math.abs(Number(item.lots));
  const lotSize = Number(item.lotSize) || 1;
  const units = Math.abs(Number(item.quantity) || (Number.isFinite(lots) ? lots * lotSize : 0));

  if (!Number.isFinite(lots) || lots <= 0) {
    return `${shortPrefix}${units.toLocaleString("en-IN")} qty`;
  }

  const lotsStr = formatLotsValue(lots, item);
  const lotWord = lots === 1 ? "lot" : "lots";

  if (lotSize > 1) {
    return `${shortPrefix}${lotsStr} ${lotWord} · ${units.toLocaleString("en-IN")} qty`;
  }

  return `${shortPrefix}${lotsStr} ${lotWord}`;
}

/** Wallet amounts and fill prices on this platform are shown in INR. */
export function walletDisplaySymbol() {
  return "₹";
}

/** Normalize legacy $ amounts in transaction descriptions for display. */
export function normalizeWalletDescription(text) {
  if (!text || typeof text !== "string") return text;
  return text.replace(/\$/g, "₹");
}
