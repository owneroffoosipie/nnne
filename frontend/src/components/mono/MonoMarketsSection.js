"use client";

import Link from "next/link";
import { getImageUrl } from "@/lib/imageUrl";
import FadeImage from "./FadeImage";

export default function MonoServicesSection({ services }) {
  const items = services?.items?.length
    ? services.items
    : [
        { title: "Live market data", description: "Real-time LTP across all segments." },
        { title: "Smart order types", description: "Limit, stop-loss, and target orders." },
        { title: "Unified wallet", description: "One margin view for every market." },
      ];

  return (
    <section id="services" className="bg-[#0A0A0A] px-4 py-20 md:px-6 md:py-28">
      <div className="mx-auto max-w-7xl">
        <div className="mb-12 md:mb-16">
          <p className="mb-3 text-xs font-medium tracking-[0.2em] text-[#737373] uppercase">Capabilities</p>
          <h2 className="max-w-3xl text-3xl font-bold tracking-tighter text-white md:text-5xl">
            {services?.title || "Everything in one place"}
          </h2>
          {services?.subtitle && (
            <p className="mt-4 max-w-2xl text-base text-[#A3A3A3] md:text-lg">{services.subtitle}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-px bg-[#262626] md:grid-cols-3">
          {items.slice(0, 3).map((item, i) => (
            <article key={i} className="bg-[#0A0A0A] p-8 md:p-10">
              <span className="text-xs font-medium tracking-[0.2em] text-[#737373]">
                0{i + 1}
              </span>
              <h3 className="mt-4 text-xl font-semibold tracking-tight text-white md:text-2xl">
                {item.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#A3A3A3] md:text-base">
                {item.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function MonoMarketsSection({ markets }) {
  const items = markets?.items?.length
    ? markets.items
    : [
        { name: "NSE", segment: "Futures · Options", badge: "Live" },
        { name: "MCX", segment: "Metals · Energies", badge: "MCX" },
        { name: "Crypto & Forex", segment: "BTC · EUR/USD", badge: "Global" },
      ];

  return (
    <section id="markets" className="bg-white px-4 py-20 md:px-6 md:py-28">
      <div className="mx-auto max-w-7xl">
        <div className="mb-12 text-center md:mb-16">
          <h2 className="text-3xl font-bold tracking-tighter text-[#0A0A0A] md:text-5xl">
            {markets?.title || "Trade all exchanges in one platform"}
          </h2>
          {markets?.subtitle && (
            <p className="mx-auto mt-4 max-w-2xl text-[#737373]">{markets.subtitle}</p>
          )}
        </div>

        <div className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:grid md:grid-cols-2 md:gap-px md:overflow-visible md:bg-[#E5E5E5] lg:grid-cols-4">
          {items.slice(0, 4).map((item, i) => {
            const img = getImageUrl(item.imageUrl);
            return (
              <article
                key={i}
                className="group w-[75vw] shrink-0 snap-center overflow-hidden bg-white md:w-auto md:shrink"
              >
                <div className="relative aspect-[4/5] overflow-hidden bg-[#F5F5F5]">
                  {img ? (
                    <FadeImage
                      src={img}
                      alt={item.name}
                      fadeDelay={i * 80}
                      className="transition-transform duration-700 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-end bg-gradient-to-br from-[#171717] to-[#0A0A0A] p-6">
                      <span className="text-4xl font-bold text-white">{item.name}</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6">
                    {item.badge && (
                      <span className="mb-2 inline-block text-xs font-medium tracking-[0.15em] text-white/70 uppercase">
                        {item.badge}
                      </span>
                    )}
                    <h3 className="text-xl font-bold tracking-tight text-white md:text-2xl">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-sm text-white/70">{item.segment}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-12 text-center">
          <Link
            href="/signup"
            className="inline-flex rounded-full bg-[#0A0A0A] px-8 py-3 text-sm font-medium text-white transition hover:opacity-80"
          >
            Start trading
          </Link>
        </div>
      </div>
    </section>
  );
}
