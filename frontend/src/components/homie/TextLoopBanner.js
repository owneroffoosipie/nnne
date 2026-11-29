"use client";

import CurvedLoop from "./reactbits/CurvedLoop";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { useInView } from "@/hooks/useInView";

const MARKETS = ["NSE", "MCX", "CRYPTO", "FOREX", "US STOCKS", "INDICES", "COMMODITIES", "F&O"];

export default function TextLoopBanner() {
  const displayName = useAppDisplayName();
  const { ref, inView } = useInView({ rootMargin: "100px" });
  const name = displayName.toUpperCase();
  const marqueeText = [name, ...MARKETS].join(" ✦ ") + " ✦ ";

  return (
    <section ref={ref} className="relative overflow-hidden border-y border-white/[0.06] bg-[#050508]">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#050508] to-transparent sm:w-20" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#050508] to-transparent sm:w-20" />
      <CurvedLoop
        marqueeText={marqueeText}
        speed={0.9}
        curveAmount={100}
        direction="left"
        interactive={inView}
        paused={!inView}
        className="curved-loop-text"
        jacketClassName="curved-loop-jacket--banner"
      />
    </section>
  );
}
