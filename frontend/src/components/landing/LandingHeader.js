"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useScroll, useMotionValueEvent } from "framer-motion";
import { Menu, X, ArrowRight } from "lucide-react";
import { AppBrand } from "@/components/AppLogo";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "#markets", label: "Markets" },
  { href: "#partner", label: "Partner", badge: "NEW" },
  { href: "#how", label: "How it works" },
  { href: "#faq", label: "FAQ" },
];

export default function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (y) => {
    setScrolled(y > 24);
  });

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  return (
    <>
      <motion.header
        initial={{ y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
          scrolled
            ? "border-b border-zinc-200/80 bg-white/90 shadow-[0_8px_30px_rgba(0,0,0,0.06)] backdrop-blur-xl"
            : "border-b border-transparent bg-white/60 backdrop-blur-md"
        }`}
      >
        <div className="container mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/" className="shrink-0">
            <AppBrand size="md" />
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map(({ href, label, badge }) => (
              <a
                key={href}
                href={href}
                className="group relative flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-900"
              >
                {label}
                {badge && (
                  <span className="rounded-full bg-orange-500 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                    {badge}
                  </span>
                )}
                <span className="absolute bottom-1 left-3.5 h-0.5 w-0 rounded-full bg-orange-500 transition-all duration-300 group-hover:w-[calc(100%-1.75rem)]" />
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <Button variant="ghost" size="sm" className="text-zinc-600 hover:text-zinc-900" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button
              size="sm"
              className="gap-1.5 bg-zinc-900 text-white shadow-md hover:bg-zinc-800"
              asChild
            >
              <Link href="/signup">
                Register
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </div>

          <button
            type="button"
            aria-label="Menu"
            onClick={() => setMobileOpen((o) => !o)}
            className="flex size-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700 md:hidden"
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </motion.header>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm md:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <motion.nav
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-0 flex h-full w-[min(100%,320px)] flex-col gap-1 border-l border-zinc-200 bg-white p-6 pt-20 shadow-2xl"
            >
              {NAV.map(({ href, label, badge }, i) => (
                <motion.a
                  key={href}
                  href={href}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-4 py-3 text-base font-semibold text-zinc-800 hover:bg-orange-50"
                >
                  {label}
                  {badge && (
                    <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-bold text-white">{badge}</span>
                  )}
                </motion.a>
              ))}
              <div className="mt-auto space-y-2 border-t border-zinc-100 pt-6">
                <Button variant="outline" className="w-full" asChild>
                  <Link href="/login" onClick={() => setMobileOpen(false)}>Log in</Link>
                </Button>
                <Button className="w-full bg-orange-500 hover:bg-orange-600" asChild>
                  <Link href="/signup" onClick={() => setMobileOpen(false)}>Register Now</Link>
                </Button>
              </div>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
