import { useEffect } from "react";

/** Prevent background scroll while a sheet/modal is open (avoids layout jump). */
export function useSheetScrollLock(active) {
  useEffect(() => {
    if (!active || typeof window === "undefined") return;

    const html = document.documentElement;
    const body = document.body;

    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyPaddingRight: body.style.paddingRight,
    };

    const scrollRoots = [...document.querySelectorAll("[data-sheet-lock-scroll]")];
    const rootPrev = scrollRoots.map((el) => ({
      el,
      overflow: el.style.overflow,
      overscrollBehavior: el.style.overscrollBehavior,
      touchAction: el.style.touchAction,
      scrollTop: el.scrollTop,
    }));

    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    scrollRoots.forEach((el) => {
      el.style.overflow = "hidden";
      el.style.overscrollBehavior = "none";
    });

    return () => {
      html.style.overflow = prev.htmlOverflow;
      body.style.overflow = prev.bodyOverflow;
      body.style.paddingRight = prev.bodyPaddingRight;
      rootPrev.forEach(({ el, overflow, overscrollBehavior, touchAction, scrollTop }) => {
        el.style.overflow = overflow;
        el.style.overscrollBehavior = overscrollBehavior;
        el.style.touchAction = touchAction;
        el.scrollTop = scrollTop;
      });
    };
  }, [active]);
}

/** Clear stale inline styles if a sheet/chart lock unmounted without running cleanup. */
export function clearStaleSheetScrollLock() {
  if (typeof window === "undefined") return;
  const html = document.documentElement;
  const body = document.body;
  html.style.overflow = "";
  html.style.overscrollBehavior = "";
  html.style.overscrollBehaviorY = "";
  html.style.touchAction = "";
  body.style.overflow = "";
  body.style.paddingRight = "";
  body.style.position = "";
  body.style.top = "";
  body.style.width = "";
  body.style.overscrollBehavior = "";
  body.style.overscrollBehaviorY = "";
  body.style.touchAction = "";
  document.querySelectorAll("[data-sheet-lock-scroll]").forEach((el) => {
    el.style.overflow = "";
    el.style.overscrollBehavior = "";
    el.style.touchAction = "";
  });
}
