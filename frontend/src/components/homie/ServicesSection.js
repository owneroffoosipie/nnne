"use client";

import { BarChart3, Shield, Zap } from "lucide-react";
import { motion } from "framer-motion";
import ScrollReveal from "./reactbits/ScrollReveal";

const ICONS = [BarChart3, Zap, Shield];

export default function ServicesSection({ services }) {
  const items = services?.items || [];

  return (
    <section id="how-it-works" className="homie-deferred-section homie-section-alt relative overflow-hidden px-6 py-24 md:py-32">
      <div className="pointer-events-none absolute top-0 right-0 left-0 z-0 flex justify-center">
        <span className="text-center text-[18vw] leading-none font-bold tracking-tighter whitespace-nowrap text-primary/15 sm:text-[16vw] md:text-[14vw] lg:text-[12vw]">
          TRADE
        </span>
      </div>

      <div className="relative z-10 mx-auto max-w-7xl">
        <ScrollReveal className="mb-14 text-center md:mb-20">
          <h2 className="font-serif mb-5 text-4xl font-normal text-balance text-white md:text-5xl">
            {services?.title || "Everything you need"}
          </h2>
          <p className="mx-auto max-w-2xl leading-relaxed text-zinc-400">{services?.subtitle || ""}</p>
        </ScrollReveal>

        <div className="grid gap-5 md:grid-cols-3 md:gap-6">
          {items.map((service, index) => {
            const Icon = ICONS[index % ICONS.length];
            return (
              <ScrollReveal key={index} delay={index * 0.1}>
                <motion.div
                  whileHover={{ y: -4, transition: { duration: 0.2 } }}
                  className="group h-full rounded-3xl border border-white/8 bg-zinc-900/80 p-8 text-center backdrop-blur-sm transition duration-300 hover:border-white/12 hover:bg-zinc-900"
                >
                  <div className="mb-6 flex justify-center">
                    <div className="flex size-14 items-center justify-center rounded-2xl bg-white/5 text-amber-400 transition group-hover:bg-primary/20 group-hover:text-primary">
                      <Icon className="size-7" strokeWidth={1.5} />
                    </div>
                  </div>
                  <h3 className="mb-3 text-xl font-semibold text-white">{service.title}</h3>
                  <p className="text-sm leading-relaxed text-zinc-400">{service.description}</p>
                </motion.div>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
