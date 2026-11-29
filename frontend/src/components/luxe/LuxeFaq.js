"use client";

import { useEffect, useState } from "react";
import { Plus, Minus } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";
import { ensureGsap, gsap } from "./gsapClient";

function FaqRow({ item, open, onToggle }) {
  return (
    <div className="border-b border-stone-100">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between gap-4 py-5 text-left">
        <span className="font-medium text-stone-900">{item.question}</span>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-stone-50 text-stone-500">
          {open ? <Minus className="size-4" /> : <Plus className="size-4" />}
        </span>
      </button>
      <div className={`grid transition-all duration-300 ${open ? "grid-rows-[1fr] pb-5" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          <p className="text-sm leading-relaxed text-stone-500">{item.answer}</p>
        </div>
      </div>
    </div>
  );
}

export default function LuxeFaq({ faqMeta }) {
  const [faqs, setFaqs] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/faqs`)
      .then((r) => safeJson(r, {}))
      .then((d) => setFaqs(d.faqs || []))
      .catch(() => setFaqs([]));
  }, []);

  useEffect(() => {
    ensureGsap();
    gsap.from(".luxe-faq-wrap", {
      y: 40,
      opacity: 0,
      duration: 0.8,
      scrollTrigger: { trigger: ".luxe-faq-wrap", start: "top 88%" },
    });
  }, [faqs]);

  return (
    <section id="faq" className="relative z-10 px-4 py-24 sm:px-6 sm:py-32">
      <div className="mx-auto max-w-3xl">
        <div className="mb-10 text-center">
          <p className="luxe-label mb-2">FAQ</p>
          <h2 className="luxe-display text-3xl font-bold text-stone-900 sm:text-4xl">
            {faqMeta?.title || "Questions answered"}
          </h2>
        </div>
        <div className="luxe-faq-wrap luxe-card rounded-3xl px-6 sm:px-8">
          {faqs.map((item) => (
            <FaqRow
              key={item.id}
              item={item}
              open={openId === item.id}
              onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            />
          ))}
          {faqs.length === 0 && <p className="py-10 text-center text-sm text-stone-400">No FAQs yet.</p>}
        </div>
      </div>
    </section>
  );
}
