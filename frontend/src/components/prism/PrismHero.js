"use client";

import Link from "next/link";
import { motion } from "framer-motion";

const CANDLES = [
  { h: 45, body: 20, up: true, delay: 0 },
  { h: 62, body: 28, up: false, delay: 0.1 },
  { h: 38, body: 15, up: true, delay: 0.2 },
  { h: 72, body: 35, up: true, delay: 0.15 },
  { h: 55, body: 22, up: false, delay: 0.25 },
  { h: 80, body: 40, up: true, delay: 0.05 },
  { h: 48, body: 18, up: false, delay: 0.3 },
  { h: 65, body: 30, up: true, delay: 0.12 },
  { h: 42, body: 16, up: true, delay: 0.18 },
  { h: 58, body: 24, up: false, delay: 0.08 },
  { h: 75, body: 32, up: true, delay: 0.22 },
  { h: 50, body: 20, up: true, delay: 0.28 },
];

function TerminalMock() {
  return (
    <div className="prism-glass prism-glass--glow prism-float relative overflow-hidden rounded-2xl border border-white/10 p-4 shadow-2xl shadow-cyan-500/10 sm:p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-rose-500/80" />
          <span className="size-2.5 rounded-full bg-amber-400/80" />
          <span className="size-2.5 rounded-full bg-emerald-400/80" />
        </div>
        <span className="font-mono text-[10px] text-slate-500 sm:text-xs">LIVE · ALGO BOTS</span>
      </div>

      <div className="mb-3 flex items-end justify-between">
        <div>
          <p className="text-[10px] tracking-widest text-slate-500 uppercase">Portfolio</p>
          <p className="prism-display text-2xl font-bold text-white sm:text-3xl">₹12,45,832</p>
        </div>
        <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-400">
          +23.5%
        </span>
      </div>

      <div className="mb-4 flex h-28 items-end gap-1 sm:h-32 sm:gap-1.5">
        {CANDLES.map((c, i) => (
          <div
            key={i}
            className="prism-candle flex flex-1 flex-col items-center justify-end"
            style={{ animationDelay: `${c.delay}s`, height: `${c.h}%` }}
          >
            <div
              className={`w-full max-w-[8px] rounded-sm ${c.up ? "bg-emerald-400/80" : "bg-rose-400/80"}`}
              style={{ height: `${c.body}%` }}
            />
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-white/5 pt-3">
        {[
          { name: "NIFTY 24500 CE", pnl: "+₹24,500", up: true },
          { name: "GOLD MCX", pnl: "+₹18,200", up: true },
          { name: "BTC/USDT", pnl: "+₹11,750", up: true },
        ].map((row) => (
          <div key={row.name} className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-400">{row.name}</span>
            <span className={row.up ? "font-semibold text-emerald-400" : "text-rose-400"}>
              {row.pnl}
            </span>
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute -top-20 -right-20 size-40 rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-16 -left-16 size-32 rounded-full bg-violet-400/10 blur-3xl" />
    </div>
  );
}

export default function PrismHero({ hero }) {
  const words = ["Algos.", "Stocks.", "Crypto.", "Commodities.", "Forex."];

  return (
    <section className="relative z-10 px-4 pt-28 pb-16 sm:px-6 sm:pt-32 sm:pb-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <motion.div
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-500/20 bg-cyan-500/5 px-4 py-1.5">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            <span className="text-xs font-medium tracking-wide text-cyan-200/90">
              {hero?.eyebrow || "Algo trading platform"}
            </span>
          </div>

          <h1 className="prism-display mb-5 text-4xl leading-[1.08] font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
            One terminal.
            <br />
            <span className="prism-gradient-text">Algo + every market.</span>
          </h1>

          <p className="mb-6 max-w-lg text-base leading-relaxed text-slate-400 sm:text-lg">
            {hero?.subheadline ||
              "Automated algo bots plus NSE, MCX, crypto, forex, indices, and US stocks — one account, one wallet."}
          </p>

          <div className="mb-8 flex flex-wrap gap-2">
            {words.map((w, i) => (
              <motion.span
                key={w}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 + i * 0.08 }}
                className="rounded-lg border border-white/8 bg-white/4 px-3 py-1.5 text-xs font-medium text-slate-300"
              >
                {w}
              </motion.span>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="prism-btn-shimmer inline-flex items-center justify-center rounded-xl px-7 py-3.5 text-sm font-semibold text-white"
            >
              Create free account
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-7 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/10"
            >
              Log in
            </Link>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 40, rotateY: -8 }}
          animate={{ opacity: 1, x: 0, rotateY: 0 }}
          transition={{ duration: 1, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-md lg:max-w-none"
          style={{ perspective: "1000px" }}
        >
          <TerminalMock />
          <div className="absolute -bottom-6 -left-6 hidden rounded-xl border border-white/10 prism-glass px-4 py-3 sm:block">
            <p className="text-[10px] tracking-widest text-slate-500 uppercase">Latency</p>
            <p className="prism-display text-lg font-bold text-cyan-300">&lt;10ms</p>
          </div>
          <div className="absolute -top-4 -right-4 hidden rounded-xl border border-white/10 prism-glass px-4 py-3 sm:block">
            <p className="text-[10px] tracking-widest text-slate-500 uppercase">Markets</p>
            <p className="prism-display text-lg font-bold text-violet-300">6+</p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
