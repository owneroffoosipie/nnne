"use client";

import { useEffect, useRef, useState } from "react";
import GradientText from "./reactbits/GradientText";

function StatItem({ end, suffix, label, delay, isVisible }) {
  const [count, setCount] = useState(0);
  const startedRef = useRef(false);
  const target = Math.max(0, Number(end) || 0);

  useEffect(() => {
    if (!isVisible || startedRef.current) return;
    startedRef.current = true;

    if (target === 0) {
      setCount(0);
      return;
    }

    let startTime;
    let animationFrame;
    const duration = 2000;

    const animate = (currentTime) => {
      if (!startTime) startTime = currentTime;
      const progress = Math.min((currentTime - startTime) / duration, 1);
      const easeOutQuart = 1 - Math.pow(1 - progress, 4);
      setCount(Math.floor(easeOutQuart * target));
      if (progress < 1) animationFrame = requestAnimationFrame(animate);
      else setCount(target);
    };

    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [isVisible, target]);

  return (
    <div
      className={`text-center transition-all duration-1000 ${isVisible ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      <p className="font-serif mb-2 text-5xl leading-none font-medium tracking-tight text-white md:text-6xl lg:text-7xl">
        {count}
        <span className="text-primary">{suffix || ""}</span>
      </p>
      <p className="text-xs font-medium tracking-[0.18em] text-zinc-500 uppercase">{label}</p>
    </div>
  );
}

export default function StatsSection({ stats = [] }) {
  const [isVisible, setIsVisible] = useState(false);
  const items = (stats.length
    ? stats
    : [
        { end: 50, suffix: "K+", label: "Active Traders" },
        { end: 5000, suffix: "+", label: "Instruments" },
        { end: 500, suffix: "×", label: "Max Leverage" },
      ]
  ).slice(0, 3);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsVisible(true);
      },
      { threshold: 0.2 }
    );
    const section = document.getElementById("stats-section");
    if (section) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section id="stats-section" className="homie-section-soft relative px-6 py-20 md:py-28">
      <div className="homie-stat-divider absolute top-0 right-12 left-12 h-px md:right-24 md:left-24" />
      <p className="mb-10 text-center text-sm text-zinc-500">
        Trusted by traders · <GradientText className="font-semibold">Live stats</GradientText>
      </p>
      <div className="mx-auto max-w-5xl">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-3 md:gap-8 lg:gap-12">
          {items.map((stat, i) => (
            <StatItem
              key={i}
              end={stat.end}
              suffix={stat.suffix}
              label={stat.label}
              delay={200 + i * 100}
              isVisible={isVisible}
            />
          ))}
        </div>
      </div>
      <div className="homie-stat-divider absolute right-12 bottom-0 left-12 h-px md:right-24 md:left-24" />
    </section>
  );
}
