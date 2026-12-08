"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, List } from "lucide-react";
import {
  formatSectionTooltip,
  getSectionAcademicInfo,
} from "@/lib/academic-catalog";
import {
  COLOR_PRESETS,
  DAYS,
  formatMemberNames,
  formatTime12h,
  getEntryColorClasses,
  paginateColumns,
  START_HOUR,
  TIME_SLOTS,
  timeToMinutes,
  timeToSlotIndex,
  TOTAL_SLOTS,
} from "@/lib/schedule-utils";
import type {
  DayOfWeek,
  ScheduleEntry,
  SectionWithMembers,
} from "@/lib/types";
import { useViewportTier } from "@/lib/use-breakpoint";

export const SCHEDULE_ROW_HEIGHT = 24; // compact px per 30-min slot on tablet/desktop
const MOBILE_ROW_HEIGHT = 32; // taller touch-friendly px per 30-min slot on phones
const DESKTOP_TIME_COL_WIDTH = 110;
const MOBILE_TIME_COL_WIDTH = 58;

export function computeNowTopPx(
  manilaNow: { dayOfWeek: number; minutesFromMidnight: number },
  selectedDay: DayOfWeek,
  rowHeight = SCHEDULE_ROW_HEIGHT
): number | null {
  if (manilaNow.dayOfWeek !== selectedDay) return null;
  const startMins = START_HOUR * 60;
  const endMins = startMins + TOTAL_SLOTS * 30;
  if (
    manilaNow.minutesFromMidnight < startMins ||
    manilaNow.minutesFromMidnight > endMins
  ) {
    return null;
  }
  return ((manilaNow.minutesFromMidnight - startMins) / 30) * rowHeight;
}

interface SideBySideScheduleGridProps {
  sections: SectionWithMembers[];
  entriesBySection: Map<string, ScheduleEntry[]>;
  selectedDay: DayOfWeek;
  currentUserId: string;
  nowTopPx: number | null;
  onSelectEntry: (selection: {
    entry: ScheduleEntry;
    section: SectionWithMembers;
  }) => void;
  maxHeightClass?: string;
  showCollegeBadge?: boolean;
  getMemberRole?: (userId: string) => string | null;
}

