"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GripHorizontal, GripVertical } from "lucide-react";

/**
 * Drag-to-resize for split panels.
 * Resize only starts after pressing the grip button and dragging.
 */
export function usePanelResize(axis, options = {}) {
  const {
    min = 200,
    max = 800,
    defaultSize = axis === "horizontal" ? 390 : 55,
    storageKey,
    unit = axis === "horizontal" ? "px" : "%",
  } = options;

  const [size, setSize] = useState(() => {
    if (typeof window === "undefined" || !storageKey) return defaultSize;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw == null) return defaultSize;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaultSize;
    } catch {
      return defaultSize;
    }
  });
  const [isDragging, setIsDragging] = useState(false);

  const dragging = useRef(false);
  const moved = useRef(false);
  const startPos = useRef(0);
  const startSize = useRef(size);
  const containerRef = useRef(null);
  const sizeRef = useRef(size);

  useEffect(() => {
    sizeRef.current = size;
  }, [size]);

  useEffect(() => {
    if (!storageKey || typeof window === "undefined") return;
    try {
      localStorage.setItem(storageKey, String(size));
    } catch {}
  }, [size, storageKey]);

  const onPointerMove = useCallback(
    (e) => {
      if (!dragging.current) return;
      const pos = axis === "horizontal" ? e.clientX : e.clientY;
      // Ignore tiny jitter — don't resize until user actually drags
      if (!moved.current) {
        if (Math.abs(pos - startPos.current) < 4) return;
        moved.current = true;
        setIsDragging(true);
      }

      const container = containerRef.current;
      if (axis === "horizontal") {
        if (unit === "%" && container) {
          const rect = container.getBoundingClientRect();
          if (rect.width <= 0) return;
          const pct = ((e.clientX - rect.left) / rect.width) * 100;
          setSize(Math.min(max, Math.max(min, pct)));
          return;
        }
        const dx = e.clientX - startPos.current;
        setSize(Math.min(max, Math.max(min, startSize.current + dx)));
      } else if (!container) {
        const dy = e.clientY - startPos.current;
        setSize(Math.min(max, Math.max(min, startSize.current + dy)));
      } else {
        const rect = container.getBoundingClientRect();
        if (rect.height <= 0) return;
        const pct = ((e.clientY - rect.top) / rect.height) * 100;
        setSize(Math.min(max, Math.max(min, pct)));
      }
    },
    [axis, min, max, unit]
  );

  const onPointerUp = useCallback(
    (e) => {
      if (!dragging.current) return;
      dragging.current = false;
      moved.current = false;
      setIsDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try {
        e.currentTarget?.releasePointerCapture?.(e.pointerId);
      } catch {}
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    },
    [onPointerMove]
  );

  const onPointerDown = useCallback(
    (e) => {
      // Only left click / primary touch
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      dragging.current = true;
      moved.current = false;
      startPos.current = axis === "horizontal" ? e.clientX : e.clientY;
      startSize.current = sizeRef.current;
      document.body.style.cursor = axis === "horizontal" ? "col-resize" : "row-resize";
      document.body.style.userSelect = "none";
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [axis, onPointerMove, onPointerUp]
  );

  useEffect(() => {
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [onPointerMove, onPointerUp]);

  const style =
    unit === "%"
      ? axis === "horizontal"
        ? { width: `${size}%`, minWidth: 0 }
        : { height: `${size}%`, minHeight: 0 }
      : { width: size, minWidth: min, maxWidth: max };

  return {
    size,
    setSize,
    style,
    containerRef,
    isDragging,
    handleProps: { onPointerDown },
  };
}

/** Thin split line + a real grip button that must be pressed to resize. */
export function ResizeHandle({ axis = "horizontal", onPointerDown, isDragging = false, className = "" }) {
  const isH = axis === "horizontal";
  const Grip = isH ? GripVertical : GripHorizontal;

  return (
    <div
      role="separator"
      aria-orientation={isH ? "vertical" : "horizontal"}
      className={`relative z-10 flex shrink-0 items-center justify-center pointer-events-none ${
        isH ? "w-3" : "h-3"
      } ${className}`}
    >
      {/* Visual split line only — not interactive */}
      <div
        className={`absolute bg-zinc-200 dark:bg-zinc-700 ${
          isH ? "inset-y-0 left-1/2 w-px -translate-x-1/2" : "inset-x-0 top-1/2 h-px -translate-y-1/2"
        }`}
      />

      {/* Grip button — only this starts a resize drag */}
      <button
        type="button"
        aria-label="Resize panels"
        title="Drag to resize"
        onPointerDown={onPointerDown}
        className={`pointer-events-auto relative z-10 flex items-center justify-center rounded-md border shadow-sm transition-colors ${
          isH ? "h-9 w-4 cursor-col-resize" : "h-4 w-9 cursor-row-resize"
        } ${
          isDragging
            ? "border-primary bg-primary text-white"
            : "border-zinc-300 bg-white text-zinc-500 hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
        }`}
      >
        <Grip className="size-3.5" strokeWidth={2.5} />
      </button>
    </div>
  );
}
