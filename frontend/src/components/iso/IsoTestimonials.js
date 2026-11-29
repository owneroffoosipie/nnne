"use client";

import { useRef } from "react";
import { motion, useInView } from "framer-motion";
import { Star } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

const AVATAR_COLORS = ["iso-bg-teal", "iso-bg-coral", "iso-bg-gold"];

export default function IsoTestimonials({ testimonials }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });
  const items = testimonials?.items?.length ? testimonials.items : [];

  const logos = ["NSE Traders", "MCX Pros", "Crypto Desk", "Forex Hub", "Options Alpha", "Index Flow"];

  return (
    <section id="testimonials" ref={ref} className="relative overflow-hidden py-24 lg:py-32">
      <div className="absolute inset-0 bg-gradient-to-br from-[hsl(174_62%_56%/0.05)] via-transparent to-[hsl(355_70%_78%/0.05)]" />

      <div className="iso-container relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          className="mx-auto mb-16 max-w-3xl text-center"
        >
          <span className="iso-bg-muted iso-text-muted mb-4 inline-block rounded-full px-4 py-1.5 text-sm font-medium">
            Testimonials
          </span>
          <h2 className="iso-display mb-6 text-3xl font-bold text-balance md:text-4xl lg:text-5xl">
            Trusted by <span className="iso-text-teal">active traders</span>
          </h2>
          <p className="iso-text-muted text-lg">{testimonials?.title || "What traders say about the platform."}</p>
        </motion.div>

        <div className="mb-16 grid gap-6 md:grid-cols-3">
          {items.slice(0, 3).map((item, i) => (
            <motion.blockquote
              key={i}
              initial={{ opacity: 0, y: 30 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: i * 0.12 }}
              className="iso-card p-8"
            >
              <div className="mb-4 flex gap-0.5">
                {[...Array(5)].map((_, j) => (
                  <Star key={j} className="size-4 fill-[hsl(48_93%_66%)] text-[hsl(48_93%_66%)]" />
                ))}
              </div>
              <p className="iso-text-muted mb-6 leading-relaxed">&ldquo;{item.content}&rdquo;</p>
              <footer className="flex items-center gap-3">
                {item.avatar ? (
                  <img src={getImageUrl(item.avatar)} alt="" className="size-10 rounded-full object-cover" />
                ) : (
                  <div className={`flex size-10 items-center justify-center rounded-full text-sm font-bold text-white ${AVATAR_COLORS[i % 3]}`}>
                    {item.name?.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-sm font-semibold">{item.name}</p>
                  <p className="iso-text-muted text-xs">{item.role}</p>
                </div>
              </footer>
            </motion.blockquote>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 opacity-40">
          {logos.map((name) => (
            <span key={name} className="text-sm font-semibold tracking-wide">{name}</span>
          ))}
        </div>
      </div>
    </section>
  );
}
