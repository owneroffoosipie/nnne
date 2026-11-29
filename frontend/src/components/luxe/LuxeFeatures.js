"use client";

import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { ensureGsap, gsap } from "./gsapClient";

export default function LuxeFeatures({ features }) {
  const sectionRef = useRef(null);
  const bullets = features?.bullets || [
    "Open account in minutes",
    "Wallet & KYC support",
    "In-app chat with support",
    "Crypto & forex sessions",
    "Transparent brokerage",
    "Secure order execution",
  ];

  useEffect(() => {
    ensureGsap();
    const ctx = gsap.context(() => {
      gsap.from(".luxe-feat-left", {
        x: -60,
        opacity: 0,
        duration: 1,
        scrollTrigger: { trigger: sectionRef.current, start: "top 78%" },
      });

      gsap.from(".luxe-feat-item", {
        scale: 0.85,
        opacity: 0,
        stagger: 0.07,
        duration: 0.55,
        ease: "back.out(1.4)",
        scrollTrigger: { trigger: ".luxe-feat-grid", start: "top 82%" },
      });
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section id="features" ref={sectionRef} className="relative z-10 luxe-dot-grid px-4 py-24 sm:px-6 sm:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
        <div className="luxe-feat-left">
          <p className="luxe-label mb-3">Features</p>
          <h2 className="luxe-display mb-5 text-3xl font-bold text-stone-900 sm:text-4xl">
            {features?.title || "Command centre for your portfolio"}
          </h2>
          <p className="text-base leading-relaxed text-stone-500 sm:text-lg">
            {features?.subtitle ||
              "Monitor positions, pending orders, and wallet balance — without switching tabs or apps."}
          </p>
        </div>

        <div className="luxe-feat-grid grid gap-3 sm:grid-cols-2">
          {bullets.map((text, i) => (
            <div
              key={i}
              className="luxe-feat-item flex items-start gap-3 rounded-2xl border border-stone-100 bg-white p-4 shadow-sm"
            >
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-700">
                <Check className="size-3.5 text-white" strokeWidth={3} />
              </span>
              <span className="text-sm font-medium text-stone-800">{text}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
