"use client";

import { motion } from "framer-motion";
import { getImageUrl } from "@/lib/imageUrl";
import ScrollReveal from "./reactbits/ScrollReveal";

export default function MissionScrollSection({ mission }) {
  const imageUrl = getImageUrl(mission?.imageUrl);

  return (
    <section className="homie-deferred-section relative overflow-hidden bg-[#0a0a0f] px-6 py-24 md:py-32">
      <ScrollReveal>
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] shadow-[0_20px_60px_rgb(0,0,0,0.35)]">
          <div className="absolute inset-0">
            {imageUrl ? (
              <motion.img
                src={imageUrl}
                alt=""
                className="h-full w-full object-cover"
                initial={{ scale: 1.08 }}
                whileInView={{ scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
              />
            ) : (
              <div className="h-full min-h-[320px] w-full bg-gradient-to-br from-zinc-900 via-[#0a1628] to-zinc-950" />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/45 to-black/25" />
          </div>

          <div className="relative z-10 grid min-h-[320px] items-center p-8 md:min-h-[400px] md:p-12 lg:p-16">
            <div className="max-w-2xl">
              <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-amber-400 uppercase">
                {mission?.eyebrow || "Our mission"}
              </p>
              <h2 className="font-serif mb-5 text-3xl font-medium text-white md:text-4xl lg:text-5xl">
                {mission?.title || "Simplifying multi-market trading"}
              </h2>
              <div className="space-y-4 text-base leading-relaxed text-white/85">
                {mission?.body1 && <p>{mission.body1}</p>}
                {mission?.body2 && <p>{mission.body2}</p>}
              </div>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
