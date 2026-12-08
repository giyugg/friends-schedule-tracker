"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CalendarX2,
  Check,
  Filter,
  GraduationCap,
  Search,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  COLLEGES,
  formatSectionTooltip,
  getSectionAcademicInfo,
} from "@/lib/academic-catalog";
import {
  DAYS,
  formatMemberNames,
  getDefaultDayOfWeek,
} from "@/lib/schedule-utils";
import { useManilaTime } from "@/lib/use-manila-time";
import type {
  DayOfWeek,
  ScheduleEntry,
  SectionWithMembers,
  Semester,
  VisibilityGroupWithMembers,
} from "@/lib/types";
import { ClassDetailModal } from "./class-detail-modal";
import {
  computeNowTopPx,
  ScheduleColorLegend,
  SideBySideScheduleGrid,
} from "./side-by-side-schedule-grid";

interface DailyGridViewProps {
  semester: Semester | null;
  sections: SectionWithMembers[];
  entries: ScheduleEntry[];
  currentUserId: string;
  isAdmin: boolean;
  groups?: VisibilityGroupWithMembers[];
  initialGroupPresetId?: string;
}

function getGroupSectionIds(
  group: VisibilityGroupWithMembers,
  sections: SectionWithMembers[]
): Set<string> {
  const memberSet = new Set(group.memberIds);
  const ids = new Set<string>();
  for (const sec of sections) {
    if (sec.members.some((m) => memberSet.has(m.id))) {
      ids.add(sec.id);
    }
  }
  return ids;
}

