"use client";

import { useEffect, useRef, useState } from "react";

/** True when element is intersecting the viewport (with optional rootMargin). */
export function useInView(options = {}) {
  const { rootMargin = "0px", threshold = 0 } = options;
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { rootMargin, threshold }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin, threshold]);

  return { ref, inView };
}

/** Prefer lighter landing animations on mobile or when user requests reduced motion. */
export function useLiteMode() {
  const [lite, setLite] = useState(true);

  useEffect(() => {
    const mqMobile = window.matchMedia("(max-width: 768px)");
    const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    const update = () => setLite(mqMobile.matches || mqReduce.matches);
    update();
    mqMobile.addEventListener("change", update);
    mqReduce.addEventListener("change", update);
    return () => {
      mqMobile.removeEventListener("change", update);
      mqReduce.removeEventListener("change", update);
    };
  }, []);

  return lite;
}
