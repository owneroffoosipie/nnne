"use client";

import Link from "next/link";
import { Github, Twitter, Linkedin, Youtube } from "lucide-react";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

export default function IsoFooter({ footer }) {
  const name = useAppDisplayName();

  return (
    <footer className="iso-bg-fg py-16 text-[hsl(210_20%_98%)]">
      <div className="iso-container">
        <div className="grid gap-10 md:grid-cols-5">
          <div className="md:col-span-2">
            <div className="mb-4 flex items-center gap-2.5">
              <AppLogo size="md" className="size-8" />
              <span className="iso-display text-lg font-bold">{name}</span>
            </div>
            <p className="mb-6 max-w-sm text-sm text-[hsl(210_20%_98%/0.6)]">
              {footer?.tagline || `${name} — algo trading and multi-market, simplified.`}
            </p>
            <div className="flex gap-3">
              {[Github, Twitter, Linkedin, Youtube].map((Icon, i) => (
                <a key={i} href="#" className="flex size-9 items-center justify-center rounded-lg bg-[hsl(210_20%_98%/0.08)] text-[hsl(210_20%_98%/0.6)] transition hover:bg-[hsl(210_20%_98%/0.15)] hover:text-white">
                  <Icon className="size-4" />
                </a>
              ))}
            </div>
          </div>

          {[
            { title: "Platform", links: [{ l: "Markets", h: "#markets" }, { l: "Features", h: "#features" }, { l: "FAQ", h: "#faq" }] },
            { title: "Account", links: [{ l: "Sign up", h: "/signup" }, { l: "Log in", h: "/login" }] },
            { title: "Legal", links: [{ l: "Terms", h: "/terms-and-conditions" }, { l: "Privacy", h: "/privacy-policy" }] },
          ].map((col) => (
            <div key={col.title}>
              <h4 className="mb-4 text-xs font-semibold tracking-widest uppercase text-[hsl(210_20%_98%/0.4)]">{col.title}</h4>
              <ul className="space-y-2.5 text-sm text-[hsl(210_20%_98%/0.6)]">
                {col.links.map((link) => (
                  <li key={link.l}>
                    {link.h.startsWith("/") ? (
                      <Link href={link.h} className="hover:text-white">{link.l}</Link>
                    ) : (
                      <a href={link.h} className="hover:text-white">{link.l}</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-[hsl(210_20%_98%/0.1)] pt-8 text-xs text-[hsl(210_20%_98%/0.4)] sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} {name}. All rights reserved.</p>
          <div className="flex gap-4">
            <Link href="/terms-and-conditions" className="hover:text-white">Terms</Link>
            <Link href="/privacy-policy" className="hover:text-white">Privacy</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
