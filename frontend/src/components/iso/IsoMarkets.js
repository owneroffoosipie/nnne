"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useInView } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

const BADGE_COLORS = ["iso-bg-teal-10 iso-text-teal", "iso-bg-coral-10 iso-text-coral", "iso-bg-gold-10 iso-text-gold", "iso-bg-teal-10 iso-text-teal"];

export default function IsoMarkets({ markets }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-80px" });

  const items = (markets?.items?.length ? markets.items : [
    { name: "NSE", segment: "Futures · Options", badge: "Live" },
    { name: "MCX", segment: "Metals · Energies", badge: "MCX" },
    { name: "Crypto", segment: "BTC · ETH", badge: "24/7" },
    { name: "US Stocks", segment: "NASDAQ", badge: "US" },
  ]).slice(0, 4);

  return (
    <section id="markets" ref={ref} className="py-24 lg:py-32">
      <div className="iso-container">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          className="mb-12 flex flex-col justify-between gap-6 sm:flex-row sm:items-end"
        >
          <div>
            <span className="iso-bg-muted iso-text-muted mb-4 inline-block rounded-full px-4 py-1.5 text-sm font-medium">
              Markets
            </span>
            <h2 className="iso-display text-3xl font-bold md:text-4xl lg:text-5xl">
              {markets?.title || "All exchanges, one platform"}
            </h2>
          </div>
          <Link href="/signup" className="iso-text-teal flex items-center gap-1 text-sm font-semibold hover:underline">
            Start trading <ArrowUpRight className="size-4" />
          </Link>
        </motion.div>

        <div className="grid gap-6 sm:grid-cols-2">
          {items.map((item, i) => {
            const img = getImageUrl(item.imageUrl);
            return (
              <motion.article
                key={i}
                initial={{ opacity: 0, y: 32 }}
                animate={isInView ? { opacity: 1, y: 0 } : {}}
                transition={{ delay: i * 0.1, duration: 0.6 }}
                className="group iso-card overflow-hidden transition hover:shadow-xl"
              >
                <div className="relative aspect-[16/10] overflow-hidden">
                  {img ? (
                    <img src={img} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                  ) : (
                    <div className="h-full bg-gradient-to-br from-[hsl(174_62%_56%/0.15)] via-[hsl(210_20%_98%)] to-[hsl(355_70%_78%/0.15)]" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[hsl(220_26%_14%/0.75)] to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6">
                    {item.badge && (
                      <span className={`mb-2 inline-block rounded-md px-2.5 py-1 text-[10px] font-bold tracking-widest uppercase ${BADGE_COLORS[i % BADGE_COLORS.length]}`}>
                        {item.badge}
                      </span>
                    )}
                    <h3 className="iso-display text-2xl font-bold text-white">{item.name}</h3>
                    <p className="mt-1 text-sm text-white/75">{item.segment}</p>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
