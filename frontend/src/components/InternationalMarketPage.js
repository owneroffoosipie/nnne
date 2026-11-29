"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Globe, LineChart, Search, X } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";
import { safeJson } from "@/lib/safeJson";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import BidAskStack from "@/components/BidAskStack";
import InternationalBottomSheet from "@/components/InternationalBottomSheet";
import { readSpreadDeviation } from "@/lib/spreadQuote";
import {
  FeatureAlert,
  FeatureEmptyState,
  FeatureLoader,
  FeaturePageBody,
  FeaturePageShell,
  INPUT_CLASS,
  TradePageHeader,
} from "@/components/FeaturePageUi";

const API_BASE = "";

function matchesInstrumentSearch(inst, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  const hay = [inst.name, inst.symbol, inst.tradingviewSymbol].filter(Boolean).join(" ").toLowerCase();
  return hay.includes(q);
}

const ITEM_CARD =
  "flex min-w-0 items-center justify-between gap-3 border-b border-zinc-100/70 bg-transparent px-4 py-3.5 transition-colors last:border-b-0 hover:bg-zinc-50/50 dark:border-zinc-800/60 dark:hover:bg-zinc-900/25 sm:gap-4 sm:px-4 sm:py-4";

function InstrumentCard({ inst, market, accentClass, ltp, spreadDeviation, onSelect }) {
  const hasLtp = ltp != null && !isNaN(Number(ltp));
  const currency = market === "forex" ? "" : "₹";

  return (
    <button type="button" onClick={() => onSelect(inst)} className={`${ITEM_CARD} w-full text-left`}>
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
        {inst.logoUrl ? (
          <img
            src={getImageUrl(inst.logoUrl)}
            alt=""
            className="size-10 shrink-0 rounded-lg object-contain sm:size-14 sm:rounded-xl"
          />
        ) : (
          <div className={`flex size-10 shrink-0 items-center justify-center rounded-lg sm:size-14 sm:rounded-xl ${accentClass}`}>
            {market === "forex" ? <Globe className="size-5 sm:size-7" /> : <LineChart className="size-5 sm:size-7" />}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-foreground sm:text-base" title={inst.name}>
            {inst.name}
          </h3>
          <p className="truncate font-mono text-[11px] text-zinc-400 dark:text-muted-foreground">{inst.symbol}</p>
        </div>
      </div>
      <div className="shrink-0">
        {hasLtp ? (
          <BidAskStack
            ltp={ltp}
            spreadDeviation={spreadDeviation}
            currency={currency}
            decimals={inst.pricePrecision ?? 4}
          />
        ) : (
          <p className="text-sm text-zinc-400">—</p>
        )}
      </div>
    </button>
  );
}

export default function InternationalMarketPage({
  market,
  title,
  subtitle,
  apiPath,
  chartBase,
  enabledKey,
  accentClass = "bg-primary/10 text-primary",
  backHref = "/dashboard/live-market",
  emptyHint,
  userFlag,
}) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState("");
  const [noAccess, setNoAccess] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedInst, setSelectedInst] = useState(null);
  const { getLtp } = useLtp();

  const ltpTokens = useMemo(() => list.map((i) => i.instrumentToken).filter(Boolean), [list]);
  useLtpTokens(ltpTokens);

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      if (userFlag && u[userFlag] === 0) setNoAccess(true);
    } catch {}
  }, [userFlag]);

  useEffect(() => {
    setLoading(true);
    setError("");
    fetch(`${API_BASE}${apiPath}`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        setList(d.instruments || []);
        setEnabled(!!d[enabledKey]);
      })
      .catch(() => setError("Could not load instruments"))
      .finally(() => setLoading(false));
  }, [apiPath, enabledKey]);

  const displayList = useMemo(() => list.filter((inst) => matchesInstrumentSearch(inst, search)), [list, search]);

  const countLabel =
    market === "forex" ? "pairs" : market === "stocks" ? "stocks" : market === "indices" ? "indices" : "contracts";

  return (
    <FeaturePageShell wide>
      <div className="border-b border-zinc-100/80 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-border dark:bg-card/95 lg:px-8">
        <TradePageHeader title={title} subtitle={subtitle} backHref={backHref} />
      </div>

      <FeaturePageBody>
        {loading ? (
          <FeatureLoader label={`Loading ${title.toLowerCase()}…`} />
        ) : noAccess ? (
          <FeatureAlert type="info">
            <p className="font-semibold">Access not enabled</p>
            <p className="mt-1 text-xs opacity-90">Contact admin to enable {title} trading for your account.</p>
          </FeatureAlert>
        ) : error ? (
          <FeatureEmptyState icon={AlertTriangle} title="Could not load" subtitle={error} />
        ) : !enabled ? (
          <FeatureAlert type="info">
            <p className="font-semibold">{title} is not enabled</p>
            <p className="mt-1 text-xs opacity-90">
              Ask admin to enable {market} under Settings → Markets and configure London Strategic Edge API keys.
            </p>
          </FeatureAlert>
        ) : list.length === 0 ? (
          <FeatureEmptyState title="No instruments" subtitle={emptyHint} />
        ) : (
          <>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#8E95A1]">
                {search.trim() ? `${displayList.length} of ${list.length} ` : `${list.length} `}
                {countLabel}
              </p>
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search symbol or name…"
                  className={`${INPUT_CLASS} py-2.5 pl-10 pr-9`}
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                    aria-label="Clear search"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
            </div>
            {displayList.length === 0 ? (
              <FeatureEmptyState title="No results" subtitle={`No matches for "${search}"`} />
            ) : (
              <div className="flex flex-col gap-2.5">
                {displayList.map((inst) => (
                  <InstrumentCard
                    key={inst.id}
                    inst={inst}
                    market={market}
                    accentClass={accentClass}
                    ltp={getLtp(inst.instrumentToken)}
                    spreadDeviation={readSpreadDeviation(inst)}
                    onSelect={setSelectedInst}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </FeaturePageBody>

      {selectedInst ? (
        <InternationalBottomSheet
          inst={selectedInst}
          market={market}
          chartBase={chartBase}
          onClose={() => setSelectedInst(null)}
        />
      ) : null}
    </FeaturePageShell>
  );
}
