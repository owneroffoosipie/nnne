/** Chrome-matched skeleton while deep dashboard routes load (cold navigations). */
export default function DashboardLoading() {
  return (
    <div
      className="flex min-h-[50vh] flex-col gap-3 bg-[var(--dash-bg)] p-4 pt-2 dark:bg-background"
      aria-busy="true"
      aria-label="Loading"
      style={{ viewTransitionName: "dashboard-page-content" }}
    >
      <div className="h-11 w-full max-w-md animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800" />
      <div className="h-20 w-full animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/80" />
      <div className="h-20 w-full animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/80" />
      <div className="h-20 w-full animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/80" />
      <div className="mt-auto hidden h-16 w-full max-w-md animate-pulse rounded-[28px] bg-zinc-200/60 dark:bg-zinc-800/60 lg:block" />
    </div>
  );
}
