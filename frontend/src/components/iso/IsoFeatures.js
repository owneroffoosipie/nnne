"use client";

import { useRef } from "react";
import { motion, useInView } from "framer-motion";
import { Bot, Zap, Shield, LineChart, Layers, Globe } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";

const DEFAULT = [
  { icon: Bot, title: "Algo trading bots", description: "Deploy automated strategies that credit systematic yield on a set cycle.", color: "teal", stat: "AUTO", statLabel: "bot yield" },
  { icon: Zap, title: "Live market data", description: "Real-time LTP across NSE, MCX, crypto, forex, and US stocks.", color: "coral", stat: "<10ms", statLabel: "tick latency" },
  { icon: Shield, title: "Secure execution", description: "Encrypted sessions, audit trails, and role-based access for every account.", color: "gold", stat: "256-bit", statLabel: "encryption" },
  { icon: LineChart, title: "Smart orders", description: "Limit, stop-loss, and target orders that fire automatically at your price.", color: "teal", stat: "SL/TP", statLabel: "built-in" },
  { icon: Layers, title: "Unified wallet", description: "One margin view across every segment — no more juggling multiple apps.", color: "coral", stat: "1", statLabel: "wallet" },
  { icon: Globe, title: "Global markets", description: "Trade Indian equities, commodities, crypto, forex, indices, and US stocks.", color: "gold", stat: "6+", statLabel: "segments" },
];

const COLOR_MAP = {
  teal: { bg: "iso-bg-teal-10", text: "iso-text-teal", border: "iso-border-teal-20" },
  coral: { bg: "iso-bg-coral-10", text: "iso-text-coral", border: "iso-border-coral-20" },
  gold: { bg: "iso-bg-gold-10", text: "iso-text-gold", border: "iso-border-gold-20" },
};

function FeatureCard({ feature, index }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-80px" });
  const colors = COLOR_MAP[feature.color] || COLOR_MAP.teal;
  const Icon = feature.icon;

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 40 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.6, delay: index * 0.1 }}
      className="group iso-card relative p-6 transition hover:shadow-xl"
    >
      <div className={`mb-4 flex size-12 items-center justify-center rounded-xl ${colors.bg} ${colors.text} transition group-hover:scale-110`}>
        <Icon className="size-6" />
      </div>
      <h3 className="mb-2 text-xl font-semibold">{feature.title}</h3>
      <p className="iso-text-muted mb-4 leading-relaxed">{feature.description}</p>
      <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 ${colors.bg} ${colors.border}`}>
        <span className={`text-sm font-bold ${colors.text}`}>{feature.stat}</span>
        <span className="iso-text-muted text-xs">{feature.statLabel}</span>
      </div>
      <div className={`absolute inset-0 -z-10 rounded-2xl opacity-0 blur-xl transition group-hover:opacity-50 ${colors.bg}`} />
    </motion.div>
  );
}

export default function IsoFeatures({ services, features }) {
  const displayName = useAppDisplayName();
  const sectionRef = useRef(null);
  const isInView = useInView(sectionRef, { once: true, margin: "-100px" });

  const fromServices = services?.items?.map((item, i) => ({
    icon: DEFAULT[i % DEFAULT.length].icon,
    title: item.title,
    description: item.description,
    color: ["teal", "coral", "gold", "teal", "coral", "gold"][i % 6],
    stat: DEFAULT[i % DEFAULT.length].stat,
    statLabel: DEFAULT[i % DEFAULT.length].statLabel,
  }));

  const items = fromServices?.length >= 3 ? fromServices.slice(0, 6) : DEFAULT;

  return (
    <section id="features" className="relative overflow-hidden py-24 lg:py-32">
      <div className="absolute top-0 right-0 left-0 h-24 origin-top-left -translate-y-12 -skew-y-2 bg-[hsl(210_20%_98%)]" />

      <div className="iso-container relative z-10">
        <motion.div
          ref={sectionRef}
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="mx-auto mb-16 max-w-3xl text-center"
        >
          <span className="iso-bg-muted iso-text-muted mb-4 inline-block rounded-full px-4 py-1.5 text-sm font-medium">
            Features
          </span>
          <h2 className="iso-display mb-6 text-3xl font-bold text-balance md:text-4xl lg:text-5xl">
            Everything you need to{" "}
            <span className="iso-text-teal">run algos</span>
          </h2>
          <p className="iso-text-muted text-lg leading-relaxed">
            {features?.subtitle || services?.subtitle ||
              `From live ticks to wallet top-ups — ${displayName} covers the full trading workflow.`}
          </p>
        </motion.div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((f, i) => (
            <FeatureCard key={f.title} feature={f} index={i} />
          ))}
        </div>
      </div>

      <div className="absolute right-0 bottom-0 left-0 h-24 origin-bottom-right translate-y-12 skew-y-2 bg-[hsl(210_20%_98%)]" />
    </section>
  );
}
