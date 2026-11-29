/** Notify wallet/subscription listeners to reload /api/user/me after balance-affecting actions. */
export function dispatchWalletRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("wallet:refresh"));
  }
}
