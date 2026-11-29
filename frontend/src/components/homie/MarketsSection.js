"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { motion } from "framer-motion";
import { getImageUrl } from "@/lib/imageUrl";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import ScrollReveal from "./reactbits/ScrollReveal";

function parseFeatures(item) {
  if (Array.isArray(item.features) && item.features.length) return item.features;
  if (item.segment) {
    return item.segment.split(/[·,|]/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

/** Same type scale + spacing for every market row */
function FeatureList({ features }) {
  return (
    <ul className="mx-auto flex w-max max-w-full flex-col items-start gap-3 md:gap-3.5">
      {features.map((feat, i) => (
        <li key={i} className="flex items-center gap-3">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-[4px] bg-zinc-900/10 md:size-6">
            <Check className="size-3.5 stroke-[3] text-zinc-900 md:size-4" />
          </span>
          <span className="text-[17px] leading-none font-bold tracking-tight text-zinc-900 md:text-[22px] lg:text-[24px]">
            {feat}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Same badge type size for every label (fits long names like "Indian Commodity") */
function BadgeLabel({ label, size = "desktop" }) {
  const isMobile = size === "mobile";
  return (
    <span
      className={
        isMobile
          ? "block max-w-[78px] px-1 text-center text-[13px] leading-[1.15] font-extrabold break-words text-[#F5A623]"
          : "block max-w-[148px] px-2 text-center text-[22px] leading-[1.15] font-extrabold break-words text-[#F5A623] md:text-[24px]"
      }
    >
      {label}
    </span>
  );
}

function ExchangeRow({ item, align = "left", index = 0 }) {
  const img = getImageUrl(item.imageUrl);
  const features = parseFeatures(item);
  const badgeLabel = item.name || "Market";
  const isRight = align === "right";

  return (
    <ScrollReveal delay={index * 0.08} y={48}>
      <motion.div
        initial={{ opacity: 0, x: isRight ? 40 : -40 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="w-full"
      >
      {/* Mobile */}
      <div className="relative mx-auto w-full max-w-lg md:hidden">
        <div className="relative flex min-h-[140px] items-center overflow-visible rounded-full bg-[#F5A623] py-5 shadow-md">
          <div
            className={`absolute top-1/2 z-20 flex size-[100px] -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-md ${
              isRight ? "right-2" : "left-2"
            }`}
          >
            <BadgeLabel label={badgeLabel} size="mobile" />
          </div>

          <div
            className={`flex flex-1 items-center justify-center px-2 ${
              isRight ? "pr-[110px] pl-[92px]" : "pl-[110px] pr-[92px]"
            }`}
          >
            <FeatureList features={features} />
          </div>

          {img && (
            <div
              className={`absolute top-1/2 z-10 -translate-y-1/2 ${isRight ? "left-1" : "right-1"}`}
            >
              <img
                src={img}
                alt=""
                className="h-[96px] w-auto max-w-[92px] object-contain drop-shadow-md"
              />
            </div>
          )}
        </div>
      </div>

      {/* Desktop — fixed bar height so every row matches */}
      <div
        className={`relative hidden min-h-[260px] w-[88%] max-w-[860px] md:block ${
          isRight ? "ml-auto" : "mr-auto"
        }`}
      >
        <div
          className={`absolute top-1/2 z-10 flex h-[160px] w-[88%] -translate-y-1/2 items-center justify-center bg-[#F5A623] shadow-md ${
            isRight
              ? "right-0 rounded-l-full pl-[48px] pr-[190px]"
              : "left-0 rounded-r-full pr-[48px] pl-[190px]"
          }`}
        >
          <FeatureList features={features} />
        </div>

        <div
          className={`absolute top-1/2 z-20 flex size-[208px] -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-lg ${
            isRight ? "right-0 translate-x-[18%]" : "left-0 -translate-x-[18%]"
          }`}
        >
          <BadgeLabel label={badgeLabel} size="desktop" />
        </div>

        {img && (
          <div
            className={`pointer-events-none absolute top-1/2 z-30 -translate-y-1/2 ${
              isRight ? "left-[6%] -translate-x-[6%]" : "right-[6%] translate-x-[6%]"
            }`}
          >
            <img
              src={img}
              alt=""
              className="h-[210px] w-auto max-w-[320px] object-contain drop-shadow-xl"
            />
          </div>
        )}
      </div>
      </motion.div>
    </ScrollReveal>
  );
}

export default function MarketsSection({ markets }) {
  const displayName = useAppDisplayName();
  const items = markets?.items?.length
    ? markets.items
    : [
        { name: "NSE", features: ["NSE Futures", "NSE Options"], segment: "NSE Futures · NSE Options" },
        { name: "Indian Commodity", features: ["Metals", "Base Metals", "Energies"], segment: "Metals · Base Metals · Energies" },
        { name: "Crypto & Forex", features: ["Bitcoin & Altcoins", "Major Forex Pairs", "Global Indices"], segment: "BTC · EUR/USD · US30" },
        { name: "US Stocks", features: ["NASDAQ Equities", "Tech & Growth", "Extended Hours"], segment: "AAPL · NVDA · TSLA" },
      ];

  return (
    <section id="markets" className="overflow-x-hidden bg-[#0a0a0f] px-4 py-16 sm:px-6 sm:py-24 md:py-32">
      <div className="mx-auto max-w-7xl">
        <ScrollReveal className="mb-10 text-center sm:mb-16">
          <h2 className="font-serif mb-4 text-2xl leading-tight font-bold text-white sm:text-3xl md:text-4xl lg:text-[2.75rem]">
            {markets?.title || "Trade All Exchanges in one Platform"}
          </h2>
          {markets?.subtitle && (
            <p className="mx-auto max-w-2xl text-sm text-muted-foreground sm:text-base">
              {markets.subtitle}
            </p>
          )}
        </ScrollReveal>

        <div className="flex flex-col gap-10 sm:gap-14 md:gap-24">
          {items.slice(0, 4).map((item, i) => (
            <ExchangeRow key={i} item={item} align={i % 2 === 1 ? "right" : "left"} index={i} />
          ))}
        </div>

        <ScrollReveal className="mt-12 text-center sm:mt-16">
          <Link
            href="/signup"
            className="inline-flex rounded-full bg-primary px-8 py-3 text-sm font-semibold text-white shadow-md transition hover:brightness-110"
          >
            Start trading on {displayName}
          </Link>
        </ScrollReveal>
      </div>
    </section>
  );
}
