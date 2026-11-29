/**
 * Run a Next.js navigation inside the CSS View Transitions API when available.
 * Used for important trade flows (buy/sell/chart). Secondary pages use normal nav.
 */

export function prefersReducedMotion() {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Buy / sell / chart — keep these feeling smooth; wallet/history stay plain. */
export function isSmoothTradePath(href) {
  if (!href || typeof href !== "string") return false;
  try {
    const path = href.startsWith("http") ? new URL(href).pathname : href.split("?")[0];
    if (path.includes("/buy") || path.includes("/sell")) return true;
    if (
      path === "/dashboard/chart"
      || path.startsWith("/dashboard/crypto/chart")
      || path.startsWith("/dashboard/forex/chart")
      || path.startsWith("/dashboard/comex/chart")
      || path.startsWith("/dashboard/indices/chart")
      || path.startsWith("/dashboard/us-stocks/chart")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function navigateWithViewTransition(update) {
  if (typeof document === "undefined" || typeof update !== "function") {
    update?.();
    return;
  }
  if (prefersReducedMotion() || typeof document.startViewTransition !== "function") {
    update();
    return;
  }
  try {
    document.startViewTransition(() => {
      update();
    });
  } catch {
    update();
  }
}

/** Click handler for next/link — VT only on trade paths; otherwise normal navigation. */
export function viewTransitionClick(router, href, { replace = false, scroll = true } = {}) {
  return (event) => {
    if (
      event.defaultPrevented
      || event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
    ) {
      return;
    }
    if (!isSmoothTradePath(href)) {
      return; // let the browser / Next Link handle normally
    }
    event.preventDefault();
    navigateWithViewTransition(() => {
      if (replace) router.replace(href, { scroll });
      else router.push(href, { scroll });
    });
  };
}
