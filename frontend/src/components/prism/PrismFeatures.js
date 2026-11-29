"use client";

import { motion } from "framer-motion";
import { Check } from "lucide-react";

export default function PrismFeatures({ features }) {
  const bullets = features?.bullets || [
    "Open account in minutes",
    "Wallet & KYC support",
    "In-app chat with support",
    "Crypto & forex sessions",
    "Transparent brokerage",
    "Secure order execution",
  ];

  return (
    <section id="features" className="relative z-10 px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <motion.div
            initial={{ opacity: 0, x: -32 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
          >
            <p className="mb-3 text-xs font-semibold tracking-[0.25em] text-emerald-400/80 uppercase">
              Features
            </p>
            <h2 className="prism-display mb-5 text-3xl font-bold text-white sm:text-4xl">
              {features?.title || "Your trading command centre"}
            </h2>
            <p className="text-base leading-relaxed text-slate-400">
              {features?.subtitle ||
                "Monitor open positions, pending orders, and wallet balance without switching tabs."}
            </p>
          </motion.div>

          <div className="grid gap-3 sm:grid-cols-2">
            {bullets.map((text, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, x: 20 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.06, duration: 0.4 }}
                className="flex items-start gap-3 rounded-xl border border-white/6 bg-white/3 p-4 transition hover:border-cyan-500/20 hover:bg-white/5"
              >
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-cyan-500 to-violet-500">
                  <Check className="size-3 text-white" strokeWidth={3} />
                </span>
                <span className="text-sm font-medium text-slate-200">{text}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
