"use client";

import { useRef } from "react";
import Link from "next/link";
import { motion, useInView } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";

export default function IsoCta({ cta }) {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section ref={ref} className="py-24 lg:py-32">
      <div className="iso-container">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={isInView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.7 }}
          className="iso-bg-fg relative overflow-hidden rounded-3xl p-12 lg:p-20"
        >
          <div className="absolute top-0 right-0 size-96 -translate-y-1/2 translate-x-1/2 rounded-full iso-bg-teal opacity-20 blur-3xl" />
          <div className="absolute bottom-0 left-0 size-96 translate-y-1/2 -translate-x-1/2 rounded-full iso-bg-coral opacity-20 blur-3xl" />

          <div className="relative z-10 mx-auto max-w-3xl text-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={isInView ? { opacity: 1, scale: 1 } : {}}
              transition={{ delay: 0.2 }}
              className="iso-bg-teal-20 iso-text-teal mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium"
            >
              <Sparkles className="size-4" />
              Open your account today
            </motion.div>

            <h2 className="iso-display mb-6 text-3xl font-bold text-balance text-[hsl(210_20%_98%)] md:text-4xl lg:text-5xl">
              {cta?.title || "Ready to deploy your first bot?"}
            </h2>
            <p className="mb-10 text-lg leading-relaxed text-[hsl(210_20%_98%/0.7)]">
              {cta?.subtitle || "Join thousands of traders running algo bots and live markets on one platform."}
            </p>

            <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Link href="/signup" className="iso-btn-teal group inline-flex items-center gap-2 rounded-xl px-8 py-4 text-sm font-semibold">
                {cta?.primaryLabel || "Get started free"}
                <ArrowRight className="size-4 transition group-hover:translate-x-1" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center rounded-xl border border-[hsl(210_20%_98%/0.2)] px-8 py-4 text-sm font-semibold text-[hsl(210_20%_98%)] transition hover:bg-[hsl(210_20%_98%/0.1)]"
              >
                {cta?.secondaryLabel || "Sign in"}
              </Link>
            </div>

            <p className="mt-8 text-xs text-[hsl(210_20%_98%/0.5)]">
              No credit card required · KYC support · Cancel anytime
            </p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
