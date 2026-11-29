"use client";

import Link from "next/link";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

export default function PrismFooter({ footer }) {
  const name = useAppDisplayName();

  return (
    <footer id="contact" className="relative z-10 border-t border-white/6 px-4 py-14 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link href="/" className="mb-4 flex items-center gap-2">
              <AppLogo className="size-6" />
              <span className="prism-display font-bold text-white">{name}</span>
            </Link>
            <p className="mb-6 max-w-sm text-sm text-slate-500">
              {footer?.tagline || `${name} — algo trading and multi-market, simplified.`}
            </p>
            <div className="flex gap-3">
              <Link href="/signup" className="prism-btn-shimmer rounded-xl px-5 py-2.5 text-sm font-semibold text-white">
                Sign up
              </Link>
              <Link
                href="/login"
                className="rounded-xl border border-white/10 px-5 py-2.5 text-sm font-medium text-slate-300 hover:text-white"
              >
                Log in
              </Link>
            </div>
          </div>

          <div>
            <h4 className="mb-4 text-xs font-semibold tracking-[0.2em] text-slate-400 uppercase">Platform</h4>
            <ul className="space-y-2.5 text-sm text-slate-500">
              <li><a href="#markets" className="hover:text-cyan-400">Markets</a></li>
              <li><a href="#features" className="hover:text-cyan-400">Features</a></li>
              <li><a href="#faq" className="hover:text-cyan-400">FAQ</a></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-4 text-xs font-semibold tracking-[0.2em] text-slate-400 uppercase">Legal</h4>
            <ul className="space-y-2.5 text-sm text-slate-500">
              <li><Link href="/terms-and-conditions" className="hover:text-cyan-400">Terms</Link></li>
              <li><Link href="/privacy-policy" className="hover:text-cyan-400">Privacy</Link></li>
            </ul>
          </div>
        </div>

        <p className="mt-12 border-t border-white/6 pt-8 text-xs text-slate-600">
          © {new Date().getFullYear()} {name}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
