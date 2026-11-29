"use client";

import { useEffect, useRef } from "react";
import { BarChart3, Shield, Wallet, Zap, Clock, Headphones } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { ensureGsap, gsap } from "./gsapClient";

const ICONS = [Zap, BarChart3, Wallet, Shield, Clock, Headphones];

function useCountUp(ref, end, suffix = "") {
  useEffect(() => {
    ensureGsap();
    if (!ref.current) return;

    const obj = { val: 0 };
    const tween = gsap.to(obj, {
      val: Number(end) || 0,
      duration: 2.2,
      ease: "power2.out",
      scrollTrigger: {
        trigger: ref.current,
        start: "top 85%",
        once: true,
      },
      onUpdate: () => {
        if (ref.current) ref.current.textContent = `${Math.floor(obj.val)}${suffix}`;
      },
    });

    return () => tween.kill();
  }, [ref, end, suffix]);
}

function StatBox({ stat, index }) {
  const numRef = useRef(null);
  useCountUp(numRef, stat.end, stat.suffix || "");

  return (
    <div
      className="luxe-stat luxe-card group rounded-2xl p-8 text-center transition hover:-translate-y-1"
      data-index={index}
    >
      <p ref={numRef} className="luxe-display text-4xl font-bold text-stone-900 sm:text-5xl">
        0{stat.suffix}
      </p>
      <p className="mt-2 text-xs font-semibold tracking-[0.2em] text-stone-400 uppercase">{stat.label}</p>
      <div className="mx-auto mt-4 h-0.5 w-8 bg-gradient-to-r from-blue-600 to-amber-500 opacity-0 transition group-hover:opacity-100" />
    </div>
  );
}

export default function LuxePlatform({ mission, stats, services }) {
  const displayName = useAppDisplayName();
  const sectionRef = useRef(null);

  const statItems = (stats?.length ? stats : [
    { end: 50, suffix: "K+", label: "Active Traders" },
    { end: 5000, suffix: "+", label: "Instruments" },
    { end: 500, suffix: "×", label: "Max Leverage" },
  ]).slice(0, 3);

  const serviceItems = (services?.items?.length ? services.items : [
    { title: "Live market data", description: "Real-time ticks across every segment." },
    { title: "Smart orders", description: "SL, target, and bracket orders on autopilot." },
    { title: "Unified wallet", description: "One margin view for all positions." },
  ]).slice(0, 6);

  useEffect(() => {
    ensureGsap();
    const ctx = gsap.context(() => {
      gsap.from(".luxe-platform-head", {
        y: 50,
        opacity: 0,
        duration: 1,
        scrollTrigger: { trigger: sectionRef.current, start: "top 80%" },
      });

      gsap.from(".luxe-stat", {
        y: 60,
        opacity: 0,
        stagger: 0.15,
        duration: 0.9,
        ease: "power3.out",
        scrollTrigger: { trigger: ".luxe-stats-grid", start: "top 85%" },
      });

      gsap.from(".luxe-service-card", {
        y: 40,
        opacity: 0,
        stagger: 0.08,
        duration: 0.7,
        scrollTrigger: { trigger: ".luxe-services-grid", start: "top 85%" },
      });
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section id="platform" ref={sectionRef} className="relative z-10 px-4 py-24 sm:px-6 sm:py-32">
      <div className="mx-auto max-w-6xl">
        <div className="luxe-platform-head mb-16 max-w-3xl">
          <p className="luxe-label mb-3">{mission?.eyebrow || `Why ${displayName}`}</p>
          <h2 className="luxe-display mb-5 text-3xl font-bold text-stone-900 sm:text-4xl lg:text-5xl">
            {mission?.title || "Institutional power. Retail simplicity."}
          </h2>
          <p className="text-base leading-relaxed text-stone-500 sm:text-lg">
            {[mission?.body1, mission?.body2].filter(Boolean).join(" ") ||
              "Every segment shares the same wallet, margin view, and order book — built for traders who demand clarity and speed."}
          </p>
        </div>

        <div className="luxe-stats-grid mb-20 grid gap-5 sm:grid-cols-3">
          {statItems.map((s, i) => (
            <StatBox key={i} stat={s} index={i} />
          ))}
        </div>

        <div className="mb-10">
          <p className="luxe-label mb-2">Capabilities</p>
          <h3 className="luxe-display text-2xl font-bold text-stone-900 sm:text-3xl">
            {services?.title || "Everything in one place"}
          </h3>
        </div>

        <div className="luxe-services-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {serviceItems.map((item, i) => {
            const Icon = ICONS[i % ICONS.length];
            return (
              <article
                key={i}
                className="luxe-service-card luxe-card group rounded-2xl p-7 transition hover:-translate-y-1"
              >
                <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-amber-50 text-blue-700 transition group-hover:scale-110">
                  <Icon className="size-5" />
                </div>
                <h4 className="mb-2 font-semibold text-stone-900">{item.title}</h4>
                <p className="text-sm leading-relaxed text-stone-500">{item.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
