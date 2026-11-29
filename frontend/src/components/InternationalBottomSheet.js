"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, Bell } from "lucide-react";
import { useLtpToken, useLtpTokens, fetchAndHydrateOhlc } from "@/hooks/useLtp";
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
import { mapUsStockToInstrument, mapIntlToLotsCoin } from "@/lib/tradeNavigation";
import { marketTabFromMarket, storeMarketReturnTab } from "@/lib/marketTab";

const MARKET_META = {
  forex: { label: "FOREX", exchange: "FX", instrumentType: "forex", badgeTone: "primary" },
  comex: { label: "COMEX", exchange: "COMEX", instrumentType: "comex", badgeTone: "amber" },
  indices: { label: "INDEX", exchange: "GLOBAL", instrumentType: "indices", badgeTone: "success" },
  stocks: { label: "US", exchange: "US", instrumentType: "us_stocks", badgeTone: "success" },
};

export default function InternationalBottomSheet({ inst, market, marketTab, onClose, watchlistId = null, fromWatchlist = false, onRemoved }) {
  const router = useRouter();
  const { requirePremium } = useSubscription();
  const token = inst?.instrumentToken ?? null;
  useLtpTokens(token ? [token] : []);
  const { ltp, change, changePct, ohlc } = useLtpToken(token);
  const currency = market === "forex" ? "" : "₹";
  const meta = MARKET_META[market] || MARKET_META.forex;
  const { label, exchange, instrumentType, badgeTone } = meta;
  const returnTab = marketTab || marketTabFromMarket(market);

  useEffect(() => {
    if (token) fetchAndHydrateOhlc([token]);
  }, [token]);

  const goBuy = () => {
    if (!requirePremium()) return;
    if (!inst?.id) return;
    storeMarketReturnTab(returnTab);
    if (market === "stocks") {
      sessionStorage.setItem("buyStock", JSON.stringify({ instrument: mapUsStockToInstrument(inst) }));
      router.push("/dashboard/stocks/buy");
    } else {
      sessionStorage.setItem("buyCrypto", JSON.stringify({ coin: mapIntlToLotsCoin(inst, market) }));
      router.push("/dashboard/crypto/buy");
    }
    onClose?.();
  };

  const goSell = () => {
    if (!requirePremium()) return;
    storeMarketReturnTab(returnTab);
    if (market === "stocks") {
      sessionStorage.setItem("sellStock", JSON.stringify({ instrument: mapUsStockToInstrument(inst) }));
      router.push("/dashboard/stocks/sell");
    } else {
      sessionStorage.setItem("sellCrypto", JSON.stringify({ coin: mapIntlToLotsCoin(inst, market) }));
      router.push("/dashboard/crypto/sell");
    }
    onClose?.();
  };

  const buySellRow = <SheetBuySellRow onBuy={goBuy} onSell={goSell} />;

  const watchlistTrailing =
    fromWatchlist && Number(watchlistId) > 0
      ? null
      : token && inst
        ? (
          <AddToWatchlistButton
            star
            payload={{
              instrumentToken: token,
              displayName: inst.name,
              instrumentType,
              optionInstrumentId: inst.id,
            }}
          />
        )
        : null;

  return (
    <TradeBottomSheet open={!!inst} onClose={onClose}>
      <SheetScaffold
        header={
          <SheetHeader
            symbol={inst?.symbol || inst?.name}
            logoUrl={inst?.logoUrl}
            title={inst?.name}
            subtitle={inst?.symbol || exchange}
            badge={label}
            badgeTone={badgeTone}
            onClose={onClose}
            trailing={watchlistTrailing}
          />
        }
        footer={fromWatchlist ? null : buySellRow}
      >
        <SheetPriceBlock ltp={ltp} change={change} changePct={changePct} currency={currency} />
        <SheetOhlcRow ohlc={ohlc} />

        <SheetActionRow>
          {fromWatchlist && Number(watchlistId) > 0 ? (
            <RemoveFromWatchlistButton
              watchlistId={watchlistId}
              onRemoved={onRemoved}
              onClose={onClose}
            />
          ) : null}
          <SheetActionButton disabled icon={BarChart3} label="Chart" />
          <SheetActionButton disabled icon={Bell} label="Alert" />
        </SheetActionRow>

        {fromWatchlist ? buySellRow : null}
      </SheetScaffold>
    </TradeBottomSheet>
  );
}
