"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSheetScrollLock } from "@/hooks/useSheetScrollLock";
import { SHEET_BACKDROP_CLASS, SHEET_PANEL_CLASS } from "@/lib/mobileLayout";
import { SheetDragHandle } from "@/components/TradeSheetUi";

const SHEET_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Lightweight bottom sheet — CSS transform instead of framer-motion. */
export default function TradeBottomSheet({ open, onClose, children }) {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);

  useLayoutEffect(() => setMounted(true), []);
  useSheetScrollLock(open);

  useEffect(() => {
    if (!open) {
      setShown(false);
      return;
    }
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  if (!mounted || !open) return null;

  return createPortal(
    <>
      <div
        role="presentation"
        onClick={typeof onClose === "function" ? onClose : undefined}
        className={`${SHEET_BACKDROP_CLASS} backdrop-blur-[2px] transition-opacity duration-200 ${
          shown ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        className={`${SHEET_PANEL_CLASS} translate-y-full transition-transform duration-300 motion-reduce:transition-none ${
          shown ? "!translate-y-0" : ""
        }`}
        style={{ transitionTimingFunction: SHEET_EASE }}
        onClick={(e) => e.stopPropagation()}
      >
        <SheetDragHandle />
        {children}
      </div>
    </>,
    document.body
  );
}
