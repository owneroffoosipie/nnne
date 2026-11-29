"use client";

import { useMemo, useState } from "react";
import { useLtp, useLtpToken, useLtpTokens } from "@/hooks/useLtp";
import { MarketQuoteListShell, MarketQuoteRow } from "@/components/market/MarketQuoteList";
import IndexTickerStrip from "@/components/market/IndexTickerStrip";
import EmptyState from "@/components/EmptyState";
import InstrumentAvatar from "@/components/InstrumentAvatar";
import { cryptoBaseSymbol } from "@/lib/cryptoSymbol";
import { readSpreadDeviation } from "@/lib/spreadQuote";
import {
  DASH_CHIP,
  DASH_CHIP_ACTIVE,
  DASH_CHIP_IDLE,
  DASH_DOWN_TEXT,
  DASH_LINK,
  DASH_UP_TEXT,
} from "@/lib/dashboardUi";

const MOVER_TABS = [
  { id: "gainers", label: "Top Gainers" },
  { id: "losers", label: "Top Losers" },
];

function SectionHead({ title, actionLabel = "View all", onAction }) {
  return (
    <div className="mb-2 flex items-center justify-between px-4">
      <p className="text-[13px] font-bold tracking-[-0.01em] text-[#0B1220] dark:text-zinc-100">{title}</p>
      {onAction ? (
        <button type="button" onClick={onAction} className={`text-[12px] ${DASH_LINK}`}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

function ChipRow({ tabs, active, onChange }) {
  return (
    <div className="mb-2 flex gap-2 overflow-x-auto px-4 scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={`${DASH_CHIP} ${active === t.id ? DASH_CHIP_ACTIVE : DASH_CHIP_IDLE}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function HeatTile({ label, token, logoUrl, onClick }) {
  const { changePct } = useLtpToken(token ? String(token) : null);
  const pct = changePct != null && Number.isFinite(Number(changePct)) ? Number(changePct) : null;
  const up = (pct ?? 0) >= 0;
  const intensity = pct == null ? 0 : Math.min(1, Math.abs(pct) / 2.5);
  const style =
    pct == null
      ? { backgroundColor: "var(--dash-muted)" }
      : up
        ? { backgroundColor: `rgba(5, 150, 105, ${0.1 + intensity * 0.28})` }
        : { backgroundColor: `rgba(225, 29, 72, ${0.1 + intensity * 0.28})` };

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[84px] flex-col items-start justify-between gap-2 rounded-xl px-2.5 py-2.5 text-left ring-1 ring-zinc-100/80 transition-transform active:scale-[0.98] dark:ring-zinc-800"
      style={style}
    >
      <div className="flex w-full items-start gap-2">
        <InstrumentAvatar symbol={label} logoUrl={logoUrl} size="sm" rounded="rounded-lg" className="shrink-0" />
        <span className="line-clamp-2 min-w-0 flex-1 pt-0.5 text-[11px] font-semibold leading-snug text-zinc-800 dark:text-zinc-100">
          {label}
        </span>
      </div>
      <span className={`text-[13px] font-bold tabular-nums ${pct == null ? "text-zinc-400" : up ? DASH_UP_TEXT : DASH_DOWN_TEXT}`}>
        {pct == null ? "—" : `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`}
      </span>
    </button>
  );
}

function tokenForStock(inst) {
  return inst?.instrument_token ? String(inst.instrument_token).trim() : null;
}
function tokenForCrypto(coin) {
  return coin?.symbol ? `crypto:${coin.symbol}` : null;
}
function tokenForIntl(inst) {
  return inst?.instrumentToken ? String(inst.instrumentToken).trim() : null;
}

/**
 * Markets → Overview — same dash language as Watchlist (no sparklines).
 */
export default function MarketsOverviewPanel({
  stocks = [],
  crypto = [],
  indices = [],
  forex = [],
  indianIndices = [],
  onOpenStock,
  onOpenCrypto,
  onOpenIndex,
  onOpenForex,
  onOpenIndianIndex,
  onGoTab,
}) {
  const [moverTab, setMoverTab] = useState("gainers");
  const { getChangePct } = useLtp();

  const moverUniverse = useMemo(() => {
    const rows = [];
    stocks.forEach((inst) => {
      const token = tokenForStock(inst);
      if (!token) return;
      rows.push({
        key: `s-${inst.id}`,
        kind: "stock",
        token,
        symbol: inst.symbol || inst.name,
        subtitle: inst.name || "NSE Equity",
        logoUrl: inst.logo_url,
        spreadDeviation: readSpreadDeviation(inst),
        currency: "₹",
        decimals: 2,
        raw: inst,
      });
    });
    crypto.forEach((coin) => {
      const token = tokenForCrypto(coin);
      if (!token) return;
      const base = cryptoBaseSymbol(coin?.symbol) || coin?.symbol;
      rows.push({
        key: `c-${coin.id}`,
        kind: "crypto",
        token,
        symbol: base ? `${base} /USDT` : coin?.name,
        subtitle: coin?.name || "Crypto",
        logoUrl: coin?.logoUrl,
        spreadDeviation: readSpreadDeviation(coin),
        currency: "₹",
        decimals: 2,
        raw: coin,
      });
    });
    return rows;
  }, [stocks, crypto]);

  const moverTokens = useMemo(() => moverUniverse.map((r) => r.token), [moverUniverse]);
  useLtpTokens(moverTokens);

  const movers = useMemo(() => {
    const scored = moverUniverse.map((r) => {
      const pct = getChangePct(r.token);
      const n = pct != null && Number.isFinite(Number(pct)) ? Number(pct) : null;
      return { ...r, pct: n };
    });
    const withPct = scored.filter((r) => r.pct != null);
    const sorted =
      moverTab === "losers"
        ? [...withPct].sort((a, b) => a.pct - b.pct)
        : [...withPct].sort((a, b) => b.pct - a.pct);
    const list = (sorted.length ? sorted : scored).slice(0, 6);
    return list;
  }, [moverUniverse, moverTab, getChangePct]);

  // India-only heatmap: NSE stocks + NFO index underlyings
  const heatItems = useMemo(() => {
    const stockTiles = stocks.slice(0, 9).map((inst) => ({
      key: `hs-${inst.id}`,
      label: inst.symbol || inst.name,
      token: tokenForStock(inst),
      logoUrl: inst.logo_url,
      onClick: () => onOpenStock?.(inst),
    }));
    if (stockTiles.length >= 6) return stockTiles;
    const indexTiles = (indianIndices || []).slice(0, 9 - stockTiles.length).map((inst) => ({
      key: `hi-${inst.id}`,
      label: inst.name || inst.symbol,
      token: inst.instrument_token ? String(inst.instrument_token) : null,
      logoUrl: inst.logo_url,
      onClick: () => onOpenIndianIndex?.(inst),
    }));
    return [...stockTiles, ...indexTiles].slice(0, 9);
  }, [stocks, indianIndices, onOpenStock, onOpenIndianIndex]);

  const heatTokens = useMemo(() => heatItems.map((i) => i.token).filter(Boolean), [heatItems]);
  useLtpTokens(heatTokens);

  const empty =
    !stocks.length && !crypto.length && !indices.length && !forex.length;

  if (empty) {
    return (
      <div className="px-3 pt-2">
        <div className="overflow-hidden rounded-2xl border border-dashed border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
          <EmptyState
            title="Markets overview"
            subtitle="Enable markets in admin settings to see movers here."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-4 pt-1">
      {/* Global markets */}
      <section>
        <SectionHead title="Global Markets" onAction={() => onGoTab?.(indices.length ? "indices" : "stocks")} />
        <IndexTickerStrip limit={4} className="!pt-0" />
      </section>

      {/* Movers */}
      {moverUniverse.length > 0 ? (
        <section>
          <SectionHead
            title="Market Movers"
            onAction={() => onGoTab?.(stocks.length ? "stocks" : "crypto")}
          />
          <ChipRow tabs={MOVER_TABS} active={moverTab} onChange={setMoverTab} />
          <MarketQuoteListShell variant="cards">
            {movers.map((row) => (
              <MarketQuoteRow
                key={row.key}
                token={row.token}
                symbol={row.symbol}
                subtitle={row.subtitle}
                logoUrl={row.logoUrl}
                currency={row.currency}
                decimals={row.decimals}
                spreadDeviation={row.spreadDeviation}
                onClick={() => {
                  if (row.kind === "crypto") onOpenCrypto?.(row.raw);
                  else onOpenStock?.(row.raw);
                }}
              />
            ))}
          </MarketQuoteListShell>
        </section>
      ) : null}

      {/* India heatmap */}
      {heatItems.length > 0 ? (
        <section>
          <SectionHead title="India Heatmap" onAction={() => onGoTab?.("stocks")} />
          <p className="mb-2 px-4 text-[11px] font-medium text-zinc-400">NSE stocks &amp; indices</p>
          <div className="grid grid-cols-3 gap-2 px-4">
            {heatItems.map((item) => (
              <HeatTile
                key={item.key}
                label={item.label}
                token={item.token}
                logoUrl={item.logoUrl}
                onClick={item.onClick}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Quick lists */}
      {forex.length > 0 ? (
        <section>
          <SectionHead title="Forex" onAction={() => onGoTab?.("forex")} />
          <MarketQuoteListShell variant="cards">
            {forex.slice(0, 4).map((inst) => (
              <MarketQuoteRow
                key={inst.id}
                token={tokenForIntl(inst)}
                symbol={inst.symbol || inst.name}
                subtitle={inst.name}
                logoUrl={inst.logoUrl}
                currency=""
                decimals={inst.pricePrecision ?? 4}
                spreadDeviation={readSpreadDeviation(inst)}
                onClick={() => onOpenForex?.(inst)}
              />
            ))}
          </MarketQuoteListShell>
        </section>
      ) : null}
    </div>
  );
}
