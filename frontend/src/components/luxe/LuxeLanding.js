"use client";

import { useLayoutEffect, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { useLandingContent } from "@/hooks/useLandingContent";
import { syncBrowserChrome } from "@/lib/browserChrome";
import LuxeNav from "./LuxeNav";
import LuxeTicker from "./LuxeTicker";
import LuxeHero from "./LuxeHero";
import LuxePlatform from "./LuxePlatform";
import LandingHelpChat from "@/components/homie/LandingHelpChat";
import "./luxe.css";

const LuxeMarkets = dynamic(() => import("./LuxeMarkets"), { ssr: true });
const LuxeFeatures = dynamic(() => import("./LuxeFeatures"), { ssr: true });
const LuxeTestimonials = dynamic(() => import("./LuxeTestimonials"), { ssr: true });
const LuxeCta = dynamic(() => import("./LuxeCta"), { ssr: true });
const LuxeFaq = dynamic(() => import("./LuxeFaq"), { ssr: true });
const LuxeFooter = dynamic(() => import("./LuxeFooter"), { ssr: true });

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

function ScrollLine() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const fn = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setP(max > 0 ? window.scrollY / max : 0);
    };
    window.addEventListener("scroll", fn, { passive: true });
    fn();
    return () => window.removeEventListener("scroll", fn);
  }, []);
  return <div className="luxe-scroll-line" style={{ width: `${p * 100}%` }} aria-hidden />;
}

export default function LuxeLanding() {
  useForceLandingLight();
  const { content, loading } = useLandingContent();

  if (loading || !content) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50">
        <Loader2 className="size-8 animate-spin text-blue-600/60" />
      </div>
    );
  }

  return (
    <main className="luxe-root relative min-h-screen">
      <div className="luxe-mesh-bg" aria-hidden />
      <ScrollLine />
      <div className="relative z-10">
        <LuxeNav />
        <LuxeTicker />
        <LuxeHero hero={content.hero} />
        <LuxePlatform mission={content.mission} stats={content.stats} services={content.services} />
        <LuxeMarkets markets={content.markets} />
        <LuxeFeatures features={content.features} />
        <LuxeTestimonials testimonials={content.testimonials} />
        <LuxeCta cta={content.cta} />
        <LuxeFaq faqMeta={content.faq} />
        <LuxeFooter footer={content.footer} />
      </div>
      <LandingHelpChat />
    </main>
  );
}
