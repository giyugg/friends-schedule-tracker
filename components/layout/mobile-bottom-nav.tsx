"use client";

import Link, { useLinkStatus } from "next/link";
import {
  CalendarDays,
  Clock,
  GraduationCap,
  LayoutGrid,
  Loader2,
  User,
} from "lucide-react";

const MOBILE_TABS = [
  { href: "/profile", label: "Profile", icon: User },
  { href: "/daily", label: "Daily", icon: LayoutGrid },
  { href: "/weekly", label: "Weekly", icon: CalendarDays },
  { href: "/free-time", label: "Free Time", icon: Clock },
  { href: "/grades", label: "Grades", icon: GraduationCap },
] as const;

function TabIconWithPending({
  Icon,
  isActive,
}: {
  Icon: typeof User;
  isActive: boolean;
}) {
  const { pending } = useLinkStatus();
  if (pending) {
    return (
      <Loader2
        aria-hidden
        className="h-4 w-4 animate-spin text-rose-500 dark:text-rose-400"
      />
    );
  }
  return (
    <Icon
      aria-hidden
      className={`h-4 w-4 transition-transform ${
        isActive ? "scale-105" : ""
      }`}
    />
  );
}

interface MobileBottomNavProps {
  pathname: string;
  buildHref: (path: string) => string;
}

export function MobileBottomNav({ pathname, buildHref }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-15 px-1">
        {MOBILE_TABS.map((tab) => {
          const isActive = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={buildHref(tab.href)}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl my-1 transition-colors ${
                isActive
                  ? "text-rose-600 dark:text-rose-400 font-semibold"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium"
              }`}
            >
              {isActive && (
                <span
                  aria-hidden
                  className="absolute top-0.5 h-1 w-6 rounded-full bg-rose-500 dark:bg-rose-400"
                />
              )}
              <TabIconWithPending Icon={tab.icon} isActive={isActive} />
              <span className="text-[10px] leading-none tracking-tight truncate max-w-full px-1">
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
