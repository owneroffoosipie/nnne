"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { resolveBrandWord } from "@/lib/branding";
import { getSectionProgress, useScrollRaf } from "./useScrollRaf";

export default function MonoHeroSection({ hero, marketImages = [] }) {
  const sectionRef = useRef(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const displayName = useAppDisplayName();

  const brandWord = resolveBrandWord(hero?.brandWord, displayName).replace(/\s+/g, "").toUpperCase();
  const centerImage = getImageUrl(hero?.bgImageUrl);
  const sideImages = marketImages.filter(Boolean).slice(0, 4);
  while (sideImages.length < 4) sideImages.push(centerImage);

  useScrollRaf(() => {
    setScrollProgress(getSectionProgress(sectionRef, 2));
  });

  const textOpacity = Math.max(0, 1 - scrollProgress / 0.2);
  const imageProgress = Math.max(0, Math.min(1, (scrollProgress - 0.2) / 0.8));
  const centerWidth = 100 - imageProgress * 80;
  const sideWidth = imageProgress * 40;
  const sideOpacity = imageProgress;
  const sideTranslateLeft = -100 + imageProgress * 100;
  const sideTranslateRight = 100 - imageProgress * 100;
  const gap = imageProgress * 8;
  const sideTranslateY = -(imageProgress * 15);

  const leftImages = sideImages.slice(0, 2);
  const rightImages = sideImages.slice(2, 4);

  return (
    <section id="hero" ref={sectionRef} className="relative bg-white">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div className="flex h-full w-full items-center justify-center">
          <div className="relative flex h-full w-full items-stretch justify-center" style={{ gap: `${gap}px` }}>
            <div
              className="flex h-full flex-row will-change-transform"
              style={{
                width: `${sideWidth}%`,
                gap: `${gap}px`,
                transform: `translateX(${sideTranslateLeft}%) translateY(${sideTranslateY}%)`,
                opacity: sideOpacity,
              }}
            >
              {leftImages.map((src, idx) => (
                <div key={idx} className="relative h-full flex-1 overflow-hidden">
                  {src ? (
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full bg-[#F5F5F5]" />
                  )}
                </div>
              ))}
            </div>

            <div
              className="relative overflow-hidden will-change-transform"
              style={{ width: `${centerWidth}%`, height: "100%", flex: "0 0 auto" }}
            >
              <div
                className="absolute inset-0 z-0 flex items-center justify-center"
                style={{ opacity: textOpacity, transform: "translateY(-200px)" }}
              >
                <h1 className="whitespace-nowrap text-[28vw] font-bold leading-[0.8] tracking-tighter text-[#0A0A0A] sm:text-[35vw]">
                  {brandWord.split("").map((letter, index) => (
                    <span
                      key={index}
                      className="mono-slide-up inline-block opacity-0"
                      style={{ animationDelay: `${index * 0.08}s` }}
                    >
                      {letter}
                    </span>
                  ))}
                </h1>
              </div>

              {centerImage ? (
                <>
                  <img src={centerImage} alt="" className="absolute inset-0 z-10 h-full w-full object-cover" />
                  <div className="absolute inset-0 z-20 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
                </>
              ) : (
                <div className="absolute inset-0 z-10 bg-gradient-to-br from-[#171717] to-[#0A0A0A]" />
              )}

              <div
                className="absolute inset-x-0 bottom-0 z-30 px-6 pb-10 pt-24 md:px-12 md:pb-16"
                style={{ opacity: textOpacity }}
              >
                <p className="mb-2 text-xs font-medium tracking-[0.2em] text-white/80 uppercase">
                  {hero?.eyebrow || "Algo trading platform"}
                </p>
                <p className="max-w-xl text-xl leading-snug text-white md:text-2xl lg:text-3xl">
                  {hero?.headline || "Deploy algo bots on one platform"}
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    href="/signup"
                    className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-[#0A0A0A] transition hover:opacity-90"
                  >
                    Create free account
                    <ArrowRight className="size-4" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2 rounded-full border border-white/30 px-5 py-2.5 text-sm font-medium text-white backdrop-blur-sm transition hover:bg-white/10"
                  >
                    Log in
                  </Link>
                </div>
              </div>
            </div>

            <div
              className="flex h-full flex-row will-change-transform"
              style={{
                width: `${sideWidth}%`,
                gap: `${gap}px`,
                transform: `translateX(${sideTranslateRight}%) translateY(${sideTranslateY}%)`,
                opacity: sideOpacity,
              }}
            >
              {rightImages.map((src, idx) => (
                <div key={idx} className="relative h-full flex-1 overflow-hidden">
                  {src ? (
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full bg-[#F5F5F5]" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div
        className="pointer-events-none fixed bottom-0 left-0 right-0 z-10 px-6 pb-12 md:px-12 md:pb-16 lg:px-20 lg:pb-20"
        style={{ opacity: textOpacity }}
      >
        <p className="mx-auto max-w-2xl text-center text-lg leading-relaxed text-[#737373] md:text-xl lg:text-2xl">
          {hero?.subheadline ||
            "NSE, MCX, crypto, forex, indices, and US stocks — one account, one wallet."}
        </p>
      </div>

      <div className="h-[200vh]" />
    </section>
  );
}
