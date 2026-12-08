"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  LayoutGrid,
  List,
  Sparkles,
  Users,
} from "lucide-react";
import { COLLEGES, getSectionAcademicInfo } from "@/lib/academic-catalog";
import {
  DAYS,
  formatTime12h,
  getDefaultDayOfWeek,
  getEntryColorClasses,
  paginateColumns,
  START_HOUR,
  TIME_SLOTS,
  timeToMinutes,
  timeToSlotIndex,
  TOTAL_SLOTS,
} from "@/lib/schedule-utils";
import type {
  ScheduleEntry,
  SectionWithMembers,
  Semester,
} from "@/lib/types";
import { useViewportTier } from "@/lib/use-breakpoint";
import { useManilaTime } from "@/lib/use-manila-time";
import { ClassDetailModal } from "./class-detail-modal";

interface SectionWeeklyViewProps {
  semester: Semester | null;
  sections: SectionWithMembers[];
  entries: ScheduleEntry[];
  currentUserId: string;
  isAdmin: boolean;
  initialSectionId?: string;
}

const DESKTOP_ROW_HEIGHT = 28;
const MOBILE_ROW_HEIGHT = 32;
const DESKTOP_TIME_COL_WIDTH = 114;
const MOBILE_TIME_COL_WIDTH = 58;

