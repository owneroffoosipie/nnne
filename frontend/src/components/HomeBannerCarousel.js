"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getImageUrl } from "@/lib/imageUrl";

function BannerSlide({ banner, variant = "center", onClick }) {
  const img = getImageUrl(banner.imageUrl);
  const isCenter = variant === "center";
  const scale = isCenter ? "scale-100" : "scale-[0.88]";
  const opacity = isCenter ? "opacity-100" : "opacity-70";
  const z = isCenter ? "z-10" : "z-0";
  const width = isCenter ? "w-[min(88vw,340px)] sm:w-[min(72vw,380px)]" : "w-[min(52vw,200px)] sm:w-[min(36vw,220px)]";
  const height = isCenter ? "h-[200px] sm:h-[220px]" : "h-[160px] sm:h-[180px]";

  const inner = (
    <div
      className={`relative overflow-hidden rounded-2xl shadow-lg transition-all duration-500 ${scale} ${opacity} ${z} ${width} ${height} ${
        !isCenter ? "cursor-pointer" : ""
      }`}
      onClick={!isCenter ? onClick : undefined}
      onKeyDown={!isCenter ? (e) => e.key === "Enter" && onClick?.() : undefined}
      role={!isCenter ? "button" : undefined}
      tabIndex={!isCenter ? 0 : undefined}
    >
      {img ? (
        <img src={img} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-primary to-indigo-700" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
      <div className={`absolute inset-x-0 bottom-0 flex flex-col items-center text-center text-white ${isCenter ? "px-4 pb-5" : "px-2 pb-3"}`}>
        {banner.title ? (
          <p className={`font-bold leading-tight tracking-[-0.02em] ${isCenter ? "text-lg sm:text-xl" : "text-xs line-clamp-2"}`}>
            {banner.title}
          </p>
        ) : null}
        {isCenter && banner.subtitle ? (
          <p className="mt-1 max-w-[260px] text-[11px] font-medium text-white/85 sm:text-xs">{banner.subtitle}</p>
        ) : null}
        {isCenter && banner.buttonText ? (
          <span className="mt-3 inline-flex items-center rounded-full bg-white px-5 py-1.5 text-xs font-bold text-primary shadow-sm">
            {banner.buttonText}
          </span>
        ) : null}
      </div>
    </div>
  );

  if (isCenter && banner.linkUrl) {
    const href = banner.linkUrl.startsWith("/") ? banner.linkUrl : banner.linkUrl;
    if (href.startsWith("http")) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="block">
          {inner}
        </a>
      );
    }
    return (
      <Link href={href} className="block">
        {inner}
      </Link>
    );
  }

  return inner;
}

export default function HomeBannerCarousel({ banners = [], className = "" }) {
  const [index, setIndex] = useState(0);
  const count = banners.length;

  const go = useCallback(
    (dir) => {
      if (count < 2) return;
      setIndex((i) => (i + dir + count) % count);
    },
    [count]
  );

  useEffect(() => {
    if (count < 2) return undefined;
    const timer = setInterval(() => go(1), 5500);
    return () => clearInterval(timer);
  }, [count, go]);

  useEffect(() => {
    if (index >= count && count > 0) setIndex(0);
  }, [count, index]);

  if (!count) return null;

  const current = banners[index];
  const prev = count > 1 ? banners[(index - 1 + count) % count] : null;
  const next = count > 1 ? banners[(index + 1) % count] : null;

  return (
    <section className={`relative ${className}`} aria-label="Promotions">
      <div className="relative flex items-center justify-center py-1">
        {count > 1 ? (
          <button
            type="button"
            onClick={() => go(-1)}
            className="absolute left-0 z-20 flex size-9 items-center justify-center rounded-full border border-zinc-200/80 bg-white/95 text-zinc-600 shadow-md backdrop-blur-sm transition hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-300 sm:left-1"
            aria-label="Previous banner"
          >
            <ChevronLeft className="size-5" />
          </button>
        ) : null}

        <div className="flex items-center justify-center gap-2 sm:gap-3 px-10 sm:px-12">
          {count > 1 && prev ? (
            <div className="hidden sm:block">
              <BannerSlide banner={prev} variant="side" onClick={() => setIndex((index - 1 + count) % count)} />
            </div>
          ) : null}
          <BannerSlide banner={current} variant="center" />
          {count > 1 && next ? (
            <div className="hidden sm:block">
              <BannerSlide banner={next} variant="side" onClick={() => setIndex((index + 1) % count)} />
            </div>
          ) : null}
        </div>

        {count > 1 ? (
          <button
            type="button"
            onClick={() => go(1)}
            className="absolute right-0 z-20 flex size-9 items-center justify-center rounded-full border border-zinc-200/80 bg-white/95 text-zinc-600 shadow-md backdrop-blur-sm transition hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-300 sm:right-1"
            aria-label="Next banner"
          >
            <ChevronRight className="size-5" />
          </button>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="mt-3 flex items-center justify-center gap-1.5">
          {banners.map((b, i) => (
            <button
              key={b.id ?? i}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Go to banner ${i + 1}`}
              className={`h-1.5 rounded-full transition-all ${
                i === index ? "w-5 bg-primary" : "w-1.5 bg-zinc-300 dark:bg-zinc-600"
              }`}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