export function DailyGridView({
  semester,
  sections,
  entries,
  currentUserId,
  isAdmin,
  groups = [],
  initialGroupPresetId,
}: DailyGridViewProps) {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(getDefaultDayOfWeek);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [hiddenSectionIds, setHiddenSectionIds] = useState<Set<string>>(() => {
    if (initialGroupPresetId) {
      const presetGroup = groups.find((g) => g.id === initialGroupPresetId);
      if (presetGroup) {
        const groupSecIds = getGroupSectionIds(presetGroup, sections);
        if (groupSecIds.size > 0) {
          return new Set(
            sections.filter((s) => !groupSecIds.has(s.id)).map((s) => s.id)
          );
        }
      }
    }
    return new Set();
  });
  const [selectedModal, setSelectedModal] = useState<{
    entry: ScheduleEntry;
    section: SectionWithMembers;
  } | null>(null);
  const manilaNow = useManilaTime();

  useEffect(() => {
    if (!mobileFilterOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileFilterOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileFilterOpen]);

  const visibleSections = useMemo(
    () => sections.filter((s) => !hiddenSectionIds.has(s.id)),
    [sections, hiddenSectionIds]
  );

  const hasMySection = useMemo(
    () => sections.some((s) => s.members.some((m) => m.id === currentUserId)),
    [sections, currentUserId]
  );

  const groupPresets = useMemo(
    () =>
      groups
        .map((group) => ({
          group,
          sectionIds: getGroupSectionIds(group, sections),
        }))
        .filter((item) => item.sectionIds.size > 0),
    [groups, sections]
  );

  const collegePresets = useMemo(() => {
    const byCollege = new Map<string, Set<string>>();
    for (const sec of sections) {
      const info = getSectionAcademicInfo(sec);
      if (!info.college) continue;
      const set = byCollege.get(info.college.code) ?? new Set<string>();
      set.add(sec.id);
      byCollege.set(info.college.code, set);
    }
    return COLLEGES.filter((c) => byCollege.has(c.code)).map((college) => ({
      college,
      sectionIds: byCollege.get(college.code) ?? new Set<string>(),
    }));
  }, [sections]);

  const selectGroupPreset = (sectionIds: Set<string>) => {
    setHiddenSectionIds(
      new Set(sections.filter((s) => !sectionIds.has(s.id)).map((s) => s.id))
    );
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const entriesBySection = useMemo(() => {
    const map = new Map<string, ScheduleEntry[]>();
    for (const entry of entries) {
      if (entry.day_of_week !== selectedDay) continue;
      if (normalizedQuery) {
        const hay =
          `${entry.course_code} ${entry.course_name ?? ""} ${entry.instructor ?? ""} ${entry.location ?? ""}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) continue;
      }
      const list = map.get(entry.section_id) ?? [];
      list.push(entry);
      map.set(entry.section_id, list);
    }
    return map;
  }, [entries, selectedDay, normalizedQuery]);

  const toggleSection = (id: string) => {
    setHiddenSectionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const showOnlyMine = () => {
    const mine = sections.filter((s) =>
      s.members.some((m) => m.id === currentUserId)
    );
    if (mine.length === 0) return;
    const mineIds = new Set(mine.map((m) => m.id));
    setHiddenSectionIds(
      new Set(sections.filter((s) => !mineIds.has(s.id)).map((s) => s.id))
    );
  };

  const nowTopPx = useMemo(
    () => computeNowTopPx(manilaNow, selectedDay),
    [manilaNow, selectedDay]
  );

  if (!semester || sections.length === 0) {
    return (
      <div className="max-w-2xl mx-auto mt-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center">
        <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 mx-auto flex items-center justify-center text-slate-500 mb-4">
          <CalendarX2 className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold">
          {!semester ? "No Semesters Yet" : `No Sections in ${semester.name}`}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
          {isAdmin
            ? "Head to the Admin panel to create a semester, add sections, and enter schedules."
            : "Your admin hasn't added schedules for this semester yet. Check back soon!"}
        </p>
        {isAdmin && (
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 mt-5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 transition"
          >
            <Sparkles className="h-4 w-4" />
            Open Admin Panel
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Top Controls: Day Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
        <div className="grid grid-cols-6 gap-1 sm:flex sm:items-center sm:gap-1.5">
          {DAYS.map((day) => {
            const isSelected = selectedDay === day.value;
            const isToday = manilaNow.dayOfWeek === day.value;
            return (
              <button
                key={day.value}
                type="button"
                onClick={() => setSelectedDay(day.value)}
                className={`relative px-1.5 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition whitespace-nowrap text-center cursor-pointer ${
                  isSelected
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-xs"
                    : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span className="sm:hidden">{day.short}</span>
                <span className="hidden sm:inline">{day.label}</span>
                {isToday && (
                  <span
                    title="Today"
                    className={`ml-1 sm:ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${
                      isSelected
                        ? "bg-rose-400 dark:bg-rose-600"
                        : "bg-rose-500"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter course, prof, room…"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-8 py-2 text-base sm:text-sm outline-none focus:border-rose-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Mobile Compact Presets + Section Sheet Trigger */}
      <div className="md:hidden flex items-center gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => setHiddenSectionIds(new Set())}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              hiddenSectionIds.size === 0
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            All
          </button>
          {hasMySection && (
            <button
              type="button"
              onClick={showOnlyMine}
              className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900 cursor-pointer"
            >
              My Section
            </button>
          )}
          {groupPresets.map(({ group, sectionIds }) => {
            const isPresetActive =
              visibleSections.length === sectionIds.size &&
              visibleSections.every((s) => sectionIds.has(s.id));
            const isOrg = group.type === "organization";
            const Icon = isOrg ? Building2 : Users;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => selectGroupPreset(sectionIds)}
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  isPresetActive
                    ? isOrg
                      ? "border-sky-400 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-200"
                      : "border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-200"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                }`}
              >
                <Icon
                  className={`h-3 w-3 shrink-0 ${
                    isOrg ? "text-sky-500" : "text-rose-500"
                  }`}
                />
                <span>{group.name}</span>
              </button>
            );
          })}
          {collegePresets.map(({ college, sectionIds }) => {
            const isPresetActive =
              visibleSections.length === sectionIds.size &&
              visibleSections.every((s) => sectionIds.has(s.id));
            return (
              <button
                key={college.code}
                type="button"
                onClick={() => selectGroupPreset(sectionIds)}
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  isPresetActive
                    ? "border-indigo-400 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                }`}
              >
                <GraduationCap className="h-3 w-3 shrink-0 text-indigo-500" />
                <span>{college.code}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setMobileFilterOpen(true)}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-rose-500" />
          <span>
            {visibleSections.length}/{sections.length}
          </span>
        </button>
      </div>

      {/* Desktop/Tablet Full Inline Filter Bar */}
      <div className="hidden md:flex rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mr-1">
          <Filter className="h-3.5 w-3.5" />
          Columns:
        </span>
        <button
          type="button"
          onClick={() => setHiddenSectionIds(new Set())}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
            hiddenSectionIds.size === 0
              ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
              : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
          }`}
        >
          Show All
        </button>
        {hasMySection && (
          <button
            type="button"
            onClick={showOnlyMine}
            className="px-2.5 py-1 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition cursor-pointer"
          >
            My Section
          </button>
        )}

        {groupPresets.length > 0 && (
          <>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />
            {groupPresets.map(({ group, sectionIds }) => {
              const isPresetActive =
                visibleSections.length === sectionIds.size &&
                visibleSections.every((s) => sectionIds.has(s.id));
              const isOrg = group.type === "organization";
              const Icon = isOrg ? Building2 : Users;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => selectGroupPreset(sectionIds)}
                  title={
                    group.description ??
                    `Show ${group.name}'s sections (${sectionIds.size})`
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    isPresetActive
                      ? isOrg
                        ? "border-sky-400 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-200 font-semibold"
                        : "border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-200 font-semibold"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon
                    className={`h-3 w-3 shrink-0 ${
                      isOrg ? "text-sky-500" : "text-rose-500"
                    }`}
                  />
                  <span>{group.name}</span>
                </button>
              );
            })}
          </>
        )}

        {collegePresets.length > 0 && (
          <>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />
            {collegePresets.map(({ college, sectionIds }) => {
              const isPresetActive =
                visibleSections.length === sectionIds.size &&
                visibleSections.every((s) => sectionIds.has(s.id));
              return (
                <button
                  key={college.code}
                  type="button"
                  onClick={() => selectGroupPreset(sectionIds)}
                  title={`${college.name} (${sectionIds.size} section${sectionIds.size === 1 ? "" : "s"})`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    isPresetActive
                      ? "border-indigo-400 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-200 font-semibold"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <GraduationCap className="h-3 w-3 shrink-0 text-indigo-500" />
                  <span>{college.code}</span>
                </button>
              );
            })}
          </>
        )}

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />
        {sections.map((section) => {
          const isVisible = !hiddenSectionIds.has(section.id);
          const tooltip = [
            formatSectionTooltip(section),
            section.members.length > 0
              ? formatMemberNames(section.members)
              : null,
          ]
            .filter(Boolean)
            .join(" — ");
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => toggleSection(section.id)}
              title={tooltip}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                isVisible
                  ? "border-slate-300 dark:border-slate-700 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950"
                  : "border-slate-200 dark:border-slate-800 bg-transparent text-slate-400 line-through hover:text-slate-600"
              }`}
            >
              {section.code}
            </button>
          );
        })}
      </div>

      {/* Main Side-by-Side Schedule Grid */}
      <SideBySideScheduleGrid
        sections={visibleSections}
        entriesBySection={entriesBySection}
        selectedDay={selectedDay}
        currentUserId={currentUserId}
        nowTopPx={nowTopPx}
        onSelectEntry={setSelectedModal}
        maxHeightClass="max-h-[calc(100dvh-17rem)] md:max-h-[76dvh]"
        showCollegeBadge={true}
      />

      {/* Color Legend */}
      <ScheduleColorLegend />

      {/* Mobile Section Filter Bottom Sheet */}
      {mobileFilterOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-slate-950/55 backdrop-blur-xs"
          onClick={() => setMobileFilterOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter visible sections"
            className="w-full max-h-[82dvh] rounded-t-2xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Visible Sections ({visibleSections.length}/{sections.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tap sections to show or hide their columns
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Close section filter"
                className="h-9 w-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setHiddenSectionIds(new Set())}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Show All
              </button>
              <button
                type="button"
                onClick={() =>
                  setHiddenSectionIds(new Set(sections.map((s) => s.id)))
                }
                className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Hide All
              </button>
              {hasMySection && (
                <button
                  type="button"
                  onClick={showOnlyMine}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 cursor-pointer"
                >
                  Only My Section
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {sections.map((section) => {
                const isVisible = !hiddenSectionIds.has(section.id);
                const academic = getSectionAcademicInfo(section);
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                      isVisible
                        ? "border-slate-900 dark:border-white bg-slate-900/5 dark:bg-white/5"
                        : "border-slate-200 dark:border-slate-800 opacity-60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {academic.college && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                            {academic.college.code}
                          </span>
                        )}
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {section.code}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {formatMemberNames(section.members)}
                      </div>
                    </div>
                    <span
                      className={`h-6 w-6 shrink-0 rounded-lg flex items-center justify-center border ${
                        isVisible
                          ? "bg-slate-900 border-slate-900 text-white dark:bg-white dark:border-white dark:text-slate-950"
                          : "border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      {isVisible && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <ClassDetailModal
        entry={selectedModal?.entry ?? null}
        section={selectedModal?.section ?? null}
        onClose={() => setSelectedModal(null)}
      />
    </div>
  );
}
