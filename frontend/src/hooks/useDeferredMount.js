"use client";

import { useEffect, useState } from "react";

/** Wait until the browser is idle (or timeout) before mounting heavy UI. */
export function useDeferredMount(delayMs = 2500) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const activate = () => {
      if (!cancelled) setReady(true);
    };

    if (typeof requestIdleCallback === "function") {
      const idleId = requestIdleCallback(activate, { timeout: delayMs });
      return () => {
        cancelled = true;
        cancelIdleCallback(idleId);
      };
    }

    const timerId = setTimeout(activate, delayMs);
    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [delayMs]);

  return ready;
}
