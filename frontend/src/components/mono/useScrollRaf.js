"use client";

import { useEffect, useRef } from "react";

/** Throttled scroll listener using requestAnimationFrame (mono template pattern). */
export function useScrollRaf(onScroll) {
  const rafRef = useRef(null);
  const handlerRef = useRef(onScroll);
  handlerRef.current = onScroll;

  useEffect(() => {
    const handleScroll = () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => handlerRef.current());
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);
}

/** Progress 0→1 while `ref` element scrolls through viewport. */
export function getSectionProgress(ref, multiplier = 2) {
  if (!ref?.current) return 0;
  const rect = ref.current.getBoundingClientRect();
  const scrollableHeight = window.innerHeight * multiplier;
  const scrolled = -rect.top;
  return Math.max(0, Math.min(1, scrolled / scrollableHeight));
}

/** Word-by-word blur reveal progress for a block element. */
export function getWordRevealProgress(element) {
  if (!element) return 0;
  const rect = element.getBoundingClientRect();
  const windowHeight = window.innerHeight;
  const startTrigger = windowHeight * 0.8;
  const endTrigger = windowHeight * 0.2;
  const descHeight = rect.height;

  if (descTopInRange(rect.top, descHeight, startTrigger, endTrigger)) {
    return Math.max(0, Math.min(1, (startTrigger - rect.top) / (startTrigger - endTrigger)));
  }
  return rect.top <= endTrigger ? 1 : 0;
}

function descTopInRange(top, height, start, end) {
  return top < start && top > end - height;
}

export function WordBlurText({ text, progress, className = "" }) {
  const words = String(text || "")
    .split(/\s+/)
    .filter(Boolean);

  return (
    <p className={className}>
      {words.map((word, i) => {
        const wordStart = i / words.length;
        const wordEnd = (i + 1) / words.length;
        const wordProgress = Math.max(
          0,
          Math.min(1, (progress - wordStart) / (wordEnd - wordStart))
        );
        const blur = Math.max(0, 40 - wordProgress * 40);
        const opacity = wordProgress;

        return (
          <span
            key={i}
            className="inline-block will-change-[filter,opacity]"
            style={{
              filter: `blur(${blur}px)`,
              opacity,
              marginRight: "0.28em",
            }}
          >
            {word}
          </span>
        );
      })}
    </p>
  );
}
