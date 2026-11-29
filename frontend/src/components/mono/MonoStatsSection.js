"use client";

import { useEffect, useRef, useState } from "react";

function StatCell({ end, suffix, label, delay, isVisible }) {
  const [count, setCount] = useState(0);
  const startedRef = useRef(false);
  const target = Math.max(0, Number(end) || 0);

  useEffect(() => {
    if (!isVisible || startedRef.current) return;
    startedRef.current = true;
    if (target === 0) return;

    let startTime;
    let frame;
    const duration = 2000;

    const animate = (now) => {
      if (!startTime) startTime = now;
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      setCount(Math.floor(eased * target));
      if (progress < 1) frame = requestAnimationFrame(animate);
      else setCount(target);
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [isVisible, target]);

  return (
    <div
      className={`border border-[#E5E5E5] px-6 py-10 text-center transition-all duration-1000 md:px-8 md:py-14 ${
        isVisible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
      }`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      <p className="text-5xl font-bold tracking-tighter text-[#0A0A0A] md:text-6xl">
        {count}
        {suffix || ""}
      </p>
      <p className="mt-3 text-xs font-medium tracking-[0.2em] text-[#737373] uppercase">{label}</p>
    </div>
  );
}

export default function MonoStatsSection({ stats = [] }) {
  const [isVisible, setIsVisible] = useState(false);
  const items = (stats.length
    ? stats
    : [
        { end: 50, suffix: "K+", label: "Active Traders" },
        { end: 5000, suffix: "+", label: "Instruments" },
        { end: 500, suffix: "×", label: "Max Leverage" },
      ]
  ).slice(0, 4);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsVisible(true);
      },
      { threshold: 0.2 }
    );
    const el = document.getElementById("mono-stats");
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section id="mono-stats" className="bg-white px-4 py-20 md:px-6 md:py-28">
      <div className="mx-auto max-w-6xl">
        <p className="mb-10 text-center text-xs font-medium tracking-[0.2em] text-[#737373] uppercase">
          Trusted by traders worldwide
        </p>
        <div className="grid grid-cols-1 gap-0 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((stat, i) => (
            <StatCell
              key={i}
              end={stat.end}
              suffix={stat.suffix}
              label={stat.label}
              delay={150 + i * 100}
              isVisible={isVisible}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
