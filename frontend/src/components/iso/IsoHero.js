"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { ArrowRight, Play } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";

const IsoGlobe = dynamic(() => import("./IsoGlobe"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[360px] items-center justify-center">
      <div className="size-16 animate-pulse rounded-full iso-bg-teal-10" />
    </div>
  ),
});

export default function IsoHero({ hero }) {
  const name = useAppDisplayName();

  return (
    <section className="relative flex min-h-screen items-center overflow-hidden">
      <div className="iso-dotted-hero absolute inset-0" />

      <div className="iso-container relative z-10">
        <div className="grid min-h-screen items-center gap-12 py-20 lg:grid-cols-2 lg:gap-10 xl:gap-16">
          {/* Left — copy */}
          <div className="relative z-10 space-y-8">
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
              <span className="iso-bg-teal-10 iso-text-teal iso-border-teal-20 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full iso-bg-teal opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full iso-bg-teal" />
                </span>
                {hero?.eyebrow || "Algo trading platform"}
              </span>
            </motion.div>

            <motion.h1
              className="iso-display text-4xl leading-[1.1] font-bold text-balance md:text-5xl lg:text-[3.25rem] xl:text-6xl"
              style={{ letterSpacing: "-0.05em" }}
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.1 }}
            >
              Trade every market with{" "}
              <span className="relative inline-block">
                <span className="iso-gradient-teal relative z-10">algo bots</span>
                <motion.span
                  className="absolute bottom-1 left-0 -z-0 h-3 w-full rounded-sm bg-gradient-to-r from-[hsl(174_62%_56%/0.2)] to-[hsl(187_85%_55%/0.2)]"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.5, delay: 0.8 }}
                  style={{ transformOrigin: "left" }}
                />
              </span>
            </motion.h1>

            <motion.p
              className="iso-text-muted max-w-xl text-lg leading-relaxed md:text-xl"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
            >
              {hero?.subheadline ||
                "Automated algo bots plus NSE, MCX, crypto, forex, indices, and US stocks — one wallet, live ticks, and smart orders."}
            </motion.p>

            <motion.div
              className="flex flex-col gap-4 sm:flex-row"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
            >
              <Link href="/signup" className="iso-btn-dark group inline-flex items-center justify-center gap-2 rounded-xl px-8 py-3.5 text-sm font-semibold">
                Start trading
                <ArrowRight className="size-4 transition group-hover:translate-x-1" />
              </Link>
              <Link href="/login" className="iso-btn-outline group inline-flex items-center justify-center gap-2 rounded-xl px-8 py-3.5 text-sm font-semibold">
                <Play className="size-4" />
                View demo
              </Link>
            </motion.div>

            <motion.div
              className="flex items-center gap-6 pt-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.5 }}
            >
              <div className="flex -space-x-2">
                {["iso-bg-coral", "iso-bg-teal", "iso-bg-gold", "iso-bg-fg"].map((c, i) => (
                  <motion.div
                    key={i}
                    className={`flex size-8 items-center justify-center rounded-full border-2 border-[hsl(210_20%_98%)] text-xs font-medium text-white shadow-sm ${c}`}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.6 + i * 0.1, type: "spring" }}
                  >
                    {String.fromCharCode(65 + i)}
                  </motion.div>
                ))}
              </div>
              <p className="iso-text-muted text-sm">
                <span className="font-semibold text-[hsl(220_26%_14%)]">50K+</span> active traders on <span className="font-medium text-[hsl(220_26%_14%)]">{name}</span>
              </p>
            </motion.div>
          </div>

          {/* Right — 3D globe with floating items */}
          <motion.div
            className="relative flex items-center justify-center lg:justify-end"
            initial={{ opacity: 0, scale: 0.88, x: 40 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            transition={{ duration: 1, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="iso-hero-visual">
              <IsoGlobe className="h-full w-full" />
            </div>
          </motion.div>
        </div>
      </div>

      <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-32 bg-gradient-to-t from-[hsl(210_20%_98%)] to-transparent" />
    </section>
  );
}
