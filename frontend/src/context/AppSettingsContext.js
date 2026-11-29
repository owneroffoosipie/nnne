"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { safeJson } from "@/lib/safeJson";

import { normalizeAppType } from "@/lib/appType";
import { APP_NAME, resolveAppDisplayName } from "@/lib/branding";
import { getPublicSettingsUrl } from "@/lib/publicApiUrl";
import { parseShowLtpUi, shouldShowBidAskColumns, shouldShowLtpColumn } from "@/lib/showLtpUi";
import { isLtpTradingMode, parseTradingPriceMode } from "@/lib/tradingPriceMode";

const DEFAULT = {
  app_name: APP_NAME,
  app_logo_url: "",
  app_logo_dark_url: "",
  app_type: "normal",
  trading_price_mode: "bid_ask",
  show_ltp_ui: "1",
  option_spread_percent: "1",
  option_spread_cap_rs: "1",
  mcx_option_spread_percent: "1",
  mcx_option_spread_cap_rs: "1",
  beta_popup_enabled: "0",
  beta_popup_title: "Beta Version",
  beta_popup_message:
    "This is a beta version of the app. If you encounter any problem in trading or find any bug, please report it to customer support immediately.",
  beta_popup_version: "1",
  support_telegram: "",
  support_whatsapp: "",
  support_phone: "",
  support_email: "",
  min_free_margin_to_trade: "0",
};

const AppSettingsContext = createContext(DEFAULT);
const AppSettingsLoadedContext = createContext(false);

export function AppSettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULT);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const load = () => {
      fetch(getPublicSettingsUrl("/api/settings"))
        .then((r) => safeJson(r, {}))
        .then((d) => {
          if (!d?.settings) return;
          const next = { ...d.settings };
          if ("app_name" in next) {
            next.app_name = resolveAppDisplayName(next.app_name);
          }
          setSettings((p) => {
            let changed = false;
            const merged = { ...p };
            for (const [k, v] of Object.entries(next)) {
              if (merged[k] !== v) {
                merged[k] = v;
                changed = true;
              }
            }
            return changed ? merged : p;
          });
        })
        .catch(() => {})
        .finally(() => setLoaded(true));
    };
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(load, 15000);
    return () => {
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, []);

  return (
    <AppSettingsLoadedContext.Provider value={loaded}>
      <AppSettingsContext.Provider value={settings}>
        {children}
      </AppSettingsContext.Provider>
    </AppSettingsLoadedContext.Provider>
  );
}

export function useAppSettings() {
  return useContext(AppSettingsContext);
}

/** True after the first /api/settings response (success or failure). */
export function useAppSettingsLoaded() {
  return useContext(AppSettingsLoadedContext);
}

export function useAppDisplayName() {
  const { app_name } = useAppSettings();
  return resolveAppDisplayName(app_name);
}

/** "normal" | "paper" — use when branching UI for paper trading later */
export function useAppType() {
  const { app_type } = useAppSettings();
  return normalizeAppType(app_type);
}

/** Admin trading quote mode: "bid_ask" | "ltp". */
export function useTradingPriceMode() {
  const { trading_price_mode } = useAppSettings();
  return parseTradingPriceMode(trading_price_mode);
}

export function useIsLtpTradingMode() {
  return isLtpTradingMode(useTradingPriceMode());
}

/** When false, hide LTP in bid/LTP/ask quote displays (frontend only). Always true in LTP mode. */
export function useShowLtpUi() {
  const { show_ltp_ui, trading_price_mode } = useAppSettings();
  return shouldShowLtpColumn({ tradingPriceMode: trading_price_mode, showLtpUi: show_ltp_ui });
}

/** When false (LTP mode), hide Bid/Ask everywhere in the user panel. */
export function useShowBidAskUi() {
  const { trading_price_mode } = useAppSettings();
  return shouldShowBidAskColumns(trading_price_mode);
}
