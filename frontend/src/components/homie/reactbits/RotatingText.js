"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

export default function RotatingText({
  words = [],
  interval = 2800,
  className = "",
}) {
  const list = words.filter(Boolean);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (list.length < 2) return undefined;
    const t = setInterval(() => setIdx((i) => (i + 1) % list.length), interval);
    return () => clearInterval(t);
  }, [list.length, interval]);

  if (!list.length) return null;
  const current = list[idx % list.length];

  return (
    <span className={`relative inline-block min-h-[1.2em] ${className}`}>
      <AnimatePresence mode="wait">
        <motion.span
          key={current}
          initial={{ opacity: 0, y: 28, filter: "blur(10px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -24, filter: "blur(8px)" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block bg-gradient-to-r from-amber-300 via-orange-400 to-amber-200 bg-clip-text text-transparent"
        >
          {current}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
