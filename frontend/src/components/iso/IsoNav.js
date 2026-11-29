"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

const NAV = [
  { id: "features", label: "Features" },
  { id: "markets", label: "Markets" },
  { id: "testimonials", label: "Reviews" },
  { id: "faq", label: "FAQ" },
];

function scrollTo(e, id, cb) {
  e.preventDefault();
  const el = document.getElementById(id);
  if (el) {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 88, behavior: "smooth" });
    cb?.();
  }
}

export default function IsoNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const displayName = useAppDisplayName();

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", fn, { passive: true });
    fn();
    return () => window.removeEventListener("scroll", fn);
  }, []);

  return (
    <>
      <motion.header
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.5 }}
        className={`fixed top-0 right-0 left-0 z-50 transition-all duration-300 ${
          scrolled ? "border-b iso-border-default bg-[hsl(210_20%_98%/0.85)] shadow-sm backdrop-blur-lg" : "bg-transparent"
        }`}
      >
        <div className="iso-container">
          <nav className="flex h-16 items-center justify-between lg:h-20">
            <Link href="/" className="flex items-center gap-2.5">
              <AppLogo size="md" className="size-8" />
              <span className="iso-display text-xl font-bold">{displayName}</span>
            </Link>

            <div className="hidden items-center gap-8 lg:flex">
              {NAV.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => scrollTo(e, item.id)}
                  className="iso-text-muted text-sm font-medium transition hover:text-[hsl(220_26%_14%)]"
                >
                  {item.label}
                </a>
              ))}
            </div>

            <div className="hidden items-center gap-3 lg:flex">
              <Link href="/login" className="iso-text-muted px-3 py-2 text-sm font-medium hover:text-[hsl(220_26%_14%)]">
                Sign in
              </Link>
              <Link href="/signup" className="iso-btn-dark rounded-lg px-5 py-2.5 text-sm font-semibold">
                Get started
              </Link>
            </div>

            <button type="button" className="lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
              {open ? <X size={22} /> : <Menu size={22} />}
            </button>
          </nav>
        </div>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-[hsl(210_20%_98%/0.98)] pt-24 backdrop-blur-xl lg:hidden"
          >
            <div className="iso-container flex flex-col gap-6">
              {NAV.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="text-lg font-medium"
                  onClick={(e) => scrollTo(e, item.id, () => setOpen(false))}
                >
                  {item.label}
                </a>
              ))}
              <Link href="/signup" className="iso-btn-dark rounded-xl py-3 text-center font-semibold" onClick={() => setOpen(false)}>
                Get started
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function FloatingStatCard({ position, label, value, subtext, color, delay }) {
  const cardRef = useRef(null);
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const x = useSpring(mouseX, { damping: 30, stiffness: 150 });
  const y = useSpring(mouseY, { damping: 30, stiffness: 150 });
  const cardX = useTransform(x, [-200, 200], [12, -12]);
  const cardY = useTransform(y, [-200, 200], [8, -8]);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      mouseX.set(e.clientX - (rect.left + rect.width / 2));
      mouseY.set(e.clientY - (rect.top + rect.height / 2));
    };
    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [mouseX, mouseY]);

  const posClass = position === "top-left" ? "top-4 left-0 sm:top-8 sm:left-2" : "bottom-4 right-0 sm:bottom-8 sm:right-2";
  const colorClass = color === "teal" ? "iso-text-teal" : "iso-text-coral";

  return (
    <motion.div
      ref={cardRef}
      className={`iso-stat-card absolute z-20 ${posClass} p-3 sm:p-4`}
      initial={{ opacity: 0, x: position === "top-left" ? -20 : 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.6, type: "spring", stiffness: 100 }}
      style={{ x: cardX, y: cardY }}
    >
      <motion.div
        animate={{ y: [0, -5, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut", delay: position === "top-left" ? 0 : 0.5 }}
      >
        <div className="iso-text-muted mb-0.5 text-[10px] font-medium tracking-wide uppercase sm:text-xs">{label}</div>
        <div className={`text-xl font-bold tracking-tight sm:text-2xl ${colorClass}`}>{value}</div>
        <div className="iso-text-muted text-[10px] sm:text-xs">{subtext}</div>
      </motion.div>
    </motion.div>
  );
}
