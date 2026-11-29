"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Plus, Minus } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";

function FaqRow({ item, open, onToggle }) {
  return (
    <div className="border-b border-white/6">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 py-5 text-left"
      >
        <span className="text-sm font-medium text-white sm:text-base">{item.question}</span>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-400">
          {open ? <Minus className="size-4" /> : <Plus className="size-4" />}
        </span>
      </button>
      <div className={`prism-faq-content ${open ? "prism-faq-content--open" : ""}`}>
        <div className="prism-faq-inner">
          <p className="pb-5 text-sm leading-relaxed text-slate-400">{item.answer}</p>
        </div>
      </div>
    </div>
  );
}

export default function PrismFaq({ faqMeta }) {
  const [faqs, setFaqs] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/faqs`)
      .then((r) => safeJson(r, {}))
      .then((d) => setFaqs(d.faqs || []))
      .catch(() => setFaqs([]));
  }, []);

  return (
    <section id="faq" className="relative z-10 px-4 py-20 sm:px-6 sm:py-28">
      <div className="mx-auto max-w-3xl">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mb-10 text-center"
        >
          <p className="mb-2 text-xs font-semibold tracking-[0.25em] text-cyan-400/80 uppercase">FAQ</p>
          <h2 className="prism-display text-3xl font-bold text-white sm:text-4xl">
            {faqMeta?.title || "Questions answered"}
          </h2>
          {faqMeta?.subtitle && <p className="mt-3 text-slate-400">{faqMeta.subtitle}</p>}
        </motion.div>

        <div className="prism-glass rounded-2xl px-5 sm:px-8">
          {faqs.map((item) => (
            <FaqRow
              key={item.id}
              item={item}
              open={openId === item.id}
              onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            />
          ))}
          {faqs.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">No FAQs yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
