"use client";

import { useLayoutEffect } from "react";
import dynamic from "next/dynamic";
import { Inter } from "next/font/google";
import { Loader2 } from "lucide-react";
import { useLandingContent } from "@/hooks/useLandingContent";
import { syncBrowserChrome } from "@/lib/browserChrome";
import { getImageUrl } from "@/lib/imageUrl";
import MonoHeader from "./MonoHeader";
import MonoHeroSection from "./MonoHeroSection";
import MonoPhilosophySection from "./MonoPhilosophySection";
import MonoStatsSection from "./MonoStatsSection";
import MonoServicesSection, { MonoMarketsSection } from "./MonoMarketsSection";
import LandingHelpChat from "@/components/homie/LandingHelpChat";

const MonoFeaturesSection = dynamic(() => import("./MonoFeaturesSection"), { ssr: true });
const MonoTestimonialsSection = dynamic(() => import("./MonoTestimonialsSection"), { ssr: true });
const MonoCtaSection = dynamic(() => import("./MonoCtaSection"), { ssr: true });
const MonoFaqSection = dynamic(() => import("./MonoFaqSection"), { ssr: true });
const MonoFooter = dynamic(() => import("./MonoFooter"), { ssr: true });

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-mono-landing",
  weight: ["400", "500", "600", "700"],
});

/** Mono landing uses a light editorial theme — restore user theme when leaving. */
function useForceLandingLight() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-force-landing-light", "1");
    root.classList.remove("dark");
    root.setAttribute("data-theme", "light");
    syncBrowserChrome("light");

    return () => {
      root.removeAttribute("data-force-landing-light");
      try {
        if (localStorage.getItem("app-theme") === "dark") {
          root.classList.add("dark");
          root.setAttribute("data-theme", "dark");
          syncBrowserChrome("dark");
        } else {
          syncBrowserChrome("light");
        }
      } catch {
        syncBrowserChrome("light");
      }
    };
  }, []);
}

export default function MonoLanding() {
  useForceLandingLight();
  const { content, loading } = useLandingContent();

  if (loading || !content) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="size-8 animate-spin text-[#737373]" />
      </div>
    );
  }

  const marketImages = (content.markets?.items || [])
    .map((item) => getImageUrl(item.imageUrl))
    .filter(Boolean);

  return (
    <main className={`mono-landing min-h-screen bg-white font-sans ${inter.variable}`}>
      <MonoHeader />
      <MonoHeroSection hero={content.hero} marketImages={marketImages} />
      <MonoStatsSection stats={content.stats} />
      <MonoPhilosophySection mission={content.mission} />
      <MonoServicesSection services={content.services} />
      <MonoMarketsSection markets={content.markets} />
      <MonoFeaturesSection features={content.features} />
      <MonoTestimonialsSection testimonials={content.testimonials} />
      <MonoCtaSection cta={content.cta} />
      <MonoFaqSection faqMeta={content.faq} />
      <MonoFooter footer={content.footer} />
      <LandingHelpChat />
    </main>
  );
}
