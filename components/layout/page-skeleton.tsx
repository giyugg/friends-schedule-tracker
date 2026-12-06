export function PageSkeleton() {
  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      {/* Desktop sidebar placeholder */}
      <div className="hidden md:block w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 space-y-3">
        <div className="h-9 w-36 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        <div className="h-8 w-full rounded-xl bg-slate-200/60 dark:bg-slate-800/70 animate-pulse mt-6" />
        <div className="h-8 w-full rounded-xl bg-slate-200/50 dark:bg-slate-800/50 animate-pulse" />
        <div className="h-8 w-full rounded-xl bg-slate-200/50 dark:bg-slate-800/50 animate-pulse" />
      </div>

      {/* Mobile top bar placeholder */}
      <div className="md:hidden h-14 px-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-24 rounded bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
            <div className="h-2.5 w-28 rounded bg-slate-200/50 dark:bg-slate-800/60 animate-pulse" />
          </div>
        </div>
        <div className="h-10 w-10 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
      </div>

      {/* Main area */}
      <div className="flex-1 px-3.5 sm:px-6 pt-4 pb-24 md:py-5 space-y-4">
        <div className="h-10 w-64 max-w-full rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        <div className="h-[62dvh] w-full rounded-2xl bg-slate-200/50 dark:bg-slate-900 animate-pulse" />
      </div>

      {/* Mobile bottom nav placeholder */}
      <div className="md:hidden fixed inset-x-0 bottom-0 h-15 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 grid grid-cols-5 gap-2 px-3 py-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl bg-slate-200/50 dark:bg-slate-800/60 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}

export function ContentSkeleton() {
  return (
    <div
      className="space-y-4 animate-pulse"
      aria-busy="true"
      aria-label="Loading content"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-56 max-w-full rounded-xl bg-slate-200/70 dark:bg-slate-800" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-slate-200/50 dark:bg-slate-800/60" />
        </div>
        <div className="h-9 w-36 rounded-xl bg-slate-200/60 dark:bg-slate-800/70" />
      </div>
      <div className="h-[60dvh] w-full rounded-2xl bg-slate-200/45 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800/60" />
    </div>
  );
}
