"use client";

import { useLayoutEffect, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { useLandingContent } from "@/hooks/useLandingContent";
import { syncBrowserChrome } from "@/lib/browserChrome";
import PrismBackground from "./PrismBackground";
import PrismNav from "./PrismNav";
import PrismTicker from "./PrismTicker";
import PrismHero from "./PrismHero";
import PrismPlatform from "./PrismPlatform";
import LandingHelpChat from "@/components/homie/LandingHelpChat";
import "./prism.css";

const PrismMarkets = dynamic(() => import("./PrismMarkets"), { ssr: true });
const PrismFeatures = dynamic(() => import("./PrismFeatures"), { ssr: true });
const PrismTestimonials = dynamic(() => import("./PrismTestimonials"), { ssr: true });
const PrismCta = dynamic(() => import("./PrismCta"), { ssr: true });
const PrismFaq = dynamic(() => import("./PrismFaq"), { ssr: true });
const PrismFooter = dynamic(() => import("./PrismFooter"), { ssr: true });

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

function ScrollProgress() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? window.scrollY / max : 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      className="prism-scroll-progress"
      style={{ width: `${progress * 100}%` }}
      aria-hidden
    />
  );
}

export default function PrismLanding() {
  useForceLandingDark();
  const { content, loading } = useLandingContent();

  if (loading || !content) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#030712]">
        <Loader2 className="size-8 animate-spin text-cyan-500/60" />
      </div>
    );
  }

  return (
    <main className="prism-root prism-noise relative min-h-screen">
      <ScrollProgress />
      <PrismBackground />
      <div className="relative z-10">
        <PrismNav />
        <PrismTicker />
        <PrismHero hero={content.hero} />
        <div className="prism-divider mx-auto max-w-6xl px-4" />
        <PrismPlatform
          mission={content.mission}
          stats={content.stats}
          services={content.services}
        />
        <PrismMarkets markets={content.markets} />
        <PrismFeatures features={content.features} />
        <PrismTestimonials testimonials={content.testimonials} />
        <PrismCta cta={content.cta} />
        <PrismFaq faqMeta={content.faq} />
        <PrismFooter footer={content.footer} />
      </div>
      <LandingHelpChat />
    </main>
  );
}
