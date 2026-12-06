"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Menu, Moon, Sun } from "lucide-react";
import { resolveActiveSemester } from "@/lib/schedule-utils";
import {
  ADMIN_TAB_LABELS,
  isAdminTab,
  type AdminTab,
  type Profile,
  type Semester,
  type VisibilityGroupWithMembers,
} from "@/lib/types";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { SidebarContent } from "./sidebar-content";
import { useTheme } from "./theme-provider";

interface AppShellProps {
  profile: Profile;
  semesters: Semester[];
  activeSemesterId?: string | null;
  visibilityGroups?: VisibilityGroupWithMembers[];
  pendingProfileRequestsCount?: number;
  children: ReactNode;
}

export function AppShell({
  profile,
  semesters,
  activeSemesterId,
  visibilityGroups = [],
  pendingProfileRequestsCount = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isSemesterPending, startSemesterTransition] = useTransition();

  const isOnAdmin = pathname.startsWith("/admin");
  const [adminOpen, setAdminOpen] = useState(isOnAdmin);
  const [prevOnAdmin, setPrevOnAdmin] = useState(isOnAdmin);
  if (isOnAdmin !== prevOnAdmin) {
    setPrevOnAdmin(isOnAdmin);
    if (isOnAdmin) {
      setAdminOpen(true);
    }
  }

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  const tabParam = searchParams.get("tab");
  const defaultAdminTab: AdminTab =
    semesters.length === 0 ? "semesters" : "schedules";
  const activeAdminTab: AdminTab = isAdminTab(tabParam)
    ? tabParam
    : defaultAdminTab;

  const semesterParam = searchParams.get("semester");
  const resolvedSemester =
    (activeSemesterId
      ? semesters.find((s) => s.id === activeSemesterId)
      : undefined) ?? resolveActiveSemester(semesters, semesterParam);
  const resolvedSemesterId = resolvedSemester?.id ?? null;

  const buildHref = (path: string) => {
    const params = new URLSearchParams();
    if (semesterParam) params.set("semester", semesterParam);
    const query = params.toString();
    return query ? `${path}?${query}` : path;
  };

  const buildAdminTabHref = (tabId: AdminTab) => {
    const params = new URLSearchParams();
    if (semesterParam) params.set("semester", semesterParam);
    params.set("tab", tabId);
    return `/admin?${params.toString()}`;
  };

  // Show groups the user is associated with (for admins, show all groups)
  const associatedGroups =
    profile.role === "admin"
      ? visibilityGroups
      : visibilityGroups.filter((g) => g.memberIds.includes(profile.id));

  const mobilePageTitle = (() => {
    if (pathname.startsWith("/profile")) return "My Profile";
    if (pathname.startsWith("/daily")) return "Daily Grid";
    if (pathname.startsWith("/weekly")) return "Section Weekly";
    if (pathname.startsWith("/free-time")) return "Free Time";
    if (pathname.startsWith("/grades")) return "Grades";
    if (pathname.startsWith("/admin")) {
      return `Admin · ${ADMIN_TAB_LABELS[activeAdminTab]}`;
    }
    if (pathname.startsWith("/groups/")) {
      const groupId = pathname.split("/")[2];
      const matched = visibilityGroups.find((g) => g.id === groupId);
      return matched?.name ?? "Group";
    }
    return "Schedule TBA";
  })();

  const handleSemesterChange = (nextSemesterId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (nextSemesterId) {
      params.set("semester", nextSemesterId);
    } else {
      params.delete("semester");
    }
    const query = params.toString();
    startSemesterTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname);
    });
  };

  const sharedSidebarProps = {
    collapsed,
    onCollapse: setCollapsed,
    onCloseMobile: () => setMobileOpen(false),
    pathname,
    profile,
    semesters,
    resolvedSemesterId,
    isSemesterPending,
    onSemesterChange: handleSemesterChange,
    associatedGroups,
    isOnAdmin,
    adminOpen,
    onToggleAdmin: () => setAdminOpen((open) => !open),
    onOpenAdminFromCompact: () => {
      setCollapsed(false);
      setAdminOpen(true);
    },
    activeAdminTab,
    pendingProfileRequestsCount,
    theme,
    onToggleTheme: toggleTheme,
    buildHref,
    buildAdminTabHref,
  };

  return (
    <div className="min-h-dvh flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-dvh border-r border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 transition-[width] duration-200 ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <SidebarContent {...sharedSidebarProps} isMobile={false} />
      </aside>

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-30 h-14 px-3.5 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation and groups menu"
            className="relative h-10 w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
          >
            <Menu className="h-4 w-4" />
            {profile.role === "admin" && pendingProfileRequestsCount > 0 && (
              <span
                aria-label={`${pendingProfileRequestsCount} pending requests`}
                className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-950"
              />
            )}
          </button>

          <div className="min-w-0 leading-tight">
            <div className="font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {mobilePageTitle}
            </div>
            {resolvedSemester ? (
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex items-center gap-1 max-w-full text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 truncate cursor-pointer"
              >
                <span className="truncate">{resolvedSemester.name}</span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
              </button>
            ) : (
              <span className="text-[11px] text-slate-400 block truncate">
                Schedule TBA
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle dark mode"
          className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </header>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigation drawer"
            className="w-72 max-w-[84vw] h-dvh bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 shadow-2xl pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarContent {...sharedSidebarProps} isMobile={true} />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-3.5 sm:px-6 pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:py-5">
        {children}
      </main>

      {/* Mobile 5-Tab Bottom Bar */}
      <MobileBottomNav pathname={pathname} buildHref={buildHref} />
    </div>
  );
}
