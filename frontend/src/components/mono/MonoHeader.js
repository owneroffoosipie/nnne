"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

function scrollToId(e, targetId, onDone) {
  e.preventDefault();
  const el = document.getElementById(targetId);
  if (el) {
    const offset = el.getBoundingClientRect().top + window.scrollY - 88;
    window.scrollTo({ top: offset, behavior: "smooth" });
    onDone?.();
  }
}

const NAV = [
  { id: "philosophy", label: "Platform" },
  { id: "markets", label: "Markets" },
  { id: "features", label: "Features" },
  { id: "faq", label: "FAQ" },
];

export default function MonoHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const app_name = useAppDisplayName();

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 50);
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`fixed top-4 left-1/2 z-50 w-[90%] max-w-3xl -translate-x-1/2 transition-all duration-300 ${
        isScrolled ? "rounded-full bg-white/80 backdrop-blur-md" : "bg-transparent"
      }`}
      style={{
        boxShadow: isScrolled
          ? "rgba(14, 63, 126, 0.04) 0px 0px 0px 1px, rgba(42, 51, 69, 0.04) 0px 1px 1px -0.5px, rgba(42, 51, 70, 0.04) 0px 3px 3px -1.5px, rgba(42, 51, 70, 0.04) 0px 6px 6px -3px, rgba(14, 63, 126, 0.04) 0px 12px 12px -6px, rgba(14, 63, 126, 0.04) 0px 24px 24px -12px"
          : "none",
      }}
    >
      <div className="flex items-center justify-between px-2 py-2 pl-5">
        <Link
          href="/"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="flex items-center gap-2 text-lg font-medium tracking-tight text-[#0A0A0A]"
        >
          <AppLogo className="size-5" />
          <span>{app_name}</span>
        </Link>

        <nav className="hidden items-center gap-10 md:flex">
          {NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => scrollToId(e, item.id)}
              className="text-sm text-[#737373] transition-colors hover:text-[#0A0A0A]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-4 md:flex">
          <Link href="/login" className="text-sm text-[#737373] transition hover:text-[#0A0A0A]">
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-[#0A0A0A] px-4 py-2 text-sm font-medium text-white transition hover:opacity-80"
          >
            Get started
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          className="text-[#0A0A0A] md:hidden"
          aria-label={isMenuOpen ? "Close menu" : "Open menu"}
        >
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {isMenuOpen && (
        <div className="rounded-b-2xl border-t border-[#E5E5E5] bg-white px-6 py-8 md:hidden">
          <nav className="flex flex-col gap-6">
            {NAV.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="text-lg text-[#0A0A0A]"
                onClick={(e) => scrollToId(e, item.id, () => setIsMenuOpen(false))}
              >
                {item.label}
              </a>
            ))}
            <Link href="/login" className="text-lg text-[#0A0A0A]" onClick={() => setIsMenuOpen(false)}>
              Log in
            </Link>
            <Link
              href="/signup"
              className="mt-2 rounded-full bg-[#0A0A0A] px-5 py-3 text-center text-sm font-medium text-white"
              onClick={() => setIsMenuOpen(false)}
            >
              Get started
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
