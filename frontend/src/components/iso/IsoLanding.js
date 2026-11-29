"use client";

import { useLayoutEffect } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { useLandingContent } from "@/hooks/useLandingContent";
import { syncBrowserChrome } from "@/lib/browserChrome";
import DynamicAppTitle from "@/components/DynamicAppTitle";
import IsoNav from "./IsoNav";
import IsoHero from "./IsoHero";
import IsoStats from "./IsoStats";
import LandingHelpChat from "@/components/homie/LandingHelpChat";
import "./iso.css";

const IsoFeatures = dynamic(() => import("./IsoFeatures"), { ssr: true });
const IsoMarkets = dynamic(() => import("./IsoMarkets"), { ssr: true });
const IsoTestimonials = dynamic(() => import("./IsoTestimonials"), { ssr: true });
const IsoCta = dynamic(() => import("./IsoCta"), { ssr: true });
const IsoFaq = dynamic(() => import("./IsoFaq"), { ssr: true });
const IsoFooter = dynamic(() => import("./IsoFooter"), { ssr: true });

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

export default function IsoLanding() {
  useForceLandingLight();
  const { content, loading } = useLandingContent();

  if (loading || !content) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[hsl(210_20%_98%)]">
        <Loader2 className="size-8 animate-spin iso-text-teal" />
      </div>
    );
  }

  return (
    <main className="iso-root relative">
      <DynamicAppTitle />
      <IsoNav />
      <IsoHero hero={content.hero} stats={content.stats} />
      <IsoStats stats={content.stats} />
      <IsoFeatures services={content.services} features={content.features} />
      <IsoMarkets markets={content.markets} />
      <IsoTestimonials testimonials={content.testimonials} />
      <IsoCta cta={content.cta} />
      <IsoFaq faqMeta={content.faq} />
      <IsoFooter footer={content.footer} />
      <LandingHelpChat />
    </main>
  );
}
