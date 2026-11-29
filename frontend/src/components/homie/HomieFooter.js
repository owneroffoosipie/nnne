"use client";

import Link from "next/link";
import { getImageUrl } from "@/lib/imageUrl";
import { useAppDisplayName } from "@/context/AppSettingsContext";
import { AppLogo } from "@/components/AppLogo";
import { BrandWatermark } from "./BrandWatermark";

export default function HomieFooter({ footer }) {
  const displayName = useAppDisplayName();
  const bgImage = getImageUrl(footer?.bgImageUrl);
  const watermark = displayName.replace(/\s+/g, "").toUpperCase();

  return (
    <div className="relative bg-[#050508]">
      <div className="relative h-28 overflow-hidden sm:h-32">
        {bgImage && (
          <img src={bgImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-15" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0a0a0f] to-[#050508]" />
        <div className="absolute inset-0 flex items-center justify-center px-4">
          <BrandWatermark
            tone="white"
            text={watermark}
            className="w-full text-[15vw] leading-none sm:text-[12vw] md:text-[9vw]"
          />
        </div>
      </div>

      <footer id="contact" className="relative z-10 border-t border-white/[0.06] bg-[#050508] px-6 py-14 md:py-16">
        <div className="mx-auto max-w-7xl">
          <div className="mb-12 grid grid-cols-2 gap-8 md:grid-cols-4">
            <div className="col-span-2">
              <Link href="/" className="mb-4 flex items-center gap-2">
                <AppLogo className="size-5" />
                <span className="text-base font-semibold text-white">{displayName}</span>
              </Link>
              <p className="mb-6 max-w-sm text-sm text-zinc-500">
                {footer?.tagline || `${displayName} — algo trading and multi-market, simplified.`}
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/signup"
                  className="rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-white shadow-md shadow-primary/20"
                >
                  Create account
                </Link>
                <Link
                  href="/login"
                  className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white"
                >
                  Log in
                </Link>
              </div>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-semibold tracking-wider text-white uppercase">Platform</h4>
              <ul className="space-y-3 text-sm text-zinc-500">
                <li>
                  <Link href="/signup" className="hover:text-primary">
                    Sign up
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="hover:text-primary">
                    Login
                  </Link>
                </li>
                <li>
                  <a href="#markets" className="hover:text-primary">
                    Markets
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-primary">
                    FAQ
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="mb-4 text-sm font-semibold tracking-wider text-white uppercase">Product</h4>
              <ul className="space-y-3 text-sm text-zinc-500">
                <li>
                  <a href="#how-it-works" className="hover:text-primary">
                    About
                  </a>
                </li>
                <li>
                  <a href="#features" className="hover:text-primary">
                    Features
                  </a>
                </li>
                <li>
                  <a href="#testimonials" className="hover:text-primary">
                    Reviews
                  </a>
                </li>
                <li>
                  <Link href="/terms-and-conditions" className="hover:text-primary">
                    Terms &amp; Conditions
                  </Link>
                </li>
                <li>
                  <Link href="/privacy-policy" className="hover:text-primary">
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="border-t border-white/[0.06] pt-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-zinc-600">
                © {new Date().getFullYear()} {displayName}. All rights reserved.
              </p>
              <div className="flex gap-4 text-xs text-zinc-600">
                <Link href="/terms-and-conditions" className="hover:text-zinc-400">
                  Terms
                </Link>
                <Link href="/privacy-policy" className="hover:text-zinc-400">
                  Privacy
                </Link>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