export function SideBySideScheduleGrid({
  sections,
  entriesBySection,
  selectedDay,
  currentUserId,
  nowTopPx,
  onSelectEntry,
  maxHeightClass = "max-h-[calc(100dvh-16.5rem)] md:max-h-[76dvh]",
  showCollegeBadge = false,
  getMemberRole,
}: SideBySideScheduleGridProps) {
  const tier = useViewportTier();
  const isMobile = tier === "mobile";
  const pageSize = tier === "mobile" ? 2 : tier === "tablet" ? 4 : 6;

  const [page, setPage] = useState(0);
  const [mobileViewMode, setMobileViewMode] = useState<"grid" | "agenda">(
    "grid"
  );
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const autoScrolledKeyRef = useRef<string>("");

  const {
    pageItems: pageSections,
    safePage,
    totalPages,
    startIndex,
    endIndex,
  } = useMemo(
    () => paginateColumns(sections, page, pageSize),
    [sections, page, pageSize]
  );

  const rowHeight = isMobile ? MOBILE_ROW_HEIGHT : SCHEDULE_ROW_HEIGHT;
  const timeColWidth = isMobile
    ? MOBILE_TIME_COL_WIDTH
    : DESKTOP_TIME_COL_WIDTH;

  const scaledNowTopPx =
    nowTopPx !== null ? (nowTopPx / SCHEDULE_ROW_HEIGHT) * rowHeight : null;

  useEffect(() => {
    const key = `${selectedDay}:${isMobile ? mobileViewMode : "grid"}`;
    if (
      scaledNowTopPx !== null &&
      scrollBodyRef.current &&
      (!isMobile || mobileViewMode === "grid") &&
      autoScrolledKeyRef.current !== key
    ) {
      autoScrolledKeyRef.current = key;
      scrollBodyRef.current.scrollTop = Math.max(0, scaledNowTopPx - 96);
    }
  }, [selectedDay, scaledNowTopPx, isMobile, mobileViewMode]);

  const agendaItems = useMemo(() => {
    const items: { entry: ScheduleEntry; section: SectionWithMembers }[] = [];
    for (const section of sections) {
      const secEntries = entriesBySection.get(section.id) ?? [];
      for (const entry of secEntries) {
        items.push({ entry, section });
      }
    }
    items.sort((a, b) => {
      const diff =
        timeToMinutes(a.entry.start_time) - timeToMinutes(b.entry.start_time);
      if (diff !== 0) return diff;
      return a.section.code.localeCompare(b.section.code);
    });
    return items;
  }, [sections, entriesBySection]);

  const dayObj = DAYS.find((d) => d.value === selectedDay);
  const showToolbar = isMobile || totalPages > 1;
  const isAgendaActive = isMobile && mobileViewMode === "agenda";

  const gridTemplateColumns =
    pageSections.length > 0
      ? `${timeColWidth}px repeat(${pageSections.length}, minmax(0, 1fr))`
      : `${timeColWidth}px minmax(0, 1fr)`;

  return (
    <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
      {/* Stationary Pager & Mobile View-Mode Toolbar */}
      {showToolbar && (
        <div className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          {!isAgendaActive && totalPages > 1 ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                disabled={safePage <= 0}
                onClick={() => setPage(Math.max(0, safePage - 1))}
                aria-label="Previous sections"
                className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums px-1 truncate">
                Sections {startIndex + 1}–{endIndex}{" "}
                <span className="text-slate-400 font-normal">
                  of {sections.length}
                </span>
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage(Math.min(totalPages - 1, safePage + 1))}
                aria-label="Next sections"
                className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="hidden sm:flex items-center gap-1 ml-1">
                {Array.from({ length: totalPages }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPage(idx)}
                    aria-label={`Column group ${idx + 1}`}
                    className={`h-6 min-w-6 px-1.5 rounded-md text-[11px] font-semibold tabular-nums transition cursor-pointer ${
                      idx === safePage
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                        : "text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    }`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 px-1">
              {dayObj?.label} · {sections.length}{" "}
              {sections.length === 1 ? "section" : "sections"}
            </span>
          )}

          {isMobile && (
            <div
              role="group"
              aria-label="Mobile schedule layout"
              className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 ml-auto"
            >
              <button
                type="button"
                onClick={() => setMobileViewMode("grid")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  mobileViewMode === "grid"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setMobileViewMode("agenda")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  mobileViewMode === "agenda"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <List className="h-3 w-3" />
                Agenda
              </button>
            </div>
          )}
        </div>
      )}

      {isAgendaActive ? (
        /* Mobile Vertical-Only Agenda List */
        <div
          className={`${maxHeightClass} overflow-y-auto overflow-x-hidden p-3 space-y-2.5`}
        >
          {agendaItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No classes scheduled on {dayObj?.label} for the selected sections.
            </div>
          ) : (
            agendaItems.map(({ entry, section }) => {
              const colors = getEntryColorClasses(entry);
              const isMine = section.members.some(
                (m) => m.id === currentUserId
              );
              const academic = showCollegeBadge
                ? getSectionAcademicInfo(section)
                : null;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onSelectEntry({ entry, section })}
                  className={`w-full text-left rounded-xl border p-3 shadow-xs transition active:scale-[0.99] cursor-pointer ${colors.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm leading-tight">
                          {entry.course_code}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${colors.badgeClass}`}
                        >
                          {section.code}
                          {isMine ? " · You" : ""}
                        </span>
                        {academic?.college && (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${colors.badgeClass}`}
                          >
                            {academic.college.code}
                          </span>
                        )}
                      </div>
                      {entry.course_name && (
                        <div className="text-xs font-medium opacity-95 mt-0.5 truncate">
                          {entry.course_name}
                        </div>
                      )}
                      <div className="text-xs opacity-90 mt-1 truncate">
                        {formatMemberNames(section.members)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md ${colors.badgeClass}`}
                    >
                      {formatTime12h(entry.start_time)} –{" "}
                      {formatTime12h(entry.end_time)}
                    </span>
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-2 text-[11px] opacity-85">
                    <span className="truncate">
                      {entry.instructor?.trim() || "No instructor listed"}
                    </span>
                    <span className="shrink-0 font-semibold uppercase">
                      {entry.location?.trim() || entry.modality}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : (
        /* Non-Movable Column Grid: Columns Locked 100% Width, Only Rows Scroll Vertically */
        <div
          ref={scrollBodyRef}
          className={`${maxHeightClass} overflow-y-auto overflow-x-hidden`}
        >
          {/* Locked Sticky Column Header */}
          <div
            className="sticky top-0 z-20 grid w-full border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur"
            style={{ gridTemplateColumns }}
          >
            <div className="bg-slate-100/95 dark:bg-slate-900/95 border-r border-slate-200 dark:border-slate-800 px-1.5 py-2 flex items-center justify-center">
              <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase text-slate-800 dark:text-slate-100 truncate">
                {isMobile ? dayObj?.short : dayObj?.label}
              </span>
            </div>

            {pageSections.length === 0 ? (
              <div className="px-3 py-2 text-center text-xs text-slate-400">
                No sections selected
              </div>
            ) : (
              pageSections.map((section) => {
                const isMine = section.members.some(
                  (m) => m.id === currentUserId
                );
                const academic = showCollegeBadge
                  ? getSectionAcademicInfo(section)
                  : null;
                return (
                  <div
                    key={section.id}
                    title={
                      showCollegeBadge
                        ? formatSectionTooltip(section)
                        : undefined
                    }
                    className={`min-w-0 px-1.5 sm:px-2 py-1.5 text-center border-r last:border-r-0 border-slate-200 dark:border-slate-800 flex flex-col justify-center ${
                      isMine ? "bg-rose-50/60 dark:bg-rose-950/30" : ""
                    }`}
                  >
                    <div className="text-[11px] sm:text-xs font-bold text-slate-900 dark:text-slate-100 truncate flex items-center justify-center gap-1">
                      {academic?.college && (
                        <span className="shrink-0 px-1 py-0.2 rounded text-[9px] font-bold uppercase bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300">
                          {academic.college.code}
                        </span>
                      )}
                      <span className="truncate">{section.code}</span>
                    </div>

                    {getMemberRole ? (
                      <div className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5 space-y-0.5 line-clamp-2 sm:line-clamp-none">
                        {section.members.map((m) => {
                          const roleLabel = getMemberRole(m.id);
                          return (
                            <div key={m.id} className="leading-tight truncate">
                              <div className="truncate">{m.display_name}</div>
                              {roleLabel && (
                                <div className="text-[9px] font-semibold text-sky-600 dark:text-sky-400 truncate">
                                  {roleLabel}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2 sm:line-clamp-none">
                        {section.members.length > 0 ? (
                          section.members.map((m, idx) => (
                            <span key={m.id}>
                              {idx > 0 && <br />}
                              {m.display_name}
                            </span>
                          ))
                        ) : (
                          <span>Unassigned</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Vertical-Only Scrolling Time Rows */}
          <div
            className="relative grid w-full"
            style={{
              gridTemplateColumns,
              height: `${TOTAL_SLOTS * rowHeight}px`,
            }}
          >
            {/* Fixed Time Column */}
            <div className="border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              {TIME_SLOTS.map((slot) => (
                <div
                  key={slot.index}
                  style={{ height: `${rowHeight}px` }}
                  title={
                    slot.isBreak ? `${slot.label} (Lunch Time)` : slot.label
                  }
                  className={`px-1 flex items-center justify-center text-[9.5px] sm:text-[10px] font-medium border-b border-slate-100 dark:border-slate-800/80 tabular-nums whitespace-nowrap ${
                    slot.isBreak
                      ? "bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  <span>{isMobile ? slot.shortLabel : slot.label}</span>
                </div>
              ))}
            </div>

            {/* Locked Section Columns */}
            {pageSections.length === 0 ? (
              <div className="flex items-center justify-center text-xs text-slate-400 p-6">
                Select at least one section above to view its schedule.
              </div>
            ) : (
              pageSections.map((section) => {
                const sectionEntries = entriesBySection.get(section.id) ?? [];
                return (
                  <div
                    key={section.id}
                    className="relative min-w-0 border-r last:border-r-0 border-slate-200/80 dark:border-slate-800"
                  >
                    {/* Background 30-min cells */}
                    {TIME_SLOTS.map((slot) => (
                      <div
                        key={slot.index}
                        style={{ height: `${rowHeight}px` }}
                        className={`border-b border-slate-100 dark:border-slate-800/70 ${
                          slot.isBreak
                            ? "bg-emerald-50/60 dark:bg-emerald-950/25"
                            : ""
                        }`}
                      />
                    ))}

                    {/* Schedule Entry Cards */}
                    {sectionEntries.map((entry) => {
                      const startIdx = Math.max(
                        0,
                        timeToSlotIndex(entry.start_time)
                      );
                      const endIdx = Math.min(
                        TOTAL_SLOTS,
                        timeToSlotIndex(entry.end_time)
                      );
                      const spanSlots = Math.max(1, endIdx - startIdx);
                      const top = startIdx * rowHeight + 1;
                      const height = spanSlots * rowHeight - 2;
                      const colors = getEntryColorClasses(entry);
                      const isInternship = entry.category === "internship";

                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => onSelectEntry({ entry, section })}
                          title={
                            entry.course_name
                              ? `${entry.course_code} — ${entry.course_name}`
                              : entry.course_code
                          }
                          style={{ top: `${top}px`, height: `${height}px` }}
                          className={`absolute left-0.5 right-0.5 rounded-lg border px-1.5 py-0.5 text-center flex flex-col items-center justify-center overflow-hidden shadow-xs hover:brightness-95 dark:hover:brightness-110 active:scale-[0.99] transition cursor-pointer ${colors.cardClass}`}
                        >
                          <span
                            className={`font-bold leading-tight truncate max-w-full ${
                              isInternship && spanSlots >= 6
                                ? "text-xs sm:text-sm tracking-widest uppercase"
                                : "text-[11px]"
                            }`}
                          >
                            {entry.course_code}
                          </span>
                          {entry.course_name && spanSlots >= 3 && (
                            <span className="text-[10px] font-medium opacity-90 leading-tight line-clamp-1 max-w-full">
                              {entry.course_name}
                            </span>
                          )}
                          {entry.instructor && spanSlots >= 2 && (
                            <span className="text-[10px] opacity-90 leading-tight line-clamp-1 max-w-full">
                              {entry.instructor}
                            </span>
                          )}
                          {entry.location && spanSlots >= 2 && (
                            <span className="text-[9px] font-semibold uppercase tracking-wide opacity-85 leading-tight line-clamp-1 max-w-full">
                              {entry.location}
                            </span>
                          )}
                          {spanSlots === 1 && (
                            <span className="text-[9px] opacity-75">
                              {formatTime12h(entry.start_time)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}

            {/* Current Time Line */}
            {scaledNowTopPx !== null && pageSections.length > 0 && (
              <div
                style={{
                  top: `${scaledNowTopPx}px`,
                  left: `${timeColWidth - 5}px`,
                }}
                className="pointer-events-none absolute right-0 z-15 flex items-center"
              >
                <div className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500 shadow ring-2 ring-white dark:ring-slate-900" />
                <div className="flex-1 h-0.5 bg-rose-500/85" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function ScheduleColorLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400 px-1">
      {(["coral", "blush", "amber", "cream"] as const).map((key) => (
        <span key={key} className="flex items-center gap-1.5">
          <span
            className={`h-3 w-3 rounded border ${COLOR_PRESETS[key].swatchClass}`}
          />
          {COLOR_PRESETS[key].name}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded border bg-emerald-50 border-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800" />
        12:00 PM – 1:00 PM Lunch Time
      </span>
    </div>
  );
}
