"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X, ArrowRight } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

function scrollToId(e, targetId, onDone) {
  e.preventDefault();
  const el = document.getElementById(targetId);
  if (el) {
    const offset = el.getBoundingClientRect().top + window.scrollY - 100;
    window.scrollTo({ top: offset, behavior: "smooth" });
    onDone?.();
  }
}

export default function HomieHeader() {
  const [isOpen, setIsOpen] = useState(false);
  const app_name = useAppDisplayName();

  const nav = [
    { id: "how-it-works", label: "Mission" },
    { id: "features", label: "Features" },
    { id: "markets", label: "Markets" },
    { id: "testimonials", label: "Reviews" },
    { id: "faq", label: "FAQ" },
  ];

  const legalLinks = [
    { href: "/terms-and-conditions", label: "Terms" },
    { href: "/privacy-policy", label: "Privacy" },
  ];

  return (
    <header className="fixed top-0 right-0 left-0 z-50 px-4 pt-4">
      <div className="mx-auto max-w-7xl rounded-2xl border border-white/10 bg-black/40 px-5 py-3 shadow-[0_8px_30px_rgb(0,0,0,0.4)] backdrop-blur-xl sm:px-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="flex items-center gap-2"
          >
            <AppLogo className="size-6" />
            <span className="text-lg font-semibold tracking-tight text-white">{app_name}</span>
          </Link>

          <nav className="hidden items-center gap-6 lg:gap-8 md:flex">
            {nav.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToId(e, item.id)}
                className="cursor-pointer text-sm text-zinc-400 transition-colors hover:text-white"
              >
                {item.label}
              </a>
            ))}
            {legalLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm text-zinc-400 transition-colors hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <Link href="/login" className="text-sm font-medium text-zinc-400 transition hover:text-white">
              Login
            </Link>
            <Link
              href="/signup"
              className="rb-shine-btn group relative flex items-center gap-0 overflow-hidden rounded-full bg-primary py-1 pl-5 pr-1 text-white shadow-md shadow-primary/25 transition hover:brightness-110"
            >
              <span className="relative z-10 pr-3 text-sm font-medium">Get started</span>
              <span className="relative z-10 flex size-8 items-center justify-center rounded-full bg-white/20">
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </div>

          <button
            type="button"
            aria-label={isOpen ? "Close menu" : "Open menu"}
            className="text-white md:hidden"
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {isOpen && (
          <nav className="mt-6 flex flex-col gap-4 border-t border-white/10 pt-6 pb-2 md:hidden">
            {nav.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToId(e, item.id, () => setIsOpen(false))}
                className="text-zinc-300 hover:text-white"
              >
                {item.label}
              </a>
            ))}
            {legalLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsOpen(false)}
                className="text-zinc-300 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 flex flex-col gap-3 border-t border-white/10 pt-4">
              <Link href="/login" className="font-medium text-white">
                Login
              </Link>
              <Link
                href="/signup"
                className="inline-flex w-fit rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-white shadow-md shadow-primary/25"
              >
                Get started
              </Link>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
