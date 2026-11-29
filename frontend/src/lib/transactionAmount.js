/** Transaction types where amount is money leaving the wallet (should display negative). */
const DEBIT_TYPES = new Set([
  "stock_buy",
  "option_buy",
  "option_gtt",
  "fd_invest",
  "wallet_withdraw",
  "admin_balance_debit",
  "crypto_buy",
  "intl_buy",
  "us_stock_buy",
]);

export function isDebitTransactionType(type) {
  if (!type) return false;
  if (DEBIT_TYPES.has(type)) return true;
  const t = String(type).toLowerCase();
  return t.includes("_buy") || t === "option_gtt";
}

/** Wallet / executed amounts are always INR on this platform (even crypto/intl/US soft-margin). */
export function walletCurrencySymbol() {
  return "₹";
}

function parseMarginFromDescription(desc) {
  if (!desc || typeof desc !== "string") return null;
  if (/margin\s+released/i.test(desc)) return null;
  const patterns = [
    /fixed\s+margin\s*[₹$]?\s*(\d+(?:\.\d+)?)/i,
    /\(\s*\d+(?:\.\d+)?x,\s*margin\s*[₹$]?\s*(\d+(?:\.\d+)?)\s*\)/i,
    /\d+(?:\.\d+)?x,\s*margin\s*[₹$]?\s*(\d+(?:\.\d+)?)/i,
  ];
  for (const re of patterns) {
    const m = desc.match(re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function parsePnlFromDescription(desc) {
  if (!desc || typeof desc !== "string") return null;
  const lossParen = desc.match(/\(\s*Loss\s*[₹$]?\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (lossParen) {
    const n = Math.abs(Number(lossParen[1]));
    return Number.isFinite(n) ? -n : null;
  }
  const profitParen = desc.match(/\(\s*Profit\s*[₹$]?\s*(-?\d+(?:\.\d+)?)\s*\)/i);
  if (profitParen) {
    const n = Math.abs(Number(profitParen[1]));
    return Number.isFinite(n) ? n : null;
  }
  const pnlColon = desc.match(/(?:P&L|PnL|MTM|Realized P&L)\s*:?\s*[₹$]?\s*(-?\d+(?:\.\d+)?)/i);
  if (pnlColon) {
    const n = Number(pnlColon[1]);
    return Number.isFinite(n) ? n : null;
  }
  const profitFlat = desc.match(/Profit\s*[₹$]?\s*(-?\d+(?:\.\d+)?)/i);
  if (profitFlat && !/\bloss\b/i.test(desc.slice(0, profitFlat.index || 0))) {
    const n = Math.abs(Number(profitFlat[1]));
    return Number.isFinite(n) ? n : null;
  }
  const lossFlat = desc.match(/\bLoss\s*[₹$]?\s*(-?\d+(?:\.\d+)?)/i);
  if (lossFlat) {
    const n = Math.abs(Number(lossFlat[1]));
    return Number.isFinite(n) ? -n : null;
  }
  return null;
}

function parseCloseSignFromTitle(title) {
  if (!title || typeof title !== "string") return null;
  const t = title.toLowerCase();
  if (/\bloss\b/.test(t)) return -1;
  if (/\bprofit\b/.test(t)) return 1;
  return null;
}

function isGttExitFill(type, description, amount) {
  if (String(type || "").toLowerCase() !== "option_gtt_exec") return false;
  const n = Number(amount);
  if (Number.isFinite(n) && Math.abs(n) > 0.0000001) return false;
  const d = String(description || "").toLowerCase();
  return /exited|covered/.test(d);
}

function isOpenStyleType(type, description) {
  const t = String(type || "").toLowerCase();
  if (t.includes("_close") || t === "portfolio_square_off") return false;
  // Option sell always opens/adds to a short — margin is blocked, not realized P&L.
  if (t === "option_sell") return true;
  if (t.includes("_buy") || t === "option_gtt" || t.includes("gtt")) return true;
  if (t.includes("_sell") && /short|open|sold\s+\d/i.test(description || "")) return true;
  return false;
}

function isCloseStyleType(type) {
  const t = String(type || "").toLowerCase();
  return t.includes("_close") || t === "portfolio_square_off" || t.includes("square");
}

export function isCloseStyleTypeStrict(type, title) {
  const t = String(type || "").toLowerCase();
  const blob = `${title || ""}`.toLowerCase();
  if (t.includes("_close") || t === "portfolio_square_off") return true;
  if (t === "crypto_close" || t === "intl_close") return true;
  if (t === "stock_sell" && (blob.includes("profit") || blob.includes("loss"))) return true;
  if (t === "stock_buy" && blob.includes("cover")) return true;
  if (t === "us_stock_sell" && (blob.includes("profit") || blob.includes("loss"))) return true;
  if (t === "us_stock_buy" && blob.includes("cover")) return true;
  if (t === "option_gtt_exec" && (blob.includes("profit") || blob.includes("loss") || blob.includes("stop"))) {
    return true;
  }
  return false;
}

/** Margin unblocked on position close (soft margin — not always a wallet credit). */
export function parseMarginReleased(description) {
  if (!description || typeof description !== "string") return null;
  const m = description.match(/margin\s+released\s*:?\s*[₹$]?\s*(\d+(?:\.\d+)?)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function formatMarginReturnedLine(description) {
  const n = parseMarginReleased(description);
  if (n == null) return null;
  const sym = walletCurrencySymbol();
  const formatted = n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Margin +${sym}${formatted} returned`;
}

/**
 * Normalize stored amount for display.
 * Soft-margin opens often store 0 — recover margin (or P&L) from description.
 */
export function displayTransactionAmount(amount, type, description, title) {
  const n = Number(amount);
  if (Number.isFinite(n) && Math.abs(n) > 0.0000001) {
    if (isDebitTransactionType(type) && n > 0) return -n;
    return n;
  }

  if (isOpenStyleType(type, description)) {
    const margin = parseMarginFromDescription(description);
    if (margin != null) return -margin;
  }

  const pnl = parsePnlFromDescription(description);
  if (pnl != null) return pnl;

  if (isCloseStyleType(type)) {
    const sign = parseCloseSignFromTitle(title);
    if (sign != null) return 0;
  }

  if (Number.isFinite(n) && Math.abs(n) < 0.0000001 && isCloseStyleTypeStrict(type, title)) {
    return 0;
  }

  return null;
}

export function formatSignedAmount(amount, type, description, title) {
  if (isGttExitFill(type, description, amount)) {
    return null;
  }

  const n = displayTransactionAmount(amount, type, description, title);

  if (n == null) return "Neutral";
  if (Math.abs(n) < 0.0000001) {
    if (isCloseStyleTypeStrict(type, title)) {
      const sign = parseCloseSignFromTitle(title);
      const formatted = walletCurrencySymbol() + "0.00";
      if (sign === -1) return "−" + formatted;
      return "+" + formatted;
    }
    return "Neutral";
  }

  const stored = Number(amount);
  const recoveredFromMargin =
    (!Number.isFinite(stored) || Math.abs(stored) < 0.0000001) &&
    parseMarginFromDescription(description) != null &&
    isOpenStyleType(type, description);

  const formatted =
    walletCurrencySymbol() +
    Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (recoveredFromMargin) return `Margin −${formatted}`;
  return (n >= 0 ? "+" : "−") + formatted;
}

export function amountColorClass(amount, type, description, title) {
  if (isGttExitFill(type, description, amount)) {
    return "text-zinc-500 dark:text-zinc-400";
  }
  const n = displayTransactionAmount(amount, type, description, title);
  if (n == null) return "text-zinc-500 dark:text-zinc-400";
  if (n > 0) return "text-emerald-600 dark:text-emerald-400";
  if (n < 0) return "text-red-600 dark:text-red-400";
  if (isCloseStyleTypeStrict(type, title)) {
    const sign = parseCloseSignFromTitle(title);
    if (sign === -1) return "text-red-600 dark:text-red-400";
    return "text-emerald-600 dark:text-emerald-400";
  }
  return "text-zinc-500 dark:text-zinc-400";
}
