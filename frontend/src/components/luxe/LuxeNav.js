"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

const NAV = [
  { id: "platform", label: "Platform" },
  { id: "markets", label: "Markets" },
  { id: "features", label: "Features" },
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

export default function LuxeNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const app_name = useAppDisplayName();

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", fn, { passive: true });
    fn();
    return () => window.removeEventListener("scroll", fn);
  }, []);

  return (
    <header className="fixed top-0 right-0 left-0 z-50 px-4 pt-5 sm:px-6">
      <nav
        className={`mx-auto flex max-w-6xl items-center justify-between rounded-2xl border px-5 py-3.5 transition-all duration-500 ${
          scrolled
            ? "border-stone-200/80 bg-white/80 shadow-lg shadow-stone-900/5 backdrop-blur-xl"
            : "border-transparent bg-transparent"
        }`}
      >
        <Link href="/" className="flex items-center gap-2.5">
          <AppLogo className="size-7" />
          <span className="luxe-display text-lg font-bold tracking-tight text-stone-900">{app_name}</span>
        </Link>

        <div className="hidden items-center gap-9 md:flex">
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => scrollTo(e, item.id)}
              className="text-sm font-medium text-stone-500 transition hover:text-stone-900"
            >
              {item.label}
            </a>
          ))}
        </div>

        <div className="hidden items-center gap-3 md:flex">
          <Link href="/login" className="px-3 py-2 text-sm font-medium text-stone-600 hover:text-stone-900">
            Log in
          </Link>
          <Link href="/signup" className="luxe-cta flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold">
            Get started <ArrowUpRight className="size-4" />
          </Link>
        </div>

        <button type="button" className="text-stone-900 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </nav>

      {open && (
        <div className="mx-auto mt-2 max-w-6xl rounded-2xl border border-stone-200 luxe-card p-5 md:hidden">
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="block py-3 font-medium text-stone-700"
              onClick={(e) => scrollTo(e, item.id, () => setOpen(false))}
            >
              {item.label}
            </a>
          ))}
          <div className="mt-3 flex flex-col gap-2 border-t border-stone-100 pt-4">
            <Link href="/login" onClick={() => setOpen(false)}>Log in</Link>
            <Link href="/signup" className="luxe-cta rounded-xl py-3 text-center text-sm font-semibold" onClick={() => setOpen(false)}>
              Get started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
