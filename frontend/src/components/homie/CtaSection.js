"use client";

import Link from "next/link";
import { ArrowUpRight, ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { BrandWatermark } from "./BrandWatermark";
import ScrollReveal from "./reactbits/ScrollReveal";
import GradientText from "./reactbits/GradientText";
export default function CtaSection({ cta }) {
  const stats = [cta?.stat1, cta?.stat2, cta?.stat3].filter(Boolean);

  return (
    <section className="homie-deferred-section homie-section-soft relative overflow-hidden px-6 py-24 md:py-32">
      <div className="pointer-events-none absolute inset-0 flex select-none items-center justify-center opacity-30">
        <BrandWatermark tone="white" className="text-[20vw] leading-none whitespace-nowrap" />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl">
        <ScrollReveal className="mb-10 text-center">
          <h2 className="font-serif mx-auto mb-5 max-w-4xl text-4xl leading-tight font-normal text-white md:text-5xl">
            <GradientText>{cta?.title || "Ready to deploy algo bots?"}</GradientText>
          </h2>
          <p className="mx-auto mb-10 max-w-2xl text-zinc-400">{cta?.subtitle || ""}</p>

          <div className="flex flex-col justify-center gap-3 sm:flex-row sm:gap-4">
            <Link
              href="/signup"
              className="rb-shine-btn group relative flex items-center justify-center gap-0 overflow-hidden rounded-full bg-primary py-1.5 pr-1.5 pl-6 text-white shadow-lg shadow-primary/25 transition-all duration-300 hover:brightness-110"
            >
              <span className="relative z-10 pr-4 text-sm font-medium">{cta?.primaryLabel || "Create account"}</span>
              <span className="relative z-10 flex size-10 items-center justify-center rounded-full bg-white/20">
                <ArrowUpRight className="size-4 text-white" />
              </span>
            </Link>

            <Link
              href="/login"
              className="group relative flex items-center justify-center gap-0 overflow-hidden rounded-full border border-white/15 bg-white/5 py-1.5 pr-1.5 pl-6 backdrop-blur-sm transition-all duration-300 hover:bg-white/10"
            >
              <span className="relative z-10 pr-4 text-sm font-medium text-white">{cta?.secondaryLabel || "Explore markets"}</span>
              <span className="relative z-10 flex size-10 items-center justify-center rounded-full">
                <ArrowRight className="size-4 text-white" />
              </span>
            </Link>
          </div>
        </ScrollReveal>

        <div className="mt-16 flex flex-col items-center justify-center gap-12 md:flex-row md:gap-16">
          {stats.map((stat, i) => (
            <ScrollReveal key={i} delay={i * 0.1} className="text-center">
              <motion.p
                initial={{ scale: 0.9 }}
                whileInView={{ scale: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring", stiffness: 200, damping: 18 }}
                className="font-serif text-5xl font-medium tracking-tight text-white md:text-6xl lg:text-7xl"
              >
                {stat.value}
              </motion.p>
              <p className="mt-2 text-xs font-medium tracking-[0.18em] text-zinc-500 uppercase">{stat.label}</p>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
