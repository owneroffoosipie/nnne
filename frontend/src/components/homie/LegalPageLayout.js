"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

export default function LegalPageLayout({ title, intro, children }) {
  const name = useAppDisplayName();

  return (
    <div className="min-h-screen bg-[#050508] text-zinc-300">
      <header className="border-b border-white/[0.06] px-6 py-5">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 text-white">
            <AppLogo className="size-6" />
            <span className="font-semibold">{name}</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-zinc-400 transition hover:text-white"
          >
            <ArrowLeft className="size-4" />
            Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12 md:py-16">
        <h1 className="font-serif mb-6 text-3xl font-medium text-white md:text-4xl">{title}</h1>
        {intro ? <p className="legal-intro mb-10 text-sm leading-relaxed text-zinc-400 md:text-base">{intro}</p> : null}
        <div className="legal-prose space-y-8 text-sm leading-relaxed text-zinc-400 md:text-base">{children}</div>
      </main>

      <footer className="border-t border-white/[0.06] px-6 py-8 text-center text-xs text-zinc-600">
        © {new Date().getFullYear()} {name}. All rights reserved.
      </footer>
    </div>
  );
}
