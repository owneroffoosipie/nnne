import {
  amountColorClass,
  displayTransactionAmount,
  formatSignedAmount,
  isCloseStyleTypeStrict,
  isDebitTransactionType,
} from "@/lib/transactionAmount";
import { normalizeWalletDescription } from "@/lib/portfolioQuantity";

function fmtPrice(n) {
  if (n == null || !Number.isFinite(Number(n))) return null;
  return Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function inferInstrumentFromTitle(title) {
  const t = String(title || "").trim();
  if (!t) return null;
  if (/^(option|stock|crypto|international|us stock|limit order)/i.test(t)) return null;
  return t.length > 2 ? t : null;
}

export function isGenericOrderTitle(title) {
  const t = String(title || "").trim();
  if (!t) return true;
  return /^(option|stock|crypto|international|us stock)\s+(buy|sell|close|short)/i.test(t)
    || /^limit order executed/i.test(t)
    || /\((profit|loss|admin)\s*booked\)/i.test(t)
    || /\((profit|loss)\)/i.test(t);
}

function parseInstrument(description) {
  const desc = String(description || "");
  const patterns = [
    /\s+of\s+(.+?)\s+@\s*[₹$]/i,
    /(?:Bought|Sold)\s+[\d.]+\s+lot\(s\)\s+(?:BUY|SELL)\s+(.+?)\s+@\s/i,
    /(?:Short|Bought|Sold)\s+[\d.]+\s+share(?:s)?\s+of\s+(.+?)\s+@\s/i,
    /Closed\s+[\d.]+\s+lot\(s\)\s+(?:BUY|SELL)\s+(.+?)\s+@\s/i,
    /Closed\s+[\d.]+\s+lot\(s\)\s+(?:short\s+of|of)\s+(.+?)\s+@\s/i,
    /Closed(?:\s+positions)?:\s*(.+?)(?:\.|$)/i,
  ];
  for (const re of patterns) {
    const m = desc.match(re);
    if (m?.[1]) {
      const name = m[1].trim().replace(/\.$/, "");
      if (name.length > 0 && !/^remaining/i.test(name)) return name;
    }
  }
  return null;
}

function parseSize(description, type) {
  const desc = String(description || "");
  const closeLot = desc.match(/Closed\s+([\d.]+)\s+lot/i);
  if (closeLot) return { qty: closeLot[1], unit: "lot" };
  const lot = desc.match(/(?:Bought|Sold|Added|Short)\s+([\d.]+)\s+lot/i);
  if (lot) return { qty: lot[1], unit: "lot" };
  const limitLot = desc.match(/bought\s+([\d.]+)\s+lot|sold\s+([\d.]+)\s+lot/i);
  if (limitLot) return { qty: limitLot[1] || limitLot[2], unit: "lot" };
  const shares = desc.match(/(?:Short|Bought|Sold)\s+([\d.]+)\s+share/i);
  if (shares) return { qty: shares[1], unit: "share" };
  const t = String(type || "").toLowerCase();
  if (t.includes("stock")) return null;
  return null;
}

function parsePrice(description, executionPrice) {
  if (executionPrice != null && Number.isFinite(Number(executionPrice))) {
    return Number(executionPrice);
  }
  const m = String(description || "").match(/@\s*[₹$]\s*(\d+(?:\.\d+)?)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function segmentFromType(type) {
  const t = String(type || "").toLowerCase();
  if (t.startsWith("crypto")) return "CRY";
  if (t.startsWith("stock") || t.startsWith("us_stock")) return "NSE";
  if (t.startsWith("intl")) return "INTL";
  if (t === "portfolio_square_off") return "SQ";
  if (t.includes("option") || t.includes("gtt")) return "OPT";
  return "TRD";
}

function isGttExitOnly(type, description, amount) {
  if (String(type || "").toLowerCase() !== "option_gtt_exec") return false;
  const n = Number(amount);
  if (Number.isFinite(n) && Math.abs(n) > 0.0001) return false;
  return /exited|covered/i.test(String(description || ""));
}

/** BUY | SELL | CLOSE | LIMIT | SQOFF */
export function orderActionCode(type, title, description) {
  const t = String(type || "").toLowerCase();
  const ttl = String(title || "");

  if (t === "portfolio_square_off") return "SQOFF";
  if (t.includes("_close") || t === "crypto_close" || t === "intl_close") return "CLOSE";
  if (t === "option_gtt_exec") {
    if (/profit|loss|stop/i.test(ttl)) return "CLOSE";
    return ttl.toLowerCase().includes("sell") ? "LIMIT SELL" : "LIMIT BUY";
  }
  if (t.includes("_buy") || (t.includes("sell") && /cover|profit|loss/i.test(ttl))) {
    if (/profit|loss/i.test(ttl) && t === "stock_sell") return "CLOSE";
    if (/cover/i.test(ttl) || /cover/i.test(description || "")) return "BUY";
    return "BUY";
  }
  if (t.includes("_sell")) return "SELL";
  return "TRADE";
}

function actionBadgeClass(code) {
  const c = code.toUpperCase();
  if (c === "BUY" || c === "LIMIT BUY") return "text-emerald-600 dark:text-emerald-400";
  if (c === "SELL" || c === "LIMIT SELL") return "text-red-500 dark:text-red-400";
  if (c === "CLOSE") return "text-primary";
  if (c === "SQOFF") return "text-amber-600 dark:text-amber-400";
  return "text-zinc-600 dark:text-zinc-300";
}

function limitBadgeClass() {
  return "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300";
}

/**
 * One summary object per row — drives portfolio-style list UI.
 */
export function summarizeExecutedOrder(order) {
  const { type, title, description, amount, executionPrice, createdAt } = order;
  const action = orderActionCode(type, title, description);
  const instrument =
    parseInstrument(description) ||
    (String(type) === "portfolio_square_off" ? "Multiple positions" : null) ||
    null;

  const instrumentName =
    instrument && instrument.length > 0
      ? instrument
      : inferInstrumentFromTitle(title) || "Unknown instrument";

  const size = parseSize(description, type);
  const qtyLabel =
    size != null
      ? `${size.qty} ${size.unit}${Number(size.qty) === 1 ? "" : "s"}`
      : null;

  const price = parsePrice(description, executionPrice);
  const segment = segmentFromType(type);

  const time =
    createdAt && !Number.isNaN(new Date(createdAt).getTime())
      ? new Date(createdAt).toLocaleTimeString("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        })
      : null;

  const isClose = isCloseStyleTypeStrict(type, title) || action === "CLOSE" || action === "SQOFF";
  const gttFillOnly = isGttExitOnly(type, description, amount);

  let rightValue = "—";
  let rightClass = "text-zinc-500 dark:text-zinc-400";

  if (gttFillOnly) {
    rightValue = "Filled";
    rightClass = "text-zinc-600 dark:text-zinc-300";
  } else if (isClose || action === "SQOFF") {
    const formatted = formatSignedAmount(amount, type, description, title);
    rightValue = formatted === "Neutral" || formatted == null ? "₹0.00" : formatted;
    rightClass = amountColorClass(amount, type, description, title);
  } else {
    const formatted = formatSignedAmount(amount, type, description, title);
    const n = displayTransactionAmount(amount, type, description, title);
    if (formatted && formatted !== "Neutral") {
      rightValue = formatted.replace(/^Margin\s+/, "");
      rightClass = "text-zinc-700 dark:text-zinc-200";
    } else if (n != null && Math.abs(n) > 0.0001) {
      rightValue = `−₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      rightClass = "text-zinc-700 dark:text-zinc-200";
    } else {
      rightValue = "Filled";
      rightClass = "text-zinc-600 dark:text-zinc-300";
    }
  }

  const footerLeft = segment;
  const footerRightParts = [];
  if (!isClose && !gttFillOnly && (isDebitTransactionType(type) || String(type).includes("_buy") || String(type).includes("_sell"))) {
    footerRightParts.push("Margin blocked");
  } else if (isClose) {
    footerRightParts.push("Realized P&L");
  }
  if (time) footerRightParts.push(time);

  const descriptionText = formatOrderDescription(description);

  return {
    action,
    actionClass: actionBadgeClass(action),
    limitBadge: String(action).includes("LIMIT") ? limitBadgeClass() : null,
    instrument: instrumentName,
    qtyLabel,
    price,
    priceFmt: price != null ? fmtPrice(price) : null,
    segment,
    footerLeft,
    footerRight: footerRightParts.join(" · "),
    rightValue,
    rightClass,
    isClose,
    description: descriptionText,
    title: String(title || "").trim() || null,
  };
}

export function formatOrderDescription(description) {
  const d = normalizeWalletDescription(String(description || "").trim());
  return d.length > 0 ? d : null;
}

export function orderDayKey(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function orderDayLabel(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "Unknown";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (orderDayKey(d) === orderDayKey(today)) return "Today";
  if (orderDayKey(d) === orderDayKey(yesterday)) return "Yesterday";
  return d.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function groupOrdersByDay(orders) {
  const groups = [];
  let currentKey = null;
  for (const order of orders) {
    const key = orderDayKey(order.createdAt);
    if (key !== currentKey) {
      groups.push({ key, label: orderDayLabel(order.createdAt), items: [order] });
      currentKey = key;
    } else {
      groups[groups.length - 1].items.push(order);
    }
  }
  return groups;
}