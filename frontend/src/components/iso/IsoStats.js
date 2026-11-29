"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";

function AnimatedCounter({ value, suffix, isInView }) {
  const [count, setCount] = useState(0);
  const target = Number(value) || 0;

  useEffect(() => {
    if (!isInView || target === 0) return;
    const duration = 2000;
    const steps = 60;
    const increment = target / steps;
    let current = 0;
    const timer = setInterval(() => {
      current += increment;
      if (current >= target) {
        setCount(target);
        clearInterval(timer);
      } else {
        setCount(current);
      }
    }, duration / steps);
    return () => clearInterval(timer);
  }, [isInView, target]);

  const display = target >= 100 ? Math.round(count) : count.toFixed(target % 1 !== 0 ? 2 : 0);
  return <span>{display}{suffix}</span>;
}

const COLORS = ["iso-text-teal", "iso-text-coral", "iso-text-gold", "iso-text-teal"];

export default function IsoStats({ stats }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-80px" });

  const items = (stats?.length ? stats : [
    { end: 50, suffix: "K+", label: "Active Traders" },
    { end: 5000, suffix: "+", label: "Instruments" },
    { end: 500, suffix: "×", label: "Max Leverage" },
    { end: 6, suffix: "+", label: "Market segments" },
  ]).slice(0, 4);

  return (
    <section ref={ref} className="iso-bg-fg relative overflow-hidden py-16 md:py-20">
      <div
        className="absolute inset-0 opacity-5"
        style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, white 1px, transparent 0)",
          backgroundSize: "40px 40px",
        }}
      />
      <div className="iso-container relative z-10 flex flex-col items-center justify-center">
        <div className="flex w-full flex-wrap items-center justify-center gap-8 sm:gap-12 md:gap-16 lg:gap-20">
          {items.map((stat, index) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 25 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.6, delay: index * 0.1 }}
              className="flex min-w-[130px] max-w-[220px] flex-1 flex-col items-center justify-center text-center"
            >
              <div className={`text-4xl font-extrabold md:text-5xl lg:text-6xl ${COLORS[index % COLORS.length]}`}>
                <AnimatedCounter value={stat.end} suffix={stat.suffix || ""} isInView={isInView} />
              </div>
              <div className="mt-2 text-center text-xs font-medium tracking-wide text-[hsl(210_20%_98%/0.75)] sm:text-sm md:text-base">
                {stat.label}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
