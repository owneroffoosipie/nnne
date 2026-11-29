"use client";

import { useEffect, useMemo, useState } from "react";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";

const SEGMENT_STYLE = {
  NSE: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  IDX: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  CRYPTO: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  FX: "bg-sky-500/15 text-sky-800 dark:text-sky-300",
  COMEX: "bg-rose-500/15 text-rose-800 dark:text-rose-300",
  US: "bg-cyan-500/15 text-cyan-800 dark:text-cyan-300",
};

const INDEX_ORDER = ["NIFTY", "BANKNIFTY", "SENSEX", "FINNIFTY", "MIDCP", "BANKEX"];

function fmtPrice(n, currency) {
  if (n == null || n === "" || Number.isNaN(Number(n))) return "—";
  const num = Number(n);
  const maxFrac = currency === "₹" && num < 10 && num > 0 ? 4 : 2;
  return `${currency}${num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  })}`;
}

function fmtPct(n) {
  if (n == null || Number.isNaN(Number(n))) return null;
  const num = Number(n);
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(2)}%`;
}

function shortLabel(raw, segment) {
  const label = String(raw || "").trim();
  if (!label) return "—";
  const upper = label.toUpperCase();
  if (segment === "IDX") {
    if (upper.includes("BANKNIFTY")) return "BANKNIFTY";
    if (upper.includes("FINNIFTY")) return "FINNIFTY";
    if (upper.includes("MIDCP")) return "MIDCP";
    if (upper.includes("SENSEX")) return "SENSEX";
    if (upper.includes("NIFTY")) return "NIFTY";
  }
  if (label.length > 12) return `${label.slice(0, 10)}…`;
  return label;
}

function indexRank(name) {
  const upper = String(name || "").toUpperCase();
  for (let i = 0; i < INDEX_ORDER.length; i += 1) {
    if (upper.includes(INDEX_ORDER[i])) return i;
  }
  return 99;
}

/**
 * In-house marquee ticker using live LTP from our feeds.
 */
export default function MarketTickerTape() {
  const { getLtp, getChangePct, getChange, getOhlc, getDirection } = useLtp();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const base = getClientApiBase();
    Promise.all([
      fetch(`${base}/api/instruments`).then((r) => safeJson(r, {})),
      fetch(`${base}/api/option-instruments`).then((r) => safeJson(r, {})),
      fetch(`${base}/api/crypto-instruments`).then((r) => safeJson(r, {})),
      fetch(`${base}/api/forex-instruments`).then((r) => safeJson(r, {})),
      fetch(`${base}/api/comex-instruments`).then((r) => safeJson(r, {})),
      fetch(`${base}/api/us-stocks-instruments`).then((r) => safeJson(r, {})),
    ])
      .then(([stocks, options, crypto, forex, comex, us]) => {
        if (cancelled) return;
        const out = [];

        (stocks?.instruments || [])
          .filter((i) => i.is_active !== 0)
          .slice(0, 6)
          .forEach((i) => {
            if (!i.instrument_token) return;
            out.push({
              key: `s-${i.id}`,
              label: shortLabel(i.symbol || i.name, "NSE"),
              token: String(i.instrument_token),
              currency: "₹",
              segment: "NSE",
            });
          });

        (options?.instruments || [])
          .filter(
            (i) =>
              i.is_active !== 0 &&
              !i.is_mcx &&
              !i.is_future &&
              (i.instrument_token || i.instrumentToken)
          )
          .sort((a, b) => indexRank(a.name || a.symbol) - indexRank(b.name || b.symbol))
          .slice(0, 4)
          .forEach((i) => {
            const tok = i.instrument_token || i.instrumentToken;
            if (!tok) return;
            out.push({
              key: `o-${i.id}`,
              label: shortLabel(i.name || i.symbol || i.kite_search_name, "IDX"),
              token: String(tok),
              currency: "₹",
              segment: "IDX",
            });
          });

        (crypto?.instruments || []).slice(0, 4).forEach((i) => {
          const sym = i.symbol;
          if (!sym) return;
          out.push({
            key: `c-${i.id}`,
            label: shortLabel(sym, "CRYPTO"),
            token: `crypto:${sym}`,
            currency: "₹",
            segment: "CRYPTO",
          });
        });

        (forex?.instruments || []).slice(0, 3).forEach((i) => {
          const tok = i.instrumentToken || i.instrument_token;
          if (!tok) return;
          out.push({
            key: `f-${i.id}`,
            label: shortLabel(i.symbol || i.name, "FX"),
            token: String(tok),
            currency: "",
            segment: "FX",
          });
        });

        (comex?.instruments || []).slice(0, 2).forEach((i) => {
          const tok = i.instrumentToken || i.instrument_token;
          if (!tok) return;
          out.push({
            key: `x-${i.id}`,
            label: shortLabel(i.symbol || i.name, "COMEX"),
            token: String(tok),
            currency: "₹",
            segment: "COMEX",
          });
        });

        (us?.instruments || []).slice(0, 3).forEach((i) => {
          const tok = i.instrumentToken || i.instrument_token;
          if (!tok) return;
          out.push({
            key: `u-${i.id}`,
            label: shortLabel(i.symbol || i.name, "US"),
            token: String(tok),
            currency: "₹",
            segment: "US",
          });
        });

        setItems(out);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const tokens = useMemo(() => items.map((i) => i.token), [items]);
  useLtpTokens(tokens);

  const row = items.length > 0 ? [...items, ...items] : [];
  const loading = !loaded || items.length === 0;

  return (
    <div className="flex min-h-[48px] w-full items-center overflow-hidden bg-[var(--dash-bg)] py-1.5 dark:bg-background">
      <div className="flex h-full shrink-0 items-center gap-1.5 self-stretch border-r border-zinc-200/70 bg-[var(--dash-bg)] px-3 dark:border-zinc-800 dark:bg-background">
        <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
        <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-emerald-600">Live</span>
      </div>

      <div className="relative min-h-[36px] min-w-0 flex-1 overflow-hidden py-0.5">
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-[var(--dash-bg)] to-transparent dark:from-background" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-[var(--dash-bg)] to-transparent dark:from-background" />

        {loading ? (
          <div className="flex h-full min-h-[36px] items-center gap-2 overflow-hidden px-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-6 w-24 shrink-0 animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800"
                style={{ animationDelay: `${i * 100}ms` }}
              />
            ))}
          </div>
        ) : (
          <div className="market-ticker-track flex h-full w-max items-center gap-3 whitespace-nowrap px-3">
            {row.map((item, idx) => {
              const ltp = getLtp(item.token);
              const ohlc = getOhlc(item.token);
              let pct = getChangePct(item.token);
              let chg = getChange(item.token);
              if ((pct == null || !Number.isFinite(Number(pct))) && ltp != null) {
                const base = ohlc?.open ?? ohlc?.close;
                if (base != null && Number(base) > 0) {
                  pct = ((Number(ltp) - Number(base)) / Number(base)) * 100;
                  chg = Number(ltp) - Number(base);
                }
              }
              const dir = getDirection(item.token);
              const pctNum = pct != null ? Number(pct) : null;
              const up =
                pctNum != null
                  ? pctNum > 0
                  : dir === "up"
                    ? true
                    : dir === "down"
                      ? false
                      : chg != null
                        ? Number(chg) >= 0
                        : null;
              const tone =
                up === true
                  ? "text-emerald-600 dark:text-emerald-400"
                  : up === false
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-zinc-800 dark:text-zinc-100";
              const pctLabel = fmtPct(pctNum);
              const chip = SEGMENT_STYLE[item.segment] || "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300";

              return (
                <div
                  key={`${item.key}-${idx}`}
                  className="inline-flex max-w-[200px] shrink-0 items-center gap-1.5 rounded-full border border-zinc-200/70 bg-white px-2.5 py-1.5 text-[10px] font-semibold leading-none tabular-nums shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <span className={`shrink-0 rounded px-1 py-px text-[8px] font-bold uppercase tracking-wide ${chip}`}>
                    {item.segment}
                  </span>
                  <span className="truncate text-zinc-700 dark:text-zinc-200">{item.label}</span>
                  <span className={`shrink-0 ${tone}`}>{fmtPrice(ltp, item.currency)}</span>
                  {pctLabel ? (
                    <span className={`shrink-0 font-bold ${tone}`}>{pctLabel}</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <style>{`
        @keyframes market-ticker-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .market-ticker-track {
          animation: market-ticker-scroll 52s linear infinite;
        }
        .market-ticker-track:hover {
          animation-play-state: paused;
        }
      `}</style>
    </div>
  );
}
