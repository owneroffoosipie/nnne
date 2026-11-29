"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowUpRight, TrendingUp, Globe2, Zap } from "lucide-react";
import { ensureGsap, gsap } from "./gsapClient";

const LuxeGlobe = dynamic(() => import("./LuxeGlobe"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[360px] items-center justify-center">
      <div className="size-12 animate-pulse rounded-full bg-blue-100" />
    </div>
  ),
});

const ORBIT_MARKETS = [
  { label: "Algo Bots", color: "border-cyan-200 text-cyan-700" },
  { label: "NSE F&O", color: "border-blue-200 text-blue-700" },
  { label: "MCX", color: "border-amber-200 text-amber-700" },
  { label: "Crypto", color: "border-violet-200 text-violet-700" },
  { label: "Forex", color: "border-emerald-200 text-emerald-700" },
  { label: "US Stocks", color: "border-rose-200 text-rose-700" },
];

export default function LuxeHero({ hero }) {
  const sectionRef = useRef(null);
  const headlineRef = useRef(null);
  const subRef = useRef(null);
  const ctaRef = useRef(null);
  const globeWrapRef = useRef(null);
  const orbitRef = useRef(null);
  const badgesRef = useRef([]);

  useEffect(() => {
    ensureGsap();
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

      if (headlineRef.current) {
        const words = headlineRef.current.querySelectorAll(".luxe-word");
        tl.from(words, { y: 80, opacity: 0, rotateX: -40, stagger: 0.06, duration: 1 }, 0.2);
      }

      tl.from(subRef.current, { y: 30, opacity: 0, duration: 0.8 }, 0.5);
      tl.from(ctaRef.current?.children || [], { y: 24, opacity: 0, stagger: 0.1, duration: 0.6 }, 0.65);

      if (globeWrapRef.current) {
        tl.from(globeWrapRef.current, { scale: 0.6, opacity: 0, rotateY: -30, duration: 1.4 }, 0.1);
      }

      badgesRef.current.forEach((el, i) => {
        if (!el) return;
        gsap.from(el, {
          scale: 0,
          opacity: 0,
          delay: 0.8 + i * 0.12,
          duration: 0.6,
          ease: "back.out(2)",
        });
      });

      if (orbitRef.current) {
        gsap.to(orbitRef.current, {
          rotation: 360,
          duration: 40,
          repeat: -1,
          ease: "none",
          transformOrigin: "50% 50%",
        });
      }
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  const headlineLine1 = ["Deploy", "algo", "bots."];
  const headlineLine2 = ["Trade", "every", "market."];

  return (
    <section ref={sectionRef} className="relative z-10 overflow-hidden px-4 pt-32 pb-16 sm:px-6 sm:pt-36 lg:pb-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-8">
        <div>
          <div
            ref={(el) => { badgesRef.current[0] = el; }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-amber-200/80 bg-amber-50 px-4 py-1.5"
          >
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-50" />
              <span className="relative size-2 rounded-full bg-emerald-500" />
            </span>
            <span className="text-xs font-semibold tracking-wide text-amber-800">
              {hero?.eyebrow || "Premium multi-market trading"}
            </span>
          </div>

          <h1
            ref={headlineRef}
            className="luxe-display mb-6 text-4xl leading-[1.06] font-extrabold tracking-tight text-stone-900 sm:text-5xl lg:text-[3.4rem]"
            style={{ perspective: "800px" }}
          >
            {headlineLine1.map((word) => (
              <span key={word} className="luxe-word mr-[0.28em] inline-block">
                {word}
              </span>
            ))}
            <br />
            {headlineLine2.map((word) => (
              <span
                key={word}
                className={`luxe-word mr-[0.28em] inline-block ${word === "premium" ? "luxe-gold-text" : ""}`}
              >
                {word}
              </span>
            ))}
          </h1>

          <p ref={subRef} className="mb-8 max-w-lg text-base leading-relaxed text-stone-500 sm:text-lg">
            {hero?.subheadline ||
              "NSE, MCX, crypto, forex, indices, and US equities — unified wallet, institutional-grade execution, stunning clarity."}
          </p>

          <div ref={ctaRef} className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="luxe-cta inline-flex items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-sm font-semibold"
            >
              Open free account <ArrowUpRight className="size-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-7 py-3.5 text-sm font-semibold text-stone-800 shadow-sm transition hover:border-stone-300 hover:shadow-md"
            >
              Sign in
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap gap-4">
            {[
              { icon: Globe2, label: "6+ markets" },
              { icon: Zap, label: "<10ms ticks" },
              { icon: TrendingUp, label: "500× leverage" },
            ].map((b, i) => (
              <div
                key={b.label}
                ref={(el) => { badgesRef.current[i + 1] = el; }}
                className="flex items-center gap-2 rounded-xl border border-stone-100 bg-white px-4 py-2.5 shadow-sm"
              >
                <b.icon className="size-4 text-blue-600" />
                <span className="text-xs font-semibold text-stone-700">{b.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div ref={globeWrapRef} className="relative mx-auto aspect-square w-full max-w-[520px]">
          <LuxeGlobe className="h-full w-full" />

          {/* Orbiting market chips */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div ref={orbitRef} className="relative size-[88%]">
              {ORBIT_MARKETS.map((m, i) => {
                const angle = (i / ORBIT_MARKETS.length) * 360;
                const rad = (angle * Math.PI) / 180;
                const r = 48;
                const x = 50 + Math.cos(rad) * r;
                const y = 50 + Math.sin(rad) * r;
                return (
                  <div
                    key={m.label}
                    className={`luxe-orbit-chip absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-1.5 text-[11px] font-bold tracking-wide sm:px-4 sm:text-xs ${m.color}`}
                    style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%, -50%) rotate(${-angle}deg)` }}
                  >
                    <span style={{ display: "inline-block", transform: `rotate(${angle}deg)` }}>{m.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
