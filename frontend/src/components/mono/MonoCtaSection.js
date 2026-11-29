"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function MonoCtaSection({ cta }) {
  const stats = [cta?.stat1, cta?.stat2, cta?.stat3].filter(Boolean);

  return (
    <section id="cta" className="bg-white px-4 py-20 md:px-6 md:py-28">
      <div className="mx-auto max-w-4xl text-center">
        <h2 className="text-3xl font-bold tracking-tighter text-[#0A0A0A] md:text-5xl lg:text-6xl">
          {cta?.title || "Ready to open your account?"}
        </h2>
        {cta?.subtitle && (
          <p className="mx-auto mt-5 max-w-2xl text-base text-[#737373] md:text-lg">{cta.subtitle}</p>
        )}

        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-full bg-[#0A0A0A] px-7 py-3.5 text-sm font-medium text-white transition hover:opacity-80"
          >
            {cta?.primaryLabel || "Create free account"}
            <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-full border border-[#E5E5E5] px-7 py-3.5 text-sm font-medium text-[#0A0A0A] transition hover:bg-[#F5F5F5]"
          >
            {cta?.secondaryLabel || "Log in"}
          </Link>
        </div>

        {stats.length > 0 && (
          <div className="mt-16 grid grid-cols-1 gap-8 sm:grid-cols-3">
            {stats.map((stat, i) => (
              <div key={i}>
                <p className="text-4xl font-bold tracking-tighter text-[#0A0A0A] md:text-5xl">
                  {stat.value}
                </p>
                <p className="mt-2 text-xs font-medium tracking-[0.2em] text-[#737373] uppercase">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
