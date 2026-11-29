"use client";

import { useRouter } from "next/navigation";
import { BarChart3, Bell } from "lucide-react";
import { useLtpToken, useLtpTokens, fetchAndHydrateOhlc } from "@/hooks/useLtp";
import { useEffect } from "react";
import { useSubscription } from "@/context/SubscriptionContext";
import TradeBottomSheet from "@/components/TradeBottomSheet";
import {
  SheetHeader,
  SheetScaffold,
  SheetPriceBlock,
  SheetOhlcRow,
  SheetActionRow,
  SheetActionButton,
  SheetBuySellRow,
} from "@/components/TradeSheetUi";
import AddToWatchlistButton from "@/components/AddToWatchlistButton";
import RemoveFromWatchlistButton from "@/components/RemoveFromWatchlistButton";
import { storeMarketReturnTab } from "@/lib/marketTab";

export default function StockBottomSheet({ instrument, marketTab = "stocks", onClose, watchlistId = null, fromWatchlist = false, onRemoved }) {
  const router = useRouter();
  const { requirePremium } = useSubscription();
  const active = instrument;
  const token = active?.instrument_token ? String(active.instrument_token).trim() : null;
  useLtpTokens(token ? [token] : []);
  const { ltp, change, changePct, ohlc } = useLtpToken(token);

  useEffect(() => {
    if (token) fetchAndHydrateOhlc([token]);
  }, [token]);

  const goBuy = () => {
    if (!requirePremium()) return;
    if (!active?.id) return;
    storeMarketReturnTab(marketTab);
    sessionStorage.setItem("buyStock", JSON.stringify({ instrument: active }));
    router.push("/dashboard/stocks/buy");
    onClose?.();
  };

  const goSell = () => {
    if (!requirePremium()) return;
    if (!active?.id) return;
    storeMarketReturnTab(marketTab);
    sessionStorage.setItem("sellStock", JSON.stringify({ instrument: active }));
    router.push("/dashboard/stocks/sell");
    onClose?.();
  };

  const goChart = () => {
    if (!token || !requirePremium()) return;
    storeMarketReturnTab(marketTab);
    const qs = new URLSearchParams({
      token,
      title: active.name,
      interval: "15",
      type: "stock",
    });
    if (active?.id) qs.set("instrumentId", String(active.id));
    router.push(`/dashboard/chart?${qs.toString()}`);
    onClose?.();
  };

  const buySellRow = (
    <SheetBuySellRow onBuy={goBuy} onSell={goSell} buyDisabled={!active?.id} sellDisabled={!active?.id} />
  );

  const watchlistTrailing =
    fromWatchlist && Number(watchlistId) > 0 ? null : token && active ? (
      <AddToWatchlistButton
        star
        payload={{
          instrumentToken: token,
          displayName: active.name,
          instrumentType: "stock",
          optionInstrumentId: active.id,
        }}
      />
    ) : null;

  return (
    <TradeBottomSheet open={!!active} onClose={onClose}>
      <SheetScaffold
        header={
          <SheetHeader
            symbol={active?.symbol || active?.name}
            logoUrl={active?.logo_url}
            title={active?.name}
            subtitle="NSE"
            badge="EQUITY"
            onClose={onClose}
            trailing={watchlistTrailing}
          />
        }
        footer={fromWatchlist ? null : buySellRow}
      >
        <SheetPriceBlock ltp={ltp} change={change} changePct={changePct} currency="₹" />
        <SheetOhlcRow ohlc={ohlc} />

        <SheetActionRow>
          {fromWatchlist && Number(watchlistId) > 0 ? (
            <RemoveFromWatchlistButton
              watchlistId={watchlistId}
              onRemoved={onRemoved}
              onClose={onClose}
            />
          ) : null}
          <SheetActionButton onClick={goChart} disabled={!token} icon={BarChart3} label="Chart" />
          <SheetActionButton disabled icon={Bell} label="Alert" />
        </SheetActionRow>

        {fromWatchlist ? buySellRow : null}
      </SheetScaffold>
    </TradeBottomSheet>
  );
}
