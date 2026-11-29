"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useLtp, useLtpTokens } from "@/hooks/useLtp";
import InstrumentAvatar from "@/components/InstrumentAvatar";
import { Calendar } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { isOptionInstrumentBlocked } from "@/lib/instrumentAccess";
import { liveMarketHref, marketTabFromOptionInstrument, readMarketReturnTab } from "@/lib/marketTab";
import OptionBottomSheet from "@/components/OptionBottomSheet";
import McxDualPrices from "@/components/McxDualPrices";
import { futureTokenFromExpiry, mcxSpotToken, resolveMcxListFutureToken } from "@/lib/mcxPrices";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";
import EmptyState from "@/components/EmptyState";

const API_BASE = "";

function fmt(n) {
  if (n == null || n === "") return "—";
  const num = Number(n);
  return isNaN(num) ? "—" : num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtExpiry(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const short = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(d);
  exp.setHours(0, 0, 0, 0);
  const diff = Math.ceil((exp - today) / (24 * 60 * 60 * 1000));
  if (diff === 0) return `${short} (Today)`;
  if (diff === 1) return `${short} (Tomorrow)`;
  if (diff > 1 && diff <= 31) return `${short} (${diff} Days)`;
  return short;
}

function optionDisplayName(instrumentName, expiryDate, strike, type) {
  if (!instrumentName || !strike || !type) return "Option";
  const d = expiryDate ? new Date(expiryDate) : null;
  const month = d && !isNaN(d.getTime()) ? d.toLocaleDateString("en-IN", { month: "short" }).toUpperCase() : "";
  const day = d && !isNaN(d.getTime()) ? d.getDate() : "";
  const expStr = month && day ? `${day} ${month}` : "";
  return `${instrumentName} ${expStr} ${Number(strike).toLocaleString()} ${type}`.trim();
}

function chainPriceClass(token, val, direction) {
  if (val == null) return "text-zinc-300 dark:text-zinc-600";
  if (token && direction === "up") return "text-emerald-600 dark:text-emerald-400";
  if (token && direction === "down") return "text-red-500 dark:text-red-400";
  return "text-[#0A0A0A] dark:text-zinc-50";
}

export default function OptionChainPage() {
  const params = useParams();
  const router = useRouter();
  const instrumentId = params?.instrumentId;
  const [instrument, setInstrument] = useState(null);
  const [allInstruments, setAllInstruments] = useState([]);
  const [expires, setExpires] = useState([]);
  const [activeExpireId, setActiveExpireId] = useState(null);
  const [strikes, setStrikes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedOption, setSelectedOption] = useState(null);
  const [positions, setPositions] = useState([]);
  const [user, setUser] = useState(null);
  const { getLtp, getDirection, getChange, getChangePct } = useLtp();
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : "";

  const activeExpiry = expires.find((e) => e.id === activeExpireId);

  useEffect(() => {
    clearStaleSheetScrollLock();
  }, []);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/api/user/positions`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, { positions: [] }))
      .then((d) => setPositions(d.positions || []))
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE}/api/user/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (d.user) setUser(d.user);
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!instrumentId) return;
    if (token && user === null) return;
    fetch(`${API_BASE}/api/option-instruments`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        const inst = d.instruments?.find((i) => String(i.id) === String(instrumentId));
        if (!inst) {
          router.replace(liveMarketHref(readMarketReturnTab() || "options"));
          return;
        }
        if (user && isOptionInstrumentBlocked(user, inst)) {
          router.replace(liveMarketHref(readMarketReturnTab() || "options"));
          return;
        }
        setInstrument(inst);
        setAllInstruments(d.instruments || []);
        setExpires(inst.expires || []);
        if (inst.expires?.length) setActiveExpireId(inst.expires[0].id);
      })
      .catch(() => router.replace(liveMarketHref(readMarketReturnTab() || "options")));
  }, [instrumentId, router, user, token]);

  useEffect(() => {
    if (instrument && user && isOptionInstrumentBlocked(user, instrument)) {
      router.replace(liveMarketHref(readMarketReturnTab() || "options"));
    }
  }, [instrument, user, router]);

  useEffect(() => {
    if (!activeExpireId || !instrumentId) return;
    setLoading(true);
    fetch(`${API_BASE}/api/option-instruments/${instrumentId}/option-chain?expireId=${activeExpireId}`)
      .then((r) => safeJson(r, {}))
      .then((d) => setStrikes(d?.strikes || []))
      .catch(() => setStrikes([]))
      .finally(() => setLoading(false));
  }, [instrumentId, activeExpireId]);

  const isMcx = !!(instrument?.is_mcx ?? instrument?.isMcx);
  const mcxToken = isMcx ? mcxSpotToken(instrument) : null;
  const activeFutureToken = isMcx ? futureTokenFromExpiry(activeExpiry) : null;
  const futureToken = isMcx ? resolveMcxListFutureToken(instrument, allInstruments) : null;

  const underlyingToken = instrument?.instrument_token
    ? String(instrument.instrument_token).trim()
    : (activeExpiry?.futureToken || activeExpiry?.future_token)
    ? String(activeExpiry.futureToken || activeExpiry.future_token).trim()
    : null;

  const atmReferenceToken = isMcx && futureToken ? futureToken : underlyingToken;

  const chainLtpTokens = useMemo(() => {
    const tokens = [];
    if (underlyingToken) tokens.push(underlyingToken);
    if (mcxToken && mcxToken !== underlyingToken) tokens.push(mcxToken);
    if (futureToken && futureToken !== underlyingToken && futureToken !== mcxToken) tokens.push(futureToken);
    if (activeFutureToken && activeFutureToken !== underlyingToken && activeFutureToken !== mcxToken && activeFutureToken !== futureToken) {
      tokens.push(activeFutureToken);
    }
    for (const s of strikes) {
      if (s.ceToken) tokens.push(s.ceToken);
      if (s.peToken) tokens.push(s.peToken);
    }
    if (selectedOption?.instrumentToken) tokens.push(selectedOption.instrumentToken);
    return tokens;
  }, [underlyingToken, mcxToken, futureToken, activeFutureToken, strikes, selectedOption]);
  useLtpTokens(chainLtpTokens);

  const underlyingPrice = underlyingToken ? getLtp(underlyingToken) : null;
  const underlyingVal = underlyingPrice != null && !isNaN(Number(underlyingPrice)) ? Number(underlyingPrice) : null;

  const atmReferencePrice = atmReferenceToken ? getLtp(atmReferenceToken) : null;
  const atmReferenceVal = atmReferencePrice != null && !isNaN(Number(atmReferencePrice))
    ? Number(atmReferencePrice)
    : underlyingVal;

  const atmStrikeIndex = useMemo(() => {
    if (atmReferenceVal == null || strikes.length === 0) return -1;
    let closest = 0;
    let minDiff = Infinity;
    strikes.forEach((s, i) => {
      const sp = Number(s.strikePrice);
      const diff = Math.abs(sp - atmReferenceVal);
      if (diff < minDiff) {
        minDiff = diff;
        closest = i;
      }
    });
    return closest;
  }, [strikes, atmReferenceVal]);

  const atmRowRef = useRef(null);
  const chainScrollRef = useRef(null);

  useEffect(() => {
    if (!loading && atmStrikeIndex >= 0 && atmRowRef.current && chainScrollRef.current) {
      const container = chainScrollRef.current;
      const row = atmRowRef.current;
      const containerTop = container.getBoundingClientRect().top;
      const rowTop = row.getBoundingClientRect().top;
      const targetTop = container.scrollTop + (rowTop - containerTop) - container.clientHeight / 2 + row.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
    }
  }, [loading, atmStrikeIndex]);

  if (!instrument) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 min-w-0 flex-col overflow-hidden bg-[var(--dash-bg)] dark:bg-background">
      {/* Pinned header */}
      <div className="shrink-0 bg-[var(--dash-bg)] px-3 pb-3 pt-2 dark:bg-background">
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-zinc-100/80 bg-white px-4 py-3.5 text-left shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all hover:shadow-[0_4px_12px_rgba(15,23,42,0.06)] active:scale-[0.995] dark:border-zinc-800 dark:bg-zinc-900/40"
          onClick={() => {
            setSelectedOption({
              displayName: instrument.name,
              instrumentToken: isMcx ? (futureToken || mcxToken || underlyingToken) : underlyingToken,
              strikePrice: null,
              type: "INDEX",
              strikeId: null,
              instrumentType: isMcx ? "mcx" : "index",
              optionInstrumentId: instrument.id,
            });
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <InstrumentAvatar
              symbol={instrument.name}
              logoUrl={instrument.logo_url}
              size="md"
              rounded="rounded-xl"
            />
            <div className="min-w-0">
              <p className="truncate text-base font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-zinc-50">
                {instrument.name}
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#8E95A1]">
                {isMcx ? "MCX · Tap for spot" : "Index · Tap for spot"}
              </p>
            </div>
          </div>
          {isMcx && (mcxToken || futureToken) ? (
            <McxDualPrices mcxToken={mcxToken} futureToken={futureToken} size="md" />
          ) : (
            <span className="shrink-0 text-lg font-bold tabular-nums text-[#0A0A0A] dark:text-zinc-50">
              {underlyingVal != null ? fmt(underlyingVal) : "—"}
            </span>
          )}
        </button>

        {expires.length > 0 && (
          <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {expires.map((e) => {
              const active = activeExpireId === e.id;
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setActiveExpireId(e.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? "bg-primary text-white shadow-[0_4px_12px_hsl(340_72%_40%/0.3)]"
                      : "bg-white text-[#8E95A1] ring-1 ring-zinc-100 hover:bg-zinc-50 dark:bg-zinc-900 dark:ring-zinc-800"
                  }`}
                >
                  <Calendar className="size-3.5" />
                  {fmtExpiry(e.expiryDate)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : strikes.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-6">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-dashed border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/40">
            <EmptyState
              title="No strikes for this expiry"
              subtitle="Admin can add strikes from Option Instruments."
              compact
            />
          </div>
        </div>
      ) : (
        <div
          ref={chainScrollRef}
          data-sheet-lock-scroll
          className="min-h-0 flex-1 overflow-y-scroll overflow-x-hidden overscroll-y-contain touch-pan-y px-3 pb-3 [-webkit-overflow-scrolling:touch]"
        >
          <div className="overflow-hidden rounded-2xl bg-white shadow-[0_1px_3px_rgba(15,23,42,0.05)] ring-1 ring-zinc-100 dark:bg-zinc-900/40 dark:ring-zinc-800">
            <div className="grid grid-cols-[1fr_5.5rem_1fr] items-center px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#8E95A1]">
              <span className="text-emerald-600/90 dark:text-emerald-400/90">Call LTP</span>
              <span className="text-center">Strike</span>
              <span className="text-right text-red-500/90 dark:text-red-400/90">Put LTP</span>
            </div>
            {strikes.map((s, idx) => {
              const ceLtp = s.ceToken ? getLtp(s.ceToken) : null;
              const peLtp = s.peToken ? getLtp(s.peToken) : null;
              const ceVal = ceLtp != null && !isNaN(Number(ceLtp)) ? ceLtp : null;
              const peVal = peLtp != null && !isNaN(Number(peLtp)) ? peLtp : null;
              const isAtm = idx === atmStrikeIndex;

              return (
                <div
                  key={s.id}
                  ref={isAtm ? atmRowRef : null}
                  className={`grid grid-cols-[1fr_5.5rem_1fr] items-center px-3 py-2.5 ${
                    isAtm ? "bg-primary/[0.05]" : "active:bg-zinc-50/80 dark:active:bg-zinc-800/40"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOption({
                        displayName: optionDisplayName(instrument.name, activeExpiry?.expiryDate, s.strikePrice, "CE"),
                        ltp: ceVal,
                        direction: s.ceToken ? getDirection(s.ceToken) : null,
                        change: s.ceToken ? getChange(s.ceToken) : null,
                        changePct: s.ceToken ? getChangePct(s.ceToken) : null,
                        instrumentToken: s.ceToken,
                        strikePrice: s.strikePrice,
                        type: "CE",
                        expiryDate: activeExpiry?.expiryDate,
                        strikeId: s.id,
                      });
                    }}
                    className="text-left tabular-nums"
                  >
                    <span className={`text-[13px] font-semibold tracking-[-0.01em] ${chainPriceClass(s.ceToken, ceVal, s.ceToken ? getDirection(s.ceToken) : null)}`}>
                      {ceVal != null ? fmt(ceVal) : "—"}
                    </span>
                  </button>
                  <div className="flex flex-col items-center justify-center">
                    {isAtm && (
                      <span className="mb-0.5 text-[8px] font-bold uppercase tracking-wide text-primary">
                        ATM
                      </span>
                    )}
                    <span className="text-[13px] font-bold tabular-nums tracking-[-0.02em] text-[#0A0A0A] dark:text-zinc-50">
                      {Number(s.strikePrice).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOption({
                        displayName: optionDisplayName(instrument.name, activeExpiry?.expiryDate, s.strikePrice, "PE"),
                        ltp: peVal,
                        direction: s.peToken ? getDirection(s.peToken) : null,
                        change: s.peToken ? getChange(s.peToken) : null,
                        changePct: s.peToken ? getChangePct(s.peToken) : null,
                        instrumentToken: s.peToken,
                        strikePrice: s.strikePrice,
                        type: "PE",
                        expiryDate: activeExpiry?.expiryDate,
                        strikeId: s.id,
                      });
                    }}
                    className="text-right tabular-nums"
                  >
                    <span className={`text-[13px] font-semibold tracking-[-0.01em] ${chainPriceClass(s.peToken, peVal, s.peToken ? getDirection(s.peToken) : null)}`}>
                      {peVal != null ? fmt(peVal) : "—"}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <AnimatePresence>
        {selectedOption && (
          <OptionBottomSheet
            key="option-sheet"
            option={selectedOption}
            onClose={() => setSelectedOption(null)}
            instrument={instrument}
            marketTab={marketTabFromOptionInstrument(instrument)}
            fromWatchlist={false}
            fromOptionChain
            buyPosition={
              positions.find(
                (p) => p.side === "BUY" && (p.instrumentToken === selectedOption.instrumentToken || p.instrumentToken === selectedOption.instrument_token)
              ) ?? null
            }
          />
        )}
      </AnimatePresence>
    </div>
  );
}
