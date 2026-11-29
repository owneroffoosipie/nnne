/**
 * Admin permission keys ↔ frontend nav / routes.
 * Mirrors backend/src/lib/adminAuth.js ADMIN_PERMISSION_DEFS.
 */

export const ADMIN_ROLES = ["admin", "super_admin"];

export function isAdminRole(role) {
  return role === "admin" || role === "super_admin";
}

/** Map nav href (path only) → permission key */
export function permissionForAdminHref(href) {
  const path = String(href || "").split("?")[0];
  const q = String(href || "").includes("?")
    ? new URLSearchParams(String(href).split("?")[1])
    : null;

  if (path === "/admin") return "overview";
  if (path === "/admin/admins") return null; // super only
  if (path.startsWith("/admin/notifications")) return "users";
  if (path.startsWith("/admin/users")) {
    if (q?.get("role") === "sales") return "staff_sales";
    if (q?.get("role") === "rm") return "staff_rm";
    return "users";
  }
  if (path.startsWith("/admin/distributors")) return "distributors";
  if (path.startsWith("/admin/chat")) return "chat";
  if (path.startsWith("/admin/crm-notes")) return "users";
  if (path.startsWith("/admin/deposit")) return "deposits";
  if (path.startsWith("/admin/withdrawal") || path.startsWith("/admin/referral-transfers")) return "withdrawals";
  if (path.startsWith("/admin/distributor-withdrawals")) return "distributors";
  if (path.startsWith("/admin/kyc")) return "kyc";
  if (path.startsWith("/admin/fd-plans")) return "fd_plans";
  if (path.startsWith("/admin/fd-investments")) return "fd_investments";
  if (path.startsWith("/admin/instrument-lot-limits")) return "instruments";
  if (
    path.includes("instruments") ||
    path.startsWith("/admin/option-instruments") ||
    path.startsWith("/admin/crypto") ||
    path.startsWith("/admin/forex") ||
    path.startsWith("/admin/comex") ||
    path.startsWith("/admin/indices") ||
    path.startsWith("/admin/us-stocks")
  ) {
    return "instruments";
  }
  if (path.startsWith("/admin/positions") || path.includes("-positions")) return "positions";
  if (
    path.startsWith("/admin/pending-orders")
    || path.startsWith("/admin/trade-history")
    || path.startsWith("/admin/orders")
  ) {
    return "trade_history";
  }
  if (path.startsWith("/admin/group-trading")) return "group_trading";
  if (path.startsWith("/admin/market-holidays")) return "market_holidays";
  if (path.startsWith("/admin/carry-forward")) return "services";
  if (path.startsWith("/admin/crm-integration")) return "crm_integration";
  if (path.startsWith("/admin/website-crm")) return "website_crm";
  if (path.startsWith("/admin/homepage-banners")) return "overview";
  if (path.startsWith("/admin/settings")) return "settings";
  return "overview";
}

export function canAccessAdminHref(href, { role, permissions } = {}) {
  if (role === "super_admin") return true;
  const key = permissionForAdminHref(href);
  if (key == null) return role === "super_admin";
  if (key === "website_crm" && permissions?.crm_integration) return true;
  return !!permissions?.[key];
}

export function firstAllowedAdminPath({ role, permissions } = {}) {
  const candidates = [
    "/admin",
    "/admin/users",
    "/admin/deposit-requests",
    "/admin/withdrawal-requests",
    "/admin/kyc-requests",
    "/admin/chat",
    "/admin/settings",
  ];
  for (const href of candidates) {
    if (canAccessAdminHref(href, { role, permissions })) return href;
  }
  return "/dashboard";
}
