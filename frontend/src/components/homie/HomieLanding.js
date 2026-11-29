"use client";

import { useLayoutEffect } from "react";
import dynamic from "next/dynamic";
import { Playfair_Display } from "next/font/google";
import { Loader2 } from "lucide-react";
import { useLandingContent } from "@/hooks/useLandingContent";
import { syncBrowserChrome } from "@/lib/browserChrome";
import HomieHeader from "./HomieHeader";
import HeroSection from "./HeroSection";
import TextLoopBanner from "./TextLoopBanner";
import StatsSection from "./StatsSection";
import HomieFooter from "./HomieFooter";
import LandingHelpChat from "./LandingHelpChat";

const MissionScrollSection = dynamic(() => import("./MissionScrollSection"), { ssr: true });
const ServicesSection = dynamic(() => import("./ServicesSection"), { ssr: true });
const FeaturesSection = dynamic(() => import("./FeaturesSection"), { ssr: true });
const CtaSection = dynamic(() => import("./CtaSection"), { ssr: true });
const MarketsSection = dynamic(() => import("./MarketsSection"), { ssr: true });
const TestimonialsSection = dynamic(() => import("./TestimonialsSection"), { ssr: true });
const HomieFaqSection = dynamic(() => import("./HomieFaqSection"), { ssr: true });

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-homie-serif",
  weight: ["400", "500", "600", "700"],
});

/** Landing uses immersive dark theme — restore user theme when leaving. */
function useForceLandingDark() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-force-landing-dark", "1");
    root.classList.add("dark");
    root.setAttribute("data-theme", "dark");
    syncBrowserChrome("dark");

    return () => {
      root.removeAttribute("data-force-landing-dark");
      try {
        if (localStorage.getItem("app-theme") === "light") {
          root.classList.remove("dark");
          root.setAttribute("data-theme", "light");
          syncBrowserChrome("light");
        } else {
          syncBrowserChrome("dark");
        }
      } catch {
        syncBrowserChrome("dark");
      }
    };
  }, []);
}

export default function HomieLanding() {
  useForceLandingDark();
  const { content, loading } = useLandingContent();

  if (loading || !content) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050508]">
        <Loader2 className="size-8 animate-spin text-zinc-500" />
      </div>
    );
  }

  return (
    <main className={`homie-landing homie-landing-dark min-h-screen ${playfair.variable}`}>
      <HomieHeader />
      <HeroSection hero={content.hero} />
      <TextLoopBanner />
      <StatsSection stats={content.stats} />
      <MissionScrollSection mission={content.mission} />
      <ServicesSection services={content.services} />
      <FeaturesSection features={content.features} />
      <CtaSection cta={content.cta} />
      <MarketsSection markets={content.markets} />
      <TestimonialsSection testimonials={content.testimonials} />
      <HomieFaqSection faqMeta={content.faq} />
      <HomieFooter footer={content.footer} />
      <LandingHelpChat />
    </main>
  );
}