export function SectionWeeklyView({
  semester,
  sections,
  entries,
  currentUserId,
  isAdmin,
  initialSectionId,
}: SectionWeeklyViewProps) {
  const tier = useViewportTier();
  const manilaNow = useManilaTime();
  const isMobile = tier === "mobile";
  const daysPerPage = tier === "mobile" ? 2 : tier === "tablet" ? 3 : 6;

  const defaultSectionId = useMemo(() => {
    if (initialSectionId && sections.some((s) => s.id === initialSectionId)) {
      return initialSectionId;
    }
    const mine = sections.find((s) =>
      s.members.some((m) => m.id === currentUserId)
    );
    return mine?.id ?? sections[0]?.id ?? "";
  }, [sections, currentUserId, initialSectionId]);

  const [selectedSectionId, setSelectedSectionId] = useState(defaultSectionId);
  const [selectedEntry, setSelectedEntry] = useState<ScheduleEntry | null>(
    null
  );
  const [dayPage, setDayPage] = useState(() =>
    Math.floor((getDefaultDayOfWeek() - 1) / 2)
  );
  const [mobileViewMode, setMobileViewMode] = useState<"grid" | "agenda">(
    "grid"
  );
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const autoScrolledKeyRef = useRef<string>("");

  const {
    pageItems: visibleDays,
    safePage,
    totalPages,
  } = useMemo(
    () => paginateColumns(DAYS, dayPage, daysPerPage),
    [dayPage, daysPerPage]
  );

  const activeSection = useMemo(
    () =>
      sections.find((s) => s.id === selectedSectionId) ?? sections[0] ?? null,
    [sections, selectedSectionId]
  );

  const entriesByDay = useMemo(() => {
    const map = new Map<number, ScheduleEntry[]>();
    if (!activeSection) return map;
    for (const entry of entries) {
      if (entry.section_id !== activeSection.id) continue;
      const list = map.get(entry.day_of_week) ?? [];
      list.push(entry);
      map.set(entry.day_of_week, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time)
      );
    }
    return map;
  }, [entries, activeSection]);

  const rowHeight = isMobile ? MOBILE_ROW_HEIGHT : DESKTOP_ROW_HEIGHT;
  const timeColWidth = isMobile
    ? MOBILE_TIME_COL_WIDTH
    : DESKTOP_TIME_COL_WIDTH;

  const nowTopPx = useMemo(() => {
    if (manilaNow.dayOfWeek < 1 || manilaNow.dayOfWeek > 6) return null;
    const startMins = START_HOUR * 60;
    const endMins = startMins + TOTAL_SLOTS * 30;
    if (
      manilaNow.minutesFromMidnight < startMins ||
      manilaNow.minutesFromMidnight > endMins
    ) {
      return null;
    }
    return ((manilaNow.minutesFromMidnight - startMins) / 30) * rowHeight;
  }, [manilaNow, rowHeight]);

  useEffect(() => {
    const key = `${activeSection?.id ?? ""}:${isMobile ? mobileViewMode : "grid"}`;
    if (
      nowTopPx !== null &&
      scrollBodyRef.current &&
      (!isMobile || mobileViewMode === "grid") &&
      autoScrolledKeyRef.current !== key
    ) {
      autoScrolledKeyRef.current = key;
      scrollBodyRef.current.scrollTop = Math.max(0, nowTopPx - 96);
    }
  }, [activeSection?.id, nowTopPx, isMobile, mobileViewMode]);

  const activeAcademic = activeSection
    ? getSectionAcademicInfo(activeSection)
    : null;

  const groupedSections = useMemo(() => {
    const byCollege = new Map<string, SectionWithMembers[]>();
    const unassigned: SectionWithMembers[] = [];
    for (const sec of sections) {
      const info = getSectionAcademicInfo(sec);
      if (info.college) {
        const list = byCollege.get(info.college.code) ?? [];
        list.push(sec);
        byCollege.set(info.college.code, list);
      } else {
        unassigned.push(sec);
      }
    }
    const groups = COLLEGES.filter((c) => byCollege.has(c.code)).map(
      (college) => ({
        college,
        sections: byCollege.get(college.code) ?? [],
      })
    );
    return { groups, unassigned };
  }, [sections]);

  if (!semester || !activeSection) {
    return (
      <div className="max-w-2xl mx-auto mt-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center">
        <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-500 mb-4">
          <CalendarX2 className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold">No Sections Available</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
          {isAdmin
            ? "Create a semester and add sections in the Admin panel to see weekly timetables."
            : "Schedules for this semester haven't been added yet."}
        </p>
        {isAdmin && (
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 mt-5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold"
          >
            <Sparkles className="h-4 w-4" />
            Open Admin Panel
          </Link>
        )}
      </div>
    );
  }

  const showToolbar = isMobile || totalPages > 1;
  const isAgendaActive = isMobile && mobileViewMode === "agenda";
  const gridTemplateColumns = `${timeColWidth}px repeat(${visibleDays.length}, minmax(0, 1fr))`;

  return (
    <div className="space-y-4">
      {/* Section Header & Switcher */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {activeAcademic?.college && (
              <span
                title={activeAcademic.college.name}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-900"
              >
                <GraduationCap className="h-3.5 w-3.5" />
                {activeAcademic.college.code}
              </span>
            )}
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {activeSection.code}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {semester.name}
            </span>
          </div>
          {(activeAcademic?.college || activeAcademic?.program) && (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {activeAcademic.college && (
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {activeAcademic.college.name}
                </span>
              )}
              {activeAcademic.college && activeAcademic.program && (
                <span className="text-slate-400 dark:text-slate-500"> — </span>
              )}
              {activeAcademic.program && (
                <span>
                  {activeAcademic.program.name}
                  {activeAcademic.specialization && (
                    <span className="text-slate-400 dark:text-slate-500">
                      {" "}
                      · {activeAcademic.specialization}
                    </span>
                  )}
                </span>
              )}
            </p>
          )}
          <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-start gap-1.5 mt-1">
            <Users className="h-4 w-4 mt-0.5 shrink-0" />
            <span className="line-clamp-2 sm:line-clamp-none">
              {activeSection.members.length > 0
                ? activeSection.members.map((m) => m.display_name).join(", ")
                : "Unassigned"}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <label
            htmlFor="section-picker"
            className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide"
          >
            Section
          </label>
          <select
            id="section-picker"
            value={activeSection.id}
            onChange={(e) => setSelectedSectionId(e.target.value)}
            className="w-full sm:w-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-base sm:text-sm font-semibold outline-none focus:border-rose-400 cursor-pointer"
          >
            {groupedSections.groups.length > 0 ? (
              <>
                {groupedSections.groups.map(({ college, sections: list }) => (
                  <optgroup
                    key={college.code}
                    label={`${college.code} — ${college.name}`}
                  >
                    {list.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.code}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {groupedSections.unassigned.length > 0 && (
                  <optgroup label="Other Sections">
                    {groupedSections.unassigned.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.code}
                      </option>
                    ))}
                  </optgroup>
                )}
              </>
            ) : (
              sections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.code}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Mon–Sat Weekly Card (Locked Columns + Row-Only Scroll) */}
      <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        {showToolbar && (
          <div className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
            {!isAgendaActive && totalPages > 1 ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 0}
                  onClick={() => setDayPage(Math.max(0, safePage - 1))}
                  aria-label="Previous days"
                  className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const groupStart = DAYS[idx * daysPerPage];
                    const groupEnd =
                      DAYS[
                        Math.min(DAYS.length - 1, (idx + 1) * daysPerPage - 1)
                      ];
                    const label =
                      groupStart && groupEnd && groupStart !== groupEnd
                        ? `${groupStart.short}–${groupEnd.short}`
                        : (groupStart?.short ?? `${idx + 1}`);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDayPage(idx)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          idx === safePage
                            ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                            : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() =>
                    setDayPage(Math.min(totalPages - 1, safePage + 1))
                  }
                  aria-label="Next days"
                  className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 px-1">
                Monday – Saturday
              </span>
            )}

            {isMobile && (
              <div
                role="group"
                aria-label="Mobile weekly layout"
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
          <div className="max-h-[calc(100dvh-16.5rem)] overflow-y-auto overflow-x-hidden p-3 space-y-4">
            {DAYS.map((day) => {
              const dayEntries = entriesByDay.get(day.value) ?? [];
              const isToday = manilaNow.dayOfWeek === day.value;
              return (
                <div key={day.value} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      {day.label}
                      {isToday && (
                        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                          Today
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {dayEntries.length}{" "}
                      {dayEntries.length === 1 ? "class" : "classes"}
                    </span>
                  </div>

                  {dayEntries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs text-slate-400">
                      No classes scheduled
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {dayEntries.map((entry) => {
                        const colors = getEntryColorClasses(entry);
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => setSelectedEntry(entry)}
                            className={`w-full text-left rounded-xl border p-3 shadow-xs transition active:scale-[0.99] cursor-pointer ${colors.cardClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sm truncate">
                                {entry.course_code}
                              </span>
                              <span
                                className={`shrink-0 text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md ${colors.badgeClass}`}
                              >
                                {formatTime12h(entry.start_time)} –{" "}
                                {formatTime12h(entry.end_time)}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2 text-xs opacity-85">
                              <span className="truncate">
                                {entry.instructor?.trim() || "No instructor"}
                              </span>
                              <span className="shrink-0 text-[11px] font-semibold uppercase">
                                {entry.location?.trim() || entry.modality}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div
            ref={scrollBodyRef}
            className="max-h-[calc(100dvh-16.5rem)] md:max-h-[76dvh] overflow-y-auto overflow-x-hidden"
          >
            {/* Locked Sticky Column Header */}
            <div
              className="sticky top-0 z-20 grid w-full border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur"
              style={{ gridTemplateColumns }}
            >
              <div className="bg-slate-100/95 dark:bg-slate-900/95 border-r border-slate-200 dark:border-slate-800 px-1.5 py-2 text-center text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider truncate">
                {isMobile ? "Time" : activeSection.code}
              </div>
              {visibleDays.map((day) => {
                const isToday = manilaNow.dayOfWeek === day.value;
                return (
                  <div
                    key={day.value}
                    className={`px-2 py-2 text-center text-[11px] font-bold uppercase tracking-wider border-r last:border-r-0 border-slate-200 dark:border-slate-800 truncate ${
                      isToday
                        ? "bg-rose-50/70 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {day.label}
                  </div>
                );
              })}
            </div>

            {/* Vertical-Only Scrolling Rows */}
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

              {/* Locked Day Columns */}
              {visibleDays.map((day) => {
                const dayEntries = entriesByDay.get(day.value) ?? [];
                const isToday = manilaNow.dayOfWeek === day.value;
                return (
                  <div
                    key={day.value}
                    className="relative min-w-0 border-r last:border-r-0 border-slate-200/80 dark:border-slate-800"
                  >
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

                    {dayEntries.map((entry) => {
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

                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => setSelectedEntry(entry)}
                          title={
                            entry.course_name
                              ? `${entry.course_code} — ${entry.course_name}`
                              : entry.course_code
                          }
                          style={{ top: `${top}px`, height: `${height}px` }}
                          className={`absolute left-0.5 right-0.5 rounded-lg border px-1.5 py-0.5 text-center flex flex-col items-center justify-center overflow-hidden shadow-xs hover:brightness-95 dark:hover:brightness-110 active:scale-[0.99] transition cursor-pointer ${colors.cardClass}`}
                        >
                          <span className="font-bold text-[11px] leading-tight truncate max-w-full">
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

                    {isToday && nowTopPx !== null && (
                      <div
                        style={{ top: `${nowTopPx}px` }}
                        className="pointer-events-none absolute inset-x-0 z-15 flex items-center"
                      >
                        <div className="h-2 w-2 -ml-1 rounded-full bg-rose-500 shadow" />
                        <div className="flex-1 h-0.5 bg-rose-500/85" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <ClassDetailModal
        entry={selectedEntry}
        section={activeSection}
        onClose={() => setSelectedEntry(null)}
      />
    </div>
  );
}
