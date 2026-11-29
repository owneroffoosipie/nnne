"use client";

import { Check, TrendingUp } from "lucide-react";
import { motion } from "framer-motion";
import ScrollReveal from "./reactbits/ScrollReveal";
import GradientText from "./reactbits/GradientText";
function PortfolioMock() {
  return (
    <div className="rounded-2xl border border-white/8 bg-zinc-900/90 p-6 backdrop-blur-sm sm:p-7">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-[0.14em] text-zinc-500 uppercase">Portfolio value</p>
            <p className="mt-1 font-serif text-3xl font-semibold tracking-tight text-white">₹12,45,832</p>
          </div>
          <div className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm font-semibold text-emerald-400">
            <TrendingUp className="size-4" />
            +23.5%
          </div>
        </div>
        <div className="space-y-2.5">
          {[
            { name: "NIFTY F&O", pnl: "+₹24,500", seg: "Intraday" },
            { name: "GOLD MCX", pnl: "+₹18,200", seg: "Carry" },
            { name: "BTC/USDT", pnl: "+₹11,750", seg: "Crypto" },
          ].map((row) => (
            <div
              key={row.name}
              className="flex items-center justify-between rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3.5"
            >
              <div>
                <p className="text-sm font-semibold text-white">{row.name}</p>
                <p className="text-xs text-zinc-500">{row.seg}</p>
              </div>
              <p className="text-sm font-semibold text-emerald-400">{row.pnl}</p>
            </div>
          ))}
        </div>
      </div>
  );
}

export default function FeaturesSection({ features }) {
  const bullets = features?.bullets || [];

  return (
    <section id="features" className="homie-deferred-section relative overflow-hidden bg-[#050508] px-6 py-24 md:py-32">
      <div className="pointer-events-none absolute top-1/2 right-0 left-0 z-0 flex -translate-y-1/2 justify-center">
        <span className="text-center text-[20vw] leading-none font-bold tracking-tighter whitespace-nowrap text-primary/10 sm:text-[18vw] md:text-[16vw] lg:text-[14vw]">
          PORTFOLIO
        </span>
      </div>

      <div className="relative z-10 mx-auto max-w-7xl">
        <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-16">
          <ScrollReveal className="order-2 lg:order-1">
            <PortfolioMock />
          </ScrollReveal>

          <div className="order-1 space-y-8 lg:order-2">
            <ScrollReveal>
              <h2 className="font-serif mb-5 text-4xl font-normal text-balance text-white md:text-5xl">
                {features?.title || "Manage your portfolio with ease"}
              </h2>
              <p className="text-lg leading-relaxed text-zinc-400">{features?.subtitle || ""}</p>
            </ScrollReveal>

            <div className="grid gap-3 sm:grid-cols-2">
              {bullets.map((feature, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, x: -10 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.4, delay: index * 0.08 }}
                  viewport={{ once: true }}
                  className="flex items-center gap-3 rounded-2xl border border-transparent px-3 py-2.5 transition-colors duration-300 hover:border-white/10 hover:bg-white/[0.03]"
                >
                  <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/30">
                    <Check className="size-3.5 text-white" strokeWidth={2.5} />
                  </div>
                  <span className="text-sm font-medium text-zinc-200">{feature}</span>
                </motion.div>
              ))}
            </div>

            <p className="text-sm text-zinc-500">
              <GradientText className="font-semibold">Real-time P&L</GradientText> across every market
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
