"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";

function FaqItem({ item, open, onToggle }) {
  return (
    <div className="border-b border-[#E5E5E5]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 py-5 text-left"
      >
        <span className="text-base font-medium text-[#0A0A0A]">{item.question}</span>
        <ChevronDown
          className={`size-5 shrink-0 text-[#737373] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div
        className={`overflow-hidden transition-all duration-300 ${
          open ? "max-h-96 pb-5 opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <p className="text-sm leading-relaxed text-[#737373]">{item.answer}</p>
      </div>
    </div>
  );
}

export default function MonoFaqSection({ faqMeta }) {
  const [faqs, setFaqs] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/faqs`)
      .then((r) => safeJson(r, {}))
      .then((d) => setFaqs(d.faqs || []))
      .catch(() => setFaqs([]));
  }, []);

  return (
    <section id="faq" className="bg-[#F5F5F5] px-4 py-20 md:px-6 md:py-28">
      <div className="mx-auto max-w-3xl">
        <div className="mb-12 text-center">
          <h2 className="text-3xl font-bold tracking-tighter text-[#0A0A0A] md:text-5xl">
            {faqMeta?.title || "Frequently asked questions"}
          </h2>
          {faqMeta?.subtitle && (
            <p className="mt-4 text-[#737373]">{faqMeta.subtitle}</p>
          )}
        </div>

        <div className="border-t border-[#E5E5E5] bg-white px-6 md:px-8">
          {faqs.map((item) => (
            <FaqItem
              key={item.id}
              item={item}
              open={openId === item.id}
              onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            />
          ))}
          {faqs.length === 0 && (
            <p className="py-8 text-center text-sm text-[#737373]">No FAQs yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
