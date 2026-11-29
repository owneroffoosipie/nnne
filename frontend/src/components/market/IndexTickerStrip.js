"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import { IndexTickerCard } from "@/components/market/MarketQuoteList";

const INDEX_ORDER = ["NIFTY", "BANKNIFTY", "SENSEX", "FINNIFTY", "MIDCP", "S&P", "NASDAQ", "DOW"];
const COLLAPSE_KEY = "wl_index_ticker_collapsed";

function indexRank(name) {
  const upper = String(name || "").toUpperCase();
  for (let i = 0; i < INDEX_ORDER.length; i += 1) {
    if (upper.includes(INDEX_ORDER[i].replace("&", ""))) return i;
    if (upper.includes(INDEX_ORDER[i])) return i;
  }
  return 99;
}

function shortLabel(raw) {
  const label = String(raw || "").trim();
  if (!label) return "—";
  const upper = label.toUpperCase();
  if (upper.includes("BANKNIFTY") || upper.includes("BANK NIFTY")) return "BANK NIFTY";
  if (upper.includes("FINNIFTY")) return "FINNIFTY";
  if (upper.includes("SENSEX")) return "SENSEX";
  if (upper.includes("NIFTY")) return "NIFTY 50";
  if (upper.includes("NASDAQ") || upper.includes("NAS100")) return "NASDAQ";
  if (upper.includes("SPX") || upper.includes("S&P") || upper.includes("SP500")) return "S&P 500";
  if (upper.includes("DOW") || upper.includes("US30")) return "DOW JONES";
  return label.length > 14 ? `${label.slice(0, 12)}…` : label;
}

/**
 * Horizontal index cards for Watchlist / Markets — collapsible.
 */
export default function IndexTickerStrip({ className = "", limit = 4, collapsible = true }) {
  const [items, setItems] = useState([]);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!collapsible) return;
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, [collapsible]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/option-instruments").then((r) => safeJson(r, {})).catch(() => ({})),
      fetch("/api/indices-instruments").then((r) => safeJson(r, {})).catch(() => ({})),
    ]).then(([options, indices]) => {
      if (cancelled) return;
      const out = [];
      (options?.instruments || []).forEach((i) => {
        if (i.is_active === 0 || i.is_mcx) return;
        const tok = i.instrument_token || i.instrumentToken;
        if (!tok) return;
        const name = i.name || i.symbol || "";
        if (String(i.instrument_type || i.type || "").toUpperCase() === "INDEX" || /nifty|sensex|bank/i.test(name)) {
          out.push({
            key: `opt-${i.id}`,
            label: shortLabel(name),
            token: String(tok),
            currency: "₹",
            rank: indexRank(name),
          });
        }
      });
      (indices?.instruments || []).forEach((i) => {
        if (i.is_active === 0) return;
        const tok = i.instrumentToken || i.instrument_token;
        if (!tok) return;
        const name = i.symbol || i.name || "";
        out.push({
          key: `idx-${i.id}`,
          label: shortLabel(name),
          token: String(tok),
          currency: "",
          rank: indexRank(name),
        });
      });
      out.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
      const seen = new Set();
      const unique = [];
      for (const row of out) {
        if (seen.has(row.label)) continue;
        seen.add(row.label);
        unique.push(row);
        if (unique.length >= limit) break;
      }
      setItems(unique);
    });
    return () => {
      cancelled = true;
    };
  }, [limit]);

  const tokens = useMemo(() => items.map((i) => i.token).filter(Boolean), [items]);
  useLtpTokens(tokens);

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  if (!items.length) return null;

  const summary = items.map((i) => i.label).join(" · ");

  return (
    <div className={`${className}`}>
      {collapsible ? (
        <button
          type="button"
          onClick={toggle}
          className="flex w-full items-center gap-2 px-4 py-1.5 text-left touch-manipulation"
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand indices" : "Collapse indices"}
        >
          <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-zinc-400">Indices</span>
          {collapsed ? (
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-500">{summary}</span>
          ) : (
            <span className="flex-1" />
          )}
          <ChevronDown
            className={`size-3.5 shrink-0 text-zinc-400 transition-transform duration-200 ${
              collapsed ? "-rotate-90" : "rotate-0"
            }`}
            strokeWidth={2.5}
          />
        </button>
      ) : null}

      {!collapsed ? (
        <div
          className={`flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            collapsible ? "pt-0" : "pt-2"
          }`}
        >
          {items.map((item) => (
            <IndexTickerCard
              key={item.key}
              token={item.token}
              label={item.label}
              currency={item.currency}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
