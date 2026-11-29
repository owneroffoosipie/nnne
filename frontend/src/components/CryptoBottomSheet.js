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
import { storeMarketReturnTab } from "@/lib/marketTab";
import { cryptoBaseSymbol, cryptoTradingViewSymbol } from "@/lib/cryptoSymbol";

export default function CryptoBottomSheet({ coin, marketTab = "crypto", onClose, watchlistId = null, fromWatchlist = false, onRemoved }) {
  const router = useRouter();
  const { requirePremium } = useSubscription();
  const token = coin?.instrumentToken || (coin?.symbol ? `crypto:${coin.symbol}` : null);
  useLtpTokens(token ? [token] : []);
  const { ltp, change, changePct, ohlc } = useLtpToken(token);
  const baseSymbol = cryptoBaseSymbol(coin?.symbol) || coin?.symbol;

  useEffect(() => {
    if (token) fetchAndHydrateOhlc([token]);
  }, [token]);

  const goBuy = () => {
    if (!requirePremium()) return;
    storeMarketReturnTab(marketTab);
    sessionStorage.setItem("buyCrypto", JSON.stringify({ coin }));
    router.push("/dashboard/crypto/buy");
    onClose?.();
  };

  const goSell = () => {
    if (!requirePremium()) return;
    storeMarketReturnTab(marketTab);
    sessionStorage.setItem("sellCrypto", JSON.stringify({ coin }));
    router.push("/dashboard/crypto/sell");
    onClose?.();
  };

  const goChart = () => {
    storeMarketReturnTab(marketTab);
    const tv = cryptoTradingViewSymbol(coin);
    router.push(
      `/dashboard/crypto/chart?symbol=${encodeURIComponent(coin.symbol)}&tv=${encodeURIComponent(tv)}&title=${encodeURIComponent(coin.name)}&id=${coin.id}`
    );
    onClose?.();
  };

  const buySellRow = <SheetBuySellRow onBuy={goBuy} onSell={goSell} />;

  const watchlistTrailing =
    fromWatchlist && Number(watchlistId) > 0 ? null : (
      <AddToWatchlistButton
        star
        payload={{
          instrumentToken: token,
          displayName: coin?.name,
          instrumentType: "crypto",
          optionInstrumentId: coin?.id,
        }}
      />
    );

  return (
    <TradeBottomSheet open={!!coin} onClose={onClose}>
      <SheetScaffold
        header={
          <SheetHeader
            symbol={baseSymbol || coin?.name}
            logoUrl={coin?.logoUrl}
            title={coin?.name}
            subtitle={baseSymbol || "Crypto"}
            badge="CRYPTO"
            badgeTone="amber"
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
          <SheetActionButton onClick={goChart} icon={BarChart3} label="Chart" />
          <SheetActionButton disabled icon={Bell} label="Alert" />
        </SheetActionRow>

        {fromWatchlist ? buySellRow : null}
      </SheetScaffold>
    </TradeBottomSheet>
  );
}
