"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, HelpCircle } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";
import { Reveal, fadeUp, stagger } from "./animations";

const FALLBACK_FAQS = [
  {
    id: 1,
    question: "What markets can I trade?",
    answer:
      "Trade NSE & BSE stocks, F&O, MCX commodities, crypto, forex, global indices, and US stocks from one platform.",
  },
  {
    id: 2,
    question: "How do limit orders work?",
    answer:
      "Set your trigger price and our engine monitors live ticks. When price hits your level, the order executes automatically.",
  },
  {
    id: 3,
    question: "Is my wallet balance secure?",
    answer:
      "Deposits and withdrawals go through verified admin approval. All trades are logged with a full audit trail.",
  },
];

function FaqItem({ item, open, onToggle }) {
  return (
    <motion.div
      layout
      className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-sm dark:border-zinc-700/60 dark:bg-zinc-900/80"
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50"
      >
        <span className="text-sm font-semibold text-zinc-900 md:text-base dark:text-white">{item.question}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }}>
          <ChevronDown className="size-5 shrink-0 text-orange-500" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className="border-t border-zinc-100 px-5 pb-4 pt-3 text-sm leading-relaxed text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
              {item.answer}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export default function FaqSection() {
  const [faqs, setFaqs] = useState(FALLBACK_FAQS);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/faqs`)
      .then((r) => safeJson(r, {}))
      .then((d) => {
        if (Array.isArray(d.faqs) && d.faqs.length) setFaqs(d.faqs);
      })
      .catch(() => {});
  }, []);

  return (
    <section id="faq" className="relative bg-white py-24 md:py-32">
      <div className="pointer-events-none absolute inset-0 landing-grid opacity-30" />
      <div className="container relative mx-auto max-w-3xl px-4">
        <Reveal className="mb-12 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-orange-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-orange-600">
            <HelpCircle className="size-3.5" />
            FAQ
          </div>
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-zinc-900 md:text-4xl dark:text-white">
            Questions? We&apos;ve got answers.
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-zinc-500 dark:text-zinc-400">
            Everything you need to know before you start trading. Updated by our team from admin settings.
          </p>
        </Reveal>

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-40px" }}
          variants={stagger}
          className="space-y-3"
        >
          {faqs.map((item) => (
            <motion.div key={item.id} variants={fadeUp}>
              <FaqItem
                item={item}
                open={openId === item.id}
                onToggle={() => setOpenId((prev) => (prev === item.id ? null : item.id))}
              />
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
