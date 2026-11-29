"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";
import ScrollReveal from "./reactbits/ScrollReveal";

function FaqItem({ item, open, onToggle }) {
  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-zinc-900/60 backdrop-blur-sm transition-colors ${
        open ? "border-white/15 shadow-lg shadow-black/20" : "border-white/5"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left sm:px-6"
      >
        <span className="text-base font-medium text-white">{item.question}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }}>
          <ChevronDown className="size-5 shrink-0 text-zinc-500" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28 }}
          >
            <p className="px-5 pb-5 text-sm leading-relaxed text-zinc-400 sm:px-6">{item.answer}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function HomieFaqSection({ faqMeta }) {
  const [faqs, setFaqs] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/faqs`)
      .then((r) => safeJson(r, {}))
      .then((d) => setFaqs(d.faqs || []))
      .catch(() => setFaqs([]));
  }, []);

  return (
    <section id="faq" className="homie-section-alt px-6 py-24 pb-28 md:py-32">
      <div className="mx-auto max-w-3xl">
        <ScrollReveal className="mb-12 text-center md:mb-16">
          <h2 className="font-serif mb-5 text-4xl font-normal text-balance text-white md:text-5xl">
            {faqMeta?.title || "Frequently asked questions"}
          </h2>
          <p className="mx-auto max-w-2xl leading-relaxed text-zinc-400">{faqMeta?.subtitle || ""}</p>
        </ScrollReveal>

        <div className="space-y-3">
          {faqs.map((item) => (
            <FaqItem
              key={item.id}
              item={item}
              open={openId === item.id}
              onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
