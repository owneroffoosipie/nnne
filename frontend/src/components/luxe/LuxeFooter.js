"use client";

import Link from "next/link";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

export default function LuxeFooter({ footer }) {
  const name = useAppDisplayName();

  return (
    <footer id="contact" className="relative z-10 border-t border-stone-200 bg-white px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link href="/" className="mb-4 flex items-center gap-2">
              <AppLogo className="size-6" />
              <span className="luxe-display text-lg font-bold text-stone-900">{name}</span>
            </Link>
            <p className="mb-6 max-w-sm text-sm text-stone-500">
              {footer?.tagline || `${name} — premium multi-market trading.`}
            </p>
            <div className="flex gap-3">
              <Link href="/signup" className="luxe-cta rounded-xl px-5 py-2.5 text-sm font-semibold">
                Sign up
              </Link>
              <Link href="/login" className="rounded-xl border border-stone-200 px-5 py-2.5 text-sm font-medium text-stone-700">
                Log in
              </Link>
            </div>
          </div>
          <div>
            <h4 className="mb-4 text-xs font-semibold tracking-[0.2em] text-stone-400 uppercase">Platform</h4>
            <ul className="space-y-2.5 text-sm text-stone-500">
              <li><a href="#markets" className="hover:text-stone-900">Markets</a></li>
              <li><a href="#features" className="hover:text-stone-900">Features</a></li>
              <li><a href="#faq" className="hover:text-stone-900">FAQ</a></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-4 text-xs font-semibold tracking-[0.2em] text-stone-400 uppercase">Legal</h4>
            <ul className="space-y-2.5 text-sm text-stone-500">
              <li><Link href="/terms-and-conditions" className="hover:text-stone-900">Terms</Link></li>
              <li><Link href="/privacy-policy" className="hover:text-stone-900">Privacy</Link></li>
            </ul>
          </div>
        </div>
        <p className="mt-12 border-t border-stone-100 pt-8 text-xs text-stone-400">
          © {new Date().getFullYear()} {name}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
