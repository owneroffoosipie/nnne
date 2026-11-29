"use client";

import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { getWordRevealProgress, useScrollRaf, WordBlurText } from "./useScrollRaf";

export default function MonoFeaturesSection({ features }) {
  const sectionRef = useRef(null);
  const [descriptionProgress, setDescriptionProgress] = useState(0);
  const bullets = features?.bullets || [
    "Open account in minutes",
    "Wallet & KYC support",
    "In-app chat with support",
    "Crypto & forex sessions",
    "Transparent brokerage",
    "Secure order execution",
  ];

  useScrollRaf(() => {
    if (sectionRef.current) {
      setDescriptionProgress(getWordRevealProgress(sectionRef.current));
    }
  });

  return (
    <section id="features" className="bg-[#0A0A0A] px-4 py-20 md:px-6 md:py-28">
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="mb-3 text-xs font-medium tracking-[0.2em] text-[#737373] uppercase">Features</p>
          <h2 className="text-3xl font-bold tracking-tighter text-white md:text-5xl">
            {features?.title || "Your trading command centre"}
          </h2>
          <div ref={sectionRef} className="mt-6">
            <WordBlurText
              text={features?.subtitle || "Monitor open positions, pending orders, and wallet balance without switching tabs."}
              progress={descriptionProgress}
              className="text-lg leading-relaxed text-[#A3A3A3] md:text-xl"
            />
          </div>
        </div>

        <div className="grid gap-px bg-[#262626] sm:grid-cols-2">
          {bullets.map((feature, i) => (
            <div key={i} className="flex items-start gap-3 bg-[#0A0A0A] p-5 md:p-6">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center border border-[#404040]">
                <Check className="size-3 text-white" strokeWidth={2.5} />
              </span>
              <span className="text-sm font-medium text-white md:text-base">{feature}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
