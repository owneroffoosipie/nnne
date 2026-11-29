"use client";

import { useEffect, useState } from "react";

/** True when viewport is at least `breakpoint` px (default lg = 1024). */
export function useIsDesktop(breakpoint = 1024) {
  // Start unresolved so SSR + first client paint match (avoids hydration mismatch).
  const [isDesktop, setIsDesktop] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${breakpoint}px)`);
    const update = () => setIsDesktop(mq.matches);
    update();
    setReady(true);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [breakpoint]);

  return { isDesktop, ready };
}
