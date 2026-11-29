"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Zap, Shield, Wallet, BarChart3, Clock, Headphones } from "lucide-react";

const ICONS = [Zap, BarChart3, Wallet, Shield, Clock, Headphones];

function CountUp({ end, suffix = "", duration = 2000 }) {
  const [val, setVal] = useState(0);
  const ref = useRef(null);
  const started = useRef(false);
  const target = Number(end) || 0;

  useEffect(() => {
    const obs = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || started.current) return;
        started.current = true;
        let start;
        const tick = (now) => {
          if (!start) start = now;
          const p = Math.min((now - start) / duration, 1);
          setVal(Math.floor((1 - Math.pow(1 - p, 4)) * target));
          if (p < 1) requestAnimationFrame(tick);
          else setVal(target);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.3 }
    );
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, [target, duration]);

  return (
    <span ref={ref}>
      {val}
      {suffix}
    </span>
  );
}

export default function PrismPlatform({ mission, stats, services }) {
  const statItems = (stats?.length ? stats : [
    { end: 50, suffix: "K+", label: "Active Traders" },
    { end: 5000, suffix: "+", label: "Instruments" },
    { end: 500, suffix: "×", label: "Max Leverage" },
  ]).slice(0, 3);

  const serviceItems = (services?.items?.length ? services.items : [
    { title: "Live market data", description: "Real-time ticks across every segment." },
    { title: "Smart orders", description: "SL, target, and bracket orders on autopilot." },
    { title: "Unified wallet", description: "One margin view for all your positions." },
  ]).slice(0, 6);

  return (
    <section id="platform" className="relative z-10 px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7 }}
          className="mb-16 text-center"
        >
          <p className="mb-3 text-xs font-semibold tracking-[0.25em] text-cyan-400/80 uppercase">
            {mission?.eyebrow || "Why us"}
          </p>
          <h2 className="prism-display mx-auto max-w-3xl text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
            {mission?.title || "Built for traders who move fast"}
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-400">
            {[mission?.body1, mission?.body2].filter(Boolean).join(" ") ||
              "Every segment shares the same wallet, margin view, and order book. No more juggling five apps to follow the markets you care about."}
          </p>
        </motion.div>

        <div className="mb-16 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {statItems.map((s, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1, duration: 0.6 }}
              className="prism-glass prism-glass--glow rounded-2xl p-8 text-center"
            >
              <p className="prism-display text-4xl font-bold text-white sm:text-5xl">
                <CountUp end={s.end} suffix={s.suffix} />
              </p>
              <p className="mt-2 text-xs tracking-[0.2em] text-slate-500 uppercase">{s.label}</p>
            </motion.div>
          ))}
        </div>

        <div className="prism-divider mb-12" />

        <div className="mb-8">
          <h3 className="prism-display text-2xl font-bold text-white sm:text-3xl">
            {services?.title || "Everything in one place"}
          </h3>
          {services?.subtitle && (
            <p className="mt-2 text-slate-400">{services.subtitle}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {serviceItems.map((item, i) => {
            const Icon = ICONS[i % ICONS.length];
            return (
              <motion.article
                key={i}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ delay: i * 0.07, duration: 0.5 }}
                whileHover={{ y: -4, transition: { duration: 0.2 } }}
                className="group prism-glass prism-glass--glow rounded-2xl p-6"
              >
                <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-violet-500/20 text-cyan-300 transition group-hover:from-cyan-500/30 group-hover:to-violet-500/30">
                  <Icon className="size-5" />
                </div>
                <h4 className="mb-2 font-semibold text-white">{item.title}</h4>
                <p className="text-sm leading-relaxed text-slate-400">{item.description}</p>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
