"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue } from "framer-motion";

/**
 * Android-style horizontal pager: finger follows, adjacent pages visible while dragging.
 * Visited pages stay mounted so swipes do not remount/refetch.
 */
export default function SwipePager({
  index = 0,
  pageCount = 1,
  onIndexChange,
  renderPage,
  enabled = true,
  className = "",
  /** Extra pages to keep mounted around the active index (before first visit). */
  overscan = 1,
  /** When true, mount every page once width is known (best for markets tab swipe). */
  keepAllMounted = false,
}) {
  const viewportRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const animatingRef = useRef(false);
  const indexRef = useRef(index);
  const onIndexChangeRef = useRef(onIndexChange);
  const x = useMotionValue(0);
  const visitedRef = useRef(new Set([index]));
  const [, bumpVisited] = useState(0);

  indexRef.current = index;
  onIndexChangeRef.current = onIndexChange;

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth || 0);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Remember visited pages so swiping back does not remount (no fetch flash).
  useEffect(() => {
    if (visitedRef.current.has(index)) return;
    visitedRef.current.add(index);
    bumpVisited((n) => n + 1);
  }, [index]);

  // When pageCount changes, prune out-of-range indexes (do not bump on every index change).
  useEffect(() => {
    let changed = false;
    const next = new Set();
    visitedRef.current.forEach((i) => {
      if (i >= 0 && i < pageCount) next.add(i);
      else changed = true;
    });
    const active = Math.max(0, Math.min(pageCount - 1, indexRef.current));
    if (!next.has(active)) {
      next.add(active);
      changed = true;
    }
    if (keepAllMounted) {
      for (let i = 0; i < pageCount; i += 1) {
        if (!next.has(i)) {
          next.add(i);
          changed = true;
        }
      }
    }
    if (!changed && next.size === visitedRef.current.size) return;
    visitedRef.current = next;
    bumpVisited((n) => n + 1);
  }, [pageCount, keepAllMounted]);

  // Block browser pull-to-refresh only while actively swiping horizontally.
  useEffect(() => {
    if (!dragging) return undefined;
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overscrollBehaviorY;
    const prevBody = body.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "none";
    body.style.overscrollBehaviorY = "none";
    return () => {
      html.style.overscrollBehaviorY = prevHtml;
      body.style.overscrollBehaviorY = prevBody;
    };
  }, [dragging]);

  // Slide to current index on tab click / external change (same spring as finger release).
  useEffect(() => {
    if (!width || dragging || animatingRef.current) return;
    const target = -index * width;
    const current = x.get();
    if (Math.abs(current - target) < 2) {
      x.set(target);
      return;
    }
    animatingRef.current = true;
    animate(x, target, {
      type: "spring",
      stiffness: 420,
      damping: 42,
      mass: 0.85,
      onComplete: () => {
        animatingRef.current = false;
      },
    });
  }, [index, width, dragging, x]);

  const settleTo = useCallback(
    (nextIndex) => {
      if (!width) return;
      const clamped = Math.max(0, Math.min(pageCount - 1, nextIndex));
      animatingRef.current = true;
      animate(x, -clamped * width, {
        type: "spring",
        stiffness: 420,
        damping: 42,
        mass: 0.85,
        onComplete: () => {
          animatingRef.current = false;
          setDragging(false);
          if (clamped !== indexRef.current) {
            onIndexChangeRef.current?.(clamped);
          }
        },
      });
    },
    [width, pageCount, x]
  );

  const onDragStart = useCallback(() => {
    if (!enabled || pageCount < 2) return;
    animatingRef.current = false;
    setDragging(true);
    const cur = indexRef.current;
    let changed = false;
    [cur - 1, cur, cur + 1].forEach((i) => {
      if (i < 0 || i >= pageCount) return;
      if (!visitedRef.current.has(i)) {
        visitedRef.current.add(i);
        changed = true;
      }
    });
    if (changed) bumpVisited((n) => n + 1);
  }, [enabled, pageCount]);

  const onDragEnd = useCallback(
    (_e, info) => {
      if (!width) {
        setDragging(false);
        return;
      }
      const current = indexRef.current;
      const offset = info.offset.x;
      const velocity = info.velocity.x;
      const distanceThreshold = Math.min(96, width * 0.22);
      let next = current;
      if ((offset < -distanceThreshold || velocity < -550) && current < pageCount - 1) {
        next = current + 1;
      } else if ((offset > distanceThreshold || velocity > 550) && current > 0) {
        next = current - 1;
      }
      settleTo(next);
    },
    [width, pageCount, settleTo]
  );

  const mountSet = new Set(visitedRef.current);
  if (keepAllMounted) {
    for (let i = 0; i < pageCount; i += 1) mountSet.add(i);
  } else {
    for (let i = index - overscan; i <= index + overscan; i += 1) {
      if (i >= 0 && i < pageCount) mountSet.add(i);
    }
    if (dragging) {
      if (index > 0) mountSet.add(index - 1);
      if (index < pageCount - 1) mountSet.add(index + 1);
    }
  }

  return (
    <div
      ref={viewportRef}
      className={`relative min-h-0 flex-1 overflow-hidden overscroll-x-none bg-[var(--dash-bg)] dark:bg-background ${className}`}
      style={{ overscrollBehaviorX: "none", touchAction: "pan-y" }}
    >
      {width > 0 ? (
        <motion.div
          className="flex h-full bg-white will-change-transform dark:bg-background"
          style={{
            x,
            width: pageCount * width,
            touchAction: "pan-y",
          }}
          drag={enabled && pageCount > 1 ? "x" : false}
          dragDirectionLock
          dragElastic={0.14}
          dragMomentum={false}
          dragConstraints={{
            left: -Math.max(0, pageCount - 1) * width,
            right: 0,
          }}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        >
          {Array.from({ length: pageCount }, (_, i) => (
            <div
              key={i}
              className="h-full shrink-0 overflow-y-auto overscroll-y-contain bg-white [-webkit-overflow-scrolling:touch] dark:bg-background"
              style={{ width, touchAction: "pan-y" }}
              aria-hidden={i !== index}
            >
              {mountSet.has(i) ? renderPage(i) : null}
            </div>
          ))}
        </motion.div>
      ) : (
        <div className="h-full min-h-0 overflow-y-auto">
          {renderPage(index)}
        </div>
      )}
    </div>
  );
}
