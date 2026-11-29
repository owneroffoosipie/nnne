"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import RotatingText from "./reactbits/RotatingText";
import GradientText from "./reactbits/GradientText";
import { useLiteMode } from "@/hooks/useInView";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { resolveBrandWord } from "@/lib/branding";
import { getImageUrl } from "@/lib/imageUrl";

const MagicRings = dynamic(() => import("./reactbits/MagicRings"), { ssr: false });
const ParticleText = dynamic(() => import("./reactbits/ParticleText"), { ssr: false });

const ROTATING_MARKETS = [
  "Algo Bots",
  "NSE F&O",
  "MCX Commodities",
  "Crypto",
  "Forex",
  "US Stocks",
  "Global Indices",
];

export default function HeroSection({ hero }) {
  const lite = useLiteMode();
  const displayName = useAppDisplayName();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 80);
    return () => clearTimeout(timer);
  }, []);

  const bgImage = getImageUrl(hero?.bgImageUrl);
  const phoneUrl = getImageUrl(hero?.phoneImageUrl);
  const brandWord = resolveBrandWord(hero?.brandWord, displayName).replace(/\s+/g, "").toUpperCase();
  const headline = hero?.headline || `Deploy algo bots on ${displayName}`;
  const subheadline =
    hero?.subheadline ||
    "Automated algo trading plus NSE, MCX, crypto, forex, indices, and US stocks — one account, one wallet.";

  return (
    <section className="relative flex min-h-[100dvh] items-center overflow-hidden bg-[#050508] px-4 pt-28 pb-10 sm:px-6 sm:pt-32 sm:pb-12">
      <div className="absolute inset-0">
        {bgImage ? (
          <img src={bgImage} alt="" className="h-full w-full object-cover opacity-55" />
        ) : (
          <div className="h-full w-full bg-[#050508]" />
        )}

        {!lite && (
          <div className="absolute inset-0 z-[2] opacity-55">
            <MagicRings
              color="#f59e0b"
              colorTwo="#3b82f6"
              followMouse={false}
              clickBurst={false}
              ringCount={5}
              speed={0.7}
              opacity={1}
              baseRadius={0.28}
              radiusStep={0.08}
            />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-b from-[#050508]/55 via-[#050508]/35 to-[#050508]/92" />
        <div className="pointer-events-none absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(245,158,11,0.12),transparent)]" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-12 xl:gap-16">
          <div className="text-center lg:text-left">
            <div
              className={`transition-all duration-700 delay-300 ${isVisible ? "translate-y-0 opacity-100" : "-translate-y-4 opacity-0"}`}
            >
              {hero?.eyebrow && (
                <p className="mb-4 inline-flex items-center rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-semibold tracking-[0.18em] text-white/90 uppercase backdrop-blur-md">
                  {hero.eyebrow}
                </p>
              )}

              <div className="mb-4 w-full sm:mb-5">
                {lite ? (
                  <GradientText className="text-[clamp(2rem,9vw,4.5rem)] font-extrabold tracking-tight">
                    {brandWord}
                  </GradientText>
                ) : (
                  <ParticleText
                    text={brandWord}
                    trigger="click"
                    color="#ffffff"
                    highlightColor="#f59e0b"
                    fontSize="clamp(2rem, 9vw, 4.5rem)"
                    fontWeight={800}
                    scatter={120}
                    gatherDuration={1200}
                    className="particle-text--hero mx-auto lg:mx-0"
                  />
                )}
              </div>

              <h1 className="font-serif mb-4 text-balance text-2xl leading-tight font-medium text-white/90 sm:mb-5 sm:text-3xl lg:text-left lg:text-4xl">
                {headline}
              </h1>

              <p className="mb-2 text-base font-medium text-zinc-300 sm:text-lg lg:text-xl">
                Trade{" "}
                <RotatingText words={ROTATING_MARKETS} className="text-lg sm:text-xl lg:text-2xl" />
              </p>

              <p
                className={`mx-auto max-w-xl text-sm leading-relaxed text-zinc-400 transition-all duration-700 delay-500 sm:text-base lg:mx-0 ${
                  isVisible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
                }`}
              >
                {subheadline}
              </p>

              <p className="mt-3 hidden text-xs tracking-[0.2em] text-amber-500/80 sm:block">
                ALGO BOTS · LIVE MARKETS · ONE WALLET
              </p>

              <div
                className={`mt-7 flex flex-col items-center gap-3 transition-all duration-700 delay-700 sm:flex-row sm:justify-center lg:justify-start ${
                  isVisible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
                }`}
              >
                <Link
                  href="/signup"
                  className="rb-shine-btn group relative inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-primary px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-primary/35 transition hover:brightness-110 sm:w-auto"
                >
                  <span className="relative z-10">Create free account</span>
                  <ArrowRight className="relative z-10 size-4 transition group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center rounded-full border border-white/15 bg-white/5 px-7 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/10 sm:w-auto"
                >
                  Log in
                </Link>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-center lg:justify-end">
            <div
              className={`relative w-full max-w-[280px] transition-all duration-1000 ease-out delay-200 sm:max-w-[300px] lg:max-w-[320px] ${
                isVisible ? "translate-y-0 opacity-100" : "translate-y-16 opacity-0"
              }`}
            >
              <div className="absolute -inset-4 rounded-[3rem] bg-gradient-to-br from-primary/35 via-amber-500/10 to-cyan-500/15 opacity-50 blur-2xl" />
              <div className="relative overflow-hidden rounded-[2.5rem] border border-white/10">
                <div className="relative z-10 overflow-hidden rounded-[2.45rem] border-[10px] border-zinc-950 bg-zinc-950 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)]">
                  <div className="aspect-[9/19] w-full overflow-hidden bg-zinc-900">
                    {phoneUrl ? (
                      <img
                        src={phoneUrl}
                        alt={`${displayName} app`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-3 bg-gradient-to-b from-zinc-900 to-black p-6 text-center">
                        <GradientText className="text-lg font-bold">Live</GradientText>
                        <p className="text-sm text-zinc-500">App preview</p>
                      </div>
                    )}
                  </div>
                  <div className="absolute top-3 left-1/2 h-5 w-24 -translate-x-1/2 rounded-full bg-black" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
