"use client";

import Link from "next/link";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";

export default function MonoFooter({ footer }) {
  const displayName = useAppDisplayName();

  return (
    <footer id="contact" className="border-t border-[#E5E5E5] bg-white px-4 py-16 md:px-6 md:py-20">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link href="/" className="mb-4 flex items-center gap-2">
              <AppLogo className="size-5" />
              <span className="text-base font-semibold text-[#0A0A0A]">{displayName}</span>
            </Link>
            <p className="mb-6 max-w-sm text-sm text-[#737373]">
              {footer?.tagline || `${displayName} — algo trading and multi-market, simplified.`}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="rounded-full bg-[#0A0A0A] px-5 py-2.5 text-sm font-medium text-white"
              >
                Create account
              </Link>
              <Link
                href="/login"
                className="rounded-full border border-[#E5E5E5] px-5 py-2.5 text-sm font-medium text-[#0A0A0A]"
              >
                Log in
              </Link>
            </div>
          </div>

          <div>
            <h4 className="mb-4 text-xs font-medium tracking-[0.2em] text-[#0A0A0A] uppercase">
              Platform
            </h4>
            <ul className="space-y-3 text-sm text-[#737373]">
              <li><Link href="/signup" className="hover:text-[#0A0A0A]">Sign up</Link></li>
              <li><Link href="/login" className="hover:text-[#0A0A0A]">Login</Link></li>
              <li><a href="#markets" className="hover:text-[#0A0A0A]">Markets</a></li>
              <li><a href="#faq" className="hover:text-[#0A0A0A]">FAQ</a></li>
            </ul>
          </div>

          <div>
            <h4 className="mb-4 text-xs font-medium tracking-[0.2em] text-[#0A0A0A] uppercase">
              Legal
            </h4>
            <ul className="space-y-3 text-sm text-[#737373]">
              <li><a href="#philosophy" className="hover:text-[#0A0A0A]">About</a></li>
              <li><a href="#features" className="hover:text-[#0A0A0A]">Features</a></li>
              <li><Link href="/terms-and-conditions" className="hover:text-[#0A0A0A]">Terms</Link></li>
              <li><Link href="/privacy-policy" className="hover:text-[#0A0A0A]">Privacy</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 border-t border-[#E5E5E5] pt-8 text-xs text-[#737373]">
          © {new Date().getFullYear()} {displayName}. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
