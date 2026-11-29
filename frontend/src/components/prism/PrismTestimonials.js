"use client";

import { motion } from "framer-motion";
import { getImageUrl } from "@/lib/imageUrl";

export default function PrismTestimonials({ testimonials }) {
  const items = testimonials?.items?.length ? testimonials.items : [
    { name: "Rahul M.", role: "Options trader", content: "NIFTY options and equity in one wallet — finally no juggling between apps." },
    { name: "Priya S.", role: "MCX trader", content: "Gold and silver on MCX with the same margin view as my F&O book." },
    { name: "Arjun K.", role: "Crypto & forex", content: "BTC and EUR/USD alongside Indian markets — my only terminal now." },
  ];

  return (
    <section id="testimonials" className="relative z-10 px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-6xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mb-12 text-center"
        >
          <p className="mb-2 text-xs font-semibold tracking-[0.25em] text-violet-400/80 uppercase">
            Reviews
          </p>
          <h2 className="prism-display text-3xl font-bold text-white sm:text-4xl">
            {testimonials?.title || "Trusted by traders"}
          </h2>
        </motion.div>

        <div className="grid gap-5 md:grid-cols-3">
          {items.slice(0, 3).map((item, i) => (
            <motion.blockquote
              key={i}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.12, duration: 0.6 }}
              className="prism-glass flex flex-col rounded-2xl p-6 sm:p-8"
            >
              <p className="mb-6 flex-1 text-sm leading-relaxed text-slate-300 sm:text-base">
                &ldquo;{item.content}&rdquo;
              </p>
              <footer className="flex items-center gap-3 border-t border-white/6 pt-5">
                {item.avatar && (
                  <img
                    src={getImageUrl(item.avatar)}
                    alt=""
                    className="size-10 rounded-full object-cover ring-2 ring-white/10"
                  />
                )}
                <div>
                  <p className="text-sm font-semibold text-white">{item.name}</p>
                  <p className="text-xs text-slate-500">{item.role}</p>
                </div>
              </footer>
            </motion.blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}
