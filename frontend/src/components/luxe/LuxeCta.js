"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ensureGsap, gsap } from "./gsapClient";

export default function LuxeCta({ cta }) {
  const ref = useRef(null);
  const stats = [cta?.stat1, cta?.stat2, cta?.stat3].filter(Boolean);

  useEffect(() => {
    ensureGsap();
    const ctx = gsap.context(() => {
      gsap.from(".luxe-cta-box", {
        scale: 0.92,
        opacity: 0,
        duration: 1,
        ease: "power3.out",
        scrollTrigger: { trigger: ref.current, start: "top 85%" },
      });
    }, ref);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={ref} className="relative z-10 px-4 py-24 sm:px-6 sm:py-32">
      <div className="luxe-cta-box relative mx-auto max-w-4xl overflow-hidden rounded-[2rem] border border-stone-200 bg-white p-12 text-center shadow-2xl shadow-blue-900/8 sm:p-16">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-blue-50/80 via-white to-amber-50/60" />
        <div className="relative">
          <p className="luxe-label mb-4">Get started today</p>
          <h2 className="luxe-display mb-4 text-3xl font-bold text-stone-900 sm:text-4xl lg:text-5xl">
            {cta?.title || "Your algo trading desk awaits"}
          </h2>
          <p className="mx-auto mb-10 max-w-xl text-stone-500">{cta?.subtitle || ""}</p>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/signup" className="luxe-cta inline-flex items-center gap-2 rounded-xl px-8 py-4 text-sm font-semibold">
              {cta?.primaryLabel || "Create free account"} <ArrowUpRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex rounded-xl border border-stone-200 bg-white px-8 py-4 text-sm font-semibold text-stone-800 shadow-sm hover:shadow-md"
            >
              {cta?.secondaryLabel || "Log in"}
            </Link>
          </div>
          {stats.length > 0 && (
            <div className="mt-12 grid grid-cols-3 gap-4 border-t border-stone-100 pt-10">
              {stats.map((s, i) => (
                <div key={i}>
                  <p className="luxe-display text-xl font-bold text-stone-900 sm:text-2xl">{s.value}</p>
                  <p className="mt-1 text-[10px] tracking-widest text-stone-400 uppercase sm:text-xs">{s.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
