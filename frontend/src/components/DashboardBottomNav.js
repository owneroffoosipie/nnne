"use client";

import Link from "next/link";
import { clearStaleSheetScrollLock } from "@/hooks/useSheetScrollLock";
import { useDashboardTab } from "@/context/DashboardTabContext";
import { primaryTabIdFromPathname } from "@/lib/dashboardTabs";
import UserAvatar from "@/components/UserAvatar";

const NAV_MUTED = "#9CA3AF";
const BRAND = "hsl(340 72% 40%)";

function IconWatchlist({ color, active }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 4.75h10A2.25 2.25 0 0 1 19.25 7v13.1L12 16.4l-7.25 3.7V7A2.25 2.25 0 0 1 7 4.75Z"
        stroke={color}
        strokeWidth={active ? 2.2 : 1.7}
        strokeLinejoin="round"
        fill={active ? color : "none"}
        fillOpacity={active ? 0.18 : 0}
      />
      <path d="M9.5 9.5h5M9.5 12.5h5" stroke={color} strokeWidth={active ? 2 : 1.6} strokeLinecap="round" />
    </svg>
  );
}

function IconMarkets({ color, active }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 19.25h16" stroke={color} strokeWidth={active ? 2.1 : 1.7} strokeLinecap="round" />
      <path
        d="M6.5 15.5v-3.75M12 15.5V8.25M17.5 15.5v-6"
        stroke={color}
        strokeWidth={active ? 2.4 : 1.9}
        strokeLinecap="round"
      />
      <circle cx="6.5" cy="10.5" r="1.35" fill={color} />
      <circle cx="12" cy="7" r="1.35" fill={color} />
      <circle cx="17.5" cy="8.25" r="1.35" fill={color} />
      {active ? (
        <path d="M6.5 10.5 12 7l5.5 1.25" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      ) : null}
    </svg>
  );
}

function IconPortfolio({ color, active }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="3.75"
        y="7.25"
        width="16.5"
        height="12"
        rx="2.5"
        stroke={color}
        strokeWidth={active ? 2.1 : 1.7}
        fill={active ? color : "none"}
        fillOpacity={active ? 0.16 : 0}
      />
      <path
        d="M8.5 7.25V6.5A2.5 2.5 0 0 1 11 4h2a2.5 2.5 0 0 1 2.5 2.5v.75"
        stroke={color}
        strokeWidth={active ? 2.1 : 1.7}
        strokeLinecap="round"
      />
      <path d="M3.75 12.5h16.5" stroke={color} strokeWidth={active ? 1.8 : 1.5} strokeLinecap="round" />
    </svg>
  );
}

function IconLedger({ color, active }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="5"
        y="3.75"
        width="14"
        height="16.5"
        rx="2.5"
        stroke={color}
        strokeWidth={active ? 2.1 : 1.7}
        fill={active ? color : "none"}
        fillOpacity={active ? 0.14 : 0}
      />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" stroke={color} strokeWidth={active ? 2 : 1.6} strokeLinecap="round" />
    </svg>
  );
}

const TABS = [
  { label: "Watchlist", href: "/dashboard/watchlist", Icon: IconWatchlist },
  { label: "Markets", href: "/dashboard/live-market", Icon: IconMarkets },
  { label: "Portfolio", href: "/dashboard/portfolio", Icon: IconPortfolio },
  { label: "Orders", href: "/dashboard/ledger", Icon: IconLedger },
  { label: "Account", href: "/dashboard/profile", avatar: true },
];

export function isDashboardNavActive(pathname, href) {
  if (href === "/dashboard/watchlist") {
    return (
      pathname === "/dashboard" ||
      pathname === "/dashboard/watchlist" ||
      pathname?.startsWith("/dashboard/watchlist/")
    );
  }
  if (href === "/dashboard/profile") {
    return pathname === "/dashboard/profile" || pathname?.startsWith("/dashboard/profile/");
  }
  if (href === "/dashboard/wallet") {
    return pathname === "/dashboard/wallet" || pathname?.startsWith("/dashboard/wallet/");
  }
  if (href === "/dashboard/ledger") {
    return pathname === "/dashboard/ledger" || pathname?.startsWith("/dashboard/ledger/");
  }
  return pathname?.startsWith(href);
}

function closeDashboardOverlays() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("dashboard:navigate"));
  clearStaleSheetScrollLock();
}

/** Full-bleed bottom bar with custom icons + circular profile avatar. */
export default function DashboardBottomNav({ pathname, user }) {
  const { switchPrimaryTab, displayPathname, activeTabId, isPrimaryMobileShell } = useDashboardTab();
  const navPath = (isPrimaryMobileShell && displayPathname) || pathname;

  return (
    <nav
      className="lg:hidden fixed inset-x-0 bottom-0 z-[9999] border-t border-zinc-200/90 bg-white pb-[env(safe-area-inset-bottom,0px)] dark:border-zinc-800 dark:bg-background"
      aria-label="Main navigation"
    >
      <div className="mx-auto flex h-[56px] max-w-lg items-stretch justify-between px-1">
        {TABS.map(({ label, href, Icon, avatar }) => {
          const tabId = primaryTabIdFromPathname(href);
          const active =
            (isPrimaryMobileShell && tabId && activeTabId === tabId)
            || isDashboardNavActive(navPath, href)
            || isDashboardNavActive(pathname, href);
          const color = active ? BRAND : NAV_MUTED;
          return (
            <Link
              key={href}
              href={href}
              prefetch
              onClick={(e) => {
                closeDashboardOverlays();
                if (switchPrimaryTab(href)) e.preventDefault();
              }}
              className="relative flex min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 [-webkit-tap-highlight-color:transparent] transition-opacity active:opacity-70"
              aria-current={active ? "page" : undefined}
            >
              {active ? (
                <span
                  className="absolute inset-x-[18%] top-0 h-[2.5px] rounded-b-full bg-primary"
                  aria-hidden
                />
              ) : null}
              {avatar ? (
                <span
                  className={`flex size-[22px] items-center justify-center overflow-hidden rounded-full ${
                    active ? "ring-2 ring-primary ring-offset-1" : ""
                  }`}
                >
                  <UserAvatar
                    name={user?.name}
                    profilePicture={user?.profilePicture}
                    size="nav"
                    showDefaultArt
                  />
                </span>
              ) : (
                <Icon color={color} active={active} />
              )}
              <span
                className="max-w-full truncate text-[10px] font-semibold leading-none tracking-[-0.01em]"
                style={{ color }}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
