"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

const GRADIENTS = [
  "from-cyan-500/20 via-transparent to-violet-500/20",
  "from-violet-500/20 via-transparent to-emerald-500/20",
  "from-emerald-500/20 via-transparent to-amber-500/20",
  "from-amber-500/20 via-transparent to-rose-500/20",
];

export default function PrismMarkets({ markets }) {
  const items = (markets?.items?.length ? markets.items : [
    { name: "NSE", segment: "Futures · Options", badge: "Live" },
    { name: "MCX", segment: "Metals · Energies", badge: "MCX" },
    { name: "Crypto", segment: "BTC · ETH · Alts", badge: "24/7" },
    { name: "US Stocks", segment: "NASDAQ · NYSE", badge: "US" },
  ]).slice(0, 4);

  return (
    <section id="markets" className="relative z-10 px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mb-12 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end"
        >
          <div>
            <p className="mb-2 text-xs font-semibold tracking-[0.25em] text-violet-400/80 uppercase">
              Markets
            </p>
            <h2 className="prism-display text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
              {markets?.title || "Trade all exchanges"}
            </h2>
          </div>
          <Link
            href="/signup"
            className="flex items-center gap-1 text-sm font-medium text-cyan-400 transition hover:text-cyan-300"
          >
            Start trading <ArrowUpRight className="size-4" />
          </Link>
        </motion.div>

        <div className="grid gap-5 sm:grid-cols-2">
          {items.map((item, i) => {
            const img = getImageUrl(item.imageUrl);
            return (
              <motion.article
                key={i}
                initial={{ opacity: 0, y: 32 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ delay: i * 0.1, duration: 0.6 }}
                whileHover={{ scale: 1.02 }}
                className={`group relative overflow-hidden rounded-2xl border border-white/8 bg-gradient-to-br ${GRADIENTS[i % GRADIENTS.length]}`}
              >
                <div className="relative flex min-h-[220px] flex-col justify-between p-6 sm:min-h-[260px] sm:p-8">
                  {img && (
                    <img
                      src={img}
                      alt=""
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 transition group-hover:opacity-30"
                    />
                  )}
                  <div className="relative">
                    {item.badge && (
                      <span className="mb-3 inline-block rounded-md bg-white/10 px-2.5 py-1 text-[10px] font-bold tracking-widest text-white/70 uppercase backdrop-blur-sm">
                        {item.badge}
                      </span>
                    )}
                    <h3 className="prism-display text-2xl font-bold text-white sm:text-3xl">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-400">{item.segment}</p>
                  </div>
                  <div className="relative mt-6 flex items-center gap-2 text-sm font-medium text-cyan-300 opacity-0 transition group-hover:opacity-100">
                    Explore market <ArrowUpRight className="size-4" />
                  </div>
                </div>
                <div className="pointer-events-none absolute -right-8 -bottom-8 size-32 rounded-full bg-white/5 blur-2xl transition group-hover:bg-white/10" />
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
