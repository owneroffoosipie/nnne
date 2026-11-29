"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { isSmoothTradePath, viewTransitionClick } from "@/lib/viewTransition";
import { primaryTabIdFromPathname } from "@/lib/dashboardTabs";
import { useDashboardTab } from "@/context/DashboardTabContext";

/**
 * Link helper: footer primary tabs → tab shell; buy/sell/chart → view transition;
 * everything else (wallet, transactions, settings) → plain Next navigation.
 */
export default function ViewTransitionLink({
  href,
  replace = false,
  scroll = true,
  onClick,
  children,
  ...rest
}) {
  const router = useRouter();
  const { switchPrimaryTab } = useDashboardTab();
  const hrefStr = typeof href === "string" ? href : href?.pathname || "";

  return (
    <Link
      href={href}
      replace={replace}
      scroll={scroll}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented) return;
        if (primaryTabIdFromPathname(hrefStr) && switchPrimaryTab(hrefStr)) {
          e.preventDefault();
          return;
        }
        if (isSmoothTradePath(hrefStr)) {
          viewTransitionClick(router, hrefStr, { replace, scroll })(e);
        }
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}
