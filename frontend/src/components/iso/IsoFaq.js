"use client";

import { useEffect, useState } from "react";
import { Plus, Minus } from "lucide-react";
import { safeJson } from "@/lib/safeJson";
import { getClientApiBase } from "@/lib/apiBase";

function FaqRow({ item, open, onToggle }) {
  return (
    <div className="border-b iso-border-default">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between gap-4 py-5 text-left">
        <span className="font-medium">{item.question}</span>
        <span className="iso-bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg iso-text-muted">
          {open ? <Minus className="size-4" /> : <Plus className="size-4" />}
        </span>
      </button>
      <div className={`grid transition-all duration-300 ${open ? "grid-rows-[1fr] pb-5" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          <p className="iso-text-muted text-sm leading-relaxed">{item.answer}</p>
        </div>
      </div>
    </div>
  );
}

export default function IsoFaq({ faqMeta }) {
  const [faqs, setFaqs] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    fetch(`${getClientApiBase()}/api/faqs`)
      .then((r) => safeJson(r, {}))
      .then((d) => setFaqs(d.faqs || []))
      .catch(() => setFaqs([]));
  }, []);

  return (
    <section id="faq" className="py-24 lg:py-32">
      <div className="iso-container max-w-3xl">
        <div className="mb-10 text-center">
          <span className="iso-bg-muted iso-text-muted mb-4 inline-block rounded-full px-4 py-1.5 text-sm font-medium">
            FAQ
          </span>
          <h2 className="iso-display text-3xl font-bold md:text-4xl">
            {faqMeta?.title || "Common questions"}
          </h2>
          {faqMeta?.subtitle && <p className="iso-text-muted mt-3">{faqMeta.subtitle}</p>}
        </div>
        <div className="iso-card px-6 sm:px-8">
          {faqs.map((item) => (
            <FaqRow
              key={item.id}
              item={item}
              open={openId === item.id}
              onToggle={() => setOpenId(openId === item.id ? null : item.id)}
            />
          ))}
          {faqs.length === 0 && <p className="iso-text-muted py-10 text-center text-sm">No FAQs yet.</p>}
        </div>
      </div>
    </section>
  );
}
