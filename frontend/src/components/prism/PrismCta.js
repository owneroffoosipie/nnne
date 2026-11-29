"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export default function PrismCta({ cta }) {
  const stats = [cta?.stat1, cta?.stat2, cta?.stat3].filter(Boolean);

  return (
    <section className="relative z-10 px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-4xl">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className="relative overflow-hidden rounded-3xl border border-white/10 p-10 text-center sm:p-14"
          style={{
            background:
              "linear-gradient(135deg, rgba(34,211,238,0.08) 0%, rgba(99,102,241,0.12) 50%, rgba(52,211,153,0.08) 100%)",
          }}
        >
          <div className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full bg-cyan-400/15 blur-3xl" />

          <h2 className="prism-display relative mb-4 text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
            {cta?.title || "Ready to trade smarter?"}
          </h2>
          <p className="relative mx-auto mb-8 max-w-xl text-slate-400">
            {cta?.subtitle || "Join thousands of traders on one multi-market platform."}
          </p>

          <div className="relative flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="prism-btn-shimmer inline-flex items-center gap-2 rounded-xl px-8 py-4 text-sm font-semibold text-white"
            >
              {cta?.primaryLabel || "Create free account"}
              <ArrowUpRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center rounded-xl border border-white/15 px-8 py-4 text-sm font-semibold text-white transition hover:bg-white/5"
            >
              {cta?.secondaryLabel || "Log in"}
            </Link>
          </div>

          {stats.length > 0 && (
            <div className="relative mt-12 grid grid-cols-3 gap-4 border-t border-white/8 pt-10">
              {stats.map((s, i) => (
                <div key={i}>
                  <p className="prism-display text-xl font-bold text-white sm:text-2xl">{s.value}</p>
                  <p className="mt-1 text-[10px] tracking-widest text-slate-500 uppercase sm:text-xs">
                    {s.label}
                  </p>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}
