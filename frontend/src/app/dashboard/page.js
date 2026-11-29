import { redirect } from "next/navigation";

/** Home removed — Watchlist is the first screen after login. */
export default function DashboardHome() {
  redirect("/dashboard/watchlist");
}
