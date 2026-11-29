/** Warm Next.js route chunks so deposit/withdraw/settings feel instant. */

const WALLET_ROUTES = [
  "/dashboard/wallet",
  "/dashboard/wallet/deposit",
  "/dashboard/wallet/withdraw",
];

const PROFILE_ROUTES = [
  "/dashboard/profile",
  "/dashboard/profile/settings",
  "/dashboard/profile/transactions",
  "/dashboard/profile/report",
  "/dashboard/profile/kyc",
  "/dashboard/profile/refer",
  "/dashboard/profile/app-code",
  "/dashboard/profile/edit",
];

const TRADE_ROUTES = [
  "/dashboard/portfolio",
  "/dashboard/ledger",
];

export function prefetchRouteList(router, hrefs = []) {
  if (!router?.prefetch || typeof window === "undefined") return;
  for (const href of hrefs) {
    try {
      router.prefetch(href);
    } catch {
      /* ignore */
    }
  }
}

export function prefetchWalletFlows(router) {
  prefetchRouteList(router, WALLET_ROUTES);
}

export function prefetchProfileFlows(router) {
  prefetchRouteList(router, [...PROFILE_ROUTES, ...WALLET_ROUTES, ...TRADE_ROUTES]);
}
