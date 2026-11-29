"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";
import { ensureGsap, gsap } from "./gsapClient";

export default function LuxeMarkets({ markets }) {
  const sectionRef = useRef(null);
  const trackRef = useRef(null);

  const items = (markets?.items?.length ? markets.items : [
    { name: "NSE", segment: "Futures · Options", badge: "Live" },
    { name: "MCX", segment: "Metals · Energies", badge: "MCX" },
    { name: "Crypto", segment: "BTC · ETH", badge: "24/7" },
    { name: "US Stocks", segment: "NASDAQ", badge: "US" },
  ]).slice(0, 4);

  useEffect(() => {
    ensureGsap();
    const ctx = gsap.context(() => {
      gsap.from(".luxe-market-card", {
        x: 80,
        opacity: 0,
        stagger: 0.12,
        duration: 0.9,
        ease: "power3.out",
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 75%",
        },
      });

      // Horizontal scroll pin on desktop
      if (trackRef.current && window.innerWidth >= 1024) {
        const cards = trackRef.current.querySelectorAll(".luxe-market-card");
        if (cards.length > 2) {
          gsap.to(cards, {
            xPercent: -25 * (cards.length - 2),
            ease: "none",
            scrollTrigger: {
              trigger: sectionRef.current,
              pin: true,
              scrub: 1,
              start: "top top",
              end: "+=120%",
            },
          });
        }
      }
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  const onTilt = (e) => {
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(card, {
      rotateY: x * 12,
      rotateX: -y * 12,
      transformPerspective: 800,
      duration: 0.4,
      ease: "power2.out",
    });
  };

  const resetTilt = (e) => {
    gsap.to(e.currentTarget, { rotateY: 0, rotateX: 0, duration: 0.6, ease: "power2.out" });
  };

  return (
    <section id="markets" ref={sectionRef} className="relative z-10 overflow-hidden px-4 py-24 sm:px-6 sm:py-32">
      <div className="mx-auto max-w-6xl">
        <div className="mb-12 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="luxe-label mb-2">Global markets</p>
            <h2 className="luxe-display text-3xl font-bold text-stone-900 sm:text-4xl lg:text-5xl">
              {markets?.title || "Every exchange. One login."}
            </h2>
          </div>
          <Link href="/signup" className="flex items-center gap-1 text-sm font-semibold text-blue-700 hover:text-blue-800">
            Start trading <ArrowUpRight className="size-4" />
          </Link>
        </div>

        <div ref={trackRef} className="flex gap-6 overflow-visible lg:gap-8">
          {items.map((item, i) => {
            const img = getImageUrl(item.imageUrl);
            return (
              <article
                key={i}
                className="luxe-market-card luxe-tilt-card luxe-card--elevated luxe-card w-[85vw] shrink-0 overflow-hidden rounded-3xl sm:w-[340px] lg:w-[380px]"
                onMouseMove={onTilt}
                onMouseLeave={resetTilt}
              >
                <div className="relative aspect-[4/5]">
                  {img ? (
                    <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-br from-blue-100 via-stone-50 to-amber-50" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-900/80 via-stone-900/20 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-7">
                    {item.badge && (
                      <span className="mb-3 inline-block rounded-md bg-white/20 px-2.5 py-1 text-[10px] font-bold tracking-widest text-white uppercase backdrop-blur-sm">
                        {item.badge}
                      </span>
                    )}
                    <h3 className="luxe-display text-2xl font-bold text-white">{item.name}</h3>
                    <p className="mt-1 text-sm text-white/75">{item.segment}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
